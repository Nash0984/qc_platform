// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Provider-neutral OIDC and SAML sign-in, provider rechecks and fresh OIDC step-up. Account provisioning and group mapping use the shared account model; every provider request uses the deployment's outbound-host allowlist.
 * @module auth/federation
 * @see DE-7.1 to DE-7.5 (docs/TEST_MAP.md); docs/AUTH_DESIGN.md; docs/PROVISIONING.md; RFC 9700 sec. 4.7.1; SAML 2.0 Core sec. 3.2.2; OpenID Connect EAP ACR Values 1.0; NIST SP 800-63B-4 sec. 2.2.2; X-21.1
 * @remarks
 * Data handled: Identity-provider issuer, subject, email and whether the provider verified it, display name, group claims and staff id; logout tokens; the page to return to; a hash of the browser's round-trip cookie and of the session going back for its check. Protection: round-trip records expire in 10 minutes and are deleted as they are used; a return must come from the browser that started it; provider secrets come from the environment; logout tokens are checked against the provider's published keys and used once.
 * Access: none before sign-in; this establishes the session. The local passkey or security key still applies, except for an OIDC provider with trustIdpMfa whose ID token says acr "phr" or "phrh" (phishing resistant), or says amr "mfa" for a person whose every role is in auth.mfa.appCodeRoles. SAML never counts. The hourly check keeps only the caller's own fully signed-in session from the same provider for the same person; any failure ends that session.
 */
import * as client from 'openid-client';
import {
  SAML,
  ValidateInResponseTo,
  type CacheProvider,
} from '@node-saml/node-saml';
import {
  createRemoteJWKSet,
  customFetch as joseFetch,
  jwtVerify,
  type JWTPayload,
} from 'jose';
import {checkOutbound, guardFetch} from '../outbound.js';
import {randomUUID, timingSafeEqual} from 'node:crypto';
import type {Db} from '../db/client.js';
import {one, q} from '../db/client.js';
import type {AgencyConfig} from '../config.js';
import type {Audit} from '../audit/chain.js';
import type {AuthService} from './service.js';
import {AuthError} from './service.js';
import {sha256, token} from './crypto.js';
import {
  Provisioning,
  samlIssuerOf,
  type Asserted,
  type ProviderRef,
} from './provisioning.js';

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
  accountResolution?: 'subject' | 'verified_email';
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
  accountResolution?: 'subject' | 'verified_email';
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
function samlName(a: Record<string, unknown>): string | undefined {
  const one = (v: unknown) => (Array.isArray(v) ? v[0] : v);
  const str = (v: unknown) =>
    typeof one(v) === 'string' && String(one(v)).trim()
      ? String(one(v)).trim()
      : undefined;
  const full = [
    str(a.givenName ?? a.firstName),
    str(a.sn ?? a.surname ?? a.lastName),
  ]
    .filter(Boolean)
    .join(' ');
  return str(a.displayName) ?? (full || undefined);
}

/** Same browser that started the trip, compared by hash in constant time. */
function sameBrowser(stored: unknown, presented: string | undefined): boolean {
  if (typeof stored !== 'string' || !presented) return false;
  const a = Buffer.from(stored),
    b = Buffer.from(sha256(presented));
  return a.length === b.length && timingSafeEqual(a, b);
}

const CHALLENGE_MS = 10 * 60_000;

/** The acr values that say the provider used a phishing-resistant authenticator: "phr", and "phrh" when it is also hardware protected (OpenID Connect EAP ACR Values 1.0, sec. 2). */
const PHISHING_RESISTANT_ACR = ['phr', 'phrh'];

/** A page path inside the web app, or undefined. The finish always redirects to "/#" plus this path, so it can never leave the platform's own address. */
export function safeReturnTo(v: unknown): string | undefined {
  if (
    typeof v !== 'string' ||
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
      !decoded.startsWith('/') ||
      decoded.startsWith('//') ||
      /[\\\p{Cc}]/u.test(decoded)
    )
      return undefined;
    if (!decoded.includes('%')) return v;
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
class SamlRequestIds implements CacheProvider {
  constructor(private db: Db) {}
  async saveAsync(key: string, value: string) {
    await this.db.query(
      "INSERT INTO challenges (id, kind, value, expires_at) VALUES ($1,'saml_req',$2,$3) ON CONFLICT (id) DO NOTHING",
      ['samlreq:' + key, value, new Date(Date.now() + CHALLENGE_MS)],
    );
    return {value, createdAt: Date.now()};
  }
  async getAsync(key: string) {
    const r = await one<{value: string}>(
      this.db,
      "SELECT value FROM challenges WHERE id=$1 AND kind='saml_req' AND expires_at > now()",
      ['samlreq:' + key],
    );
    return r?.value ?? null;
  }
  async removeAsync(key: string | null) {
    if (!key) return null;
    const r = await one<{value: string}>(
      this.db,
      "DELETE FROM challenges WHERE id=$1 AND kind='saml_req' RETURNING value",
      ['samlreq:' + key],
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
function claimAt(src: Record<string, unknown>, name: string): unknown {
  if (Object.hasOwn(src, name)) return src[name];
  return name
    .split('.')
    .reduce<unknown>(
      (at, key) =>
        typeof at === 'object' && at !== null && Object.hasOwn(at, key)
          ? (at as Record<string, unknown>)[key]
          : undefined,
      src,
    );
}

export class Federation {
  private oidcCache = new Map<string, client.Configuration>();
  private jwks = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private auth: AuthService,
    private baseUrl: string,
    private prov: Provisioning = new Provisioning(db, cfg, audit, auth),
  ) {}

  list() {
    return [
      ...this.cfg.auth.oidc.providers.map(p => ({
        id: p.id,
        label: p.label,
        type: 'oidc',
      })),
      ...this.cfg.auth.saml.providers.map(p => ({
        id: p.id,
        label: p.label,
        type: 'saml',
      })),
    ];
  }
  private oidcProvider(id: string) {
    const p = this.cfg.auth.oidc.providers.find(x => x.id === id);
    if (!p)
      throw new AuthError('unknown_provider', 'Unknown sign-in provider', 404);
    return p;
  }
  private async oidcConfig(p: OidcProvider) {
    let c = this.oidcCache.get(p.id);
    if (!c) {
      const secret =
        p.clientSecret ??
        (p.clientSecretEnv ? process.env[p.clientSecretEnv] : undefined);
      // X-21.1: discovery and every later call to this provider (token, user info) go through the outboundHosts check.
      checkOutbound(p.issuer, this.cfg.outboundHosts);
      c = await client.discovery(
        new URL(p.issuer),
        p.clientId,
        secret,
        undefined,
        {
          [client.customFetch]: guardFetch(this.cfg.outboundHosts),
          execute: [
            client.enableNonRepudiationChecks,
            ...(p.allowInsecureHttp ? [client.allowInsecureRequests] : []),
          ],
        },
      );
      this.oidcCache.set(p.id, c);
    }
    return c;
  }
  private redirectUri(id: string, kind: 'oidc' | 'saml') {
    return `${this.baseUrl}/api/auth/${kind}/${id}/${kind === 'oidc' ? 'callback' : 'acs'}`;
  }

  private lastPurge = 0;
  /** Sign-in round-trip records live 10 minutes. Expired ones are deleted at most once a minute, when a new trip starts. */
  private async purgeExpired() {
    if (Date.now() - this.lastPurge < 60_000) return;
    this.lastPurge = Date.now();
    await this.db.query('DELETE FROM challenges WHERE expires_at < now()');
  }

  async oidcStart(id: string, trip: RoundTrip = {}) {
    await this.purgeExpired();
    const p = this.oidcProvider(id);
    const cfg = await this.oidcConfig(p);
    const authorizationEndpoint = cfg.serverMetadata().authorization_endpoint;
    if (typeof authorizationEndpoint !== 'string')
      throw new AuthError(
        'idp_invalid',
        'Identity provider has no authorization endpoint',
        503,
      );
    checkOutbound(authorizationEndpoint, this.cfg.outboundHosts);
    const verifier = client.randomPKCECodeVerifier();
    const challenge = await client.calculatePKCECodeChallenge(verifier);
    const state = client.randomState();
    const nonce = client.randomNonce();
    await this.db.query(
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
      redirect_uri: this.redirectUri(id, 'oidc'),
      scope: p.scopes ?? 'openid email profile groups',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
      nonce,
      // Ask a trusted provider for a phishing-resistant sign-in; only an ID token that says so skips the local key (OpenID Connect Core 1.0 sec. 3.1.2.1).
      ...(p.trustIdpMfa
        ? {
            acr_values: 'phr',
            claims: JSON.stringify({id_token: {auth_time: null}}),
            ...(trip.stepUp
              ? {max_age: String(this.cfg.auth.mfa.stepUpMinutes * 60)}
              : {}),
          }
        : {}),
    });
    return url.href;
  }

  async oidcCallback(
    id: string,
    currentUrl: URL,
    ctx: {ip?: string; ua?: string},
    browser?: string,
  ) {
    const p = this.oidcProvider(id);
    const cfg = await this.oidcConfig(p);
    const state = currentUrl.searchParams.get('state') ?? '';
    // Read and delete in one statement, so two callbacks with the same state cannot both pass.
    const ch = await one<{value: string; expires_at: Date}>(
      this.db,
      "DELETE FROM challenges WHERE id=$1 AND kind='oidc' RETURNING value, expires_at",
      [state],
    );
    if (!ch || new Date(ch.expires_at).getTime() <= Date.now())
      throw new AuthError(
        'bad_state',
        'Sign-in expired or was tampered with',
        400,
      );
    const v = JSON.parse(ch.value);
    if (v.id !== id) throw new AuthError('bad_state', 'Provider mismatch', 400);
    if (!sameBrowser(v.browser, browser))
      throw new AuthError(
        'bad_state',
        'Sign-in must finish in the browser that started it',
        400,
      );
    let tokens;
    try {
      tokens = await client.authorizationCodeGrant(cfg, currentUrl, {
        pkceCodeVerifier: v.verifier,
        expectedState: state,
        expectedNonce: v.nonce,
        ...(v.stepUp ? {maxAge: this.cfg.auth.mfa.stepUpMinutes * 60} : {}),
      });
    } catch {
      // The provider refused (for example, the person is switched off there) or its answer did not check out.
      // A session that came back for its hourly check ends here (DE-7.4).
      if (v.sessionHash && !v.stepUp)
        await this.recheckFailed(v.sessionHash, p.id, 'provider_refused');
      throw new AuthError(
        'idp_refused',
        "Your State sign-in did not let you in. Sign in again, or ask your State's help desk.",
        401,
      );
    }
    const claims = tokens.claims()!;
    return this.finish(
      {...p, kind: 'oidc'},
      {
        sub: String(claims.sub),
        email: typeof claims.email === 'string' ? claims.email : undefined,
        emailVerified: claims.email_verified === true,
        name: claims.name as string | undefined,
        groups: claimAt(claims, this.cfg.auth.idpRoleMapping.claim) as
          string[] | undefined,
        staffRef: this.staffRefOf(claims),
        mfa: Array.isArray(claims.amr) && claims.amr.includes('mfa'),
        acr: typeof claims.acr === 'string' ? claims.acr : undefined,
        authTime:
          typeof claims.auth_time === 'number'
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
  async oidcBackchannelLogout(
    id: string,
    logoutToken: string,
  ): Promise<{ended: number}> {
    const p = this.oidcProvider(id);
    const cfg = await this.oidcConfig(p);
    const meta = cfg.serverMetadata();
    if (!meta.jwks_uri)
      throw new AuthError(
        'bad_logout_token',
        'Provider publishes no signing keys',
        400,
      );
    let keys = this.jwks.get(p.id);
    if (!keys) {
      checkOutbound(meta.jwks_uri, this.cfg.outboundHosts);
      keys = createRemoteJWKSet(new URL(meta.jwks_uri), {
        [joseFetch]: guardFetch(this.cfg.outboundHosts),
      });
      this.jwks.set(p.id, keys);
    }
    let c: JWTPayload;
    try {
      c = (
        await jwtVerify(logoutToken, keys, {
          issuer: meta.issuer,
          audience: p.clientId,
          maxTokenAge: '5 minutes',
          algorithms: ['RS256', 'PS256', 'ES256'],
        })
      ).payload;
    } catch (e) {
      await this.audit.append({
        action: 'auth.backchannel_logout',
        outcome: 'deny',
        detail: {provider: p.id, why: (e as Error).message.slice(0, 120)},
      });
      throw new AuthError('bad_logout_token', 'Logout token is not valid', 400);
    }
    const events = c.events as Record<string, unknown> | undefined;
    const why =
      !events ||
      typeof events !== 'object' ||
      !('http://schemas.openid.net/event/backchannel-logout' in events)
        ? 'no logout event'
        : 'nonce' in c
          ? 'nonce present'
          : !c.sub
            ? 'no subject'
            : !c.jti
              ? 'no token id'
              : null;
    if (why) {
      await this.audit.append({
        action: 'auth.backchannel_logout',
        outcome: 'deny',
        detail: {provider: p.id, why},
      });
      throw new AuthError('bad_logout_token', 'Logout token is not valid', 400);
    }
    const seen = `bcl:${p.id}:${c.jti}`;
    if (await one(this.db, 'SELECT 1 FROM challenges WHERE id=$1', [seen]))
      throw new AuthError(
        'bad_logout_token',
        'Logout token was already used',
        400,
      );
    await this.db.query(
      "INSERT INTO challenges (id, kind, value, expires_at) VALUES ($1,'bcl','',$2)",
      [seen, new Date(Date.now() + 10 * 60_000)],
    );
    const u = await one<{id: string}>(
      this.db,
      'SELECT id FROM users WHERE agency_id=$1 AND idp_issuer=$2 AND idp_subject=$3',
      [this.cfg.agencyId, p.issuer, String(c.sub)],
    );
    if (!u) {
      await this.audit.append({
        action: 'auth.backchannel_logout',
        outcome: 'success',
        detail: {provider: p.id, matched: false},
      });
      return {ended: 0};
    }
    const ended = (
      await q<{'1': number}>(
        this.db,
        'SELECT 1 FROM sessions WHERE user_id=$1 AND revoked_at IS NULL',
        [u.id],
      )
    ).length;
    await this.auth.revokeSessions(u.id);
    await this.audit.append({
      actorId: u.id,
      action: 'auth.backchannel_logout',
      resourceType: 'user',
      resourceId: u.id,
      outcome: 'success',
      detail: {provider: p.id, ended},
    });
    return {ended};
  }

  private samlFor(id: string, requestId?: string) {
    const p = this.cfg.auth.saml.providers.find(x => x.id === id);
    if (!p)
      throw new AuthError('unknown_provider', 'Unknown sign-in provider', 404);
    return {
      p,
      saml: new SAML({
        entryPoint: p.entryPoint,
        issuer: p.issuer,
        idpCert: p.idpCert,
        callbackUrl: p.callbackUrl || this.redirectUri(id, 'saml'),
        wantAssertionsSigned: true,
        wantAuthnResponseSigned: false,
        audience: p.issuer,
        ...(p.idpEntityId ? {idpIssuer: p.idpEntityId} : {}),
        signatureAlgorithm: 'sha256',
        digestAlgorithm: 'sha256',
        // Only answers to this platform's own requests are accepted; unrequested (IdP-initiated) responses are refused.
        validateInResponseTo: ValidateInResponseTo.always,
        requestIdExpirationPeriodMs: CHALLENGE_MS,
        cacheProvider: new SamlRequestIds(this.db),
        ...(requestId ? {generateUniqueId: () => requestId} : {}),
      }),
    };
  }
  async samlStart(id: string, trip: RoundTrip = {}) {
    await this.purgeExpired();
    // XML ids must not start with a digit, hence the underscore.
    const requestId = '_' + randomUUID().replace(/-/g, '');
    const {saml} = this.samlFor(id, requestId);
    await this.db.query(
      "INSERT INTO challenges (id, kind, value, expires_at) VALUES ($1,'saml',$2,$3)",
      [
        'samltrip:' + requestId,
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
  async samlAcs(
    id: string,
    body: {SAMLResponse: string},
    ctx: {ip?: string; ua?: string},
    browser?: string,
  ) {
    const {p, saml} = this.samlFor(id);
    let profile;
    try {
      ({profile} = await saml.validatePostResponseAsync(body));
    } catch {
      await this.samlFailedTrip(id, body, browser);
      throw new AuthError(
        'saml_invalid',
        'Sign-in response was not valid',
        400,
      );
    }
    if (!profile)
      throw new AuthError(
        'saml_invalid',
        'Sign-in response was not valid',
        400,
      );
    // Each signed assertion is used once, whatever response carries it (SAML 2.0 Profiles sec. 4.1.4.5). Its id is kept for 10 minutes,
    // longer than the provider's assertion lifetime.
    const assertion = profile.getAssertion?.()?.Assertion as
      {$?: {ID?: string}} | undefined;
    const assertionId = assertion?.$?.ID;
    const fresh = assertionId
      ? await one<{id: string}>(
          this.db,
          "INSERT INTO challenges (id, kind, value, expires_at) VALUES ($1,'saml_assertion','used',$2) ON CONFLICT (id) DO NOTHING RETURNING id",
          [
            'samlassert:' + String(assertionId).slice(0, 200),
            new Date(Date.now() + CHALLENGE_MS),
          ],
        )
      : null;
    if (!fresh)
      throw new AuthError(
        'saml_invalid',
        'Sign-in response was not valid',
        400,
      );
    // Each request is answered once: the round-trip row for this request id is deleted as it is read.
    const tripRow = await one<{value: string; expires_at: Date}>(
      this.db,
      "DELETE FROM challenges WHERE id=$1 AND kind='saml' RETURNING value, expires_at",
      ['samltrip:' + String(profile.inResponseTo ?? '')],
    );
    const trip = tripRow ? JSON.parse(tripRow.value) : null;
    if (
      !tripRow ||
      !trip ||
      trip.id !== id ||
      new Date(tripRow.expires_at).getTime() <= Date.now()
    )
      throw new AuthError(
        'saml_invalid',
        'Sign-in response was not valid',
        400,
      );
    if (!sameBrowser(trip.browser, browser))
      throw new AuthError(
        'bad_state',
        'Sign-in must finish in the browser that started it',
        400,
      );
    const attrs = (profile.attributes ?? {}) as Record<string, unknown>;
    const email = (profile.email ?? attrs.email) as string | undefined;
    const groups = p.groupAttribute
      ? ([] as string[]).concat((attrs[p.groupAttribute] ?? []) as string[])
      : undefined;
    return this.finish(
      {...p, kind: 'saml'},
      {
        sub: String(profile.nameID),
        email,
        // SAML has no standard "verified" flag, so a SAML email never links an existing account (NIST SP 800-63C-4 sec. 3.8.2).
        emailVerified: false,
        // The NameID is an opaque identifier, so it is never shown as the person's name.
        name: samlName(attrs) ?? email,
        groups,
        staffRef: this.staffRefOf(attrs),
        mfa: false,
      },
      ctx,
      {returnTo: trip.returnTo, sessionHash: trip.sessionHash},
    );
  }

  /**
   * A SAML answer that failed its checks (for example, the provider refused the person). When it names a round trip this browser started for the
   * hourly check, that trip is used up and its session ends, as an OIDC refusal does (DE-7.4). The request id is read from the unchecked answer,
   * so it only selects a trip that the same browser's cookie must also match; nothing is granted from it.
   */
  private async samlFailedTrip(
    id: string,
    body: {SAMLResponse?: string},
    browser?: string,
  ) {
    let reqId: string | undefined;
    try {
      reqId = /\bInResponseTo="([A-Za-z0-9_-]{1,100})"/.exec(
        Buffer.from(String(body.SAMLResponse ?? ''), 'base64').toString('utf8'),
      )?.[1];
    } catch {
      return;
    }
    if (!reqId) return;
    const row = await one<{value: string}>(
      this.db,
      "SELECT value FROM challenges WHERE id=$1 AND kind='saml'",
      ['samltrip:' + reqId],
    );
    const trip = row ? JSON.parse(row.value) : null;
    if (
      !trip ||
      trip.id !== id ||
      !trip.sessionHash ||
      !sameBrowser(trip.browser, browser)
    )
      return;
    await this.db.query("DELETE FROM challenges WHERE id=$1 AND kind='saml'", [
      'samltrip:' + reqId,
    ]);
    await this.recheckFailed(trip.sessionHash, id, 'provider_refused');
  }

  /** The person's id in the eligibility system, from the claim or attribute the State names. */
  private staffRefOf(src: Record<string, unknown>): string | undefined {
    const name = this.cfg.auth.idpStaffRefClaim;
    const v = name ? claimAt(src, name) : undefined;
    return typeof v === 'string' && v.trim()
      ? v.trim().slice(0, 60)
      : undefined;
  }

  /** Ends the session whose hourly check failed and records why (DE-7.4; NIST 800-53 AC-2(4)). */
  private async recheckFailed(
    sessionHash: string,
    provider: string,
    reason: string,
  ) {
    const ended = await this.auth.endSession(sessionHash);
    await this.audit.append({
      actorId: ended,
      action: 'auth.recheck',
      outcome: 'failure',
      detail: {provider, reason},
    });
  }

  private async finish(
    p: (OidcProvider | SamlProvider) & {kind: 'oidc' | 'saml'},
    id: Asserted & {mfa: boolean; acr?: string; authTime?: Date},
    ctx: {ip?: string; ua?: string},
    trip: RoundTrip = {},
  ): Promise<{
    token: string;
    csrf: string;
    stage: string;
    returnTo?: string;
  }> {
    const ref: ProviderRef = {
      id: p.id,
      kind: p.kind,
      issuer: p.kind === 'oidc' ? (p as OidcProvider).issuer : samlIssuerOf(p),
      jitProvision: !!p.jitProvision,
      accountResolution: p.accountResolution ?? 'subject',
    };
    const returnTo = safeReturnTo(trip.returnTo);
    if (trip.stepUp) {
      const bound = await one<{id: string}>(
        this.db,
        `SELECT u.id FROM users u JOIN sessions s ON s.user_id=u.id
         WHERE s.id_hash=$1 AND s.idp_provider=$2 AND s.stage='full'
           AND s.revoked_at IS NULL AND s.absolute_expires>now()
           AND u.agency_id=$3 AND u.idp_issuer=$4 AND u.idp_subject=$5`,
        [trip.sessionHash, p.id, this.cfg.agencyId, ref.issuer, id.sub],
      );
      if (!bound)
        throw new AuthError(
          'step_up_identity_changed',
          'Confirm this action using the same agency account you signed in with.',
          401,
        );
    }
    let u;
    try {
      u = await this.prov.resolveAtSignIn(ref, id);
    } catch (e) {
      // The hourly check failed (switched off, no role left, identity removed): the session that asked for it ends now.
      if (trip.sessionHash && !trip.stepUp)
        await this.recheckFailed(
          trip.sessionHash,
          p.id,
          (e as AuthError).code ?? 'refused',
        );
      throw e;
    }
    if (trip.stepUp) {
      const providerFactor = await this.providerSecondFactor(p, id, u.id);
      const authTime = id.authTime;
      const maxAge = this.cfg.auth.mfa.stepUpMinutes * 60_000;
      if (
        !trip.sessionHash ||
        !providerFactor ||
        !authTime ||
        authTime.getTime() > Date.now() + 60_000 ||
        Date.now() - authTime.getTime() > maxAge
      )
        throw new AuthError(
          'step_up_assurance_required',
          'The agency sign-in did not confirm the required recent sign-in step.',
          403,
        );
      const confirmed = await this.auth.confirmStepUpFromProvider(
        trip.sessionHash,
        u.id,
        p.id,
        authTime,
      );
      if (!confirmed)
        throw new AuthError(
          'step_up_session_changed',
          'Your sign-in changed before it could confirm this action. Try again.',
          401,
        );
      await this.audit.append({
        actorId: u.id,
        action: 'auth.mfa.stepup',
        outcome: 'success',
        detail: {provider: p.id, assurance: providerFactor, acr: id.acr},
      });
      return {...confirmed, stage: 'full', returnTo};
    }
    if (trip.sessionHash) {
      const kept = await this.auth.confirmFromProvider(
        trip.sessionHash,
        u.id,
        p.id,
      );
      if (kept) {
        await this.audit.append({
          actorId: u.id,
          action: 'auth.recheck',
          outcome: 'success',
          detail: {provider: p.id},
        });
        return {...kept, stage: 'full', returnTo};
      }
      // Another person signed in at the provider, or the session ended meanwhile: the old session ends and this becomes a normal sign-in.
      const ended = await this.auth.endSession(trip.sessionHash);
      if (ended)
        await this.audit.append({
          actorId: ended,
          action: 'auth.recheck',
          outcome: 'failure',
          detail: {
            provider: p.id,
            reason: ended === u.id ? 'session_not_kept' : 'other_person',
          },
        });
    }
    const viaProvider = await this.providerSecondFactor(p, id, u.id);
    const skipLocal = viaProvider !== null;
    const has = await this.auth.hasMfa(u.id);
    const stage = skipLocal ? 'full' : has ? 'pending' : 'enroll';
    const s = await this.auth.newSession(
      u.id,
      stage,
      ctx,
      skipLocal ? 2 : 1,
      p.id,
      true,
      skipLocal ? id.authTime : undefined,
    );
    await this.audit.append({
      actorId: u.id,
      action: 'auth.federated',
      outcome: 'success',
      detail: {
        provider: p.id,
        next: stage,
        ...(viaProvider ? {secondFactor: viaProvider, acr: id.acr} : {}),
      },
    });
    return {...s, stage, returnTo};
  }

  /**
   * Whether the provider's own sign-in stands in for the local second factor, and why. Only an OIDC provider with trustIdpMfa counts.
   * "acr" when the ID token says acr "phr" or "phrh" (phishing resistant, NIST SP 800-63B-4 sec. 2.2.2). "amr" when it says only amr "mfa", which counts
   * only for a person who may use app codes (every role in auth.mfa.appCodeRoles). SAML never counts: the person also uses a local passkey or key.
   */
  private async providerSecondFactor(
    p: (OidcProvider | SamlProvider) & {kind: 'oidc' | 'saml'},
    id: {mfa: boolean; acr?: string; authTime?: Date},
    userId: string,
  ): Promise<'acr' | 'amr' | null> {
    if (p.kind !== 'oidc' || !p.trustIdpMfa) return null;
    if (
      !id.authTime ||
      id.authTime.getTime() > Date.now() + 60_000 ||
      Date.now() - id.authTime.getTime() >
        this.cfg.auth.mfa.stepUpMinutes * 60_000
    )
      return null;
    if (id.acr && PHISHING_RESISTANT_ACR.includes(id.acr)) return 'acr';
    if (id.mfa && !(await this.auth.keyOnly(userId))) return 'amr';
    return null;
  }
}
