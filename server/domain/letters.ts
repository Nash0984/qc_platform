// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Manages letter templates (versioned, translation-reviewed for non-English, approved by someone other than the author) and generates merged letters for cases (in the household's recorded written language unless staff give a reason, which is logged; dated today or later; a notice of a cut needs its effective date and the benefit before the change), batches that refuse a letter on a case the person cannot read or a letter whose date has passed, print and mail-house files that leave out cases the person cannot read and log each read, a saved check record and delivered language for each letter, a contact record entry for each letter, a tagged PDF of each letter saved when its print batch is made (and a joined PDF of the whole batch for printing), returned-mail tracking (a returned letter raises an alert to the case owners), and certified mail records (tracking number and return receipt date).
 * @module domain/letters
 * @see DE-4; DE-4.1; DE-4.2; DE-4.3; DE-4.4; DE-4.5; DE-4.6; X-11.1; X-13.1; X-13.2; X-13.3
 * @remarks
 * Data handled: household head name and mailing address are merged into letters and stored as plain text in the letters table; the address is sent to the State's configured change-of-address provider (none by default) and the result, any suggested address and the reviewer's decision are stored with the letter; protection is case-visibility checks and the audit log, not encryption here; mail-house CSV cells are neutralised against formula injection; the saved letter PDFs hold the same name, address and text as bytes in the letter_pdfs table (append-only, with a SHA-256 fingerprint), separate from the letters table.
 * Access: `letter:edit` to write templates; `letter:approve` to approve and review translations; `letter:send` to preview, generate, batch, view letter and batch PDFs, list mailed letters, mark returned and record certified mail; each case must be readable by the user.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import { checkAddress } from "./address_check.js";
import { addDays, nextWorkDay, todayYmd } from "./deadlines.js";
import { createHash } from "node:crypto";
import { gradeLevel } from "./reading_level.js";
import type { LanguageAccessService } from "./language_access.js";
import type { NoticeClockService } from "./notice_clocks.js";
import {
  esc,
  LETTER_FONTS,
  letterBlockHtml,
  makeLetterPdfs,
  mergePdfs,
  pdfHash,
  type LetterPage,
} from "./letters_pdf.js";

/** A date column comes back from the database as a Date; letters and files must show it as YYYY-MM-DD. */
const ymd = (v: unknown): string =>
  v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);
export const KINDS = [
  "interview_request",
  "verification_request",
  "reminder",
  "adverse_action",
] as const;
type Kind = (typeof KINDS)[number];
/** The only fields a template may merge. Anything else is refused when the template is saved. */
export const MERGE_FIELDS = [
  "review_no",
  "case_number",
  "agency_name",
  "household_head",
  "sample_month",
  "sent_on",
  "response_due",
  "effective_date",
  "appeal_deadline",
  "contact_number",
  "return_address",
] as const;

export const TemplateSchema = z
  .object({
    kind: z.enum(KINDS),
    language: z.string().trim().min(2).max(10).default("en"),
    title: z.string().trim().min(3).max(120),
    summary: z.string().trim().min(10).max(600),
    body: z.string().trim().min(20).max(8000),
  })
  .strict();

/** Spreadsheet programs run cells that start with these characters as formulas. */
const csv = (s: string | null) =>
  `"${(s ?? "").replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;

/** "verification request" becomes "Verification request". */
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The household head's name from the case, for the address block of a printed letter. */
const HEAD_SQL = "c.data::jsonb->'face'->>'head' AS head";
/** The columns policy.canReadCase needs, selected next to a letter. */
const CASE_ACCESS =
  "c.id AS case_id, c.reviewer_id, c.office, c.stage, c.cleared_by, u.supervisor_id AS reviewer_supervisor_id";
const caseAccess = (r: {
  case_id: string;
  reviewer_id: string | null;
  office: string;
  stage: number;
  cleared_by: string | null;
  reviewer_supervisor_id: string | null;
}) => ({
  id: r.case_id,
  reviewer_id: r.reviewer_id,
  office: r.office,
  stage: r.stage,
  cleared_by: r.cleared_by,
  reviewer_supervisor_id: r.reviewer_supervisor_id,
});

export function unknownFields(body: string): string[] {
  return [
    ...new Set([...body.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)].map((m) => m[1])),
  ].filter((f) => !(MERGE_FIELDS as readonly string[]).includes(f));
}
export function merge(body: string, v: Record<string, string>): string {
  return body.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, f) => v[f] ?? "");
}

/** A YYYY-MM-DD date written out in the letter's language ("November 17, 2026"; "17 de noviembre de 2026"), as a household reads it. Anything else is returned as given. */
export function letterDate(ymd: string, language: string): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  // A real calendar date round-trips to the same YYYY-MM-DD; anything else (another format, 2026-02-30) is returned as given.
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== ymd)
    return ymd;
  let locale = language;
  try {
    Intl.DateTimeFormat.supportedLocalesOf([language]);
  } catch {
    locale = "en";
  }
  return d.toLocaleDateString(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

export class LetterService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private lang: LanguageAccessService,
    private clocks: NoticeClockService,
    private alerts?: {
      raise(
        t: "returned_mail",
        caseId: string,
        detail: string,
      ): Promise<number>;
    },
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
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "letter",
      resourceId: undefined,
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
      resourceType: "letter",
      resourceId: id,
      outcome: "success",
      detail,
    });
  }
  private settings() {
    if (!this.cfg.letters || !this.cfg.notifications)
      throw new DomainError(
        "LETTERS_NOT_CONFIGURED",
        "This state has not configured letters (response days, return address, contact number).",
        503,
      );
    return {
      letters: this.cfg.letters,
      contactNumber: this.cfg.notifications.contactNumber,
    };
  }

  private returnAddress(address: string) {
    const agency = this.cfg.brand.agency.trim();
    const lines = address.split(/\r?\n/);
    return lines.some(
      (line) => line.trim().toLocaleLowerCase() === agency.toLocaleLowerCase(),
    )
      ? address
      : [agency, address.trim()].filter(Boolean).join("\n");
  }

  // ---- templates (DE-4.2) ----
  async createTemplate(
    p: Principal,
    input: unknown,
  ): Promise<{
    id: string;
    version: number;
    readingGrade: number | null;
    warnings: string[];
  }> {
    if (p.kind !== "human" || !this.policy.has(p, "letter:edit"))
      return this.deny(
        p,
        "letter.template.create",
        "You do not have permission to edit letter templates. Ask your agency administrator.",
      );
    const b = TemplateSchema.parse(input);
    const bad = unknownFields(b.summary + " " + b.body);
    if (bad.length)
      throw new DomainError(
        "unknown_field",
        `Unknown merge field(s): ${bad.join(", ")}. Allowed: ${MERGE_FIELDS.join(", ")}`,
        400,
      );
    await this.lang.row(b.language);
    const v = (await one<{ v: number }>(
      this.db,
      "SELECT COALESCE(max(version),0)+1 AS v FROM letter_templates WHERE agency_id=$1 AND kind=$2 AND language=$3",
      [this.cfg.agencyId, b.kind, b.language],
    ))!;
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO letter_templates (id,agency_id,kind,language,version,title,summary,body,reading_grade,authored_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
      [
        id,
        this.cfg.agencyId,
        b.kind,
        b.language,
        Number(v.v),
        b.title,
        b.summary,
        b.body,
        gradeLevel(b.summary + " " + b.body),
        p.id,
      ],
    );
    await this.log(p, "letter.template.create", id, {
      kind: b.kind,
      version: Number(v.v),
    });
    return {
      id,
      version: Number(v.v),
      readingGrade: gradeLevel(b.summary + " " + b.body),
      warnings: (
        await this.lang.checkText(b.language, b.summary + " " + b.body)
      ).warnings,
    };
  }
  /** A draft can be reworded in place; once approved, only a new version can change the wording. */
  async editDraft(p: Principal, id: string, input: unknown): Promise<void> {
    if (p.kind !== "human" || !this.policy.has(p, "letter:edit"))
      return this.deny(
        p,
        "letter.template.edit",
        "You do not have permission to edit letter templates. Ask your agency administrator.",
      );
    const t = await one<{
      id: string;
      agency_id: string;
      kind:
        | "interview_request"
        | "verification_request"
        | "reminder"
        | "adverse_action";
      language: string;
      version: number;
      title: string;
      summary: string;
      body: string;
      reading_grade: string | null;
      status: "draft" | "approved" | "retired";
      authored_by: string;
      approved_by: string | null;
      approved_at: Date | null;
      translation_reviewed_by: string | null;
      translation_reviewed_at: Date | null;
      created_at: Date;
    }>(this.db, "SELECT * FROM letter_templates WHERE id=$1 AND agency_id=$2", [
      id,
      this.cfg.agencyId,
    ]);
    if (!t) throw new DomainError("not_found", "Template not found", 404);
    if (t.status !== "draft")
      throw new DomainError(
        "wrong_state",
        "Only a draft can be edited; create a new version instead",
        409,
      );
    const b = TemplateSchema.pick({
      title: true,
      summary: true,
      body: true,
    }).parse(input);
    const bad = unknownFields(b.summary + " " + b.body);
    if (bad.length)
      throw new DomainError(
        "unknown_field",
        `Unknown merge field(s): ${bad.join(", ")}`,
        400,
      );
    await this.db.query(
      "UPDATE letter_templates SET title=$2, summary=$3, body=$4, reading_grade=$5, translation_reviewed_by=NULL, translation_reviewed_at=NULL WHERE id=$1",
      [id, b.title, b.summary, b.body, gradeLevel(b.summary + " " + b.body)],
    );
    await this.log(p, "letter.template.edit", id, {});
  }
  /** Approval is by someone other than the author. */
  async approveTemplate(p: Principal, id: string): Promise<void> {
    if (p.kind !== "human" || !this.policy.has(p, "letter:approve"))
      return this.deny(
        p,
        "letter.template.approve",
        "You do not have permission to approve letter templates. Ask your agency administrator.",
      );
    const t = await one<{
      id: string;
      agency_id: string;
      kind:
        | "interview_request"
        | "verification_request"
        | "reminder"
        | "adverse_action";
      language: string;
      version: number;
      title: string;
      summary: string;
      body: string;
      reading_grade: string | null;
      status: "draft" | "approved" | "retired";
      authored_by: string;
      approved_by: string | null;
      approved_at: Date | null;
      translation_reviewed_by: string | null;
      translation_reviewed_at: Date | null;
      created_at: Date;
    }>(this.db, "SELECT * FROM letter_templates WHERE id=$1 AND agency_id=$2", [
      id,
      this.cfg.agencyId,
    ]);
    if (!t) throw new DomainError("not_found", "Template not found", 404);
    if (t.status !== "draft")
      throw new DomainError("wrong_state", "Only a draft can be approved", 409);
    if (t.authored_by === p.id && !this.policy.soloOwner(p))
      return this.deny(
        p,
        "letter.template.approve",
        "the author cannot approve their own template",
      );
    await this.lang.requireLegalText(t.language);
    if (t.language.split("-")[0] !== "en" && !t.translation_reviewed_by)
      throw new DomainError(
        "TRANSLATION_NOT_REVIEWED",
        "A person who reads this language must review the translation before it is approved.",
        409,
      );
    await this.db.query(
      "UPDATE letter_templates SET status='retired' WHERE agency_id=$1 AND kind=$2 AND language=$3 AND status='approved'",
      [this.cfg.agencyId, t.kind, t.language],
    );
    await this.db.query(
      "UPDATE letter_templates SET status='approved', approved_by=$2, approved_at=now() WHERE id=$1",
      [id, p.id],
    );
    await this.log(p, "letter.template.approve", id, {
      kind: t.kind,
      version: t.version,
      soloOwnerApproval: t.authored_by === p.id && this.policy.soloOwner(p),
    });
  }
  listTemplates(p: Principal) {
    if (
      p.kind !== "human" ||
      !(
        this.policy.has(p, "letter:edit") ||
        this.policy.has(p, "letter:send") ||
        this.policy.has(p, "letter:approve")
      )
    )
      return this.deny(
        p,
        "letter.template.list",
        "You do not have permission to view templates. Ask your agency administrator.",
      );
    return q(
      this.db,
      'SELECT id,kind,language,version,title,summary,reading_grade::float AS "readingGrade",status,authored_by AS "authoredBy",approved_by AS "approvedBy",approved_at AS "approvedAt",translation_reviewed_by AS "translationReviewedBy" FROM letter_templates WHERE agency_id=$1 ORDER BY kind,language,version DESC',
      [this.cfg.agencyId],
    );
  }

  /** Another person who reads the language confirms the translation. The author cannot review their own; English needs no review. */
  async reviewTranslation(p: Principal, id: string): Promise<void> {
    if (p.kind !== "human" || !this.policy.has(p, "letter:approve"))
      return this.deny(
        p,
        "letter.template.review",
        "You do not have permission to review translations. Ask your agency administrator.",
      );
    const t = await one<{
      id: string;
      agency_id: string;
      kind:
        | "interview_request"
        | "verification_request"
        | "reminder"
        | "adverse_action";
      language: string;
      version: number;
      title: string;
      summary: string;
      body: string;
      reading_grade: string | null;
      status: "draft" | "approved" | "retired";
      authored_by: string;
      approved_by: string | null;
      approved_at: Date | null;
      translation_reviewed_by: string | null;
      translation_reviewed_at: Date | null;
      created_at: Date;
    }>(this.db, "SELECT * FROM letter_templates WHERE id=$1 AND agency_id=$2", [
      id,
      this.cfg.agencyId,
    ]);
    if (!t) throw new DomainError("not_found", "Template not found", 404);
    if (t.status !== "draft")
      throw new DomainError("wrong_state", "Only a draft can be reviewed", 409);
    if (t.language.split("-")[0] === "en")
      throw new DomainError(
        "wrong_state",
        "English letters do not need a translation review",
        409,
      );
    if (t.authored_by === p.id && !this.policy.soloOwner(p))
      return this.deny(
        p,
        "letter.template.review",
        "the author cannot review their own translation",
      );
    await this.db.query(
      "UPDATE letter_templates SET translation_reviewed_by=$2, translation_reviewed_at=now() WHERE id=$1",
      [id, p.id],
    );
    await this.log(p, "letter.template.review", id, { language: t.language });
  }

  // ---- generation (DE-4.1, 4.3, 4.5) ----
  private async caseFor(p: Principal, caseId: string) {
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
      reviewer_supervisor_id: string | null;
    }>(
      this.db,
      "SELECT c.*, u.supervisor_id AS reviewer_supervisor_id FROM cases c LEFT JOIN users u ON u.id=c.reviewer_id WHERE c.id=$1 AND c.agency_id=$2",
      [caseId, this.cfg.agencyId],
    );
    if (!c) throw new DomainError("not_found", "Case not found", 404);
    const dec = this.policy.canReadCase(p, {
      id: c.id,
      reviewer_id: c.reviewer_id,
      office: c.office,
      stage: c.stage,
      cleared_by: c.cleared_by,
      reviewer_supervisor_id: c.reviewer_supervisor_id,
    });
    if (!dec.allow) return this.deny(p, "letter.case", dec.reason);
    return { ...c, data: JSON.parse(c.data) };
  }
  /** The response due date counts calendar days from the sending date, then moves to the next work day. The day count is the state's, set in configuration. */
  responseDue(kind: Exclude<Kind, "adverse_action">, sentOn: string): string {
    const days = this.settings().letters.responseDays[kind];
    return nextWorkDay(
      addDays(sentOn, days),
      new Set(this.cfg.workflow.stateHolidays),
    );
  }
  /** For an adverse-action notice the date to answer by is the last day to ask for a hearing, counted from the notice date. The day count is the State's, kept in one place (notice settings). */
  private async dueFor(kind: Kind, sentOn: string): Promise<string> {
    return kind === "adverse_action"
      ? this.clocks.appealDeadline(sentOn)
      : this.responseDue(kind, sentOn);
  }
  private async render(
    tpl: { kind: Kind; summary: string; body: string; language: string },
    c: {
      sample_month: string;
      review_no: string;
      case_number: string;
      data: { face: { head: string } };
    },
    sentOn: string,
    effectiveDate?: string,
  ): Promise<{ text: string; due: string }> {
    const s = this.settings();
    const due = await this.dueFor(tpl.kind, sentOn);
    const [y, m] = String(c.sample_month).split("-").map(Number);
    const month = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(
      tpl.language,
      { month: "long", year: "numeric", timeZone: "UTC" },
    );
    const day = (ymd: string) => letterDate(ymd, tpl.language);
    const text = merge(`${tpl.summary}\n\n${tpl.body}`, {
      review_no: c.review_no,
      case_number: c.case_number,
      agency_name: this.cfg.brand.agency,
      household_head: c.data.face.head,
      sample_month: month,
      sent_on: day(sentOn),
      response_due: day(due),
      effective_date: effectiveDate ? day(effectiveDate) : "",
      appeal_deadline: tpl.kind === "adverse_action" ? day(due) : "",
      contact_number: s.contactNumber,
      return_address: this.returnAddress(s.letters.returnAddress),
    });
    return { due, text: `${text}\n\n${await this.lang.footer(tpl.language)}` };
  }
  private async approvedTemplate(kind: Kind, language: string) {
    const t = await one<{
      id: string;
      agency_id: string;
      kind:
        | "interview_request"
        | "verification_request"
        | "reminder"
        | "adverse_action";
      language: string;
      version: number;
      title: string;
      summary: string;
      body: string;
      reading_grade: string | null;
      status: "draft" | "approved" | "retired";
      authored_by: string;
      approved_by: string | null;
      approved_at: Date | null;
      translation_reviewed_by: string | null;
      translation_reviewed_at: Date | null;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM letter_templates WHERE agency_id=$1 AND kind=$2 AND language=$3 AND status='approved'",
      [this.cfg.agencyId, kind, language],
    );
    if (!t) {
      const name = await this.lang
        .row(language)
        .then((r) => r.label)
        .catch(() => language);
      const role = (perm: string) => {
        const who = this.policy.roleNamesHolding(perm);
        return who
          ? `with the ${who} role`
          : "with a role the agency's administrator sets up";
      };
      throw new DomainError(
        "NO_APPROVED_TEMPLATE",
        `There is no approved ${kind.replace(/_/g, " ")} letter in ${name} yet, so it cannot be prepared. Someone ${role("letter:edit")} writes it on the Letters page, Templates tab. Then a different person ${role("letter:approve")} approves it.`,
        409,
      );
    }
    return t;
  }

  async preview(
    p: Principal,
    caseId: string,
    kind: Kind,
    language?: string,
    sentOn = this.today(),
    effectiveDate?: string,
  ) {
    if (p.kind !== "human" || !this.policy.has(p, "letter:send"))
      return this.deny(
        p,
        "letter.preview",
        "You do not have permission to prepare letters. Ask your agency administrator.",
      );
    const c = await this.caseFor(p, caseId);
    const tpl = await this.approvedTemplate(
      kind,
      language ?? (await this.lang.languageFor(c.id)).language,
    );
    if (kind === "adverse_action")
      await this.clocks.checkAdvance(sentOn, effectiveDate);
    const r = await this.render(tpl, c, sentOn, effectiveDate);
    const warnings = [
      ...(c.data.face.address ? [] : ["This case has no mailing address"]),
      ...(await this.lang.checkText(tpl.language, `${tpl.summary} ${tpl.body}`))
        .warnings,
    ];
    return {
      text: r.text,
      responseDue: r.due,
      templateVersion: tpl.version,
      address: c.data.face.address ?? null,
      warnings,
    };
  }

  /** Generate for many cases at once. A case with no address is reported back, never silently dropped. */
  async generate(
    p: Principal,
    input: {
      items: {
        caseId: string;
        kind: Kind;
        language?: string;
        languageReason?: string;
        effectiveDate?: string;
        priorBenefitCents?: number;
      }[];
      sentOn?: string;
    },
  ) {
    if (p.kind !== "human" || !this.policy.has(p, "letter:send"))
      return this.deny(
        p,
        "letter.generate",
        "You do not have permission to prepare letters. Ask your agency administrator.",
      );
    const sentOn = z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .default(this.today())
      .parse(input.sentOn);
    // 7 CFR 273.13(a)(1) and 273.15(g): the household's time to answer and to ask for a hearing counts from the notice date.
    // A letter dated before the day it is made would shorten that time, so the date is today or later.
    if (sentOn < this.today())
      throw new DomainError(
        "bad_date",
        "A letter cannot be dated before today. Leave the date out to use today, or choose a later day.",
        400,
      );
    z.array(z.object({ caseId: z.string(), kind: z.enum(KINDS) }).passthrough())
      .min(1)
      .max(500)
      .parse(input.items);
    const made: string[] = [],
      skipped: { caseId: string; reason: string }[] = [],
      held: {
        letterId: string;
        caseId: string;
        check: "moved" | "undeliverable";
        address: string;
        suggestedAddress: string | null;
      }[] = [],
      overrides: {
        caseId: string;
        recorded: string | null;
        chosen: string;
        reason: string;
      }[] = [];
    for (const it of input.items) {
      try {
        const c = await this.caseFor(p, it.caseId);
        if (!c.data.face.address) {
          skipped.push({ caseId: it.caseId, reason: "no mailing address" });
          continue;
        }
        // The household's recorded written language wins. Staff may choose another only with a reason, which goes in the audit log.
        const recorded = it.language
          ? await this.lang
              .languageFor(c.id)
              .then((r) => r.language)
              .catch(() => null)
          : null;
        if (it.language && it.language !== recorded) {
          if ((it.languageReason?.trim().length ?? 0) < 5)
            throw new DomainError(
              "language_reason",
              `This household's letters are set to ${recorded ?? "a language that is turned off"}. Say why this letter is in ${it.language}, or keep the household's choice.`,
              400,
            );
          overrides.push({
            caseId: c.id,
            recorded,
            chosen: it.language,
            reason: (it.languageReason ?? "").trim(),
          });
        }
        const want =
          it.language ?? (await this.lang.languageFor(c.id)).language;
        // The notice must say when the change takes effect (273.13(a)(2)), and the earlier amount is what a timely hearing request keeps paying (273.15(k)(1)).
        if (
          it.kind === "adverse_action" &&
          (!it.effectiveDate || it.priorBenefitCents === undefined)
        )
          throw new DomainError(
            "missing_fields",
            "A notice of change to benefits needs the date the change takes effect and the monthly benefit before the change.",
            400,
          );
        const tpl = await this.approvedTemplate(it.kind, want);
        if (it.kind === "adverse_action")
          await this.clocks.checkAdvance(sentOn, it.effectiveDate);
        const r = await this.render(tpl, c, sentOn, it.effectiveDate);
        const id = randomUUID();
        // X-13.3: the address check never blocks the letter. A moved or undeliverable address holds it for a person; an outage does not.
        const ac = await checkAddress(c.data.face.address, {
          provider: this.settings().letters.addressCheck?.provider,
          timeoutMs:
            (this.settings().letters.addressCheck?.timeoutSeconds ?? 5) * 1000,
          production: this.cfg.environment === "production",
        });
        await this.db.query(
          "INSERT INTO letters (id,agency_id,case_id,template_id,kind,template_version,rendered,language,address,sent_on,response_due,address_check,address_check_provider,suggested_address,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)",
          [
            id,
            this.cfg.agencyId,
            c.id,
            tpl.id,
            it.kind,
            tpl.version,
            r.text,
            tpl.language,
            c.data.face.address,
            sentOn,
            r.due,
            ac.result,
            ac.provider,
            ac.result === "moved" ? ac.correctedAddress : null,
            p.id,
          ],
        );
        if (ac.result === "moved" || ac.result === "undeliverable")
          held.push({
            letterId: id,
            caseId: c.id,
            check: ac.result,
            address: c.data.face.address,
            suggestedAddress:
              ac.result === "moved" ? ac.correctedAddress : null,
          });
        const chk = await this.lang.checkText(
          tpl.language,
          `${tpl.summary} ${tpl.body}`,
        );
        await this.db.query(
          "INSERT INTO letter_checks (letter_id,agency_id,language,text_hash,grade,max_grade,flagged_terms,translation_status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
          [
            id,
            this.cfg.agencyId,
            tpl.language,
            createHash("sha256").update(r.text).digest("hex"),
            chk.grade,
            chk.maxGrade,
            chk.flagged,
            tpl.language.split("-")[0] === "en" ? "not_needed" : "reviewed",
          ],
        );
        // The notice starts the clocks (appeal window, aid paid pending). Recorded once per notice.
        if (it.kind === "adverse_action")
          await this.clocks.anchor(p, {
            caseId: c.id,
            kind: "adverse_action",
            noticeDate: sentOn,
            effectiveDate: it.effectiveDate,
            priorBenefitCents: it.priorBenefitCents,
            source: "letter",
            letterId: id,
          });
        made.push(id);
      } catch (e) {
        skipped.push({
          caseId: it.caseId,
          reason: e instanceof DomainError ? e.message : "could not prepare",
        });
      }
    }
    await this.log(p, "letter.generate", undefined, {
      made: made.length,
      skipped: skipped.length,
      held: held.length,
      ...(overrides.length ? { languageOverrides: overrides } : {}),
    });
    return { letterIds: made, skipped, held };
  }

  /** Put letters in a batch: records each in the case contact record (DE-4.4) and returns the files. */
  async createBatch(p: Principal, letterIds: string[]) {
    if (p.kind !== "human" || !this.policy.has(p, "letter:send"))
      return this.deny(
        p,
        "letter.batch",
        "You do not have permission to prepare letters. Ask your agency administrator.",
      );
    z.array(z.string().uuid()).min(1).max(500).parse(letterIds);
    const rows = await q<{
      id: string;
      agency_id: string;
      case_id: string;
      template_id: string;
      kind: string;
      template_version: number;
      rendered: string;
      language: string;
      address: string | null;
      sent_on: Date;
      response_due: Date;
      status: "generated" | "batched" | "returned";
      batch_id: string | null;
      returned_on: Date | null;
      return_reason: string | null;
      address_check:
        "not_checked" | "ok" | "moved" | "undeliverable" | "unavailable";
      address_check_provider: string | null;
      suggested_address: string | null;
      address_reviewed_by: string | null;
      address_reviewed_at: Date | null;
      address_review_note: string | null;
      created_by: string;
      created_at: Date;
      certified_tracking_number: string | null;
      return_receipt_on: Date | null;
      reviewer_id: string | null;
      office: string;
      stage: number;
      cleared_by: string | null;
      reviewer_supervisor_id: string | null;
      head: string | null;
    }>(
      this.db,
      `SELECT l.*, ${HEAD_SQL}, ${CASE_ACCESS} FROM letters l JOIN cases c ON c.id=l.case_id LEFT JOIN users u ON u.id=c.reviewer_id WHERE l.agency_id=$1 AND l.id = ANY($2) AND l.status='generated'`,
      [this.cfg.agencyId, letterIds],
    );
    if (rows.length !== letterIds.length)
      throw new DomainError(
        "wrong_state",
        "Some letters are missing or already in a batch",
        409,
      );
    // A batch prints names and addresses and writes to each case's contact log, so every case must be one this person may read.
    if (rows.some((l) => !this.policy.canReadCase(p, caseAccess(l)).allow))
      return this.deny(p, "letter.batch", this.policy.caseRefusal(p));
    const stale = rows.filter((l) => ymd(l.sent_on) < this.today());
    if (stale.length)
      throw new DomainError(
        "stale_date",
        `${stale.length} letter(s) are dated before today, so the household would get less time to answer or ask for a hearing. Prepare them again so they carry today's date.`,
        409,
      );
    const waiting = rows.filter(
      (l) =>
        (l.address_check === "moved" || l.address_check === "undeliverable") &&
        !l.address_reviewed_at,
    );
    if (waiting.length)
      throw new DomainError(
        "address_review",
        `${waiting.length} letter(s) have an address that moved or cannot be delivered. A person must decide on each address before it is mailed.`,
        409,
      );
    // The PDFs are made first. If the PDF browser is missing, nothing has been written and the batch is not made.
    this.requirePdfOn();
    const rtl = await this.lang.rtlLanguages();
    const pdfs = await makeLetterPdfs(rows.map((l) => this.pageOf(l, rtl)));
    const batchId = randomUUID();

    await this.db.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO letter_batches (id,agency_id,created_by,letter_count) VALUES ($1,$2,$3,$4)",
        [batchId, this.cfg.agencyId, p.id, rows.length],
      );
      await tx.query(
        `INSERT INTO letter_pdfs (letter_id,agency_id,pdf,sha256)
         SELECT u.letter_id::uuid, $1, u.pdf, u.sha256
         FROM unnest($2::text[], $3::bytea[], $4::text[]) AS u(letter_id, pdf, sha256)`,
        [
          this.cfg.agencyId,
          rows.map((l) => l.id),
          pdfs,
          pdfs.map((p) => pdfHash(p)),
        ],
      );
      await tx.query(
        "UPDATE letters SET status='batched', batch_id=$1 WHERE id = ANY($2::uuid[])",
        [batchId, rows.map((l) => l.id)],
      );
      const contactIds = rows.map(() => randomUUID());
      const contactOutcomes = rows.map(
        (l) =>
          `${l.kind.replace(/_/g, " ")}, template v${l.template_version}, sent ${ymd(l.sent_on)}, response due ${ymd(l.response_due)}`,
      );
      await tx.query(
        `INSERT INTO contacts (id,agency_id,case_id,kind,outcome,by_user)
         SELECT u.id, $1, u.case_id, 'Letter sent', u.outcome, $2
         FROM unnest($3::text[], $4::text[], $5::text[]) AS u(id, case_id, outcome)`,
        [
          this.cfg.agencyId,
          p.id,
          contactIds,
          rows.map((l) => l.case_id),
          contactOutcomes,
        ],
      );
    });
    await this.log(p, "letter.batch", batchId, { count: rows.length });
    return { batchId, ...(await this.files(p, batchId)) };
  }

  private pageOf(
    r: {
      kind: string;
      language: string;
      address: string | null;
      head: string | null;
      sent_on: Date | string;
      rendered: string;
    },
    rtl: Set<string>,
  ): LetterPage {
    return {
      title: sentence(r.kind.replace(/_/g, " ")),
      language: r.language,
      rtl: rtl.has(r.language),
      returnAddress: this.returnAddress(this.settings().letters.returnAddress),
      name: r.head,
      address: r.address,
      date: letterDate(ymd(r.sent_on), r.language),
      rendered: r.rendered,
    };
  }

  /** One letter as a PDF. A letter in a batch gives the PDF saved when the batch was made, byte for byte. A letter not yet in a batch gives a fresh preview that is not saved. */
  async letterPdf(p: Principal, letterId: string) {
    if (p.kind !== "human" || !this.policy.has(p, "letter:send"))
      return this.deny(
        p,
        "letter.pdf",
        "You do not have permission to view letters. Ask your agency administrator.",
      );
    z.string().uuid().parse(letterId);
    const l = await one<{
      kind: string;
      language: string;
      address: string | null;
      rendered: string;
      case_id: string;
      reviewer_id: string | null;
      office: string;
      stage: number;
      cleared_by: string | null;
      reviewer_supervisor_id: string | null;
      head: string | null;
      sent_on: Date;
    }>(
      this.db,
      `SELECT l.kind, l.language, l.address, l.rendered, l.sent_on, ${HEAD_SQL}, ${CASE_ACCESS}
         FROM letters l JOIN cases c ON c.id=l.case_id LEFT JOIN users u ON u.id=c.reviewer_id
        WHERE l.id=$1 AND l.agency_id=$2`,
      [letterId, this.cfg.agencyId],
    );
    if (!l || !this.policy.canReadCase(p, caseAccess(l)).allow)
      throw new DomainError("not_found", "Letter not found", 404);
    const saved = await one<{ pdf: Uint8Array }>(
      this.db,
      "SELECT pdf FROM letter_pdfs WHERE letter_id=$1 AND agency_id=$2",
      [letterId, this.cfg.agencyId],
    );
    if (!saved) this.requirePdfOn();
    const pdf: Uint8Array =
      saved?.pdf ??
      (
        await makeLetterPdfs([this.pageOf(l, await this.lang.rtlLanguages())])
      )[0];
    await this.log(p, "letter.pdf", letterId, { saved: Boolean(saved) });
    return pdf;
  }

  /** Refuses with a plain message when the agency has turned letter PDFs off (`letters.pdfEnabled`), before anything starts the PDF browser. */
  private requirePdfOn(): void {
    if (this.cfg.letters?.pdfEnabled === false)
      throw new DomainError(
        "pdf_off",
        "Letter PDFs are turned off for this agency. The letter text is still on the screen.",
        409,
      );
  }

  /** Every letter of a batch as one PDF, from the PDFs saved when the batch was made, in the order the batch was made. */
  async batchPdf(p: Principal, batchId: string) {
    if (p.kind !== "human" || !this.policy.has(p, "letter:send"))
      return this.deny(
        p,
        "letter.pdf",
        "You do not have permission to view letters. Ask your agency administrator.",
      );
    z.string().uuid().parse(batchId);
    const rows = await q<{
      pdf: Uint8Array;
      case_id: string;
      reviewer_id: string | null;
      office: string;
      stage: number;
      cleared_by: string | null;
      reviewer_supervisor_id: string | null;
    }>(
      this.db,
      `SELECT f.pdf, ${CASE_ACCESS}
         FROM letters l JOIN cases c ON c.id=l.case_id LEFT JOIN users u ON u.id=c.reviewer_id
         JOIN letter_pdfs f ON f.letter_id=l.id
        WHERE l.batch_id=$1 AND l.agency_id=$2 ORDER BY l.created_at, l.id`,
      [batchId, this.cfg.agencyId],
    );
    if (!rows.length)
      throw new DomainError("not_found", "Batch not found", 404);
    const shown = rows.filter(
      (r) => this.policy.canReadCase(p, caseAccess(r)).allow,
    );
    if (!shown.length)
      throw new DomainError("not_found", "Batch not found", 404);
    await this.log(p, "letter.pdf", batchId, { letters: shown.length });
    return mergePdfs(shown.map((r) => r.pdf));
  }

  /** Print-ready file (one letter per page) and mail-house file (one row per letter). */
  async files(p: Principal, batchId: string) {
    if (p.kind !== "human" || !this.policy.has(p, "letter:send"))
      return this.deny(
        p,
        "letter.files",
        "You do not have permission to prepare letters. Ask your agency administrator.",
      );
    const all = await q<{
      id: string;
      agency_id: string;
      case_id: string;
      template_id: string;
      kind: string;
      template_version: number;
      rendered: string;
      language: string;
      address: string | null;
      sent_on: Date;
      response_due: Date;
      status: "generated" | "batched" | "returned";
      batch_id: string;
      returned_on: Date | null;
      return_reason: string | null;
      address_check:
        "not_checked" | "ok" | "moved" | "undeliverable" | "unavailable";
      address_check_provider: string | null;
      suggested_address: string | null;
      address_reviewed_by: string | null;
      address_reviewed_at: Date | null;
      address_review_note: string | null;
      created_by: string;
      created_at: Date;
      certified_tracking_number: string | null;
      return_receipt_on: Date | null;
      review_no: string;
      reviewer_id: string | null;
      office: string;
      stage: number;
      cleared_by: string | null;
      reviewer_supervisor_id: string | null;
      head: string | null;
    }>(
      this.db,
      `SELECT l.*, c.review_no, ${HEAD_SQL}, ${CASE_ACCESS} FROM letters l JOIN cases c ON c.id=l.case_id LEFT JOIN users u ON u.id=c.reviewer_id WHERE l.batch_id=$1 AND l.agency_id=$2 ORDER BY l.created_at`,
      [batchId, this.cfg.agencyId],
    );
    // The same case check as the batch PDF: a letter on a case this person cannot read is left out.
    const shown = all.filter(
      (r) => this.policy.canReadCase(p, caseAccess(r)).allow,
    );
    if (!shown.length)
      throw new DomainError("not_found", "Batch not found", 404);
    await this.log(p, "letter.files", batchId, {
      letters: shown.length,
      leftOut: all.length - shown.length,
    });
    const rows = shown;
    const rtl = await this.lang.rtlLanguages();
    const printHtml =
      `<!doctype html><meta charset="utf-8"><title>Letters ${esc(batchId)}</title><style>.l{page-break-after:always;white-space:pre-wrap;font:12pt ${LETTER_FONTS};margin:1in}</style>` +
      rows.map((r) => letterBlockHtml(this.pageOf(r, rtl))).join("\n");
    const mailHouseCsv = [
      "review_no,kind,template_version,address,sent_on,response_due",
      ...rows.map((r) =>
        [
          r.review_no,
          r.kind,
          r.template_version,
          r.address,
          ymd(r.sent_on),
          ymd(r.response_due),
        ]
          .map((v) => csv(String(v)))
          .join(","),
      ),
    ].join("\r\n");
    return { printHtml, mailHouseCsv };
  }

  // ---- address review (X-13.3) ----
  /** A person decides on a letter whose address moved or cannot be delivered: use the corrected address, keep the one on file (with a reason), or type a new one. */
  async reviewAddress(p: Principal, letterId: string, input: unknown) {
    if (p.kind !== "human" || !this.policy.has(p, "letter:send"))
      return this.deny(
        p,
        "letter.address.review",
        "You do not have permission to prepare letters. Ask your agency administrator.",
      );
    const b = z
      .object({
        decision: z.enum(["use_corrected", "keep", "replace"]),
        address: z.string().trim().min(10).max(300).optional(),
        note: z.string().trim().min(5).max(500).optional(),
      })
      .strict()
      .parse(input);
    const l = await one<{
      id: string;
      agency_id: string;
      case_id: string;
      template_id: string;
      kind: string;
      template_version: number;
      rendered: string;
      language: string;
      address: string | null;
      sent_on: Date;
      response_due: Date;
      status: "generated" | "batched" | "returned";
      batch_id: string | null;
      returned_on: Date | null;
      return_reason: string | null;
      address_check:
        "not_checked" | "ok" | "moved" | "undeliverable" | "unavailable";
      address_check_provider: string | null;
      suggested_address: string | null;
      address_reviewed_by: string | null;
      address_reviewed_at: Date | null;
      address_review_note: string | null;
      created_by: string;
      created_at: Date;
      certified_tracking_number: string | null;
      return_receipt_on: Date | null;
    }>(this.db, "SELECT * FROM letters WHERE id=$1 AND agency_id=$2", [
      letterId,
      this.cfg.agencyId,
    ]);
    if (!l) throw new DomainError("not_found", "Letter not found", 404);
    await this.caseFor(p, l.case_id);
    if (l.status !== "generated")
      throw new DomainError(
        "wrong_state",
        "This letter is already in a batch",
        409,
      );
    if (
      !(l.address_check === "moved" || l.address_check === "undeliverable") ||
      l.address_reviewed_at
    )
      throw new DomainError(
        "wrong_state",
        "This letter has no address waiting for a decision",
        409,
      );
    let address = l.address!;
    if (b.decision === "use_corrected") {
      if (!l.suggested_address)
        throw new DomainError(
          "invalid",
          "There is no corrected address for this letter",
          400,
        );
      address = l.suggested_address;
    } else if (b.decision === "replace") {
      if (!b.address)
        throw new DomainError("invalid", "Type the new address", 400);
      address = b.address;
    } else if (!b.note)
      throw new DomainError(
        "invalid",
        "Say why the address on file is being kept",
        400,
      );
    await this.db.query(
      "UPDATE letters SET address=$2, address_reviewed_by=$3, address_reviewed_at=now(), address_review_note=$4 WHERE id=$1",
      [letterId, address, p.id, b.note ?? null],
    );
    await this.log(p, "letter.address.review", letterId, {
      decision: b.decision,
      check: l.address_check,
    });
    return { letterId, decision: b.decision };
  }

  // ---- mailed letters ----
  /** Letters that have gone out in a batch (newest first, at most 200), with their certified mail proof and any return. Only letters on cases the person may read. */
  async listMailed(p: Principal) {
    if (p.kind !== "human" || !this.policy.has(p, "letter:send"))
      return this.deny(
        p,
        "letter.mailed",
        "You do not have permission to see mailed letters. Ask your agency administrator.",
      );
    const rows = await q<{
      id: string;
      kind: string;
      language: string;
      sentOn: string;
      responseDue: string;
      status: "generated" | "batched" | "returned";
      returnedOn: string | null;
      returnReason: string | null;
      certifiedTrackingNumber: string | null;
      returnReceiptOn: string | null;
      caseId: string;
      reviewNo: string;
      reviewer_id: string | null;
      office: string;
      stage: number;
      cleared_by: string | null;
      reviewer_supervisor_id: string | null;
    }>(
      this.db,
      `SELECT l.id, l.kind, l.language, l.sent_on::text AS "sentOn", l.response_due::text AS "responseDue", l.status,
              l.returned_on::text AS "returnedOn", l.return_reason AS "returnReason",
              l.certified_tracking_number AS "certifiedTrackingNumber", l.return_receipt_on::text AS "returnReceiptOn",
              c.id AS "caseId", c.review_no AS "reviewNo", c.reviewer_id, c.office, c.stage, c.cleared_by, u.supervisor_id AS reviewer_supervisor_id
         FROM letters l JOIN cases c ON c.id=l.case_id LEFT JOIN users u ON u.id=c.reviewer_id
        WHERE l.agency_id=$1 AND l.status IN ('batched','returned')
        ORDER BY l.created_at DESC LIMIT 200`,
      [this.cfg.agencyId],
    );
    return rows
      .filter(
        (r) =>
          this.policy.canReadCase(p, {
            id: r.caseId,
            reviewer_id: r.reviewer_id,
            office: r.office,
            stage: r.stage,
            cleared_by: r.cleared_by,
            reviewer_supervisor_id: r.reviewer_supervisor_id,
          }).allow,
      )
      .map(
        ({
          reviewer_id: _a,
          office: _b,
          stage: _c,
          cleared_by: _d,
          reviewer_supervisor_id: _e,
          ...r
        }) => r,
      );
  }

  // ---- certified mail (7 CFR 275.12(g)(1)(ii)) ----
  /** Records the certified mail tracking number and, once it comes back, the date on the return receipt. Either one alone is accepted; a later call can add the other. */
  async recordCertifiedMail(
    p: Principal,
    letterId: string,
    input: { trackingNumber?: string; returnReceiptOn?: string },
  ) {
    if (p.kind !== "human" || !this.policy.has(p, "letter:send"))
      return this.deny(
        p,
        "letter.certified_mail",
        "You do not have permission to record certified mail. Ask your agency administrator.",
      );
    const b = z
      .object({
        trackingNumber: z
          .string()
          .trim()
          .regex(
            /^[A-Za-z0-9 -]{8,40}$/,
            "Enter the tracking number from the mail receipt",
          )
          .optional(),
        returnReceiptOn: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
      })
      .refine((v) => v.trackingNumber || v.returnReceiptOn, {
        message: "Give a tracking number, a return receipt date, or both",
      })
      .parse(input);
    const l = await one<{
      id: string;
      agency_id: string;
      case_id: string;
      template_id: string;
      kind: string;
      template_version: number;
      rendered: string;
      language: string;
      address: string | null;
      sent_on: Date;
      response_due: Date;
      status: "generated" | "batched" | "returned";
      batch_id: string | null;
      returned_on: Date | null;
      return_reason: string | null;
      address_check:
        "not_checked" | "ok" | "moved" | "undeliverable" | "unavailable";
      address_check_provider: string | null;
      suggested_address: string | null;
      address_reviewed_by: string | null;
      address_reviewed_at: Date | null;
      address_review_note: string | null;
      created_by: string;
      created_at: Date;
      certified_tracking_number: string | null;
      return_receipt_on: Date | null;
    }>(this.db, "SELECT * FROM letters WHERE id=$1 AND agency_id=$2", [
      letterId,
      this.cfg.agencyId,
    ]);
    if (!l) throw new DomainError("not_found", "Letter not found", 404);
    if (l.status !== "batched")
      throw new DomainError(
        "wrong_state",
        "Only a letter that has been mailed can have certified mail recorded",
        409,
      );
    if (b.returnReceiptOn && !(b.trackingNumber ?? l.certified_tracking_number))
      throw new DomainError(
        "tracking_number_needed",
        "Record the tracking number before the return receipt date",
        409,
      );
    if (b.returnReceiptOn && b.returnReceiptOn < ymd(l.sent_on))
      throw new DomainError(
        "receipt_before_mailing",
        "The return receipt date is before the letter was mailed",
        409,
      );
    await this.db.query(
      "UPDATE letters SET certified_tracking_number=COALESCE($2,certified_tracking_number), return_receipt_on=COALESCE($3,return_receipt_on) WHERE id=$1",
      [letterId, b.trackingNumber ?? null, b.returnReceiptOn ?? null],
    );
    await this.log(p, "letter.certified_mail", letterId, {
      trackingNumber: b.trackingNumber ?? null,
      returnReceiptOn: b.returnReceiptOn ?? null,
    });
  }

  // ---- returned mail (DE-4.6) ----
  async markReturned(
    p: Principal,
    letterId: string,
    input: { returnedOn: string; reason: string },
  ) {
    if (p.kind !== "human" || !this.policy.has(p, "letter:send"))
      return this.deny(
        p,
        "letter.returned",
        "You do not have permission to record returned mail. Ask your agency administrator.",
      );
    const b = z
      .object({
        returnedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        reason: z.string().trim().min(3).max(200),
      })
      .parse(input);
    const l = await one<{
      id: string;
      agency_id: string;
      case_id: string;
      template_id: string;
      kind: string;
      template_version: number;
      rendered: string;
      language: string;
      address: string | null;
      sent_on: Date;
      response_due: Date;
      status: "generated" | "batched" | "returned";
      batch_id: string | null;
      returned_on: Date | null;
      return_reason: string | null;
      address_check:
        "not_checked" | "ok" | "moved" | "undeliverable" | "unavailable";
      address_check_provider: string | null;
      suggested_address: string | null;
      address_reviewed_by: string | null;
      address_reviewed_at: Date | null;
      address_review_note: string | null;
      created_by: string;
      created_at: Date;
      certified_tracking_number: string | null;
      return_receipt_on: Date | null;
    }>(this.db, "SELECT * FROM letters WHERE id=$1 AND agency_id=$2", [
      letterId,
      this.cfg.agencyId,
    ]);
    if (!l) throw new DomainError("not_found", "Letter not found", 404);
    if (l.status !== "batched")
      throw new DomainError(
        "wrong_state",
        "Only a mailed letter can be marked returned",
        409,
      );
    await this.db.query(
      "UPDATE letters SET status='returned', returned_on=$2, return_reason=$3 WHERE id=$1",
      [letterId, b.returnedOn, b.reason],
    );
    await this.db.query(
      "INSERT INTO contacts (id,agency_id,case_id,kind,outcome,by_user) VALUES ($1,$2,$3,$4,$5,$6)",
      [
        randomUUID(),
        this.cfg.agencyId,
        l.case_id,
        "Letter returned",
        `${l.kind.replace(/_/g, " ")} returned ${b.returnedOn}: ${b.reason}`,
        p.id,
      ],
    );
    await this.log(p, "letter.returned", letterId, { reason: b.reason });
    // DE-4.6: tell the people who own the case, so the letter is re-sent or the client is reached another way.
    await this.alerts?.raise(
      "returned_mail",
      l.case_id,
      `a ${l.kind.replace("_", " ")} letter came back undelivered (${b.reason}). Check the address and contact the client another way.`,
    );
  }
}
