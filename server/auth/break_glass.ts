// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Local break-glass administrator: the account exists but is disabled, two other people approve a time-limited enablement, and every use is logged.
 * @module auth/break_glass
 * @see DE-7.7 (docs/TEST_MAP.md)
 * @remarks
 * Data handled: The break-glass account's email, requester and approver ids, and the reason text; the password is hashed by `AuthService` and never returned. Audit entries are hash-chained.
 * Access: user:admin to provision, breakglass:request to request, breakglass:approve to approve; closing a request needs approve or request; user:admin may also turn the account off at once from the account list (stop), which ends every open request; listing and the set-up state also allow audit:read. Humans only. The account is turned on only by the second approval here; the admin routes refuse to turn it on, change its roles or reset its sign-in.
 */
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {Db} from '../db/client.js';
import {one, q} from '../db/client.js';
import type {AgencyConfig} from '../config.js';
import type {Audit} from '../audit/chain.js';
import {Policy, type Principal} from '../policy/permissions.js';
import {DomainError} from '../domain/errors.js';
import type {AuthService} from './service.js';

/** Local break-glass administrator: exists but is disabled; two other people approve a time-limited enablement; every sign-in is logged. */
export class BreakGlassService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private auth: AuthService,
  ) {
    this.policy = new Policy(cfg);
  }

  private settings() {
    if (!this.cfg.breakGlass)
      throw new DomainError(
        'BREAKGLASS_NOT_CONFIGURED',
        'This state has not configured a break-glass account (email and the longest time it may stay enabled).',
        503,
      );
    return this.cfg.breakGlass;
  }
  private async deny(
    p: Principal,
    action: string,
    why: string,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: 'break_glass',
      resourceId: undefined,
      outcome: 'deny',
      detail: {reason: why},
    });
    throw new DomainError('forbidden', why, 403);
  }
  private log(
    p: Principal | null,
    action: string,
    id: string | undefined,
    detail: Record<string, unknown> = {},
  ) {
    return this.audit.append({
      actorId: p?.id ?? null,
      actorRoles: p?.roles,
      action,
      resourceType: 'break_glass',
      resourceId: id,
      outcome: 'success',
      detail,
    });
  }
  private async account() {
    return one<{id: string; status: 'active' | 'disabled' | 'pending'}>(
      this.db,
      'SELECT id, status FROM users WHERE agency_id=$1 AND email=$2',
      [this.cfg.agencyId, this.settings().email.toLowerCase()],
    );
  }

  /** Whether this user is the State's break-glass account (configured as breakGlass.email). Its status and roles change only through this service. */
  async isAccount(userId: string): Promise<boolean> {
    if (!this.cfg.breakGlass) return false;
    return (await this.account())?.id === userId;
  }

  /** Create the account, disabled. Needs a strong password that is then kept sealed by the state (it is never shown again). */
  async provision(p: Principal, password: string): Promise<{id: string}> {
    const s = this.settings();
    if (p.kind !== 'human' || !this.policy.has(p, 'user:admin'))
      return this.deny(
        p,
        'breakglass.provision',
        'no permission to create accounts',
      );
    if (await this.account())
      throw new DomainError(
        'exists',
        'The break-glass account already exists',
        409,
      );
    const id = await this.auth.createUser({
      email: s.email,
      name: 'Break-glass administrator',
      password,
      roles: ['system_admin'],
      actorId: p.id,
    });
    await this.db.query("UPDATE users SET status='disabled' WHERE id=$1", [id]);
    await this.log(p, 'breakglass.provision', id);
    return {id};
  }
  async request(p: Principal, reason: string): Promise<{id: string}> {
    this.settings();
    if (p.kind !== 'human' || !this.policy.has(p, 'breakglass:request'))
      return this.deny(
        p,
        'breakglass.request',
        'no permission to request break-glass access',
      );
    const why = z.string().trim().min(10).max(1000).parse(reason);
    if (!(await this.account()))
      throw new DomainError(
        'no_account',
        'The break-glass account has not been created',
        409,
      );
    if (
      await one(
        this.db,
        "SELECT 1 FROM break_glass_requests WHERE agency_id=$1 AND status IN ('pending','enabled')",
        [this.cfg.agencyId],
      )
    )
      throw new DomainError(
        'already_open',
        'A break-glass request is already open',
        409,
      );
    const id = randomUUID();
    await this.db.query(
      'INSERT INTO break_glass_requests (id,agency_id,requested_by,reason) VALUES ($1,$2,$3,$4)',
      [id, this.cfg.agencyId, p.id, why],
    );
    await this.log(p, 'breakglass.request', id, {reason: why});
    return {id};
  }
  /** Two different people other than the requester. The second approval enables the account until the time limit. */
  async approve(
    p: Principal,
    id: string,
  ): Promise<{enabled: boolean; expiresAt?: string}> {
    const s = this.settings();
    if (p.kind !== 'human' || !this.policy.has(p, 'breakglass:approve'))
      return this.deny(
        p,
        'breakglass.approve',
        'no permission to approve break-glass access',
      );
    const r = await one<{
      id: string;
      agency_id: string;
      requested_by: string;
      reason: string;
      approvals: string;
      status: 'pending' | 'enabled' | 'expired' | 'closed' | 'cancelled';
      enabled_at: Date | null;
      expires_at: Date | null;
      created_at: Date;
    }>(
      this.db,
      'SELECT * FROM break_glass_requests WHERE id=$1 AND agency_id=$2',
      [id, this.cfg.agencyId],
    );
    if (!r) throw new DomainError('not_found', 'Request not found', 404);
    if (r.status !== 'pending')
      throw new DomainError(
        'wrong_state',
        'This request is not waiting for approval',
        409,
      );
    if (r.requested_by === p.id)
      return this.deny(
        p,
        'breakglass.approve',
        'the requester cannot approve their own request',
      );
    const apps: {by: string; at: string}[] = JSON.parse(r.approvals);
    if (apps.some(a => a.by === p.id))
      throw new DomainError(
        'already_approved',
        'You have already approved this request',
        409,
      );
    apps.push({by: p.id, at: new Date().toISOString()});
    if (apps.length < 2) {
      await this.db.query(
        'UPDATE break_glass_requests SET approvals=$2 WHERE id=$1',
        [id, JSON.stringify(apps)],
      );
      await this.log(p, 'breakglass.approve', id, {approvals: apps.length});
      return {enabled: false};
    }
    const a = await this.account();
    if (!a)
      throw new DomainError(
        'no_account',
        'The break-glass account has not been created',
        409,
      );
    const expires = new Date(Date.now() + s.maxHours * 3_600_000);
    await this.db.query(
      "UPDATE break_glass_requests SET approvals=$2, status='enabled', enabled_at=now(), expires_at=$3 WHERE id=$1",
      [id, JSON.stringify(apps), expires.toISOString()],
    );
    await this.db.query(
      "UPDATE users SET status='active', failed_attempts=0, locked_until=NULL WHERE id=$1",
      [a.id],
    );
    await this.log(p, 'breakglass.enable', id, {
      expiresAt: expires.toISOString(),
      approvers: apps.map(x => x.by),
    });
    return {enabled: true, expiresAt: expires.toISOString()};
  }
  /** Turn the account off again, now. Anyone who may approve can do it. */
  async close(p: Principal, id: string): Promise<void> {
    this.settings();
    if (
      p.kind !== 'human' ||
      !(
        this.policy.has(p, 'breakglass:approve') ||
        this.policy.has(p, 'breakglass:request')
      )
    )
      return this.deny(p, 'breakglass.close', 'no permission');
    const r = await one<{
      status: 'pending' | 'enabled' | 'expired' | 'closed' | 'cancelled';
    }>(
      this.db,
      'SELECT status FROM break_glass_requests WHERE id=$1 AND agency_id=$2',
      [id, this.cfg.agencyId],
    );
    if (!r) throw new DomainError('not_found', 'Request not found', 404);
    if (!['pending', 'enabled'].includes(r.status))
      throw new DomainError('wrong_state', 'Already closed', 409);
    await this.end(id, r.status);
    await this.disableAccount();
    await this.log(p, 'breakglass.close', id);
  }
  /**
   * Emergency stop from the account list: an administrator (user:admin) turns the account off now, every open request ends, and one audit row names who and why.
   * Turning access off stays one step for any administrator, with no approvers, so it is never slower than switching it on (NIST 800-53 AC-2(3) and AC-14). Switching it on stays with approve().
   */
  async stop(p: Principal, reason: string): Promise<void> {
    this.settings();
    if (p.kind !== 'human' || !this.policy.has(p, 'user:admin'))
      return this.deny(p, 'breakglass.close', 'no permission');
    const open = await q<{id: string; status: string}>(
      this.db,
      "SELECT id, status FROM break_glass_requests WHERE agency_id=$1 AND status IN ('pending','enabled')",
      [this.cfg.agencyId],
    );
    for (const r of open) await this.end(r.id, r.status);
    await this.disableAccount();
    await this.log(p, 'breakglass.close', open[0]?.id, {
      reason,
      from: 'account list',
      requests: open.map(r => r.id),
    });
  }
  /** Ends an open request: one still waiting for approval is cancelled, one in use is closed. */
  private end(id: string, status: string) {
    return this.db.query(
      'UPDATE break_glass_requests SET status=$2 WHERE id=$1',
      [id, status === 'pending' ? 'cancelled' : 'closed'],
    );
  }
  private async disableAccount() {
    const a = await this.account();
    if (!a) return;
    await this.db.query("UPDATE users SET status='disabled' WHERE id=$1", [
      a.id,
    ]);
    await this.auth.revokeSessions(a.id);
  }
  /** Run on a schedule and before each sign-in: an enablement past its time limit is switched off. */
  async sweep(): Promise<void> {
    if (!this.cfg.breakGlass) return;
    const due = await q<{id: string}>(
      this.db,
      "SELECT id FROM break_glass_requests WHERE agency_id=$1 AND status='enabled' AND expires_at < now()",
      [this.cfg.agencyId],
    );
    for (const r of due) {
      await this.db.query(
        "UPDATE break_glass_requests SET status='expired' WHERE id=$1",
        [r.id],
      );
      await this.disableAccount();
      await this.log(null, 'breakglass.expire', r.id);
    }
  }
  /** Every sign-in by the account is recorded as a use of break-glass access. */
  async recordUse(email: string, ip?: string): Promise<void> {
    if (
      this.cfg.breakGlass &&
      email.trim().toLowerCase() === this.cfg.breakGlass.email.toLowerCase()
    )
      await this.log(null, 'breakglass.use', undefined, {ip: ip ?? null});
  }
  /** Whether the State has set up emergency access and created the account, and how long it may stay on. Same readers as the request list. */
  async state(p: Principal) {
    if (
      p.kind !== 'human' ||
      !(
        this.policy.has(p, 'breakglass:approve') ||
        this.policy.has(p, 'breakglass:request') ||
        this.policy.has(p, 'audit:read')
      )
    )
      return this.deny(p, 'breakglass.list', 'no permission');
    if (!this.cfg.breakGlass)
      return {configured: false, accountExists: false, maxHours: null};
    return {
      configured: true,
      accountExists: !!(await this.account()),
      maxHours: this.cfg.breakGlass.maxHours,
    };
  }
  async list(p: Principal) {
    if (
      p.kind !== 'human' ||
      !(
        this.policy.has(p, 'breakglass:approve') ||
        this.policy.has(p, 'breakglass:request') ||
        this.policy.has(p, 'audit:read')
      )
    )
      return this.deny(p, 'breakglass.list', 'no permission');
    return q(
      this.db,
      'SELECT id, requested_by AS "requestedBy", reason, status, jsonb_array_length(approvals::jsonb) AS approvals, enabled_at AS "enabledAt", expires_at AS "expiresAt", created_at AS "createdAt" FROM break_glass_requests WHERE agency_id=$1 ORDER BY created_at DESC LIMIT 100',
      [this.cfg.agencyId],
    );
  }
}
