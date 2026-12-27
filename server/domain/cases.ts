// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Runs sampled case intake, review, supervisory clearance, frozen results, transmittals, reopening and QC analytics. Saves the reviewer's FNS-380-1 household schedule (item 11 and sections 3 to 5) on an active case and carries it, with the disposition, into the case record preview. When the agency turns on the optional second-party review, it makes the draw as a case enters Determination, holds a chosen case at the reporting stage until its review is recorded, applies the changes that review records after the Determination checks and the evaluator and Z3 agreement run again, and refuses to let the second-party reviewer clear the case.
 * @module domain/cases
 * @see Handbook 310 ss.130, 154.6, 332, 621.3, 622, 1231, 1350.2; 7 CFR 275.11(c)(1), 275.12(d)(2), 275.12(f), 275.12(g), 275.13(e); FNS-245 item 10(a); FNS-380-1 items 7, 8, 11 and 20 to 61; REP-18.
 * @remarks
 * Data handled: household name, address, income and expenses; staff references; case findings and frozen reporting answers; the FNS-380-1 household schedule (relationship to the head of household, sex, race, age, employment, income, resources, citizenship status and deductions of each member by person number only, with no name, SSN, date of birth or address). FNS-245 edits and household schedule edits are audited by field name, without copying their values into the log. Files and cleared inputs are hashed.
 * Access: `intake:write` to receive cases; `case:assign` to assign; `case:move_stage` for exceptional moves; `case:amend:unit` to amend; `case:clear` or `case:return` for supervisory decisions; the second-party review itself needs `case:second_party_review` and is checked in its own service; `hitl:queue:unit` for the unit queue; `case:reopen` with HG-3 and SOD-8 to reopen. Agency scope and per-case policy govern reads and writes (`case:read:grade` is read-only). `transmit:create` or `case:read:all` to read transmittals; HG-2, HG-3 and HG-5 for decisions; `finding:read:own` or `finding:read:team` for released findings.
 */
import { randomUUID, createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import type { Db, Queryable } from "../db/client.js";
import { one, q } from "../db/client.js";
import { type AgencyConfig, rolesFor } from "../config.js";
import type { Audit } from "../audit/chain.js";
import type { Principal, CaseRef } from "../policy/permissions.js";
import { Policy } from "../policy/permissions.js";
import {
  variance,
  calcFacts,
  CALC_TARGETS,
  daysInSampleMonth,
  decide,
  EngineMismatch,
  type Decided,
  type Inputs,
  type RuleContext,
  type Variance,
} from "./calc.js";
import { FactsNeeded, SolverFailed } from "../rules/solve.js";
import { proveResult } from "../rules/smt.js";
import { eligibilitySchema } from "./eligibility.js";
import {
  advisoryGap,
  calculateEligibility,
  calculateProgramRules,
  programRuleFactsSchema,
  eligibilityDigest,
  eligibilityInputs,
  replayEligibility,
  type EligibilityAdvice,
  type EligibilityVerification,
  type ProgramRuleFacts,
} from "./case_eligibility.js";
import { QcRules, unsignedWeakRules } from "./qc_rules.js";
import { lineLabels, usd } from "./lines.js";
import { daysLate, disposalDeadline, diffDays, todayYmd } from "./deadlines.js";
import { fiscalYearOf, monthsOfFiscalYear } from "./sampling.js";
import { ExclusionSchema, findingProblems, type Finding } from "./findings.js";
import {
  AGENCY_C,
  CLIENT_C,
  DISP,
  DISP_COMPLETE,
  DISP_INCOMPLETE,
  DISP_NOT_SUBJECT,
  EXCLUDED_CAUSE,
  dispositionCodes,
} from "./codes.js";
import { workerFlags } from "./case_flags.js";
import {
  MAX_HOUSEHOLD_SIZE,
  ScheduleSchema,
  schedulePreview,
  sectionsSkipped,
  type Schedule,
} from "./fns380_schedule.js";
import {
  NegativeReviewSchema,
  negativeFinding,
  type NegativeReview,
} from "./negative_review.js";
import {
  Fns245ReportSchema,
  fns245Problems,
  reportableFns245,
} from "./fns245_reporting.js";
import type { Fns245Report } from "../../shared/fns245_fields.js";
import {
  buildUpload,
  validateExport,
  type ExportCase,
} from "../export/snapqcs.js";
import {
  buildNegativeUpload,
  validateNegativeExport,
  type NegativeExportCase,
} from "../export/snapqcs_negative.js";

import { DomainError } from "./errors.js";
import type { FieldChange } from "./rule_changes.js";
import { kindAt, stageMarks, type StageMarks } from "./stages.js";
import { secondPartyDecision } from "./second_party_selection.js";
import { currentWageFact } from "./documents/evidence_rules.js";
import { proposalDigest } from "./rule_changes.js";
export { DomainError };

export interface CaseData {
  ruleFacts?: ProgramRuleFacts;
  face: {
    head: string;
    hh: number;
    program: string;
    participation: string;
    address?: string;
    ebtLastUsed?: string;
    decisionFrozen?: boolean;
    frozenNote?: string;
  };
  ew: Inputs;
  sq: Inputs;
  /** Set only by the assigned reviewer applying a separate human evidence decision. */
  wageEvidenceReviewId?: string;
  /** The QC figures that still hold the agency figure copied in at intake. The reviewer enters or confirms each one; until then the case shows no result, cannot accept the computation and cannot leave Determination. Left out on older cases and negative cases. */
  sqCopied?: QcFigureKey[];
  /** The allotment the State authorized for the sample month, from the master issuance file (7 CFR 275.10(a); Handbook 310 s.231-232): the full amount before any recoupment,
   *  claim collection or returned benefits, with `restoredCents` the restored or retroactive part included in it, which QC excludes (7 CFR 275.12(e)). Whole cents. */
  authorized?: {
    cents: number;
    restoredCents: number;
    source: "intake" | "reviewer";
    note?: string;
  };
  /** The reviewer's FNS-245 findings on a negative case (items H, J, K, L, M), Handbook 310 s.1350.4. */
  negativeReview?: NegativeReview;
  fns245?: Fns245Report;
  /** The reviewer's FNS-380-1 household schedule on an active case: item 11 of section 1 and sections 3 to 5 (Handbook 310 s.1350; FNS-380-1 items 11 and 20 to 67). Left out until the reviewer enters it. The reviewer decides every code; nothing is filled in from the case figures. */
  schedule?: Schedule;
  /** Comparison II inputs: the reviewer's verified budget-month circumstances, excluding variances as appropriate (Handbook 310 s.622.1). Needed only when Comparison I exceeds the threshold. */
  cmp2?: Inputs;
  tasks: {
    k: string;
    label: string;
    st: "Open" | "Scheduled" | "Done" | "N/A";
    due?: string;
    req: boolean;
  }[];
  docs: {
    elem: number;
    label: string;
    st: "Filed" | "Missing" | "Requested";
  }[];
  results: Record<string, 1 | 2 | 3>;
  findings: Finding[];
  narrE: string;
  narrF: string;
  compReviewed: boolean;
  negDone: boolean;
  history: { at: string; by: string; text: string }[];
  returnComment?: string;
}

/** The QC figures the reviewer must enter or confirm, with the label the computation table shows. */
const QC_FIGURE_LABEL = {
  hh: "Household size",
  earned: "Gross earned income",
  unearned: "Gross unearned income",
  medical: "Medical expenses",
  depcare: "Dependent care",
  child: "Child support paid",
  rent: "Rent or mortgage",
  util: "Utilities",
  ed: "Elderly or disabled member",
  cat: "Categorically eligible",
  homeless: "Homeless",
} as const;
type QcFigureKey = keyof typeof QC_FIGURE_LABEL;
const QC_FIGURE_KEYS = Object.keys(QC_FIGURE_LABEL) as QcFigureKey[];

/** Whole cents. */
const cents = z.number().int().nonnegative();
/** The rule record of 7 CFR 275.12(d)(2)(v), information from an appropriate Federal source. */
const FEDERAL_SOURCE_RULE = "qc.variance_excl.federal_source_info";
const INPUTS_SCHEMA = z.object({
  hh: z.number().int().min(1).max(MAX_HOUSEHOLD_SIZE),
  ed: z.boolean(),
  cat: z.boolean(),
  earned: cents,
  unearned: cents,
  medical: cents,
  depcare: cents,
  child: cents,
  rent: cents,
  util: cents,
  homeless: z.boolean(),
  homelessActual: z.boolean().optional(),
  initial: z.boolean().optional(),
  applicationDay: z.number().int().min(1).max(31).optional(),
  elig: eligibilitySchema.optional(),
  /** Facts that decide which utility standard applies (7 CFR 273.9(d)(6)); read by the utility check. */
  uf: z
    .object({
      heatCool: z.boolean(),
      energyAssistance: z.boolean(),
      otherUtility: z.boolean(),
      phone: z.boolean(),
      region: z
        .string()
        .max(40)
        .regex(/^[a-z0-9_]+$/)
        .optional(),
    })
    .strict()
    .optional(),
});
const PATCH_SCHEMA = z
  .object({
    ruleFacts: programRuleFactsSchema,
    tasks: z.array(
      z.object({
        k: z.string(),
        label: z.string(),
        st: z.enum(["Open", "Scheduled", "Done", "N/A"]),
        due: z.string().optional(),
        req: z.boolean(),
      }),
    ),
    docs: z.array(
      z.object({
        elem: z.number().int(),
        label: z.string(),
        st: z.enum(["Filed", "Missing", "Requested"]),
      }),
    ),
    results: z.record(
      z.string(),
      z.union([z.literal(1), z.literal(2), z.literal(3)]),
    ),
    findings: z.array(
      z.object({
        elem: z.number().int(),
        nature: z.number().int(),
        cause: z.number().int(),
        finding: z.union([z.literal(2), z.literal(3), z.literal(4)]),
        amount: cents,
        discovery: z.number().int(),
        verified: z.number().int(),
        occurrence: z.number().int(),
        note: z.string().optional(),
        exclusion: ExclusionSchema.optional(),
      }),
    ),
    narrE: z.string().max(20000),
    narrF: z.string().max(20000),
    compReviewed: z.boolean(),
    negDone: z.boolean(),
    negativeReview: NegativeReviewSchema,
    fns245: Fns245ReportSchema,
    schedule: ScheduleSchema,
    sq: INPUTS_SCHEMA,
    sqCopied: z.array(
      z.enum(QC_FIGURE_KEYS as [QcFigureKey, ...QcFigureKey[]]),
    ),
    cmp2: INPUTS_SCHEMA,
    authorized: z
      .object({
        cents,
        restoredCents: cents,
        source: z.literal("reviewer"),
        note: z.string().max(300).optional(),
      })
      .strict()
      .refine((a) => a.restoredCents <= a.cents, {
        message:
          "The restored or retroactive part cannot be more than the authorized amount",
      }),
  })
  .partial()
  .strict();

const WORK_FIELDS = [
  "ruleFacts",
  "tasks",
  "docs",
  "results",
  "findings",
  "narrE",
  "narrF",
  "compReviewed",
  "negDone",
  "negativeReview",
  "fns245",
  "schedule",
  "sq",
  "sqCopied",
  "cmp2",
  "authorized",
] as const;

/** What the case history says for each saved field, in words a reviewer uses. */
const FIELD_LABEL: Record<(typeof WORK_FIELDS)[number], string> = {
  ruleFacts: "program rule facts and units",
  tasks: "to-do list",
  docs: "document list",
  results: "element results",
  findings: "findings",
  narrE: "case narrative",
  narrF: "worksheet narrative",
  compReviewed: "computation review",
  negDone: "negative case check",
  negativeReview: "negative review findings",
  fns245: "current FNS-245 reporting answers",
  schedule: "household schedule (FNS-380-1 sections 1, 3, 4 and 5)",
  sq: "QC figures",
  sqCopied: "confirmed QC figures",
  cmp2: "Comparison II figures",
  authorized: "authorized allotment",
};
/** The case history word for the disposition, which is a column, not part of the work record. */
const DISPOSITION_LABEL = "disposition";

/** Only the work fields and the disposition can be edited through a case update. */
function checkPatchKeys(keys: string[]) {
  for (const k of keys)
    if (!(WORK_FIELDS as readonly string[]).includes(k) && k !== "disposition")
      throw new DomainError("bad_field", `Field ${k} cannot be edited`, 400);
}

/** The required review tasks keep their keys, labels and required flags; only status and date change. */
function checkTasksUnchanged(
  cur: CaseData["tasks"],
  next: { k: string; label: string; req: boolean }[],
) {
  const same =
    next.length === cur.length &&
    cur.every(
      (t, i) =>
        next[i].k === t.k && next[i].label === t.label && next[i].req === t.req,
    );
  if (!same)
    throw new DomainError(
      "bad_value",
      "The required review tasks cannot be added, removed or changed; update their status or date only",
      400,
    );
}

/** The QC figures still copied after a save. A figure the save changes counts as entered; a figure the save drops from `sqCopied` counts as confirmed. A figure once entered or confirmed cannot be marked copied again. */
function copiedAfter(
  cur: CaseData,
  next: { sq?: Inputs; sqCopied?: QcFigureKey[] },
): QcFigureKey[] {
  const before = cur.sqCopied ?? [];
  if (next.sqCopied?.some((k) => !before.includes(k)))
    throw new DomainError(
      "bad_value",
      "A QC figure you entered or confirmed cannot be marked as copied again. Change the figure instead.",
      400,
    );
  const kept = next.sqCopied ?? before;
  const sq = next.sq;
  return sq ? kept.filter((k) => sq[k] === cur.sq[k]) : kept;
}

/** The plain list of copied QC figures, for messages. */
const copiedWords = (keys: QcFigureKey[]) =>
  keys.map((k) => QC_FIGURE_LABEL[k]).join(", ");

/** 7 CFR 275.12(g) and 275.13(e): each sampled case is coded complete, not complete or not subject to review, on Form FNS-380-1 (item 7) for an active case and on Form FNS-245 (item N) for a negative case. */
function dispositionItem(s: CaseShape): { ok: boolean; text: string } {
  const d = dispositionCodes(s.case_type);
  return s.disposition
    ? {
        ok: true,
        text: `Disposition recorded (${d.form}): ${s.disposition} ${d.codes[s.disposition]}`,
      }
    : {
        ok: false,
        text: `Record the disposition of the review (${d.form}): ${d.words}`,
      };
}

function negativeItems(s: CaseShape): { ok: boolean; text: string }[] {
  if (!s.disposition) return [];
  const problems = fns245Problems(s.data.fns245, s.disposition);
  if (!s.local_agency_code)
    problems.push("Record the three-digit local agency code (FNS-245 item 3).");
  return problems.length
    ? problems.map((text) => ({ ok: false, text }))
    : [{ ok: true, text: "Current FNS-245 reporting answers recorded" }];
}

/** File assembly stage checks: both narratives written and no verification document marked Missing. A document marked Requested is not counted as filed. */
function fileAssemblyItems(d: CaseData): { ok: boolean; text: string }[] {
  const miss = d.docs.filter((x) => x.st === "Missing").length;
  const asked = d.docs.filter((x) => x.st === "Requested").length;
  return [
    { ok: wc(d.narrE) > 0, text: "Case narrative written" },
    { ok: wc(d.narrF) > 0, text: "Worksheet narrative written" },
    {
      ok: miss === 0,
      text: miss
        ? `Mark each verification item Filed or Requested: ${miss} still marked Missing`
        : asked
          ? `Verification items checked: ${d.docs.length - asked} filed, ${asked} requested and not yet received`
          : "Verification documents filed by element number",
    },
  ];
}

const fieldLabel = (k: string) =>
  k === "disposition"
    ? DISPOSITION_LABEL
    : FIELD_LABEL[k as keyof typeof FIELD_LABEL];

/** The authorized allotment QC measures against: the authorized amount less its restored or retroactive part (7 CFR 275.12(e)). Undefined when not recorded. */
export const authorizedNet = (
  d: Pick<CaseData, "authorized">,
): number | undefined =>
  d.authorized ? d.authorized.cents - d.authorized.restoredCents : undefined;

const wc = (t: string) => (t || "").trim().split(/\s+/).filter(Boolean).length;

/** Money is whole cents everywhere. Screen text turns cents into dollars in `usd` (server/domain/lines.ts); the SNAP-QCS export takes whole dollars, and this is where it gets them. */
const wholeDollars = (c: number) => Math.round(c / 100);
/** JSON with sorted keys, so the same inputs always hash the same. */
const stableJson = (v: unknown): string =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(
          Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : x,
  );

const ymd = (v: unknown): string =>
  v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);

/** A case row plus the supervisor and grade of its reviewer (null when unassigned), which decide who is in a supervisor's unit and who reads by grade (DQ-1). */
/** The columns of a Federal upload file that its approval reads. */
interface TransmittalRow {
  case_ids: string;
  case_type: "Active" | "Negative";
  review_count: number;
  file_hash: string;
  status: "drafted" | "approved" | "released" | "withdrawn";
}
interface CaseTableRow {
  id: string;
  agency_id: string;
  review_no: string;
  case_number: string;
  household_id: string | null;
  client_id: string | null;
  case_type: "Active" | "Negative";
  sample_month: string;
  office: string;
  local_agency_code: string | null;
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
  /** FNS-380-1 item 7 code, null until the reviewer records it (7 CFR 275.12(g)). */
  disposition: string | null;
}
type CaseRow = CaseTableRow & {
  reviewer_supervisor_id: string | null;
  reviewer_grade: string | null;
  /** The display name of the supervisor who cleared the case. */
  cleared_by_name: string | null;
};
/** A case row with the stored JSON parsed and the dates as plain days. */
type CaseShape = Omit<CaseTableRow, "data" | "due_date" | "assigned_date"> & {
  data: CaseData;
  due_date: string;
  assigned_date: string | null;
};
function negativeExportCase(s: CaseShape): NegativeExportCase {
  return {
    reviewNo: s.review_no,
    caseNumber: s.case_number,
    lac: s.local_agency_code!,
    sampleMonth: s.sample_month,
    disposition: s.disposition!,
    report: reportableFns245(s.data.fns245!, s.disposition!),
  };
}

const currentNegativeFinding = (s: CaseShape): "valid" | "invalid" =>
  s.data.fns245?.finding === "1" ? "valid" : "invalid";

/** The result frozen when a case was cleared. */
interface FrozenResult {
  case_id: string;
  round: number;
  agency_id: string;
  item8: number;
  allotment_cents: number;
  error_amount_cents: number;
  below_tier: boolean;
  item71: number | null;
  input_hash: string;
  rule_trace: string;
  rule_set_hash: string;
  frozen_by: string;
  frozen_at: Date;
}
const CASE_WITH_SUPERVISOR =
  "SELECT c.*, u.supervisor_id AS reviewer_supervisor_id, u.grade AS reviewer_grade, cu.display_name AS cleared_by_name FROM cases c LEFT JOIN users u ON u.id = c.reviewer_id LEFT JOIN users cu ON cu.id = c.cleared_by";

/** Passed by callers that only read, so a grade read (DQ-1) counts for them. */
const REVIEW = { review: true } as const;

/** The latest frozen round of a case, per result table (fixed SQL text, no table name from input). */
const LAST_FROZEN_SQL = {
  case_results:
    "SELECT round, frozen_at FROM case_results WHERE case_id=$1 ORDER BY round DESC LIMIT 1",
  negative_case_results:
    "SELECT round, frozen_at FROM negative_case_results WHERE case_id=$1 ORDER BY round DESC LIMIT 1",
} as const;

/** Which findings leave their variance out of the error, and under which exclusion: the part of the findings Comparison II depends on (Handbook 310 s.622). */
const excludedKey = (findings: Finding[]): string =>
  stableJson(
    findings.flatMap((f, i) => (f.exclusion ? [[i, f.exclusion.rule]] : [])),
  );

/** SHA-256 of what a case is cleared with: for an active case its two budgets, the Comparison II budget, the authorized allotment, its findings with each recorded exclusion, and the sample month; for a negative case its FNS-245 findings and the sample month.
 *  Clearing stores it (case_results.input_hash, negative_case_results.input_hash) and release recomputes it from the case as it is now (REP-18). */
const frozenInputHash = (s: CaseShape, saveExcluded = false): string => {
  if (s.case_type === "Negative") {
    const nr = s.data.negativeReview ?? {};
    if (s.data.fns245 && s.disposition)
      return createHash("sha256")
        .update(
          stableJson({
            report: negativeExportCase(s),
            saveExclusion: nr.saveExclusion ?? null,
            saveExcluded,
            notCompleteReason: nr.notCompleteReason ?? null,
          }),
        )
        .digest("hex");
    const findings = {
      disposition: s.disposition,
      ...(s.disposition === DISP_COMPLETE
        ? { ...nr, finding: negativeFinding(nr, saveExcluded) }
        : {}),
      ...(s.disposition === DISP_INCOMPLETE
        ? { notCompleteReason: nr.notCompleteReason ?? null }
        : {}),
    };
    return createHash("sha256")
      .update(stableJson({ findings, month: s.sample_month }))
      .digest("hex");
  }
  return activeInputHash(s, true);
};

/** The active-case input hash. `withFindings` false is the form clearing stored before the hash covered the findings (commit 73bbca2). */
const activeInputHash = (s: CaseShape, withFindings: boolean): string =>
  createHash("sha256")
    .update(
      stableJson({
        ew: s.data.ew,
        sq: s.data.sq,
        ...(s.data.wageEvidenceReviewId
          ? { wageEvidenceReviewId: s.data.wageEvidenceReviewId }
          : {}),
        cmp2: s.data.cmp2 ?? null,
        authorized: s.data.authorized ?? null,
        // The findings and the facts of each recorded exclusion decide which variances count (7 CFR 275.12(d)(2)).
        ...(withFindings ? { findings: s.data.findings } : {}),
        month: s.sample_month,
      }),
    )
    .digest("hex");

/**
 * Whether a stored input hash still matches the case. The two active-case forms hash different inputs, so a stored digest equals the current form only if it was
 * made in that form: a result frozen before the hash covered the findings is checked as it was then, and one frozen after must also match its findings.
 */
const frozenMatches = (
  stored: string | undefined,
  s: CaseShape,
  saveExcluded: boolean,
): boolean =>
  stored === frozenInputHash(s, saveExcluded) ||
  (s.case_type === "Active" && stored === activeInputHash(s, false));

export class CaseService {
  readonly policy: Policy;
  private marks: StageMarks;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    readonly qc: QcRules,
  ) {
    this.policy = new Policy(cfg);
    this.marks = stageMarks(cfg);
  }
  /** Rules in force for a case: its sample month decides which benefit tables and thresholds apply. */
  private ctx(sampleMonth: string) {
    return this.qc.context(sampleMonth);
  }
  /** A result that depends on a threshold FNA has not published cannot be recorded or frozen. */
  private requireTolerance(V: { over: boolean | null }, sampleMonth: string) {
    if (V.over === null) this.qc.toleranceCents(sampleMonth); // throws tolerance_not_published with the user-facing message
  }

  private async deny(
    p: Principal | null,
    action: string,
    rid: string | undefined,
    reason: string,
    rule?: string,
  ): Promise<never> {
    await this.audit.append({
      actorId: p?.id,
      actorRoles: p?.roles,
      action,
      resourceType: "case",
      resourceId: rid,
      outcome: "deny",
      detail: { reason, rule },
    });
    throw new DomainError("forbidden", reason, 403);
  }
  private ref(row: CaseRow): CaseRef {
    return {
      id: row.id,
      reviewer_id: row.reviewer_id,
      office: row.office,
      stage: row.stage,
      cleared_by: row.cleared_by,
      reviewer_supervisor_id: row.reviewer_supervisor_id,
      reviewer_grade: row.reviewer_grade,
      transmitted_at: row.transmitted_at,
    };
  }
  private async row(id: string, db: Queryable = this.db, lock = false) {
    const r = await one<CaseRow>(
      db,
      `${CASE_WITH_SUPERVISOR} WHERE c.id=$1 AND c.agency_id=$2${lock ? " FOR UPDATE OF c" : ""}`,
      [id, this.cfg.agencyId],
    );
    if (!r) throw new DomainError("not_found", "Case not found", 404);
    return r;
  }
  private shape(r: CaseTableRow): CaseShape {
    const data: CaseData = JSON.parse(r.data);
    return {
      ...r,
      due_date: ymd(r.due_date),
      assigned_date: r.assigned_date ? ymd(r.assigned_date) : null,
      data,
    };
  }
  /** The work log with the name of each person who made a change, so the history can say who. A person no longer on file reads as null. */
  private async historyWithNames(
    history: CaseData["history"],
  ): Promise<(CaseData["history"][number] & { byName: string | null })[]> {
    const ids = [
      ...new Set(history.map((h) => h.by).filter((b) => b !== "system")),
    ];
    const names = new Map(
      ids.length
        ? (
            await q<{ id: string; display_name: string }>(
              this.db,
              "SELECT id, display_name FROM users WHERE agency_id=$1 AND id = ANY($2::text[])",
              [this.cfg.agencyId, ids],
            )
          ).map((u) => [u.id, u.display_name] as const)
        : [],
    );
    return history.map((h) => ({ ...h, byName: names.get(h.by) ?? null }));
  }
  private hist(d: CaseData, p: Principal | null, text: string) {
    d.history.push({
      at: new Date().toISOString(),
      by: p?.id ?? "system",
      text,
    });
  }
  private stageName(i: number) {
    return this.cfg.workflow.stages[i] ?? `Stage ${i}`;
  }
  private sinks = new Set<{
    agencyId: string;
    p: Principal;
    fn: (e: {
      caseId: string;
      stage: number;
      stageName: string;
      at: string;
    }) => void;
  }>();
  /** Live board: be told when a case changes stage or assignment. Only the case id and stage go out; each listener is checked against its own tenant and access to that case. */
  subscribe(
    p: Principal,
    fn: (e: {
      caseId: string;
      stage: number;
      stageName: string;
      at: string;
    }) => void,
  ): () => void {
    if (p.kind !== "human")
      throw new DomainError("forbidden", "Sign in as a person", 403);
    const s = { agencyId: this.cfg.agencyId, p, fn };
    this.sinks.add(s);
    return () => {
      this.sinks.delete(s);
    };
  }
  async notify(caseId: string) {
    if (!this.sinks.size) return;
    const agencyId = this.cfg.agencyId;
    const r = await one<CaseRow>(
      this.db,
      `${CASE_WITH_SUPERVISOR} WHERE c.id=$1 AND c.agency_id=$2`,
      [caseId, agencyId],
    );
    if (!r) return;
    for (const s of this.sinks) {
      if (s.agencyId !== agencyId) continue;
      try {
        if (this.policy.canReadCase(s.p, this.ref(r), REVIEW).allow)
          s.fn({
            caseId,
            stage: r.stage,
            stageName: this.stageName(r.stage),
            at: new Date().toISOString(),
          });
      } catch {
        /* a closed connection removes itself */
      }
    }
  }
  /** The board: each visible case with its household head name, its stage, how long it has been there, and days left to the disposal deadline. */
  async board(p: Principal) {
    const rows = await q<CaseRow>(
      this.db,
      `${CASE_WITH_SUPERVISOR} WHERE c.agency_id=$1 ORDER BY c.due_date`,
      [this.cfg.agencyId],
    );
    const today = todayYmd(this.cfg.accountManagement.workHours.timeZone);
    const out = rows
      .filter((r) => this.policy.canReadCase(p, this.ref(r), REVIEW).allow)
      .map((r) => ({
        id: r.id,
        reviewNo: r.review_no,
        head:
          (typeof r.data === "string" ? JSON.parse(r.data) : r.data)?.face
            ?.head ?? "",
        office: r.office,
        stage: r.stage,
        stageName: this.stageName(r.stage),
        enteredStageAt: r.stage_entered_at,
        hoursInStage: Math.round(
          (Date.now() - new Date(r.stage_entered_at).getTime()) / 36e5,
        ),
        due: ymd(r.due_date),
        daysLeft: diffDays(ymd(r.due_date), today),
        reviewerId: r.reviewer_id,
        version: r.version,
      }));
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "case.board",
      outcome: "success",
      detail: { count: out.length },
    });
    return { stages: this.cfg.workflow.stages, cases: out };
  }
  private async event(
    p: Principal | null,
    caseId: string,
    kind: "stage" | "assignment",
    from: string | null,
    to: string,
    how: "normal" | "skip" | "return" | "system" = "normal",
    reason?: string,
  ) {
    await this.eventIn(this.db, p, caseId, kind, from, to, how, reason);
    await this.notify(caseId);
  }
  /** Writes one case event through `db` (a transaction when the caller holds one). The caller sends the change notice after it commits. */
  private async eventIn(
    db: Queryable,
    p: Principal | null,
    caseId: string,
    kind: "stage" | "assignment",
    from: string | null,
    to: string,
    how: "normal" | "skip" | "return" | "system" = "normal",
    reason?: string,
  ) {
    await db.query(
      "INSERT INTO case_events (agency_id,case_id,kind,from_value,to_value,how,reason,by_user) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        this.cfg.agencyId,
        caseId,
        kind,
        from,
        to,
        how,
        reason ?? null,
        p?.id ?? "system",
      ],
    );
  }
  /** Case history: stage changes, assignments and Regional Office outcomes (kind "regional_office", to = the outcome), each with from, to, how, reason, who and when. */
  async events(p: Principal, id: string) {
    const r = await this.row(id);
    const dec = this.policy.canReadCase(p, this.ref(r), REVIEW);
    if (!dec.allow) return this.deny(p, "case.events", id, dec.reason);
    return q<{
      kind: "stage" | "assignment" | "regional_office" | "second_party_review";
      from: string | null;
      to: string;
      how: "normal" | "skip" | "return" | "system" | "reopen";
      reason: string | null;
      by: string;
      byName: string | null;
      at: Date;
    }>(
      this.db,
      'SELECT e.kind, e.from_value AS "from", e.to_value AS "to", e.how, e.reason, e.by_user AS "by", u.display_name AS "byName", e.at FROM case_events e LEFT JOIN users u ON u.id=e.by_user WHERE e.case_id=$1 AND e.agency_id=$2 ORDER BY e.id',
      [id, this.cfg.agencyId],
    );
  }
  /** Writes the case and returns its new version. With `version`, refuses (409) when the stored version differs. */
  private async save(
    id: string,
    d: CaseData,
    set: Record<string, unknown> = {},
    version?: number,
    db: Queryable = this.db,
  ): Promise<number> {
    const cols = Object.keys(set);
    const vals = Object.values(set);
    const sql = `UPDATE cases SET data=$1, version=version+1${cols.map((c, i) => `, ${c}=$${i + 3}`).join("")} WHERE id=$2${version !== undefined ? ` AND version=${version}` : ""} RETURNING version`;
    const r = await q(db, sql, [JSON.stringify(d), id, ...vals]);
    if (!r.length)
      throw new DomainError(
        "conflict",
        "This case was changed by someone else. Reload and try again.",
        409,
      );
    return (r[0] as { version: number }).version;
  }

  // ---------- intake (sidecar adapters / extracts) ----------
  async intake(
    p: Principal,
    c: {
      reviewNo: string;
      caseNumber: string;
      type: "Active" | "Negative";
      sampleMonth: string;
      office: string;
      localAgencyCode?: string | null;
      ewRef?: string | null;
      face: CaseData["face"];
      ew: Inputs;
      authorized?: { cents: number; restoredCents?: number };
    },
  ) {
    if (!this.policy.has(p, "intake:write"))
      return this.deny(p, "case.intake", undefined, "no intake permission");
    const issues = this.intakeIssues(c);
    if (!/^\d{6}$/.test(c.reviewNo))
      issues.push("Review number must be six digits");
    if (issues.length) {
      await this.audit.append({
        actorId: p.id,
        action: "case.intake",
        outcome: "failure",
        detail: { issues, reviewNo: c.reviewNo },
      });
      throw new DomainError("invalid_case", issues.join("; "), 422);
    }
    const listed = await this.checkSampleList(p, c);
    // 7 CFR 275.11(c)(1): a case drawn again is reviewed again. Each review number is its own case; nothing here looks for or joins an earlier review of the same case number.
    const reselection = this.qc.reselectionRule(c.sampleMonth);
    const id = await this.create(
      p,
      c,
      "qc",
      "Case received from the eligibility system extract",
    );
    if (listed)
      await this.db.query(
        "UPDATE sample_list SET case_id=$2 WHERE agency_id=$1 AND review_no=$3",
        [this.cfg.agencyId, id, c.reviewNo],
      );
    await this.event(
      p,
      id,
      "stage",
      null,
      this.stageName(0),
      "system",
      "Case received from the sample list",
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "case.intake",
      resourceType: "case",
      resourceId: id,
      outcome: "success",
      detail: { reviewNo: c.reviewNo, ruleId: reselection.ruleId },
    });
    return id;
  }

  /** X-2.1: a QA review is a case of kind "qa". It runs through the same stages and rules as a QC case but is never in the sample list, QC totals, exports or transmittals. */
  async intakeQa(
    p: Principal,
    c: {
      reviewNo: string;
      caseNumber: string;
      type: "Active" | "Negative";
      sampleMonth: string;
      office: string;
      face: CaseData["face"];
      ew: Inputs;
    },
  ) {
    if (!this.policy.has(p, "case:assign"))
      return this.deny(
        p,
        "case.intake_qa",
        undefined,
        "only supervisors start QA reviews",
      );
    const issues = this.intakeIssues(c);
    if (issues.length)
      throw new DomainError("invalid_case", issues.join("; "), 422);
    const id = await this.create(
      p,
      c,
      "qa",
      "QA review started from the pre-sample draw",
    );
    await this.event(
      p,
      id,
      "stage",
      null,
      this.stageName(0),
      "system",
      "QA review started",
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "case.intake_qa",
      resourceType: "case",
      resourceId: id,
      outcome: "success",
      detail: { reviewNo: c.reviewNo },
    });
    return id;
  }

  private intakeIssues(c: {
    type: string;
    sampleMonth: string;
    ew: Inputs;
    authorized?: { cents: number; restoredCents?: number };
  }): string[] {
    const issues: string[] = [];
    if (c.type !== "Active" && c.type !== "Negative")
      issues.push("Case type must be Active or Negative");
    if (!/^\d{4}-\d{2}$/.test(c.sampleMonth))
      issues.push("Sample month must be YYYY-MM");
    if (!(c.ew.hh >= 1)) issues.push("Household size is missing");
    if (
      c.authorized &&
      (!Number.isInteger(c.authorized.cents) ||
        c.authorized.cents < 0 ||
        (c.authorized.restoredCents ?? 0) < 0 ||
        (c.authorized.restoredCents ?? 0) > c.authorized.cents)
    )
      issues.push(
        "The authorized allotment must be whole cents, and its restored or retroactive part cannot be more than it",
      );
    return issues;
  }

  /** Builds the case record and tasks for either kind and inserts it. */
  private async create(
    p: Principal,
    c: {
      reviewNo: string;
      caseNumber: string;
      type: "Active" | "Negative";
      sampleMonth: string;
      office: string;
      localAgencyCode?: string | null;
      ewRef?: string | null;
      face: CaseData["face"];
      ew: Inputs;
      authorized?: { cents: number; restoredCents?: number };
    },
    kind: "qc" | "qa",
    received: string,
  ): Promise<string> {
    const due = disposalDeadline(
      c.sampleMonth,
      this.qc.dispositionDays(c.sampleMonth),
    );
    const id = randomUUID();
    const d: CaseData = {
      face: c.face,
      ew: c.ew,
      sq: { ...c.ew },
      ...(c.type === "Active" ? { sqCopied: [...QC_FIGURE_KEYS] } : {}),
      ...(c.authorized
        ? {
            authorized: {
              cents: c.authorized.cents,
              restoredCents: c.authorized.restoredCents ?? 0,
              source: "intake" as const,
            },
          }
        : {}),
      tasks: [],
      docs: [],
      results: {},
      findings: [],
      narrE: "",
      narrF: "",
      compReviewed: false,
      negDone: false,
      history: [],
    };
    d.tasks = [
      {
        k: "cert",
        label: "Review certification and benefit history",
        st: "Open",
        req: true,
      },
      { k: "int", label: "Client interview", st: "Open", req: true },
      ...(c.ew.earned > 0
        ? [
            {
              k: "emp",
              label: "Employer contact: verify gross wages and hours",
              st: "Open" as const,
              req: true,
            },
          ]
        : []),
      ...(c.ew.rent + c.ew.util > 0
        ? [
            {
              k: "ll",
              label: "Verify rent and utilities",
              st: "Open" as const,
              req: true,
            },
          ]
        : []),
    ];
    d.docs = [
      { elem: 150, label: "Household composition", st: "Missing" },
      ...(c.ew.earned > 0
        ? [{ elem: 311, label: "Wage verification", st: "Missing" as const }]
        : []),
      ...(c.ew.rent + c.ew.util > 0
        ? [{ elem: 363, label: "Shelter verification", st: "Missing" as const }]
        : []),
    ];
    this.hist(d, p, received);
    // X-20.1: the State's household and client identifiers come from the sample list row and are stored exactly as supplied.
    const ids =
      kind === "qc"
        ? await one<{ household_id: string | null; client_id: string | null }>(
            this.db,
            "SELECT household_id, client_id FROM sample_list WHERE agency_id=$1 AND review_no=$2 AND case_number=$3",
            [this.cfg.agencyId, c.reviewNo, c.caseNumber],
          )
        : null;
    try {
      await this.db.query(
        "INSERT INTO cases (id, agency_id, review_no, case_number, household_id, client_id, case_type, sample_month, office, stage, due_date, data, ew_ref, kind, local_agency_code) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,0,$10,$11,$12,$13,$14)",
        [
          id,
          this.cfg.agencyId,
          c.reviewNo,
          c.caseNumber,
          ids?.household_id ?? null,
          ids?.client_id ?? null,
          c.type,
          c.sampleMonth,
          c.office,
          due,
          JSON.stringify(d),
          c.ewRef ?? null,
          kind,
          c.localAgencyCode ?? null,
        ],
      );
    } catch (e) {
      if (e instanceof Error && /unique/i.test(e.message))
        throw new DomainError(
          "duplicate",
          "A case with this review number already exists",
          409,
        );
      throw e;
    }
    return id;
  }

  /** DE-1.7: when a sample list is loaded for the month (or the State requires one), a case must be on it. Returns true when it matched a list row. */
  private async checkSampleList(
    p: Principal,
    c: {
      reviewNo: string;
      caseNumber: string;
      type: string;
      sampleMonth: string;
    },
  ): Promise<boolean> {
    const have = await one<{ n: string }>(
      this.db,
      "SELECT count(*) AS n FROM sample_list WHERE agency_id=$1 AND sample_month=$2 AND case_type=$3",
      [this.cfg.agencyId, c.sampleMonth, c.type],
    );
    if (Number(have?.n ?? 0) === 0) {
      if (!this.cfg.sampling?.requireSampleList) return false;
      await this.audit.append({
        actorId: p.id,
        action: "case.intake",
        outcome: "failure",
        detail: { reviewNo: c.reviewNo, issue: "no sample list loaded" },
      });
      throw new DomainError(
        "no_sample_list",
        `No ${c.type} sample list is loaded for ${c.sampleMonth}, and this State requires one before cases are received.`,
        422,
      );
    }
    const hit = await one<{ case_id: string | null }>(
      this.db,
      "SELECT case_id FROM sample_list WHERE agency_id=$1 AND review_no=$2 AND case_number=$3 AND sample_month=$4 AND case_type=$5",
      [this.cfg.agencyId, c.reviewNo, c.caseNumber, c.sampleMonth, c.type],
    );
    if (!hit) {
      await this.audit.append({
        actorId: p.id,
        action: "case.intake",
        outcome: "failure",
        detail: { reviewNo: c.reviewNo, issue: "not on the sample list" },
      });
      throw new DomainError(
        "not_on_sample_list",
        "This record is not on the sample list for that month and type",
        422,
      );
    }
    if (hit.case_id)
      throw new DomainError(
        "duplicate",
        "This sample record has already been received",
        409,
      );
    return true;
  }

  // ---------- reading ----------
  async list(p: Principal) {
    const rows = await q<CaseRow>(
      this.db,
      `${CASE_WITH_SUPERVISOR} WHERE c.agency_id=$1 ORDER BY c.due_date ASC`,
      [this.cfg.agencyId],
    );
    const out = [];
    for (const r of rows)
      if (this.policy.canReadCase(p, this.ref(r), REVIEW).allow)
        out.push(this.summary(r));
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "case.list",
      outcome: "success",
      detail: { count: out.length },
    });
    return out;
  }
  private summary(r: CaseRow) {
    const s = this.shape(r);
    return {
      id: s.id,
      reviewNo: s.review_no,
      caseNumber: s.case_number,
      type: s.case_type,
      sampleMonth: s.sample_month,
      office: s.office,
      stage: s.stage,
      stageName: this.cfg.workflow.stages[s.stage],
      reviewerId: s.reviewer_id,
      due: s.due_date,
      head: s.data.face.head,
      hh: s.data.face.hh,
      item8: s.item8,
      errorAmount: s.error_amount === null ? null : Number(s.error_amount),
      clearedBy: s.cleared_by,
      clearedByName: r.cleared_by_name,
      // When the case was cleared and how many days after its due date, so a case finished late still shows as late.
      clearedAt: s.cleared_at,
      clearedDaysLate: s.cleared_at
        ? daysLate(
            todayYmd(
              this.cfg.accountManagement.workHours.timeZone,
              s.cleared_at,
            ),
            s.due_date,
          )
        : null,
      disposition: s.disposition,
      // A supervisor's return comment, while the case is back with the reviewer.
      returnComment:
        s.stage < this.marks.supervisory_review
          ? (s.data.returnComment ?? null)
          : null,
      version: s.version,
    };
  }
  /** One case in full. `opts.review` lets a grade read (DQ-1) open it; leave it off when the caller goes on to change something. */
  async get(p: Principal, id: string, opts: { review?: boolean } = {}) {
    const r = await this.row(id);
    const d = this.policy.canReadCase(p, this.ref(r), opts);
    if (!d.allow) return this.deny(p, "case.read", id, d.reason);
    const s = this.shape(r);
    let calculationBlocked: string | null = null;
    let V: Variance | null = null;
    if (this.usesSnapWorksheet(s)) {
      try {
        V = await this.vary(s);
      } catch (e) {
        const gap = advisoryGap(e);
        if (gap.status === "unavailable") throw e;
        calculationBlocked = gap.message;
      }
    }
    const tasks = await q<{
      id: string;
      gate_id: string;
      kind: string;
      status: "open" | "decided" | "withdrawn";
      payload: string;
      decision: string | null;
      reason: string | null;
      created_at: Date;
      decided_at: Date | null;
    }>(
      this.db,
      "SELECT id, gate_id, kind, status, payload, decision, reason, created_at, decided_at FROM hitl_tasks WHERE case_id=$1 ORDER BY created_at",
      [id],
    );
    const clearances = await q<{
      id: number;
      clearer_id: string;
      decision: "cleared" | "returned";
      comment: string | null;
      amendments: string;
      at: Date;
    }>(
      this.db,
      "SELECT id, clearer_id, decision, comment, amendments, at FROM clearances WHERE case_id=$1 ORDER BY at",
      [id],
    );
    const contacts = await q<{
      id: string;
      kind:
        | "Phone call"
        | "Letter drafted"
        | "Letter sent"
        | "Letter returned"
        | "Interpreter request"
        | "Email"
        | "Interview"
        | "Collateral contact"
        | "Data match"
        | "Household document"
        | "State system record";
      outcome: string;
      source: string | null;
      infoDate: string | null;
      at: Date;
      by: string;
    }>(
      this.db,
      'SELECT c.id, c.kind, c.outcome, c.source, c.info_date::text AS "infoDate", c.at, u.display_name AS by FROM contacts c JOIN users u ON u.id=c.by_user WHERE c.case_id=$1 AND c.agency_id=$2 ORDER BY c.at',
      [id, this.cfg.agencyId],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "case.read",
      resourceType: "case",
      resourceId: id,
      outcome: "success",
    });
    return {
      summary: this.summary(r),
      flags: workerFlags(
        s.data.face,
        this.cfg.caseFlags?.dormantEbtDays,
        todayYmd(this.cfg.accountManagement.workHours.timeZone),
      ),
      data: { ...s.data, history: await this.historyWithNames(s.data.history) },
      variance: V,
      calculationBlocked,
      gate: this.gate(s, V),
      hitl: tasks.map((t) => ({ ...t, payload: JSON.parse(t.payload) })),
      clearances: clearances.map((c) => ({
        ...c,
        amendments: JSON.parse(c.amendments),
      })),
      contacts,
      toleranceCents: this.qc.toleranceCentsOrNull(s.sample_month),
      lines: lineLabels(this.qc.labelParams(s.sample_month)),
      provisional: V ? QcRules.provisional(V.trace) : [],
    };
  }

  /** A scoped read even if the case's live calculation cannot run. */
  async requireCaseRead(p: Principal, id: string) {
    const r = await this.row(id);
    const access = this.policy.canReadCase(p, this.ref(r));
    if (!access.allow) return this.deny(p, "case.read", id, access.reason);
    return r;
  }

  async requireCaseWorker(p: Principal, id: string) {
    const r = await this.requireCaseRead(p, id);
    const access = this.policy.canWorkCase(p, this.ref(r));
    if (p.kind !== "human" || !access.allow)
      return this.deny(
        p,
        "case.chat_fact.decide",
        id,
        "Only the assigned reviewer may decide this fact while the case is open for editing.",
      );
  }

  private adviceInputs(s: CaseShape, ctx = this.ctx(s.sample_month)) {
    if (!this.usesSnapWorksheet(s)) {
      const inputs = programRuleFactsSchema.parse(s.data.ruleFacts ?? {});
      return {
        inputs,
        inputHash: eligibilityDigest({
          program: s.data.face.program,
          caseType: s.case_type,
          inputs,
          scope: ctx.scope,
        }),
      };
    }
    const inputs = eligibilityInputs(
      s.data.sq,
      ctx.scope,
      s.data.sqCopied ?? [],
    );
    return {
      inputs,
      inputHash: eligibilityDigest({
        inputs,
        scope: ctx.scope,
        wageEvidenceReviewId: s.data.wageEvidenceReviewId ?? null,
      }),
    };
  }

  private supportsEligibility(s: CaseShape) {
    return s.kind === "qc";
  }

  private usesSnapWorksheet(s: CaseShape) {
    return (
      s.case_type === "Active" &&
      s.data.face.program.trim().toUpperCase() === "SNAP"
    );
  }

  private calculateCaseRules(s: CaseShape, ctx: RuleContext) {
    return this.usesSnapWorksheet(s)
      ? calculateEligibility(
          ctx,
          eligibilityInputs(s.data.sq, ctx.scope, s.data.sqCopied ?? []),
        )
      : calculateProgramRules(
          ctx,
          s.data.face.program.trim(),
          s.data.ruleFacts ?? {},
        );
  }

  private verification(db: Queryable, caseId: string, inputHash: string) {
    return one<EligibilityVerification>(
      db,
      `SELECT id, case_version AS "caseVersion", input_hash AS "inputHash",
        verified_by AS "verifiedBy", verified_at::text AS "verifiedAt", evidence_reference AS "evidenceReference"
      FROM case_eligibility_verifications WHERE agency_id=$1 AND case_id=$2 AND input_hash=$3
      ORDER BY verified_at DESC, id DESC LIMIT 1`,
      [this.cfg.agencyId, caseId, inputHash],
    );
  }

  async verifyEligibilityInputs(
    p: Principal,
    id: string,
    version: number,
    evidenceReference: string,
  ) {
    const notify = await this.db.transaction(async (tx) => {
      const r = await this.row(id, tx, true);
      const access = this.policy.canWorkCase(p, this.ref(r));
      if (
        p.kind !== "human" ||
        !this.policy.canReadCase(p, this.ref(r)).allow ||
        !access.allow
      )
        throw new DomainError(
          "forbidden",
          "Only the assigned reviewer can verify eligibility inputs while the case is open for editing.",
          403,
        );
      if (r.version !== version)
        throw new DomainError(
          "conflict",
          "The case changed. Reload and review its facts before verifying them.",
          409,
        );
      const s = this.shape(r);
      if (!this.supportsEligibility(s))
        throw new DomainError(
          "eligibility_scope_unsupported",
          "This rule review is available for QC cases.",
          422,
        );
      const { inputHash } = this.adviceInputs(s);
      await this.assertAdvisoryWage(s, tx);
      const verificationId = randomUUID();
      await tx.query(
        `INSERT INTO case_eligibility_verifications (id,agency_id,case_id,case_version,input_hash,verified_by,evidence_reference)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          verificationId,
          this.cfg.agencyId,
          id,
          version,
          inputHash,
          p.id,
          evidenceReference,
        ],
      );
      return this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "case.eligibility.verify_inputs",
        resourceType: "case",
        resourceId: id,
        outcome: "success",
        detail: { verificationId, version, inputHash },
      });
    });
    notify();
  }

  private async assertAdvisoryWage(
    s: CaseShape,
    tx?: Queryable,
    ctx = this.ctx(s.sample_month),
  ) {
    if (!this.usesSnapWorksheet(s)) return;
    if (!s.data.wageEvidenceReviewId) return;
    const evidence = await currentWageFact(
      tx ?? this.db,
      this.cfg.agencyId,
      s.id,
      s.data.wageEvidenceReviewId,
      ctx,
      !!tx,
    );
    if (evidence.fact.amountCents !== s.data.sq.earned)
      throw new DomainError(
        "evidence_reverification_required",
        "The case figure does not match its verified wage evidence.",
        409,
      );
  }

  async eligibilityAdvisory(p: Principal, id: string) {
    if (p.kind !== "human")
      return this.deny(
        p,
        "case.eligibility.advisory",
        id,
        "Only people can request an advisory calculation.",
      );
    const s = this.shape(await this.requireCaseRead(p, id));
    const ctx = this.ctx(s.sample_month);
    const rulesInForceOn = ctx.scope.rulesInForceOn;
    if (!this.supportsEligibility(s))
      return {
        rulesInForceOn,
        status: "unsupported" as const,
        message: "This rule review is available for QC cases.",
      };
    try {
      const { inputHash } = this.adviceInputs(s, ctx);
      const verification = await this.verification(this.db, id, inputHash);
      if (!verification)
        return {
          rulesInForceOn,
          status: "facts_missing" as const,
          message:
            "The assigned reviewer must verify the case’s current eligibility inputs before using this calculation.",
        };
      await this.assertAdvisoryWage(s, undefined, ctx);
      const calculation = await this.calculateCaseRules(s, ctx);
      const advice: EligibilityAdvice = {
        format: 1,
        caseVersion: s.version,
        verification,
        ...(s.data.wageEvidenceReviewId
          ? { wageEvidenceReviewId: s.data.wageEvidenceReviewId }
          : {}),
        calculation,
        calculationHash: eligibilityDigest(calculation),
      };
      return { rulesInForceOn, status: "calculated" as const, advice };
    } catch (e) {
      return { rulesInForceOn, ...advisoryGap(e) };
    }
  }

  async eligibilityRecords(p: Principal, id: string) {
    if (p.kind !== "human")
      return this.deny(
        p,
        "case.eligibility.read",
        id,
        "Only people can read this calculation.",
      );
    const r = await this.requireCaseRead(p, id);
    const s = this.shape(r);
    const supported = this.supportsEligibility(s);
    let prepared: ReturnType<CaseService["adviceInputs"]> | undefined;
    let message: string | undefined;
    if (supported) {
      try {
        prepared = this.adviceInputs(s);
      } catch (e) {
        message = advisoryGap(e).message;
      }
    }
    const verification = prepared
      ? await this.verification(this.db, id, prepared.inputHash)
      : undefined;
    const records = await q<{
      id: string;
      at: string;
      caseVersion: number;
      eligible: boolean;
      inputHash: string;
      verificationId: string;
    }>(
      this.db,
      `WITH records AS (
        SELECT id, created_at AS at, eligibility_advice AS advice FROM policy_chat_exchanges
        WHERE agency_id=$1 AND case_id=$2 AND eligibility_advice IS NOT NULL AND mode <> 'no_answer'
        UNION ALL
        SELECT exchange_id, exchange_created_at, advice FROM case_clearance_eligibility_evidence
        WHERE agency_id=$1 AND case_id=$2
      )
      SELECT DISTINCT ON (id) id, at::text AS at, (advice->>'caseVersion')::int AS "caseVersion",
        (advice#>>'{calculation,result,elig}')::boolean AS eligible,
        advice#>>'{verification,inputHash}' AS "inputHash", advice#>>'{verification,id}' AS "verificationId"
      FROM records ORDER BY id, records.at`,
      [this.cfg.agencyId, id],
    );
    return {
      supported,
      program: s.data.face.program,
      usesSnapWorksheet: this.usesSnapWorksheet(s),
      ruleChecks:
        supported && !this.usesSnapWorksheet(s)
          ? (
              await calculateProgramRules(
                this.ctx(s.sample_month),
                s.data.face.program.trim(),
                verification ? (s.data.ruleFacts ?? {}) : {},
              )
            ).result.sourceAxioms
          : undefined,
      version: r.version,
      inputs: prepared?.inputs,
      message,
      verification,
      records: records
        .map(({ inputHash, verificationId, ...record }) => ({
          ...record,
          matchesReviewedInputs:
            inputHash === prepared?.inputHash &&
            verificationId === verification?.id,
        }))
        .sort((a, b) => b.at.localeCompare(a.at)),
    };
  }

  async eligibilityReplay(p: Principal, id: string, exchangeId: string) {
    if (p.kind !== "human")
      return this.deny(
        p,
        "case.eligibility.replay",
        id,
        "Only people can replay this calculation.",
      );
    await this.requireCaseRead(p, id);
    const decisions = await q<{
      id: number;
      decision: "cleared" | "returned";
      decidedBy: string;
      decidedByName: string;
      decidedAt: string;
      reviewedCaseVersion: number;
      advice: EligibilityAdvice;
    }>(
      this.db,
      `SELECT c.id, c.decision, c.clearer_id AS "decidedBy", u.display_name AS "decidedByName", c.at::text AS "decidedAt",
        e.reviewed_case_version AS "reviewedCaseVersion", e.advice
      FROM case_clearance_eligibility_evidence e JOIN clearances c
        ON c.id=e.clearance_id AND c.agency_id=e.agency_id AND c.case_id=e.case_id
      JOIN users u ON u.id=c.clearer_id AND u.agency_id=c.agency_id
      WHERE e.agency_id=$1 AND e.case_id=$2 AND e.exchange_id=$3 ORDER BY c.at,c.id`,
      [this.cfg.agencyId, id, exchangeId],
    );
    const advice =
      decisions[0]?.advice ??
      (
        await one<{ advice: EligibilityAdvice }>(
          this.db,
          `SELECT eligibility_advice AS advice FROM policy_chat_exchanges
        WHERE agency_id=$1 AND case_id=$2 AND id=$3 AND mode <> 'no_answer'`,
          [this.cfg.agencyId, id, exchangeId],
        )
      )?.advice;
    if (!advice)
      throw new DomainError(
        "not_found",
        "Eligibility calculation not found for this case.",
        404,
      );
    let matched = false;
    let problem: string | undefined;
    try {
      matched = await replayEligibility(advice, this.cfg.solverTimeoutMs);
      if (!matched)
        problem =
          "Re-running the archived rules did not reproduce the saved calculation.";
    } catch (e) {
      if (e instanceof DomainError && e.code === "eligibility_replay_invalid")
        throw e;
      problem = advisoryGap(e).message;
    }
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "case.eligibility.replay",
      resourceType: "case",
      resourceId: id,
      outcome: matched ? "success" : "failure",
      detail: { exchangeId, calculationHash: advice.calculationHash, matched },
    });
    return {
      exchangeId,
      advice,
      matched,
      problem,
      decisions: decisions.map(({ advice: _advice, ...decision }) => decision),
    };
  }

  private async advisoryForClearance(
    tx: Queryable,
    s: CaseShape,
    exchangeId: string,
  ) {
    const saved = await one<{ advice: EligibilityAdvice; at: string }>(
      tx,
      `SELECT eligibility_advice AS advice, created_at::text AS at FROM policy_chat_exchanges
        WHERE agency_id=$1 AND case_id=$2 AND id=$3 AND mode <> 'no_answer' AND eligibility_advice IS NOT NULL`,
      [this.cfg.agencyId, s.id, exchangeId],
    );
    if (!saved)
      throw new DomainError(
        "eligibility_advice_not_found",
        "Choose an available eligibility calculation for this case.",
        409,
      );
    const ctx = this.ctx(s.sample_month);
    try {
      const { inputHash } = this.adviceInputs(s, ctx);
      const verification = await this.verification(tx, s.id, inputHash);
      const { advice } = saved;
      if (
        this.supportsEligibility(s) &&
        verification?.id === advice.verification.id &&
        eligibilityDigest(advice.calculation) === advice.calculationHash
      ) {
        await this.assertAdvisoryWage(s, tx, ctx);
        const current = await this.calculateCaseRules(s, ctx);
        if (eligibilityDigest(current) === advice.calculationHash) return saved;
      }
    } catch (e) {
      advisoryGap(e); // Unexpected faults still abort the whole decision transaction.
    }
    throw new DomainError(
      "eligibility_advice_stale",
      "The verified facts, governing rules, or calculation changed. Review a new advisory calculation, or decide without linking one.",
      409,
    );
  }

  /** Comparison I and, when given, Comparison II, both measured against the State's authorized allotment, worked through by the evaluator for its steps. */
  private recompute(s: CaseShape, ctx = this.ctx(s.sample_month)): Variance {
    return variance(
      s.data.ew,
      s.data.sq,
      ctx,
      s.data.cmp2,
      authorizedNet(s.data),
    );
  }
  /** The variance as Z3 decides it: every question the worksheet asks is answered by the solver and must match the steps shown. */
  private async decided(
    s: CaseShape,
    tx?: Queryable,
    ctx = this.ctx(s.sample_month),
  ): Promise<Decided<Variance>> {
    try {
      if (s.data.wageEvidenceReviewId) {
        const evidence = await currentWageFact(
          tx ?? this.db,
          this.cfg.agencyId,
          s.id,
          s.data.wageEvidenceReviewId,
          ctx,
          !!tx,
        );
        if (evidence.fact.amountCents !== s.data.sq.earned)
          throw new DomainError(
            "evidence_reverification_required",
            "The case figure does not match its verified wage evidence.",
            409,
          );
      }
      return await decide(ctx, (c) => this.recompute(s, c));
    } catch (e) {
      if (e instanceof FactsNeeded)
        throw new DomainError("facts_needed", e.message, 422, {
          facts: e.facts,
        });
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
  private async vary(s: CaseShape): Promise<Variance> {
    return (await this.decided(s)).result;
  }

  private evidenceCalculation(
    s: CaseShape,
    decided: Decided<Variance>,
    ctx: ReturnType<CaseService["ctx"]>,
  ) {
    const { result, proofs } = decided;
    const ids = new Set(
      [
        ...result.a.trace,
        ...result.b.trace,
        ...(result.c?.trace ?? []),
        ...result.trace,
      ].map((t) => t.id),
    );
    const ruleVersions = [...ids].map((id) => {
      const { rule } = ctx.rules.resolve(id, ctx.scope);
      return {
        id,
        title: rule.title,
        jurisdiction: rule.jurisdiction,
        effective: rule.effective,
        citation: rule.source.citation,
        digest: proposalDigest(rule),
      };
    });
    return {
      previousCaseVersion: s.version,
      scope: ctx.scope,
      inputs: {
        ew: s.data.ew,
        sq: s.data.sq,
        cmp2: s.data.cmp2,
        authorized: s.data.authorized,
      },
      result,
      proofs,
      ruleVersions,
    };
  }

  // ---------- gate: what must be true before the case may advance ----------
  gate(s: CaseShape, V: Variance | null) {
    const d: CaseData = s.data;
    const items: { ok: boolean; text: string; note?: boolean }[] = [];
    const k = kindAt(this.marks, s.stage);
    if (k === "assignment")
      items.push({
        ok: !!s.reviewer_id,
        text: "Case is assigned to a reviewer",
      });
    if (k === "field_work")
      d.tasks.forEach((t) =>
        items.push({
          ok: !t.req || t.st === "Done" || t.st === "N/A",
          text: `${t.label} (${t.st})`,
        }),
      );
    if (k === "determination") items.push(...this.determinationItems(s, V));
    if (k === "file_assembly") items.push(...fileAssemblyItems(d));
    if (k === "supervisory_review")
      items.push({
        ok: true,
        note: true,
        text: "Waiting for a supervisor to clear it (supervisory review).",
      });
    if (k === "cleared")
      items.push({
        ok: true,
        note: true,
        text: "Cleared. Next, the State QC director approves the Federal upload file for a batch of cases.",
      });
    // A note says what happens next. It is not a task, so it never counts toward or against ok.
    const tasks = items.filter((i) => !i.note);
    return { items, ok: tasks.length > 0 && tasks.every((i) => i.ok) };
  }

  /** Determination stage checks: computation, disposition, tolerance, authorized allotment, comparisons and findings. A negative case has no benefit computation, so it is not asked to accept one. */
  private determinationItems(
    s: CaseShape,
    V: Variance | null,
  ): { ok: boolean; text: string }[] {
    const d: CaseData = s.data;
    const items: { ok: boolean; text: string }[] = [];
    const copied = d.sqCopied ?? [];
    if (s.case_type === "Active") {
      items.push({
        ok: copied.length === 0,
        text: copied.length
          ? `Enter or confirm each QC figure on the Computation tab. Still the agency figure: ${copiedWords(copied)}`
          : "QC figures entered or confirmed by the reviewer",
      });
      items.push({
        ok: d.compReviewed,
        text: "Computation sheet reviewed and accepted by the reviewer",
      });
      // 7 CFR 273.10(a)(1)(ii) and Handbook 310 s.130: an initial month is prorated from the application day to the end of the month.
      if (d.ew.initial || d.sq.initial) {
        const dim = daysInSampleMonth(`${s.sample_month}-01`);
        for (const [side, inp] of [
          ["Eligibility worker", d.ew],
          ["State QC", d.sq],
        ] as const)
          if (inp.initial) {
            const day = inp.applicationDay;
            items.push({
              ok: day !== undefined && day <= dim,
              text:
                day === undefined
                  ? `${side} figures: enter the day of the month the household applied. The initial month is prorated from that day (7 CFR 273.10(a)(1)(ii); Handbook 310 s.130)`
                  : day > dim
                    ? `${side} figures: the application day ${day} is after the last day of ${s.sample_month} (${dim} days)`
                    : `Initial month: the benefit is prorated from day ${day} to the end of the month (${dim - day + 1} of ${dim} days)`,
            });
          }
      }
    }
    items.push(dispositionItem(s));
    if (s.case_type === "Negative") items.push(...negativeItems(s));
    // Until every QC figure is entered or confirmed there is no result to check.
    if (copied.length) return items;
    if (V) items.push(...this.varianceItems(s, V));
    items.push(...this.findingItems(s, V));
    items.push(...this.exclusionItems(s));
    return items;
  }

  /** Whether the SAVE facts recorded on a negative case meet 7 CFR 275.13(c)(2). False when none are recorded. */
  private saveExcluded(s: CaseShape): boolean {
    const f = s.data.negativeReview?.saveExclusion;
    return !!f && this.qc.negativeSaveExcluded(f, s.sample_month);
  }

  /**
   * Exclusion checks. Active case: each variance exclusion a finding records must meet its 7 CFR 275.12(d)(2) test record, and a cause 8 finding (FNS-380-1 Item 14, "excluded from the error determination") must record the Federal source exclusion.
   * Negative case: recorded SAVE facts must meet 7 CFR 275.13(c)(2), and FNS-245 item N code 3 needs one of the two reasons 7 CFR 275.13(e)(1) allows. Clearing runs the same checks again.
   */
  private exclusionItems(s: CaseShape): { ok: boolean; text: string }[] {
    const items: { ok: boolean; text: string }[] = [];
    if (s.case_type === "Negative") {
      const nr = s.data.negativeReview ?? {};
      if (nr.saveExclusion && !this.saveExcluded(s))
        items.push({
          ok: false,
          text: "The SAVE facts do not meet 7 CFR 275.13(c)(2). Answer yes to all of them only when the case record shows each one. Or remove the SAVE exclusion, so the action is judged on items L and M",
        });
      if (s.disposition === DISP_INCOMPLETE && !nr.notCompleteReason)
        items.push({
          ok: false,
          text: "Record why the review is not complete (7 CFR 275.13(e)(1)). One reason is that the case record could not be found after all reasonable efforts. The other is that the review is late and the Food and Nutrition Administration (FNA, formerly FNS) approved that before",
        });
      if (
        s.disposition === DISP_INCOMPLETE &&
        nr.notCompleteReason &&
        !this.qc.notCompleteAllowed(nr.notCompleteReason, s.sample_month)
      )
        items.push({
          ok: false,
          text: "The rules in force do not allow this reason for a review that is not complete (7 CFR 275.13(e)(1)). Ask the agency administrator to check the rule for negative cases that are not complete",
        });
      if (s.disposition !== DISP_INCOMPLETE && nr.notCompleteReason)
        items.push({
          ok: false,
          text: "Remove the reason the review is not complete, or code the review 3 not complete (Form FNS-245 item N)",
        });
      return items;
    }
    s.data.findings.forEach((f, i) => {
      const n = `Finding ${i + 1}`;
      if (
        f.cause === EXCLUDED_CAUSE &&
        f.exclusion?.rule !== FEDERAL_SOURCE_RULE
      )
        items.push({
          ok: false,
          text: `${n}: cause ${EXCLUDED_CAUSE} is left out of the error. Record the Federal source exclusion with its facts (7 CFR 275.12(d)(2)(v)), or choose another cause`,
        });
      // FNS-380-1 Item 14: a variance from correctly processed Federal source facts is coded cause 8, which "must be recorded".
      if (
        f.exclusion?.rule === FEDERAL_SOURCE_RULE &&
        f.cause !== EXCLUDED_CAUSE
      )
        items.push({
          ok: false,
          text: `${n}: a variance left out under the Federal source exclusion is coded cause ${EXCLUDED_CAUSE} (Form FNS-380-1 item 14). Choose cause ${EXCLUDED_CAUSE}, or remove the exclusion`,
        });
      if (!f.exclusion) return;
      const t = this.qc.exclusionTest(
        f.exclusion,
        s.sample_month,
        this.cfg.qcVarianceExclusion.earlyImplementation,
        todayYmd(this.cfg.accountManagement.workHours.timeZone),
      );
      if (t.problem)
        items.push({ ok: false, text: `${n}: ${t.problem} (${t.citation})` });
      else if (!t.met)
        items.push({
          ok: false,
          text: `${n}: the facts do not meet the exclusion in ${t.citation}. Fix the facts if they are wrong, or remove the exclusion so the variance counts in the error`,
        });
    });
    return items;
  }

  /** The test result of each exclusion an active case's findings record, numbered by finding, as clearing freezes it. */
  private exclusionResults(s: CaseShape) {
    return s.data.findings.flatMap((f, i) =>
      f.exclusion
        ? [
            {
              finding: i + 1,
              rule: f.exclusion.rule,
              ...this.qc.exclusionTest(
                f.exclusion,
                s.sample_month,
                this.cfg.qcVarianceExclusion.earlyImplementation,
                todayYmd(this.cfg.accountManagement.workHours.timeZone),
              ),
            },
          ]
        : [],
    );
  }

  /** Variance checks: published tolerance, authorized allotment, Comparison II and the finding the variance requires. */
  private varianceItems(
    s: CaseShape,
    V: Variance,
  ): { ok: boolean; text: string }[] {
    const d: CaseData = s.data;
    const items: { ok: boolean; text: string }[] = [];
    if (V.over === null)
      items.push({
        ok: false,
        text: `The error tolerance threshold for sample month ${s.sample_month} has not been published by FNA, so this review cannot be completed`,
      });
    items.push({
      ok: V.authorizedCents !== null,
      text:
        V.authorizedCents !== null
          ? `Allotment the agency authorized for the sample month recorded (${usd(V.authorizedCents)})`
          : "Record the allotment the agency authorized for the sample month, from the master issuance file, before the comparison can be used (7 CFR 275.10(a))",
    });
    // Handbook 310 s.130: an active case was "issued a SNAP allotment for the sample month". s.332: a household eligible for zero benefits, or one that got only restored or back benefits, was listed in error.
    if (s.disposition === DISP_COMPLETE && V.authorizedCents === 0)
      items.push({
        ok: false,
        text: `The agency issued no benefits for the sample month once restored or back benefits are left out, so the household did not take part. Code the review ${DISP_NOT_SUBJECT} ${DISP[DISP_NOT_SUBJECT]} (Form FNS-380-1 item 7, Handbook 310 s.332)`,
      });
    if (V.comparisonII === "required")
      items.push({
        ok: false,
        text: `Comparison I differs from the authorized allotment by more than the ${usd(this.qc.toleranceCents(s.sample_month))} threshold: enter the Comparison II figures (Handbook 310 s.621.4)`,
      });
    if (V.comparisonII === "ineligible_unresolved")
      items.push({
        ok: false,
        text: "The Comparison II figures show the household ineligible. Check them with your supervisor before you go on",
      });
    if (V.over)
      items.push({
        ok: d.findings.some((f) => !f.exclusion),
        text: `Variance of ${usd(V.amt)} exceeds the ${usd(this.qc.toleranceCents(s.sample_month))} threshold: at least one finding is required`,
      });
    return items;
  }

  /** Finding checks: each finding is well formed and the findings agree with the variance. */
  private findingItems(
    s: CaseShape,
    V: Variance | null,
  ): { ok: boolean; text: string }[] {
    const d: CaseData = s.data;
    const items: { ok: boolean; text: string }[] = [];
    const fp = findingProblems(
      d.findings,
      V,
      this.qc.anyElementNatures(s.sample_month),
    );
    fp.forEach((x) => items.push({ ok: false, text: x }));
    // An excluded variance is recorded but is not part of the error (7 CFR 275.12(d)(2)).
    const counted = d.findings.filter((f) => !f.exclusion);
    if (V?.over && counted.length === 1 && counted[0].amount !== V.amt)
      items.push({
        ok: false,
        text: `A single finding must carry the full error amount ${usd(V.amt)}`,
      });
    if ((!V || V.over === false) && counted.length)
      items.push({
        ok: false,
        text: "Findings recorded but the computed variance is below the threshold",
      });
    return items;
  }

  // ---------- reviewer work ----------
  async assign(p: Principal, id: string, reviewerId: string, reason?: string) {
    if (!this.policy.has(p, "case:assign"))
      return this.deny(p, "case.assign", id, "only supervisors assign cases");
    const r = await this.row(id);
    if (r.stage >= this.marks.supervisory_review)
      return this.deny(p, "case.assign", id, "case is past the review stage");
    // Only a supervisor who can see the case (unassigned, or assigned to one of their own reviewers) may assign or reassign it.
    const mayManage = this.policy.canReadCase(p, this.ref(r));
    if (!mayManage.allow)
      return this.deny(
        p,
        "case.assign",
        id,
        "case belongs to another supervisor unit",
      );
    const roles = await q<{ role_id: string }>(
      this.db,
      "SELECT ur.role_id FROM user_roles ur JOIN users u ON u.id=ur.user_id WHERE ur.user_id=$1 AND u.agency_id=$2",
      [reviewerId, this.cfg.agencyId],
    );
    if (!roles.some((x) => rolesFor(this.cfg, "reviewer").includes(x.role_id)))
      throw new DomainError(
        "bad_assignee",
        "Assignee is not a QC reviewer",
        400,
      );
    const nm = await q<{ display_name: string; supervisor_id: string | null }>(
      this.db,
      "SELECT display_name, supervisor_id FROM users WHERE id=$1",
      [reviewerId],
    );
    // A supervisor assigns cases to the reviewers who report to them.
    if (nm[0]?.supervisor_id !== p.id && !this.policy.isSoftwareOwner(p))
      return this.deny(
        p,
        "case.assign",
        id,
        "reviewer does not report to this supervisor",
      );
    const reassign = !!r.reviewer_id && r.reviewer_id !== reviewerId;
    if (reassign && (reason ?? "").trim().length < 3)
      throw new DomainError(
        "reason_required",
        "Say why the case is being reassigned",
        400,
      );
    const prev = reassign
      ? ((
          await one<{ display_name: string }>(
            this.db,
            "SELECT display_name FROM users WHERE id=$1",
            [r.reviewer_id],
          )
        )?.display_name ?? r.reviewer_id)
      : null;
    const s = this.shape(r);
    this.hist(
      s.data,
      p,
      `${reassign ? "Reassigned" : "Assigned"} to reviewer ${nm[0]?.display_name ?? "a reviewer"}${reassign ? ` (was ${prev}): ${reason}` : ""}`,
    );
    // Saved on the version read above, so a reviewer's save in between is refused, not overwritten.
    await this.save(
      id,
      s.data,
      {
        reviewer_id: reviewerId,
        assigned_date: todayYmd(this.cfg.accountManagement.workHours.timeZone),
      },
      r.version,
    );
    await this.event(
      p,
      id,
      "assignment",
      prev,
      nm[0]?.display_name ?? reviewerId,
      "normal",
      reassign ? reason!.trim() : "First assignment",
    );
    await this.db.query(
      "UPDATE hitl_tasks SET assignee_id=$2 WHERE case_id=$1 AND status='open' AND gate_id IN ('HG-2','HG-4')",
      [id, reviewerId],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "case.assign",
      resourceType: "case",
      resourceId: id,
      outcome: "success",
      detail: { reviewerId },
    });
  }

  /** The local agency code the Federal upload file needs for this case (FNS-380 item 380.A.LAC): three digits, as the agency gives it. Written by a person who may work the case. */
  async setLocalAgencyCode(p: Principal, id: string, code: string) {
    if (!/^\d{3}$/.test(code))
      throw new DomainError(
        "bad_local_agency_code",
        "Enter the three-digit local agency code the State gives this office.",
        400,
      );
    const r = await this.row(id);
    const dec = this.policy.canWorkCase(p, this.ref(r));
    if (!dec.allow) return this.deny(p, "case.update", id, dec.reason);
    await this.db.query(
      "UPDATE cases SET local_agency_code=$2 WHERE id=$1 AND agency_id=$3",
      [id, code, this.cfg.agencyId],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "case.update",
      resourceType: "case",
      resourceId: id,
      outcome: "success",
      detail: { field: "localAgencyCode" },
    });
    return { ok: true as const };
  }

  async update(
    p: Principal,
    id: string,
    patch: Partial<Pick<CaseData, (typeof WORK_FIELDS)[number]>> & {
      disposition?: string;
    },
    version: number,
  ) {
    const r = await this.row(id);
    const dec = this.policy.canWorkCase(p, this.ref(r));
    if (!dec.allow) return this.deny(p, "case.update", id, dec.reason);
    const s = this.shape(r);
    const keys = Object.keys(patch);
    checkPatchKeys(keys);
    const { disposition, ...work } = patch;
    if (disposition !== undefined) this.checkDisposition(r, disposition);
    const ok = PATCH_SCHEMA.safeParse(work);
    if (!ok.success)
      throw new DomainError(
        "bad_value",
        ok.error.issues.some((i) => i.code === "custom")
          ? ok.error.issues
              .filter((i) => i.code === "custom")
              .map((i) => i.message)
              .join(" ")
          : "A field has the wrong type or shape: " +
              ok.error.issues.map((i) => i.path.join(".")).join(", "),
        400,
      );
    if (ok.data.fns245 && s.case_type !== "Negative")
      throw new DomainError(
        "bad_value",
        "FNS-245 is only for negative reviews.",
        400,
      );
    if (ok.data.schedule) await this.checkSchedule(s, ok.data.schedule);
    if (ok.data.tasks) checkTasksUnchanged(s.data.tasks, ok.data.tasks);
    if (ok.data.docs) await this.checkFiledDocs(id, s.data, ok.data.docs);
    if (
      s.data.wageEvidenceReviewId &&
      ok.data.sq &&
      ok.data.sq.earned !== s.data.sq.earned
    )
      throw new DomainError(
        "evidence_attached",
        "The wage figure is tied to a recorded evidence decision. Record a new decision and apply it from Documents and income.",
        409,
      );
    if (s.data.wageEvidenceReviewId && ok.data.compReviewed)
      await currentWageFact(
        this.db,
        this.cfg.agencyId,
        id,
        s.data.wageEvidenceReviewId,
        this.ctx(s.sample_month),
      );
    if (s.data.sqCopied || ok.data.sqCopied) {
      const copied = copiedAfter(s.data, ok.data);
      // Saved, and written to the audit entry, only when the list changes or the caller sent it.
      if (ok.data.sqCopied || copied.join() !== (s.data.sqCopied ?? []).join())
        ok.data.sqCopied = copied;
      if (ok.data.compReviewed && copied.length)
        throw new DomainError(
          "qc_figures_copied",
          `Enter or confirm each QC figure before you accept the computation. Still the agency figure: ${copiedWords(copied)}.`,
          400,
        );
    }
    // Record the FNS-245 and household schedule edits by field name only, without copying their values into the audit log.
    const changes: FieldChange[] = Object.entries(ok.data)
      .filter(([field]) => field !== "fns245" && field !== "schedule")
      .map(([field, to]) => ({
        field,
        from: s.data[field as keyof CaseData] ?? null,
        to: to ?? null,
      }));
    const excludedBefore = excludedKey(s.data.findings);
    s.data = { ...s.data, ...ok.data };
    this.hist(s.data, p, `Updated ${keys.map(fieldLabel).join(", ")}`);
    // Handbook 310 s.622: Comparison II leaves out only the variances excluded under Chapters 7 to 11. Nothing ties its figures to the findings, so a change in
    // which variances are excluded, once Comparison II is entered, needs the reviewer to accept the computation sheet again (unless this change accepts it).
    if (
      s.case_type === "Active" &&
      s.data.cmp2 &&
      ok.data.compReviewed === undefined &&
      s.data.compReviewed &&
      excludedKey(s.data.findings) !== excludedBefore
    ) {
      s.data.compReviewed = false;
      this.hist(
        s.data,
        p,
        "The excluded variances changed, so the computation sheet must be accepted again. Check that Comparison II leaves out only the excluded variances (Handbook 310 s.622)",
      );
    }
    const saved = await this.save(
      id,
      s.data,
      disposition === undefined ? {} : { disposition },
      version,
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "case.update",
      resourceType: "case",
      resourceId: id,
      outcome: "success",
      detail:
        disposition === undefined
          ? { fields: keys, changes }
          : {
              fields: keys,
              changes,
              disposition: { from: r.disposition, to: disposition },
            },
    });
    return saved;
  }

  /** The household schedule is for an active case. Sections 4 and 5 are not saved when item 8 is 4 or 5 (FNS-380-1 item 8: "Do not complete sections 4 and 5"). While a QC figure is still the agency figure, or the computation cannot be worked out, item 8 is not known, so the save is allowed and the case record preview lists the problem. */
  private async checkSchedule(s: CaseShape, next: Schedule) {
    if (s.case_type !== "Active")
      throw new DomainError(
        "bad_value",
        "The FNS-380-1 household schedule is only for active cases. A negative case uses FNS-245.",
        400,
      );
    const changed = (k: "members" | "income") =>
      JSON.stringify(next[k] ?? []) !==
      JSON.stringify(s.data.schedule?.[k] ?? []);
    if (
      !(next.members?.length && changed("members")) &&
      !(next.income?.length && changed("income"))
    )
      return;
    // Item 8 is final only after the reviewer has entered or confirmed each QC figure; until then the case record preview lists the problem instead.
    if (s.data.sqCopied?.length) return;
    let item8: number | null = null;
    try {
      item8 = (await this.vary(s)).item8;
    } catch (e) {
      if (!(e instanceof DomainError)) throw e;
    }
    if (sectionsSkipped(item8))
      throw new DomainError(
        "sections_skipped",
        `Item 8 is ${item8}, so FNS-380-1 sections 4 and 5 are skipped. Remove the members and income, then save again.`,
        400,
      );
  }

  async applyWageEvidence(
    p: Principal,
    id: string,
    reviewId: string,
    expectedVersion: number,
  ) {
    const r = await this.row(id);
    const access = this.policy.canWorkCase(p, this.ref(r));
    if (p.kind !== "human" || !access.allow)
      return this.deny(p, "case.evidence.apply", id, access.reason);
    const { version, notify } = await this.db.transaction(async (tx) => {
      const now = await this.row(id, tx, true);
      if (
        now.version !== expectedVersion ||
        !this.policy.canWorkCase(p, this.ref(now)).allow
      )
        throw new DomainError(
          "conflict",
          "The case changed. Reload it before applying evidence.",
          409,
        );
      const s = this.shape(now);
      if (
        s.kind !== "qc" ||
        s.case_type !== "Active" ||
        s.data.face.program !== "SNAP"
      )
        throw new DomainError(
          "unsupported_evidence",
          "Wage evidence is not supported for this case.",
          422,
        );
      const ctx = this.ctx(s.sample_month);
      const review = await currentWageFact(
        tx,
        this.cfg.agencyId,
        id,
        reviewId,
        ctx,
        true,
      );
      if (s.data.wageEvidenceReviewId === review.id)
        throw new DomainError(
          "already_applied",
          "This decision is already applied.",
          409,
        );
      s.data.sq.earned = review.fact.amountCents;
      s.data.sqCopied = s.data.sqCopied?.filter((key) => key !== "earned");
      s.data.compReviewed = false;
      s.data.wageEvidenceReviewId = review.id;
      this.hist(
        s.data,
        p,
        "Applied a confirmed wage evidence decision to the QC computation.",
      );
      const calculated = await this.decided(s, tx, ctx);
      const version = await this.save(id, s.data, {}, expectedVersion, tx);
      await tx.query(
        `INSERT INTO case_evidence_applications (agency_id,case_id,case_version,review_id,applied_by,calculation)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
        [
          this.cfg.agencyId,
          id,
          version,
          review.id,
          p.id,
          JSON.stringify(this.evidenceCalculation(s, calculated, ctx)),
        ],
      );
      const notify = await this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "case.evidence.apply",
        resourceType: "case",
        resourceId: id,
        outcome: "success",
        detail: { reviewId, fromVersion: expectedVersion, version },
      });
      return { version, notify };
    });
    notify();
    await this.notify(id);
    return { version };
  }
  /** A verification item can be marked Filed only when a document is on the case, so the case record holds what the reviewer verified. */
  private async checkFiledDocs(
    id: string,
    cur: CaseData,
    next: CaseData["docs"],
  ) {
    const newly = next.filter(
      (d) =>
        d.st === "Filed" &&
        cur.docs.find((x) => x.elem === d.elem)?.st !== "Filed",
    );
    if (!newly.length) return;
    const held = await one<{ n: number }>(
      this.db,
      "SELECT count(*)::int AS n FROM case_documents WHERE case_id=$1 AND agency_id=$2 AND state NOT IN ('rejected','superseded','disposed')",
      [id, this.cfg.agencyId],
    );
    if (!held?.n)
      throw new DomainError(
        "document_needed",
        `Add the document on the Documents and income tab first, then mark ${newly.map((d) => d.label).join(", ")} as Filed.`,
        400,
      );
  }
  /** A disposition is one of the codes for the case type: FNS-380-1 item 7 on an active case (7 CFR 275.12(g)), FNS-245 item N on a negative case (7 CFR 275.13(e)). */
  private checkDisposition(r: CaseTableRow, code: unknown) {
    const d = dispositionCodes(r.case_type);
    if (typeof code !== "string" || !Object.hasOwn(d.codes, code))
      throw new DomainError(
        "bad_disposition",
        `Choose a disposition from ${d.form}: ${d.words}.`,
        400,
      );
  }

  async advance(p: Principal, id: string, version: number) {
    const r = await this.row(id);
    const dec = this.policy.canWorkCase(p, this.ref(r));
    if (!dec.allow) return this.deny(p, "case.advance", id, dec.reason);
    const s = this.shape(r);
    // A negative review has no benefit computation (7 CFR 275.13), so it has no variance or tolerance.
    const V = s.case_type === "Negative" ? null : await this.vary(s);
    if (V) this.requireTolerance(V, s.sample_month);
    const g = this.gate(s, V);
    if (!g.ok)
      throw new DomainError(
        "gate_open",
        "Open items must be resolved first",
        409,
        g.items.filter((i) => !i.ok),
      );
    const open = await q<{ id: string }>(
      this.db,
      "SELECT id FROM hitl_tasks WHERE case_id=$1 AND status='open' AND gate_id IN ('HG-2','HG-4')",
      [id],
    );
    if (open.length && s.stage >= this.marks.determination)
      throw new DomainError(
        "suggestions_open",
        "Decide each open model suggestion (accept or reject) before moving on",
        409,
      );
    const next = s.stage + 1;
    if (r.kind === "qa" && next > this.marks.cleared)
      return this.deny(
        p,
        "case.advance",
        id,
        "A QA review ends at supervisory review and is never sent to the Federal office",
      );
    // FNS Handbook 310 s.154.6: the second-party draw is made on entering Determination, from the case id alone. A selected case needs its second-party review before supervisory review.
    if (r.kind === "qc" && kindAt(this.marks, next) === "determination")
      await secondPartyDecision(this.db, this.cfg, id);
    if (r.kind === "qc" && kindAt(this.marks, next) === "supervisory_review")
      await this.requireSecondPartyReview(id);
    const set: Record<string, unknown> & { stage: number } = { stage: next };
    let task: unknown[] | null = null;
    if (kindAt(this.marks, next) === "supervisory_review") {
      // FNS-380-1 item 7: only a complete review (disposition 1) carries item 8 and item 10; codes 2 to 4 carry neither.
      if (V && s.disposition === DISP_COMPLETE) {
        set.item8 = V.item8;
        set.error_amount = V.amt; // Item 10 is the actual amount whether or not it exceeds the tolerance (Handbook 310 s.621.3, s.1231)
      } else if (V) {
        set.item8 = null;
        set.error_amount = null;
      }
      if (this.cfg.workflow.supervisoryReview.enabled) {
        task = [
          randomUUID(),
          this.cfg.agencyId,
          "HG-3",
          "supervisory-review",
          id,
          rolesFor(this.cfg, "supervisor")[0],
          JSON.stringify(
            V
              ? { item8: V.item8, amount: V.amt }
              : {
                  disposition: s.disposition,
                  negative:
                    s.disposition === DISP_COMPLETE
                      ? currentNegativeFinding(s)
                      : null,
                },
          ),
        ];
      } else set.stage = this.marks.cleared;
    }
    this.hist(s.data, p, `Stage set to ${this.cfg.workflow.stages[set.stage]}`);
    // The supervisory review task, the stage change and its audit entry commit together: a refused save (someone else's change) leaves no open task behind, and a failed audit write leaves no unaudited stage change.
    const notify = await this.db.transaction(async (tx) => {
      if (task)
        await tx.query(
          "INSERT INTO hitl_tasks (id, agency_id, gate_id, kind, case_id, required_role, payload) VALUES ($1,$2,$3,$4,$5,$6,$7)",
          task,
        );
      await this.save(id, s.data, set, version, tx);
      return this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "case.advance",
        resourceType: "case",
        resourceId: id,
        outcome: "success",
        detail: { to: this.cfg.workflow.stages[set.stage] },
      });
    });
    notify();
    await this.event(
      p,
      id,
      "stage",
      this.stageName(s.stage),
      this.stageName(set.stage),
      "normal",
    );
  }

  /** A case chosen for a second-party review (FNS Handbook 310 s.154.6) needs at least one second-party review record before it goes to supervisory review. With the review off nothing is read or written. */
  private async requireSecondPartyReview(id: string) {
    const d = await secondPartyDecision(this.db, this.cfg, id);
    if (!d?.selected) return;
    const done = await one(
      this.db,
      "SELECT 1 AS done FROM second_party_reviews WHERE case_id=$1 AND agency_id=$2 LIMIT 1",
      [id, this.cfg.agencyId],
    );
    if (!done)
      throw new DomainError(
        "second_party_review_needed",
        "This case was chosen for a second-party review. A second-party reviewer must record that review before the case goes to supervisory review.",
        409,
      );
  }

  /** The items a second-party reviewer may change: the substantive parts of the review and the FNS-380-1 item 7 disposition. Task lists, document lists and the reviewer's own acceptance flags stay with the first reviewer. */
  static readonly SECOND_PARTY_ITEMS = [
    "disposition",
    "results",
    "findings",
    "narrE",
    "narrF",
    "negativeReview",
    "sq",
    "cmp2",
    "authorized",
  ] as const;

  /**
   * Applies the changes a second-party reviewer recorded to the review (Handbook 310 s.154.6: substantive changes are represented in the QC review record).
   * Each change names an item and the value it has now (`from`), which must match the stored value, and the new value (`to`). The same checks as an ordinary edit run on the new value, then the
   * Determination and file assembly checks run again, and for an active case the evaluator and Z3 are asked again and must agree. If any check fails, nothing is written.
   * `record` runs in the same transaction as the case save, so the review record and the changed case commit together.
   */
  async reviseAtSecondParty(
    p: Principal,
    id: string,
    expectedVersion: number,
    changes: { item: string; from: unknown; to: unknown }[],
    record: (tx: Queryable, versionAfter: number) => Promise<void>,
  ): Promise<number> {
    const r = await this.row(id);
    const s = this.shape(r);
    if (kindAt(this.marks, s.stage) !== "file_assembly")
      throw new DomainError(
        "wrong_stage",
        "A second-party review is recorded while the case is in the reporting stage. Refresh the page to see its stage.",
        409,
      );
    if (s.version !== expectedVersion)
      throw new DomainError(
        "conflict",
        "This case was changed by someone else. Reload and try again.",
        409,
      );
    const items = new Set<string>();
    const patch: Record<string, unknown> = {};
    let disposition: string | undefined;
    for (const c of changes) {
      if (
        !(CaseService.SECOND_PARTY_ITEMS as readonly string[]).includes(c.item)
      )
        throw new DomainError(
          "bad_item",
          `The item "${c.item}" cannot be changed in a second-party review. Choose one of: ${CaseService.SECOND_PARTY_ITEMS.join(", ")}.`,
          400,
        );
      if (items.has(c.item))
        throw new DomainError(
          "duplicate_item",
          `List the item "${c.item}" once, with its current value and its new value.`,
          400,
        );
      items.add(c.item);
      const now =
        c.item === "disposition"
          ? s.disposition
          : s.data[c.item as keyof CaseData];
      if (!isDeepStrictEqual(now ?? null, c.from ?? null))
        throw new DomainError(
          "stale_change",
          `The old value you gave for "${c.item}" is not the value on the case now. Reload the case and list the change again.`,
          409,
        );
      if (c.item === "disposition") {
        this.checkDisposition(r, c.to);
        disposition = c.to as string;
      } else patch[c.item] = c.to;
    }
    const ok = PATCH_SCHEMA.safeParse(patch);
    if (!ok.success)
      throw new DomainError(
        "bad_value",
        ok.error.issues.some((i) => i.code === "custom")
          ? ok.error.issues
              .filter((i) => i.code === "custom")
              .map((i) => i.message)
              .join(" ")
          : "A new value has the wrong type or shape: " +
              ok.error.issues.map((i) => i.path.join(".")).join(", "),
        400,
      );
    if (
      s.data.wageEvidenceReviewId &&
      ok.data.sq &&
      ok.data.sq.earned !== s.data.sq.earned
    )
      throw new DomainError(
        "evidence_attached",
        "The wage figure is tied to a recorded evidence decision. Record a new decision and apply it from Documents and income.",
        409,
      );
    const next: CaseShape = {
      ...s,
      disposition: disposition ?? s.disposition,
      data: { ...s.data, ...ok.data },
    };
    // Same rule as an ordinary edit (Handbook 310 s.622): a change in the excluded variances needs the computation sheet accepted again.
    if (
      s.case_type === "Active" &&
      next.data.cmp2 &&
      s.data.compReviewed &&
      excludedKey(next.data.findings) !== excludedKey(s.data.findings)
    )
      next.data.compReviewed = false;
    // The checks Determination ran, and the evaluator and Z3 agreement, run again on the changed case.
    const V =
      s.case_type === "Negative" ? null : (await this.decided(next)).result;
    if (V) this.requireTolerance(V, next.sample_month);
    const open = [
      ...this.determinationItems(next, V),
      ...fileAssemblyItems(next.data),
    ].filter((i) => !i.ok);
    if (open.length)
      throw new DomainError(
        "checks_failed",
        "The change would leave the review incomplete, so nothing was saved. Fix the items listed, or ask the supervisor to return the case to the reviewer.",
        409,
        open,
      );
    this.hist(
      next.data,
      p,
      `Second-party review changed: ${changes.map((c) => (c.item === "disposition" ? DISPOSITION_LABEL : fieldLabel(c.item))).join(", ")}`,
    );
    const after = await this.db.transaction(async (tx) => {
      const v = await this.save(
        id,
        next.data,
        disposition === undefined ? {} : { disposition },
        expectedVersion,
        tx,
      );
      await record(tx, v);
      return v;
    });
    await this.notify(id);
    return after;
  }

  /**
   * For each case id given, whether the review was found in error, counted as the payment error rate counts it (item 8 of 4, or an amount over the tolerance; 7 CFR 275.12(f)).
   * Only a complete Active review that has reached supervisory review has a result; every other id is missing from the answer, and a null means FNA has not published the tolerance.
   * Run by the report service, which has checked access; it returns no more than a yes or no for each case.
   */
  async foundInError(ids: string[]): Promise<Map<string, boolean | null>> {
    const out = new Map<string, boolean | null>();
    if (!ids.length) return out;
    const rows = await q<CaseRow>(
      this.db,
      `${CASE_WITH_SUPERVISOR} WHERE c.agency_id=$1 AND c.id = ANY($2::text[]) AND c.kind='qc' AND c.case_type='Active' AND c.stage>=$3 AND c.disposition=$4`,
      [this.cfg.agencyId, ids, this.marks.supervisory_review, DISP_COMPLETE],
    );
    for (const row of rows) {
      const f = this.errorFacts(this.shape(row));
      out.set(row.id, f.rated ? f.over + f.under > 0 : null);
    }
    return out;
  }

  // ---------- contact log and draft letters (Handbook field investigation) ----------
  static readonly CONTACT_KINDS = [
    "Phone call",
    "Letter drafted",
    "Email",
    "Interview",
    "Collateral contact",
    "Data match",
    "Household document",
    "State system record",
  ] as const;
  async addContact(
    p: Principal,
    id: string,
    kind: string,
    outcome: string,
    info?: { source?: string; infoDate?: string },
  ) {
    const r = await this.row(id);
    const dec = this.policy.canWorkCase(p, this.ref(r));
    if (!dec.allow) return this.deny(p, "contact.add", id, dec.reason);
    if (!(CaseService.CONTACT_KINDS as readonly string[]).includes(kind))
      throw new DomainError("bad_kind", "Unknown contact type", 400);
    if ((outcome ?? "").trim().length < 3)
      throw new DomainError(
        "outcome_required",
        "Say who was contacted and what came of it",
        400,
      );
    const source = (info?.source ?? "").trim().slice(0, 200) || null;
    const infoDate = (info?.infoDate ?? "").trim() || null;
    if (infoDate && !/^\d{4}-\d{2}-\d{2}$/.test(infoDate))
      throw new DomainError(
        "bad_date",
        "Give the date the information is from as year-month-day",
        400,
      );
    const cid = randomUUID();
    await this.db.query(
      "INSERT INTO contacts (id, agency_id, case_id, kind, outcome, source, info_date, by_user) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        cid,
        this.cfg.agencyId,
        id,
        kind,
        outcome.trim().slice(0, 1000),
        source,
        infoDate,
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "contact.add",
      resourceType: "case",
      resourceId: id,
      outcome: "success",
      detail: { kind },
    });
    return cid;
  }
  /** Draft only. Nothing is sent from this method; mail, email and text go through server/domain/letters.ts and server/domain/notify/. Uses an approved letter template when one exists for the task kind; otherwise returns placeholder text. */
  async draftLetter(p: Principal, id: string, taskKey: string) {
    const r = await this.row(id);
    const dec = this.policy.canWorkCase(p, this.ref(r));
    if (!dec.allow) return this.deny(p, "letter.draft", id, dec.reason);
    const s = this.shape(r);
    const t = s.data.tasks.find(
      (x: CaseData["tasks"][number]) => x.k === taskKey,
    );
    if (!t) throw new DomainError("not_found", "Task not found", 404);
    const [y, m] = s.sample_month.split("-").map(Number);
    const month = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
    const when = t.due ? t.due : "[date]";
    const label = t.label.split(":")[0];
    const isInterview = /interview/i.test(t.label);
    const kind = isInterview ? "interview_request" : "verification_request";
    const tpl = await one<{ id: string; body: string }>(
      this.db,
      `SELECT id, body FROM letter_templates
        WHERE kind = $1 AND language = 'en' AND status = 'approved'
        ORDER BY version DESC LIMIT 1`,
      [kind],
    );
    let body: string;
    let placeholder = true;
    let templateId: string | undefined;
    if (tpl) {
      const mergeValues: Record<string, string> = {
        review_no: String(s.review_no),
        sample_month: month,
        response_due: when,
        sent_on: new Date().toISOString().slice(0, 10),
        household_head: s.data.face?.head ?? "",
        agency_name: this.cfg.agencyId,
      };
      body = tpl.body.replace(
        /\{\{([a-z_]+)\}\}/g,
        (match, key: string) => mergeValues[key] ?? match,
      );
      placeholder = false;
      templateId = tpl.id;
    } else {
      body = isInterview
        ? `Re: SNAP quality control review, case ${s.review_no}\n\nDear household,\n\nYour SNAP case was selected for a routine quality control review of ${month}. A reviewer needs to speak with you to confirm your household's circumstances.\n\nInterview: ${when} at [time] by [phone / in person]\nIf this time does not work, call [QC office number] to reschedule.\n\nPlease have ready: ID, proof of income, rent and utility bills, medical bills (if any).\n\n[State letterhead / signature block]`
        : `Re: SNAP quality control review, case ${s.review_no}\n\nDear household,\n\nTo complete your review we need the following by ${when}:\n  - ${label}\n  - Any pay stubs, benefit letters, lease, utility and medical bills for ${month}\n\nSend by mail, upload or drop off at [address]. Call [QC office number] with questions.\n\n[State letterhead / signature block]`;
    }
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "letter.draft",
      resourceType: "case",
      resourceId: id,
      outcome: "success",
      detail: { task: taskKey, templateId },
    });
    return {
      body,
      placeholder,
      sent: false,
      ...(templateId ? { templateId } : {}),
    };
  }

  // ---------- proof script (X-10.3) ----------
  /** A script an outside solver can check: the worksheet result of one side (the reviewer's figures or the State's) follows from the rules in force for the sample month and this case's figures. Carries household figures, so it is case data. */
  async proof(p: Principal, id: string, side: "reviewer" | "state") {
    const r = await this.row(id);
    const dec = this.policy.canReadCase(p, this.ref(r));
    if (!dec.allow) return this.deny(p, "case.proof", id, dec.reason);
    const s = this.shape(r);
    if (s.case_type === "Negative")
      throw new DomainError(
        "not_applicable",
        "A negative case review has no benefit worksheet to prove",
        409,
      );
    const ctx = this.ctx(s.sample_month);
    const out = proveResult(
      ctx.rules,
      calcFacts(side === "state" ? s.data.ew : s.data.sq, ctx),
      ctx.scope,
      [...CALC_TARGETS],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "case.proof",
      resourceType: "case",
      resourceId: id,
      outcome: "success",
      detail: {
        side,
        ruleSetHash: out.ruleSetHash,
        rules: out.rulesUsed.length,
      },
    });
    return {
      side,
      sampleMonth: s.sample_month,
      ruleSetHash: out.ruleSetHash,
      expected: "unsat",
      rulesUsed: out.rulesUsed,
      claimed: out.claimed,
      smt: out.smt,
    };
  }

  // ---------- case record preview ----------
  /** What this case would carry into the FNS-380-1 record. Field names follow the Handbook item numbers; the record layout itself is unverified. Items 7, 11 and 20 to 67 (household schedule, members, income) come from what the reviewer entered, and a blank item is null. Items 48, 50 and 51 (relationship, sex, race) are what the reviewer entered, never inferred, and no score or model reads them. Items 6, 33 and 68 to 76 are not collected. The SNAP-QCS export does not read these items yet. */
  async recordPreview(p: Principal, id: string) {
    const r = await this.row(id);
    const dec = this.policy.canReadCase(p, this.ref(r), REVIEW);
    if (!dec.allow) return this.deny(p, "record.preview", id, dec.reason);
    const s = this.shape(r);
    const V = s.case_type === "Negative" ? null : await this.vary(s);
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "record.preview",
      resourceType: "case",
      resourceId: id,
      outcome: "success",
    });
    return {
      layoutVerified: false,
      mode: "preview only; nothing is transmitted from this view",
      record: {
        ...schedulePreview(s.data.schedule, {
          disposition: s.disposition,
          item8: V ? V.item8 : null,
          item9Recorded: !!V && V.authorizedCents !== null,
        }),
        review_no: s.review_no,
        case_number: s.case_number,
        sample_month: s.sample_month,
        review_type: s.case_type,
        item8_finding: V ? V.item8 : null,
        item10_error_amount: V ? wholeDollars(V.amt) : 0,
        qc_allotment: V ? wholeDollars(V.b.allot) : null,
        item9_allotment_under_review:
          V && V.authorizedCents !== null
            ? wholeDollars(V.authorizedCents)
            : null,
        ew_recomputed_allotment: V ? wholeDollars(V.a.allot) : null,
        item71_allotment_test: V ? V.item71 : null,
        // Section 2 holds the variances that count (Handbook 310 s.181.2), and a cause 8 variance, which FNS-380-1 Item 14 says "must be recorded".
        findings: s.data.findings
          .filter(
            (f) =>
              !f.exclusion ||
              f.cause === EXCLUDED_CAUSE ||
              f.exclusion.rule === FEDERAL_SOURCE_RULE,
          )
          .map((f: Finding) => ({
            item12_element: f.elem,
            item13_nature: f.nature,
            item14_cause: f.cause,
            item15_finding: f.finding,
            item16_amount: wholeDollars(f.amount),
            item17_discovery: f.discovery,
            item18_verified: f.verified,
            item19_occurrence: f.occurrence,
          })),
        due_by: s.due_date,
        cleared_by: s.cleared_by,
        cleared_by_name: r.cleared_by_name,
        transmitted_at: s.transmitted_at,
      },
    };
  }

  // ---------- model suggestion decisions (HG-2): human accepts or rejects ----------
  async decideSuggestion(
    p: Principal,
    taskId: string,
    accept: boolean,
    reason: string,
  ) {
    const t = await one<{
      id: string;
      agency_id: string;
      gate_id: string;
      kind: string;
      case_id: string | null;
      required_role: string;
      assignee_id: string | null;
      status: "open" | "decided" | "withdrawn";
      payload: string;
      decision: string | null;
      reason: string | null;
      decided_by: string | null;
      created_at: Date;
      decided_at: Date | null;
    }>(this.db, "SELECT * FROM hitl_tasks WHERE id=$1 AND agency_id=$2", [
      taskId,
      this.cfg.agencyId,
    ]);
    if (!t) throw new DomainError("not_found", "Task not found", 404);
    if (!["HG-2", "HG-4"].includes(t.gate_id))
      throw new DomainError(
        "wrong_gate",
        "Use the dedicated workflow for this decision",
        400,
      );
    const r = await this.row(t.case_id!);
    const dec = this.policy.canDecide(p, t.gate_id, { case: this.ref(r) });
    const g = this.cfg.humanGates.find((x) => x.id === t.gate_id)!;
    if (!dec.allow)
      return this.deny(p, "hitl.decide", t.case_id!, dec.reason, dec.rule);
    if (r.reviewer_id !== p.id)
      return this.deny(
        p,
        "hitl.decide",
        t.case_id!,
        "task belongs to the assigned reviewer",
      );
    if (t.status !== "open")
      throw new DomainError("already_decided", "Task already decided", 409);
    if (g.reasonRequired && !(reason ?? "").trim())
      throw new DomainError("reason_required", "A reason is required", 400);
    const s = this.shape(r);
    this.hist(
      s.data,
      p,
      `${t.gate_id === "HG-4" ? "Intake exception" : "Model suggestion"} ${accept ? "accepted" : "rejected"}: ${reason}`,
    );
    // The decision, the case history and the audit entry go together, on the version read above: a save in between is refused and the task stays open.
    const notify = await this.db.transaction(async (tx) => {
      const decided = await q(
        tx,
        "UPDATE hitl_tasks SET status='decided', decision=$2, reason=$3, decided_by=$4, decided_at=now() WHERE id=$1 AND status='open' RETURNING id",
        [taskId, accept ? "accepted" : "rejected", reason, p.id],
      );
      if (!decided.length)
        throw new DomainError("already_decided", "Task already decided", 409);
      await this.save(r.id, s.data, {}, r.version, tx);
      return this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "hitl.decide",
        resourceType: "case",
        resourceId: r.id,
        outcome: "success",
        detail: { gate: t.gate_id, accept, reason },
      });
    });
    notify();
  }

  // ---------- supervisory review (HG-3): clear or return ----------
  async clearance(
    p: Principal,
    id: string,
    body: {
      decision: "cleared" | "returned";
      comment?: string;
      eligibilityExchangeId?: string;
      eligibilityReviewedVersion?: number;
      amendments?: {
        field: string;
        from: unknown;
        to: unknown;
        reason: string;
      }[];
    },
  ) {
    const r = await this.row(id);
    if (
      !this.policy.canReadCase(p, this.ref(r)).allow ||
      !this.policy.has(
        p,
        body.decision === "cleared" ? "case:clear" : "case:return",
      )
    )
      return this.deny(
        p,
        "case.clearance",
        id,
        "You do not have permission to make this decision on this review.",
      );
    if (r.stage !== this.marks.supervisory_review)
      throw new DomainError(
        "wrong_stage",
        "This case is not waiting for supervisory review. Refresh the page to see its stage.",
        409,
      );
    const dec = this.policy.canDecide(p, "HG-3", { case: this.ref(r) });
    if (!dec.allow) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "case.clearance",
        resourceType: "case",
        resourceId: id,
        outcome: "deny",
        detail: { reason: dec.reason, rule: dec.rule },
      });
      throw new DomainError(
        dec.needsStepUp ? "step_up_required" : "forbidden",
        dec.reason,
        dec.needsStepUp ? 401 : 403,
      );
    }
    // FNS Handbook 310 s.154.6 review: the person who recorded the second-party review of this case does not also clear it.
    const second = await one(
      this.db,
      "SELECT 1 AS yes FROM second_party_reviews WHERE case_id=$1 AND agency_id=$2 AND reviewer_id=$3 LIMIT 1",
      [id, this.cfg.agencyId, p.id],
    );
    if (second) {
      const why =
        "You recorded the second-party review of this case, so another supervisor must clear it or return it.";
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "case.clearance",
        resourceType: "case",
        resourceId: id,
        outcome: "deny",
        detail: { reason: why, rule: "second-party-reviewer-is-not-clearer" },
      });
      throw new DomainError("forbidden", why, 403);
    }
    const s = this.shape(r);
    const cl = this.cfg.workflow.supervisoryReview;
    const am = body.amendments ?? [];
    let frozen:
      | {
          inputHash: string;
          ruleSetHash: string;
          questions: number;
          scriptSha256: string[];
          exclusions?: unknown[];
        }
      | undefined;
    if (
      body.decision === "returned" &&
      cl.returnRequiresComment &&
      !(body.comment ?? "").trim()
    )
      throw new DomainError(
        "comment_required",
        "Enter a comment that says what the reviewer must reconsider.",
        400,
      );
    if (am.length) {
      if (!this.policy.has(p, "case:amend:unit"))
        return this.deny(p, "case.amend", id, "role cannot amend");
      for (const a of am)
        if (!(a.reason ?? "").trim())
          throw new DomainError(
            "amend_reason",
            "Every amendment needs a recorded reason",
            400,
          );
    }
    for (const a of am) {
      if (!["narrE", "narrF"].includes(a.field))
        throw new DomainError(
          "amend_field",
          `Field ${a.field} cannot be amended at supervisory review`,
          400,
        );
      if (body.decision === "cleared")
        s.data[a.field as "narrE" | "narrF"] = String(a.to);
    }
    // The rules in force can change after Determination, so clearing checks each recorded exclusion again, before anything is written.
    if (body.decision === "cleared") {
      const open = this.exclusionItems(s).filter((i) => !i.ok);
      if (open.length) {
        await this.audit.append({
          actorId: p.id,
          actorRoles: p.roles,
          action: "case.clearance",
          resourceType: "case",
          resourceId: id,
          outcome: "deny",
          detail: {
            reason: "exclusion_not_met",
            items: open.map((i) => i.text),
          },
        });
        throw new DomainError(
          "exclusion_not_met",
          "Return the case to the reviewer: a recorded exclusion does not meet its test",
          409,
          open,
        );
      }
    }
    // One transaction: the clearance row, the HG-3 decision, the frozen result, the stage change, its event and the audit entry commit together or not at all.
    const notify = await this.db.transaction(async (tx) => {
      // Two decisions on one case take turns: the row lock makes the second wait, and it is refused unless the case is still the one this decision read, in supervisory review.
      const now = await one<{ stage: number; version: number }>(
        tx,
        "SELECT stage, version FROM cases WHERE id=$1 AND agency_id=$2 FOR UPDATE",
        [id, this.cfg.agencyId],
      );
      if (
        now?.stage !== this.marks.supervisory_review ||
        now.version !== r.version
      )
        throw new DomainError(
          "conflict",
          "This case was changed by someone else. Reload and try again.",
          409,
        );
      if (
        body.eligibilityExchangeId &&
        body.eligibilityReviewedVersion !== r.version
      )
        throw new DomainError(
          "conflict",
          "The case changed after it was opened for review. Reload before linking the calculation.",
          409,
        );
      const linkedAdvice = body.eligibilityExchangeId
        ? await this.advisoryForClearance(tx, s, body.eligibilityExchangeId)
        : undefined;
      const clearance = await one<{ id: number }>(
        tx,
        "INSERT INTO clearances (agency_id, case_id, reviewer_id, clearer_id, decision, comment, amendments) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
        [
          this.cfg.agencyId,
          id,
          r.reviewer_id,
          p.id,
          body.decision,
          body.comment ?? "",
          JSON.stringify(am),
        ],
      );
      if (linkedAdvice)
        await tx.query(
          `INSERT INTO case_clearance_eligibility_evidence
           (clearance_id,agency_id,case_id,exchange_id,exchange_created_at,advice,reviewed_case_version)
           VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7)`,
          [
            clearance!.id,
            this.cfg.agencyId,
            id,
            body.eligibilityExchangeId,
            linkedAdvice.at,
            JSON.stringify(linkedAdvice.advice),
            r.version,
          ],
        );
      await tx.query(
        "UPDATE hitl_tasks SET status='decided', decision=$2, reason=$3, decided_by=$4, decided_at=now() WHERE case_id=$1 AND gate_id='HG-3' AND status='open'",
        [id, body.decision, body.comment ?? "", p.id],
      );
      if (body.decision === "returned") {
        s.data.returnComment = body.comment;
        this.hist(s.data, p, `Returned for reconsideration: ${body.comment}`);
        await this.save(
          id,
          s.data,
          { stage: this.marks.determination },
          r.version,
          tx,
        );
        await this.eventIn(
          tx,
          p,
          id,
          "stage",
          this.stageName(r.stage),
          this.stageName(this.marks.determination),
          "return",
          body.comment,
        );
      } else {
        this.hist(
          s.data,
          p,
          `A supervisor cleared the case${am.length ? ` with ${am.length} recorded ${am.length === 1 ? "amendment" : "amendments"}` : ""}`,
        );
        frozen = await this.freezeResult(p, r, s, tx);
        await this.save(
          id,
          s.data,
          {
            stage: this.marks.cleared,
            cleared_by: p.id,
            cleared_at: new Date().toISOString(),
          },
          r.version,
          tx,
        );
        await this.eventIn(
          tx,
          p,
          id,
          "stage",
          this.stageName(r.stage),
          this.stageName(this.marks.cleared),
          "normal",
          "A supervisor cleared the case",
        );
      }
      return this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "case.clearance",
        resourceType: "case",
        resourceId: id,
        outcome: "success",
        detail: {
          decision: body.decision,
          amendments: am.length,
          ...(linkedAdvice
            ? {
                eligibilityExchangeId: body.eligibilityExchangeId,
                eligibilityCalculationHash: linkedAdvice.advice.calculationHash,
                eligibilityReviewedVersion: r.version,
                clearanceId: clearance!.id,
              }
            : {}),
          ...(frozen ? { frozen } : {}),
        },
      });
    });
    notify();
    await this.notify(id);
  }

  /** DE-2.5: moving a case more than one step forward, or back, is not done by the normal buttons. A permitted role does it with a reason. It can never move a case into or past supervisory review. */
  async moveStage(
    p: Principal,
    id: string,
    toStage: number,
    reason: string,
    version: number,
  ) {
    if (!this.policy.has(p, "case:move_stage"))
      return this.deny(
        p,
        "case.move_stage",
        id,
        "no permission to move a case between stages",
      );
    const why = (reason ?? "").trim();
    if (why.length < 5)
      throw new DomainError(
        "reason_required",
        "Give the reason for moving this case",
        400,
      );
    const r = await this.row(id);
    const dec = this.policy.canReadCase(p, this.ref(r));
    if (!dec.allow) return this.deny(p, "case.move_stage", id, dec.reason);
    if (
      !Number.isInteger(toStage) ||
      toStage < 0 ||
      toStage >= this.marks.supervisory_review
    )
      throw new DomainError(
        "bad_stage",
        "A case can only be moved to a stage before supervisory review",
        400,
      );
    if (r.stage >= this.marks.supervisory_review)
      return this.deny(
        p,
        "case.move_stage",
        id,
        "A case in or past supervisory review cannot be moved this way",
      );
    if (toStage === r.stage)
      throw new DomainError(
        "no_change",
        "The case is already in that stage",
        400,
      );
    const s = this.shape(r);
    this.hist(
      s.data,
      p,
      `Stage moved from ${this.stageName(r.stage)} to ${this.stageName(toStage)}: ${why}`,
    );
    await this.save(id, s.data, { stage: toStage }, version);
    await this.event(
      p,
      id,
      "stage",
      this.stageName(r.stage),
      this.stageName(toStage),
      "skip",
      why,
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "case.move_stage",
      resourceType: "case",
      resourceId: id,
      outcome: "success",
      detail: {
        from: this.stageName(r.stage),
        to: this.stageName(toStage),
        reason: why,
      },
    });
  }

  /** A supervisor reopens a cleared case that is not yet sent to the Federal office, with a reason. The case goes back to supervisory review and the next clearing freezes a new round.
   *  It needs `case:reopen`, the HG-3 checks (a person, AAL2, a fresh second step) and SOD-8 (not the case's reviewer). A released case is reopened only by a Regional Office return.
   *  An unsent upload file that holds the case is withdrawn, since its file text came from the old round. Every reopen and every refused reopen is audited with its reason. */
  async reopen(
    p: Principal,
    id: string,
    reason: string | undefined,
  ): Promise<{ stage: string; withdrawn: string[] }> {
    const why = (reason ?? "").trim();
    const refuse = async (
      code: string,
      message: string,
      status: number,
      rule?: string,
    ): Promise<never> => {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "case.reopen",
        resourceType: "case",
        resourceId: id,
        outcome: "deny",
        // A key with no value is left out: canonical() in server/audit/chain.ts writes undefined as bare text, which is not JSON.
        detail: { refused: message, reason: why, ...(rule ? { rule } : {}) },
      });
      throw new DomainError(code, message, status);
    };
    if (p.kind !== "human" || !this.policy.has(p, "case:reopen"))
      return refuse(
        "forbidden",
        "Your role cannot reopen a case. Ask a QC supervisor.",
        403,
      );
    const dec = this.policy.canDecide(p, "HG-3");
    if (!dec.allow)
      return refuse(
        dec.needsStepUp ? "step_up_required" : "forbidden",
        dec.reason,
        dec.needsStepUp ? 401 : 403,
        dec.rule,
      );
    const r = await this.row(id);
    const read = this.policy.canReadCase(p, this.ref(r));
    if (!read.allow) return refuse("forbidden", read.reason, 403, read.rule);
    const sod = this.policy.sod(p, "case:reopen", this.ref(r));
    if (!sod.allow) return refuse("forbidden", sod.reason, 403, sod.rule);
    if (why.length < 5)
      return refuse(
        "reason_required",
        "Write the reason for reopening this case.",
        400,
      );
    if (r.stage === this.marks.released)
      return refuse(
        "already_released",
        "This case was sent to the Federal office, so it cannot be reopened. Record the Regional Office return instead.",
        409,
      );
    if (r.stage !== this.marks.cleared)
      return refuse(
        "wrong_stage",
        "Only a cleared case can be reopened. Refresh the page to see its stage.",
        409,
      );
    const s = this.shape(r);
    const from = this.stageName(r.stage),
      to = this.stageName(this.marks.supervisory_review);
    this.hist(s.data, p, `Reopened and sent back to ${to}: ${why}`);
    const conflict =
      "This case was changed by someone else. Reload and try again.";
    let done: { withdrawn: string[]; notify: () => void };
    try {
      done = await this.db.transaction(async (tx) => {
        // The cases trigger lets this one case, and only this change, past the cleared-case lock (schema.sql, cases_protect_findings).
        await tx.query("SELECT set_config('qcp.case_reopen', $1, true)", [id]);
        const moved = await tx.query(
          "UPDATE cases SET stage=$2, data=$3, cleared_by=NULL, cleared_at=NULL, version=version+1 WHERE id=$1 AND agency_id=$4 AND stage=$5 RETURNING id",
          [
            id,
            this.marks.supervisory_review,
            JSON.stringify(s.data),
            this.cfg.agencyId,
            this.marks.cleared,
          ],
        );
        if (!moved.rows.length)
          throw new DomainError("conflict", conflict, 409);
        await tx.query(
          "INSERT INTO case_events (agency_id,case_id,kind,from_value,to_value,how,reason,by_user) VALUES ($1,$2,'stage',$3,$4,'reopen',$5,$6)",
          [this.cfg.agencyId, id, from, to, why, p.id],
        );
        if (this.cfg.workflow.supervisoryReview.enabled)
          await tx.query(
            "INSERT INTO hitl_tasks (id, agency_id, gate_id, kind, case_id, required_role, payload) VALUES ($1,$2,$3,$4,$5,$6,$7)",
            [
              randomUUID(),
              this.cfg.agencyId,
              "HG-3",
              "supervisory-review",
              id,
              rolesFor(this.cfg, "supervisor")[0],
              JSON.stringify({
                item8: r.item8,
                amount: r.error_amount,
                disposition: r.disposition,
                reopened: why,
              }),
            ],
          );
        const w = await tx.query<{ id: string }>(
          "UPDATE transmittals SET status='withdrawn' WHERE agency_id=$1 AND status IN ('drafted','approved') AND case_ids::jsonb @> jsonb_build_array($2::text) RETURNING id",
          [this.cfg.agencyId, id],
        );
        const withdrawn = w.rows.map((x) => x.id);
        if (withdrawn.length)
          await tx.query(
            "DELETE FROM transmittal_review_reservations WHERE agency_id=$1 AND transmittal_id = ANY($2::text[])",
            [this.cfg.agencyId, withdrawn],
          );
        // The success entry commits with the move, so a reopen is never left unaudited (AU-12).
        const notify = await this.audit.appendIn(tx, {
          actorId: p.id,
          actorRoles: p.roles,
          action: "case.reopen",
          resourceType: "case",
          resourceId: id,
          outcome: "success",
          detail: { reason: why, from, to, withdrawn },
        });
        return { withdrawn, notify };
      });
    } catch (e) {
      // A change in between rolls the move back; the refusal row is written after the rollback, so it stays.
      if (e instanceof DomainError && e.code === "conflict")
        return refuse("conflict", conflict, 409);
      throw e;
    }
    const { withdrawn } = done;
    done.notify();
    await this.notify(id);
    return { stage: to, withdrawn };
  }

  async hitlQueue(p: Principal) {
    const rows = await q<{
      id: string;
      agency_id: string;
      gate_id: string;
      kind: string;
      case_id: string | null;
      required_role: string;
      assignee_id: string | null;
      status: "open" | "decided" | "withdrawn";
      payload: string;
      decision: string | null;
      reason: string | null;
      decided_by: string | null;
      created_at: Date;
      decided_at: Date | null;
      review_no: string;
      case_number: string;
      case_type: "Active" | "Negative";
      office: string;
      due_date: Date;
      stage: number;
      reviewer_id: string | null;
      reviewer_supervisor_id: string | null;
      reviewer_name: string | null;
    }>(
      this.db,
      `SELECT t.*, c.review_no, c.case_number, c.case_type, c.office, c.due_date, c.stage,
              c.reviewer_id, u.supervisor_id AS reviewer_supervisor_id, u.display_name AS reviewer_name
       FROM hitl_tasks t
       JOIN cases c ON c.id=t.case_id AND c.agency_id=t.agency_id
       LEFT JOIN users u ON u.id=c.reviewer_id AND u.agency_id=c.agency_id
       WHERE t.agency_id=$1 AND t.status='open'
       ORDER BY t.created_at, t.id`,
      [this.cfg.agencyId],
    );
    const out = rows
      .filter((t) => {
        if (
          !p.roles.includes(t.required_role) &&
          !this.policy.isSoftwareOwner(p)
        )
          return false;
        if (rolesFor(this.cfg, "reviewer").includes(t.required_role))
          return t.reviewer_id === p.id;
        if (t.gate_id === "HG-3")
          return (
            t.case_id !== null &&
            t.stage === this.marks.supervisory_review &&
            this.policy.has(p, "hitl:queue:unit") &&
            this.policy.hasAny(p, ["case:clear", "case:return"]) &&
            this.policy.canReadCase(p, { ...t, id: t.case_id }).allow
          );
        return true;
      })
      .map((t) => ({
        id: t.id,
        gate: t.gate_id,
        kind: t.kind,
        caseId: t.case_id,
        reviewNo: t.review_no,
        caseNumber: t.case_number,
        office: t.office,
        payload: JSON.parse(t.payload),
        createdAt: t.created_at,
        ...(t.gate_id === "HG-3"
          ? {
              reviewerName: t.reviewer_name,
              due: ymd(t.due_date),
              caseType: t.case_type,
              independentReviewRequired: !this.policy.sod(
                p,
                "case:clear",
                t.case_id ? { ...t, id: t.case_id } : undefined,
              ).allow,
            }
          : {}),
      }));
    return out;
  }

  /** A case moved forward by hand (moveStage) skips the checks of the stages it passed. Before a result is frozen, the field investigation, Determination and file assembly checks run again on the case as it is. */
  private requireEarlierSteps(s: CaseShape, V: Variance | null) {
    const open = (["field_work", "determination", "file_assembly"] as const)
      .flatMap((k) => this.gate({ ...s, stage: this.marks[k] }, V).items)
      .filter((i) => !i.ok);
    if (open.length)
      throw new DomainError(
        "gate_open",
        `This case cannot be cleared until the earlier steps are finished: ${open.map((i) => i.text).join("; ")}. Return it to the reviewer.`,
        409,
        open,
      );
  }

  // ---------- transmittal (HG-5) ----------
  /** Freezes what the case was cleared with: the result, a hash of the inputs, and the dated rules and evidence tiers behind it. */
  private async freezeResult(
    p: Principal,
    r: CaseRow,
    s: CaseShape,
    db: Queryable,
  ) {
    if (s.case_type === "Negative") {
      this.requireEarlierSteps(s, null);
      return this.freezeNegative(p, r, s, db);
    }
    const ctx = this.ctx(s.sample_month);
    const D = await this.decided(s, db, ctx);
    const V = D.result;
    this.requireEarlierSteps(s, V);
    this.requireTolerance(V, s.sample_month);
    if (V.authorizedCents === null)
      throw new DomainError(
        "authorized_missing",
        "Record the allotment the agency authorized for the sample month before this case is cleared",
        409,
      );
    // Each recorded exclusion's test: its rules go into the frozen trace, and its result, window and early-start setting entry into the audit entry.
    const exclusions = this.exclusionResults(s);
    const seen = new Set(V.trace.map((t) => t.id));
    const exclusionTrace = exclusions
      .flatMap((x) => x.trace ?? [])
      .filter((t) => !seen.has(t.id) && !!seen.add(t.id));
    const used = [...V.trace, ...exclusionTrace];
    const weak = unsignedWeakRules(used);
    if (weak.length)
      throw new DomainError(
        "weak_evidence_rules",
        `This case cannot be cleared yet. It uses rules no one has checked against their source: ${weak.join(", ")}. Ask the rules owner to check them, then clear the case again`,
        409,
      );
    const trace = used.map((t) => ({
      id: t.id,
      title: t.title,
      jurisdiction: t.jurisdiction,
      effectiveFrom: t.effectiveFrom,
      effectiveTo: t.effectiveTo ?? null,
      tier: t.tier,
      belowTier: t.belowTier,
      citation: t.citation,
      value: t.value,
    }));
    const inputHash = frozenInputHash(s);
    const ruleSetHash = createHash("sha256")
      .update(stableJson(trace))
      .digest("hex");
    const round = await this.frozenRound("case_results", r.id, db);
    await db.query(
      "INSERT INTO case_results (case_id, round, agency_id, item8, allotment_cents, error_amount_cents, below_tier, item71, input_hash, rule_trace, rule_set_hash, frozen_by, evidence_review_id, evidence_calculation) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb) ON CONFLICT (case_id, round) DO NOTHING",
      [
        r.id,
        round,
        this.cfg.agencyId,
        V.item8,
        V.authorizedCents,
        V.amt,
        trace.some((t) => t.belowTier),
        V.item71,
        inputHash,
        JSON.stringify(trace),
        ruleSetHash,
        p.id,
        s.data.wageEvidenceReviewId ?? null,
        s.data.wageEvidenceReviewId
          ? JSON.stringify(this.evidenceCalculation(s, D, ctx))
          : null,
      ],
    );
    // The audit chain commits to what the cleared result used: its inputs, its rules, each recorded exclusion's result, and each script Z3 answered.
    return {
      inputHash,
      ruleSetHash,
      ...(exclusions.length
        ? {
            exclusions: exclusions.map((x) => ({
              finding: x.finding,
              rule: x.rule,
              citation: x.citation,
              met: x.met,
              ...(x.window
                ? {
                    window: x.window,
                    earlyImplementation: x.earlyImplementation ?? null,
                  }
                : {}),
            })),
          }
        : {}),
      questions: D.proofs.length,
      scriptSha256: D.proofs.map((x) => x.scriptSha256),
    };
  }
  /** A cleared negative case keeps the FNS-245 findings it was cleared with (Handbook 310 s.1370: findings cannot change once released). One row per round, as for active cases. */
  private async freezeNegative(
    p: Principal,
    r: CaseRow,
    s: CaseShape,
    db: Queryable,
  ) {
    const nr = s.data.negativeReview ?? {};
    const complete = s.disposition === DISP_COMPLETE;
    const used = this.qc.negativeDecisionTrace(s.sample_month, {
      saveExclusion: nr.saveExclusion,
      notCompleteReason:
        s.disposition === DISP_INCOMPLETE ? nr.notCompleteReason : undefined,
    });
    const weak = unsignedWeakRules(used);
    if (weak.length)
      throw new DomainError(
        "weak_evidence_rules",
        `This case cannot be cleared yet. It uses rules no one has checked against their source: ${weak.join(", ")}. Ask the rules owner to check them, then clear the case again`,
        409,
      );
    const saveExcluded = this.saveExcluded(s);
    const inputHash = frozenInputHash(s, saveExcluded);
    const round = await this.frozenRound("negative_case_results", r.id, db);
    await db.query(
      "INSERT INTO negative_case_results (case_id, round, agency_id, disposition, finding, action_type, notice, reason, reason_valid, expanded, other_reason, save_exclusion, variances, input_hash, frozen_by, fns245_report) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) ON CONFLICT (case_id, round) DO NOTHING",
      [
        r.id,
        round,
        this.cfg.agencyId,
        s.disposition,
        complete ? currentNegativeFinding(s) : null,
        s.data.fns245?.actionType ?? null,
        nr.notice ?? null,
        nr.reason ?? null,
        nr.reasonValid ?? null,
        nr.expanded ?? null,
        nr.otherReason ?? null,
        complete && nr.saveExclusion
          ? JSON.stringify({ facts: nr.saveExclusion, met: saveExcluded })
          : null,
        complete && nr.variances?.length ? JSON.stringify(nr.variances) : null,
        inputHash,
        p.id,
        JSON.stringify(negativeExportCase(s)),
      ],
    );
    return { inputHash, ruleSetHash: "", questions: 0, scriptSha256: [] };
  }

  /** The round a freeze writes to: a new round only when the case was returned by the Regional Office or reopened by a supervisor since the last frozen one, so a retry finds the same frozen result and rounds never collide. */
  private async frozenRound(
    table: keyof typeof LAST_FROZEN_SQL,
    caseId: string,
    db: Queryable = this.db,
  ): Promise<number> {
    const last = await one<{ round: number; frozen_at: Date }>(
      db,
      LAST_FROZEN_SQL[table],
      [caseId],
    );
    if (!last) return 1;
    const sentBack = await one(
      db,
      "SELECT 1 FROM regional_outcomes WHERE case_id=$1 AND outcome='returned' AND at > $2 UNION ALL SELECT 1 FROM case_events WHERE case_id=$1 AND kind='stage' AND how='reopen' AND at > $2 LIMIT 1",
      [caseId, last.frozen_at],
    );
    return Number(last.round) + (sentBack ? 1 : 0);
  }

  private async exportRows(
    db: Queryable,
    rows: CaseTableRow[],
  ): Promise<{ cases: ExportCase[]; rounds: number[] }> {
    const frozen = new Map<string, FrozenResult>();
    for (const f of await q<FrozenResult>(
      db,
      "SELECT DISTINCT ON (case_id) * FROM case_results WHERE agency_id=$1 AND case_id = ANY($2::text[]) ORDER BY case_id, round DESC",
      [this.cfg.agencyId, rows.map((r) => r.id)],
    ))
      frozen.set(f.case_id, f);
    const missing = rows
      .filter((r) => !frozen.has(r.id))
      .map((r) => r.review_no);
    if (missing.length)
      throw new DomainError(
        "no_frozen_result",
        `These cases have no result frozen at supervisory review: ${missing.join(", ")}`,
        409,
      );
    // 7 CFR 275.12(g) and 275.21(a): every sampled active case is accounted for with its stored disposition, never an assumed one.
    const undisposed = rows
      .filter((r) => !r.disposition)
      .map((r) => r.review_no);
    if (undisposed.length)
      throw new DomainError(
        "no_disposition",
        `These cases have no disposition recorded: ${undisposed.join(", ")}. Record the disposition (Form FNS-380-1 item 7) on each case, then make the upload file again.`,
        409,
      );
    // 380.A.LAC is the local agency code. It is never derived from the office name: a case without one stops the file.
    const noCode = rows
      .filter((r) => !r.local_agency_code)
      .map((r) => r.review_no);
    if (noCode.length)
      throw new DomainError(
        "no_local_agency_code",
        `These cases have no local agency code: ${noCode.join(", ")}. Give each case its three-digit local agency code, then make the upload file again.`,
        409,
      );
    const weak = [
      ...new Set(
        rows.flatMap((r) => {
          const s = this.shape(r);
          const F = frozen.get(r.id)!;
          const trace = Array.isArray(F.rule_trace)
            ? F.rule_trace
            : typeof F.rule_trace === "string"
              ? (JSON.parse(F.rule_trace) as {
                  id: string;
                  tier: number;
                  verifiedBy?: string;
                }[])
              : [];
          return this.qc.unsignedWeakInFrozenTrace(trace, s.sample_month);
        }),
      ),
    ];
    if (weak.length)
      throw new DomainError(
        "weak_evidence_rules",
        `The upload file cannot be made yet. Cleared reviews use rules no one has checked against their source: ${weak.join(", ")}. Ask the rules owner to check them, then make the file again.`,
        409,
      );
    const ref = await this.staffRefs(db, rows);
    const cases = rows.map((r) => {
      const s = this.shape(r);
      const F = frozen.get(r.id)!;
      const [y, m] = s.sample_month.split("-");
      return {
        reviewNo: s.review_no,
        caseNumber: s.case_number,
        lac: r.local_agency_code ?? "",
        sampleMonth: `${m}${y}`,
        reviewer: ref.get(s.reviewer_id ?? "") ?? "",
        supervisor: ref.get(s.cleared_by ?? "") ?? "",
        assignedDate: s.assigned_date ?? "",
        completedDate: s.cleared_at
          ? todayYmd(
              this.cfg.accountManagement.workHours.timeZone,
              new Date(s.cleared_at),
            )
          : "",
        clearedDate: s.cleared_at
          ? todayYmd(
              this.cfg.accountManagement.workHours.timeZone,
              new Date(s.cleared_at),
            )
          : "",
        disposition: r.disposition!,
        // FNS-380-1 item 7: a case coded 2, 3 or 4 carries no finding (item 8) or error amount (item 10); item 9 is still entered.
        ...(r.disposition === DISP_COMPLETE
          ? {
              item8: Number(F.item8),
              errorAmount: wholeDollars(Number(F.error_amount_cents)),
            }
          : { item8: null, errorAmount: null }),
        allotment: wholeDollars(Number(F.allotment_cents)),
      };
    });
    return { cases, rounds: rows.map((r) => frozen.get(r.id)!.round) };
  }
  /** FNS-380 Section A names the reviewer and the supervisor by the agency's staff reference number (users.staff_ref), never by the platform's internal user id. A case whose reviewer or supervisor has none stops the file, naming each person. */
  private async staffRefs(
    db: Queryable,
    rows: CaseTableRow[],
  ): Promise<Map<string, string>> {
    const ids = [
      ...new Set(rows.flatMap((r) => [r.reviewer_id, r.cleared_by])),
    ].filter((x): x is string => !!x);
    const people = await q<{
      id: string;
      display_name: string;
      staff_ref: string | null;
    }>(
      db,
      "SELECT id, display_name, staff_ref FROM users WHERE agency_id=$1 AND id = ANY($2::text[])",
      [this.cfg.agencyId, ids],
    );
    const ref = new Map<string, string>(
      people.flatMap((u) =>
        u.staff_ref?.trim() ? [[u.id, u.staff_ref.trim()] as const] : [],
      ),
    );
    const name = new Map(people.map((u) => [u.id, u.display_name]));
    const missing = rows.flatMap((r) =>
      (
        [
          [r.reviewer_id, "reviewer"],
          [r.cleared_by, "supervisor"],
        ] as const
      ).flatMap(([id, job]) =>
        ref.has(id ?? "")
          ? []
          : [
              `${id ? (name.get(id) ?? "A person") : "No one"} (${job} on review ${r.review_no})`,
            ],
      ),
    );
    if (missing.length)
      throw new DomainError(
        "staff_ref_missing",
        `The Federal upload file names each reviewer and supervisor by staff reference number. These have none: ${missing.join("; ")}. Ask the agency administrator to add the number to each account, then make the file again.`,
        409,
      );
    return ref;
  }
  async draftTransmittal(
    p: Principal,
    fy: number,
    caseType: "Active" | "Negative" = "Active",
  ) {
    if (!this.policy.has(p, "transmit:create"))
      return this.deny(
        p,
        "transmittal.draft",
        undefined,
        "Only the State QC director can make the Federal upload file",
      );
    const options = {
      fy,
      jurisdictionFips: this.cfg.brand.jurisdictionFips,
      jurisdictionName: this.cfg.brand.jurisdictionName,
    };
    const id = randomUUID();
    const agencyId = this.cfg.agencyId;
    const { count, notify } = await this.db.transaction(async (tx) => {
      // Use the same case-first lock order as approval and reopening. Check
      // file membership in a separate statement so a waiting draft sees the
      // preceding transaction's committed reservations.
      const candidates = await q<CaseTableRow>(
        tx,
        "SELECT * FROM cases WHERE agency_id=$1 AND kind='qc' AND stage=$2 AND case_type=$3 AND sample_month = ANY($4::text[]) ORDER BY id FOR UPDATE",
        [agencyId, this.marks.cleared, caseType, monthsOfFiscalYear(fy)],
      );
      if (!candidates.length) {
        const sent = await q<{ id: string }>(
          tx,
          "SELECT id FROM transmittals WHERE agency_id=$1 AND fiscal_year=$2 AND case_type=$3 AND status='released' ORDER BY created_at DESC,id",
          [agencyId, fy, caseType],
        );
        if (sent.length)
          throw new DomainError(
            "reviews_already_sent",
            `No cleared ${caseType.toLowerCase()} reviews are waiting to be sent for fiscal year ${fy}. An existing upload file was recorded as sent.`,
            409,
            sent.map((file) => file.id),
          );
        throw new DomainError(
          "nothing_to_send",
          `No cleared ${caseType.toLowerCase()} cases for fiscal year ${fy}.`,
          409,
        );
      }
      // A review round is taken when a reservation holds the case's latest frozen
      // round. A released file from an earlier round does not block a later one.
      const latest = await q<{ case_id: string; round: number }>(
        tx,
        caseType === "Negative"
          ? "SELECT DISTINCT ON (case_id) case_id, round FROM negative_case_results WHERE agency_id=$1 AND case_id = ANY($2::text[]) ORDER BY case_id, round DESC"
          : "SELECT DISTINCT ON (case_id) case_id, round FROM case_results WHERE agency_id=$1 AND case_id = ANY($2::text[]) ORDER BY case_id, round DESC",
        [agencyId, candidates.map((r) => r.id)],
      );
      const latestRound = new Map(
        latest.map((r) => [r.case_id, Number(r.round)]),
      );
      const reserved = await q<{
        case_id: string;
        review_round: number;
        transmittal_id: string;
      }>(
        tx,
        "SELECT case_id, review_round, transmittal_id FROM transmittal_review_reservations WHERE agency_id=$1 AND case_id = ANY($2::text[])",
        [agencyId, candidates.map((r) => r.id)],
      );
      const holders = reserved.filter(
        (r) => latestRound.get(r.case_id) === Number(r.review_round),
      );
      const taken = new Set(holders.map((r) => r.case_id));
      const rows = candidates
        .filter((r) => !taken.has(r.id))
        .sort((a, b) => a.review_no.localeCompare(b.review_no));
      if (!rows.length)
        throw new DomainError(
          "review_already_reserved",
          `The cleared ${caseType.toLowerCase()} reviews for fiscal year ${fy} are already in an upload file.`,
          409,
          [...new Set(holders.map((r) => r.transmittal_id))],
        );
      let file: string;
      let rounds: number[];
      if (caseType === "Negative") {
        const weak = [
          ...new Set(
            rows.flatMap((r) => {
              const s = this.shape(r);
              const nr = s.data.negativeReview ?? {};
              return unsignedWeakRules(
                this.qc.negativeDecisionTrace(s.sample_month, {
                  saveExclusion: nr.saveExclusion,
                  notCompleteReason:
                    s.disposition === DISP_INCOMPLETE
                      ? nr.notCompleteReason
                      : undefined,
                }),
              );
            }),
          ),
        ];
        if (weak.length)
          throw new DomainError(
            "weak_evidence_rules",
            `The upload file cannot be made yet. Cleared reviews use rules no one has checked against their source: ${weak.join(", ")}. Ask the rules owner to check them, then make the file again.`,
            409,
          );
        const result = await this.negativeExportRows(tx, rows);
        this.rejectExportProblems(
          validateNegativeExport(result.reports, options),
        );
        file = buildNegativeUpload(result.reports, options);
        rounds = result.rounds;
      } else {
        const result = await this.exportRows(tx, rows);
        this.rejectExportProblems(
          validateExport(result.cases, fy, options.jurisdictionFips),
        );
        file = buildUpload(result.cases, { ...options, caseType });
        rounds = result.rounds;
      }
      const ids = rows.map((r) => r.id);
      await tx.query(
        "INSERT INTO transmittals (id, agency_id, fiscal_year, case_type, review_count, case_ids, file_text, file_hash, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [
          id,
          agencyId,
          fy,
          caseType,
          rows.length,
          JSON.stringify(ids),
          file,
          createHash("sha256").update(file).digest("hex"),
          p.id,
        ],
      );
      const reservations = await tx.query(
        `INSERT INTO transmittal_review_reservations (agency_id, case_id, review_round, transmittal_id)
         SELECT $1, case_id, review_round, $2 FROM unnest($3::text[], $4::int[]) AS review(case_id, review_round)
         ON CONFLICT (agency_id, case_id, review_round) DO NOTHING
         RETURNING case_id`,
        [agencyId, id, ids, rounds],
      );
      if (reservations.rows.length !== rows.length)
        throw new DomainError(
          "review_already_reserved",
          `A cleared ${caseType.toLowerCase()} review for fiscal year ${fy} is already reserved for another upload file.`,
          409,
        );
      const notify = await this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "transmittal.draft",
        resourceType: "transmittal",
        resourceId: id,
        outcome: "success",
        detail: { count: rows.length, fy, caseType },
      });
      return { count: rows.length, notify };
    });
    notify();
    return { id, count };
  }

  private rejectExportProblems(problems: string[]) {
    if (problems.length)
      throw new DomainError(
        "export_invalid",
        "The upload file has errors, so it was not made. Fix the cases it lists, then try again.",
        422,
        problems,
      );
  }

  private async negativeExportRows(
    db: Queryable,
    rows: CaseTableRow[],
  ): Promise<{ reports: NegativeExportCase[]; rounds: number[] }> {
    const results = await q<{
      case_id: string;
      round: number;
      fns245_report: NegativeExportCase | null;
    }>(
      db,
      "SELECT DISTINCT ON (case_id) case_id, round, fns245_report FROM negative_case_results WHERE agency_id=$1 AND case_id = ANY($2::text[]) ORDER BY case_id, round DESC",
      [this.cfg.agencyId, rows.map((r) => r.id)],
    );
    const snapshots = new Map(
      results.map((result) => [result.case_id, result]),
    );
    const missing = rows.filter((r) => !snapshots.get(r.id)?.fns245_report);
    if (missing.length)
      throw new DomainError(
        "fns245_report_missing",
        "These reviews were cleared without the current FNS-245. Reopen them, complete the reporting fields, and clear them again before making the file.",
        409,
        missing.map((r) => r.review_no),
      );
    const mismatches = rows.filter((r) => {
      const s = this.shape(r);
      return (
        !s.data.fns245 ||
        !s.disposition ||
        stableJson(snapshots.get(r.id)?.fns245_report) !==
          stableJson(negativeExportCase(s))
      );
    });
    if (mismatches.length)
      throw new DomainError(
        "frozen_result_changed",
        "The FNS-245 answers changed after clearance. Reopen and clear these reviews again before making the file.",
        409,
        mismatches.map((r) => r.review_no),
      );
    return {
      reports: rows.map((r) => snapshots.get(r.id)!.fns245_report!),
      rounds: rows.map((r) => snapshots.get(r.id)!.round),
    };
  }
  /** REP-18 (Handbook 310 s.623, s.1240): before release, each case's inputs are hashed again as at clearing and compared with its latest frozen round.
   *  The cases trigger fixes the findings of a cleared case but not its data, and the migration login can turn triggers off; this catches both.
   *  Reads through `tx`, the approval's transaction, on rows it already holds locked. Returns the review numbers that changed. */
  private async frozenMismatch(
    tx: Queryable,
    rows: CaseTableRow[],
  ): Promise<string[]> {
    const ids = rows.map((r) => r.id);
    const latest = async (table: keyof typeof LAST_FROZEN_SQL) =>
      new Map(
        (
          await q<{ case_id: string; input_hash: string }>(
            tx,
            `SELECT DISTINCT ON (case_id) case_id, input_hash FROM ${table} WHERE agency_id=$1 AND case_id = ANY($2::text[]) ORDER BY case_id, round DESC`,
            [this.cfg.agencyId, ids],
          )
        ).map((f) => [f.case_id, f.input_hash]),
      );
    const active = await latest("case_results"),
      negative = await latest("negative_case_results");
    return rows
      .filter(
        (r) =>
          !frozenMatches(
            (r.case_type === "Negative" ? negative : active).get(r.id),
            this.shape(r),
            this.saveExcluded(this.shape(r)),
          ),
      )
      .sort((x, y) => x.review_no.localeCompare(y.review_no))
      .map((r) => r.review_no);
  }
  async approveTransmittal(p: Principal, id: string) {
    return this.updateTransmittal(p, id, "approve");
  }

  async recordTransmittalSent(p: Principal, id: string) {
    return this.updateTransmittal(p, id, "recordSent");
  }

  /** HG-5: approve the frozen file for upload, then record a person's confirmation of the external send.
   * Lock cases before the file, as reopen does, and recheck the frozen inputs on both transitions. */
  private async updateTransmittal(
    p: Principal,
    id: string,
    operation: "approve" | "recordSent",
  ) {
    const approving = operation === "approve";
    const requiredStatus = approving ? "drafted" : "approved";
    const action = approving
      ? "transmittal.approve"
      : "transmittal.record_sent";
    const deny = (detail: Record<string, unknown>) =>
      this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action,
        resourceType: "transmittal",
        resourceId: id,
        outcome: "deny",
        detail,
      });
    const dec = this.policy.canDecide(p, "HG-5");
    if (!dec.allow) {
      await deny({ reason: dec.reason });
      throw new DomainError(
        dec.needsStepUp ? "step_up_required" : "forbidden",
        dec.reason,
        dec.needsStepUp ? 401 : 403,
      );
    }
    const notFound = () =>
      new DomainError(
        "not_found",
        "That upload file was not found. Check the list and try again.",
        404,
      );
    const wrongState = () =>
      new DomainError(
        "wrong_state",
        approving
          ? "This upload is not awaiting approval. Refresh the page to see its status."
          : "Only an approved upload that has not already been recorded as sent can be confirmed.",
        409,
      );
    const setChanged = () =>
      new DomainError(
        "case_set_changed",
        "The cases in this upload have changed since you drafted it. Draft it again.",
        409,
      );
    const first = await one<TransmittalRow>(
      this.db,
      "SELECT case_ids, case_type, review_count, file_hash, status FROM transmittals WHERE id=$1 AND agency_id=$2",
      [id, this.cfg.agencyId],
    );
    if (!first) throw notFound();
    if (first.status !== requiredStatus) throw wrongState();
    const ids: string[] = JSON.parse(first.case_ids);
    // Set before a refusal thrown inside the transaction; written after the rollback.
    let refusal: Record<string, unknown> | undefined;
    let notify: () => void;
    try {
      notify = await this.db.transaction(async (tx) => {
        const rows = await q<CaseTableRow>(
          tx,
          "SELECT * FROM cases WHERE agency_id=$1 AND id = ANY($2::text[]) ORDER BY id FOR UPDATE",
          [this.cfg.agencyId, ids],
        );
        const t = await one<TransmittalRow>(
          tx,
          "SELECT case_ids, case_type, review_count, file_hash, status FROM transmittals WHERE id=$1 AND agency_id=$2 FOR UPDATE",
          [id, this.cfg.agencyId],
        );
        if (!t) throw notFound();
        if (t.status !== requiredStatus) throw wrongState();
        if (
          t.case_ids !== first.case_ids ||
          t.case_type !== first.case_type ||
          rows.length !== ids.length ||
          rows.some(
            (r) =>
              r.stage !== this.marks.cleared || r.case_type !== t.case_type,
          )
        )
          throw setChanged();
        const changed = await this.frozenMismatch(tx, rows);
        if (changed.length) {
          refusal = { rule: "REP-18", changed };
          throw new DomainError(
            "frozen_result_changed",
            `These cases changed after they were cleared, so this upload was not ${approving ? "approved" : "recorded as sent"}: ${changed.join(", ")}. Reopen each case, clear it again in supervisory review, then make a new Federal upload file.`,
            409,
          );
        }
        if (rows.some((r) => r.cleared_by === p.id)) {
          refusal = { rule: "SOD-3" };
          throw new DomainError(
            "forbidden",
            "You cleared a case in this upload file, so another person must approve it.",
            403,
          );
        }
        if (approving) {
          // Every case in this file must hold its own reservation. A file made
          // before the reservations existed loses a round that an older file
          // already holds, so it cannot be approved.
          const held = await one<{ n: number }>(
            tx,
            "SELECT count(*)::int AS n FROM transmittal_review_reservations WHERE agency_id=$1 AND transmittal_id=$2",
            [this.cfg.agencyId, id],
          );
          if (Number(held?.n ?? 0) !== ids.length) {
            refusal = { reason: "review_already_reserved" };
            throw new DomainError(
              "review_already_reserved",
              "A review in this draft is already in another upload file. Use the existing file.",
              409,
            );
          }
          await tx.query(
            "UPDATE transmittals SET status='approved', approved_by=$2, approved_at=now() WHERE id=$1 AND agency_id=$3",
            [id, p.id, this.cfg.agencyId],
          );
        } else {
          await tx.query(
            "UPDATE transmittals SET status='released' WHERE id=$1 AND agency_id=$2",
            [id, this.cfg.agencyId],
          );
          await tx.query(
            "UPDATE cases SET stage=$3, transmitted_at=now(), version=version+1 WHERE agency_id=$1 AND id = ANY($2::text[])",
            [this.cfg.agencyId, ids, this.marks.released],
          );
          for (const cid of ids)
            await this.eventIn(
              tx,
              p,
              cid,
              "stage",
              this.stageName(this.marks.cleared),
              this.stageName(this.marks.released),
              "normal",
              "State QC staff recorded sending this upload to SNAP-QCS",
            );
        }
        return this.audit.appendIn(tx, {
          actorId: p.id,
          actorRoles: p.roles,
          action,
          resourceType: "transmittal",
          resourceId: id,
          outcome: "success",
          detail: {
            count: t.review_count,
            fileHash: t.file_hash,
            note: approving
              ? "Approved for upload only; no transmission recorded"
              : "Staff confirmed an external upload; not a federal acceptance",
          },
        });
      });
    } catch (e) {
      if (refusal) await deny(refusal);
      throw e;
    }
    notify();
    if (!approving) for (const cid of ids) await this.notify(cid);
  }
  async getTransmittal(p: Principal, id: string) {
    if (
      !this.policy.has(p, "transmit:create") &&
      !this.policy.has(p, "case:read:all")
    )
      return this.deny(p, "transmittal.read", undefined, "no access");
    const t = await one<{
      id: string;
      agency_id: string;
      fiscal_year: number;
      case_type: string;
      review_count: number;
      case_ids: string;
      file_text: string;
      file_hash: string;
      status: "drafted" | "approved" | "released" | "withdrawn";
      created_by: string;
      approved_by: string | null;
      created_at: Date;
      approved_at: Date | null;
    }>(this.db, "SELECT * FROM transmittals WHERE id=$1 AND agency_id=$2", [
      id,
      this.cfg.agencyId,
    ]);
    if (!t)
      throw new DomainError(
        "not_found",
        "That upload file was not found. Check the list and try again.",
        404,
      );
    return t;
  }
  async listTransmittals(p: Principal) {
    if (!this.policy.has(p, "transmit:create"))
      return this.deny(p, "transmittal.list", undefined, "no access");
    return q(
      this.db,
      "SELECT id, fiscal_year, case_type, review_count, status, created_at, approved_at FROM transmittals WHERE agency_id=$1 ORDER BY created_at DESC",
      [this.cfg.agencyId],
    );
  }

  /** The error facts of one completed review, in cents: the error amount split into over- and underissuance.
   *  Item 10 stores the actual amount; it counts as error only when item 8 is 4 (ineligible) or the amount exceeds the tolerance (7 CFR 275.12(f)).
   *  `rated` is false when FNA has not published the tolerance for the sample month, so the review cannot be classed as error or not. */
  private errorFacts(s: CaseShape): {
    over: number;
    under: number;
    rated: boolean;
  } {
    const amt = Number(s.error_amount ?? 0);
    const tol = this.qc.toleranceCentsOrNull(s.sample_month);
    const err = Number(s.item8) === 4 || (tol !== null && amt > tol) ? amt : 0;
    // The split follows the stored item 8 (3 is underissuance), the result the case was sent on, not a recomputation.
    const under = Number(s.item8) === 3;
    return {
      over: under ? 0 : err,
      under: under ? err : 0,
      rated: !(tol === null && Number(s.item8) !== 4),
    };
  }
  /** The allotment the State authorized for each review, in cents (what was issued).
   *  A case that has a frozen result takes it from that row, the record of what the case was cleared with (7 CFR 272.1(f) keeps program records for audit), so a report cannot drift when rules or code change later.
   *  A case without one (not yet released, or released before results were frozen) is worked out from the case as it stands. */
  private async issuedCents(
    shapes: CaseShape[],
    db: Queryable = this.db,
  ): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    if (!shapes.length) return out;
    for (const f of await q<{ case_id: string; allotment_cents: string }>(
      db,
      "SELECT DISTINCT ON (case_id) case_id, allotment_cents FROM case_results WHERE agency_id=$1 AND case_id = ANY($2::text[]) ORDER BY case_id, round DESC",
      [this.cfg.agencyId, shapes.map((s) => s.id)],
    ))
      out.set(f.case_id, Number(f.allotment_cents));
    for (const s of shapes)
      if (!out.has(s.id)) out.set(s.id, this.recompute(s).aAllot);
    return out;
  }
  /** The dollar facts of one completed review, in cents: what was issued, and the error amount split into over- and underissuance. */
  private reviewFacts(s: CaseShape, issued: Map<string, number>) {
    return { allot: issued.get(s.id) ?? 0, ...this.errorFacts(s) };
  }
  /** Error rates by office over transmitted Active reviews: the same counting as `analytics` (cases with an error over cases reviewed, error dollars over dollars issued).
   *  Run by the system, so no one's access limit applies; it feeds the office error-rate alerts (X-18.3) and returns counts only. */
  async officeRates(): Promise<
    {
      office: string;
      cases: number;
      errors: number;
      caseRate: number | null;
      issuedCents: number;
      errorCents: number;
      dollarRate: number | null;
    }[]
  > {
    const rows = await q<CaseRow>(
      this.db,
      `${CASE_WITH_SUPERVISOR} WHERE c.agency_id=$1 AND c.kind='qc' AND c.case_type='Active' AND c.stage=$2 AND c.disposition=$3`,
      [this.cfg.agencyId, this.marks.released, DISP_COMPLETE],
    );
    const by = new Map<
      string,
      { cases: number; errors: number; issued: number; err$: number }
    >();
    const shapes = rows.map((r) => this.shape(r));
    const issuedBy = await this.issuedCents(shapes);
    for (const s of shapes) {
      const f = this.reviewFacts(s, issuedBy);
      const b = by.get(s.office) ?? { cases: 0, errors: 0, issued: 0, err$: 0 };
      b.cases++;
      b.issued += f.allot;
      if (f.over + f.under > 0) {
        b.errors++;
        b.err$ += f.over + f.under;
      }
      by.set(s.office, b);
    }
    return [...by].map(([office, b]) => ({
      office,
      cases: b.cases,
      errors: b.errors,
      caseRate: b.cases ? b.errors / b.cases : null,
      issuedCents: b.issued,
      errorCents: b.err$,
      dollarRate: b.issued ? b.err$ / b.issued : null,
    }));
  }
  /** Completed Active reviews for the whole State, as dollar facts, for the weighted payment error rate. Only a statewide role may ask,
   *  and a role limited to transmitted results sees only transmitted cases. */
  async paymentErrorFacts(p: Principal) {
    if (this.policy.analyticsScope(p) !== "state")
      return this.deny(
        p,
        "analytics.read",
        undefined,
        "statewide access is required",
      );
    const post = this.policy.postTransmissionOnly(p);
    const rows = await q<CaseRow>(
      this.db,
      `${CASE_WITH_SUPERVISOR} WHERE c.agency_id=$1 AND c.kind='qc' AND c.case_type='Active' AND c.stage>=$2 AND c.disposition=$3`,
      [this.cfg.agencyId, this.marks.supervisory_review, DISP_COMPLETE],
    );
    const shapes = rows
      .filter((r) => !post || r.stage === this.marks.released)
      .map((r) => this.shape(r));
    const issuedBy = await this.issuedCents(shapes);
    return shapes.map((s) => ({
      id: s.id,
      sampleMonth: s.sample_month,
      office: s.office,
      ...this.reviewFacts(s, issuedBy),
    }));
  }

  // ---------- results about an eligibility worker's own cases, or a team's (IEE staff, after transmission only) ----------
  /** Findings on cases already sent to FNA (Memo 16-02) for the signed-in eligibility worker's own cases, or for a supervisor's team.
   *  The team is the people the eligibility system names the supervisor as manager of (SCIM manager). It never shows who reviewed the case,
   *  and it never ranks or scores people: it lists cases and their findings only. */
  async staffFindings(p: Principal) {
    const scope = this.policy.isSoftwareOwner(p)
      ? "all"
      : this.policy.staffScope(p);
    const need = scope === "team" ? "finding:read:team" : "finding:read:own";
    if (!scope || !this.policy.has(p, need))
      return this.deny(
        p,
        "findings.read",
        undefined,
        "no permission to read findings about eligibility work",
      );
    if (!p.staffRef && scope !== "all")
      throw new DomainError(
        "no_staff_ref",
        "Your sign-in did not carry your staff id from the eligibility system, so your cases cannot be found. Ask the eligibility system team to send it.",
        409,
      );
    const rows =
      scope === "all"
        ? await q<{
            id: string;
            review_no: string;
            case_number: string;
            sample_month: string;
            office: string;
            ew_ref: string;
            data: string;
          }>(
            this.db,
            "SELECT id, review_no, case_number, sample_month, office, ew_ref, data FROM cases WHERE agency_id=$1 AND transmitted_at IS NOT NULL ORDER BY sample_month DESC, review_no",
            [this.cfg.agencyId],
          )
        : scope === "self"
          ? await q<{
              id: string;
              review_no: string;
              case_number: string;
              sample_month: string;
              office: string;
              ew_ref: string;
              data: string;
            }>(
              this.db,
              "SELECT id, review_no, case_number, sample_month, office, ew_ref, data FROM cases WHERE agency_id=$1 AND transmitted_at IS NOT NULL AND ew_ref=$2 ORDER BY sample_month DESC, review_no",
              [this.cfg.agencyId, p.staffRef],
            )
          : await q<{
              id: string;
              review_no: string;
              case_number: string;
              sample_month: string;
              office: string;
              ew_ref: string;
              data: string;
            }>(
              this.db,
              "SELECT id, review_no, case_number, sample_month, office, ew_ref, data FROM cases WHERE agency_id=$1 AND transmitted_at IS NOT NULL AND ew_ref IN (SELECT staff_ref FROM users WHERE agency_id=$1 AND staff_manager_ref=$2 AND staff_ref IS NOT NULL) ORDER BY sample_month DESC, review_no",
              [this.cfg.agencyId, p.staffRef],
            );
    const cases = rows.map((r) => {
      const d = JSON.parse(r.data) as CaseData;
      return {
        id: r.id,
        reviewNo: r.review_no,
        caseNumber: r.case_number,
        sampleMonth: r.sample_month,
        office: r.office,
        ...(scope === "team" || scope === "all" ? { workerRef: r.ew_ref } : {}),
        // An excluded variance is not a worker error (7 CFR 275.12(d)(2)).
        findings: (d.findings ?? [])
          .filter((f) => !f.exclusion)
          .map((f) => ({
            elem: f.elem,
            nature: f.nature,
            cause: f.cause,
            finding: f.finding,
            amount: f.amount,
            note: f.note ?? null,
          })),
      };
    });
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "findings.read",
      outcome: "success",
      detail: { scope, cases: cases.length },
    });
    return {
      scope,
      cases,
      withFindings: cases.filter((c) => c.findings.length > 0).length,
    };
  }

  // ---------- statewide analytics (post-transmission only for statewide roles) ----------
  // Dollar error rate = error dollars / dollars issued, over completed Active reviews only (Negative reviews have a separate case and procedural error rate).
  // This is the sample rate, not the weighted payment error rate; the weighted rate is computed by PaymentErrorRateService from the sample frames.
  async analytics(p: Principal, opts?: { releasedOnly?: boolean }) {
    const scope = this.policy.analyticsScope(p);
    if (scope === "none")
      return this.deny(p, "analytics.read", undefined, "no analytics access");
    const post = this.policy.postTransmissionOnly(p);
    const rows = await q<CaseRow>(
      this.db,
      `${CASE_WITH_SUPERVISOR} WHERE c.agency_id=$1 AND c.kind='qc' AND c.case_type='Active' AND c.stage>=$2 AND c.disposition=$3`,
      [this.cfg.agencyId, this.marks.supervisory_review, DISP_COMPLETE],
    );
    const use = rows
      .filter((r) => {
        if ((post || opts?.releasedOnly) && r.stage !== this.marks.released)
          return false; // QC results are not shared before transmission to FNA
        if (scope === "office") return r.office === p.office;
        if (scope === "self") return r.reviewer_id === p.id;
        if (scope === "unit") return r.reviewer_supervisor_id === p.id; // reviewers who report to this supervisor
        if (scope === "state") return true;
        return false; // fail closed on any scope not handled above
      })
      .map((r) => this.shape(r));
    const blank = () => ({
      n: 0,
      err: 0,
      dollars: 0,
      issued: 0,
      over: 0,
      under: 0,
    });
    const byOffice = Object.create(null) as Record<
      string,
      ReturnType<typeof blank>
    >;
    /** Cumulative by federal fiscal year (October to September), the period the payment error rate is reported over. */
    const byFiscalYear = Object.create(null) as Record<
      string,
      ReturnType<typeof blank>
    >;
    const fyKey = (sm: string) => String(fiscalYearOf(sm));
    const byMonth = Object.create(null) as Record<
      string,
      ReturnType<typeof blank>
    >;
    /** Sample month and office together, keyed `YYYY-MM|office`: the rows of the State review results report (X-15.1). */
    const byMonthOffice = Object.create(null) as Record<
      string,
      ReturnType<typeof blank>
    >;
    const byElem = Object.create(null) as Record<
      string,
      { n: number; dollars: number; agency: number; client: number }
    >;
    const byCause = Object.create(null) as Record<
      string,
      { n: number; dollars: number; party: "agency" | "client" | "other" }
    >;
    /** Sample months with no published tolerance: those reviews are counted but cannot be classed as error or not. */
    const unrated = Object.create(null) as Record<string, number>;
    let errors = 0,
      dollars = 0,
      issued = 0,
      over = 0,
      under = 0;
    const issuedBy = await this.issuedCents(use);
    for (const s of use) {
      const f = this.reviewFacts(s, issuedBy);
      if (!f.rated)
        unrated[s.sample_month] = (unrated[s.sample_month] ?? 0) + 1;
      const err = f.over + f.under;
      issued += f.allot;
      for (const b of [
        (byOffice[s.office] ??= blank()),
        (byMonth[s.sample_month] ??= blank()),
        (byFiscalYear[fyKey(s.sample_month)] ??= blank()),
        (byMonthOffice[`${s.sample_month}|${s.office}`] ??= blank()),
      ]) {
        b.n++;
        b.issued += f.allot;
      }
      if (err > 0) {
        errors++;
        dollars += err;
        under += f.under;
        over += f.over;
        for (const b of [
          byOffice[s.office],
          byMonth[s.sample_month],
          byFiscalYear[fyKey(s.sample_month)],
          byMonthOffice[`${s.sample_month}|${s.office}`],
        ]) {
          b.err++;
          b.dollars += err;
          b.over += f.over;
          b.under += f.under;
        }
        // Excluded variances are left out of the error, so they are not counted by element or cause (7 CFR 275.12(d)(2)).
        for (const f of s.data.findings.filter((x) => !x.exclusion)) {
          const e = (byElem[f.elem] ??= {
            n: 0,
            dollars: 0,
            agency: 0,
            client: 0,
          });
          e.n++;
          e.dollars += f.amount;
          const party = AGENCY_C.includes(f.cause)
            ? "agency"
            : CLIENT_C.includes(f.cause)
              ? "client"
              : "other";
          if (party !== "other") e[party] += f.amount;
          const c = (byCause[f.cause] ??= { n: 0, dollars: 0, party });
          c.n++;
          c.dollars += f.amount;
        }
      }
    }
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "analytics.read",
      outcome: "success",
      detail: { scope, postTransmissionOnly: post, cases: use.length },
    });
    return {
      scope,
      postTransmissionOnly: post || !!opts?.releasedOnly,
      cases: use.length,
      errors,
      errorRate: use.length ? errors / use.length : null,
      issuedDollars: issued,
      errorDollars: dollars,
      dollarErrorRate: issued ? dollars / issued : null,
      overissuedDollars: over,
      underissuedDollars: under,
      unratedReviewsByMonth: unrated,
      byOffice,
      byMonth,
      byMonthOffice,
      byFiscalYear,
      byElem,
      byCause,
    };
  }
}
