// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Case evidence review response shapes shared by the server and portal.
 * @module contracts/case_evidence
 * @remarks
 * Data handled: case wage verification, document provenance, and calculation history.
 * Access: the server authorizes all case evidence operations.
 */
export interface EvidenceRule {
  id: string;
  title: string;
  jurisdiction: string;
  effective: { from: string; to?: string };
  citation: string;
  quote: string;
  digest: string;
  target: "case.sq.earned";
  acceptedDocumentTypes: string[];
  allowEmployerVerification: boolean;
  instructions: string;
}
export interface WageSuggestion {
  page: 1;
  grossPayCents: number;
  paidOn: string;
  confidence: number;
}
export const wageFrequencies = [
  "weekly",
  "biweekly",
  "semimonthly",
  "monthly",
  "irregular",
  "unknown",
] as const;
export type WageFrequency = (typeof wageFrequencies)[number];

export type WageObservation =
  | {
      unit: "cents/payment";
      grossPayCents: number;
      paidOn: string;
      periodStart?: string;
      periodEnd?: string;
    }
  | {
      unit: "cents/month";
      amountCents: number;
      periodStart: string;
      periodEnd: string;
    };

export type EvidenceSource = {
  employerName?: string;
  payFrequency?: WageFrequency;
  observation?: WageObservation;
  carriedFrom?: { reviewId: string; sourceIndex: number };
} & (
  | {
      kind: "document";
      documentId: string;
      version: number;
      contentHash: string;
      title: string;
      page?: number;
      declaredPeriodStart: string | null;
      declaredPeriodEnd: string | null;
      extraction?: { id: string; suggestion: WageSuggestion };
    }
  | { kind: "employer"; reference: string; observedOn: string }
);
export interface WageFact {
  amountCents: number;
  unit: "cents/month";
  periodStart: string;
  periodEnd: string;
}
export interface EvidenceReview {
  id: string;
  case_version: number;
  rule_id: string;
  rule_version: EvidenceRule;
  sources: EvidenceSource[];
  outcome: "confirmed" | "insufficient" | "contradictory";
  fact: WageFact | null;
  reason: string;
  reviewed_by: string;
  reviewed_at: string;
}

export type EvidenceRevisionSource =
  | { status: "unchanged" | "check_contact" | "unavailable" | "review_again" }
  | { status: "replaced"; version: number };

export interface EvidenceCalculationView {
  previousCaseVersion: number;
  result: { b: { L: Record<number, number>; allot: number } };
  ruleVersions: Pick<
    EvidenceRule,
    "id" | "title" | "jurisdiction" | "effective" | "citation" | "digest"
  >[];
}

export interface EvidenceApplication<T = EvidenceCalculationView> {
  case_version: number;
  review_id: string;
  applied_by: string;
  applier_name: string | null;
  applied_at: string;
  calculation: T;
  frozen_rounds:
    | {
        round: number;
        frozenAt: string;
        ruleSetHash: string;
        calculation: T;
      }[]
    | null;
}

export interface EvidenceSheet<T = EvidenceCalculationView> {
  scope: { rulesInForceOn: string; jurisdiction?: string };
  supported: boolean;
  periodEnd: string;
  caseVersion: number;
  currentAmountCents: number;
  appliedReviewId: string | null;
  canVerify: boolean;
  canApply: boolean;
  requirements: EvidenceRule[];
  unresolved: string[];
  reviews: (EvidenceReview & {
    reviewer_name: string | null;
    withdrawnSource?: boolean;
  })[];
  revisionSources: Record<string, EvidenceRevisionSource[]>;
  applications: EvidenceApplication<T>[];
}
