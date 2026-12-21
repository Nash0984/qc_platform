// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Browser response contracts for aggregate model training and monitoring.
 * @module lib/predictive_contracts
 * @remarks Data handled: counts, digests, and candidate references only.
 * Access: API routes authorize these responses.
 */
interface Confusion {
  truePositive: number;
  falsePositive: number;
  falseNegative: number;
  trueNegative: number;
}
export interface ElementTrainingResult {
  code: string;
  name: string;
  status: "no_result" | "candidate" | "evidence_failed";
  nTrain: number;
  nValidation: number;
  nEvaluation: number;
  nEvaluationErrors: number;
  nUnknownLabels: number;
  reason: string;
  candidateFile: string | null;
  candidateSha256: string | null;
  evidenceId: string | null;
  evidencePassed: boolean | null;
  evaluation: { confusion: Confusion; nUnavailable: number } | null;
}
export interface VersionMonitoring {
  version: number;
  elementCode: string | null;
  listFile: string;
  rulesSha256: string | null;
  status: "active" | "superseded";
  measured: boolean;
  note: string;
  afterMonth: string | null;
  unlinkedPreapprovalFlags: number;
  unknownElementOutcomes: number;
  statedPrecision: number | null;
  months: { month: string; level: string; note: string }[];
  metrics: {
    nCases: number;
    nScored: number;
    nUnavailable: number;
    confusion: Confusion;
    precision: { estimate: number | null };
  } | null;
  recallDrift?: {
    level: string;
    stated: number | null;
    sampleSize: number;
    note: string;
  };
  flagRateDrift?: {
    level: string;
    stated: number | null;
    sampleSize: number;
    note: string;
  };
  featureDrift?: {
    level: string;
    baselineCases: number;
    recentCases: number;
    warningFeatures: string[];
    alertFeatures: string[];
    note: string;
  };
  outcomeStarvation?: {
    level: string;
    activeDays: number;
    livePredictions: number;
    closedOutcomes: number;
    note: string;
  };
  ongoingFairness?: {
    dimensionsChecked: number;
    flaggedDimensions: string[];
    note: string;
  };
  retrainingTrigger?: {
    recommendation: "none" | "review" | "retrain_recommended";
    reasons: string[];
    note: string;
  };
}
