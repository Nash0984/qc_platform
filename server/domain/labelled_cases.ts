// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Turns an agency's own closed QC reviews into labelled cases for the Recheck flagged cases list learner, back-test and evidence (X-16.1, X-16.4); only closed reviews with no open dispute give labels (X-16.49), never a case the list flagged for extra review; a variance excluded under 7 CFR 275.12(d)(2) is not an error element; each case carries fairness groups for household size, office and the four household-makeup inputs.
 * @module domain/labelled_cases
 * @see X-16.1; X-16.4; X-16.49; docs/SECOND_LOOK_DESIGN.md; ml_pipeline/PIPELINE.md; 7 CFR 275.11; Handbook 310 s.620-622
 * @remarks
 * Data handled: certified household figures (income, expenses, size), yes/no household facts used as fairness groups (elderly or disabled member, children, married couple, ABAWD share) and the frozen QC result of each cleared case; no names, SSNs or dates of birth leave this module. Reads the recheck work list only to leave flagged cases out. Labels are aggregate inputs to training only.
 * Access: none of its own. The caller authorises the read; the training route checks the agency's second_look:train or second_look:configure permission before calling it.
 */
import type { Db } from "../db/client.js";
import { q } from "../db/client.js";
import { calc } from "./calc.js";
import type { QcRules } from "./qc_rules.js";
import { authorizedNet, type CaseData } from "./cases.js";
import { DomainError } from "./errors.js";
import {
  secondLookFeatures,
  type CertFacts,
  type FeatureSet,
} from "./second_look_features.js";
import type { LabelledCase } from "./second_look_backtest.js";
import { caseSchema } from "../iee/canonical.js";
import { toCertFacts } from "../iee/case_for_recompute.js";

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
  | "not_snap"
  | "no_tolerance";

/** How a closed review becomes an error label: "fns" as the payment error rate counts it, "any_variance" for an agency's stricter internal lists (config qcSafeguards.errorLabel). */
export type ErrorLabelRule = "fns" | "any_variance";

export interface LabelledSet {
  cases: LabelledCase[];
  skipped: Record<SkipReason, number>;
}

const band = (hh: number) => (hh >= 4 ? "4+" : String(hh));

/**
 * Fairness groups for the four inputs that describe who is in the household and stand in for protected traits (docs/SECOND_LOOK_DESIGN.md, Fairness):
 * an elderly or disabled member, children, a married couple, and the share of members who are ABAWDs. Each group is named after its input.
 * A case whose input is unavailable gets no value for that group, so it is shown and never compared.
 */
export function proxyGroups(f: FeatureSet): Record<string, string> {
  const out: Record<string, string> = {};
  const yesNo: [string, FeatureSet["married"]][] = [
    ["elderly_disabled_i", f.elderly_disabled_i],
    ["children_i", f.children_i],
    ["married", f.married],
  ];
  for (const [n, v] of yesNo) if (v.ok) out[n] = v.value ? "yes" : "no";
  const a = f.percent_abawd;
  if (a.ok)
    out.percent_abawd = a.value === 0 ? "none" : a.value >= 1 ? "all" : "some";
  return out;
}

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
 * Whether a frozen QC result is an error, by the label rule: under "fns" an ineligible case (Item 8 = 4) or a variance above the month's
 * tolerance (7 CFR 275.12(f)); under "any_variance" any result other than correct. 'no_tolerance' when "fns" needs a tolerance FNA has not published.
 * The one definition of a QC error for training labels, the back-test and the measures of the list on real cases.
 */
export function qcError(
  item8: number,
  errorAmountCents: number,
  toleranceCents: number | null,
  rule: ErrorLabelRule,
): boolean | "no_tolerance" {
  if (rule === "any_variance") return item8 !== 1;
  if (item8 === 1) return false;
  if (item8 === 4) return true;
  if (toleranceCents === null) return "no_tolerance";
  return Math.abs(errorAmountCents) > toleranceCents;
}

/** SQL condition on a case row `c`: a closed review (X-16.49), at or past the cleared stage with no dispute that could still change its result. */
export const CLOSED_REVIEW_SQL = `c.stage >= stage_mark('cleared')
        AND NOT EXISTS (SELECT 1 FROM disputes d WHERE d.case_id=c.id AND d.agency_id=c.agency_id AND NOT (d.status='Decided' AND d.decision='State finding upheld'))`;

/**
 * Builds one labelled case from a closed review. The features come from the certified (eligibility worker) figures only, never the
 * reviewer's, so the model learns what can be seen before review. The label is the final QC result counted the way the payment error rate
 * counts it (7 CFR 275.12(f)): an error is an ineligible case (Item 8 = 4) or a variance above the tolerance for the sample month. A variance
 * at or under the tolerance is not an error. When FNA has not published the tolerance for the month, the case is left out and counted. An agency may choose
 * "any_variance" (config qcSafeguards.errorLabel) to also count variances at or under the tolerance.
 */
export function labelReview(
  r: ClosedReview,
  qc: QcRules,
  rule: ErrorLabelRule = "fns",
): LabelledCase | SkipReason {
  if ((r.data.face?.program ?? "").trim().toUpperCase() !== "SNAP")
    return "not_snap";
  if (authorizedNet(r.data) === undefined) return "no_authorized_allotment";
  const ew = r.data.ew;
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
  const error = qcError(
    r.item8,
    r.errorAmountCents,
    qc.toleranceCentsOrNull(r.sampleMonth),
    rule,
  );
  if (error === "no_tolerance") return "no_tolerance";
  const elements = error
    ? [
        ...new Set(
          (r.data.findings ?? [])
            .filter((f: { exclusion?: unknown }) => !f.exclusion)
            .map((f: { elem: number }) => String(f.elem)),
        ),
      ]
    : undefined;
  return {
    key: r.id,
    month: r.sampleMonth,
    features,
    error,
    errorDollars: error ? Math.round(Math.abs(r.errorAmountCents) / 100) : 0,
    ...(error
      ? {
          errorDirection:
            r.item8 === 2
              ? ("over" as const)
              : r.item8 === 3
                ? ("under" as const)
                : r.item8 === 4
                  ? ("ineligible" as const)
                  : undefined,
        }
      : {}),
    groups: {
      household: band(ew.hh),
      office: r.office,
      ...proxyGroups(features),
    },
    ...(elements?.length ? { elements } : {}),
  };
}

/** One row of the label query: the case and its latest frozen result (empty when no result was frozen). */
interface ClosedReviewRow {
  id: string;
  review_no: string;
  sample_month: string;
  office: string;
  data: string;
  item8: number | null;
  error_amount_cents: string | number | null;
}

/**
 * Every cleared, random-sample, active SNAP QC case of the agency, labelled from its latest frozen result. QA reviews (kind 'qa') and negative
 * cases are left out: only the random QC sample gives labels that measure the whole caseload (7 CFR 275.11).
 * Only closed reviews give labels (X-16.49): a case must still sit at or past the cleared stage, so a case the Regional Office returned
 * waits until it is cleared again and then gives its new final result. A case with a Federal disagreement gives a label only when the
 * arbitrator upheld the agency's finding (Handbook 310 s.1440): while a dispute is open the result may still change, and when the regional
 * finding stands (closed, regional finding upheld, alternate finding) the frozen result is no longer the final one, so the case waits for
 * X-16.52 to store the Federal finding (D-63). The cleared stage is read in SQL from stage_mark('cleared'), the same mark the
 * database protections use. A cleared case with no frozen result stops the load with 'no_frozen_result', as the export does.
 * A case the Recheck flagged cases list flagged onto a work list (arm 'flagged') never gives a label: its extra review would let the list judge itself.
 * @public The authorized training service calls this for agency-local, cleared random SNAP QC labels.
 */
export async function loadLabelledCases(
  db: Db,
  agencyId: string,
  qc: QcRules,
  opts: {
    fromMonth?: string;
    toMonth?: string;
    errorLabel?: ErrorLabelRule;
    closedAfter?: string;
    releasedOnly?: boolean;
  } = {},
): Promise<LabelledSet> {
  const rows = await q<ClosedReviewRow>(
    db,
    `SELECT c.id, c.review_no, c.sample_month, c.office, c.data, r.item8, r.error_amount_cents
      FROM cases c
      LEFT JOIN LATERAL (SELECT item8, error_amount_cents, frozen_at FROM case_results WHERE case_id=c.id AND agency_id=c.agency_id ORDER BY round DESC LIMIT 1) r ON true
      WHERE c.agency_id=$1 AND c.kind='qc' AND c.case_type='Active'
        AND ($2::text IS NULL OR c.sample_month >= $2) AND ($3::text IS NULL OR c.sample_month <= $3)
        AND ($4::timestamptz IS NULL OR (r.frozen_at > $4::timestamptz AND r.frozen_at <= now()))
        AND ($5::boolean IS FALSE OR c.stage >= stage_mark('released'))
        AND ${CLOSED_REVIEW_SQL}
        AND NOT EXISTS (SELECT 1 FROM second_look_worklist w WHERE w.case_id=c.id AND w.agency_id=c.agency_id AND w.arm='flagged')
      ORDER BY c.sample_month, c.id`,
    [
      agencyId,
      opts.fromMonth ?? null,
      opts.toMonth ?? null,
      opts.closedAfter ?? null,
      Boolean(opts.releasedOnly),
    ],
  );
  const missing = rows.filter((r) => r.item8 === null).map((r) => r.review_no);
  if (missing.length)
    throw new DomainError(
      "no_frozen_result",
      `These cases have no result frozen at supervisory review: ${missing.join(", ")}`,
      409,
    );
  const skipped: Record<SkipReason, number> = {
    no_authorized_allotment: 0,
    calculation_failed: 0,
    not_snap: 0,
    no_tolerance: 0,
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
    const out = labelReview(r, qc, opts.errorLabel ?? "fns");
    if (typeof out === "string") skipped[out]++;
    else cases.push(out);
  }
  return { cases, skipped };
}
