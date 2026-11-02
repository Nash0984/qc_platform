// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Administration routes: accounts, roles, service keys, the sign-in reset after a lost passkey or security key, the configuration view, and the audit log and its check.
 * @module routes/admin
 * @remarks
 * Data handled: Account details (names, emails, roles, reviewer grades) and the audit log, shown with the name of the person behind each entry. No case data.
 * Access: user:admin for accounts and roles. The break-glass account is turned on, given roles and has its sign-in reset only through the break-glass routes, so those routes here refuse it; turning it off here goes through BreakGlassService.stop, which ends its open request. user:reset_sign_in with gate HG-13 for the sign-in reset (checked in AuthService.resetSignIn), config:read for the configuration view, audit:read for the log and audit:verify for the check.
 */
import type {Hub} from './hub.js';
import {z} from 'zod';
import {one, q} from '../db/client.js';
import {AuthError} from '../auth/service.js';
import {DomainError} from '../domain/cases.js';

/** What a person without user:admin is told when they try to change an account. */
const NOT_ADMIN =
  'Your role cannot manage accounts. Ask a system administrator to make the change.';

/** The break-glass account changes only through BreakGlassService, where two other people approve each use (CWE-863). Refuses and logs any other change. */
async function refuseBreakGlass(
  h: Hub,
  actorId: string,
  userId: string,
  action: string,
): Promise<void> {
  if (!(await h.bg.isAccount(userId))) return;
  await h.audit.append({
    actorId,
    action,
    resourceType: 'user',
    resourceId: userId,
    outcome: 'deny',
    detail: {reason: 'break_glass_account'},
  });
  throw new DomainError(
    'break_glass_account',
    'This is the emergency account. Change it on the Emergency access page, where two other people approve each use.',
    403,
  );
}

export function registerAdminRoutes(h: Hub): void {
  const {app, d, audit, auth, principalOf} = h;
  /** At least two people must keep receiving security notices (NIST 800-53 AC-2(12)(b)), so a notice about either still reaches someone. */
  const keepWatchers = async (
    actorId: string,
    userId: string,
    newRoles?: string[],
  ) => {
    const am = d.cfg.accountManagement;
    const watchRoles = [...am.notifyRoles, ...am.fallbackRoles];
    const isWatcher = !!(await one(
      d.db,
      'SELECT 1 AS x FROM user_roles WHERE user_id=$1 AND role_id = ANY($2)',
      [userId, watchRoles],
    ));
    if (!isWatcher || (newRoles && newRoles.some(r => watchRoles.includes(r))))
      return;
    if ((await auth.watchersLeftWithout(userId)) >= 2) return;
    await audit.append({
      actorId,
      action: 'user.change',
      resourceType: 'user',
      resourceId: userId,
      outcome: 'deny',
      detail: {why: 'too few left to receive security notices'},
    });
    throw new DomainError(
      'last_watchers',
      'This would leave fewer than two people to receive security notices. Give another person the security manager or security auditor role first.',
      409,
    );
  };
  // ---------- administration: accounts, roles, audit (no case access) ----------
  app.get('/api/admin/users', async req => {
    const p = await principalOf(req);
    if (!auth.policy.has(p, 'user:admin'))
      throw new AuthError('forbidden', NOT_ADMIN, 403);
    const rows = await q<{
      id: string;
      email: string;
      display_name: string;
      kind: 'human' | 'service';
      status: 'active' | 'disabled' | 'pending';
      office: string | null;
      locked_until: Date | null;
      grade: string | null;
      roles: string | null;
      totp: boolean;
      keys: number | null;
    }>(
      d.db,
      `SELECT u.id, u.email, u.display_name, u.kind, u.status, u.office, u.locked_until, u.grade,
      (SELECT string_agg(role_id, ',') FROM user_roles WHERE user_id=u.id) AS roles,
      EXISTS(SELECT 1 FROM totp_secrets t WHERE t.user_id=u.id AND t.confirmed_at IS NOT NULL) AS totp,
      (SELECT COUNT(*) FROM webauthn_credentials w WHERE w.user_id=u.id) AS keys FROM users u WHERE u.agency_id=$1 ORDER BY u.display_name`,
      [d.cfg.agencyId],
    );
    return rows.map(r => ({
      ...r,
      roles: (r.roles ?? '').split(',').filter(Boolean),
      keys: Number(r.keys),
    }));
  });
  app.post('/api/admin/users', async req => {
    const p = await principalOf(req);
    if (!auth.policy.has(p, 'user:admin')) {
      await audit.append({
        actorId: p.id,
        action: 'user.create',
        outcome: 'deny',
      });
      throw new AuthError('forbidden', NOT_ADMIN, 403);
    }
    const b = z
      .object({
        email: z.string().email(),
        name: z.string().min(1),
        password: z.string(),
        roles: z.array(z.string()).min(1),
        office: z.string().optional(),
      })
      .parse(req.body);
    return {
      id: await auth.createUser({...b, mustChange: true, actorId: p.id}),
    };
  });
  app.post('/api/admin/users/:id/roles', async req => {
    const p = await principalOf(req);
    if (!auth.policy.has(p, 'user:admin'))
      throw new AuthError('forbidden', NOT_ADMIN, 403);
    const b = z.object({roles: z.array(z.string()).min(1)}).parse(req.body);
    await refuseBreakGlass(
      h,
      p.id,
      (req.params as {id: string}).id,
      'user.roles',
    );
    await keepWatchers(p.id, (req.params as {id: string}).id, b.roles);
    await auth.setRoles((req.params as {id: string}).id, b.roles, p.id);
    return {ok: true};
  });
  app.post('/api/admin/users/:id/disable', async req => {
    const p = await principalOf(req);
    if (!auth.policy.has(p, 'user:admin'))
      throw new AuthError('forbidden', NOT_ADMIN, 403);
    const id = (req.params as {id: string}).id;
    if (id === p.id)
      throw new DomainError('self', 'You cannot disable your own account', 400);
    const b = z
      .object({
        reason: z
          .string()
          .trim()
          .min(3)
          .max(500)
          .default('Turned off by an administrator'),
      })
      .parse(req.body ?? {});
    if (
      !(await one(
        d.db,
        'SELECT 1 AS x FROM users WHERE id=$1 AND agency_id=$2',
        [id, d.cfg.agencyId],
      ))
    )
      throw new DomainError('not_found', 'User not found', 404);
    // Emergency stop: the break-glass account is turned off through its own service, which also ends the open request (NIST 800-53 AC-2(3), AC-14).
    if (await h.bg.isAccount(id)) {
      await h.bg.stop(p, b.reason);
      return {ok: true};
    }
    await keepWatchers(p.id, id);
    await auth.disableAccount(id, {actorId: p.id, reason: b.reason});
    return {ok: true};
  });
  // Switching an account back on: an administrator's decision, with a reason, never on their own account (NIST 800-53 AC-2).
  app.post('/api/admin/users/:id/enable', async req => {
    const p = await principalOf(req);
    if (!auth.policy.has(p, 'user:admin')) {
      await audit.append({
        actorId: p.id,
        action: 'user.enable',
        outcome: 'deny',
      });
      throw new AuthError('forbidden', NOT_ADMIN, 403);
    }
    const id = (req.params as {id: string}).id;
    if (id === p.id)
      throw new DomainError(
        'self',
        'You cannot switch your own account back on',
        400,
      );
    const b = z
      .object({reason: z.string().trim().min(3).max(500)})
      .parse(req.body ?? {});
    if (
      !(await one(
        d.db,
        'SELECT 1 AS x FROM users WHERE id=$1 AND agency_id=$2',
        [id, d.cfg.agencyId],
      ))
    )
      throw new DomainError('not_found', 'User not found', 404);
    await refuseBreakGlass(h, p.id, id, 'user.enable');
    await auth.enableAccount(id, {actorId: p.id, reason: b.reason});
    return {ok: true};
  });
  // NIST SP 800-63B-4 sec. 4.2: a security manager resets a lost key; the person registers a new one at their next sign-in.
  const ResetParams = z.object({
    id: z.string().max(80).describe('The account whose sign-in is reset.'),
  });
  const ResetReason = z.object({
    reason: z
      .string({error: 'Say why you are resetting this sign-in.'})
      .trim()
      .min(3, 'Say why you are resetting this sign-in.')
      .max(500),
  });
  app.post(
    '/api/admin/users/:id/reset-sign-in',
    {
      schema: {
        operationId: 'admin.resetSignIn',
        summary:
          "Reset another person's passkeys, security keys and authenticator app after a lost key, and end their sessions",
        params: ResetParams,
        // Every field is optional here so a caller who is not signed in gets "sign in required"; the reason is required and checked after sign-in.
        body: z
          .object({
            reason: z
              .string()
              .max(500)
              .optional()
              .describe(
                'Why the sign-in is reset. Required, 3 to 500 characters.',
              ),
          })
          .optional(),
        response: {
          200: z.object({
            ok: z.literal(true),
            passkeys: z
              .number()
              .int()
              .describe('Passkeys and security keys removed.'),
            appCode: z
              .boolean()
              .describe('Whether an authenticator app was removed.'),
            sessions: z.number().int().describe('Sessions ended.'),
          }),
        },
      },
    },
    async req => {
      const p = await principalOf(req);
      const r = ResetReason.safeParse(req.body ?? {});
      if (!r.success)
        throw new DomainError(
          'invalid',
          r.error.issues[0]?.message ??
            'Say why you are resetting this sign-in.',
          400,
        );
      const id = ResetParams.parse(req.params).id;
      // The break-glass account's sign-in changes only through BreakGlassService. Someone without the right is refused by resetSignIn as before.
      if (auth.policy.has(p, 'user:reset_sign_in'))
        await refuseBreakGlass(h, p.id, id, 'auth.mfa.reset');
      const done = await auth.resetSignIn(p, id, r.data.reason);
      return {ok: true as const, ...done};
    },
  );
  app.post('/api/admin/users/:id/api-key', async req => {
    const p = await principalOf(req);
    if (!auth.policy.has(p, 'user:admin'))
      throw new AuthError('forbidden', NOT_ADMIN, 403);
    const u = await one<{kind: 'human' | 'service'}>(
      d.db,
      'SELECT kind FROM users WHERE id=$1 AND agency_id=$2',
      [(req.params as {id: string}).id, d.cfg.agencyId],
    );
    if (u?.kind !== 'service')
      throw new DomainError(
        'not_service',
        'API keys are only for service accounts',
        400,
      );
    return {
      key: await auth.createApiKey(
        (req.params as {id: string}).id,
        'adapter key',
        p.id,
      ),
    };
  });
  app.get('/api/admin/config', async req => {
    const p = await principalOf(req);
    if (!auth.policy.has(p, 'config:read'))
      throw new AuthError(
        'forbidden',
        'Your role cannot view the settings. Ask a system administrator for access.',
        403,
      );
    const {auth: a, ...rest} = d.cfg;
    return {
      ...rest,
      auth: {
        ...a,
        oidc: {
          providers: a.oidc.providers.map(x => ({
            id: x.id,
            label: x.label,
          })),
        },
        saml: {
          providers: a.saml.providers.map(x => ({
            id: x.id,
            label: x.label,
          })),
        },
      },
    };
  });
  app.get('/api/audit', async req => {
    const p = await principalOf(req);
    if (!auth.policy.has(p, 'audit:read'))
      throw new AuthError(
        'forbidden',
        'Your role cannot view the audit log. Ask your security manager for access.',
        403,
      );
    // The log stores only the actor's id; the reader also needs the name. Names are read at view time and never written into the log.
    const rows = await audit.recent(300);
    const ids = [...new Set(rows.map(r => r.actor_id).filter(Boolean))];
    const names = ids.length
      ? await q<{id: string; display_name: string}>(
          d.db,
          'SELECT id, display_name FROM users WHERE agency_id=$1 AND id = ANY($2)',
          [d.cfg.agencyId, ids],
        )
      : [];
    const byId = new Map(names.map(n => [n.id, n.display_name]));
    return {
      rows: rows.map(r => ({
        ...r,
        actor_name: r.actor_id ? (byId.get(r.actor_id) ?? null) : null,
      })),
    };
  });
  app.get('/api/audit/verify', async req => {
    const p = await principalOf(req);
    if (!auth.policy.has(p, 'audit:verify'))
      throw new AuthError(
        'forbidden',
        'Your role cannot check the audit log. Ask your security manager for access.',
        403,
      );
    const r = await audit.verify();
    await audit.append({
      actorId: p.id,
      action: 'audit.verify',
      outcome: r.ok ? 'success' : 'failure',
      detail: r,
    });
    return r;
  });
}
