// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Defines the shared contract for SNAP payment verification and posted recovery evidence.
 * @module shared/snap_payment_evidence
 * @remarks Data handled: frozen review identifiers and staff-entered agency evidence.
 * Access: the corrective action service and its authorized staff screen.
 */
import { z } from "zod";

const evidenceReference = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .describe("Agency record reference; do not include personal information.");
const supplementalPaymentEvidence = z
  .object({
    originalIssuedCents: z.number().int().nonnegative(),
    supplementalIssuedCents: z.number().int().positive(),
    reference: evidenceReference,
  })
  .strict();
const postedRecoveryEvidence = z
  .object({
    method: z.enum(["collection", "offset"]),
    postingStatus: z.literal("posted"),
    caseNumber: z.string().trim().min(1).max(80),
    sampleMonth: z
      .string()
      .trim()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    originalIssuedCents: z.number().int().nonnegative(),
    recoveredCents: z.number().int().positive(),
    claimReference: evidenceReference,
    reference: evidenceReference,
  })
  .strict();
export const snapPaymentEvidence = z.union([
  supplementalPaymentEvidence,
  postedRecoveryEvidence,
]);

export type SnapPaymentEvidence = z.infer<typeof snapPaymentEvidence>;

interface FrozenPaymentBaseline {
  round: number;
  sampleMonth: string;
  authorizedCents: number;
  expectedCents: number;
  citation: string;
}

export type SnapPaymentReview = FrozenPaymentBaseline &
  ({ kind: "underpayment" } | { kind: "overpayment"; caseNumber: string });
