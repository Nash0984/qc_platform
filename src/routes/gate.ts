// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The gate in front of every request: security headers, the error handler, the session, CSRF and sign-in stage checks, and the helpers that say who is calling.
 * @module routes/gate
 * @remarks
 * Data handled: Session tokens are read from an HttpOnly cookie and looked up hashed; service keys are checked here before any route runs. Error replies never include internal detail.
 * Access: checks sign-in, CSRF and completed multi-factor sign-in for every /api route except the short public list; service keys skip cookies and CSRF but must be valid.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Principal } from '../policy/permissions.js';
import { AuthError, type AuthService } from '../auth/service.js';
import { DomainError } from '../domain/cases.js';
import type { Deps } from './hub.js';

export function installGate(app: FastifyInstance, d: Deps, auth: AuthService, secure: boolean) {
  const cookieName = d.cfg.auth.session.cookie;
  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff').header('X-Frame-Options', 'DENY').header('Referrer-Policy', 'no-referrer');
    // Case data is never cached. The one exception is the built web app, whose static handler sets its own caching below.
    if (!reply.getHeader('cache-control')) reply.header('Cache-Control', 'no-store');
    reply
      .header('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    if (secure) reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  });

  app.setErrorHandler((err: any, _req, reply) => {
    if (err instanceof AuthError || err instanceof DomainError) return reply.status(err.status).send({ error: err.code, message: err.message, detail: (err as any).extra });
    if (err instanceof z.ZodError) return reply.status(400).send({ error: 'invalid_input', message: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
    if (err.statusCode && err.statusCode < 500) return reply.status(err.statusCode).send({ error: err.code ?? 'bad_request', message: err.message });
    console.error(err);
    return reply.status(500).send({ error: 'server_error', message: 'Something went wrong' });
  });

  const ctxOf = (req: FastifyRequest) => ({ ip: req.ip, ua: String(req.headers['user-agent'] ?? '') });
  const setCookie = (reply: FastifyReply, tok: string) => reply.setCookie(cookieName, tok, { httpOnly: true, sameSite: 'strict', secure, path: '/', maxAge: d.cfg.auth.session.absoluteHours * 3600 });

  // Principals the gate has already resolved from a valid API key, so a route does not look the key up twice.
  const keyed = new WeakMap<object, Principal>();
  // session + CSRF + stage enforcement
  app.addHook('preHandler', async (req, reply) => {
    req.sess = await auth.getSession(req.cookies[cookieName]);
    const url = req.url.split('?')[0];
    if (!url.startsWith('/api/')) return;
    const pub = ['/api/auth/login', '/api/auth/me', '/api/auth/providers', '/api/health', '/api/config/public', '/api/notifications/inbound'].includes(url) || url.startsWith('/scim/v2/') || url.startsWith('/api/auth/oidc/') || url.startsWith('/api/auth/saml/');
    // Service principals use API keys: no cookies, no CSRF, no MFA stage. The key must still be valid here, so a route that
    // forgets to check who is calling cannot be opened by sending any header that merely starts with "Bearer qcp_".
    // The sign-in routes under /api/auth/ are session-only, so a key is not accepted there.
    const authorization = String(req.headers.authorization ?? '');
    if (!pub && authorization.startsWith('Bearer qcp_') && !url.startsWith('/api/auth/')) {
      const p = await auth.principalFromApiKey(authorization.slice(7));
      if (!p) return reply.status(401).send({ error: 'bad_key', message: 'Invalid API key' });
      keyed.set(req, p);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.sess && !url.startsWith('/api/auth/login')) {
      if (req.headers['x-csrf-token'] !== req.sess.csrf) return reply.status(403).send({ error: 'csrf', message: 'Missing or invalid CSRF token' });
    }
    if (pub) return;
    if (!req.sess) return reply.status(401).send({ error: 'unauthenticated', message: 'Sign in required' });
    if (req.sess.stage !== 'full' && !url.startsWith('/api/auth/') ) return reply.status(403).send({ error: 'mfa_required', message: 'Complete multi-factor authentication first', stage: req.sess.stage });
  });

  const need = (req: FastifyRequest) => { if (!req.sess || req.sess.stage !== 'full') throw new AuthError('unauthenticated', 'Sign in required', 401); return req.sess; };
  const principalOf = async (req: FastifyRequest) => {
    const resolved = keyed.get(req); if (resolved) return resolved;
    const h = String(req.headers.authorization ?? '');
    if (h.startsWith('Bearer qcp_')) { const p = await auth.principalFromApiKey(h.slice(7)); if (!p) throw new AuthError('bad_key', 'Invalid API key', 401); return p; }
    return need(req).principal;
  };
  return { ctxOf, setCookie, need, principalOf };
}
