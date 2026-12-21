// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Validates SAML requests and responses and returns verified agency identities.
 * @module auth/saml_sign_in
 * @see docs/AUTH_DESIGN.md
 * @remarks Data handled: signed provider assertions, browser-bound challenges and QC sessions; provider credentials stay server-side.
 * Access: internal federation operations; assertion validation and QC account authorization are preserved.
 */
import { SAML, ValidateInResponseTo } from "@node-saml/node-saml";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { one } from "../db/client.js";
import { sha256, token } from "./crypto.js";
import { finish, recheckFailed, staffRefOf } from "./federated_session.js";
import {
  CHALLENGE_MS,
  type FederationResources,
  RoundTrip,
  safeReturnTo,
  sameBrowser,
  samlName,
  stringValues,
  SamlRequestIds,
} from "./federation_context.js";
import { purgeExpired, redirectUri } from "./federation_trips.js";
import { AuthError } from "./service.js";

const SamlTripSchema = z
  .object({
    id: z.string().min(1),
    returnTo: z.string().optional(),
    sessionHash: z.string().optional(),
    browser: z.string().optional(),
  })
  .strict();

function readSamlTrip(value: string): z.infer<typeof SamlTripSchema> | null {
  try {
    const parsed: unknown = JSON.parse(value);
    const trip = SamlTripSchema.safeParse(parsed);
    return trip.success ? trip.data : null;
  } catch {
    return null;
  }
}

function samlFor(
  resources: FederationResources,
  id: string,
  requestId?: string,
) {
  const p = resources.cfg.auth.saml.providers.find((x) => x.id === id);
  if (!p)
    throw new AuthError("unknown_provider", "Unknown sign-in provider", 404);
  return {
    p,
    saml: new SAML({
      entryPoint: p.entryPoint,
      issuer: p.issuer,
      idpCert: p.idpCert,
      callbackUrl: p.callbackUrl || redirectUri(resources, id, "saml"),
      wantAssertionsSigned: true,
      wantAuthnResponseSigned: false,
      audience: p.issuer,
      ...(p.idpEntityId ? { idpIssuer: p.idpEntityId } : {}),
      signatureAlgorithm: "sha256",
      digestAlgorithm: "sha256",
      // Only answers to this platform's own requests are accepted; unrequested (IdP-initiated) responses are refused.
      validateInResponseTo: ValidateInResponseTo.always,
      requestIdExpirationPeriodMs: CHALLENGE_MS,
      cacheProvider: new SamlRequestIds(resources.db),
      ...(requestId ? { generateUniqueId: () => requestId } : {}),
    }),
  };
}

export async function samlStart(
  resources: FederationResources,
  id: string,
  trip: RoundTrip = {},
) {
  await purgeExpired(resources);
  // XML ids must not start with a digit, hence the underscore.
  const requestId = "_" + randomUUID().replace(/-/g, "");
  const { saml } = samlFor(resources, id, requestId);
  await resources.db.query(
    "INSERT INTO challenges (id, kind, value, expires_at) VALUES ($1,'saml',$2,$3)",
    [
      "samltrip:" + requestId,
      JSON.stringify({
        id,
        returnTo: safeReturnTo(trip.returnTo),
        sessionHash: trip.sessionHash,
        browser: trip.browser ? sha256(trip.browser) : undefined,
      }),
      new Date(Date.now() + CHALLENGE_MS),
    ],
  );
  return saml.getAuthorizeUrlAsync(token(8), undefined, {});
}

export async function samlAcs(
  resources: FederationResources,
  id: string,
  body: {
    SAMLResponse: string;
  },
  ctx: {
    ip?: string;
    ua?: string;
  },
  browser?: string,
) {
  const { p, saml } = samlFor(resources, id);
  let profile;
  try {
    ({ profile } = await saml.validatePostResponseAsync(body));
  } catch {
    await samlFailedTrip(resources, id, body, browser);
    throw new AuthError("saml_invalid", "Sign-in response was not valid", 400);
  }
  if (!profile)
    throw new AuthError("saml_invalid", "Sign-in response was not valid", 400);
  // Each signed assertion is used once, whatever response carries it (SAML 2.0 Profiles sec. 4.1.4.5). Its id is kept for 10 minutes,
  // longer than the provider's assertion lifetime.
  const assertion = profile.getAssertion?.()?.Assertion as
    | {
        $?: {
          ID?: string;
        };
      }
    | undefined;
  const assertionId = assertion?.$?.ID;
  const fresh = assertionId
    ? await one<{
        id: string;
      }>(
        resources.db,
        "INSERT INTO challenges (id, kind, value, expires_at) VALUES ($1,'saml_assertion','used',$2) ON CONFLICT (id) DO NOTHING RETURNING id",
        [
          "samlassert:" + String(assertionId).slice(0, 200),
          new Date(Date.now() + CHALLENGE_MS),
        ],
      )
    : null;
  if (!fresh)
    throw new AuthError("saml_invalid", "Sign-in response was not valid", 400);
  // Each request is answered once: the round-trip row for this request id is deleted as it is read.
  const requestId =
    typeof profile.inResponseTo === "string" ? profile.inResponseTo : "";
  const tripRow = await one<{
    value: string;
    expires_at: Date;
  }>(
    resources.db,
    "DELETE FROM challenges WHERE id=$1 AND kind='saml' RETURNING value, expires_at",
    [`samltrip:${requestId}`],
  );
  const trip = tripRow ? readSamlTrip(tripRow.value) : null;
  if (
    !tripRow ||
    trip?.id !== id ||
    new Date(tripRow.expires_at).getTime() <= Date.now()
  )
    throw new AuthError("saml_invalid", "Sign-in response was not valid", 400);
  if (!sameBrowser(trip.browser, browser))
    throw new AuthError(
      "bad_state",
      "Sign-in must finish in the browser that started it",
      400,
    );
  const attributes = z
    .record(z.string(), z.unknown())
    .safeParse(profile.attributes ?? {});
  if (!attributes.success)
    throw new AuthError("saml_invalid", "Sign-in response was not valid", 400);
  const attrs = attributes.data;
  const emailValue = profile.email ?? attrs.email;
  const email = typeof emailValue === "string" ? emailValue : undefined;
  const groups = p.groupAttribute
    ? (stringValues(attrs[p.groupAttribute]) ?? [])
    : undefined;
  return finish(
    resources,
    { ...p, kind: "saml" },
    {
      sub: String(profile.nameID),
      email,
      // SAML has no standard "verified" flag, so a SAML email never links an existing account (NIST SP 800-63C-4 sec. 3.8.2).
      emailVerified: false,
      // The NameID is an opaque identifier, so it is never shown as the person's name.
      name: samlName(attrs) ?? email,
      groups,
      staffRef: staffRefOf(resources, attrs),
      mfa: false,
    },
    ctx,
    { returnTo: trip.returnTo, sessionHash: trip.sessionHash },
  );
}

/**
 * A SAML answer that failed its checks (for example, the provider refused the person). When it names a round trip this browser started for the
 * hourly check, that trip is used up and its session ends, as an OIDC refusal does (DE-7.4). The request id is read from the unchecked answer,
 * so it only selects a trip that the same browser's cookie must also match; nothing is granted from it.
 */
async function samlFailedTrip(
  resources: FederationResources,
  id: string,
  body: {
    SAMLResponse?: string;
  },
  browser?: string,
) {
  let reqId: string | undefined;
  try {
    reqId = /\bInResponseTo="([A-Za-z0-9_-]{1,100})"/.exec(
      Buffer.from(String(body.SAMLResponse ?? ""), "base64").toString("utf8"),
    )?.[1];
  } catch {
    return;
  }
  if (!reqId) return;
  const row = await one<{
    value: string;
  }>(resources.db, "SELECT value FROM challenges WHERE id=$1 AND kind='saml'", [
    "samltrip:" + reqId,
  ]);
  const trip = row ? readSamlTrip(row.value) : null;
  if (
    trip?.id !== id ||
    !trip.sessionHash ||
    !sameBrowser(trip.browser, browser)
  )
    return;
  await resources.db.query(
    "DELETE FROM challenges WHERE id=$1 AND kind='saml'",
    ["samltrip:" + reqId],
  );
  await recheckFailed(resources, trip.sessionHash, id, "provider_refused");
}
