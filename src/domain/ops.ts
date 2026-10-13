// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Operating-requirement checks: refuses to start if the database belongs to another environment or tenant, scans non-production databases for real-looking identifiers, and records agreed targets, test evidence and releases, then reports status against the agreed targets.
 * @module domain/ops
 * @see DE-10.1; DE-10.2; DE-10.3; DE-6.1
 * @remarks
 * Data handled: the scan reads case data and user emails only to count SSN-like patterns and non-synthetic emails and returns case ids and counts, not the values; ops records hold report references and summaries, no client data.
 * Access: `ops:manage` to set targets and record evidence; `ops:release` to record releases (approver must be someone else); `ops:read` to read targets, releases and status; the startup check and scan are run by the system.
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { one, q } from '../db/client.js';
import type { TenantConfig } from '../config.js';
import type { Audit } from '../audit/chain.js';
import { Policy, type Principal } from '../policy/permissions.js';
import { DomainError } from './errors.js';
import { diffDays, toYmd } from './deadlines.js';

export const TARGETS = ['availability_pct', 'backup_interval_hours', 'rpo_minutes', 'rto_minutes', 'scan_fix_days', 'pen_test_interval_days', 'incident_notify_hours'] as const;
type Target = (typeof TARGETS)[number];
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/**
 * DE-10.1 and 10.2: refuse to start if this database belongs to another environment or holds another state's data.
 * The first start records the environment; later starts must match it, so test credentials and keys cannot reach production data.
 */
export async function assertDeployment(db: Db, cfg: TenantConfig): Promise<void> {
  const m = await one<any>(db, 'SELECT environment, tenant_id FROM deployment_marker');
  if (!m) await db.query('INSERT INTO deployment_marker (environment, tenant_id) VALUES ($1,$2)', [cfg.environment, cfg.tenantId]);
  else if (m.environment !== cfg.environment || m.tenant_id !== cfg.tenantId) throw new Error(`Refusing to start: this database is the ${m.environment} database for "${m.tenant_id}", but the configuration says ${cfg.environment} for "${cfg.tenantId}".`);
  for (const t of ['users', 'cases', 'audit_log']) {
    const other = await one<any>(db, `SELECT count(*)::int AS n FROM ${t} WHERE tenant_id <> $1`, [cfg.tenantId]);
    if (other && other.n > 0) throw new Error(`Refusing to start: table ${t} holds rows for another tenant.`);
  }
}

/** DE-10.3: look for anything in a non-production database that is not marked synthetic or masked. */
export async function scanForProductionIdentifiers(db: Db, cfg: TenantConfig) {
  if (cfg.environment === 'production') throw new DomainError('production', 'This scan is for test and training databases.', 400);
  const cases = await q<any>(db, 'SELECT id, case_number, data FROM cases WHERE tenant_id=$1', [cfg.tenantId]);
  const synthetic = /^(SYN-|T[0-9a-f]{9}$)/;
  const ssn = /\b\d{3}[-.\s]\d{2}[-.\s]\d{4}\b/;
  const notMarked = cases.filter((c) => !synthetic.test(c.case_number)).map((c) => c.id);
  const ssnLike = cases.filter((c) => ssn.test(c.data)).map((c) => c.id);
  const emails = Number((await one<any>(db, `SELECT count(*)::int AS n FROM users WHERE tenant_id=$1 AND email !~ '@(example\\.invalid|demo\\.example)$'`, [cfg.tenantId]))!.n);
  return { clean: !notMarked.length && !ssnLike.length && emails === 0, casesNotMarkedSynthetic: notMarked.length, casesWithSsnPattern: ssnLike.length, usersWithRealLookingEmail: emails, examples: notMarked.slice(0, 10) };
}

/** Records and checks for the operating requirements. Targets are what the state agreed; none has a built-in value. */
export class OpsService {
  readonly policy: Policy;
  constructor(private db: Db, private cfg: TenantConfig, private audit: Audit) { this.policy = new Policy(cfg); }
  private async deny(p: Principal, action: string, why: string): Promise<never> {
    await this.audit.append({ actorId: p.id, actorRoles: p.roles, action, resourceType: 'ops', resourceId: undefined, outcome: 'deny', detail: { reason: why } });
    throw new DomainError('forbidden', why, 403);
  }
  private async need(p: Principal, perm: string, action: string) { if (p.kind !== 'human' || !this.policy.has(p, perm)) await this.deny(p, action, `no permission (${perm})`); }
  private log(p: Principal, action: string, id: string, detail: Record<string, unknown>) { return this.audit.append({ actorId: p.id, actorRoles: p.roles, action, resourceType: 'ops', resourceId: id, outcome: 'success', detail }); }

  async setTarget(p: Principal, input: unknown): Promise<{ id: string }> {
    await this.need(p, 'ops:manage', 'ops.target');
    const b = z.object({ name: z.enum(TARGETS), value: z.number().positive(), agreementRef: z.string().trim().min(3).max(200), agreedOn: ymd }).strict().parse(input);
    if (b.name === 'availability_pct' && b.value > 100) throw new DomainError('bad_value', 'Availability is a percentage up to 100', 400);
    const id = randomUUID();
    await this.db.query('INSERT INTO ops_targets (id,tenant_id,name,value,agreement_ref,agreed_on,recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7)', [id, this.cfg.tenantId, b.name, b.value, b.agreementRef, b.agreedOn, p.id]);
    await this.log(p, 'ops.target', id, { name: b.name, value: b.value });
    return { id };
  }
  /** The latest agreed value of each target. */
  async targets(p: Principal): Promise<Record<string, { value: number; agreementRef: string; agreedOn: string } | null>> {
    await this.need(p, 'ops:read', 'ops.targets');
    const rows = await q<any>(this.db, `SELECT DISTINCT ON (name) name, value::float AS value, agreement_ref AS "agreementRef", to_char(agreed_on,'YYYY-MM-DD') AS "agreedOn" FROM ops_targets WHERE tenant_id=$1 ORDER BY name, agreed_on DESC, created_at DESC`, [this.cfg.tenantId]);
    const out: Record<string, any> = Object.fromEntries(TARGETS.map((t) => [t, null]));
    for (const r of rows) out[r.name] = { value: r.value, agreementRef: r.agreementRef, agreedOn: r.agreedOn };
    return out;
  }
  async recordEvidence(p: Principal, input: unknown): Promise<{ id: string }> {
    await this.need(p, 'ops:manage', 'ops.evidence');
    const b = z.object({
      kind: z.enum(['dependency_scan', 'code_scan', 'pen_test', 'restore_test', 'incident_drill', 'tls_scan', 'encryption_check']), performedOn: ymd, performedBy: z.string().trim().min(2).max(200),
      result: z.enum(['pass', 'fail', 'findings']), findingsOpen: z.number().int().min(0).optional(), oldestOpenFinding: ymd.optional(),
      restoreMinutes: z.number().int().min(0).optional(), notifyMinutes: z.number().int().min(0).optional(),
      reportRef: z.string().trim().min(3).max(300), summary: z.string().trim().min(10).max(2000),
    }).strict().parse(input);
    if (b.kind === 'restore_test' && b.restoreMinutes === undefined) throw new DomainError('needs_time', 'A restore test records how long the restore took', 400);
    if (b.kind === 'incident_drill' && b.notifyMinutes === undefined) throw new DomainError('needs_time', 'An incident drill records how long it took to notify the state', 400);
    if (b.performedOn > toYmd(new Date())) throw new DomainError('future', 'The date cannot be in the future', 400);
    const id = randomUUID();
    await this.db.query(`INSERT INTO ops_evidence (id,tenant_id,kind,performed_on,performed_by,result,findings_open,oldest_open_finding,restore_minutes,notify_minutes,report_ref,summary,recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [id, this.cfg.tenantId, b.kind, b.performedOn, b.performedBy, b.result, b.findingsOpen ?? null, b.oldestOpenFinding ?? null, b.restoreMinutes ?? null, b.notifyMinutes ?? null, b.reportRef, b.summary, p.id]);
    await this.log(p, 'ops.evidence', id, { kind: b.kind, result: b.result });
    return { id };
  }
  async recordRelease(p: Principal, input: unknown): Promise<{ id: string }> {
    await this.need(p, 'ops:release', 'ops.release');
    const b = z.object({ action: z.enum(['release', 'rollback']), version: z.string().trim().min(1).max(80), fromEnvironment: z.enum(['test', 'training']).optional(), rolledBackTo: z.string().trim().min(1).max(80).optional(), approvedBy: z.string().min(1), notes: z.string().trim().min(5).max(2000) }).strict().parse(input);
    if (this.cfg.environment !== 'production') throw new DomainError('not_production', 'Releases are recorded in the production deployment', 409);
    if (b.approvedBy === p.id) return this.deny(p, 'ops.release', 'the approver must be someone other than the person recording the release');
    if (!(await one(this.db, `SELECT 1 FROM users WHERE id=$1 AND tenant_id=$2 AND status='active'`, [b.approvedBy, this.cfg.tenantId]))) throw new DomainError('bad_approver', 'Approver not found', 400);
    if (b.action === 'rollback') {
      const prior = await one(this.db, `SELECT 1 FROM ops_releases WHERE tenant_id=$1 AND (version=$2)`, [this.cfg.tenantId, b.rolledBackTo]);
      if (!prior) throw new DomainError('unknown_version', 'Roll back only to a version that was released here', 409);
    }
    const id = randomUUID();
    await this.db.query('INSERT INTO ops_releases (id,tenant_id,action,version,from_environment,rolled_back_to,approved_by,recorded_by,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, this.cfg.tenantId, b.action, b.version, b.fromEnvironment ?? null, b.rolledBackTo ?? null, b.approvedBy, p.id, b.notes]);
    await this.log(p, 'ops.release', id, { action: b.action, version: b.version });
    return { id };
  }
  async releases(p: Principal) {
    await this.need(p, 'ops:read', 'ops.releases');
    return q(this.db, `SELECT id, action, version, from_environment AS "fromEnvironment", rolled_back_to AS "rolledBackTo", approved_by AS "approvedBy", notes, created_at AS "at" FROM ops_releases WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 200`, [this.cfg.tenantId]);
  }

  /** Where each requirement stands today, measured against the targets the state agreed. A requirement with no agreed target reports "target not set". */
  async status(p: Principal) {
    await this.need(p, 'ops:read', 'ops.status');
    const T = await this.targets(p);
    const today = toYmd(new Date());
    const latest = async (kinds: string[]) => one<any>(this.db, `SELECT kind, to_char(performed_on,'YYYY-MM-DD') AS on, result, findings_open AS "findingsOpen", to_char(oldest_open_finding,'YYYY-MM-DD') AS oldest, restore_minutes AS "restoreMinutes", notify_minutes AS "notifyMinutes", report_ref AS ref FROM ops_evidence WHERE tenant_id=$1 AND kind = ANY($2) ORDER BY performed_on DESC, created_at DESC LIMIT 1`, [this.cfg.tenantId, kinds]);
    const scanDeps = await latest(['dependency_scan']), scanCode = await latest(['code_scan']), pen = await latest(['pen_test']), restore = await latest(['restore_test']), drill = await latest(['incident_drill']), tls = await latest(['tls_scan']), enc = await latest(['encryption_check']);
    const t = (n: Target) => T[n]?.value;
    const verdict = (ok: boolean | null) => ok === null ? 'target not set' : ok ? 'meets target' : 'does not meet target';
    const scanRow = (s: any) => !s ? { status: 'no report on file' } : { ...s, status: t('scan_fix_days') === undefined ? 'target not set' : (s.findingsOpen ?? 0) === 0 || !s.oldest ? 'meets target' : verdict(diffDays(today, s.oldest) <= t('scan_fix_days')!) };
    return {
      environment: this.cfg.environment, targets: T,
      scans: { dependencies: scanRow(scanDeps), code: scanRow(scanCode) },
      penTest: !pen ? { status: 'no report on file' } : { ...pen, status: verdict(t('pen_test_interval_days') === undefined ? null : diffDays(today, pen.on) <= t('pen_test_interval_days')!) },
      restore: !restore ? { status: 'no restore test on file' } : { ...restore, status: verdict(t('rto_minutes') === undefined ? null : restore.restoreMinutes <= t('rto_minutes')! && restore.result === 'pass') },
      incidentDrill: !drill ? { status: 'no drill on file' } : { ...drill, status: verdict(t('incident_notify_hours') === undefined ? null : drill.notifyMinutes <= t('incident_notify_hours')! * 60) },
      /** DE-6.1: the latest report that connections are encrypted and that storage encryption is on for this environment. */
      transport: tls ? { ...tls, status: tls.result === 'pass' ? 'on file, passed' : 'on file, did not pass' } : { status: 'no report on file' },
      storageEncryption: enc ? { ...enc, status: enc.result === 'pass' ? 'on file, passed' : 'on file, did not pass' } : { status: 'no report on file' },
      lastRelease: await one(this.db, `SELECT action, version, created_at AS at FROM ops_releases WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 1`, [this.cfg.tenantId]) ?? null,
    };
  }
}
