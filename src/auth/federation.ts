// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Provider-agnostic sign-in through OIDC (authorization code with PKCE, state and nonce) and SAML 2.0, mapping identity-provider groups to roles and optionally creating accounts on first sign-in.
 * @module auth/federation
 * @see DE-7.1 to DE-7.3 and DE-7.5 (docs/TEST_MAP.md); docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: Identity-provider subject, email, display name and group claims. Protection: sign-in challenges expire in 10 minutes and are deleted on use; provider secrets come from the environment; no password is kept for accounts created this way.
 * Access: none before sign-in; this establishes the session. Roles come from the configured group mapping, and the local second factor still applies unless the provider is trusted to assert MFA.
 */
import * as client from "openid-client";
import { SAML } from "@node-saml/node-saml";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { randomUUID } from "node:crypto";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { TenantConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import type { AuthService } from "./service.js";
import { AuthError } from "./service.js";
import { token } from "./crypto.js";

export interface OidcProvider {
  id: string;
  label: string;
  issuer: string;
  clientId: string;
  clientSecretEnv?: string;
  clientSecret?: string;
  scopes?: string;
  trustIdpMfa?: boolean;
  jitProvision?: boolean;
  allowInsecureHttp?: boolean;
}
export interface SamlProvider {
  id: string;
  label: string;
  entryPoint: string;
  issuer: string;
  idpCert: string;
  callbackUrl: string;
  groupAttribute?: string;
  trustIdpMfa?: boolean;
  jitProvision?: boolean;
}

/**
 * Provider-agnostic federation. OIDC (authorization code + PKCE, state, nonce) and SAML 2.0 (SP-initiated, signed responses).
 * An IdP identity must already map to an account (or the provider must allow just-in-time provisioning with group-to-role mapping).
 * Unless the provider is trusted to assert MFA, the local second factor still applies.
 */
export class Federation {
  private oidcCache = new Map<string, client.Configuration>();
  private jwks = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
  constructor(
    private db: Db,
    private cfg: TenantConfig,
    private audit: Audit,
    private auth: AuthService,
    private baseUrl: string,
  ) {}

  list() {
    return [
      ...(this.cfg.auth.oidc.providers as OidcProvider[]).map((p) => ({
        id: p.id,
        label: p.label,
        type: "oidc",
      })),
      ...(this.cfg.auth.saml.providers as SamlProvider[]).map((p) => ({
        id: p.id,
        label: p.label,
        type: "saml",
      })),
    ];
  }
  private oidcProvider(id: string) {
    const p = (this.cfg.auth.oidc.providers as OidcProvider[]).find(
      (x) => x.id === id,
    );
    if (!p)
      throw new AuthError("unknown_provider", "Unknown sign-in provider", 404);
    return p;
  }
  private async oidcConfig(p: OidcProvider) {
    let c = this.oidcCache.get(p.id);
    if (!c) {
      const secret =
        p.clientSecret ??
        (p.clientSecretEnv ? process.env[p.clientSecretEnv] : undefined);
      c = await client.discovery(
        new URL(p.issuer),
        p.clientId,
        secret,
        undefined,
        p.allowInsecureHttp
          ? { execute: [client.allowInsecureRequests] }
          : undefined,
      );
      this.oidcCache.set(p.id, c);
    }
    return c;
  }
  private redirectUri(id: string, kind: "oidc" | "saml") {
    return `${this.baseUrl}/api/auth/${kind}/${id}/${kind === "oidc" ? "callback" : "acs"}`;
  }

  async oidcStart(id: string) {
    const p = this.oidcProvider(id);
    const cfg = await this.oidcConfig(p);
    const verifier = client.randomPKCECodeVerifier();
    const challenge = await client.calculatePKCECodeChallenge(verifier);
    const state = client.randomState();
    const nonce = client.randomNonce();
    await this.db.query(
      "INSERT INTO challenges (id, kind, value, expires_at) VALUES ($1,'oidc',$2,$3)",
      [
        state,
        JSON.stringify({ verifier, nonce, id }),
        new Date(Date.now() + 10 * 60_000),
      ],
    );
    const url = client.buildAuthorizationUrl(cfg, {
      redirect_uri: this.redirectUri(id, "oidc"),
      scope: p.scopes ?? "openid email profile groups",
      code_challenge: challenge,
      code_challenge_method: "S256",
      state,
      nonce,
    });
    return url.href;
  }

  async oidcCallback(
    id: string,
    currentUrl: URL,
    ctx: { ip?: string; ua?: string },
  ) {
    const p = this.oidcProvider(id);
    const cfg = await this.oidcConfig(p);
    const state = currentUrl.searchParams.get("state") ?? "";
    const ch = await one<any>(
      this.db,
      "SELECT * FROM challenges WHERE id=$1 AND kind='oidc' AND expires_at > now()",
      [state],
    );
    if (!ch)
      throw new AuthError(
        "bad_state",
        "Sign-in expired or was tampered with",
        400,
      );
    await this.db.query("DELETE FROM challenges WHERE id=$1", [state]);
    const v = JSON.parse(ch.value);
    if (v.id !== id) throw new AuthError("bad_state", "Provider mismatch", 400);
    const tokens = await client.authorizationCodeGrant(cfg, currentUrl, {
      pkceCodeVerifier: v.verifier,
      expectedState: state,
      expectedNonce: v.nonce,
    });
    const claims: any = tokens.claims()!;
    return this.finish(
      p,
      {
        sub: String(claims.sub),
        email: claims.email_verified === false ? undefined : claims.email,
        name: claims.name,
        groups: claims[this.cfg.auth.idpRoleMapping.claim] as
          | string[]
          | undefined,
        staffRef: this.staffRefOf(claims),
        mfa: Array.isArray(claims.amr) && claims.amr.includes("mfa"),
      },
      ctx,
    );
  }

  /**
   * OpenID Connect Back-Channel Logout 1.0: the provider posts a signed logout token when a person signs out there or an administrator ends their sessions, and every platform session for that person ends at once (DE-7.4 for providers without SCIM push, such as Keycloak).
   * Checks, per sec. 2.6 of the specification: signature against the provider's published keys, issuer, audience, issued-at, the logout event, a subject, no nonce, and a token id not seen before.
   */
  async oidcBackchannelLogout(
    id: string,
    logoutToken: string,
  ): Promise<{ ended: number }> {
    const p = this.oidcProvider(id);
    const cfg = await this.oidcConfig(p);
    const meta = cfg.serverMetadata();
    if (!meta.jwks_uri)
      throw new AuthError(
        "bad_logout_token",
        "Provider publishes no signing keys",
        400,
      );
    let keys = this.jwks.get(p.id);
    if (!keys) {
      keys = createRemoteJWKSet(new URL(meta.jwks_uri));
      this.jwks.set(p.id, keys);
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
      await this.audit.append({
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
      await this.audit.append({
        action: "auth.backchannel_logout",
        outcome: "deny",
        detail: { provider: p.id, why },
      });
      throw new AuthError("bad_logout_token", "Logout token is not valid", 400);
    }
    const seen = `bcl:${p.id}:${c.jti}`;
    if (await one(this.db, "SELECT 1 FROM challenges WHERE id=$1", [seen]))
      throw new AuthError(
        "bad_logout_token",
        "Logout token was already used",
        400,
      );
    await this.db.query(
      "INSERT INTO challenges (id, kind, value, expires_at) VALUES ($1,'bcl','',$2)",
      [seen, new Date(Date.now() + 10 * 60_000)],
    );
    const u = await one<any>(
      this.db,
      "SELECT id FROM users WHERE tenant_id=$1 AND idp_issuer=$2 AND idp_subject=$3",
      [this.cfg.tenantId, p.issuer, String(c.sub)],
    );
    if (!u) {
      await this.audit.append({
        action: "auth.backchannel_logout",
        outcome: "success",
        detail: { provider: p.id, matched: false },
      });
      return { ended: 0 };
    }
    const ended = (
      await q<any>(this.db, "SELECT 1 FROM sessions WHERE user_id=$1 AND revoked_at IS NULL", [u.id])
    ).length;
    await this.auth.revokeSessions(u.id);
    await this.audit.append({
      actorId: u.id,
      action: "auth.backchannel_logout",
      resourceType: "user",
      resourceId: u.id,
      outcome: "success",
      detail: { provider: p.id, ended },
    });
    return { ended };
  }

  private samlFor(id: string) {
    const p = (this.cfg.auth.saml.providers as SamlProvider[]).find(
      (x) => x.id === id,
    );
    if (!p)
      throw new AuthError("unknown_provider", "Unknown sign-in provider", 404);
    return {
      p,
      saml: new SAML({
        entryPoint: p.entryPoint,
        issuer: p.issuer,
        idpCert: p.idpCert,
        callbackUrl: p.callbackUrl || this.redirectUri(id, "saml"),
        wantAssertionsSigned: true,
        wantAuthnResponseSigned: false,
        audience: p.issuer,
        signatureAlgorithm: "sha256",
        digestAlgorithm: "sha256",
      }),
    };
  }
  async samlStart(id: string) {
    const { saml } = this.samlFor(id);
    return saml.getAuthorizeUrlAsync(token(8), undefined, {});
  }
  async samlAcs(
    id: string,
    body: { SAMLResponse: string },
    ctx: { ip?: string; ua?: string },
  ) {
    const { p, saml } = this.samlFor(id);
    const { profile } = await saml.validatePostResponseAsync(body);
    if (!profile)
      throw new AuthError(
        "saml_invalid",
        "Sign-in response was not valid",
        400,
      );
    const attrs: any = profile.attributes ?? {};
    const groups = p.groupAttribute
      ? ([] as string[]).concat(attrs[p.groupAttribute] ?? [])
      : undefined;
    return this.finish(
      p,
      {
        sub: String(profile.nameID),
        email: profile.email ?? attrs.email,
        name: attrs.displayName ?? profile.nameID,
        groups,
        staffRef: this.staffRefOf(attrs),
        mfa: false,
      },
      ctx,
    );
  }

  /** The person's id in the eligibility system, from the claim or attribute the State names. */
  private staffRefOf(src: Record<string, unknown>): string | undefined {
    const name = this.cfg.auth.idpStaffRefClaim;
    const v = name ? src[name] : undefined;
    return typeof v === "string" && v.trim()
      ? v.trim().slice(0, 60)
      : undefined;
  }

  private async finish(
    p: { id: string; trustIdpMfa?: boolean; jitProvision?: boolean } & Record<
      string,
      any
    >,
    id: {
      sub: string;
      email?: string;
      name?: string;
      groups?: string[];
      staffRef?: string;
      mfa: boolean;
    },
    ctx: { ip?: string; ua?: string },
  ) {
    const issuer = (p as any).issuer ?? p.id;
    let u = await one<any>(
      this.db,
      "SELECT * FROM users WHERE tenant_id=$1 AND idp_issuer=$2 AND idp_subject=$3",
      [this.cfg.tenantId, issuer, id.sub],
    );
    const mapped = new Set<string>();
    for (const g of id.groups ?? [])
      for (const r of this.cfg.auth.idpRoleMapping.map[g] ?? []) mapped.add(r);
    if (!u && id.email) {
      const byMail = await one<any>(
        this.db,
        "SELECT * FROM users WHERE tenant_id=$1 AND email=$2",
        [this.cfg.tenantId, id.email.toLowerCase()],
      );
      if (byMail && byMail.kind === "human" && !byMail.idp_subject) {
        await this.db.query(
          "UPDATE users SET idp_issuer=$2, idp_subject=$3 WHERE id=$1",
          [byMail.id, issuer, id.sub],
        );
        u = { ...byMail, idp_issuer: issuer, idp_subject: id.sub };
      }
    }
    if (!u) {
      if (!p.jitProvision || !id.email || !mapped.size) {
        await this.audit.append({
          action: "auth.federated",
          outcome: "deny",
          detail: {
            provider: p.id,
            why: "no account and no provisioning rule",
          },
        });
        throw new AuthError(
          "no_account",
          "Your account is not set up for this system. Contact your administrator.",
          403,
        );
      }
      const uid = await this.auth.createUser({
        email: id.email,
        name: id.name ?? id.email,
        roles: [...mapped],
        kind: "human",
        password: token(24) + "Aa1!",
        staffRef: id.staffRef,
        viaIdp: true,
      });
      await this.db.query(
        "UPDATE users SET idp_issuer=$2, idp_subject=$3, password_hash=NULL WHERE id=$1",
        [uid, issuer, id.sub],
      );
      u = await one<any>(this.db, "SELECT * FROM users WHERE id=$1", [uid]);
    } else if (p.jitProvision && mapped.size) {
      const cur = (
        await q<any>(
          this.db,
          "SELECT role_id FROM user_roles WHERE user_id=$1",
          [u.id],
        )
      )
        .map((r) => r.role_id)
        .sort()
        .join(",");
      if (cur !== [...mapped].sort().join(","))
        await this.auth.setRoles(u.id, [...mapped], "idp", true);
    }
    if (id.staffRef && id.staffRef !== u.staff_ref)
      await this.db.query("UPDATE users SET staff_ref=$2 WHERE id=$1", [
        u.id,
        id.staffRef,
      ]);
    if (u.status !== "active")
      throw new AuthError("disabled", "Account is disabled", 403);
    const skipLocal = !!(p.trustIdpMfa && id.mfa);
    const has = await this.auth.hasMfa(u.id);
    const stage = skipLocal ? "full" : has ? "pending" : "enroll";
    const s = await this.auth.newSession(u.id, stage, ctx, skipLocal ? 2 : 1);
    await this.audit.append({
      actorId: u.id,
      action: "auth.federated",
      outcome: "success",
      detail: { provider: p.id, next: stage },
    });
    return { ...s, stage };
  }
}
