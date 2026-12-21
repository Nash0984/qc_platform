// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The fair hearing workflow: a notice found by review number or case number, a request tied to the notice that started the clocks and dated the day it was received (window, duplicate and aid-paid-pending checks, a late request logged as refused), scheduling, continuances with a count cap, a day cap from the postponement rule record, a record of who asked (household or agency) so that only a household postponement moves the final-action date, and separation of duties, dates that cannot run ahead of the hearing, an interpreter request, the hearing record, a decision that a second person must approve, and the compliance deadline after a reversal or remand.
 * @module domain/hearings
 * @see 7 CFR 273.15
 * @remarks
 * Data handled: hearing dates, officer names, decision text (findings, conclusions, order) and the frozen benefit amount, stored by case id as plain text; protection is the audit log and the database, not encryption here.
 * Access: `hearing:manage` to record notices, take requests, schedule, continue, mark held and withdraw; `hearing:manage` or `hearing:decide` to list hearings and to ask whether a benefit cut is blocked; `hearing:decide` to write and approve decisions (not the same person); `hearing:configure` is checked in `NoticeClockService`.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import { addDays, diffDays, todayYmd } from "./deadlines.js";
import type { NoticeClockService } from "./notice_clocks.js";
import type { LanguageAccessService } from "./language_access.js";
import type { QcRules } from "./qc_rules.js";
import { letterDate } from "./letters.js";
import { caseIdFor } from "../policy/permissions.js";

const Ymd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-10-14");
const ymd = (v: unknown): string =>
  v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);
/** A date as staff read it in a message: "November 29, 2026". */
const said = (v: unknown) => letterDate(ymd(v), "en");
const DecisionInput = z
  .object({
    outcome: z.enum(["upheld", "reversed", "remanded", "dismissed"]),
    findings: z.string().trim().min(10).max(8000),
    conclusions: z.string().trim().min(10).max(8000),
    order: z.string().trim().min(5).max(4000),
  })
  .strict();

/** The fair hearing workflow: a request is tied to the notice that started the clocks, then scheduled, held, decided with a second person's review, and complied with. */
export class HearingService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private clocks: NoticeClockService,
    private lang: LanguageAccessService,
    private qc: QcRules,
  ) {
    this.policy = new Policy(cfg);
  }
  /** Today's date in the agency's time zone (accountManagement.workHours.timeZone). */
  private today(): string {
    return todayYmd(this.cfg.accountManagement.workHours.timeZone);
  }

  private async deny(
    p: Principal,
    action: string,
    why: string,
    resourceId?: string,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "hearing",
      resourceId,
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }
  private log(
    p: Principal,
    action: string,
    id: string | undefined,
    detail: Record<string, unknown>,
  ) {
    return this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "hearing",
      resourceId: id,
      outcome: "success",
      detail,
    });
  }
  private can(p: Principal, perm: string) {
    return p.kind === "human" && this.policy.has(p, perm);
  }
  private async get(id: string) {
    const h = await one<{
      id: string;
      agency_id: string;
      case_id: string;
      anchor_id: string;
      requested_on: Date;
      status:
        | "requested"
        | "scheduled"
        | "held"
        | "decision_review"
        | "decided"
        | "withdrawn";
      scheduled_for: Date | null;
      scheduled_by: string | null;
      hearing_officer: string | null;
      final_action_due: Date;
      aid_pending: "none" | "active" | "resolved" | "opted_out";
      frozen_benefit_cents: number | null;
      opt_out_note: string | null;
      interpreter_request_id: string | null;
      record_ref: string | null;
      outcome: "upheld" | "reversed" | "remanded" | "dismissed" | null;
      findings: string | null;
      conclusions: string | null;
      order_text: string | null;
      drafted_by: string | null;
      reviewed_by: string | null;
      decided_on: Date | null;
      compliance_due: Date | null;
      complied_on: Date | null;
      created_by: string;
      created_at: Date;
      notice_date: Date;
      effective_date: Date | null;
      prior_benefit_cents: number | null;
    }>(
      this.db,
      "SELECT h.*, a.notice_date, a.effective_date, a.prior_benefit_cents FROM hearings h JOIN notice_anchors a ON a.id=h.anchor_id WHERE h.id=$1 AND h.agency_id=$2",
      [id, this.cfg.agencyId],
    );
    if (!h) throw new DomainError("not_found", "Hearing not found", 404);
    return h;
  }

  /** A notice from the State's system (or typed in by a worker) that starts the clocks. */
  async recordNotice(p: Principal, input: unknown) {
    if (!this.can(p, "hearing:manage"))
      return this.deny(
        p,
        "hearing.notice",
        "You do not have permission to record notices. Ask your administrator.",
      );
    const b = z
      .object({
        caseId: z.string().trim().min(1, "Enter the review number").max(100),
        kind: z.string().optional(),
        effectiveDate: z.string().optional(),
        priorBenefitCents: z.number().int().min(0).optional(),
        source: z
          .enum(["state_system", "worker_entered"])
          .default("worker_entered"),
      })
      .passthrough()
      .parse(input);
    // A notice of a cut or end to benefits must say when the change takes effect and what the household got before,
    // so the advance-notice check (7 CFR 273.13(a)(1)) and benefits paid while the hearing is pending (273.15(k)(1)) can work.
    if (
      b.kind === "adverse_action" &&
      (!b.effectiveDate || b.priorBenefitCents === undefined)
    )
      throw new DomainError(
        "missing_fields",
        "A notice of change to benefits needs the date the change takes effect and the monthly benefit before the change. Enter both.",
        400,
      );
    const caseId = await caseIdFor(this.db, this.cfg.agencyId, b.caseId);
    return this.clocks.anchor(p, {
      ...(input as object),
      caseId,
      source: b.source,
    });
  }

  /**
   * Intake. The clocks count from the day the request was received, which staff enter for a mailed or late-entered request (today when left out). It cannot be after today or before the notice.
   * The window counts from the notice date. A request after the window is refused and the refusal is written to the audit log, so it is not lost. A second request for the same notice is refused.
   * A request within the period the notice gives (on or before the date the change takes effect, or within the aid-paid-pending days) holds the benefit at the amount before the change (7 CFR 273.15(k)(1)).
   */
  async request(p: Principal, input: unknown) {
    if (!this.can(p, "hearing:manage"))
      return this.deny(
        p,
        "hearing.request",
        "You do not have permission to take hearing requests. Ask your administrator.",
      );
    const b = z
      .object({
        anchorId: z.string().uuid(),
        requestedOn: Ymd.default(this.today()),
      })
      .strict()
      .parse(input);
    const a = await one<{
      id: string;
      agency_id: string;
      case_id: string;
      kind: string;
      notice_date: Date;
      effective_date: Date | null;
      prior_benefit_cents: number | null;
      source: "state_system" | "letter" | "worker_entered";
      letter_id: string | null;
      recorded_by: string;
      created_at: Date;
    }>(this.db, "SELECT * FROM notice_anchors WHERE id=$1 AND agency_id=$2", [
      b.anchorId,
      this.cfg.agencyId,
    ]);
    if (!a)
      throw new DomainError(
        "not_found",
        "Notice not found. Record the notice first.",
        404,
      );
    const c = await this.clocks.clocks();
    const noticeDate = ymd(a.notice_date);
    if (b.requestedOn > this.today())
      throw new DomainError(
        "bad_date",
        "The date the request was received cannot be after today. Enter the day it arrived.",
        400,
      );
    if (b.requestedOn < noticeDate)
      throw new DomainError(
        "bad_date",
        `The date the request was received cannot be before the notice date, ${said(noticeDate)}. Check both dates.`,
        400,
      );
    if (diffDays(b.requestedOn, noticeDate) > c.appealWindowDays) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "hearing.request",
        resourceType: "notice_anchor",
        resourceId: a.id,
        outcome: "deny",
        detail: {
          reason: "time_barred",
          requestedOn: b.requestedOn,
          noticeDate,
          appealWindowDays: c.appealWindowDays,
        },
      });
      throw new DomainError(
        "TIME_BARRED",
        `The ${c.appealWindowDays}-day window to ask for a hearing ended on ${addDays(noticeDate, c.appealWindowDays)}. A supervisor can decide whether good cause applies.`,
        409,
      );
    }
    if (
      await one<{ x: number }>(
        this.db,
        "SELECT 1 AS x FROM hearings WHERE agency_id=$1 AND anchor_id=$2 AND status <> 'withdrawn'",
        [this.cfg.agencyId, b.anchorId],
      )
    )
      throw new DomainError(
        "DUPLICATE_HEARING",
        "A hearing was already requested for this notice.",
        409,
      );
    const inNoticePeriod =
      (a.effective_date !== null && b.requestedOn <= ymd(a.effective_date)) ||
      diffDays(b.requestedOn, noticeDate) <= c.aidPendingDays;
    const freeze = inNoticePeriod && a.prior_benefit_cents !== null;
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO hearings (id,agency_id,case_id,anchor_id,requested_on,final_action_due,aid_pending,frozen_benefit_cents,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [
        id,
        this.cfg.agencyId,
        a.case_id,
        a.id,
        b.requestedOn,
        addDays(b.requestedOn, c.finalActionDays),
        freeze ? "active" : "none",
        freeze ? a.prior_benefit_cents : null,
        p.id,
      ],
    );
    await this.log(p, "hearing.request", id, {
      aidPending: freeze,
      requestedOn: b.requestedOn,
    });
    return {
      id,
      finalActionDue: addDays(b.requestedOn, c.finalActionDays),
      aidPending: freeze ? "active" : "none",
      frozenBenefitCents: freeze ? Number(a.prior_benefit_cents) : null,
    };
  }

  /** Aid paid pending can be given up only with the household's written agreement, which is recorded here. */
  async optOutAidPending(p: Principal, id: string, note: unknown) {
    if (!this.can(p, "hearing:manage"))
      return this.deny(
        p,
        "hearing.optout",
        "You do not have permission to change the benefit hold. Ask your administrator.",
      );
    const n = z
      .string()
      .trim()
      .min(5, "Say where the household's written agreement is kept")
      .max(300)
      .parse(note);
    const h = await this.get(id);
    if (h.aid_pending !== "active")
      throw new DomainError(
        "wrong_state",
        "Aid paid pending is not active for this hearing",
        409,
      );
    await this.db.query(
      "UPDATE hearings SET aid_pending='opted_out', opt_out_note=$2 WHERE id=$1",
      [id, n],
    );
    await this.log(p, "hearing.optout", id, {});
  }

  /** Used before any benefit cut: true while aid paid pending holds the benefit at the earlier amount. Staff only, with the hearing list permission (7 CFR 273.15(k)(2)). An eligibility-system key gets access when such a connection exists. */
  async reductionBlocked(
    p: Principal,
    caseId: string,
  ): Promise<{
    blocked: boolean;
    frozenBenefitCents: number | null;
    hearingId: string | null;
  }> {
    if (!(this.can(p, "hearing:manage") || this.can(p, "hearing:decide")))
      return this.deny(
        p,
        "hearing.guard",
        "You do not have permission to view hearings. Ask your administrator.",
        caseId,
      );
    // An unknown case answers 404, never "not blocked", so a typo cannot read as permission to cut benefits.
    const known = await one<{ id: string }>(
      this.db,
      "SELECT id FROM cases WHERE agency_id=$1 AND id=$2",
      [this.cfg.agencyId, caseId],
    );
    if (!known) throw new DomainError("not_found", "Case not found", 404);
    const h = await one<{ id: string; frozen_benefit_cents: number | null }>(
      this.db,
      "SELECT id, frozen_benefit_cents FROM hearings WHERE agency_id=$1 AND case_id=$2 AND aid_pending='active' LIMIT 1",
      [this.cfg.agencyId, caseId],
    );
    return h
      ? {
          blocked: true,
          frozenBenefitCents: Number(h.frozen_benefit_cents),
          hearingId: h.id,
        }
      : { blocked: false, frozenBenefitCents: null, hearingId: null };
  }

  async schedule(p: Principal, id: string, input: unknown) {
    if (!this.can(p, "hearing:manage"))
      return this.deny(
        p,
        "hearing.schedule",
        "You do not have permission to schedule hearings. Ask your administrator.",
      );
    const b = z
      .object({ date: Ymd, officer: z.string().trim().min(2).max(100) })
      .strict()
      .parse(input);
    const h = await this.get(id);
    if (h.status !== "requested")
      throw new DomainError(
        "wrong_state",
        "Only a new request can be scheduled",
        409,
      );
    if (b.date < ymd(h.requested_on))
      throw new DomainError(
        "bad_date",
        `The hearing date cannot be before the request was received, ${said(h.requested_on)}. Enter a later date.`,
        400,
      );
    await this.db.query(
      "UPDATE hearings SET status='scheduled', scheduled_for=$2, hearing_officer=$3, scheduled_by=$4 WHERE id=$1",
      [id, b.date, b.officer, p.id],
    );
    await this.log(p, "hearing.schedule", id, { date: b.date });
  }

  /** `askedBy` says who asked for the later date: the household (a postponement) or the agency (its own delay). */
  async requestContinuance(
    p: Principal,
    id: string,
    reason: unknown,
    askedBy: unknown,
  ) {
    if (!this.can(p, "hearing:manage"))
      return this.deny(
        p,
        "hearing.continuance.request",
        "You do not have permission to request a continuance. Ask your administrator.",
      );
    const r = z.string().trim().min(5).max(500).parse(reason);
    const who = z.enum(["household", "agency"]).parse(askedBy);
    const h = await this.get(id);
    if (h.status !== "scheduled")
      throw new DomainError(
        "wrong_state",
        "Only a scheduled hearing can be continued",
        409,
      );
    const cid = randomUUID();
    await this.db.query(
      "INSERT INTO hearing_continuances (id,hearing_id,requested_by,asked_by,reason) VALUES ($1,$2,$3,$4,$5)",
      [cid, id, p.id, who, r],
    );
    await this.log(p, "hearing.continuance.request", id, { askedBy: who });
    return { id: cid };
  }
  /** The person who grants a continuance cannot be the person who scheduled the hearing. A grant moves the hearing date for either party. It moves the final-action date only when the household asked (7 CFR 273.15(c)(4) extends the decision time limit for a household postponement). An agency delay leaves the final-action date where it is. */
  async decideContinuance(p: Principal, contId: string, input: unknown) {
    if (!this.can(p, "hearing:manage"))
      return this.deny(
        p,
        "hearing.continuance.decide",
        "You do not have permission to decide continuances. Ask your administrator.",
      );
    const b = z
      .object({ grant: z.boolean(), newDate: Ymd.optional() })
      .strict()
      .parse(input);
    const k = await one<{
      id: string;
      hearing_id: string;
      requested_by: string;
      asked_by: "household" | "agency";
      reason: string;
      status: "requested" | "granted" | "denied";
      decided_by: string | null;
      new_date: Date | null;
      created_at: Date;
    }>(this.db, "SELECT * FROM hearing_continuances WHERE id=$1", [contId]);
    if (!k || k.status !== "requested")
      throw new DomainError(
        "not_found",
        "Open continuance request not found",
        404,
      );
    const h = await this.get(k.hearing_id);
    if (h.scheduled_by === p.id)
      return this.deny(
        p,
        "hearing.continuance.decide",
        "The person who scheduled the hearing cannot decide its continuance. Ask another person who decides continuances.",
      );
    if (b.grant) {
      const c = await this.clocks.clocks();
      const used = Number(
        (
          await one<{ n: number }>(
            this.db,
            "SELECT count(*) AS n FROM hearing_continuances WHERE hearing_id=$1 AND status='granted'",
            [h.id],
          )
        )?.n ?? 0,
      );
      if (used >= c.maxContinuances)
        throw new DomainError(
          "CONTINUANCE_LIMIT",
          `This hearing has used all ${c.maxContinuances} continuances.`,
          409,
        );
      if (!b.newDate || diffDays(b.newDate, ymd(h.scheduled_for)) <= 0)
        throw new DomainError(
          "bad_date",
          "Enter a new hearing date after the current one.",
          400,
        );
      const shift = diffDays(b.newDate, ymd(h.scheduled_for));
      // 7 CFR 273.15(c)(4): a postponement may not be longer than the rule record says (30 days federally).
      const maxDays = this.qc.hearingPostponementMaxDays(this.today());
      if (shift > maxDays)
        throw new DomainError(
          "POSTPONEMENT_TOO_LONG",
          `A hearing can be moved at most ${maxDays} days. Choose a date on or before ${said(addDays(ymd(h.scheduled_for), maxDays))}.`,
          409,
        );
      // An agency delay moves the hearing only, and cannot carry it past the final-action date (7 CFR 273.15(c)(4)).
      if (
        k.asked_by !== "household" &&
        diffDays(b.newDate, ymd(h.final_action_due)) > 0
      )
        throw new DomainError(
          "past_final_action",
          `An agency delay cannot move this hearing past ${said(ymd(h.final_action_due))}, the final action date. Choose a date on or before that day, or ask the household for a postponement.`,
          409,
        );
      // The final-action date moves for a household postponement alone.
      const finalDue =
        k.asked_by === "household"
          ? addDays(ymd(h.final_action_due), shift)
          : ymd(h.final_action_due);
      await this.db.query(
        "UPDATE hearings SET scheduled_for=$2, final_action_due=$3 WHERE id=$1",
        [h.id, b.newDate, finalDue],
      );
      await this.db.query(
        "UPDATE hearing_continuances SET status='granted', decided_by=$2, new_date=$3 WHERE id=$1",
        [contId, p.id, b.newDate],
      );
    } else
      await this.db.query(
        "UPDATE hearing_continuances SET status='denied', decided_by=$2 WHERE id=$1",
        [contId, p.id],
      );
    await this.log(p, "hearing.continuance.decide", h.id, {
      grant: b.grant,
      askedBy: k.asked_by,
      ...(b.grant
        ? { maxDays: this.qc.hearingPostponementMaxDays(this.today()) }
        : {}),
    });
  }

  /** A free interpreter for the hearing. Recorded through language access, and the hearing points to the request. */
  async requestInterpreter(p: Principal, id: string, input: unknown) {
    if (!this.can(p, "hearing:manage"))
      return this.deny(
        p,
        "hearing.interpreter",
        "You do not have permission to request an interpreter. Ask your administrator.",
      );
    const b = z
      .object({
        language: z.string().min(2).max(10),
        serviceType: z.enum(["phone", "video", "in_person"]),
      })
      .strict()
      .parse(input);
    const h = await this.get(id);
    const r = await this.lang.createRequest(p, {
      caseId: h.case_id,
      language: b.language,
      serviceType: b.serviceType,
      context: "hearing",
      neededOn: h.scheduled_for ? ymd(h.scheduled_for) : undefined,
    });
    await this.db.query(
      "UPDATE hearings SET interpreter_request_id=$2 WHERE id=$1",
      [id, r.id],
    );
    await this.log(p, "hearing.interpreter", id, { language: b.language });
    return r;
  }

  async markHeld(p: Principal, id: string, recordRef: unknown) {
    if (!this.can(p, "hearing:manage"))
      return this.deny(
        p,
        "hearing.held",
        "You do not have permission to update hearings. Ask your administrator.",
      );
    const r = z
      .string()
      .trim()
      .min(3)
      .max(300, "Keep this short")
      .parse(recordRef);
    const h = await this.get(id);
    if (h.status !== "scheduled")
      throw new DomainError(
        "wrong_state",
        "Only a scheduled hearing can be marked held",
        409,
      );
    if (this.today() < ymd(h.scheduled_for))
      throw new DomainError(
        "too_early",
        `This hearing is set for ${said(h.scheduled_for)}. Mark it held on or after that day.`,
        409,
      );
    await this.db.query(
      "UPDATE hearings SET status='held', record_ref=$2 WHERE id=$1",
      [id, r],
    );
    await this.log(p, "hearing.held", id, {});
  }

  /** The hearing officer writes the decision. It is not final until a different person reviews it. */
  async draftDecision(p: Principal, id: string, input: unknown) {
    if (!this.can(p, "hearing:decide"))
      return this.deny(
        p,
        "hearing.decision.draft",
        "You do not have permission to write hearing decisions. Ask your administrator.",
      );
    const b = DecisionInput.parse(input);
    const h = await this.get(id);
    if (h.status !== "held")
      throw new DomainError(
        "wrong_state",
        "Only a hearing that was held can be decided",
        409,
      );
    await this.db.query(
      "UPDATE hearings SET status='decision_review', outcome=$2, findings=$3, conclusions=$4, order_text=$5, drafted_by=$6 WHERE id=$1",
      [id, b.outcome, b.findings, b.conclusions, b.order, p.id],
    );
    await this.log(p, "hearing.decision.draft", id, { outcome: b.outcome });
  }
  /** A second person confirms the decision. It becomes final, aid paid pending ends, and a reversal or remand starts the compliance clock. */
  async approveDecision(
    p: Principal,
    id: string,
    decidedOn: unknown = this.today(),
  ) {
    if (!this.can(p, "hearing:decide"))
      return this.deny(
        p,
        "hearing.decision.approve",
        "You do not have permission to approve hearing decisions. Ask your administrator.",
      );
    const d = Ymd.parse(decidedOn);
    const h = await this.get(id);
    if (h.status !== "decision_review")
      throw new DomainError(
        "wrong_state",
        "No decision is waiting for review",
        409,
      );
    if (d > this.today())
      throw new DomainError(
        "bad_date",
        "The decision date cannot be after today. Enter the day the decision was approved.",
        400,
      );
    if (h.scheduled_for && d < ymd(h.scheduled_for))
      throw new DomainError(
        "bad_date",
        `The decision date cannot be before the hearing on ${said(h.scheduled_for)}. Enter a later date.`,
        400,
      );
    if (h.drafted_by === p.id)
      return this.deny(
        p,
        "hearing.decision.approve",
        "The person who wrote the decision cannot approve it. Ask another person who approves hearing decisions.",
      );
    const c = await this.clocks.clocks();
    const due =
      h.outcome === "reversed" || h.outcome === "remanded"
        ? addDays(d, c.complianceDays)
        : null;
    await this.db.query(
      "UPDATE hearings SET status='decided', reviewed_by=$2, decided_on=$3, compliance_due=$4, aid_pending=CASE WHEN aid_pending='active' THEN 'resolved' ELSE aid_pending END WHERE id=$1",
      [id, p.id, d, due],
    );
    await this.log(p, "hearing.decision.approve", id, {
      outcome: h.outcome,
      complianceDue: due,
    });
    return { complianceDue: due };
  }

  /** Record the day the State carried out the order after a reversal or remand. This stops the compliance alert. */
  async recordCompliance(p: Principal, id: string, on: unknown = this.today()) {
    if (!this.can(p, "hearing:decide"))
      return this.deny(
        p,
        "hearing.compliance",
        "You do not have permission to record that a hearing order was carried out. Ask your administrator.",
      );
    const d = Ymd.parse(on);
    const h = await this.get(id);
    if (h.status !== "decided" || !h.compliance_due)
      throw new DomainError(
        "wrong_state",
        "Only a decided hearing with an order to carry out can be marked done",
        409,
      );
    if (h.complied_on)
      throw new DomainError(
        "already_done",
        "This order is already marked as carried out",
        409,
      );
    if (d > this.today())
      throw new DomainError(
        "bad_date",
        "The date the order was carried out cannot be after today. Enter the day it was done.",
        400,
      );
    if (h.decided_on && d < ymd(h.decided_on))
      throw new DomainError(
        "bad_date",
        `The order cannot be carried out before the decision on ${said(h.decided_on)}. Enter a later date.`,
        400,
      );
    await this.db.query("UPDATE hearings SET complied_on=$2 WHERE id=$1", [
      id,
      d,
    ]);
    await this.log(p, "hearing.compliance", id, { compliedOn: d });
  }

  async withdraw(p: Principal, id: string) {
    if (!this.can(p, "hearing:manage"))
      return this.deny(
        p,
        "hearing.withdraw",
        "You do not have permission to update hearings. Ask your administrator.",
      );
    const h = await this.get(id);
    if (["decided", "withdrawn"].includes(h.status))
      throw new DomainError(
        "wrong_state",
        "This hearing is already closed",
        409,
      );
    await this.db.query(
      "UPDATE hearings SET status='withdrawn', aid_pending=CASE WHEN aid_pending='active' THEN 'resolved' ELSE aid_pending END WHERE id=$1",
      [id],
    );
    await this.log(p, "hearing.withdraw", id, {});
  }

  async list(p: Principal) {
    if (!(this.can(p, "hearing:manage") || this.can(p, "hearing:decide")))
      return this.deny(
        p,
        "hearing.list",
        "You do not have permission to view hearings. Ask your administrator.",
      );
    const today = this.today();
    const rows = await q<{
      id: string;
      caseId: string;
      reviewNo: string;
      status:
        | "requested"
        | "scheduled"
        | "held"
        | "decision_review"
        | "decided"
        | "withdrawn";
      requestedOn: Date;
      scheduledFor: Date | null;
      officer: string | null;
      finalActionDue: Date;
      aidPending: "none" | "active" | "resolved" | "opted_out";
      frozenBenefitCents: number | null;
      outcome: "upheld" | "reversed" | "remanded" | "dismissed" | null;
      complianceDue: Date | null;
      compliedOn: Date | null;
      interpreterRequestId: string | null;
      noticeDate: Date;
      noticeKind: string;
      continuances: number;
      openContinuances: unknown;
    }>(
      this.db,
      `SELECT h.id, h.case_id AS "caseId", c.review_no AS "reviewNo", h.status, h.requested_on AS "requestedOn", h.scheduled_for AS "scheduledFor", h.hearing_officer AS "officer", h.final_action_due AS "finalActionDue", h.aid_pending AS "aidPending", h.frozen_benefit_cents AS "frozenBenefitCents", h.outcome, h.compliance_due AS "complianceDue", h.complied_on AS "compliedOn", h.interpreter_request_id AS "interpreterRequestId", a.notice_date AS "noticeDate", a.kind AS "noticeKind",
      (SELECT count(*)::int FROM hearing_continuances k WHERE k.hearing_id=h.id AND k.status='granted') AS continuances,
      (SELECT json_agg(json_build_object('id',k.id,'reason',k.reason)) FROM hearing_continuances k WHERE k.hearing_id=h.id AND k.status='requested') AS "openContinuances"
      FROM hearings h JOIN notice_anchors a ON a.id=h.anchor_id JOIN cases c ON c.id=h.case_id WHERE h.agency_id=$1 ORDER BY h.final_action_due`,
      [this.cfg.agencyId],
    );
    return rows.map((r) => ({
      ...r,
      overdue:
        !["decided", "withdrawn"].includes(r.status) &&
        ymd(r.finalActionDue) < today,
      complianceOverdue:
        !!r.complianceDue && !r.compliedOn && ymd(r.complianceDue) < today,
    }));
  }
  async notices(p: Principal) {
    if (!this.can(p, "hearing:manage"))
      return this.deny(
        p,
        "hearing.notices",
        "You do not have permission to view notices. Ask your administrator.",
      );
    return q<{
      id: string;
      caseId: string;
      reviewNo: string;
      kind: string;
      noticeDate: Date;
      effectiveDate: Date | null;
      priorBenefitCents: number | null;
      source: "state_system" | "letter" | "worker_entered";
      hasHearing: boolean;
    }>(
      this.db,
      `SELECT a.id, a.case_id AS "caseId", c.review_no AS "reviewNo", a.kind, a.notice_date AS "noticeDate", a.effective_date AS "effectiveDate", a.prior_benefit_cents AS "priorBenefitCents", a.source,
      EXISTS (SELECT 1 FROM hearings h WHERE h.anchor_id=a.id AND h.status <> 'withdrawn') AS "hasHearing" FROM notice_anchors a JOIN cases c ON c.id=a.case_id WHERE a.agency_id=$1 ORDER BY a.notice_date DESC LIMIT 200`,
      [this.cfg.agencyId],
    );
  }
}
