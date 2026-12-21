// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reconciles posted agency payment or recovery evidence against a frozen SNAP result, without moving benefits.
 * @module domain/snap_payment_correction
 * @remarks
 * Data handled: frozen calculation, observed issuance amounts and an agency evidence reference.
 * Access: the corrective action service supplies the agency and checks permissions before use.
 */
import { z } from "zod";
import type {
  SnapPaymentEvidence,
  SnapPaymentReview,
} from "../../shared/snap_payment_evidence.js";
import { one, type Queryable } from "../db/client.js";
import { DISP_COMPLETE } from "./codes.js";
import { DomainError } from "./errors.js";

export function paymentReviewFromFrozen(row: {
  round: number;
  sample_month: string;
  case_number: string;
  allotment_cents: string | number;
  error_amount_cents: string | number;
  item8: number;
  rule_trace: string;
}): SnapPaymentReview | null {
  // FNS-380-1 Item 8 codes 2 and 3 identify overissuance and underissuance.
  if (row.item8 !== 2 && row.item8 !== 3) return null;
  const overpayment = row.item8 === 2;
  let parsed: unknown;
  try {
    parsed = JSON.parse(row.rule_trace);
  } catch {
    return null;
  }
  const trace = z
    .array(
      z.object({ id: z.string(), value: z.unknown(), citation: z.string() }),
    )
    .safeParse(parsed);
  if (!trace.success) return null;
  const expected = z
    .number()
    .int()
    .nonnegative()
    .safeParse(trace.data.find((r) => r.id === "qc.chosen_allot")?.value);
  if (!expected.success) return null;
  const amount = trace.data.find((r) => r.id === "qc.amount");
  const authorizedCents = Number(row.allotment_cents);
  const caseNumber = row.case_number.trim();
  const difference = overpayment
    ? authorizedCents - expected.data
    : expected.data - authorizedCents;
  if (
    !amount?.citation.trim() ||
    !Number.isSafeInteger(authorizedCents) ||
    authorizedCents < 0 ||
    difference <= 0 ||
    difference !== Number(row.error_amount_cents) ||
    amount.value !== difference ||
    (overpayment && !caseNumber)
  )
    return null;
  return {
    ...(overpayment
      ? { kind: "overpayment" as const, caseNumber }
      : { kind: "underpayment" as const }),
    round: row.round,
    sampleMonth: row.sample_month,
    authorizedCents,
    expectedCents: expected.data,
    citation: amount.citation,
  };
}

/** Select the latest round on creation; at closure use exactly the round the plan names. */
export async function readPaymentReview(
  db: Queryable,
  agencyId: string,
  caseId: string,
  round: number | null = null,
) {
  const row = await one<Parameters<typeof paymentReviewFromFrozen>[0]>(
    db,
    `SELECT r.round, c.sample_month, c.case_number, r.allotment_cents, r.error_amount_cents, r.item8, r.rule_trace
     FROM cases c JOIN case_results r ON r.case_id=c.id AND r.agency_id=c.agency_id
     WHERE c.agency_id=$1 AND c.id=$2 AND c.kind='qc' AND c.case_type='Active'
       AND c.disposition=$3 AND c.transmitted_at IS NOT NULL
       AND ($4::integer IS NULL OR r.round=$4)
     ORDER BY r.round DESC LIMIT 1`,
    [agencyId, caseId, DISP_COMPLETE, round],
  );
  return row ? paymentReviewFromFrozen(row) : null;
}

export function reconcileSnapPayment(
  review: SnapPaymentReview,
  evidence: SnapPaymentEvidence,
) {
  if (review.kind === "overpayment") {
    if (!("method" in evidence))
      throw new DomainError(
        "recovery_evidence_required",
        "Enter a posted agency collection or offset, not a supplemental payment.",
        409,
      );
    if (
      evidence.caseNumber !== review.caseNumber ||
      evidence.sampleMonth !== review.sampleMonth
    )
      throw new DomainError(
        "recovery_case_mismatch",
        "The recovery record does not match the case number and sample month of the frozen QC review.",
        409,
      );
    verifyOriginalIssuance(review, evidence);
    if (
      evidence.recoveredCents !==
      evidence.originalIssuedCents - review.expectedCents
    )
      throw new DomainError(
        "recovered_amount_mismatch",
        "The amount recovered does not match the frozen QC overissuance for this month. Check the posted recovery record.",
        409,
      );
    return;
  }
  if ("method" in evidence)
    throw new DomainError(
      "supplemental_evidence_required",
      "Enter a supplemental payment, not a collection or offset, for this underpayment.",
      409,
    );
  verifyOriginalIssuance(review, evidence);
  if (
    evidence.supplementalIssuedCents !==
    review.expectedCents - evidence.originalIssuedCents
  )
    throw new DomainError(
      "corrected_issuance_mismatch",
      "The original and supplemental payments do not add up to the frozen QC amount. Verify the payment record before confirming.",
      409,
    );
}

function verifyOriginalIssuance(
  review: SnapPaymentReview,
  evidence: SnapPaymentEvidence,
) {
  if (evidence.originalIssuedCents !== review.authorizedCents)
    throw new DomainError(
      "original_issuance_mismatch",
      "The original payment does not match the agency authorization on the frozen review. Check the sampled month and payment record before confirming.",
      409,
    );
}
