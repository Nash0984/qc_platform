// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tracks disputes of regional findings and arbitration requests: records the findings letter, computes the arbitration window, keeps the document packet checklist, names the roles that may request arbitration, and records the request, the arbitrator's decision (one of three, never a default) or closure. It records the State's side only; nothing is sent from here.
 * @module domain/disputes
 * @see Handbook 310 chapter 14, ss.1410, 1420, 1421, 1422, 1433.1, 1440; HG-6
 * @remarks
 * Data handled: case id, finding text, dates and decision notes; no direct identifiers stored here (case data is read elsewhere); every change is audited.
 * Access: `dispute:respond` or `dispute:decide` to open, revise, list and read; request, decision and close need the HG-6 gate (step-up) and `arbitration:request` to request.
 */
import { randomUUID } from "node:crypto";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./cases.js";
import { stageMarks } from "./stages.js";
import type { QcRules } from "./qc_rules.js";
import {
  arbitrationDeadline,
  daysLate,
  daysRemaining,
  disposalDeadline,
  isTimely,
  parseYmd,
  todayYmd,
} from "./deadlines.js";

/** Documents the arbitration request should carry, from Handbook 310 s.1421. */
export const PACKET_ITEMS = [
  "Regional finding and all later correspondence from the regional office",
  "Computation sheet and attachments (FNS-380 and FNS-380-1 for active cases; FNS-245 and attachments for negative cases)",
  "State option information such as budgeting and reporting options",
  "All waivers that apply to the case, with approval, start and end dates",
  "Applicable State policies with implementation dates",
  "Written policy interpretations from FNA, with the date each was given",
  "A clear record of every action the reviewer took",
  "Verification and documentation of every aspect of the household's circumstances",
  "Legible, complete copies of all case record material",
] as const;

const ymd = (v: unknown): string =>
  v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);
const text = (v: unknown, min: number, what: string) => {
  const t = String(v ?? "").trim();
  if (t.length < min) throw new DomainError("text_required", what, 400);
  return t.slice(0, 4000);
};
const date = (v: unknown, what: string) => {
  try {
    parseYmd(String(v));
    return String(v);
  } catch {
    throw new DomainError(
      "bad_date",
      `${what} must be a real date (YYYY-MM-DD)`,
      400,
    );
  }
};

/** One row of the disputes table. */
interface DisputeRow {
  id: string;
  agency_id: string;
  case_id: string;
  status:
    "Informal resolution" | "Arbitration requested" | "Decided" | "Closed";
  letter_received: Date;
  finding: string;
  disposed_on: Date;
  days_late: number;
  last_day: Date;
  window_open: boolean;
  extended_from: Date | null;
  letters: string;
  packet: string;
  request_date: Date | null;
  request_basis: "postmark" | "email received" | null;
  region_copied_on: Date | null;
  request_reason: string | null;
  decision:
    | "State finding upheld"
    | "Regional finding upheld"
    | "Alternate finding"
    | null;
  decision_date: Date | null;
  decision_note: string | null;
  closed_reason: string | null;
  created_by: string;
  created_at: Date;
}

export class DisputeService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private qc: QcRules,
  ) {
    this.policy = new Policy(cfg);
  }
  /** Today's date in the agency's time zone (accountManagement.workHours.timeZone). */
  private today(): string {
    return todayYmd(this.cfg.accountManagement.workHours.timeZone);
  }

  private can(p: Principal) {
    return (
      this.policy.has(p, "dispute:respond") ||
      this.policy.has(p, "dispute:decide")
    );
  }
  private async deny(
    p: Principal,
    action: string,
    id: string | undefined,
    reason: string,
    step = false,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "dispute",
      resourceId: id,
      outcome: "deny",
      detail: { reason },
    });
    throw new DomainError(
      step ? "step_up_required" : "forbidden",
      reason,
      step ? 401 : 403,
    );
  }
  private async row(id: string) {
    const r = await one<DisputeRow>(
      this.db,
      "SELECT * FROM disputes WHERE id=$1 AND agency_id=$2",
      [id, this.cfg.agencyId],
    );
    if (!r) throw new DomainError("not_found", "Dispute not found", 404);
    return r;
  }

  /** The period and the holidays come from the rules in force for the case's sample month. */
  private clock(sampleMonth: string, letterReceived: string, late: number) {
    return arbitrationDeadline({
      received: letterReceived,
      daysLateDisposition: late,
      stateHolidays: this.cfg.workflow.stateHolidays,
      ...this.qc.arbitration(sampleMonth),
    });
  }
  private async sampleMonthOf(caseId: string): Promise<string> {
    const c = await one<{ sample_month: string }>(
      this.db,
      "SELECT sample_month FROM cases WHERE id=$1 AND agency_id=$2",
      [caseId, this.cfg.agencyId],
    );
    if (!c) throw new DomainError("not_found", "Case not found", 404);
    return c.sample_month;
  }

  private shape(r: DisputeRow, now = this.today()) {
    const lastDay = ymd(r.last_day);
    const open = r.status === "Informal resolution";
    const left = daysRemaining(lastDay, now);
    return {
      id: r.id,
      caseId: r.case_id,
      status: r.status,
      finding: r.finding,
      letterReceived: ymd(r.letter_received),
      disposedOn: ymd(r.disposed_on),
      daysLateDisposition: r.days_late,
      lastDay,
      extendedFrom: r.extended_from ? ymd(r.extended_from) : null,
      windowOpen: r.window_open,
      daysRemaining: open ? left : null,
      overdue: open && left < 0,
      canStillRequest: open && r.window_open && left >= 0,
      letters: JSON.parse(r.letters),
      packet: JSON.parse(r.packet),
      packetItems: PACKET_ITEMS,
      requestDate: r.request_date ? ymd(r.request_date) : null,
      requestBasis: r.request_basis,
      regionCopiedOn: r.region_copied_on ? ymd(r.region_copied_on) : null,
      requestReason: r.request_reason,
      decision: r.decision,
      decisionDate: r.decision_date ? ymd(r.decision_date) : null,
      decisionNote: r.decision_note,
      closedReason: r.closed_reason,
      /** The agency's roles that may request arbitration, so a person who cannot is told who acts. */
      whoRequests: this.policy.roleNamesHolding("arbitration:request"),
    };
  }

  /** Record a regional findings letter that disagrees with the State's finding. */
  async open(
    p: Principal,
    caseId: string,
    b: { letterReceived: string; finding: string; disposedOn?: string },
  ) {
    if (!this.can(p))
      return this.deny(p, "dispute.open", caseId, "no dispute permission");
    const c = await one<{
      id: string;
      agency_id: string;
      review_no: string;
      case_number: string;
      household_id: string | null;
      client_id: string | null;
      case_type: "Active" | "Negative";
      sample_month: string;
      office: string;
      stage: number;
      reviewer_id: string | null;
      ew_ref: string | null;
      assigned_date: Date | null;
      due_date: Date;
      data: string;
      item8: number | null;
      error_amount: string | null;
      cleared_by: string | null;
      cleared_at: Date | null;
      transmitted_at: Date | null;
      version: number;
      created_at: Date;
      stage_entered_at: Date;
      kind: "qc" | "qa";
    }>(this.db, "SELECT * FROM cases WHERE id=$1 AND agency_id=$2", [
      caseId,
      this.cfg.agencyId,
    ]);
    if (!c) throw new DomainError("not_found", "Case not found", 404);
    if (c.stage < stageMarks(this.cfg).cleared)
      throw new DomainError(
        "not_disposed",
        "The review has not been cleared yet, so there can be no regional finding to dispute",
        409,
      );
    if (
      (
        await q(
          this.db,
          "SELECT 1 FROM disputes WHERE case_id=$1 AND status IN ('Informal resolution','Arbitration requested')",
          [caseId],
        )
      ).length
    )
      throw new DomainError(
        "already_open",
        "This case already has an open dispute",
        409,
      );
    const received = date(
      b.letterReceived,
      "Date the findings letter was received",
    );
    if (received > this.today())
      throw new DomainError(
        "future_date",
        "The findings letter cannot be received in the future",
        400,
      );
    const disposed = b.disposedOn
      ? date(b.disposedOn, "Disposition date")
      : c.cleared_at
        ? todayYmd(
            this.cfg.accountManagement.workHours.timeZone,
            new Date(c.cleared_at),
          )
        : "";
    if (!disposed)
      throw new DomainError(
        "disposed_required",
        "Enter the date the State disposed of the review (no date cleared is on file)",
        400,
      );
    const late = daysLate(
      disposed,
      disposalDeadline(c.sample_month, this.qc.dispositionDays(c.sample_month)),
    );
    const k = this.clock(c.sample_month, received, late);
    const id = randomUUID();
    const letters = [
      {
        received,
        finding: text(
          b.finding,
          5,
          "Describe what the regional finding disagrees with",
        ),
        recordedBy: p.id,
        recordedAt: new Date().toISOString(),
      },
    ];
    await this.db.query(
      "INSERT INTO disputes (id, agency_id, case_id, letter_received, finding, disposed_on, days_late, last_day, window_open, extended_from, letters, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
      [
        id,
        this.cfg.agencyId,
        caseId,
        received,
        letters[0].finding,
        disposed,
        late,
        k.lastDay,
        k.windowOpen,
        k.extendedFrom,
        JSON.stringify(letters),
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "dispute.open",
      resourceType: "dispute",
      resourceId: id,
      outcome: "success",
      detail: { caseId, lastDay: k.lastDay, daysLate: late },
    });
    return id;
  }

  /** A revised regional findings letter replaces the finding and starts a new 20-day period (s.1410). Informal resolution itself never stops the clock. */
  async reviseLetter(
    p: Principal,
    id: string,
    b: { letterReceived: string; finding: string },
  ) {
    if (!this.can(p))
      return this.deny(p, "dispute.revise", id, "no dispute permission");
    const r = await this.row(id);
    if (r.status !== "Informal resolution")
      throw new DomainError(
        "wrong_state",
        "Only a dispute in informal resolution can take a revised letter",
        409,
      );
    const received = date(
      b.letterReceived,
      "Date the revised letter was received",
    );
    if (received > this.today())
      throw new DomainError(
        "future_date",
        "The letter cannot be received in the future",
        400,
      );
    if (received <= ymd(r.letter_received))
      throw new DomainError(
        "not_newer",
        "A revised letter must be received after the one on file",
        400,
      );
    const k = this.clock(
      await this.sampleMonthOf(r.case_id),
      received,
      r.days_late,
    );
    const letters = JSON.parse(r.letters);
    letters.push({
      received,
      finding: text(b.finding, 5, "Describe the revised finding"),
      recordedBy: p.id,
      recordedAt: new Date().toISOString(),
    });
    await this.db.query(
      "UPDATE disputes SET letter_received=$2, finding=$3, last_day=$4, window_open=$5, extended_from=$6, letters=$7 WHERE id=$1",
      [
        id,
        received,
        letters[letters.length - 1].finding,
        k.lastDay,
        k.windowOpen,
        k.extendedFrom,
        JSON.stringify(letters),
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "dispute.revise",
      resourceType: "dispute",
      resourceId: id,
      outcome: "success",
      detail: { lastDay: k.lastDay },
    });
  }

  async setPacket(p: Principal, id: string, packet: Record<string, boolean>) {
    if (!this.can(p))
      return this.deny(p, "dispute.packet", id, "no dispute permission");
    const r = await this.row(id);
    if (r.status !== "Informal resolution")
      throw new DomainError(
        "wrong_state",
        "The packet can only change before the request is sent",
        409,
      );
    const clean: Record<string, boolean> = {};
    PACKET_ITEMS.forEach((_, i) => {
      clean[String(i)] = !!packet[String(i)];
    });
    await this.db.query("UPDATE disputes SET packet=$2 WHERE id=$1", [
      id,
      JSON.stringify(clean),
    ]);
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "dispute.packet",
      resourceType: "dispute",
      resourceId: id,
      outcome: "success",
      detail: { ready: Object.values(clean).filter(Boolean).length },
    });
  }

  /** Record that the State asked the arbitrator to review. Nothing is sent from here: requests go to the arbitrator by email (s.1433.1). */
  async requestArbitration(
    p: Principal,
    id: string,
    b: {
      requestDate: string;
      basis: "postmark" | "email received";
      regionCopiedOn: string;
      reason: string;
    },
  ) {
    const r = await this.row(id);
    const dec = this.policy.canDecide(p, "HG-6");
    if (!dec.allow)
      return this.deny(p, "dispute.request", id, dec.reason, !!dec.needsStepUp);
    if (!this.policy.has(p, "arbitration:request"))
      return this.deny(
        p,
        "dispute.request",
        id,
        "role cannot request arbitration",
      );
    if (r.status !== "Informal resolution")
      throw new DomainError(
        "wrong_state",
        "Arbitration can only be requested once, from informal resolution",
        409,
      );
    if (!["postmark", "email received"].includes(b.basis))
      throw new DomainError(
        "bad_basis",
        "Say whether the date is the postmark or the day the email reached the arbitrator",
        400,
      );
    const reqDate = date(b.requestDate, "Request date");
    const copied = date(
      b.regionCopiedOn,
      "Date the regional office was sent a copy",
    );
    const reason = text(b.reason, 5, "A reason is required");
    const k = this.clock(
      await this.sampleMonthOf(r.case_id),
      ymd(r.letter_received),
      r.days_late,
    );
    if (!isTimely(reqDate, k))
      throw new DomainError(
        "late_request",
        `This request is outside the arbitration period (last day ${k.lastDay}). Late requests are not subject to arbitration (Handbook 310 s.1422).`,
        409,
        { lastDay: k.lastDay },
      );
    await this.db.query(
      "UPDATE disputes SET status='Arbitration requested', request_date=$2, request_basis=$3, region_copied_on=$4, request_reason=$5 WHERE id=$1",
      [id, reqDate, b.basis, copied, reason],
    );
    const missing =
      PACKET_ITEMS.length -
      Object.values(JSON.parse(r.packet) as Record<string, boolean>).filter(
        Boolean,
      ).length;
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "dispute.request",
      resourceType: "dispute",
      resourceId: id,
      outcome: "success",
      detail: {
        requestDate: reqDate,
        packetItemsNotConfirmed: missing,
        reason,
      },
    });
  }

  /** The arbitrator's decision is final (s.1420). The regional office then changes the finding or disposition (s.1440). */
  async recordDecision(
    p: Principal,
    id: string,
    b: { decision: string; decisionDate: string; note: string },
  ) {
    const r = await this.row(id);
    const dec = this.policy.canDecide(p, "HG-6");
    if (!dec.allow)
      return this.deny(
        p,
        "dispute.decision",
        id,
        dec.reason,
        !!dec.needsStepUp,
      );
    if (r.status !== "Arbitration requested")
      throw new DomainError(
        "wrong_state",
        "No arbitration request is waiting for a decision",
        409,
      );
    if (
      ![
        "State finding upheld",
        "Regional finding upheld",
        "Alternate finding",
      ].includes(b.decision)
    )
      throw new DomainError(
        "bad_decision",
        "Choose the arbitrator's decision: State finding upheld, Regional finding upheld or Alternate finding.",
        400,
      );
    const dd = date(b.decisionDate, "Decision date");
    if (dd < ymd(r.request_date))
      throw new DomainError(
        "bad_date",
        "The decision cannot come before the request",
        400,
      );
    await this.db.query(
      "UPDATE disputes SET status='Decided', decision=$2, decision_date=$3, decision_note=$4 WHERE id=$1",
      [
        id,
        b.decision,
        dd,
        text(b.note, 5, "Summarize the arbitrator's rationale"),
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "dispute.decision",
      resourceType: "dispute",
      resourceId: id,
      outcome: "success",
      detail: { decision: b.decision },
    });
  }

  /** The State accepts the regional finding, or informal resolution settled it. */
  async close(p: Principal, id: string, reason: string) {
    const r = await this.row(id);
    const dec = this.policy.canDecide(p, "HG-6");
    if (!dec.allow)
      return this.deny(p, "dispute.close", id, dec.reason, !!dec.needsStepUp);
    if (r.status !== "Informal resolution")
      throw new DomainError(
        "wrong_state",
        "Only a dispute in informal resolution can be closed without arbitration",
        409,
      );
    await this.db.query(
      "UPDATE disputes SET status='Closed', closed_reason=$2 WHERE id=$1",
      [id, text(reason, 5, "A reason is required")],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "dispute.close",
      resourceType: "dispute",
      resourceId: id,
      outcome: "success",
    });
  }

  async list(p: Principal, now = this.today()) {
    if (!this.can(p))
      return this.deny(p, "dispute.list", undefined, "no dispute permission");
    const rows = await q<
      DisputeRow & { review_no: string; case_number: string; office: string }
    >(
      this.db,
      "SELECT d.*, c.review_no, c.case_number, c.office FROM disputes d JOIN cases c ON c.id=d.case_id WHERE d.agency_id=$1 ORDER BY d.last_day ASC",
      [this.cfg.agencyId],
    );
    return rows.map((r) => ({
      ...this.shape(r, now),
      reviewNo: r.review_no,
      caseNumber: r.case_number,
      office: r.office,
    }));
  }
  async get(p: Principal, id: string, now = this.today()) {
    if (!this.can(p))
      return this.deny(p, "dispute.read", id, "no dispute permission");
    return this.shape(await this.row(id), now);
  }
}
