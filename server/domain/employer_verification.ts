// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Consent-based employer or payroll verification: a reviewer records the household member's consent (to use or to disclose, kept as separate consents), with the exact consent wording the person agreed to copied onto the record, drafts the request from the agency's own wording, logs that it was sent, and logs the answer. An answer with an amount is also kept as an employer-or-payroll verification on the income line. Nothing is sent from here.
 * @module domain/employer_verification
 * @see X-6.3; 26 CFR 301.7216-3; Rev. Proc. 2013-14 section 5.04(1) (settings/sources/irs-rev-proc-2013-14.txt)
 * @remarks
 * Data handled: the consenting person's name, the kind of consent (use or disclose), its purpose and recipient, how and when it was given and runs out, the consent wording agreed to, the employer's name, the request wording, and the amount the employer gave. Kept by case id as plain text; protection is case checks, the audit log and the database.
 * Access: case visibility to read; `doc:verify` as a person to record anything. Works only while the agency has turned on consent-based verification. A consent with no end date given ends one year after the date given. A request to an employer needs an active consent to disclose that has not run out and that names that employer. Denials are audited.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import type { Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import type { DocumentService } from "./documents/service.js";
import { sourcesDir, loadSourceManifest } from "../rules/sources.js";

export type ConsentKind = "use" | "disclose";
/** Manifest id of the stored Rev. Proc. 2013-14. */
const REV_PROC = "irs-rev-proc-2013-14";
let irsWording: Record<ConsentKind, string> | undefined;
/** The IRS mandatory statements of Rev. Proc. 2013-14 section 5.04(1), word for word from the stored copy in settings/sources: (a), both paragraphs, for a consent to disclose and (c) for a consent to use. The copy's digest is checked against the manifest first. Read once. */
export function irsConsentWording(): Record<ConsentKind, string> {
  if (irsWording) return irsWording;
  const doc = loadSourceManifest().find((d) => d.id === REV_PROC);
  if (!doc?.file)
    throw new Error(
      `${REV_PROC} is missing from settings/sources/manifest.json`,
    );
  const raw = readFileSync(join(sourcesDir(), doc.file));
  if ("sha256:" + createHash("sha256").update(raw).digest("hex") !== doc.sha256)
    throw new Error(`settings/sources/${doc.file} does not match its digest`);
  const paras = raw
    .toString("utf8")
    .split(/\r?\n\s*\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  const from = paras.findIndex((x) =>
    x.startsWith(".04 Requirements for every consent"),
  );
  const file = doc.file;
  // The statements are the paragraphs between one lettered heading of 5.04(1) and the next.
  const between = (head: string, next: string) => {
    const i = paras.findIndex((x, k) => k > from && x.startsWith(head));
    const j = paras.findIndex((x, k) => k > i && x.startsWith(next));
    if (from < 0 || i < 0 || j < 0 || j - i < 2)
      throw new Error(`${file}: section 5.04(1)${head} was not found`);
    return paras.slice(i + 1, j).join("\n\n");
  };
  irsWording = { disclose: between("(a)", "(b)"), use: between("(c)", "(d)") };
  return irsWording;
}
interface ConsentRow {
  id: string;
  agency_id: string;
  case_id: string;
  person_name: string;
  kind: ConsentKind;
  purpose: string;
  recipient: string | null;
  wording: string;
  method: "written" | "verbal" | "electronic";
  given_on: Date;
  expires_on: Date;
  status: "active" | "withdrawn";
  note: string | null;
  recorded_by: string;
  withdrawn_on: Date | null;
  withdrawn_by: string | null;
  created_at: Date;
}
/** Names compared ignoring case and extra spaces. */
const sameName = (a: string, b: string) => {
  const n = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  return n(a) === n(b);
};

const Ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Consent = z
  .object({
    personName: z.string().trim().min(2).max(120),
    kind: z.enum(["use", "disclose"]),
    purpose: z.string().trim().min(3).max(500),
    recipient: z.string().trim().min(2).max(200).optional(),
    method: z.enum(["written", "verbal", "electronic"]),
    givenOn: Ymd,
    expiresOn: Ymd.optional(),
    note: z.string().trim().max(500).optional(),
  })
  .strict();
const Withdraw = z.object({ note: z.string().trim().min(3).max(500) }).strict();
const Draft = z
  .object({
    incomeId: z.string().min(1),
    consentId: z.string().min(1),
    employerName: z.string().trim().min(2).max(120),
  })
  .strict();
const Request = z
  .object({
    incomeId: z.string().min(1),
    consentId: z.string().min(1),
    employerName: z.string().trim().min(2).max(120),
    channel: z.enum(["mail", "email", "portal", "phone"]),
    sentOn: Ymd,
    letterBody: z.string().max(8000).optional(),
  })
  .strict();
const Response = z
  .object({
    answeredOn: Ymd,
    noAnswer: z.boolean().default(false),
    amountCents: z.number().int().min(0).max(100_000_000).optional(),
    note: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine(
    (b) => !b.noAnswer || b.amountCents === null || b.amountCents === undefined,
    "A request with no answer cannot have an amount",
  );
const ymd = (v: unknown) =>
  (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);

export class EmployerVerificationService {
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private docs: DocumentService,
    private today: () => string,
  ) {}
  private get t() {
    return this.cfg.agencyId;
  }
  private async need(
    p: Principal,
    caseId: string,
    action: string,
    write: boolean,
  ) {
    if (
      write &&
      !(p.kind === "human" && this.docs.policy.has(p, "doc:verify"))
    ) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action,
        resourceType: "employer_verification",
        outcome: "deny",
        detail: { reason: "requires doc:verify as a person" },
      });
      throw new DomainError(
        "forbidden",
        "You do not have permission to do this (doc:verify)",
        403,
      );
    }
    await this.docs.caseFor(p, caseId, action);
  }
  private async settings() {
    return one<{
      offered: boolean;
      wording: string;
      use_wording: string;
      disclose_wording: string;
    }>(
      this.db,
      "SELECT consent_verification_offered AS offered, consent_letter_wording AS wording, consent_use_wording AS use_wording, consent_disclose_wording AS disclose_wording FROM income_settings WHERE agency_id=$1",
      [this.t],
    );
  }
  /** The consent wording for each kind: the agency's own text, or the IRS mandatory statements when the agency has set none. */
  private consentWording(
    s: { use_wording: string; disclose_wording: string } | null | undefined,
  ): Record<ConsentKind, string> {
    const irs = irsConsentWording();
    return {
      use: s?.use_wording?.trim() ? s.use_wording : irs.use,
      disclose: s?.disclose_wording?.trim() ? s.disclose_wording : irs.disclose,
    };
  }
  private async offered() {
    if (!(await this.settings())?.offered)
      throw new DomainError(
        "not_offered",
        "Your agency has not turned on consent-based employer verification. An agency administrator turns it on under Document checks.",
        409,
      );
  }
  /** An employer request needs a consent to disclose that is active, has not run out and names that employer (26 CFR 301.7216-3(c)(1): a consent to use does not allow a disclosure). */
  private async activeConsent(
    caseId: string,
    consentId: string,
    employerName: string,
  ) {
    const c = await one<ConsentRow>(
      this.db,
      "SELECT * FROM income_consents WHERE id=$1 AND agency_id=$2 AND case_id=$3",
      [consentId, this.t, caseId],
    );
    if (!c)
      throw new DomainError("not_found", "Consent not found on this case", 404);
    if (c.status !== "active")
      throw new DomainError(
        "no_consent",
        "That consent was withdrawn. Record a new consent before asking the employer.",
        409,
      );
    if (ymd(c.expires_on) < this.today())
      throw new DomainError(
        "no_consent",
        "That consent has run out. Record a new consent before asking the employer.",
        409,
      );
    if (c.kind !== "disclose")
      throw new DomainError(
        "no_consent",
        "That consent only lets the agency use the information. Asking an employer gives information out, so record a consent to disclose that names the employer, then choose it here.",
        409,
      );
    if (!sameName(c.recipient ?? "", employerName))
      throw new DomainError(
        "no_consent",
        `That consent lets the agency give information to ${c.recipient ?? ""}, not to ${employerName.trim()}. Record a consent to disclose that names ${employerName.trim()}, then choose it here.`,
        409,
      );
    return c;
  }

  async forCase(p: Principal, caseId: string) {
    await this.need(p, caseId, "employer.read", false);
    const consents = await q<ConsentRow>(
      this.db,
      "SELECT * FROM income_consents WHERE agency_id=$1 AND case_id=$2 ORDER BY created_at",
      [this.t, caseId],
    );
    const reqs = await q<{
      id: string;
      agency_id: string;
      case_id: string;
      income_id: string;
      consent_id: string;
      employer_name: string;
      channel: "mail" | "email" | "portal" | "phone";
      letter_body: string | null;
      sent_on: Date;
      status: "sent" | "answered" | "no_answer";
      answered_on: Date | null;
      response_amount_cents: number | null;
      response_note: string | null;
      recorded_by: string;
      answered_by: string | null;
      created_at: Date;
      income_label: string;
    }>(
      this.db,
      "SELECT r.*, s.label AS income_label FROM employer_requests r JOIN income_sources s ON s.id=r.income_id WHERE r.agency_id=$1 AND r.case_id=$2 ORDER BY r.created_at",
      [this.t, caseId],
    );
    const s = await this.settings();
    return {
      offered: !!s?.offered,
      wordingSet: !!s?.wording?.trim(),
      consentWording: this.consentWording(s),
      consents: consents.map((c) => ({
        id: c.id,
        personName: c.person_name,
        kind: c.kind,
        purpose: c.purpose,
        recipient: c.recipient,
        wording: c.wording,
        method: c.method,
        givenOn: ymd(c.given_on),
        expiresOn: ymd(c.expires_on),
        status: c.status,
        expired: ymd(c.expires_on) < this.today(),
        note: c.note,
        withdrawnOn: c.withdrawn_on ? ymd(c.withdrawn_on) : null,
      })),
      requests: reqs.map((r) => ({
        id: r.id,
        incomeId: r.income_id,
        incomeLabel: r.income_label,
        consentId: r.consent_id,
        employerName: r.employer_name,
        channel: r.channel,
        sentOn: ymd(r.sent_on),
        status: r.status,
        answeredOn: r.answered_on ? ymd(r.answered_on) : null,
        responseAmountCents:
          r.response_amount_cents === null ||
          r.response_amount_cents === undefined
            ? null
            : Number(r.response_amount_cents),
        responseNote: r.response_note,
      })),
    };
  }
  async recordConsent(p: Principal, caseId: string, input: unknown) {
    await this.need(p, caseId, "employer.consent", true);
    await this.offered();
    const b = Consent.parse(input);
    if (b.givenOn > this.today())
      throw new DomainError(
        "invalid",
        "The date consent was given cannot be in the future",
        422,
      );
    if (b.expiresOn && b.expiresOn <= b.givenOn)
      throw new DomainError(
        "invalid",
        "The date consent runs out must be after the date it was given. Enter a later date, or leave it empty.",
        422,
      );
    if (b.kind === "disclose" && !b.recipient)
      throw new DomainError(
        "invalid",
        "Write who will get the information. A consent to disclose must name the recipient.",
        422,
      );
    if (b.kind === "use" && b.recipient)
      throw new DomainError(
        "invalid",
        "A consent to use has no recipient. Leave the recipient empty, or choose a consent to disclose if the information goes to someone else.",
        422,
      );
    // The wording the person agreed to is copied onto the record, so a later change to the setting does not change it.
    // With no end date given, the consent ends one year after the date given (Rev. Proc. 2013-14 s.5.04(1); 26 CFR 301.7216-3(b)(5)); Postgres date + interval '1 year' gives the date one year on (29 February goes to 28 February).
    const wording = this.consentWording(await this.settings())[b.kind];
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO income_consents (id,agency_id,case_id,person_name,kind,purpose,recipient,wording,method,given_on,expires_on,note,recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::date,COALESCE($11::date, ($10::date + interval '1 year')::date),$12,$13)",
      [
        id,
        this.t,
        caseId,
        b.personName,
        b.kind,
        b.purpose,
        b.recipient ?? null,
        wording,
        b.method,
        b.givenOn,
        b.expiresOn ?? null,
        b.note ?? null,
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "employer.consent",
      resourceType: "income_consent",
      resourceId: id,
      outcome: "success",
      detail: { caseId, kind: b.kind, method: b.method, givenOn: b.givenOn },
    });
    return { id };
  }
  async withdrawConsent(
    p: Principal,
    caseId: string,
    consentId: string,
    input: unknown,
  ) {
    await this.need(p, caseId, "employer.consent.withdraw", true);
    const b = Withdraw.parse(input);
    const r = await one<{ id: string }>(
      this.db,
      "UPDATE income_consents SET status='withdrawn', withdrawn_on=$4, withdrawn_by=$5, note=COALESCE(note || ' | ', '') || $6 WHERE id=$1 AND agency_id=$2 AND case_id=$3 AND status='active' RETURNING id",
      [consentId, this.t, caseId, this.today(), p.id, "Withdrawn: " + b.note],
    );
    if (!r)
      throw new DomainError(
        "not_found",
        "No active consent with that id on this case",
        404,
      );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "employer.consent.withdraw",
      resourceType: "income_consent",
      resourceId: consentId,
      outcome: "success",
      detail: { caseId },
    });
  }
  /** The agency's request wording with the names filled in. The wording is the agency's; if it is empty there is nothing to draft from. Nothing is sent. */
  async draftLetter(p: Principal, caseId: string, input: unknown) {
    await this.need(p, caseId, "employer.draft", true);
    await this.offered();
    const b = Draft.parse(input);
    const wording: string = (await this.settings())?.wording ?? "";
    if (!wording.trim())
      throw new DomainError(
        "wording_missing",
        "Enter the employer request wording under Document checks first. No wording is built in.",
        409,
      );
    const c = await this.activeConsent(caseId, b.consentId, b.employerName);
    const line = await one<{ label: string }>(
      this.db,
      "SELECT label FROM income_sources WHERE id=$1 AND agency_id=$2 AND case_id=$3",
      [b.incomeId, this.t, caseId],
    );
    if (!line)
      throw new DomainError(
        "not_found",
        "Income line not found on this case",
        404,
      );
    const fill: Record<string, string> = {
      employer: b.employerName,
      person: c.person_name,
      income: line.label,
      date: this.today(),
      consent_date: ymd(c.given_on),
    };
    return {
      body: wording.replace(
        /\{(employer|person|income|date|consent_date)\}/g,
        (_, k: string) => fill[k],
      ),
    };
  }
  async logRequest(p: Principal, caseId: string, input: unknown) {
    await this.need(p, caseId, "employer.request", true);
    await this.offered();
    const b = Request.parse(input);
    await this.activeConsent(caseId, b.consentId, b.employerName);
    if (
      !(await one<{ x: number }>(
        this.db,
        "SELECT 1 AS x FROM income_sources WHERE id=$1 AND agency_id=$2 AND case_id=$3",
        [b.incomeId, this.t, caseId],
      ))
    )
      throw new DomainError(
        "not_found",
        "Income line not found on this case",
        404,
      );
    if (b.sentOn > this.today())
      throw new DomainError(
        "invalid",
        "The date sent cannot be in the future",
        422,
      );
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO employer_requests (id,agency_id,case_id,income_id,consent_id,employer_name,channel,letter_body,sent_on,recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
      [
        id,
        this.t,
        caseId,
        b.incomeId,
        b.consentId,
        b.employerName,
        b.channel,
        b.letterBody ?? null,
        b.sentOn,
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "employer.request",
      resourceType: "employer_request",
      resourceId: id,
      outcome: "success",
      detail: { caseId, channel: b.channel, sentOn: b.sentOn },
    });
    return { id };
  }
  /** Log the employer's answer. An answer with an amount is also kept as an employer-or-payroll verification, so it feeds the income flags. */
  async recordResponse(
    p: Principal,
    caseId: string,
    requestId: string,
    input: unknown,
  ) {
    await this.need(p, caseId, "employer.response", true);
    const b = Response.parse(input);
    if (b.answeredOn > this.today())
      throw new DomainError(
        "invalid",
        "The date of the answer cannot be in the future",
        422,
      );
    const r = await one<{
      id: string;
      agency_id: string;
      case_id: string;
      income_id: string;
      consent_id: string;
      employer_name: string;
      channel: "mail" | "email" | "portal" | "phone";
      letter_body: string | null;
      sent_on: Date;
      status: "sent" | "answered" | "no_answer";
      answered_on: Date | null;
      response_amount_cents: number | null;
      response_note: string | null;
      recorded_by: string;
      answered_by: string | null;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM employer_requests WHERE id=$1 AND agency_id=$2 AND case_id=$3",
      [requestId, this.t, caseId],
    );
    if (!r)
      throw new DomainError("not_found", "Request not found on this case", 404);
    if (r.status !== "sent")
      throw new DomainError(
        "already_answered",
        "This request already has an answer logged",
        409,
      );
    if (
      !b.noAnswer &&
      (b.amountCents === null || b.amountCents === undefined) &&
      !b.note
    )
      throw new DomainError(
        "invalid",
        "Enter the amount the employer gave, a note, or mark that there was no answer",
        422,
      );
    await this.db.transaction(async (tx) => {
      await tx.query(
        "UPDATE employer_requests SET status=$2, answered_on=$3, response_amount_cents=$4, response_note=$5, answered_by=$6 WHERE id=$1",
        [
          requestId,
          b.noAnswer ? "no_answer" : "answered",
          b.answeredOn,
          b.amountCents ?? null,
          b.note ?? null,
          p.id,
        ],
      );
      if (!b.noAnswer && b.amountCents !== null && b.amountCents !== undefined)
        await tx.query(
          "INSERT INTO income_verifications (id,agency_id,income_id,method,verified_on,matched_amount_cents,note,recorded_by) VALUES ($1,$2,$3,'employer_payroll',$4,$5,$6,$7)",
          [
            randomUUID(),
            this.t,
            r.income_id,
            b.answeredOn,
            b.amountCents,
            "From the employer request to " + r.employer_name,
            p.id,
          ],
        );
    });
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "employer.response",
      resourceType: "employer_request",
      resourceId: requestId,
      outcome: "success",
      detail: {
        caseId,
        noAnswer: b.noAnswer,
        hasAmount: b.amountCents !== null && b.amountCents !== undefined,
      },
    });
  }
}
