// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Defines federation contracts and browser-bound protocol helpers.
 * @module auth/federation_context
 * @see docs/AUTH_DESIGN.md
 * @remarks Data handled: signed provider assertions, display name, browser-bound challenges and QC sessions; provider credentials stay server-side.
 * Access: internal federation operations; assertion validation and QC account authorization are preserved.
 */
import { type CacheProvider } from "@node-saml/node-saml";
import { createRemoteJWKSet } from "jose";
import { timingSafeEqual } from "node:crypto";
import * as client from "openid-client";
import type { Audit } from "../audit/chain.js";
import type { AgencyConfig } from "../config.js";
import type { Db } from "../db/client.js";
import { one } from "../db/client.js";
import { sha256 } from "./crypto.js";
import { Provisioning } from "./provisioning.js";
import type { AuthService } from "./service.js";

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
  /** See ProviderRef.accountResolution in auth/provisioning. */
  accountResolution?: "subject" | "verified_email";
  allowInsecureHttp?: boolean;
}

export interface SamlProvider {
  id: string;
  label: string;
  entryPoint: string;
  issuer: string;
  idpCert: string;
  callbackUrl: string;
  /** The identity provider's entity id. Responses from any other issuer are refused, and it is the issuer half of the person's federated identifier. */
  idpEntityId?: string;
  groupAttribute?: string;
  trustIdpMfa?: boolean;
  jitProvision?: boolean;
  accountResolution?: "subject" | "verified_email";
}

/** What a sign-in round trip carries from its start to its finish. */
export interface RoundTrip {
  /** The web app's page to return to (a path inside the app, such as "/cases/123"). Anything else is dropped. */
  returnTo?: string;
  /** Hash of the session that started the trip, when a signed-in person is going back for the hourly check (DE-7.4). */
  sessionHash?: string;
  /** A fresh, same-provider authentication that confirms a sensitive action. */
  stepUp?: boolean;
  /** The browser's round-trip cookie. The finish must come from the same browser (RFC 9700 sec. 4.7.1; RFC 6749 sec. 10.12), which stops a planted sign-in. */
  browser?: string;
}

/** A display name from the usual SAML attributes (displayName, or given name plus surname), if the provider sends one. */
export function samlName(a: Record<string, unknown>): string | undefined {
  const one = (v: unknown): unknown =>
    Array.isArray(v) ? (v as unknown[])[0] : v;
  const str = (v: unknown) =>
    typeof one(v) === "string" && String(one(v)).trim()
      ? String(one(v)).trim()
      : undefined;
  const full = [
    str(a.givenName ?? a.firstName),
    str(a.sn ?? a.surname ?? a.lastName),
  ]
    .filter(Boolean)
    .join(" ");
  return str(a.displayName) ?? (full || undefined);
}

/** Same browser that started the trip, compared by hash in constant time. */
export function sameBrowser(
  stored: unknown,
  presented: string | undefined,
): boolean {
  if (typeof stored !== "string" || !presented) return false;
  const a = Buffer.from(stored),
    b = Buffer.from(sha256(presented));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Return group claims only when the provider supplied strings. */
export function stringValues(value: unknown): string[] | undefined {
  if (typeof value === "string") return [value];
  if (!Array.isArray(value)) return undefined;
  const values: unknown[] = value;
  if (!values.every((item): item is string => typeof item === "string"))
    return undefined;
  return values;
}

export const CHALLENGE_MS = 10 * 60_000;

/** The acr values that say the provider used a phishing-resistant authenticator: "phr", and "phrh" when it is also hardware protected (OpenID Connect EAP ACR Values 1.0, sec. 2). */
export const PHISHING_RESISTANT_ACR = ["phr", "phrh"];

/** A page path inside the web app, or undefined. The finish always redirects to "/#" plus this path, so it can never leave the platform's own address. */
export function safeReturnTo(v: unknown): string | undefined {
  if (
    typeof v !== "string" ||
    v.length > 300 ||
    !/^\/(?!\/)[A-Za-z0-9._~/%?=&-]*$/.test(v)
  )
    return undefined;

  // Check repeated decoding too: a browser/router may decode a value more
  // than once, turning encoded slashes, backslashes or line breaks into a
  // different destination after this boundary.
  let decoded = v;
  for (let i = 0; i < 8; i++) {
    if (
      !decoded.startsWith("/") ||
      decoded.startsWith("//") ||
      /[\\\p{Cc}]/u.test(decoded)
    )
      return undefined;
    if (!decoded.includes("%")) return v;
    if (/%(?![0-9a-f]{2})/i.test(decoded)) return undefined;
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/**
 * Keeps node-saml's outstanding request ids in the database, so a response is accepted only when it answers a request this platform sent
 * in the last 10 minutes, on any server (SAML 2.0 Core sec. 3.2.2, InResponseTo). node-saml reads an id twice during one check, so reading does not delete;
 * single use comes from the round-trip row that the response's request id must consume afterward.
 */
export class SamlRequestIds implements CacheProvider {
  constructor(private db: Db) {}
  async saveAsync(key: string, value: string) {
    await this.db.query(
      "INSERT INTO challenges (id, kind, value, expires_at) VALUES ($1,'saml_req',$2,$3) ON CONFLICT (id) DO NOTHING",
      ["samlreq:" + key, value, new Date(Date.now() + CHALLENGE_MS)],
    );
    return { value, createdAt: Date.now() };
  }
  async getAsync(key: string) {
    const r = await one<{ value: string }>(
      this.db,
      "SELECT value FROM challenges WHERE id=$1 AND kind='saml_req' AND expires_at > now()",
      ["samlreq:" + key],
    );
    return r?.value ?? null;
  }
  async removeAsync(key: string | null) {
    if (!key) return null;
    const r = await one<{ value: string }>(
      this.db,
      "DELETE FROM challenges WHERE id=$1 AND kind='saml_req' RETURNING value",
      ["samlreq:" + key],
    );
    return r?.value ?? null;
  }
}

/**
 * Provider-agnostic federation. OIDC (authorization code + PKCE, state, nonce) and SAML 2.0 (SP-initiated, signed responses).
 * An IdP identity must already map to an account (or the provider must allow just-in-time provisioning with group-to-role mapping).
 * Unless the provider is trusted to assert MFA, the local second factor still applies.
 */

/**
 * Reads one claim from an ID token or one SAML attribute. A literal key wins; otherwise a dotted path reads a nested claim. Missing data gives undefined.
 */
export function claimAt(src: Record<string, unknown>, name: string): unknown {
  if (Object.hasOwn(src, name)) return src[name];
  return name
    .split(".")
    .reduce<unknown>(
      (at, key) =>
        typeof at === "object" && at !== null && Object.hasOwn(at, key)
          ? (at as Record<string, unknown>)[key]
          : undefined,
      src,
    );
}

export interface FederationResources {
  readonly db: Db;
  readonly cfg: AgencyConfig;
  readonly audit: Audit;
  readonly auth: AuthService;
  readonly baseUrl: string;
  readonly prov: Provisioning;
  readonly oidcCache: Map<string, client.Configuration>;
  readonly jwks: Map<string, ReturnType<typeof createRemoteJWKSet>>;
  lastPurge: number;
}
