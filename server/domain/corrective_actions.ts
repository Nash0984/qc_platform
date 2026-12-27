// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Corrective action plans: a plan moves from draft to submitted, approved, in progress and closed, or is withdrawn; every move is recorded with who, when and why, and applies only if the plan has not moved since it was read. A plan needs a due date and a named owner before it is submitted, and is flagged as due soon or overdue. A plan can require a training module, and it cannot close until its owner has passed that module. Also tests the year's payment error rate, negative case error rate and "not complete" shares against the 7 CFR 275.16(b) triggers by running the qc.cap.state_level_action_required rule record one item at a time; the items, thresholds, labels and citations come from rule records, and this file only checks the input. The trigger check asks Z3 the same questions, takes the fiscal year's FNA-published rates from a person, counts the active and negative "not complete" shares from the disposition stored on each case (FNS-380-1 item 7 and FNS-245 item N), and makes one draft plan for the year when an item is met (adapted from JAWN checkThresholdAndAutoFlag).
 * @module domain/corrective_actions
 * @see X-2.7; X-18; X-18.1; X-18.2; X-18.4; 7 CFR 275.16(b); 7 CFR 275.12(g); 7 CFR 275.13(e); FNS-245 item N
 * @remarks
 * Data handled: plan details and, only for payment correction tracking, the linked frozen result, observed issuance and agency evidence reference. Plans cannot change a finding. The trigger test reads yearly rates and counts cases by disposition without reading their individual records.
 * Access: `ca:read` to list (without `ca:write`, only the user's own office, and the case link only for a case in that office); `ca:write` to create and move plans and to run the trigger check. Nobody approves a plan they wrote.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  snapPaymentEvidence,
  type SnapPaymentEvidence,
} from "../../shared/snap_payment_evidence.js";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import { EngineMismatch } from "./calc.js";
import { FactsNeeded, SolverFailed } from "../rules/solve.js";
import { diffDays } from "./deadlines.js";
import { monthsOfFiscalYear } from "./sampling.js";
import { DISP_COMPLETE, DISP_INCOMPLETE } from "./codes.js";
import { todayYmd } from "./deadlines.js";
import {
  paymentReviewFromFrozen,
  readPaymentReview,
  reconcileSnapPayment,
} from "./snap_payment_correction.js";
import {
  asPercent,
  PERCENT_MAX,
  PERCENT_MIN,
  type Percent,
  type QcRules,
} from "./qc_rules.js";

export const PLAN_STATUSES = [
  "draft",
  "submitted",
  "approved",
  "in_progress",
  "closed",
  "withdrawn",
] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

/** One corrective_actions row as the plan list and the status move read it, with the due date as text. */
interface PlanRow {
  id: string;
  agency_id: string;
  office: string | null;
  element: string | null;
  title: string;
  owner: string | null;
  due: Date | null;
  status: PlanStatus;
  description: string | null;
  owner_user_id: string | null;
  training_module_id: string | null;
  case_id: string | null;
  created_by: string | null;
  created_at: Date;
  closed_at: Date | null;
  due_text: string | null;
  payment_review_round: number | null;
  payment_evidence: SnapPaymentEvidence | null;
}

/** The only moves a plan may make. Returning a submitted plan to draft needs a note. */
export const PLAN_MOVES: Record<PlanStatus, PlanStatus[]> = {
  draft: ["submitted", "withdrawn"],
  submitted: ["approved", "draft", "withdrawn"],
  approved: ["in_progress", "withdrawn"],
  in_progress: ["closed", "withdrawn"],
  closed: [],
  withdrawn: [],
};
/** The moves a plan in `status` may make. Reads own properties only, so a stored status outside PLAN_STATUSES gives no moves, never an Object.prototype value. */
const movesFrom = (status: string): PlanStatus[] =>
  Object.hasOwn(PLAN_MOVES, status)
    ? ((Object.getOwnPropertyDescriptor(PLAN_MOVES, status)?.value as
        PlanStatus[] | undefined) ?? [])
    : [];
const NOTE_REQUIRED: PlanStatus[] = ["draft", "withdrawn"];
export const DUE_SOON_DAYS = 7;
/** X-2.7: what a view shows for a plan that names no owner. A plan cannot be submitted without one, but older drafts and plans made by alert rules may have none. */
export const NO_OWNER = "No owner named";

/** One sample's size and how many of its cases were coded "not complete": 7 CFR 275.12(g)(1) for active cases, 275.13(e)(1) for negative cases. */
export interface SampleCount {
  sampled: number;
  notComplete: number;
}
/** A sample whose share cannot be counted, with the reason in plain words. */
export interface ShareUnavailable {
  unavailable: string;
}
/** The year's QC figures that 7 CFR 275.16(b) tests. Rates are percents from 0 to 100. A missing figure is null or left out. */
export interface TriggerInput {
  paymentErrorRatePct?: number | null;
  negativeErrorRatePct?: number | null;
  active?: SampleCount | ShareUnavailable | null;
  negative?: SampleCount | ShareUnavailable | null;
}
/**
 * Which fact of the qc.cap.state_level_action_required record each input feeds. These are the record's input names, not rule values.
 * A record fact with no input here and no threshold goes to a person.
 */
export const TRIGGER_FACTS = {
  paymentErrorRatePct: "v.payment_error_rate_pct",
  negativeErrorRatePct: "v.negative_error_rate_pct",
  active: "v.active_not_complete_pct",
  negative: "v.negative_not_complete_pct",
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
  | (FromRecord & { status: "met" | "not_met"; value: Percent })
  | (FromRecord & {
      status: "unavailable";
      /** What is missing or wrong in the input, in plain words. */
      reason: string;
    })
  | {
      status: "needs_person";
      item: string;
      /** The threshold record's title, or null when the record has no title for this item. */
      label: string | null;
      /** The threshold record, or the test record when the item is a fact with no threshold. */
      ruleId: string;
      citation: string;
      jurisdiction: string;
    };

type Checked = { ok: true; value: Percent } | { ok: false; reason: string };
const rateOf = (v: number | null | undefined): Checked => {
  if (v === null || v === undefined)
    return { ok: false, reason: "No rate was given. Enter the rate." };
  const p = asPercent(v);
  return p === null
    ? {
        ok: false,
        reason: `The rate ${String(v)} is not a percent from ${PERCENT_MIN} to ${PERCENT_MAX}. Check the figure.`,
      }
    : { ok: true, value: p };
};
const shareOf = (
  s: SampleCount | ShareUnavailable | null | undefined,
): Checked => {
  if (!s)
    return { ok: false, reason: "No sample counts were given. Enter them." };
  if ("unavailable" in s) return { ok: false, reason: s.unavailable };
  const whole = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if (!whole(s.sampled) || !whole(s.notComplete) || s.sampled === 0)
    return {
      ok: false,
      reason:
        "Sample counts must be whole numbers, and the sample must have at least one case.",
    };
  if (s.notComplete > s.sampled)
    return {
      ok: false,
      reason:
        'More cases are coded "not complete" than are in the sample. Check the counts.',
    };
  const p = asPercent((s.notComplete * PERCENT_MAX) / s.sampled);
  return p === null
    ? { ok: false, reason: "The counts do not give a percent. Check them." }
    : { ok: true, value: p };
};
/** The input check for each record fact, keyed by fact id. A Map, so an unknown fact id finds nothing and never reaches a prototype value. */
const CHECKS = new Map<string, (i: TriggerInput) => Checked>([
  [TRIGGER_FACTS.paymentErrorRatePct, (i) => rateOf(i.paymentErrorRatePct)],
  [TRIGGER_FACTS.negativeErrorRatePct, (i) => rateOf(i.negativeErrorRatePct)],
  [TRIGGER_FACTS.active, (i) => shareOf(i.active)],
  [TRIGGER_FACTS.negative, (i) => shareOf(i.negative)],
]);
const NO_INPUT: Checked = {
  ok: false,
  reason: "This item has no input field yet. Ask for one to be added.",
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
  rules: Pick<QcRules, "correctiveActionTest">,
  sampleMonth: string,
  input: TriggerInput,
): TriggerResult[] {
  const t = rules.correctiveActionTest(sampleMonth);
  return t.items.map((it): TriggerResult => {
    if (it.kind === "person")
      return {
        status: "needs_person",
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
    if (!c.ok) return { ...from, status: "unavailable", reason: c.reason };
    if (t.meets(it.factId, c.value))
      return { ...from, status: "met", value: c.value };
    return t.belowNeedsPerson(th.ruleId)
      ? {
          status: "needs_person",
          item: it.factId,
          label: th.title,
          ruleId: th.ruleId,
          citation: th.citation,
          jurisdiction: th.jurisdiction,
        }
      : { ...from, status: "not_met", value: c.value };
  });
}

/** One Z3 answer behind a tested item, with the hashes that let it be checked again. */
export interface TriggerProof {
  item: string;
  met: boolean;
  ruleSetHash: string;
  scriptSha256: string;
}
/**
 * Runs the 7 CFR 275.16(b) test as correctiveActionTriggers() does, then asks Z3 the same question for every item that has a figure.
 * A different answer from Z3 throws EngineMismatch, so a result is only returned when both engines agree.
 */
export async function proveCorrectiveActionTriggers(
  rules: Pick<QcRules, "correctiveActionTest">,
  sampleMonth: string,
  input: TriggerInput,
): Promise<{ results: TriggerResult[]; proofs: TriggerProof[] }> {
  const results = correctiveActionTriggers(rules, sampleMonth, input);
  const t = rules.correctiveActionTest(sampleMonth);
  const proofs = await Promise.all(
    results.flatMap((r) => {
      const c = checkFor(r.item, input);
      return c.ok
        ? [t.prove(r.item, c.value).then((z) => ({ item: r.item, ...z }))]
        : [];
    }),
  );
  return { results, proofs };
}

/** The fiscal year's figures for the trigger check. FNA tells each State its official payment and negative error rates by June 30 (7 CFR 275.23(c)). */
const TriggerCheck = z
  .object({
    fiscalYear: z.number().int().positive(),
    fnaNoticeDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine((d) => {
        const t = Date.parse(`${d}T00:00:00Z`);
        return !Number.isNaN(t) && new Date(t).toISOString().startsWith(d);
      }, "Enter the FNA notice date as a real date, year-month-day, such as 2026-06-30."),
    paymentErrorRatePct: z.number().nullable().optional(),
    negativeErrorRatePct: z.number().nullable().optional(),
    // The active sample is counted from the dispositions stored on the cases, so it is never typed in.
    active: z
      .undefined({
        error:
          "Leave out the active sample counts. The check counts them from the disposition recorded on each case.",
      })
      .optional(),
    // The negative sample is counted from the FNS-245 item N dispositions stored on the cases (7 CFR 275.13(e)), so it is never typed in.
    negative: z
      .undefined({
        error:
          "Leave out the negative sample counts. The check counts them from the disposition recorded on each case.",
      })
      .optional(),
  })
  .strict();
/** The last sample month of a fiscal year, from monthsOfFiscalYear (server/domain/sampling.ts): its rules are the ones in force for the year's test. */
const lastMonthOf = (fy: number) => monthsOfFiscalYear(fy).at(-1)!;
/** The title of the draft plan the check makes, with the test record's own citation. One open plan with this title stands for the fiscal year. */
export const triggerPlanTitle = (citation: string, fy: number) =>
  `${citation} corrective action plan, fiscal year ${fy}`;

/** A date such as 2026-06-30 written as "June 30, 2026" (docs/COPY_STANDARD.md). */
const longDate = (ymd: string) =>
  new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
/** The proved trigger test, with each solver failure turned into the error a person sees, as server/domain/cases.ts does. */
async function provedOrDomainError(
  rules: Pick<QcRules, "correctiveActionTest">,
  sampleMonth: string,
  input: TriggerInput,
) {
  try {
    return await proveCorrectiveActionTriggers(rules, sampleMonth, input);
  } catch (e) {
    if (e instanceof FactsNeeded)
      throw new DomainError("facts_needed", e.message, 422, { facts: e.facts });
    if (e instanceof EngineMismatch)
      throw new DomainError("engine_mismatch", e.message, 500, {
        rule: e.ruleId,
      });
    if (e instanceof SolverFailed)
      throw new DomainError(
        "solver_failed",
        `${e.message}. Try again. If it happens again, tell the platform team.`,
        503,
      );
    throw e;
  }
}

export const createCorrectiveAction = z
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
    /** The review number on the case sheet that the plan answers. */
    reviewNo: z.string().trim().min(1).max(40).optional(),
    trackSnapPayment: z
      .boolean()
      .describe(
        "Require agency payment or recovery evidence before closing this plan for a released SNAP review.",
      )
      .optional(),
  })
  .strict();

export class CorrectiveActionService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    /** The QC rule records, for the 7 CFR 275.16(b) trigger check. */
    private qc?: Pick<QcRules, "correctiveActionTest">,
  ) {
    this.policy = new Policy(cfg);
  }

  /**
   * 7 CFR 275.16(b): a person enters the fiscal year's FNA-published rates; the active and negative "not complete" shares are counted from the disposition stored on each case. The check tests them on the rule engine and Z3.
   * When an item is met and the year has no open plan, a draft plan is made for a person to complete and approve. Adapted from JAWN
   * jawn-iee/source/quality-control/cap/correctiveActionPlan.service.ts checkThresholdAndAutoFlag (b75fbe6cf); its rolling 6-month count, fixed 6% and
   * automatic fiscal year from the clock are not carried over.
   */
  async checkTriggers(p: Principal, input: unknown) {
    if (p.kind !== "human" || !this.policy.has(p, "ca:write"))
      return this.deny(
        p,
        "ca.trigger_check",
        undefined,
        "no permission to write corrective actions",
      );
    if (!this.qc)
      throw new Error("The trigger check needs the QC rule records");
    const b = TriggerCheck.parse(input);
    const { fiscalYear, fnaNoticeDate, ...typed } = b;
    const activeSample = await this.sampleShare(fiscalYear, "Active");
    const negativeSample = await this.sampleShare(fiscalYear, "Negative");
    const computedNegativeRate =
      await this.computedNegativeErrorRate(fiscalYear);
    const figures: TriggerInput = {
      ...typed,
      active: activeSample.share,
      negative: negativeSample.share,
    };
    const counted: string[] = [TRIGGER_FACTS.active, TRIGGER_FACTS.negative];
    const { results, proofs } = await provedOrDomainError(
      this.qc,
      lastMonthOf(fiscalYear),
      figures,
    );
    const met = results.flatMap((r) =>
      r.status === "met"
        ? [
            `${r.label}: the limit is ${r.threshold}%, the figure ${counted.includes(r.item) ? "counted from the cases" : "entered"} is ${r.value}%`,
          ]
        : [],
    );
    const title = triggerPlanTitle(
      this.qc.correctiveActionTest(lastMonthOf(fiscalYear)).citation,
      fiscalYear,
    );
    const plan = met.length
      ? await this.db.transaction(async (tx) => {
          // One plan per year: two checks at once wait here, so the second finds the first one's plan.
          await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
            `${this.cfg.agencyId}:${title}`,
          ]);
          const open = await one<{ id: string }>(
            tx,
            "SELECT id FROM corrective_actions WHERE agency_id=$1 AND title=$2 AND status NOT IN ('closed','withdrawn') ORDER BY created_at LIMIT 1 FOR UPDATE",
            [this.cfg.agencyId, title],
          );
          if (open) return { id: open.id, created: false };
          const id = randomUUID();
          await tx.query(
            "INSERT INTO corrective_actions (id,agency_id,title,description,created_by) VALUES ($1,$2,$3,$4,$5)",
            [
              id,
              this.cfg.agencyId,
              title,
              `Made by the trigger check on the federal figures of ${longDate(fnaNoticeDate)}. These limits were reached: ${met.join("; ")}. Add the owner, due date and actions, then submit the plan.`,
              p.id,
            ],
          );
          await tx.query(
            "INSERT INTO corrective_action_events (agency_id,action_id,from_status,to_status,by_user) VALUES ($1,$2,NULL,$3,$4)",
            [this.cfg.agencyId, id, "draft", p.id],
          );
          return { id, created: true };
        })
      : null;
    await this.log(p, "ca.trigger_check", plan?.id ?? `fy-${fiscalYear}`, {
      fiscalYear,
      fnaNoticeDate,
      figures,
      activeSample: activeSample.counts,
      negativeSample: negativeSample.counts,
      computedNegativeRate,
      results: results.map((r) => ({ item: r.item, status: r.status })),
      proofs,
      planCreated: plan?.created ?? false,
    });
    return {
      fiscalYear,
      activeSample: activeSample.counts,
      negativeSample: negativeSample.counts,
      computedNegativeRate,
      results,
      proofs,
      plan,
    };
  }

  /** Computes the negative case error rate from frozen negative_case_results (invalid actions over completed reviews, 7 CFR 275.23) for the fiscal year. */
  private async computedNegativeErrorRate(fy: number): Promise<{
    completed: number;
    invalid: number;
    ratePct: number | null;
  }> {
    const months = monthsOfFiscalYear(fy);
    const row = (await one<{ completed: string; invalid: string }>(
      this.db,
      `SELECT count(*) FILTER (WHERE r.finding IS NOT NULL) AS completed,
              count(*) FILTER (WHERE r.finding = 'invalid') AS invalid
         FROM negative_case_results r
         JOIN cases c ON c.id = r.case_id
        WHERE r.agency_id = $1
          AND c.sample_month = ANY($2::text[])`,
      [this.cfg.agencyId, months],
    )) ?? { completed: "0", invalid: "0" };
    const completed = Number(row.completed);
    const invalid = Number(row.invalid);
    return {
      completed,
      invalid,
      ratePct:
        completed > 0 ? Math.round((invalid / completed) * 10000) / 100 : null,
    };
  }

  /**
   * 7 CFR 275.16(b)(4) for one sample: the share of the fiscal year's QC cases of that type coded not complete (code 3 on FNS-380-1 item 7 for active cases, 7 CFR 275.12(g)(1); on FNS-245 item N for negative cases, 7 CFR 275.13(e)(1)).
   * The share is out of the cases coded complete or not complete. Cases coded not subject to review or deselected are eliminated from the sample (7 CFR 275.12(g)(2), 275.13(e)(2)), so they are not counted.
   * The share is unavailable while any case has no disposition, so a partial count is never reported as "not met".
   */
  private async sampleShare(fy: number, caseType: "Active" | "Negative") {
    const c = (await one<{
      cases: number;
      complete: number;
      notComplete: number;
      notYetCoded: number;
    }>(
      this.db,
      `SELECT count(*)::int AS cases, count(*) FILTER (WHERE disposition = $3)::int AS complete,
         count(*) FILTER (WHERE disposition = $4)::int AS "notComplete", count(*) FILTER (WHERE disposition IS NULL)::int AS "notYetCoded"
       FROM cases WHERE agency_id = $1 AND kind = 'qc' AND case_type = $5 AND sample_month = ANY($2::text[])`,
      [
        this.cfg.agencyId,
        monthsOfFiscalYear(fy),
        DISP_COMPLETE,
        DISP_INCOMPLETE,
        caseType,
      ],
    ))!;
    const sampled = c.complete + c.notComplete;
    const counts = { ...c, sampled };
    const type = caseType.toLowerCase();
    const plural = (n: number, one: string, many: string) =>
      `${n} ${type} ${n === 1 ? one : many}`;
    const share: SampleCount | ShareUnavailable = !c.cases
      ? {
          unavailable: `No ${type} cases from fiscal year ${fy} are in the platform, so the "not complete" share cannot be counted. Load the year's ${type} sample first.`,
        }
      : c.notYetCoded
        ? {
            unavailable: `${plural(c.notYetCoded, "case", "cases")} from fiscal year ${fy} ${c.notYetCoded === 1 ? "has" : "have"} no disposition yet. Record the disposition on each case, then run the check again.`,
          }
        : !sampled
          ? {
              unavailable: `No ${type} case from fiscal year ${fy} is coded complete or incomplete, so the "not complete" share cannot be counted.`,
            }
          : { sampled, notComplete: c.notComplete };
    return { counts, share };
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
      resourceType: "corrective_action",
      resourceId: id,
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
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
      resourceType: "corrective_action",
      resourceId: id,
      outcome: "success",
      detail,
    });
  }

  /** Whether a plan is late, using the plan's own due date and today's date. Closed and withdrawn plans are never flagged. */
  static dueState(
    status: string,
    due: string | null,
    today: string,
    soonDays = DUE_SOON_DAYS,
  ): { daysLeft: number | null; flag: "overdue" | "due_soon" | null } {
    if (!due || status === "closed" || status === "withdrawn")
      return { daysLeft: null, flag: null };
    const daysLeft = diffDays(due, today);
    return {
      daysLeft,
      flag: daysLeft < 0 ? "overdue" : daysLeft <= soonDays ? "due_soon" : null,
    };
  }

  async list(
    p: Principal,
    today = todayYmd(this.cfg.accountManagement.workHours.timeZone),
  ) {
    if (p.kind !== "human" || !this.policy.has(p, "ca:read"))
      return this.deny(
        p,
        "ca.list",
        undefined,
        "no permission to read corrective actions",
      );
    const all = this.policy.has(p, "ca:write");
    // The "due soon" window is the State's number: the widest switched-on plan-due-soon rule, else 7 days.
    const soon =
      (
        await one<{ d: number | null }>(
          this.db,
          "SELECT max(threshold) AS d FROM alert_rules WHERE agency_id=$1 AND enabled AND trigger='plan_due_soon' AND threshold IS NOT NULL",
          [this.cfg.agencyId],
        )
      )?.d ?? DUE_SOON_DAYS;
    const rows = await q<
      PlanRow & {
        owner_name: string | null;
        review_no: string | null;
        case_office: string | null;
        frozen_payment: Parameters<typeof paymentReviewFromFrozen>[0] | null;
      }
    >(
      this.db,
      `SELECT c.*, c.due::text AS due_text, u.display_name AS owner_name, k.review_no AS review_no, k.office AS case_office,
        ${
          all
            ? `CASE WHEN r.round IS NOT NULL THEN json_build_object(
          'round', r.round, 'sample_month', k.sample_month, 'case_number', k.case_number, 'allotment_cents', r.allotment_cents::text,
          'error_amount_cents', r.error_amount_cents::text, 'item8', r.item8, 'rule_trace', r.rule_trace) END`
            : "NULL"
        } AS frozen_payment
      FROM corrective_actions c LEFT JOIN users u ON u.id=c.owner_user_id LEFT JOIN cases k ON k.id=c.case_id AND k.agency_id=c.agency_id
      ${all ? "LEFT JOIN case_results r ON r.case_id=k.id AND r.agency_id=c.agency_id AND r.round=c.payment_review_round" : ""}
      WHERE c.agency_id=$1${all ? "" : " AND c.office=$2"} ORDER BY c.created_at DESC`,
      all ? [this.cfg.agencyId] : [this.cfg.agencyId, p.office],
    );
    // A plan can answer a case in another office. A person who reads only their own office's plans sees the case link only when the case is in that office.
    const sees = (r: { case_office: string | null }) =>
      all || (r.case_office !== null && r.case_office === p.office);
    return rows.map((r) => ({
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
      caseId: sees(r) ? r.case_id : null,
      reviewNo: sees(r) ? r.review_no : null,
      tracksSnapPayment: all && r.payment_review_round !== null,
      paymentReview:
        all && r.frozen_payment
          ? paymentReviewFromFrozen(r.frozen_payment)
          : null,
      paymentEvidence: all ? r.payment_evidence : null,
      closedAt: r.closed_at,
      createdAt: r.created_at,
      ...CorrectiveActionService.dueState(r.status, r.due_text, today, soon),
      moves: this.policy.has(p, "ca:write") ? movesFrom(r.status) : [],
    }));
  }

  async history(p: Principal, id: string) {
    if (p.kind !== "human" || !this.policy.has(p, "ca:read"))
      return this.deny(
        p,
        "ca.history",
        id,
        "no permission to read corrective actions",
      );
    return q(
      this.db,
      'SELECT e.from_status AS "from", e.to_status AS "to", e.note, e.by_user AS "by", u.display_name AS "byName", e.at FROM corrective_action_events e LEFT JOIN users u ON u.id=e.by_user WHERE e.action_id=$1 AND e.agency_id=$2 ORDER BY e.id',
      [id, this.cfg.agencyId],
    );
  }

  async create(p: Principal, input: unknown): Promise<{ id: string }> {
    if (p.kind !== "human" || !this.policy.has(p, "ca:write"))
      return this.deny(
        p,
        "ca.create",
        undefined,
        "no permission to write corrective actions",
      );
    const b = createCorrectiveAction.parse(input);
    if (b.trainingModuleId) await this.moduleExists(b.trainingModuleId);
    const caseId = b.reviewNo ? await this.caseForReview(b.reviewNo) : null;
    const paymentReview =
      b.trackSnapPayment && caseId
        ? await readPaymentReview(this.db, this.cfg.agencyId, caseId)
        : null;
    if (b.trackSnapPayment && !paymentReview)
      throw new DomainError(
        "payment_review_required",
        "Enter the review number of a complete active SNAP underpayment or overpayment with a frozen result released in a QC upload file.",
        409,
      );
    const id = randomUUID();
    await this.db.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO corrective_actions (id,agency_id,office,element,title,description,owner,owner_user_id,due,training_module_id,case_id,created_by,payment_review_round) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)",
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
          caseId,
          p.id,
          paymentReview?.round ?? null,
        ],
      );
      await tx.query(
        "INSERT INTO corrective_action_events (agency_id,action_id,from_status,to_status,by_user) VALUES ($1,$2,NULL,$3,$4)",
        [this.cfg.agencyId, id, "draft", p.id],
      );
    });
    await this.log(p, "ca.create", id, {
      office: b.office,
      element: b.element,
      reviewNo: b.reviewNo ?? null,
    });
    return { id };
  }

  /** The case a plan answers, found by its review number on the case sheet. A number no case in this agency holds is refused, so a plan never links to nothing. */
  private async caseForReview(reviewNo: string): Promise<string> {
    const c = await one<{ id: string }>(
      this.db,
      "SELECT id FROM cases WHERE agency_id=$1 AND review_no=$2",
      [this.cfg.agencyId, reviewNo],
    );
    if (!c)
      throw new DomainError(
        "bad_review",
        `No case has review number ${reviewNo}. Check the number on the case sheet.`,
        400,
      );
    return c.id;
  }

  private async moduleExists(moduleId: string) {
    const m = await one<{ id: string }>(
      this.db,
      "SELECT id FROM training_modules WHERE id=$1 AND agency_id=$2",
      [moduleId, this.cfg.agencyId],
    );
    if (!m)
      throw new DomainError(
        "bad_module",
        "That training module does not exist. Pick one from the training library.",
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
    paymentEvidence?: SnapPaymentEvidence,
  ): Promise<{ status: PlanStatus }> {
    if (p.kind !== "human" || !this.policy.has(p, "ca:write"))
      return this.deny(
        p,
        "ca.move",
        id,
        "no permission to write corrective actions",
      );
    const a = await one<PlanRow>(
      this.db,
      "SELECT *, due::text AS due_text FROM corrective_actions WHERE id=$1 AND agency_id=$2",
      [id, this.cfg.agencyId],
    );
    if (!a)
      throw new DomainError("not_found", "Corrective action not found", 404);
    const from = a.status;
    if (!movesFrom(from).includes(to))
      throw new DomainError(
        "wrong_state",
        `A plan that is ${from.replace("_", " ")} cannot move to ${to.replace("_", " ")}.`,
        409,
      );
    const n = note?.trim() ?? "";
    if (NOTE_REQUIRED.includes(to) && n.length < 5)
      throw new DomainError(
        "note_required",
        "Say why, in at least 5 characters.",
        400,
      );
    if (due !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(due))
      throw new DomainError("bad_due", "Enter the due date as a date.", 400);
    if (due && (to === "submitted" || to === "draft")) a.due_text = due; // a due date can be set or changed while the plan is not yet approved
    if (to === "submitted" && !a.due_text)
      throw new DomainError(
        "due_required",
        "Set a due date before you submit the plan.",
        400,
      );
    const ownerName = owner?.trim() ?? "";
    if (ownerName.length > 120)
      throw new DomainError(
        "bad_owner",
        "Shorten the owner name to 120 characters or fewer.",
        400,
      );
    const setOwner = ownerName && (to === "submitted" || to === "draft");
    // X-2.7: each open plan names who answers for it, so a plan cannot be submitted without an owner.
    if (to === "submitted" && !setOwner && !a.owner?.trim() && !a.owner_user_id)
      throw new DomainError(
        "owner_required",
        "Name an owner before you submit the plan.",
        400,
      );
    if (to === "approved" && a.created_by === p.id && !this.policy.soloOwner(p))
      return this.deny(
        p,
        "ca.move",
        id,
        "You wrote this plan, so someone else must approve it",
      );
    // Moving a plan to draft or submitted can change its due date and owner, so whoever did that also counts as an author (separation of duties, NIST 800-53 AC-5).
    if (
      to === "approved" &&
      !this.policy.soloOwner(p) &&
      (await one<{ "1": number }>(
        this.db,
        "SELECT 1 FROM corrective_action_events WHERE agency_id=$1 AND action_id=$2 AND by_user=$3 AND to_status IN ('draft','submitted') LIMIT 1",
        [this.cfg.agencyId, id, p.id],
      ))
    )
      return this.deny(
        p,
        "ca.move",
        id,
        "You changed or submitted this plan, so someone else must approve it",
      );
    if (to === "closed" && a.training_module_id) {
      const done = a.owner_user_id
        ? await one<{ "1": number }>(
            this.db,
            "SELECT 1 FROM training_completions WHERE module_id=$1 AND user_id=$2 AND status='passed'",
            [a.training_module_id, a.owner_user_id],
          )
        : null;
      if (!done)
        throw new DomainError(
          "training_required",
          "This plan needs its training module passed by the owner before it can close.",
          409,
        );
    }
    const verifyPayment = to === "closed" && a.payment_review_round !== null;
    if (paymentEvidence && !verifyPayment)
      throw new DomainError(
        "unexpected_payment_evidence",
        "Record payment evidence only when closing a plan that tracks a SNAP payment or recovery.",
        400,
      );
    let verifiedEvidence: SnapPaymentEvidence | null = null;
    if (verifyPayment) {
      if (!paymentEvidence)
        throw new DomainError(
          "payment_evidence_required",
          "Enter the agency payment or posted recovery evidence before closing this plan.",
          409,
        );
      const review = a.case_id
        ? await readPaymentReview(
            this.db,
            this.cfg.agencyId,
            a.case_id,
            a.payment_review_round,
          )
        : null;
      if (!review)
        throw new DomainError(
          "payment_review_required",
          "The frozen payment review linked to this plan could not be read. The plan has not been closed.",
          409,
        );
      verifiedEvidence = snapPaymentEvidence.parse(paymentEvidence);
      reconcileSnapPayment(review, verifiedEvidence);
    }
    await this.db.transaction(async (tx) => {
      // The move applies only if the plan is still where this request found it; a move that lost a race changes nothing.
      const moved = await tx.query(
        "UPDATE corrective_actions SET status=$2, closed_at=CASE WHEN $2 IN ('closed','withdrawn') THEN now() ELSE closed_at END, payment_evidence=$4 WHERE id=$1 AND status=$3 AND agency_id=$5",
        [
          id,
          to,
          from,
          verifiedEvidence ? JSON.stringify(verifiedEvidence) : null,
          this.cfg.agencyId,
        ],
      );
      if (!moved.affectedRows)
        throw new DomainError(
          "wrong_state",
          "Someone else changed this plan while you were working. Reload the page to see where it stands, then try again.",
          409,
        );
      if (due && (to === "submitted" || to === "draft"))
        await tx.query("UPDATE corrective_actions SET due=$2 WHERE id=$1", [
          id,
          due,
        ]);
      if (setOwner)
        await tx.query("UPDATE corrective_actions SET owner=$2 WHERE id=$1", [
          id,
          ownerName,
        ]);
      await tx.query(
        "INSERT INTO corrective_action_events (agency_id,action_id,from_status,to_status,note,by_user) VALUES ($1,$2,$3,$4,$5,$6)",
        [this.cfg.agencyId, id, from, to, n || null, p.id],
      );
    });
    await this.log(p, "ca.move", id, {
      from,
      to,
      ...(verifyPayment ? { paymentReviewRound: a.payment_review_round } : {}),
    });
    return { status: to };
  }
}
