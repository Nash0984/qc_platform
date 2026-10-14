// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for SCIM 2.0 (RFC 7643 and 7644): the eligibility system's identity provider looks up users, switches them off or on, and sends its eligibility workers and supervisors with their staff id, manager and group; switching off ends every live session.
 * @module routes/scim
 * @see DE-7.4 (named in this file)
 * @remarks
 * Data handled: User email, display name and status, and for IEE staff the staff id (employeeNumber) and manager id from the SCIM enterprise extension. Protection: bearer token from SCIM_TOKEN compared by hash in constant time; the audit entry holds no personal data beyond the user id.
 * Access: none from the role system; the SCIM bearer token (SCIM_TOKEN, at least 32 characters) is the credential, and the endpoint is closed when it is unset.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/client.js';
import { one, q } from '../db/client.js';
import type { TenantConfig } from '../config.js';
import type { Audit } from '../audit/chain.js';
import type { AuthService } from '../auth/service.js';
import { token } from '../auth/crypto.js';

const SCHEMA_USER = 'urn:ietf:params:scim:schemas:core:2.0:User';
const SCHEMA_ENTERPRISE = 'urn:ietf:params:scim:schemas:extension:enterprise:2.0:User';
const SCIM_ERROR = 'urn:ietf:params:scim:api:messages:2.0:Error';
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
  const COLS = 'id,email,display_name,status,staff_ref,staff_manager_ref,office';
  const shape = (u: any) => ({ schemas: u.staff_ref ? [SCHEMA_USER, SCHEMA_ENTERPRISE] : [SCHEMA_USER], id: u.id, userName: u.email, active: u.status === 'active', displayName: u.display_name, ...(u.staff_ref ? { [SCHEMA_ENTERPRISE]: { employeeNumber: u.staff_ref, ...(u.office ? { department: u.office } : {}), ...(u.staff_manager_ref ? { manager: { value: u.staff_manager_ref } } : {}) } } : {}) });
  /** RFC 7644 s.3.1: SCIM clients send application/scim+json, and the server answers with it. Fastify only reads application/json unless told. */
  app.addContentTypeParser('application/scim+json', { parseAs: 'string' }, (_req, body, done) => { try { done(null, body ? JSON.parse(body as string) : {}); } catch { const e: any = new Error('Body is not valid JSON'); e.statusCode = 400; done(e, undefined); } });
  const fail = (reply: any, status: number, detail: string) => reply.status(status).send({ schemas: [SCIM_ERROR], status: String(status), detail });
  /** Groups from the eligibility system to the IEE staff roles. Only roles flagged staffScoped can arrive this way. */
  const ieeRolesOf = (groups: string[]): { roles: string[]; other: string[] } => {
    const all = new Set<string>(); for (const g of groups) for (const r of d.cfg.auth.idpRoleMapping.map[g] ?? []) all.add(r);
    return { roles: [...all].filter((r) => d.cfg.roles[r]?.staffScoped), other: [...all].filter((r) => !d.cfg.roles[r]?.staffScoped) };
  };
  const guard = (req: any, reply: any) => { if (!authorised(req.headers)) { reply.status(401).send({ schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'], status: '401', detail: 'Unauthorized' }); return false; } return true; };

  app.get('/scim/v2/Users', async (req, reply) => {
    if (!guard(req, reply)) return;
    const m = /userName eq "([^"]+)"/i.exec(String((req.query as any).filter ?? ''));
    const rows = m ? await q<any>(d.db, `SELECT ${COLS} FROM users WHERE tenant_id=$1 AND lower(email)=lower($2)`, [d.cfg.tenantId, m[1]]) : [];
    return { schemas: ['urn:ietf:params:scim:api:messages:2.0:ListResponse'], totalResults: rows.length, Resources: rows.map(shape) };
  });
  app.get('/scim/v2/Users/:id', async (req, reply) => {
    if (!guard(req, reply)) return;
    const u = await one<any>(d.db, `SELECT ${COLS} FROM users WHERE id=$1 AND tenant_id=$2`, [(req.params as any).id, d.cfg.tenantId]);
    return u ? shape(u) : reply.status(404).send({ schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'], status: '404', detail: 'Not found' });
  });
  // The eligibility system sends a new worker or supervisor. The account has no password; the person signs in through the eligibility system's own sign-in and is matched by email.
  app.post('/scim/v2/Users', async (req, reply) => {
    if (!guard(req, reply)) return;
    const b: any = req.body ?? {};
    const ext = b[SCHEMA_ENTERPRISE] ?? {};
    const email = String(b.userName ?? '').trim().toLowerCase();
    const staffRef = String(ext.employeeNumber ?? '').trim();
    const groups = ([] as any[]).concat(b.groups ?? []).map((g) => String(g?.value ?? g?.display ?? g));
    if (!/.+@.+/.test(email)) return fail(reply, 400, 'userName must be the work email address');
    if (!staffRef || staffRef.length > 60) return fail(reply, 400, 'The enterprise extension must carry employeeNumber, the person\'s staff id in the eligibility system');
    const { roles, other } = ieeRolesOf(groups);
    if (other.length) return fail(reply, 400, `These groups map to roles that cannot be set through SCIM: ${other.join(', ')}`);
    if (!roles.length) return fail(reply, 400, 'No group maps to an eligibility staff role');
    if (await one(d.db, 'SELECT 1 AS x FROM users WHERE tenant_id=$1 AND lower(email)=lower($2)', [d.cfg.tenantId, email])) return fail(reply, 409, 'A user with this userName already exists');
    const id = await d.auth.createUser({ email, name: String(b.displayName ?? email).slice(0, 120), roles, kind: 'human', password: token(24) + 'Aa1!', staffRef, office: ext.department ? String(ext.department).slice(0, 60) : undefined, viaIdp: true, actorId: 'scim' });
    await d.db.query('UPDATE users SET password_hash=NULL, staff_manager_ref=$2 WHERE id=$1', [id, ext.manager?.value ? String(ext.manager.value).slice(0, 60) : null]);
    await d.audit.append({ actorId: 'scim', actorRoles: ['service'], action: 'user.provision', resourceType: 'user', resourceId: id, outcome: 'success', detail: { via: 'scim', roles } });
    const u = await one<any>(d.db, `SELECT ${COLS} FROM users WHERE id=$1`, [id]);
    return reply.status(201).send(shape(u));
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
    const u = await one<any>(d.db, `SELECT ${COLS} FROM users WHERE id=$1 AND tenant_id=$2`, [id, d.cfg.tenantId]);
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
