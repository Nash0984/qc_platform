// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for minimal SCIM 2.0: the identity provider looks up users and switches them off or on; switching off ends every live session.
 * @module routes/scim
 * @see DE-7.4 (named in this file)
 * @remarks
 * Data handled: User email, display name and status. Protection: bearer token from SCIM_TOKEN compared by hash in constant time; the audit entry holds no personal data beyond the user id.
 * Access: none from the role system; the SCIM bearer token (SCIM_TOKEN, at least 32 characters) is the credential, and the endpoint is closed when it is unset.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/client.js';
import { one, q } from '../db/client.js';
import type { TenantConfig } from '../config.js';
import type { Audit } from '../audit/chain.js';
import type { AuthService } from '../auth/service.js';

const SCHEMA_USER = 'urn:ietf:params:scim:schemas:core:2.0:User';
const sha = (s: string) => createHash('sha256').update(s).digest();

/**
 * Minimal SCIM 2.0 (DE-7.4): the identity provider looks users up and switches them off or on. Switching off ends every live session at once.
 * Creating users stays with sign-in provisioning, where a role mapping decides what they can do. The bearer token comes from SCIM_TOKEN; with none set, the endpoint is closed.
 */
export function registerScimRoutes(app: FastifyInstance, d: { db: Db; cfg: TenantConfig; audit: Audit; auth: AuthService }): void {
  const authorised = (h: Record<string, unknown>) => {
    const want = process.env.SCIM_TOKEN;
    const got = String(h.authorization ?? '').replace(/^Bearer\s+/i, '');
    return !!want && want.length >= 32 && timingSafeEqual(sha(got), sha(want));
  };
  const shape = (u: any) => ({ schemas: [SCHEMA_USER], id: u.id, userName: u.email, active: u.status === 'active', displayName: u.display_name });
  const guard = (req: any, reply: any) => { if (!authorised(req.headers)) { reply.status(401).send({ schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'], status: '401', detail: 'Unauthorized' }); return false; } return true; };

  app.get('/scim/v2/Users', async (req, reply) => {
    if (!guard(req, reply)) return;
    const m = /userName eq "([^"]+)"/i.exec(String((req.query as any).filter ?? ''));
    const rows = m ? await q<any>(d.db, 'SELECT id,email,display_name,status FROM users WHERE tenant_id=$1 AND lower(email)=lower($2)', [d.cfg.tenantId, m[1]]) : [];
    return { schemas: ['urn:ietf:params:scim:api:messages:2.0:ListResponse'], totalResults: rows.length, Resources: rows.map(shape) };
  });
  app.get('/scim/v2/Users/:id', async (req, reply) => {
    if (!guard(req, reply)) return;
    const u = await one<any>(d.db, 'SELECT id,email,display_name,status FROM users WHERE id=$1 AND tenant_id=$2', [(req.params as any).id, d.cfg.tenantId]);
    return u ? shape(u) : reply.status(404).send({ schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'], status: '404', detail: 'Not found' });
  });
  app.patch('/scim/v2/Users/:id', async (req, reply) => {
    if (!guard(req, reply)) return;
    const id = (req.params as any).id as string;
    const ops = ((req.body as any)?.Operations ?? []) as { op?: string; path?: string; value?: unknown }[];
    let active: boolean | undefined;
    for (const o of ops) {
      if (/^replace$/i.test(o.op ?? '') && o.path === 'active') active = o.value === true || o.value === 'true';
      else if (/^replace$/i.test(o.op ?? '') && !o.path && o.value && typeof o.value === 'object' && 'active' in (o.value as object)) active = (o.value as any).active === true || (o.value as any).active === 'true';
    }
    const u = await one<any>(d.db, 'SELECT id,email,display_name,status FROM users WHERE id=$1 AND tenant_id=$2', [id, d.cfg.tenantId]);
    if (!u) return reply.status(404).send({ schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'], status: '404', detail: 'Not found' });
    if (active === undefined) return shape(u);
    // Only an on/off switch between active and disabled. A user waiting for first sign-in stays pending.
    if (u.status === 'pending') return reply.status(409).send({ schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'], status: '409', detail: 'User has not signed in yet' });
    const to = active ? 'active' : 'disabled';
    await d.db.query('UPDATE users SET status=$2 WHERE id=$1', [id, to]);
    if (!active) await d.auth.revokeSessions(id);
    await d.audit.append({ actorId: 'scim', actorRoles: ['service'], action: active ? 'user.enable' : 'user.disable', resourceType: 'user', resourceId: id, outcome: 'success', detail: { via: 'scim' } });
    return shape({ ...u, status: to });
  });
}
