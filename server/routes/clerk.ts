// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Same-origin Clerk exchange and explicit identity linking.
 * @module routes/clerk
 * @remarks
 * Data handled: verified provider identifiers; browser session cookies remain HttpOnly.
 * Access: exchange needs Clerk authentication; links also need a full QC session, CSRF and fresh MFA.
 */
import type {Hub} from './hub.js';
import {
  ClerkAccounts,
  clerkVerifier,
  type ClerkVerifier,
} from '../auth/clerk.js';
import {AuthError} from '../auth/service.js';
import {sha256} from '../auth/crypto.js';
import {one} from '../db/client.js';

export function installClerk(h: Hub, verify?: ClerkVerifier) {
  const {app, d, auth, audit, need, setCookie, ctxOf} = h;
  const enabled = !!verify || !!process.env.CLERK_SECRET_KEY;
  if (!enabled) return;
  if (!verify) {
    const production =
      d.cfg.environment === 'production' ||
      process.env.NODE_ENV === 'production';
    const key = process.env.CLERK_PUBLISHABLE_KEY ?? '';
    if (!key || !process.env.CLERK_SECRET_KEY)
      throw new Error('Clerk requires both configured server keys.');
    if (production !== key.startsWith('pk_live_'))
      throw new Error(
        'Clerk development and production instances must remain separate. Configure the keys for this environment.',
      );
  }
  const verifier = verify ?? clerkVerifier(d.baseUrl);
  const accounts = new ClerkAccounts(d.db, audit, auth, d.cfg.agencyId);
  const verified = new WeakMap<object, Awaited<ReturnType<ClerkVerifier>>>();
  const unavailable = new WeakSet<object>();
  const isApi = (req: Parameters<ClerkVerifier>[0]) =>
    (req.routeOptions.url ?? req.url).startsWith('/api/');
  // onRequest precedes the gate's preHandler; cookies are verified without granting application authorization.
  app.addHook('onRequest', async req => {
    if (!isApi(req)) return;
    // A provider outage must not lock the native software-owner recovery path.
    try {
      verified.set(req, await verifier(req));
    } catch {
      verified.set(req, null);
      unavailable.add(req);
    }
  });
  const identity = (req: Parameters<ClerkVerifier>[0]) => {
    if (unavailable.has(req))
      throw new AuthError(
        'clerk_unavailable',
        'Clerk could not verify this sign-in. Try again or use your existing platform credentials.',
        503,
      );
    const i = verified.get(req);
    if (!i || i.expiresAt.getTime() <= Date.now())
      throw new AuthError('clerk_required', 'Sign in to Clerk first.', 401);
    return i;
  };
  // preValidation runs before the gate's preHandler and the full-session authorization checks.
  app.addHook('preValidation', async req => {
    // Public HTML/assets do not carry provider verification and must not revoke a bound session on reload.
    if (!isApi(req)) return;
    const secure = d.secureCookies ?? new URL(d.baseUrl).protocol === 'https:';
    const name = (secure ? '__Host-' : '') + d.cfg.auth.session.cookie;
    const token = req.cookies[name];
    if (!token) return;
    const s = await one<{id_hash: string; user_id: string}>(
      d.db,
      'SELECT id_hash,user_id FROM sessions WHERE id_hash=$1 AND clerk_session_id IS NOT NULL AND revoked_at IS NULL',
      [sha256(token)],
    );
    if (s) {
      if (unavailable.has(req))
        throw new AuthError(
          'clerk_unavailable',
          'Clerk could not verify this sign-in. Try again or use your existing platform credentials.',
          503,
        );
      const valid = await accounts.validateSession(
        {idHash: s.id_hash, userId: s.user_id},
        verified.get(req) ?? null,
      );
      if (!valid) req.sess = undefined;
    }
  });
  const sameOrigin = (req: Parameters<ClerkVerifier>[0]) => {
    if (req.headers.origin !== new URL(d.baseUrl).origin)
      throw new AuthError(
        'cross_site',
        'Open QC Platform in its own tab and try again.',
        403,
      );
  };
  app.post(
    '/api/auth/clerk/session',
    {
      config: {public: true, rateLimit: {max: 20, timeWindow: '1 minute'}},
      schema: {security: [{clerkSession: []}]},
    },
    async (req, reply) => {
      sameOrigin(req);
      const i = identity(req);
      if (req.sess)
        throw new AuthError(
          'session_exists',
          'Sign out of the current platform session before switching accounts.',
          409,
        );
      const s = await accounts.signIn(i, ctxOf(req));
      setCookie(reply, s.token);
      return {stage: s.stage, csrf: s.csrf};
    },
  );
  app.post('/api/auth/clerk/link', async req => {
    sameOrigin(req);
    const s = need(req);
    await accounts.link(s, identity(req), d.cfg.auth.mfa.stepUpMinutes);
    return {ok: true};
  });
  app.get('/api/auth/clerk/link', async req => {
    const s = need(req);
    const row = await d.db.query(
      'SELECT linked_at FROM clerk_identities WHERE agency_id=$1 AND user_id=$2',
      [d.cfg.agencyId, s.userId],
    );
    return {linked: row.rows.length > 0, clerkSignedIn: !!verified.get(req)};
  });
}
