// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Records requests from the FNS Regional Office for case records, with the date received and the due date, and records the day the agency supplied them. The due date is the date received plus the days in rule `qc.report.records_to_regional_office_days`; with no such rule loaded the request is refused, never given a default. Each request lists as open, supplied, supplied late or overdue. Every write is audited and added to the case history as a 'regional_office' event.
 * @module domain/regional_record_requests
 * @see 7 CFR 275.21(b)(3)
 * @remarks
 * Data handled: case id, dates, and free text that says what the Regional Office asked for and what the agency sent; no direct identifiers added; every change is written to the audit log and case events.
 * Access: `regional:record` to record and to answer; `regional:record`, `case:read:all` or `case:read:state` to list. Staff accounts only.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import type { QcRules } from "./qc_rules.js";
import { addDays, diffDays, parseYmd, todayYmd } from "./deadlines.js";

/** Where a request stands: not yet answered and not late, answered by the due date, answered after it, or not answered and late. */
export type RecordRequestStatus =
  "open" | "supplied" | "supplied_late" | "overdue";

const MIN_TEXT = 5;
const MAX_TEXT = 2000;
const TEXT_HINT = `Write between ${MIN_TEXT} and ${MAX_TEXT} characters.`;
const dateField = (what: string) =>
  z
    .string({ error: `Enter ${what}.` })
    .regex(/^\d{4}-\d{2}-\d{2}$/, `Enter ${what} as year-month-day.`)
    .refine((s) => {
      try {
        parseYmd(s);
        return true;
      } catch {
        return false;
      }
    }, `Enter ${what} as a real date.`);
const textField = (what: string) =>
  z
    .string({ error: `Enter ${what}. ${TEXT_HINT}` })
    .trim()
    .min(MIN_TEXT, `Enter ${what}. ${TEXT_HINT}`)
    .max(MAX_TEXT, `${what} is too long. ${TEXT_HINT}`);

const RecordInput = z
  .object({
    receivedDate: dateField("the date the agency received the request"),
    requestText: textField("what the Regional Office asked for"),
    notes: z
      .string()
      .trim()
      .max(MAX_TEXT, `Notes are too long. Use at most ${MAX_TEXT} characters.`)
      .optional(),
  })
  .strict();
const AnswerInput = z
  .object({
    suppliedDate: dateField("the date the agency sent the records"),
    suppliedNote: textField("what was sent and how"),
  })
  .strict();

interface RequestRow {
  id: string;
  case_id: string;
  received_date: string;
  request_text: string;
  notes: string | null;
  rule_days: number;
  due_date: string;
  recorded_by: string;
  recorded_at: Date;
  supplied_date: string | null;
  supplied_note: string | null;
  answered_by: string | null;
  answered_at: Date | null;
}
const COLUMNS =
  "id, case_id, to_char(received_date,'YYYY-MM-DD') AS received_date, request_text, notes, rule_days, to_char(due_date,'YYYY-MM-DD') AS due_date, recorded_by, recorded_at, to_char(supplied_date,'YYYY-MM-DD') AS supplied_date, supplied_note, answered_by, answered_at";

export class RegionalRecordRequestService {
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
  private async deny(
    p: Principal,
    action: string,
    caseId: string,
    why: string,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "case",
      resourceId: caseId,
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }
  private async mayRecord(
    p: Principal,
    action: string,
    caseId: string,
  ): Promise<void> {
    if (p.kind !== "human" || !this.policy.has(p, "regional:record"))
      await this.deny(
        p,
        action,
        caseId,
        "no permission to record Regional Office records requests",
      );
  }
  private async mustFindCase(caseId: string): Promise<void> {
    const c = await one<{ id: string }>(
      this.db,
      "SELECT id FROM cases WHERE id=$1 AND agency_id=$2",
      [caseId, this.cfg.agencyId],
    );
    if (!c) throw new DomainError("not_found", "Case not found", 404);
  }
  /** The days the rule gives, as of the day the request was received. A missing rule is refused with what to fix, never filled with a default. */
  private daysFor(receivedDate: string): number {
    let days: unknown;
    try {
      days = this.qc.regionalRecordsDays(receivedDate);
    } catch (e) {
      if (e instanceof DomainError && e.code === "no_parameters")
        throw new DomainError(
          "records_days_missing",
          `The rule for how many days the agency has to send records to the Regional Office is not loaded for ${receivedDate}, so the due date cannot be set. Ask your rules administrator to load rule qc.report.records_to_regional_office_days, then record the request again.`,
          409,
        );
      throw e;
    }
    if (typeof days !== "number" || !Number.isInteger(days) || days < 1)
      throw new DomainError(
        "records_days_invalid",
        "The rule for how many days the agency has to send records to the Regional Office is not a whole number of days, so the due date cannot be set. Ask your rules administrator to fix rule qc.report.records_to_regional_office_days.",
        409,
      );
    return days;
  }

  /** Records a request the Regional Office made for case records. Any case stage is allowed. */
  async record(
    p: Principal,
    caseId: string,
    input: unknown,
  ): Promise<{ id: string; dueDate: string }> {
    await this.mayRecord(p, "regional.records_request", caseId);
    const b = RecordInput.parse(input);
    if (b.receivedDate > this.today())
      throw new DomainError(
        "future_date",
        "The received date cannot be in the future. Enter the day the agency got the request.",
        400,
      );
    await this.mustFindCase(caseId);
    const days = this.daysFor(b.receivedDate);
    const dueDate = addDays(b.receivedDate, days);
    const id = randomUUID();
    const notes = b.notes?.length ? b.notes : null;
    await this.db.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO regional_record_requests (id,agency_id,case_id,received_date,request_text,notes,rule_days,due_date,recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [
          id,
          this.cfg.agencyId,
          caseId,
          b.receivedDate,
          b.requestText,
          notes,
          days,
          dueDate,
          p.id,
        ],
      );
      await tx.query(
        "INSERT INTO case_events (agency_id,case_id,kind,from_value,to_value,how,reason,by_user) VALUES ($1,$2,'regional_office',NULL,'records_requested','normal',$3,$4)",
        [
          this.cfg.agencyId,
          caseId,
          `Regional Office asked for case records on ${b.receivedDate}, due ${dueDate}: ${b.requestText}`,
          p.id,
        ],
      );
    });
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "regional.records_request",
      resourceType: "case",
      resourceId: caseId,
      outcome: "success",
      detail: { requestId: id, receivedDate: b.receivedDate, dueDate, days },
    });
    return { id, dueDate };
  }

  /** Records that the records were supplied. A request takes one answer. */
  async answer(
    p: Principal,
    caseId: string,
    requestId: string,
    input: unknown,
  ): Promise<{ status: RecordRequestStatus }> {
    await this.mayRecord(p, "regional.records_answer", caseId);
    const b = AnswerInput.parse(input);
    const row = await one<RequestRow>(
      this.db,
      `SELECT ${COLUMNS} FROM regional_record_requests WHERE id=$1 AND case_id=$2 AND agency_id=$3`,
      [requestId, caseId, this.cfg.agencyId],
    );
    if (!row)
      throw new DomainError("not_found", "Records request not found", 404);
    if (row.supplied_date)
      throw new DomainError(
        "already_answered",
        `This request was answered on ${row.supplied_date}. An answer cannot be changed. Record a new request if the Regional Office asks again.`,
        409,
      );
    if (b.suppliedDate < row.received_date)
      throw new DomainError(
        "bad_date",
        `The date the records were sent cannot be before the date the request was received (${row.received_date}).`,
        400,
      );
    if (b.suppliedDate > this.today())
      throw new DomainError(
        "future_date",
        "The date the records were sent cannot be in the future. Enter the day they were sent.",
        400,
      );
    await this.db.transaction(async (tx) => {
      // The guard on supplied_date makes two answers at once safe: the second finds no open row.
      const done = await one(
        tx,
        "UPDATE regional_record_requests SET supplied_date=$4, supplied_note=$5, answered_by=$6, answered_at=now() WHERE id=$1 AND case_id=$2 AND agency_id=$3 AND supplied_date IS NULL RETURNING id",
        [
          requestId,
          caseId,
          this.cfg.agencyId,
          b.suppliedDate,
          b.suppliedNote,
          p.id,
        ],
      );
      if (!done)
        throw new DomainError(
          "already_answered",
          "This request was answered a moment ago. An answer cannot be changed.",
          409,
        );
      await tx.query(
        "INSERT INTO case_events (agency_id,case_id,kind,from_value,to_value,how,reason,by_user) VALUES ($1,$2,'regional_office',NULL,'records_supplied','normal',$3,$4)",
        [
          this.cfg.agencyId,
          caseId,
          `Case records sent to the Regional Office on ${b.suppliedDate}: ${b.suppliedNote}`,
          p.id,
        ],
      );
    });
    const status: RecordRequestStatus =
      b.suppliedDate <= row.due_date ? "supplied" : "supplied_late";
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "regional.records_answer",
      resourceType: "case",
      resourceId: caseId,
      outcome: "success",
      detail: { requestId, suppliedDate: b.suppliedDate, status },
    });
    return { status };
  }

  /** Each request on a case, oldest received first. `daysLeft` counts to the due date from today for an open request, and from the day the records were sent for an answered one; it is negative when late. */
  async list(p: Principal, caseId: string) {
    if (
      p.kind !== "human" ||
      !(
        this.policy.has(p, "regional:record") ||
        this.policy.has(p, "case:read:all") ||
        this.policy.has(p, "case:read:state")
      )
    )
      return this.deny(
        p,
        "regional.records_request.list",
        caseId,
        "no permission to read Regional Office records requests",
      );
    const today = this.today();
    const rows = await q<RequestRow>(
      this.db,
      `SELECT ${COLUMNS} FROM regional_record_requests WHERE case_id=$1 AND agency_id=$2 ORDER BY received_date, recorded_at`,
      [caseId, this.cfg.agencyId],
    );
    return rows.map((r) => {
      const daysLeft = diffDays(r.due_date, r.supplied_date ?? today);
      const status: RecordRequestStatus = r.supplied_date
        ? daysLeft >= 0
          ? "supplied"
          : "supplied_late"
        : daysLeft >= 0
          ? "open"
          : "overdue";
      return {
        id: r.id,
        receivedDate: r.received_date,
        requestText: r.request_text,
        notes: r.notes,
        dueDate: r.due_date,
        daysLeft,
        status,
        suppliedDate: r.supplied_date,
        suppliedNote: r.supplied_note,
        recordedBy: r.recorded_by,
        recordedAt: new Date(r.recorded_at).toISOString(),
        answeredBy: r.answered_by,
        answeredAt: r.answered_at
          ? new Date(r.answered_at).toISOString()
          : null,
      };
    });
  }
}
