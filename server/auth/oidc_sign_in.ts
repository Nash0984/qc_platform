// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Validates OIDC sign-in, provider reauthentication and signed back-channel logout.
 * @module auth/oidc_sign_in
 * @see docs/AUTH_DESIGN.md
 * @remarks Data handled: signed provider assertions, browser-bound challenges and QC sessions; provider credentials stay server-side.
 * Access: internal federation operations; assertion validation and QC account authorization are preserved.
 */
import {
  createRemoteJWKSet,
  customFetch as joseFetch,
  jwtVerify,
  type JWTPayload,
} from "jose";
import * as client from "openid-client";
import { z } from "zod";
import { one, q } from "../db/client.js";
import { checkOutbound, guardFetch } from "../outbound.js";
import { sha256 } from "./crypto.js";
import { finish, recheckFailed, staffRefOf } from "./federated_session.js";
import {
  CHALLENGE_MS,
  claimAt,
  OidcProvider,
  RoundTrip,
  safeReturnTo,
  sameBrowser,
  stringValues,
  type FederationResources,
} from "./federation_context.js";
import { purgeExpired, redirectUri } from "./federation_trips.js";
import { AuthError } from "./service.js";

const OidcChallengeSchema = z
  .object({
    id: z.string().min(1),
    verifier: z.string().min(1),
    nonce: z.string().min(1),
    returnTo: z.string().optional(),
    sessionHash: z.string().optional(),
    stepUp: z.boolean(),
    browser: z.string().optional(),
  })
  .strict();

function readOidcChallenge(
  value: string,
): z.infer<typeof OidcChallengeSchema> | null {
  try {
    const parsed: unknown = JSON.parse(value);
    const challenge = OidcChallengeSchema.safeParse(parsed);
    return challenge.success ? challenge.data : null;
  } catch {
    return null;
  }
}

function oidcProvider(resources: FederationResources, id: string) {
  const p = resources.cfg.auth.oidc.providers.find((x) => x.id === id);
  if (!p)
    throw new AuthError("unknown_provider", "Unknown sign-in provider", 404);
  return p;
}

async function oidcConfig(resources: FederationResources, p: OidcProvider) {
  let c = resources.oidcCache.get(p.id);
  if (!c) {
    const secret =
      p.clientSecret ??
      (p.clientSecretEnv ? process.env[p.clientSecretEnv] : undefined);
    // X-21.1: discovery and every later call to this provider (token, user info) go through the outboundHosts check.
    checkOutbound(p.issuer, resources.cfg.outboundHosts);
    c = await client.discovery(
      new URL(p.issuer),
      p.clientId,
      secret,
      undefined,
      {
        [client.customFetch]: guardFetch(resources.cfg.outboundHosts),
        execute: [
          client.enableNonRepudiationChecks,
          ...(p.allowInsecureHttp ? [client.allowInsecureRequests] : []),
        ],
      },
    );
    resources.oidcCache.set(p.id, c);
  }
  return c;
}

export async function oidcStart(
  resources: FederationResources,
  id: string,
  trip: RoundTrip = {},
) {
  await purgeExpired(resources);
  const p = oidcProvider(resources, id);
  const cfg = await oidcConfig(resources, p);
  const authorizationEndpoint = cfg.serverMetadata().authorization_endpoint;
  if (typeof authorizationEndpoint !== "string")
    throw new AuthError(
      "idp_invalid",
      "Identity provider has no authorization endpoint",
      503,
    );
  checkOutbound(authorizationEndpoint, resources.cfg.outboundHosts);
  const verifier = client.randomPKCECodeVerifier();
  const challenge = await client.calculatePKCECodeChallenge(verifier);
  const state = client.randomState();
  const nonce = client.randomNonce();
  await resources.db.query(
    "INSERT INTO challenges (id, kind, value, expires_at) VALUES ($1,'oidc',$2,$3)",
    [
      state,
      JSON.stringify({
        verifier,
        nonce,
        id,
        returnTo: safeReturnTo(trip.returnTo),
        sessionHash: trip.sessionHash,
        stepUp: trip.stepUp === true,
        browser: trip.browser ? sha256(trip.browser) : undefined,
      }),
      new Date(Date.now() + CHALLENGE_MS),
    ],
  );
  const url = client.buildAuthorizationUrl(cfg, {
    redirect_uri: redirectUri(resources, id, "oidc"),
    scope: p.scopes ?? "openid email profile groups",
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
    nonce,
    // Ask a trusted provider for a phishing-resistant sign-in; only an ID token that says so skips the local key (OpenID Connect Core 1.0 sec. 3.1.2.1).
    ...(p.trustIdpMfa
      ? {
          acr_values: "phr",
          claims: JSON.stringify({ id_token: { auth_time: null } }),
          ...(trip.stepUp
            ? { max_age: String(resources.cfg.auth.mfa.stepUpMinutes * 60) }
            : {}),
        }
      : {}),
  });
  return url.href;
}

export async function oidcCallback(
  resources: FederationResources,
  id: string,
  currentUrl: URL,
  ctx: {
    ip?: string;
    ua?: string;
  },
  browser?: string,
) {
  const p = oidcProvider(resources, id);
  const cfg = await oidcConfig(resources, p);
  const state = currentUrl.searchParams.get("state") ?? "";
  // Read and delete in one statement, so two callbacks with the same state cannot both pass.
  const ch = await one<{
    value: string;
    expires_at: Date;
  }>(
    resources.db,
    "DELETE FROM challenges WHERE id=$1 AND kind='oidc' RETURNING value, expires_at",
    [state],
  );
  if (!ch || new Date(ch.expires_at).getTime() <= Date.now())
    throw new AuthError(
      "bad_state",
      "Sign-in expired or was tampered with",
      400,
    );
  const v = readOidcChallenge(ch.value);
  if (v?.id !== id) throw new AuthError("bad_state", "Provider mismatch", 400);
  if (!sameBrowser(v.browser, browser))
    throw new AuthError(
      "bad_state",
      "Sign-in must finish in the browser that started it",
      400,
    );
  let tokens;
  try {
    tokens = await client.authorizationCodeGrant(cfg, currentUrl, {
      pkceCodeVerifier: v.verifier,
      expectedState: state,
      expectedNonce: v.nonce,
      ...(v.stepUp
        ? { maxAge: resources.cfg.auth.mfa.stepUpMinutes * 60 }
        : {}),
    });
  } catch {
    // The provider refused (for example, the person is switched off there) or its answer did not check out.
    // A session that came back for its hourly check ends here (DE-7.4).
    if (v.sessionHash && !v.stepUp)
      await recheckFailed(resources, v.sessionHash, p.id, "provider_refused");
    throw new AuthError(
      "idp_refused",
      "Your State sign-in did not let you in. Sign in again, or ask your State's help desk.",
      401,
    );
  }
  const claims = tokens.claims()!;
  return finish(
    resources,
    { ...p, kind: "oidc" },
    {
      sub: String(claims.sub),
      email: typeof claims.email === "string" ? claims.email : undefined,
      emailVerified: claims.email_verified === true,
      name: typeof claims.name === "string" ? claims.name : undefined,
      groups: stringValues(
        claimAt(claims, resources.cfg.auth.idpRoleMapping.claim),
      ),
      staffRef: staffRefOf(resources, claims),
      mfa: Array.isArray(claims.amr) && claims.amr.includes("mfa"),
      acr: typeof claims.acr === "string" ? claims.acr : undefined,
      authTime:
        typeof claims.auth_time === "number"
          ? new Date(claims.auth_time * 1000)
          : undefined,
    },
    ctx,
    {
      returnTo: v.returnTo,
      sessionHash: v.sessionHash,
      stepUp: v.stepUp === true,
    },
  );
}

/**
 * OpenID Connect Back-Channel Logout 1.0: the provider posts a signed logout token when a person signs out there or an administrator ends their sessions, and every platform session for that person ends at once (DE-7.4 for providers without SCIM push, such as Keycloak).
 * Checks, per sec. 2.6 of the specification: signature against the provider's published keys, issuer, audience, issued-at, the logout event, a subject, no nonce, and a token id not seen before.
 */
export async function oidcBackchannelLogout(
  resources: FederationResources,
  id: string,
  logoutToken: string,
): Promise<{
  ended: number;
}> {
  const p = oidcProvider(resources, id);
  const cfg = await oidcConfig(resources, p);
  const meta = cfg.serverMetadata();
  if (!meta.jwks_uri)
    throw new AuthError(
      "bad_logout_token",
      "Provider publishes no signing keys",
      400,
    );
  let keys = resources.jwks.get(p.id);
  if (!keys) {
    checkOutbound(meta.jwks_uri, resources.cfg.outboundHosts);
    keys = createRemoteJWKSet(new URL(meta.jwks_uri), {
      [joseFetch]: guardFetch(resources.cfg.outboundHosts),
    });
    resources.jwks.set(p.id, keys);
  }
  let c: JWTPayload;
  try {
    c = (
      await jwtVerify(logoutToken, keys, {
        issuer: meta.issuer,
        audience: p.clientId,
        maxTokenAge: "5 minutes",
        algorithms: ["RS256", "PS256", "ES256"],
      })
    ).payload;
  } catch (e) {
    await resources.audit.append({
      action: "auth.backchannel_logout",
      outcome: "deny",
      detail: { provider: p.id, why: (e as Error).message.slice(0, 120) },
    });
    throw new AuthError("bad_logout_token", "Logout token is not valid", 400);
  }
  const events = c.events as Record<string, unknown> | undefined;
  const why =
    !events ||
    typeof events !== "object" ||
    !("http://schemas.openid.net/event/backchannel-logout" in events)
      ? "no logout event"
      : "nonce" in c
        ? "nonce present"
        : !c.sub
          ? "no subject"
          : !c.jti
            ? "no token id"
            : null;
  if (why) {
    await resources.audit.append({
      action: "auth.backchannel_logout",
      outcome: "deny",
      detail: { provider: p.id, why },
    });
    throw new AuthError("bad_logout_token", "Logout token is not valid", 400);
  }
  const seen = `bcl:${p.id}:${c.jti}`;
  if (await one(resources.db, "SELECT 1 FROM challenges WHERE id=$1", [seen]))
    throw new AuthError(
      "bad_logout_token",
      "Logout token was already used",
      400,
    );
  await resources.db.query(
    "INSERT INTO challenges (id, kind, value, expires_at) VALUES ($1,'bcl','',$2)",
    [seen, new Date(Date.now() + 10 * 60000)],
  );
  const u = await one<{
    id: string;
  }>(
    resources.db,
    "SELECT id FROM users WHERE agency_id=$1 AND idp_issuer=$2 AND idp_subject=$3",
    [resources.cfg.agencyId, p.issuer, String(c.sub)],
  );
  if (!u) {
    await resources.audit.append({
      action: "auth.backchannel_logout",
      outcome: "success",
      detail: { provider: p.id, matched: false },
    });
    return { ended: 0 };
  }
  const ended = (
    await q<{
      "1": number;
    }>(
      resources.db,
      "SELECT 1 FROM sessions WHERE user_id=$1 AND revoked_at IS NULL",
      [u.id],
    )
  ).length;
  await resources.auth.revokeSessions(u.id);
  await resources.audit.append({
    actorId: u.id,
    action: "auth.backchannel_logout",
    resourceType: "user",
    resourceId: u.id,
    outcome: "success",
    detail: { provider: p.id, ended },
  });
  return { ended };
}
