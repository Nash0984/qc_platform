// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file QA errors: records an error a QA review found, tags its cause from the State's list, sends it to the worker and supervisor with a due date, and keeps it open until a correction is logged.
 * @module domain/qa_errors
 * @see X-2.4; X-2.5; X-2.7
 * @remarks
 * Data handled: a finding's element and amount from a QA case, the worker's staff reference and the correction text a person types; no client names.
 * Access: sample:manage to record, list and manage causes; the named worker or supervisor may log the correction; finding:read:own or finding:read:team lets a worker or team lead list the corrections they owe. Denials are audited.
 */
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {Db} from '../db/client.js';
import {one, q} from '../db/client.js';
import type {AgencyConfig} from '../config.js';
import type {Audit} from '../audit/chain.js';
import {Policy, type Principal} from '../policy/permissions.js';
import {DomainError} from './errors.js';
import {NO_OWNER} from './corrective_actions.js';
import type {Finding} from './findings.js';

/** The starting causes (X-2.5). The State edits the list; this seeds it only while a State has none. */
export const STARTING_CAUSES = [
  'Policy',
  'Process',
  'Technology',
  'Worker',
] as const;
const Ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Record_ = z
  .object({
    findingIndex: z.number().int().min(0).max(50),
    causeId: z.string().min(1).max(80),
    due: Ymd,
    note: z.string().trim().max(500).optional(),
  })
  .strict();

export class QaErrorService {
  private policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
  ) {
    this.policy = new Policy(cfg);
  }

  private async need(p: Principal, action: string): Promise<void> {
    if (p.kind === 'human' && this.policy.has(p, 'sample:manage')) return;
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: 'qa_error',
      outcome: 'deny',
      detail: {reason: 'requires sample:manage as a person'},
    });
    throw new DomainError(
      'forbidden',
      'You do not have permission to manage QA errors',
      403,
    );
  }

  // ---------- causes ----------
  async causes(p: Principal, includeRetired = false) {
    await this.need(p, 'qa.causes.read');
    const have = await one<{n: string}>(
      this.db,
      'SELECT count(*) AS n FROM qa_causes WHERE agency_id=$1',
      [this.cfg.agencyId],
    );
    if (Number(have?.n ?? 0) === 0)
      for (const [i, name] of STARTING_CAUSES.entries())
        await this.db.query(
          'INSERT INTO qa_causes (id,agency_id,name,sort) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
          [randomUUID(), this.cfg.agencyId, name, i],
        );
    return q(
      this.db,
      `SELECT id, name, active FROM qa_causes WHERE agency_id=$1 ${includeRetired ? '' : 'AND active'} ORDER BY sort, name`,
      [this.cfg.agencyId],
    );
  }
  async addCause(p: Principal, name: unknown): Promise<void> {
    await this.need(p, 'qa.causes.write');
    const n = z.string().trim().min(2).max(60).parse(name);
    try {
      await this.db.query(
        'INSERT INTO qa_causes (id,agency_id,name,sort) VALUES ($1,$2,$3,(SELECT COALESCE(max(sort),0)+1 FROM qa_causes WHERE agency_id=$2))',
        [randomUUID(), this.cfg.agencyId, n],
      );
    } catch (e) {
      if (e instanceof Error && /unique/i.test(e.message))
        throw new DomainError(
          'duplicate',
          'That cause is already on the list',
          409,
        );
      throw e;
    }
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'qa.causes.write',
      resourceType: 'qa_cause',
      outcome: 'success',
      detail: {added: n},
    });
  }
  /** A cause that has errors against it is retired, never deleted, so past reports still group by it. */
  async setCauseActive(
    p: Principal,
    id: string,
    active: boolean,
  ): Promise<void> {
    await this.need(p, 'qa.causes.write');
    const r = await this.db.query(
      'UPDATE qa_causes SET active=$3 WHERE id=$1 AND agency_id=$2 RETURNING name',
      [id, this.cfg.agencyId, active],
    );
    if (!r.rows.length)
      throw new DomainError('not_found', 'Cause not found', 404);
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'qa.causes.write',
      resourceType: 'qa_cause',
      resourceId: id,
      outcome: 'success',
      detail: {active},
    });
  }

  // ---------- errors ----------
  /** The findings on a QA review's case, each with whether it has been recorded as an error yet. */
  async findings(p: Principal, reviewId: string) {
    await this.need(p, 'qa.errors.read');
    const r = await one<{case_id: string | null; data: string}>(
      this.db,
      'SELECT r.case_id, c.data FROM qa_reviews r JOIN cases c ON c.id=r.case_id WHERE r.id=$1 AND r.agency_id=$2',
      [reviewId, this.cfg.agencyId],
    );
    if (!r)
      throw new DomainError(
        'not_started',
        'This QA review has not been started',
        409,
      );
    const done = new Set(
      (
        await q<{finding_index: number}>(
          this.db,
          'SELECT finding_index FROM qa_errors WHERE review_id=$1',
          [reviewId],
        )
      ).map(x => x.finding_index),
    );
    return ((JSON.parse(r.data).findings ?? []) as Finding[]).map((f, i) => ({
      index: i,
      element: f.elem,
      amount: f.amount,
      note: f.note ?? null,
      recorded: done.has(i),
    }));
  }

  /** X-2.4 and X-2.5: record a finding from a QA case as an error with a cause and a due date. The worker and supervisor are named from the staff records. */
  async record(p: Principal, reviewId: string, input: unknown) {
    await this.need(p, 'qa.errors.write');
    const b = Record_.parse(input);
    const r = await one<{
      id: string;
      case_id: string | null;
      worker_ref: string;
      data: string;
      office: string;
    }>(
      this.db,
      'SELECT r.id, r.case_id, r.worker_ref, c.data, c.office FROM qa_reviews r JOIN cases c ON c.id=r.case_id WHERE r.id=$1 AND r.agency_id=$2',
      [reviewId, this.cfg.agencyId],
    );
    if (!r)
      throw new DomainError(
        'not_started',
        'This QA review has not been started',
        409,
      );
    const f = (JSON.parse(r.data).findings ?? [])[b.findingIndex];
    if (!f)
      throw new DomainError(
        'no_finding',
        'The case has no finding with that number',
        404,
      );
    if (
      !(await one(
        this.db,
        'SELECT 1 FROM qa_causes WHERE id=$1 AND agency_id=$2 AND active',
        [b.causeId, this.cfg.agencyId],
      ))
    )
      throw new DomainError('bad_cause', 'Choose a cause from the list', 400);
    const worker = await one<{id: string; staff_manager_ref: string | null}>(
      this.db,
      "SELECT id, staff_manager_ref FROM users WHERE agency_id=$1 AND staff_ref=$2 AND status='active'",
      [this.cfg.agencyId, r.worker_ref],
    );
    const boss = worker?.staff_manager_ref
      ? await one<{id: string}>(
          this.db,
          "SELECT id FROM users WHERE agency_id=$1 AND staff_ref=$2 AND status='active'",
          [this.cfg.agencyId, worker.staff_manager_ref],
        )
      : null;
    const id = randomUUID();
    try {
      await this.db.query(
        'INSERT INTO qa_errors (id,agency_id,review_id,case_id,finding_index,element,amount_cents,note,cause_id,worker_ref,worker_user_id,supervisor_id,office,due,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)',
        [
          id,
          this.cfg.agencyId,
          reviewId,
          r.case_id,
          b.findingIndex,
          f.elem ?? null,
          Math.round(Number(f.amount) || 0),
          b.note ?? f.note ?? null,
          b.causeId,
          r.worker_ref,
          worker?.id ?? null,
          boss?.id ?? p.id,
          r.office,
          b.due,
          p.id,
        ],
      );
    } catch (e) {
      if (e instanceof Error && /unique/i.test(e.message))
        throw new DomainError(
          'already_recorded',
          'That finding is already recorded as an error',
          409,
        );
      throw e;
    }
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'qa.errors.write',
      resourceType: 'qa_error',
      resourceId: id,
      outcome: 'success',
      detail: {
        reviewId,
        findingIndex: b.findingIndex,
        causeId: b.causeId,
        due: b.due,
        workerNamed: !!worker,
      },
    });
    return {id, workerFound: !!worker};
  }

  private static LIST = `SELECT e.id, e.review_id AS "reviewId", e.case_id AS "caseId", e.element, e.amount_cents AS "amountCents", e.note, e.worker_ref AS "workerRef", e.office, e.due::text AS due, e.status, e.correction,
      e.corrected_at AS "correctedAt", e.created_at AS "createdAt", k.name AS cause, e.worker_user_id AS "workerUserId", e.supervisor_id AS "supervisorId"
    FROM qa_errors e JOIN qa_causes k ON k.id=e.cause_id WHERE e.agency_id=$1`;
  async list(p: Principal, status?: 'open' | 'corrected') {
    await this.need(p, 'qa.errors.read');
    return q(
      this.db,
      `${QaErrorService.LIST} ${status ? 'AND e.status=$2' : ''} ORDER BY e.due, e.created_at`,
      status ? [this.cfg.agencyId, status] : [this.cfg.agencyId],
    );
  }
  /** A worker sees only the corrections owed by them. */
  async mine(p: Principal) {
    if (
      p.kind !== 'human' ||
      !(
        this.policy.has(p, 'finding:read:own') ||
        this.policy.has(p, 'finding:read:team')
      )
    ) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: 'qa.errors.mine',
        resourceType: 'qa_error',
        outcome: 'deny',
        detail: {reason: 'no access to own findings'},
      });
      throw new DomainError(
        'forbidden',
        'You do not have access to QA corrections',
        403,
      );
    }
    return q(
      this.db,
      `${QaErrorService.LIST} AND (e.worker_user_id=$2 OR e.supervisor_id=$2) ORDER BY e.status, e.due`,
      [this.cfg.agencyId, p.id],
    );
  }

  /** X-2.4: an error stays open until someone logs what was done. The worker, their supervisor or a QA lead may log it. */
  async correct(p: Principal, id: string, text: unknown): Promise<void> {
    const t = z
      .string()
      .trim()
      .min(5, 'Say what was done to correct it')
      .max(1000)
      .parse(text);
    const e = await one<{
      worker_user_id: string | null;
      supervisor_id: string | null;
      status: 'open' | 'corrected';
    }>(
      this.db,
      'SELECT worker_user_id, supervisor_id, status FROM qa_errors WHERE id=$1 AND agency_id=$2',
      [id, this.cfg.agencyId],
    );
    if (!e) throw new DomainError('not_found', 'QA error not found', 404);
    const may =
      p.kind === 'human' &&
      (p.id === e.worker_user_id ||
        p.id === e.supervisor_id ||
        this.policy.has(p, 'sample:manage'));
    if (!may) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: 'qa.errors.correct',
        resourceType: 'qa_error',
        resourceId: id,
        outcome: 'deny',
        detail: {reason: 'not the worker, supervisor or a QA lead'},
      });
      throw new DomainError(
        'forbidden',
        'Only the worker, their supervisor or a QA lead can log the correction',
        403,
      );
    }
    if (e.status === 'corrected')
      throw new DomainError(
        'already_corrected',
        'This error already has a correction',
        409,
      );
    await this.db.query(
      "UPDATE qa_errors SET status='corrected', correction=$2, corrected_by=$3, corrected_at=now() WHERE id=$1",
      [id, t, p.id],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'qa.errors.correct',
      resourceType: 'qa_error',
      resourceId: id,
      outcome: 'success',
      detail: {},
    });
  }

  /** X-2.7: open corrections by owner, with age and how many are late, beside the office corrective-action plans that are not closed. */
  async accountability(p: Principal, today: string) {
    await this.need(p, 'qa.accountability.read');
    const errs = await q<{
      worker_ref: string;
      owner: string;
      due: string;
      opened: string;
    }>(
      this.db,
      "SELECT e.worker_ref, COALESCE(u.display_name, e.worker_ref) AS owner, e.due::text AS due, (e.created_at AT TIME ZONE $2)::date::text AS opened FROM qa_errors e LEFT JOIN users u ON u.id=e.worker_user_id WHERE e.agency_id=$1 AND e.status='open'",
      [this.cfg.agencyId, this.cfg.accountManagement.workHours.timeZone],
    );
    const days = (a: string, b: string) =>
      Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000);
    const by = new Map<
      string,
      {owner: string; open: number; late: number; oldestDays: number}
    >();
    for (const e of errs) {
      const o = by.get(e.owner) ?? {
        owner: e.owner,
        open: 0,
        late: 0,
        oldestDays: 0,
      };
      o.open++;
      if (e.due < today) o.late++;
      o.oldestDays = Math.max(o.oldestDays, days(today, e.opened));
      by.set(e.owner, o);
    }
    const plans = await q<{
      id: string;
      title: string;
      office: string | null;
      status:
        | 'draft'
        | 'submitted'
        | 'approved'
        | 'in_progress'
        | 'closed'
        | 'withdrawn';
      due: string | null;
      owner: string | null;
      opened: string;
    }>(
      this.db,
      "SELECT a.id, a.title, a.office, a.status, a.due::text AS due, COALESCE(u.display_name, a.owner) AS owner, (a.created_at AT TIME ZONE $2)::date::text AS opened FROM corrective_actions a LEFT JOIN users u ON u.id=a.owner_user_id WHERE a.agency_id=$1 AND a.status NOT IN ('closed','withdrawn') ORDER BY a.due NULLS LAST",
      [this.cfg.agencyId, this.cfg.accountManagement.workHours.timeZone],
    );
    return {
      corrections: [...by.values()].sort(
        (a, b) => b.late - a.late || b.open - a.open,
      ),
      plans: plans.map(x => ({
        ...x,
        owner: x.owner?.trim() ? x.owner : NO_OWNER,
        ageDays: days(today, x.opened),
        late: !!x.due && x.due < today,
      })),
    };
  }
}
