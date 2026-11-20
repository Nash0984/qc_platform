// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reconciles staff-verified issuance evidence against a frozen SNAP underpayment, without issuing benefits.
 * @module domain/snap_payment_correction
 * @remarks
 * Data handled: frozen calculation, observed issuance amounts and an agency evidence reference.
 * Access: the corrective action service supplies the agency and checks permissions before use.
 */
import {z} from 'zod';
import {one, type Queryable} from '../db/client.js';
import {DISP_COMPLETE} from './codes.js';
import {DomainError} from './errors.js';

export const snapPaymentEvidence = z
  .object({
    originalIssuedCents: z.number().int().nonnegative(),
    supplementalIssuedCents: z.number().int().positive(),
    reference: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .describe(
        'Agency payment record reference; do not include personal information.',
      ),
  })
  .strict();

export type SnapPaymentEvidence = z.infer<typeof snapPaymentEvidence>;

export interface SnapPaymentReview {
  round: number;
  sampleMonth: string;
  authorizedCents: number;
  expectedCents: number;
  citation: string;
}

export function paymentReviewFromFrozen(row: {
  round: number;
  sample_month: string;
  allotment_cents: string | number;
  error_amount_cents: string | number;
  item8: number;
  rule_trace: string;
}): SnapPaymentReview | null {
  // FNS-380-1 Item 8 code 3 identifies underissuance. Never use current rules or editable case figures.
  if (row.item8 !== 3) return null;
  const trace = z
    .array(z.object({id: z.string(), value: z.unknown(), citation: z.string()}))
    .safeParse(JSON.parse(row.rule_trace));
  if (!trace.success) return null;
  const expected = z
    .number()
    .int()
    .positive()
    .safeParse(trace.data.find(r => r.id === 'qc.chosen_allot')?.value);
  const amount = trace.data.find(r => r.id === 'qc.amount');
  const authorizedCents = Number(row.allotment_cents);
  if (
    !expected.success ||
    !amount?.citation.trim() ||
    !Number.isSafeInteger(authorizedCents) ||
    authorizedCents < 0 ||
    expected.data <= authorizedCents ||
    expected.data - authorizedCents !== Number(row.error_amount_cents) ||
    amount.value !== Number(row.error_amount_cents)
  )
    return null;
  return {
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
    `SELECT r.round, c.sample_month, r.allotment_cents, r.error_amount_cents, r.item8, r.rule_trace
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
  if (evidence.originalIssuedCents !== review.authorizedCents)
    throw new DomainError(
      'original_issuance_mismatch',
      'The original payment does not match the agency authorization on the frozen review. Check the sampled month and payment record before confirming.',
      409,
    );
  if (
    evidence.supplementalIssuedCents !==
    review.expectedCents - evidence.originalIssuedCents
  )
    throw new DomainError(
      'corrected_issuance_mismatch',
      'The original and supplemental payments do not add up to the frozen QC amount. Verify the payment record before confirming.',
      409,
    );
}
