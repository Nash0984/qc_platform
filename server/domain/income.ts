// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Income verification review: a case's income lines (typed by a reviewer or read from the eligibility extract), how each was verified, when, and against which document standard, with flags for a line that is unverified, out of date, in conflict with a data match, or resting on the household's own statement where the agency does not allow that.
 * @module domain/income
 * @see X-6.1; X-6.2; X-6.5; Rev. Proc. 2013-14 section 5.04(1) (settings/sources/irs-rev-proc-2013-14.txt)
 * @remarks
 * Data handled: income labels and monthly amounts in cents, verification method, date and notes, links to case documents; extract amounts come from the case's own extract record, found by the keyed digest of the case number. Settings also hold the agency's consent wording for a consent to use and a consent to disclose (no personal data); empty means the IRS mandatory statements of Rev. Proc. 2013-14 section 5.04(1), which the settings read also returns.
 * Access: case visibility to read; `doc:verify` as a person to add a line, import from the extract or record a verification; `doc:requirements:approve` as a person to change the agency's income settings, including the consent wording and the IRS and SSA switch (off until the agency gives a reason). Flags are advice and change no finding. Denials are audited.
 */
import { usd } from "./lines.js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import type { Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import type { DocumentService } from "./documents/service.js";
import { caseKeyOf } from "../iee/mapping.js";
import { irsConsentWording } from "./employer_verification.js";

export const METHODS = [
  "document",
  "employer_payroll",
  "data_match",
  "collateral_contact",
  "client_statement",
] as const;
export const METHOD_LABEL: Record<(typeof METHODS)[number], string> = {
  document: "Document",
  employer_payroll: "Employer or payroll data",
  data_match: "Data match",
  collateral_contact: "Collateral contact",
  client_statement: "Household statement",
};
const Ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Line = z
  .object({
    label: z.string().trim().min(2).max(120),
    kind: z.enum(["earned", "unearned"]),
    amountCents: z.number().int().min(0).max(100_000_000),
    dataSource: z.enum(["case", "irs", "ssa"]).default("case"),
  })
  .strict();
const Verify = z
  .object({
    method: z.enum(METHODS),
    verifiedOn: Ymd,
    requirementCode: z.string().max(60).optional(),
    documentId: z.string().uuid().optional(),
    matchedAmountCents: z.number().int().min(0).max(100_000_000).optional(),
    note: z.string().trim().max(500).optional(),
  })
  .strict();
const Settings = z
  .object({
    selfAttestationAllowed: z.boolean(),
    defaultWindowDays: z.number().int().min(1).max(3660).nullable(),
    conflictToleranceCents: z.number().int().min(0).max(1_000_000),
    consentVerificationOffered: z.boolean().default(false),
    consentLetterWording: z.string().trim().max(6000).default(""),
    consentUseWording: z.string().trim().max(6000).default(""),
    consentDiscloseWording: z.string().trim().max(6000).default(""),
    wageThresholdCents: z
      .number()
      .int()
      .min(0)
      .max(10_000_000)
      .nullable()
      .default(null),
  })
  .strict();
const Restricted = z
  .object({
    allowed: z.boolean(),
    reason: z
      .string()
      .trim()
      .min(10, "Say why, in at least 10 characters")
      .max(500),
  })
  .strict();
const days = (a: string, b: string) =>
  Math.round(
    (Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86_400_000,
  );
const ymd = (v: unknown) =>
  (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);

export class IncomeService {
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private docs: DocumentService,
    private today: () => string,
    private caseKey: () => string,
  ) {}
  private get t() {
    return this.cfg.agencyId;
  }
  private async need(
    p: Principal,
    perm: string,
    action: string,
  ): Promise<void> {
    if (p.kind === "human" && this.docs.policy.has(p, perm)) return;
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "income",
      outcome: "deny",
      detail: { reason: `requires ${perm} as a person` },
    });
    throw new DomainError(
      "forbidden",
      `You do not have permission to do this (${perm})`,
      403,
    );
  }

  async settings(p: Principal) {
    // Whoever may change the settings may also read them.
    if (!(
      p.kind === "human" && this.docs.policy.has(p, "doc:requirements:approve")
    ))
      await this.need(p, "doc:verify", "income.settings.read");
    const s = await one<{
      agency_id: string;
      self_attestation_allowed: boolean;
      default_window_days: number | null;
      conflict_tolerance_cents: number;
      consent_verification_offered: boolean;
      consent_letter_wording: string;
      consent_use_wording: string;
      consent_disclose_wording: string;
      wage_threshold_cents: number | null;
      restricted_income_allowed: boolean;
      restricted_income_reason: string | null;
      restricted_income_changed_by: string | null;
      restricted_income_changed_at: Date | null;
      updated_by: string | null;
      updated_at: Date;
    }>(this.db, "SELECT * FROM income_settings WHERE agency_id=$1", [this.t]);
    return {
      selfAttestationAllowed: s?.self_attestation_allowed ?? true,
      defaultWindowDays: s?.default_window_days ?? null,
      conflictToleranceCents: s?.conflict_tolerance_cents ?? 0,
      consentVerificationOffered: s?.consent_verification_offered ?? false,
      consentLetterWording: s?.consent_letter_wording ?? "",
      consentUseWording: s?.consent_use_wording ?? "",
      consentDiscloseWording: s?.consent_disclose_wording ?? "",
      /** Used when the wording above is empty. */
      consentWordingDefaults: irsConsentWording(),
      wageThresholdCents: s?.wage_threshold_cents ?? null,
      restrictedIncomeAllowed: s?.restricted_income_allowed ?? false,
      restrictedIncomeReason: s?.restricted_income_reason ?? null,
      restrictedIncomeChangedAt: s?.restricted_income_changed_at ?? null,
    };
  }
  /** X-6.5: IRS or SSA income may be loaded or entered only while the State has confirmed the section S-4 handling rules here. Used by every path that takes such income. */
  async restrictedAllowed(): Promise<boolean> {
    return !!(
      await one<{ a: boolean }>(
        this.db,
        "SELECT restricted_income_allowed AS a FROM income_settings WHERE agency_id=$1",
        [this.t],
      )
    )?.a;
  }
  async setRestricted(p: Principal, input: unknown) {
    await this.need(p, "doc:requirements:approve", "income.restricted.write");
    const b = Restricted.parse(input);
    const notify = await this.db.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO income_settings (agency_id,restricted_income_allowed,restricted_income_reason,restricted_income_changed_by,restricted_income_changed_at,updated_by) VALUES ($1,$2,$3,$4,now(),$4) ON CONFLICT (agency_id) DO UPDATE SET restricted_income_allowed=$2, restricted_income_reason=$3, restricted_income_changed_by=$4, restricted_income_changed_at=now(), updated_by=$4, updated_at=now()",
        [this.t, b.allowed, b.reason, p.id],
      );
      return this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "income.restricted.write",
        resourceType: "income_settings",
        outcome: "success",
        detail: { allowed: b.allowed, reason: b.reason },
      });
    });
    notify();
  }
  async setSettings(p: Principal, input: unknown) {
    await this.need(p, "doc:requirements:approve", "income.settings.write");
    const s = Settings.parse(input);
    const notify = await this.db.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO income_settings (agency_id,self_attestation_allowed,default_window_days,conflict_tolerance_cents,consent_verification_offered,consent_letter_wording,wage_threshold_cents,updated_by,consent_use_wording,consent_disclose_wording) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (agency_id) DO UPDATE SET self_attestation_allowed=$2, default_window_days=$3, conflict_tolerance_cents=$4, consent_verification_offered=$5, consent_letter_wording=$6, wage_threshold_cents=$7, updated_by=$8, consent_use_wording=$9, consent_disclose_wording=$10, updated_at=now()",
        [
          this.t,
          s.selfAttestationAllowed,
          s.defaultWindowDays,
          s.conflictToleranceCents,
          s.consentVerificationOffered,
          s.consentLetterWording,
          s.wageThresholdCents,
          p.id,
          s.consentUseWording,
          s.consentDiscloseWording,
        ],
      );
      return this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "income.settings.write",
        resourceType: "income_settings",
        outcome: "success",
        detail: s,
      });
    });
    notify();
  }

  async add(p: Principal, caseId: string, input: unknown) {
    await this.need(p, "doc:verify", "income.add");
    await this.docs.caseFor(p, caseId, "income.add");
    const b = Line.parse(input);
    const id = randomUUID();
    if (b.dataSource !== "case" && !(await this.restrictedAllowed()))
      throw new DomainError(
        "restricted_off",
        "Income from the IRS or SSA cannot be entered until your agency confirms how that data is handled. An agency administrator turns this on under Document checks.",
        409,
      );
    try {
      await this.db.query(
        "INSERT INTO income_sources (id,agency_id,case_id,label,kind,amount_cents,origin,data_source,created_by) VALUES ($1,$2,$3,$4,$5,$6,'reviewer',$7,$8)",
        [
          id,
          this.t,
          caseId,
          b.label,
          b.kind,
          b.amountCents,
          b.dataSource,
          p.id,
        ],
      );
    } catch (e) {
      if (e instanceof Error && /unique/i.test(e.message))
        throw new DomainError(
          "duplicate",
          "This case already has an income line with that name",
          409,
        );
      throw e;
    }
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "income.add",
      resourceType: "income_source",
      resourceId: id,
      outcome: "success",
      detail: { caseId, kind: b.kind },
    });
    return { id };
  }
  /** The extract carries two totals, earned and unearned, so those become two lines. Amounts the extract did not supply are skipped. */
  async importFromExtract(p: Principal, caseId: string) {
    await this.need(p, "doc:verify", "income.import");
    await this.docs.caseFor(p, caseId, "income.import");
    const c = (await one<{ case_number: string }>(
      this.db,
      "SELECT case_number FROM cases WHERE id=$1 AND agency_id=$2",
      [caseId, this.t],
    ))!;
    const row = await one<{ canonical: string }>(
      this.db,
      "SELECT ic.canonical FROM iee_cases ic JOIN iee_extracts e ON e.id=ic.extract_id WHERE ic.agency_id=$1 AND ic.case_key=$2 ORDER BY e.loaded_at DESC LIMIT 1",
      [this.t, caseKeyOf(this.caseKey(), String(c.case_number).trim())],
    );
    if (!row)
      throw new DomainError(
        "not_found",
        "This case is not in any loaded eligibility extract",
        404,
      );
    const rec = JSON.parse(row.canonical);
    let imported = 0;
    for (const [field, label, kind] of [
      ["earnedCents", "Earned income (from extract)", "earned"],
      ["unearnedCents", "Unearned income (from extract)", "unearned"],
    ] as const) {
      const f = rec[field];
      if (!f?.ok) continue;
      const r = await this.db.query(
        "INSERT INTO income_sources (id,agency_id,case_id,label,kind,amount_cents,origin,created_by) VALUES ($1,$2,$3,$4,$5,$6,'extract',$7) ON CONFLICT (case_id,label) DO NOTHING RETURNING id",
        [randomUUID(), this.t, caseId, label, kind, f.value, p.id],
      );
      imported += r.rows.length;
    }
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "income.import",
      resourceType: "income_source",
      outcome: "success",
      detail: { caseId, imported },
    });
    return { imported };
  }

  async verify(p: Principal, caseId: string, incomeId: string, input: unknown) {
    await this.need(p, "doc:verify", "income.verify");
    await this.docs.caseFor(p, caseId, "income.verify");
    const b = Verify.parse(input);
    const line = await one<{ id: string }>(
      this.db,
      "SELECT id FROM income_sources WHERE id=$1 AND agency_id=$2 AND case_id=$3",
      [incomeId, this.t, caseId],
    );
    if (!line)
      throw new DomainError(
        "not_found",
        "Income line not found on this case",
        404,
      );
    if (b.verifiedOn > this.today())
      throw new DomainError(
        "invalid",
        "The verification date cannot be in the future",
        422,
      );
    const req = b.requirementCode
      ? await one<{ code: string; accepted_types: string[] }>(
          this.db,
          "SELECT code, accepted_types FROM document_requirements WHERE agency_id=$1 AND code=$2 AND status='approved' AND kind='income'",
          [this.t, b.requirementCode],
        )
      : null;
    if (b.requirementCode && !req)
      throw new DomainError(
        "not_found",
        "No approved income standard with that code",
        404,
      );
    if (b.method === "document" && !b.documentId)
      throw new DomainError("invalid", "Choose the document", 422);
    if (
      b.method === "data_match" &&
      (b.matchedAmountCents === null || b.matchedAmountCents === undefined)
    )
      throw new DomainError(
        "invalid",
        "Enter the amount the data match showed",
        422,
      );
    const id = randomUUID();
    await this.db.transaction(async (tx) => {
      if (b.documentId) {
        if (!b.documentId)
          throw new DomainError("invalid", "Choose the document", 422);
        const d = await one<{
          doc_type: string;
          state:
            | "received"
            | "under_review"
            | "accepted"
            | "rejected"
            | "superseded"
            | "disposed";
        }>(
          tx,
          "SELECT doc_type,state FROM case_documents WHERE id=$1 AND agency_id=$2 AND case_id=$3 AND mailroom_withdrawn_at IS NULL FOR UPDATE",
          [b.documentId, this.t, caseId],
        );
        if (!d || d.state === "disposed")
          throw new DomainError(
            "not_found",
            "Document not found on this case",
            404,
          );
        if (req && !req.accepted_types.includes(d.doc_type))
          throw new DomainError(
            "wrong_type",
            "That kind of document does not meet this standard",
            422,
          );
      }
      await tx.query(
        "INSERT INTO income_verifications (id,agency_id,income_id,method,verified_on,requirement_code,document_id,matched_amount_cents,note,recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [
          id,
          this.t,
          incomeId,
          b.method,
          b.verifiedOn,
          b.requirementCode ?? null,
          b.documentId ?? null,
          b.matchedAmountCents ?? null,
          b.note ?? null,
          p.id,
        ],
      );
    });
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "income.verify",
      resourceType: "income_source",
      resourceId: incomeId,
      outcome: "success",
      detail: {
        caseId,
        method: b.method,
        verifiedOn: b.verifiedOn,
        requirement: b.requirementCode ?? null,
      },
    });
    return { id };
  }

  /** Each line with its latest verification, the standard it meets and its flags. `rulesInForceOn` lets a test day be chosen. */
  async list(p: Principal, caseId: string, rulesInForceOnInput?: string) {
    await this.docs.caseFor(p, caseId, "income.read");
    const rulesInForceOn = rulesInForceOnInput
      ? Ymd.parse(rulesInForceOnInput)
      : this.today();
    const s = await one<{
      agency_id: string;
      self_attestation_allowed: boolean;
      default_window_days: number | null;
      conflict_tolerance_cents: number;
      consent_verification_offered: boolean;
      consent_letter_wording: string;
      consent_use_wording: string;
      consent_disclose_wording: string;
      wage_threshold_cents: number | null;
      restricted_income_allowed: boolean;
      restricted_income_reason: string | null;
      restricted_income_changed_by: string | null;
      restricted_income_changed_at: Date | null;
      updated_by: string | null;
      updated_at: Date;
    }>(this.db, "SELECT * FROM income_settings WHERE agency_id=$1", [this.t]);
    const allowSelf = s?.self_attestation_allowed ?? true;
    const defWindow: number | null = s?.default_window_days ?? null;
    const tol: number = s?.conflict_tolerance_cents ?? 0;
    const lines = await q<{
      id: string;
      agency_id: string;
      case_id: string;
      label: string;
      kind: "earned" | "unearned";
      amount_cents: number;
      origin: "reviewer" | "extract";
      data_source: "case" | "irs" | "ssa";
      created_by: string;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM income_sources WHERE agency_id=$1 AND case_id=$2 ORDER BY created_at",
      [this.t, caseId],
    );
    const out = [];
    for (const l of lines) {
      const vs = await q<{
        id: string;
        agency_id: string;
        income_id: string;
        method:
          | "document"
          | "employer_payroll"
          | "data_match"
          | "collateral_contact"
          | "client_statement";
        verified_on: Date;
        requirement_code: string | null;
        document_id: string | null;
        matched_amount_cents: number | null;
        note: string | null;
        recorded_by: string;
        recorded_at: Date;
        standard: string | null;
        max_age_days: number | null;
      }>(
        this.db,
        `SELECT v.*,r.title AS standard,r.max_age_days
         FROM income_verifications v LEFT JOIN document_requirements r ON r.agency_id=v.agency_id AND r.code=v.requirement_code
         LEFT JOIN case_documents d ON d.id=v.document_id AND d.agency_id=v.agency_id
         WHERE v.income_id=$1 AND d.mailroom_withdrawn_at IS NULL
         ORDER BY v.recorded_at DESC,v.verified_on DESC`,
        [l.id],
      );
      const last = vs[0];
      const flags: { code: string; reason: string }[] = [];
      if (!last)
        flags.push({
          code: "unverified",
          reason: "No verification has been recorded for this income.",
        });
      else {
        const window = last.max_age_days ?? defWindow;
        const age = days(ymd(last.verified_on), rulesInForceOn);
        if (window && age > window)
          flags.push({
            code: "out_of_date",
            reason: `The last verification is ${age} days old. The limit is ${window} days.`,
          });
        if (last.method === "client_statement" && !allowSelf)
          flags.push({
            code: "self_statement",
            reason:
              "This income rests on the household’s own statement, which the agency does not accept as verification.",
          });
      }
      const match = vs.find(
        (v) =>
          (v.method === "data_match" || v.method === "employer_payroll") &&
          v.matched_amount_cents !== null &&
          v.matched_amount_cents !== undefined,
      );
      if (
        match &&
        Math.abs(Number(match.matched_amount_cents) - Number(l.amount_cents)) >
          tol
      )
        flags.push({
          code: "conflict",
          reason: `${match.method === "data_match" ? "A data match" : "The employer"} showed ${usd(Number(match.matched_amount_cents))}, but the case has ${usd(Number(l.amount_cents))}.`,
        });
      out.push({
        id: l.id,
        label: l.label,
        kind: l.kind,
        amountCents: Number(l.amount_cents),
        origin: l.origin,
        dataSource: l.data_source,
        verification: last
          ? {
              method: last.method,
              methodLabel: METHOD_LABEL[last.method],
              verifiedOn: ymd(last.verified_on),
              standardCode: last.requirement_code,
              standard: last.standard ?? null,
              documentId: last.document_id,
              note: last.note,
            }
          : null,
        history: vs.length,
        flags,
      });
    }
    return { rulesInForceOn, lines: out };
  }
}
