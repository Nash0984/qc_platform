// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Validates Medicaid and CHIP renewal review requests and defines their response contracts.
 * @module contracts/renewal_review
 * @remarks
 * Data handled: household and member review facts, including income, procedural dates, and agency actions.
 * Access: none here; the receiving API enforces the staff permission and agency scope.
 */
import { z } from "zod";

const date = z.iso.date();
const observed = z.boolean().optional();
const member = z
  .object({
    program: z.enum(["medicaid", "chip"]),
    group: z
      .string()
      .max(48)
      .regex(/^[a-z][a-z0-9_]*$/),
    medicaidBasis: z.enum(["magi", "non_magi"]).optional(),
    action: z.enum([
      "pending",
      "renewed_ex_parte",
      "form_requested",
      "coverage_ended",
    ]),
    endReason: z
      .enum(["missing_information", "community_engagement", "other"])
      .optional(),
    householdSize: z.number().int().min(1).max(100).optional(),
    monthlyIncomeDollars: z.number().int().min(0).max(100_000_000).optional(),
    countableIncomeFplPercent: z.number().min(0).max(100_000).optional(),
    agencyIncomeMet: observed,
    reliableDataChecked: observed,
    noncomplianceNoticeSentOn: date.optional(),
    noncomplianceResponseDueOn: date.optional(),
    allReliableDataChecked: observed,
    otherBasesConsidered: observed,
    canRenewFromData: observed,
    formSentOn: date.optional(),
    formDueOn: date.optional(),
    formPrepopulated: observed,
    noticeSentOn: date.optional(),
    actionOn: date.optional(),
    noticeBasis: observed,
    noticeRights: observed,
    noticeAuthority: observed,
    noticeContinuation: observed,
    noticeException: observed,
    reviewStatus: z.enum(["none", "pending", "decided"]).optional(),
    reviewRequestedOn: date.optional(),
    coverageContinued: observed,
    continuationOffered: observed,
    continuationException: observed,
    medicaidDecisionMaker: z
      .enum(["state_agency", "delegated_agency"])
      .optional(),
    medicaidDelegationDocumented: observed,
    reviewDecisionOn: date.optional(),
    reviewerIndependent: observed,
    chipReviewPath: z
      .enum(["program_specific", "statewide_standard"])
      .optional(),
    chipReviewStage: z
      .enum(["informal", "administrative", "formal"])
      .optional(),
    priorDecisionOn: date.optional(),
    chipReviewRequestedInWriting: observed,
    appealFiledWithServicingAgency: observed,
    appealForwardedToHearingOffice: observed,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.program === "medicaid" && !value.medicaidBasis)
      ctx.addIssue({
        code: "custom",
        path: ["medicaidBasis"],
        message: "Choose the Medicaid income basis",
      });
  });

export const renewalReviewInput = z
  .object({
    jurisdiction: z
      .string()
      .min(1)
      .max(60)
      .regex(/^[A-Za-z0-9][A-Za-z0-9_:-]*$/),
    renewalOn: date,
    members: z.array(member).min(1).max(30),
  })
  .strict();

export type RenewalReviewInput = z.infer<typeof renewalReviewInput>;
export type RenewalReviewMember = RenewalReviewInput["members"][number];
export type RenewalReviewCheck =
  | "income"
  | "ex_parte"
  | "renewal_form"
  | "notice"
  | "continuation"
  | "chip_review_path"
  | "chip_review_request"
  | "determination_authority"
  | "review_independence"
  | "appeal_referral"
  | "noncompliance_data_check"
  | "noncompliance_response_period"
  | "noncompliance_other_bases";

export interface RenewalCheckResult {
  check: RenewalReviewCheck;
  status: "consistent" | "discrepancy" | "not_verified" | "not_applicable";
  message: string;
  incomeCriterionMet?: boolean;
  rules?: {
    id: string;
    title: string;
    jurisdiction: string;
    citation: string;
    effectiveFrom: string;
    effectiveTo?: string;
    sourceVerifiedOn?: string;
    sourceTier?: number;
    sourceApprovedBy?: string;
  }[];
}

export interface RenewalReviewResult {
  jurisdiction: string;
  renewalOn: string;
  members: {
    member: number;
    program: RenewalReviewMember["program"];
    checks: RenewalCheckResult[];
  }[];
}

export interface RenewalPolicyLayer {
  id: string;
  title: string;
  jurisdiction: string;
  citation: string;
  effectiveFrom: string;
  effectiveTo?: string;
  sourceVerifiedOn?: string;
  authority?: string;
  floorId?: string;
  primarySource: boolean;
}

export interface RenewalPolicyCoverage {
  jurisdiction: string;
  on: string;
  chain: { id: string; name: string; type: string; parents: string[] }[];
  areas: {
    key: string;
    label: string;
    ambiguous: boolean;
    /** First record selected as of the review date; any versions below it in
     * the array come from governing jurisdictions farther up the tree. */
    records: RenewalPolicyLayer[][];
  }[];
}

export const renewalCoverageQuery = z
  .object({
    jurisdiction: renewalReviewInput.shape.jurisdiction,
    on: date,
  })
  .strict();
