// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Validates source observations and monthly SNAP wage evidence decisions.
 * @module domain/documents/evidence_decision_input
 * @remarks
 * Data handled: wage amounts, dates, and references to case evidence.
 * Access: internal validation for evidence review.
 */
import { z } from "zod";
import { wageFrequencies } from "../../../contracts/case_evidence.js";

const day = z.iso.date();
const version = z.number().int().min(1);
const cents = z.number().int().min(0).max(100_000_000);
const period = { periodStart: day, periodEnd: day };
const monthly = z
  .object({ amountCents: cents, unit: z.literal("cents/month"), ...period })
  .strict()
  .refine(
    (v) => v.periodStart <= v.periodEnd,
    "The period dates are out of order.",
  );
const observation = z.discriminatedUnion("unit", [
  monthly,
  z
    .object({
      grossPayCents: cents,
      unit: z.literal("cents/payment"),
      paidOn: day,
      periodStart: day.optional(),
      periodEnd: day.optional(),
    })
    .strict()
    .refine(
      (v) =>
        (!v.periodStart && !v.periodEnd) ||
        (!!v.periodStart && !!v.periodEnd && v.periodStart <= v.periodEnd),
      "Enter both pay-period dates in chronological order, or leave both blank.",
    ),
]);
const details = {
  employerName: z.string().trim().min(1).max(200).optional(),
  payFrequency: z.enum(wageFrequencies).optional(),
  observation: observation.optional(),
  reviewed: z.literal(true).optional(),
};
const source = z.discriminatedUnion("kind", [
  z
    .object({
      ...details,
      kind: z.literal("document"),
      documentId: z.uuid(),
      version,
      page: z.number().int().min(1).max(10000).optional(),
      extractionId: z.uuid().optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("carried"),
      sourceIndex: z.number().int().min(0).max(49),
    })
    .strict(),
  z
    .object({
      ...details,
      kind: z.literal("employer"),
      reference: z.string().trim().min(3).max(200),
      observedOn: day,
    })
    .strict(),
]);
const ruleSelector = {
  ruleId: z.string().max(160),
  ruleDigest: z.string().regex(/^[0-9a-f]{64}$/),
};
export const extractSchema = z
  .object({ ...ruleSelector, documentId: z.uuid(), version })
  .strict();
export const decisionSchema = z
  .object({
    ...ruleSelector,
    caseVersion: version,
    previousReviewId: z.uuid().nullable(),
    outcome: z.enum(["confirmed", "insufficient", "contradictory"]),
    reason: z.string().trim().min(5).max(1200),
    sources: z.array(source).min(1).max(50),
    fact: monthly.optional(),
  })
  .strict()
  .refine(
    (v) => (v.outcome === "confirmed") === !!v.fact,
    "Only a confirmed decision may include the confirmed monthly amount.",
  );
