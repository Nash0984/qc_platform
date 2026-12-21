// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reviewer activity reports computed from stored case history: cases submitted and cleared, time in each stage, cycle time, rework, overdue work, Regional Office outcomes, a monthly trend, and error types per reviewer for supervisors' coaching. Not for ranking or disciplining reviewers. A variance excluded under 7 CFR 275.12(d)(2) is not counted by element or cause.
 * @module domain/reviewer_reports
 * @see DO-4.1; DO-4.2; DO-4.3; DO-4.4; QC Policy Memo 16-02
 * @remarks
 * Data handled: reviewer display names, case counts, hours and finding dollars by element and cause; case data is read only for findings; no client identifiers are returned; each read is audited.
 * Access: `coaching:read:state` (statewide) or `coaching:read:unit` (own reviewers) for activity and monthly reports; `coaching:errors:unit` (the reviewer's own supervisor only) for error types.
 */
import type { Db } from "../db/client.js";
import { q } from "../db/client.js";
import { type AgencyConfig, roleSql } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import { stageMarks } from "./stages.js";
import { diffDays, todayYmd } from "./deadlines.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const HOUR = 3_600_000;
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const mean = (xs: number[]) =>
  xs.length ? round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;

export const NOT_FOR_RANKING =
  "For coaching and training only. Not for ranking, comparing or disciplining reviewers.";

interface Ev {
  case_id: string;
  from_value: string | null;
  to_value: string;
  how: string;
  at: Date;
}
interface CaseRow {
  id: string;
  reviewer_id: string;
  assigned_date: string | null;
  due_date: string;
  stage: number;
  created_at: Date;
  data: string;
}

export class ReviewerReportService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private today: () => string = () =>
      todayYmd(cfg.accountManagement.workHours.timeZone),
  ) {
    this.policy = new Policy(cfg);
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
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }
  private period(from: string, to: string) {
    if (!YMD.test(from) || !YMD.test(to) || from > to)
      throw new DomainError(
        "bad_period",
        "Give a period as two dates, from on or before to (YYYY-MM-DD)",
        400,
      );
    // A moment counts in the period when its date in the agency's time zone falls from `from` to `to`.
    return {
      from,
      to,
      has: (d: Date) => this.day(d) >= from && this.day(d) <= to,
    };
  }
  /** The date of a moment in the agency's time zone (accountManagement.workHours.timeZone). */
  private day(d: Date | string): string {
    return todayYmd(this.cfg.accountManagement.workHours.timeZone, new Date(d));
  }
  /** Whole days from the case's assigned date (or creation date) to the given moment, by agency dates. */
  private daysFromStart(
    c: { assigned_date: string | null; created_at: string | Date },
    at: Date,
  ): number {
    const d = diffDays(this.day(at), c.assigned_date ?? this.day(c.created_at));
    // An assigned date saved before agency dates were used can be the next UTC day, so -1 means the same day.
    // Anything lower is a wrong date and stays visible in the report.
    return d === -1 ? 0 : d;
  }
  /** The reviewers this person may see: all of them for a statewide role, only their own reviewers for a supervisor. */
  private async scopeReviewers(
    p: Principal,
    action: string,
    ownOnly = false,
  ): Promise<{ id: string; name: string }[]> {
    if (p.kind !== "human")
      return this.deny(p, action, "only a person may read reviewer reports");
    const statewide = !ownOnly && this.policy.has(p, "coaching:read:state");
    if (!statewide && !this.policy.has(p, "coaching:read:unit"))
      return this.deny(p, action, "no permission to read reviewer reports");
    const rows = await q<{ id: string; display_name: string }>(
      this.db,
      `SELECT u.id, u.display_name FROM users u JOIN user_roles ur ON ur.user_id=u.id AND ur.role_id IN (${roleSql(this.cfg, "reviewer")}) WHERE u.agency_id=$1${statewide ? "" : " AND u.supervisor_id=$2"} ORDER BY u.display_name`,
      statewide ? [this.cfg.agencyId] : [this.cfg.agencyId, p.id],
    );
    return rows.map((r) => ({ id: r.id, name: r.display_name }));
  }
  private async load(reviewers: { id: string }[]) {
    if (!reviewers.length)
      return {
        cases: [] as CaseRow[],
        events: new Map<string, Ev[]>(),
        ro: [] as {
          case_id: string;
          outcome: "approved" | "returned" | "disagreement";
          at: Date;
        }[],
      };
    const ids = reviewers.map((r) => r.id);
    const cases = await q<CaseRow>(
      this.db,
      "SELECT id, reviewer_id, to_char(assigned_date,'YYYY-MM-DD') AS assigned_date, to_char(due_date,'YYYY-MM-DD') AS due_date, stage, created_at, data FROM cases WHERE agency_id=$1 AND kind='qc' AND reviewer_id = ANY($2)",
      [this.cfg.agencyId, ids],
    );
    const events = new Map<string, Ev[]>();
    if (cases.length)
      for (const e of await q<Ev>(
        this.db,
        "SELECT case_id, from_value, to_value, how, at FROM case_events WHERE agency_id=$1 AND kind='stage' AND case_id = ANY($2) ORDER BY at, id",
        [this.cfg.agencyId, cases.map((c) => c.id)],
      ))
        (
          events.get(e.case_id) ?? events.set(e.case_id, []).get(e.case_id)!
        ).push({ ...e, at: new Date(e.at) });
    const ro = cases.length
      ? await q<{
          case_id: string;
          outcome: "approved" | "returned" | "disagreement";
          at: Date;
        }>(
          this.db,
          "SELECT case_id, outcome, at FROM regional_outcomes WHERE agency_id=$1 AND case_id = ANY($2)",
          [this.cfg.agencyId, cases.map((c) => c.id)],
        )
      : [];
    return { cases, events, ro };
  }

  /** DO-4.1 and 4.2: per reviewer, for a period — cases sent to supervisory review, cleared, time in each stage, cycle time, returned for rework, overdue, and Regional Office outcomes. */
  async activity(p: Principal, from: string, to: string) {
    const per = this.period(from, to);
    const reviewers = await this.scopeReviewers(p, "report.reviewer.read");
    const marks = stageMarks(this.cfg),
      S = this.cfg.workflow.stages;
    const supervisoryReviewName = S[marks.supervisory_review],
      clearedName = S[marks.cleared];
    const { cases, events, ro } = await this.load(reviewers);
    const inP = per.has;
    const today = this.today();
    const out = reviewers.map((r) => {
      const mine = cases.filter((c) => c.reviewer_id === r.id);
      let submitted = 0,
        cleared = 0,
        returned = 0,
        late = 0;
      const cycle: number[] = [],
        inStage: Record<string, number[]> = {};
      for (const c of mine) {
        const ev = events.get(c.id) ?? [];
        // Time in a stage: from entering it to leaving it, counted when the stage was left within the period. The first stage runs from case creation.
        let enteredAt = new Date(c.created_at),
          stageName = S[0];
        for (const e of ev) {
          if (inP(e.at) && e.how !== "return")
            (inStage[stageName] ??= []).push(
              (e.at.getTime() - enteredAt.getTime()) / HOUR,
            );
          enteredAt = e.at;
          stageName = e.to_value;
        }
        const sub = ev.find(
          (e) => e.to_value === supervisoryReviewName && inP(e.at),
        );
        if (sub) {
          submitted++;
          cycle.push(this.daysFromStart(c, sub.at));
          if (this.day(sub.at) > c.due_date) late++;
        }
        if (ev.some((e) => e.to_value === clearedName && inP(e.at))) cleared++;
        returned += ev.filter(
          (e) =>
            e.how === "return" &&
            e.from_value === supervisoryReviewName &&
            inP(e.at),
        ).length;
      }
      const overdueOpen = mine.filter(
        (c) => c.stage < marks.supervisory_review && c.due_date < today,
      ).length;
      const outcomes: Record<string, number> = {};
      for (const o of ro)
        if (mine.some((c) => c.id === o.case_id) && inP(new Date(o.at)))
          outcomes[o.outcome] = (outcomes[o.outcome] ?? 0) + 1;
      return {
        reviewerId: r.id,
        name: r.name,
        assigned: mine.length,
        open: mine.filter((c) => c.stage < marks.supervisory_review).length,
        submitted,
        cleared,
        returnedForRework: returned,
        submittedLate: late,
        overdueOpen,
        avgCycleDays: mean(cycle),
        avgHoursInStage: Object.fromEntries(
          Object.entries(inStage).map(([k, v]) => [k, mean(v)]),
        ),
        regionalOutcomes: outcomes,
      };
    });
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "report.reviewer.read",
      outcome: "success",
      detail: { from, to, reviewers: out.length },
    });
    return { from, to, reviewers: out };
  }

  /** DO-4.4: month by month, the average review time and the share of submitted reviews returned for rework. */
  async monthly(p: Principal, from: string, to: string) {
    const per = this.period(from, to);
    const reviewers = await this.scopeReviewers(p, "report.monthly.read");
    const marks = stageMarks(this.cfg),
      S = this.cfg.workflow.stages;
    const { cases, events } = await this.load(reviewers);
    const months: Record<
      string,
      { submitted: number; returned: number; days: number[] }
    > = {};
    for (const c of cases)
      for (const e of events.get(c.id) ?? []) {
        if (!per.has(e.at)) continue;
        const m = this.day(e.at).slice(0, 7);
        if (e.to_value === S[marks.supervisory_review] && e.how !== "return") {
          const b = (months[m] ??= { submitted: 0, returned: 0, days: [] });
          b.submitted++;
          b.days.push(this.daysFromStart(c, e.at));
        }
        if (e.how === "return" && e.from_value === S[marks.supervisory_review])
          (months[m] ??= { submitted: 0, returned: 0, days: [] }).returned++;
      }
    const rows = Object.keys(months)
      .sort(comparePaths)
      .map((m) => ({
        month: m,
        submitted: months[m].submitted,
        returned: months[m].returned,
        avgReviewDays: mean(months[m].days),
        returnedRate: months[m].submitted
          ? round(months[m].returned / months[m].submitted, 4)
          : null,
      }));
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "report.monthly.read",
      outcome: "success",
      detail: { from, to, months: rows.length },
    });
    return { from, to, months: rows };
  }
  static monthlyCsv(r: {
    months: {
      month: string;
      submitted: number;
      returned: number;
      avgReviewDays: number | null;
      returnedRate: number | null;
    }[];
  }): string {
    return (
      [
        "month,submitted,returned,avg_review_days,returned_rate",
        ...r.months.map((m) =>
          [
            m.month,
            m.submitted,
            m.returned,
            m.avgReviewDays ?? "",
            m.returnedRate ?? "",
          ].join(","),
        ),
      ].join("\n") + "\n"
    );
  }

  /** DO-4.3: error types and causes found in each of the supervisor's own reviewers' cases. Supervisor only, and for training. Statewide roles are refused on purpose (QC Policy Memo 16-02). */
  async errorTypes(p: Principal, from: string, to: string) {
    const per = this.period(from, to);
    if (p.kind !== "human" || !this.policy.has(p, "coaching:errors:unit"))
      return this.deny(
        p,
        "report.errortypes.read",
        "error types by reviewer are for the reviewer’s own supervisor, for coaching and training",
      );
    const reviewers = await this.scopeReviewers(
      p,
      "report.errortypes.read",
      true,
    );
    const marks = stageMarks(this.cfg),
      S = this.cfg.workflow.stages;
    const { cases, events } = await this.load(reviewers);
    const out = reviewers.map((r) => {
      const byElem: Record<string, { n: number; dollars: number }> = {},
        byCause: Record<string, number> = {};
      let reviews = 0;
      for (const c of cases.filter((x) => x.reviewer_id === r.id)) {
        const sub = (events.get(c.id) ?? []).find(
          (e) => e.to_value === S[marks.supervisory_review] && per.has(e.at),
        );
        if (!sub) continue;
        reviews++;
        // An excluded variance is not part of the error (7 CFR 275.12(d)(2)), so it is not counted.
        for (const f of (
          (
            JSON.parse(c.data) as {
              findings?: {
                exclusion?: unknown;
                elem: number;
                amount: number;
                cause: number;
              }[];
            }
          ).findings ?? []
        ).filter((x) => !x.exclusion)) {
          const e = (byElem[f.elem] ??= { n: 0, dollars: 0 });
          e.n++;
          e.dollars += f.amount;
          byCause[f.cause] = (byCause[f.cause] ?? 0) + 1;
        }
      }
      return {
        reviewerId: r.id,
        name: r.name,
        reviews,
        byElement: byElem,
        byCause,
      };
    });
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "report.errortypes.read",
      outcome: "success",
      detail: { from, to, reviewers: out.length, purpose: "coaching" },
    });
    return { from, to, notice: NOT_FOR_RANKING, reviewers: out };
  }
}
