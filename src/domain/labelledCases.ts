// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Turns a State's own closed QC reviews into labelled cases for the extra check list learner, back-test and evidence (X-16.1, X-16.4).
 * @module domain/labelledCases
 * @see X-16.1; X-16.4; docs/SECOND_LOOK_DESIGN.md; ml_pipeline/PIPELINE.md; 7 CFR 275.11; Handbook 310 s.620-622
 * @remarks
 * Data handled: certified household figures (income, expenses, size) and the frozen QC result of each cleared case; no names, SSNs or dates of birth leave this module. Labels are aggregate inputs to training only.
 * Access: none of its own. The caller authorises the read; it is used by tools and services that hold the second_look:configure permission.
 */
import type { Db } from "../db/client.js";
import { q } from "../db/client.js";
import { calc, type Inputs } from "./calc.js";
import type { QcRules } from "./qcRules.js";
import { authorizedNet, type CaseData } from './cases.js';
import { secondLookFeatures, type CertFacts } from "./secondLookFeatures.js";
import type { LabelledCase } from "./secondLookBacktest.js";
import { caseSchema } from "../iee/canonical.js";
import { toCertFacts } from "../iee/toEngine.js";

/** One closed review: the case row and its latest frozen result. */
export interface ClosedReview {
  id: string;
  sampleMonth: string;
  office: string;
  data: CaseData & { iee?: unknown };
  /** FNS-380-1 Item 8 code of the latest frozen result: 1 correct, 2 over, 3 under, 4 ineligible. */
  item8: number;
  /** Item 10, whole cents. */
  errorAmountCents: number;
}

/** Why a closed review was left out of the labelled set. Counted and reported, never silent. */
export type SkipReason =
  | "no_authorized_allotment"
  | "calculation_failed"
  | "not_snap";

export interface LabelledSet {
  cases: LabelledCase[];
  skipped: Record<SkipReason, number>;
}

const band = (hh: number) => (hh >= 4 ? "4+" : String(hh));

/**
 * The certified facts the platform holds for a case: the eligibility system record when it was loaded, and the authorized allotment
 * the reviewer recorded (net of restored benefits). The same facts the live screen reads, so training and scoring see one definition.
 */
export function certFactsOf(data: {
  iee?: unknown;
  authorized?: CaseData["authorized"];
}): CertFacts {
  const parsed = data.iee === undefined ? null : caseSchema.safeParse(data.iee);
  const base: CertFacts = parsed?.success ? toCertFacts(parsed.data) : {};
  const net = authorizedNet(data);
  return net === undefined ? base : { ...base, authorizedAllotmentCents: net };
}

/**
 * Builds one labelled case from a closed review. The features come from the certified (eligibility worker) figures only, never the
 * reviewer's, so the model learns what can be seen before review. The label is the final QC result: any Item 8 other than 1 is an error.
 */
export function labelReview(
  r: ClosedReview,
  qc: QcRules,
): LabelledCase | SkipReason {
  if ((r.data.face?.program ?? "").trim().toUpperCase() !== "SNAP")
    return "not_snap";
  if (authorizedNet(r.data) === undefined) return "no_authorized_allotment";
  const ew = r.data.ew as Inputs;
  let result;
  try {
    result = calc(ew, qc.context(r.sampleMonth));
  } catch {
    return "calculation_failed";
  }
  const features = secondLookFeatures({
    ew,
    result,
    cert: certFactsOf(r.data),
  });
  const error = r.item8 !== 1;
  const elements = error
    ? [...new Set((r.data.findings ?? []).map((f: { elem: number }) => String(f.elem)))]
    : undefined;
  return {
    key: r.id,
    month: r.sampleMonth,
    features,
    error,
    errorDollars: error ? Math.round(Math.abs(r.errorAmountCents) / 100) : 0,
    groups: { household: band(ew.hh), office: r.office },
    ...(elements && elements.length ? { elements } : {}),
  };
}

/**
 * Every cleared, random-sample, active SNAP QC case of the agency with a frozen result, labelled. QA reviews (kind 'qa') and negative
 * cases are left out: only the random QC sample gives labels that measure the whole caseload (7 CFR 275.11).
 */
export async function loadLabelledCases(
  db: Db,
  agencyId: string,
  qc: QcRules,
  opts: { fromMonth?: string; toMonth?: string } = {},
): Promise<LabelledSet> {
  const rows = await q<any>(
    db,
    `SELECT c.id, c.sample_month, c.office, c.data, r.item8, r.error_amount_cents
      FROM cases c
      JOIN LATERAL (SELECT item8, error_amount_cents FROM case_results WHERE case_id=c.id ORDER BY round DESC LIMIT 1) r ON true
      WHERE c.agency_id=$1 AND c.kind='qc' AND c.case_type='Active'
        AND ($2::text IS NULL OR c.sample_month >= $2) AND ($3::text IS NULL OR c.sample_month <= $3)
      ORDER BY c.sample_month, c.id`,
    [agencyId, opts.fromMonth ?? null, opts.toMonth ?? null],
  );
  const skipped: Record<SkipReason, number> = {
    no_authorized_allotment: 0,
    calculation_failed: 0,
    not_snap: 0,
  };
  const cases: LabelledCase[] = [];
  for (const row of rows) {
    const r: ClosedReview = {
      id: row.id,
      sampleMonth: row.sample_month,
      office: row.office,
      data: JSON.parse(row.data),
      item8: Number(row.item8),
      errorAmountCents: Number(row.error_amount_cents ?? 0),
    };
    const out = labelReview(r, qc);
    if (typeof out === "string") skipped[out]++;
    else cases.push(out);
  }
  return { cases, skipped };
}
