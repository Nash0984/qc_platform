// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Corrective action plans: a plan moves from draft to submitted, approved, in progress and closed, or is withdrawn; every move is recorded with who, when and why. A plan needs a due date and a named owner before it is submitted, and is flagged as due soon or overdue. A plan can require a training module, and it cannot close until its owner has passed that module. Also tests the year's payment error rate, negative case error rate and "not complete" shares against the 7 CFR 275.16(b) triggers by running the qc.cap.state_level_action_required rule record one item at a time; the items, thresholds, labels and citations come from rule records, and this file only checks the input.
 * @module domain/corrective_actions
 * @see X-2.7; X-18; X-18.1; X-18.2; X-18.4; 7 CFR 275.16(b)
 * @remarks
 * Data handled: plan title, office, element, owner and notes; no client data. Plans come from finalized results and cannot change a finding. The trigger test reads only yearly rates and sample counts.
 * Access: `ca:read` to list (without `ca:write`, only the user's own office); `ca:write` to create and move plans. Nobody approves a plan they wrote.
 */
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {Db} from '../db/client.js';
import {one, q} from '../db/client.js';
import type {AgencyConfig} from '../config.js';
import type {Audit} from '../audit/chain.js';
import {Policy, type Principal} from '../policy/permissions.js';
import {DomainError} from './errors.js';
import {diffDays} from './deadlines.js';
import {todayYmd} from './deadlines.js';
import {
  asPercent,
  PERCENT_MAX,
  PERCENT_MIN,
  type Percent,
  type QcRules,
} from './qc_rules.js';

export const PLAN_STATUSES = [
  'draft',
  'submitted',
  'approved',
  'in_progress',
  'closed',
  'withdrawn',
] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

/** The only moves a plan may make. Returning a submitted plan to draft needs a note. */
export const PLAN_MOVES: Record<PlanStatus, PlanStatus[]> = {
  draft: ['submitted', 'withdrawn'],
  submitted: ['approved', 'draft', 'withdrawn'],
  approved: ['in_progress', 'withdrawn'],
  in_progress: ['closed', 'withdrawn'],
  closed: [],
  withdrawn: [],
};
/** The moves a plan in `status` may make. Reads own properties only, so a stored status outside PLAN_STATUSES gives no moves, never an Object.prototype value. */
const movesFrom = (status: string): PlanStatus[] =>
  Object.hasOwn(PLAN_MOVES, status)
    ? ((Object.getOwnPropertyDescriptor(PLAN_MOVES, status)?.value as
        PlanStatus[] | undefined) ?? [])
    : [];
const NOTE_REQUIRED: PlanStatus[] = ['draft', 'withdrawn'];
export const DUE_SOON_DAYS = 7;
/** X-2.7: what a view shows for a plan that names no owner. A plan cannot be submitted without one, but older drafts and plans made by alert rules may have none. */
export const NO_OWNER = 'No owner named';

/** One sample's size and how many of its cases were coded "not complete": 7 CFR 275.12(g)(1) for active cases, 275.13(e)(1) for negative cases. */
export interface SampleCount {
  sampled: number;
  notComplete: number;
}
/** The year's QC figures that 7 CFR 275.16(b) tests. Rates are percents from 0 to 100. A missing figure is null or left out. */
export interface TriggerInput {
  paymentErrorRatePct?: number | null;
  negativeErrorRatePct?: number | null;
  active?: SampleCount | null;
  negative?: SampleCount | null;
}
/**
 * Which fact of the qc.cap.state_level_action_required record each input feeds. These are the record's input names, not rule values.
 * A record fact with no input here and no threshold goes to a person.
 */
export const TRIGGER_FACTS = {
  paymentErrorRatePct: 'v.payment_error_rate_pct',
  negativeErrorRatePct: 'v.negative_error_rate_pct',
  active: 'v.active_not_complete_pct',
  negative: 'v.negative_not_complete_pct',
} as const satisfies Record<keyof TriggerInput, string>;

/** Where a tested item's figures come from. */
interface FromRecord {
  /** The fact id in the test record. */
  item: string;
  /** The threshold record's title. */
  label: string;
  threshold: Percent;
  ruleId: string;
  jurisdiction: string;
  citation: string;
}
export type TriggerResult =
  | (FromRecord & {status: 'met' | 'not_met'; value: Percent})
  | (FromRecord & {
      status: 'unavailable';
      /** What is missing or wrong in the input, in plain words. */
      reason: string;
    })
  | {
      status: 'needs_person';
      item: string;
      /** The threshold record's title, or null when the record has no title for this item. */
      label: string | null;
      /** The threshold record, or the test record when the item is a fact with no threshold. */
      ruleId: string;
      citation: string;
      jurisdiction: string;
    };

type Checked = {ok: true; value: Percent} | {ok: false; reason: string};
const rateOf = (v: number | null | undefined): Checked => {
  if (v === null || v === undefined)
    return {ok: false, reason: 'No rate was given. Enter the rate.'};
  const p = asPercent(v);
  return p === null
    ? {
        ok: false,
        reason: `The rate ${String(v)} is not a percent from ${PERCENT_MIN} to ${PERCENT_MAX}. Check the figure.`,
      }
    : {ok: true, value: p};
};
const shareOf = (s: SampleCount | null | undefined): Checked => {
  if (!s)
    return {ok: false, reason: 'No sample counts were given. Enter them.'};
  const whole = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if (!whole(s.sampled) || !whole(s.notComplete) || s.sampled === 0)
    return {
      ok: false,
      reason:
        'Sample counts must be whole numbers, and the sample must have at least one case.',
    };
  if (s.notComplete > s.sampled)
    return {
      ok: false,
      reason:
        'More cases are coded "not complete" than are in the sample. Check the counts.',
    };
  const p = asPercent((s.notComplete * PERCENT_MAX) / s.sampled);
  return p === null
    ? {ok: false, reason: 'The counts do not give a percent. Check them.'}
    : {ok: true, value: p};
};
/** The input check for each record fact, keyed by fact id. A Map, so an unknown fact id finds nothing and never reaches a prototype value. */
const CHECKS = new Map<string, (i: TriggerInput) => Checked>([
  [TRIGGER_FACTS.paymentErrorRatePct, i => rateOf(i.paymentErrorRatePct)],
  [TRIGGER_FACTS.negativeErrorRatePct, i => rateOf(i.negativeErrorRatePct)],
  [TRIGGER_FACTS.active, i => shareOf(i.active)],
  [TRIGGER_FACTS.negative, i => shareOf(i.negative)],
]);
const NO_INPUT: Checked = {
  ok: false,
  reason: 'This item has no input field yet. Ask for one to be added.',
};
const checkFor = (factId: string, input: TriggerInput): Checked =>
  CHECKS.get(factId)?.(input) ?? NO_INPUT;

/**
 * Tests the year's QC figures against the 7 CFR 275.16(b) corrective action triggers.
 * The items, thresholds, labels and citations come from the qc.cap.state_level_action_required record and its threshold records, for the agency's jurisdiction and the sample month.
 * Each item runs the whole record through the rule engine, so a change to the record changes the result. This code only checks the input and reports figures it cannot test.
 * A missing or out-of-range figure gives "unavailable", never "not met". A fact with no threshold always needs a person.
 */
export function correctiveActionTriggers(
  rules: Pick<QcRules, 'correctiveActionTest'>,
  sampleMonth: string,
  input: TriggerInput,
): TriggerResult[] {
  const t = rules.correctiveActionTest(sampleMonth);
  return t.items.map((it): TriggerResult => {
    if (it.kind === 'person')
      return {
        status: 'needs_person',
        item: it.factId,
        label: null,
        ruleId: t.ruleId,
        citation: t.citation,
        jurisdiction: t.jurisdiction,
      };
    const th = it.threshold;
    const from = {
      item: it.factId,
      label: th.title,
      threshold: th.value,
      ruleId: th.ruleId,
      jurisdiction: th.jurisdiction,
      citation: th.citation,
    };
    const c = checkFor(it.factId, input);
    if (!c.ok) return {...from, status: 'unavailable', reason: c.reason};
    if (t.meets(it.factId, c.value))
      return {...from, status: 'met', value: c.value};
    return t.belowNeedsPerson(th.ruleId)
      ? {
          status: 'needs_person',
          item: it.factId,
          label: th.title,
          ruleId: th.ruleId,
          citation: th.citation,
          jurisdiction: th.jurisdiction,
        }
      : {...from, status: 'not_met', value: c.value};
  });
}

const Create = z
  .object({
    title: z.string().trim().min(3).max(200),
    description: z.string().trim().max(2000).optional(),
    office: z.string().trim().max(100).optional(),
    element: z.string().trim().max(10).optional(),
    owner: z.string().trim().max(120).optional(),
    ownerUserId: z.string().trim().max(60).optional(),
    due: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    trainingModuleId: z.string().trim().max(60).optional(),
  })
  .strict();

export class CorrectiveActionService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
  ) {
    this.policy = new Policy(cfg);
  }

  private async deny(
    p: Principal,
    action: string,
    id: string | undefined,
    why: string,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: 'corrective_action',
      resourceId: id,
      outcome: 'deny',
      detail: {reason: why},
    });
    throw new DomainError('forbidden', why, 403);
  }
  private log(
    p: Principal,
    action: string,
    id: string,
    detail: Record<string, unknown>,
  ) {
    return this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: 'corrective_action',
      resourceId: id,
      outcome: 'success',
      detail,
    });
  }

  /** Whether a plan is late, using the plan's own due date and today's date. Closed and withdrawn plans are never flagged. */
  static dueState(
    status: string,
    due: string | null,
    today: string,
    soonDays = DUE_SOON_DAYS,
  ): {daysLeft: number | null; flag: 'overdue' | 'due_soon' | null} {
    if (!due || status === 'closed' || status === 'withdrawn')
      return {daysLeft: null, flag: null};
    const daysLeft = diffDays(due, today);
    return {
      daysLeft,
      flag: daysLeft < 0 ? 'overdue' : daysLeft <= soonDays ? 'due_soon' : null,
    };
  }

  async list(
    p: Principal,
    today = todayYmd(this.cfg.accountManagement.workHours.timeZone),
  ) {
    if (p.kind !== 'human' || !this.policy.has(p, 'ca:read'))
      return this.deny(
        p,
        'ca.list',
        undefined,
        'no permission to read corrective actions',
      );
    const all = this.policy.has(p, 'ca:write');
    // The "due soon" window is the State's number: the widest switched-on plan-due-soon rule, else 7 days.
    const soon =
      (
        await one<{d: number | null}>(
          this.db,
          "SELECT max(threshold) AS d FROM alert_rules WHERE agency_id=$1 AND enabled AND trigger='plan_due_soon' AND threshold IS NOT NULL",
          [this.cfg.agencyId],
        )
      )?.d ?? DUE_SOON_DAYS;
    const rows = await q<{
      id: string;
      agency_id: string;
      office: string | null;
      element: string | null;
      title: string;
      owner: string | null;
      due: Date | null;
      status:
        | 'draft'
        | 'submitted'
        | 'approved'
        | 'in_progress'
        | 'closed'
        | 'withdrawn';
      description: string | null;
      owner_user_id: string | null;
      training_module_id: string | null;
      created_by: string | null;
      created_at: Date;
      closed_at: Date | null;
      due_text: string | null;
      owner_name: string | null;
    }>(
      this.db,
      `SELECT c.*, c.due::text AS due_text, u.display_name AS owner_name FROM corrective_actions c LEFT JOIN users u ON u.id=c.owner_user_id
      WHERE c.agency_id=$1${all ? '' : ' AND c.office=$2'} ORDER BY c.created_at DESC`,
      all ? [this.cfg.agencyId] : [this.cfg.agencyId, p.office],
    );
    return rows.map(r => ({
      id: r.id,
      title: r.title,
      description: r.description,
      office: r.office,
      element: r.element,
      owner: r.owner_name ?? r.owner,
      ownerUserId: r.owner_user_id,
      due: r.due_text,
      status: r.status,
      trainingModuleId: r.training_module_id,
      closedAt: r.closed_at,
      createdAt: r.created_at,
      ...CorrectiveActionService.dueState(r.status, r.due_text, today, soon),
      moves: this.policy.has(p, 'ca:write') ? movesFrom(r.status) : [],
    }));
  }

  async history(p: Principal, id: string) {
    if (p.kind !== 'human' || !this.policy.has(p, 'ca:read'))
      return this.deny(
        p,
        'ca.history',
        id,
        'no permission to read corrective actions',
      );
    return q(
      this.db,
      'SELECT e.from_status AS "from", e.to_status AS "to", e.note, e.by_user AS "by", u.display_name AS "byName", e.at FROM corrective_action_events e LEFT JOIN users u ON u.id=e.by_user WHERE e.action_id=$1 AND e.agency_id=$2 ORDER BY e.id',
      [id, this.cfg.agencyId],
    );
  }

  async create(p: Principal, input: unknown): Promise<{id: string}> {
    if (p.kind !== 'human' || !this.policy.has(p, 'ca:write'))
      return this.deny(
        p,
        'ca.create',
        undefined,
        'no permission to write corrective actions',
      );
    const b = Create.parse(input);
    if (b.trainingModuleId) await this.moduleExists(b.trainingModuleId);
    const id = randomUUID();
    await this.db.transaction(async tx => {
      await tx.query(
        'INSERT INTO corrective_actions (id,agency_id,office,element,title,description,owner,owner_user_id,due,training_module_id,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
        [
          id,
          this.cfg.agencyId,
          b.office ?? null,
          b.element ?? null,
          b.title,
          b.description ?? null,
          b.owner ?? null,
          b.ownerUserId ?? null,
          b.due ?? null,
          b.trainingModuleId ?? null,
          p.id,
        ],
      );
      await tx.query(
        'INSERT INTO corrective_action_events (agency_id,action_id,from_status,to_status,by_user) VALUES ($1,$2,NULL,$3,$4)',
        [this.cfg.agencyId, id, 'draft', p.id],
      );
    });
    await this.log(p, 'ca.create', id, {
      office: b.office,
      element: b.element,
    });
    return {id};
  }

  private async moduleExists(moduleId: string) {
    const m = await one<{id: string}>(
      this.db,
      'SELECT id FROM training_modules WHERE id=$1 AND agency_id=$2',
      [moduleId, this.cfg.agencyId],
    );
    if (!m)
      throw new DomainError(
        'bad_module',
        'That training module does not exist. Pick one from the training library.',
        400,
      );
  }

  /** Moves a plan one step. Each rule here has its own plain error so the person knows what to fix. An owner name can be set with the move to submitted or draft, like the due date. */
  async move(
    p: Principal,
    id: string,
    to: PlanStatus,
    note?: string,
    due?: string,
    owner?: string,
  ): Promise<{status: PlanStatus}> {
    if (p.kind !== 'human' || !this.policy.has(p, 'ca:write'))
      return this.deny(
        p,
        'ca.move',
        id,
        'no permission to write corrective actions',
      );
    const a = await one<{
      id: string;
      agency_id: string;
      office: string | null;
      element: string | null;
      title: string;
      owner: string | null;
      due: Date | null;
      status:
        | 'draft'
        | 'submitted'
        | 'approved'
        | 'in_progress'
        | 'closed'
        | 'withdrawn';
      description: string | null;
      owner_user_id: string | null;
      training_module_id: string | null;
      created_by: string | null;
      created_at: Date;
      closed_at: Date | null;
      due_text: string | null;
    }>(
      this.db,
      'SELECT *, due::text AS due_text FROM corrective_actions WHERE id=$1 AND agency_id=$2',
      [id, this.cfg.agencyId],
    );
    if (!a)
      throw new DomainError('not_found', 'Corrective action not found', 404);
    const from = a.status;
    if (!movesFrom(from).includes(to))
      throw new DomainError(
        'wrong_state',
        `A plan that is ${from.replace('_', ' ')} cannot move to ${to.replace('_', ' ')}.`,
        409,
      );
    const n = note?.trim() ?? '';
    if (NOTE_REQUIRED.includes(to) && n.length < 5)
      throw new DomainError(
        'note_required',
        'Say why, in at least 5 characters.',
        400,
      );
    if (due !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(due))
      throw new DomainError('bad_due', 'Enter the due date as a date.', 400);
    if (due && (to === 'submitted' || to === 'draft')) a.due_text = due; // a due date can be set or changed while the plan is not yet approved
    if (to === 'submitted' && !a.due_text)
      throw new DomainError(
        'due_required',
        'Set a due date before you submit the plan.',
        400,
      );
    const ownerName = owner?.trim() ?? '';
    if (ownerName.length > 120)
      throw new DomainError(
        'bad_owner',
        'Shorten the owner name to 120 characters or fewer.',
        400,
      );
    const setOwner = ownerName && (to === 'submitted' || to === 'draft');
    // X-2.7: each open plan names who answers for it, so a plan cannot be submitted without an owner.
    if (to === 'submitted' && !setOwner && !a.owner?.trim() && !a.owner_user_id)
      throw new DomainError(
        'owner_required',
        'Name an owner before you submit the plan.',
        400,
      );
    if (to === 'approved' && a.created_by === p.id)
      return this.deny(
        p,
        'ca.move',
        id,
        'You wrote this plan, so someone else must approve it',
      );
    if (to === 'closed' && a.training_module_id) {
      const done = a.owner_user_id
        ? await one<{'1': number}>(
            this.db,
            "SELECT 1 FROM training_completions WHERE module_id=$1 AND user_id=$2 AND status='passed'",
            [a.training_module_id, a.owner_user_id],
          )
        : null;
      if (!done)
        throw new DomainError(
          'training_required',
          'This plan needs its training module passed by the owner before it can close.',
          409,
        );
    }
    await this.db.transaction(async tx => {
      if (due && (to === 'submitted' || to === 'draft'))
        await tx.query('UPDATE corrective_actions SET due=$2 WHERE id=$1', [
          id,
          due,
        ]);
      if (setOwner)
        await tx.query('UPDATE corrective_actions SET owner=$2 WHERE id=$1', [
          id,
          ownerName,
        ]);
      await tx.query(
        "UPDATE corrective_actions SET status=$2, closed_at=CASE WHEN $2 IN ('closed','withdrawn') THEN now() ELSE closed_at END WHERE id=$1",
        [id, to],
      );
      await tx.query(
        'INSERT INTO corrective_action_events (agency_id,action_id,from_status,to_status,note,by_user) VALUES ($1,$2,$3,$4,$5,$6)',
        [this.cfg.agencyId, id, from, to, n || null, p.id],
      );
    });
    await this.log(p, 'ca.move', id, {from, to});
    return {status: to};
  }
}
