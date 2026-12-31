// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Pure statistical drift, outcome-starvation, ongoing-fairness, and retraining-trigger evaluators for approved SNAP QC models.
 * @module domain/model_drift
 * @remarks
 * Data handled: in-memory aggregate feature distributions, closed-QC counts, and group summaries; no case identifiers or raw rows are retained.
 * Access: pure computation; callers enforce agency-scoped monitoring or governance permissions.
 */
import {
  wilson,
  type BacktestResult,
  type Interval,
  type LabelledCase,
} from "./second_look_backtest.js";
import { FEATURE_NAMES, type FeatureName } from "./second_look_features.js";
import { fairnessReport, type FairnessReport } from "./second_look_fairness.js";
import type { RuleIndex } from "./second_look_rules.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

/** Standard Population Stability Index thresholds (Siddiqi; NIST AI RMF monitoring practice). */
export const PSI_WARNING = 0.1;
export const PSI_ALERT = 0.25;
/** Missingness-rate shift thresholds (absolute fraction). */
export const MISSING_SHIFT_WARNING = 0.1;
export const MISSING_SHIFT_ALERT = 0.2;
/** Minimum cases required in baseline and recent cohorts before computing PSI. */
export const DRIFT_MIN_BASELINE = 30;
export const DRIFT_MIN_RECENT = 20;
/** Laplace smoothing floor to avoid zero-division in PSI bins. */
const PSI_EPS = 1e-4;
/** Outcome-starvation thresholds for active models with live predictions but no independent closed QC outcomes. */
export const STARVATION_MIN_PREDICTIONS = 20;
export const STARVATION_WARNING_DAYS = 45;
export const STARVATION_ALERT_DAYS = 60;
/** Minimum error/scored counts for recall and flag-rate drift checks. */
export const DRIFT_MIN_ERRORS = 20;
export const DRIFT_MIN_SCORED = 20;
export const RECALL_WARN_DROP = 0.1;
export const FLAG_RATE_SHIFT_MIN = 0.05;

export type DriftLevel = "stable" | "warning" | "alert" | "insufficient_data";

export interface FeatureDriftItem {
  feature: FeatureName;
  psi: number | null;
  baselineMissingRate: number;
  recentMissingRate: number;
  missingRateShift: number;
  baselineCount: number;
  recentCount: number;
  level: DriftLevel;
  note: string;
}

export interface FeatureDriftSummary {
  level: DriftLevel;
  baselineCases: number;
  recentCases: number;
  featuresChecked: number;
  warningFeatures: FeatureName[];
  alertFeatures: FeatureName[];
  features: FeatureDriftItem[];
  note: string;
}

export interface MetricDriftAssessment {
  level: "thin" | "ok" | "warning" | "alert" | "unmeasured";
  stated: number | null;
  observed: Interval | null;
  sampleSize: number;
  note: string;
}

export interface OutcomeStarvationAssessment {
  level: "ok" | "warning" | "alert" | "not_applicable";
  activeDays: number;
  livePredictions: number;
  closedOutcomes: number;
  note: string;
}

export interface OngoingFairnessSummary {
  dimensionsChecked: number;
  flaggedDimensions: string[];
  reports: FairnessReport[];
  note: string;
}

export interface RetrainingTrigger {
  recommendation: "none" | "review" | "retrain_recommended";
  reasons: string[];
  note: string;
}

function pct(x: number | null): string {
  return x === null ? "n/a" : `${(x * 100).toFixed(1)}%`;
}

/**
 * Computes Population Stability Index between numeric baseline and recent samples.
 * Uses up to 5 quantile bins derived strictly from the baseline distribution (or distinct values when discrete).
 */
export function computePsi(
  baseline: readonly number[],
  recent: readonly number[],
): number | null {
  if (baseline.length < DRIFT_MIN_BASELINE || recent.length < DRIFT_MIN_RECENT)
    return null;
  const sorted = [...baseline].sort((a, b) => a - b);
  const distinct = [...new Set(sorted)];

  let baseCounts: number[];
  let recentCounts: number[];

  if (distinct.length <= 5) {
    // Discrete/binary feature: exact category bins plus an "other" bin for unseen recent values.
    const indexByVal = new Map(distinct.map((v, i) => [v, i]));
    baseCounts = new Array<number>(distinct.length + 1).fill(0);
    recentCounts = new Array<number>(distinct.length + 1).fill(0);
    for (const v of baseline)
      baseCounts[indexByVal.get(v) ?? distinct.length]++;
    for (const v of recent)
      recentCounts[indexByVal.get(v) ?? distinct.length]++;
    if (
      baseCounts[distinct.length] === 0 &&
      recentCounts[distinct.length] === 0
    ) {
      baseCounts.pop();
      recentCounts.pop();
    }
  } else {
    // Continuous feature: quantile edges strictly from baseline.
    const cuts: number[] = [];
    for (const q of [0.2, 0.4, 0.6, 0.8]) {
      const idx = Math.min(sorted.length - 1, Math.floor(q * sorted.length));
      const v = sorted[idx];
      if (!cuts.length || v > cuts[cuts.length - 1]) cuts.push(v);
    }
    const binOf = (x: number) => {
      for (let i = 0; i < cuts.length; i++) if (x <= cuts[i]) return i;
      return cuts.length;
    };
    baseCounts = new Array<number>(cuts.length + 1).fill(0);
    recentCounts = new Array<number>(cuts.length + 1).fill(0);
    for (const v of baseline) baseCounts[binOf(v)]++;
    for (const v of recent) recentCounts[binOf(v)]++;
  }

  let psi = 0;
  for (let i = 0; i < baseCounts.length; i++) {
    const p = Math.max(PSI_EPS, baseCounts[i] / baseline.length);
    const q = Math.max(PSI_EPS, recentCounts[i] / recent.length);
    psi += (q - p) * Math.log(q / p);
  }
  return Math.max(0, psi);
}

/** Evaluates input feature distribution and missingness drift across all 19 SNAP features. */
export function evaluateFeatureDrift(
  baselineCases: readonly LabelledCase[],
  recentCases: readonly LabelledCase[],
): FeatureDriftSummary {
  if (
    baselineCases.length < DRIFT_MIN_BASELINE ||
    recentCases.length < DRIFT_MIN_RECENT
  ) {
    return {
      level: "insufficient_data",
      baselineCases: baselineCases.length,
      recentCases: recentCases.length,
      featuresChecked: 0,
      warningFeatures: [],
      alertFeatures: [],
      features: [],
      note: `Need at least ${DRIFT_MIN_BASELINE} baseline cases and ${DRIFT_MIN_RECENT} later closed cases to measure feature drift (currently ${baselineCases.length} baseline, ${recentCases.length} later).`,
    };
  }

  const features: FeatureDriftItem[] = [];
  const warningFeatures: FeatureName[] = [];
  const alertFeatures: FeatureName[] = [];

  for (const feature of FEATURE_NAMES) {
    const baseVals: number[] = [];
    let baseMissing = 0;
    for (const c of baselineCases) {
      const f = c.features[feature];
      if (f?.ok && Number.isFinite(f.value)) baseVals.push(f.value);
      else baseMissing++;
    }
    const recVals: number[] = [];
    let recMissing = 0;
    for (const c of recentCases) {
      const f = c.features[feature];
      if (f?.ok && Number.isFinite(f.value)) recVals.push(f.value);
      else recMissing++;
    }
    const baselineMissingRate = baseMissing / baselineCases.length;
    const recentMissingRate = recMissing / recentCases.length;
    const missingRateShift = Math.abs(recentMissingRate - baselineMissingRate);
    const psi = computePsi(baseVals, recVals);

    let level: DriftLevel = "stable";
    if (
      (psi !== null && psi >= PSI_ALERT) ||
      missingRateShift >= MISSING_SHIFT_ALERT
    ) {
      level = "alert";
      alertFeatures.push(feature);
    } else if (
      (psi !== null && psi >= PSI_WARNING) ||
      missingRateShift >= MISSING_SHIFT_WARNING
    ) {
      level = "warning";
      warningFeatures.push(feature);
    } else if (psi === null) {
      level = "insufficient_data";
    }

    const parts: string[] = [];
    if (psi !== null) parts.push(`PSI ${psi.toFixed(3)}`);
    else parts.push("too few non-missing values for PSI");
    if (missingRateShift >= MISSING_SHIFT_WARNING)
      parts.push(
        `missingness shifted from ${pct(baselineMissingRate)} to ${pct(recentMissingRate)}`,
      );

    features.push({
      feature,
      psi,
      baselineMissingRate,
      recentMissingRate,
      missingRateShift,
      baselineCount: baseVals.length,
      recentCount: recVals.length,
      level,
      note: parts.join("; "),
    });
  }

  const insufficientFeatures = features.filter(
    (f) => f.level === "insufficient_data",
  );
  const measuredCount = features.length - insufficientFeatures.length;
  const overall: DriftLevel = alertFeatures.length
    ? "alert"
    : warningFeatures.length
      ? "warning"
      : measuredCount === 0
        ? "insufficient_data"
        : "stable";
  const note =
    overall === "alert"
      ? `Significant input shift detected on ${alertFeatures.length} feature(s): ${alertFeatures.join(", ")}.`
      : overall === "warning"
        ? `Moderate input shift detected on ${warningFeatures.length} feature(s): ${warningFeatures.join(", ")}.`
        : overall === "insufficient_data"
          ? "Too few non-missing values across all 19 SNAP features to measure distribution drift."
          : insufficientFeatures.length > 0
            ? `${measuredCount} of ${features.length} SNAP input distributions remain within baseline tolerances (${insufficientFeatures.length} had too few non-missing values for PSI).`
            : "All 19 SNAP input distributions and missingness rates remain within baseline tolerances.";

  return {
    level: overall,
    baselineCases: baselineCases.length,
    recentCases: recentCases.length,
    featuresChecked: features.length,
    warningFeatures,
    alertFeatures,
    features,
    note,
  };
}

/** Judges later closed-QC recall against the approval evidence's stated recall. */
export function classifyRecallDrift(
  metrics: BacktestResult | null,
  statedRecall: number | null,
): MetricDriftAssessment {
  if (!metrics || statedRecall === null) {
    return {
      level: "unmeasured",
      stated: statedRecall,
      observed: null,
      sampleSize: 0,
      note: "Recall drift cannot be measured without both stated approval recall and later closed QC outcomes.",
    };
  }
  const totalErrors =
    metrics.confusion.truePositive + metrics.confusion.falseNegative;
  const observed = wilson(metrics.confusion.truePositive, totalErrors);
  if (totalErrors < DRIFT_MIN_ERRORS) {
    return {
      level: "thin",
      stated: statedRecall,
      observed,
      sampleSize: totalErrors,
      note: `Only ${totalErrors} later closed QC error cases; need at least ${DRIFT_MIN_ERRORS} to judge recall drift.`,
    };
  }
  const est = observed.estimate!;
  const high = observed.high!;
  if (statedRecall > high) {
    return {
      level: "alert",
      stated: statedRecall,
      observed,
      sampleSize: totalErrors,
      note: `Observed recall is ${pct(est)} (${metrics.confusion.truePositive}/${totalErrors}, 95% range ${pct(observed.low)} to ${pct(high)}), below stated ${pct(statedRecall)}.`,
    };
  }
  if (est < statedRecall - RECALL_WARN_DROP) {
    return {
      level: "warning",
      stated: statedRecall,
      observed,
      sampleSize: totalErrors,
      note: `Observed recall is ${pct(est)} (${metrics.confusion.truePositive}/${totalErrors}), more than 10 points below stated ${pct(statedRecall)}.`,
    };
  }
  return {
    level: "ok",
    stated: statedRecall,
    observed,
    sampleSize: totalErrors,
    note: `Observed recall is ${pct(est)} (${metrics.confusion.truePositive}/${totalErrors}), consistent with stated ${pct(statedRecall)}.`,
  };
}

/** Judges later closed-QC flag rate against the approval evidence's stated flag rate. */
export function classifyFlagRateDrift(
  metrics: BacktestResult | null,
  statedFlagRate: number | null,
): MetricDriftAssessment {
  if (!metrics || statedFlagRate === null) {
    return {
      level: "unmeasured",
      stated: statedFlagRate,
      observed: null,
      sampleSize: 0,
      note: "Flag-rate drift cannot be measured without both stated approval flag rate and later closed QC outcomes.",
    };
  }
  const observed = wilson(metrics.nFlagged, metrics.nScored);
  if (metrics.nScored < DRIFT_MIN_SCORED) {
    return {
      level: "thin",
      stated: statedFlagRate,
      observed,
      sampleSize: metrics.nScored,
      note: `Only ${metrics.nScored} later scored cases; need at least ${DRIFT_MIN_SCORED} to judge flag-rate drift.`,
    };
  }
  const { estimate: est, low, high } = observed;
  if (est === null || low === null || high === null)
    throw new Error("Wilson interval is missing for a scored cohort.");
  const shift = Math.abs(est - statedFlagRate);
  const outside = statedFlagRate < low || statedFlagRate > high;
  if (outside && shift >= FLAG_RATE_SHIFT_MIN) {
    return {
      level: "alert",
      stated: statedFlagRate,
      observed,
      sampleSize: metrics.nScored,
      note: `Flag rate shifted to ${pct(est)} (${metrics.nFlagged}/${metrics.nScored}, 95% range ${pct(observed.low)} to ${pct(observed.high)}) versus stated ${pct(statedFlagRate)}.`,
    };
  }
  if (shift >= FLAG_RATE_SHIFT_MIN) {
    return {
      level: "warning",
      stated: statedFlagRate,
      observed,
      sampleSize: metrics.nScored,
      note: `Flag rate is ${pct(est)} versus stated ${pct(statedFlagRate)} (shift >= 5 points, range still overlaps).`,
    };
  }
  return {
    level: "ok",
    stated: statedFlagRate,
    observed,
    sampleSize: metrics.nScored,
    note: `Flag rate is ${pct(est)} (${metrics.nFlagged}/${metrics.nScored}), in line with stated ${pct(statedFlagRate)}.`,
  };
}

/** Detects when an active model is flagging cases in production without independent closed QC feedback. */
export function detectOutcomeStarvation(input: {
  status: "active" | "superseded";
  approvedAt: string;
  livePredictions: number;
  closedOutcomes: number;
  now?: Date;
}): OutcomeStarvationAssessment {
  if (input.status !== "active") {
    return {
      level: "not_applicable",
      activeDays: 0,
      livePredictions: input.livePredictions,
      closedOutcomes: input.closedOutcomes,
      note: "Superseded version; outcome starvation applies only to active models.",
    };
  }
  const now = input.now ?? new Date();
  const approvedMs = Date.parse(input.approvedAt);
  const activeDays = Number.isFinite(approvedMs)
    ? Math.max(0, Math.floor((now.getTime() - approvedMs) / 86_400_000))
    : 0;

  if (
    input.closedOutcomes === 0 &&
    (input.livePredictions >= STARVATION_MIN_PREDICTIONS ||
      activeDays >= STARVATION_ALERT_DAYS)
  ) {
    return {
      level: "alert",
      activeDays,
      livePredictions: input.livePredictions,
      closedOutcomes: input.closedOutcomes,
      note: `Active for ${activeDays} days with ${input.livePredictions} live predictions and 0 independent closed QC outcomes. Model accuracy is unverified.`,
    };
  }
  if (
    input.closedOutcomes < DRIFT_MIN_SCORED &&
    (input.livePredictions >= STARVATION_MIN_PREDICTIONS ||
      activeDays >= STARVATION_WARNING_DAYS)
  ) {
    return {
      level: "warning",
      activeDays,
      livePredictions: input.livePredictions,
      closedOutcomes: input.closedOutcomes,
      note: `Active for ${activeDays} days with ${input.livePredictions} live predictions, but only ${input.closedOutcomes} independent closed QC outcomes (below ${DRIFT_MIN_SCORED}).`,
    };
  }
  return {
    level: "ok",
    activeDays,
    livePredictions: input.livePredictions,
    closedOutcomes: input.closedOutcomes,
    note:
      input.closedOutcomes >= DRIFT_MIN_SCORED
        ? `${input.closedOutcomes} independent closed QC outcomes available for monitoring.`
        : `Active for ${activeDays} days with ${input.livePredictions} live predictions; awaiting independent QC review closures.`,
  };
}

/** Runs post-deployment fairness checks across all lawful group dimensions present on later closed QC cases. */
export function evaluateOngoingFairness(
  cases: readonly LabelledCase[],
  idx: RuleIndex,
): OngoingFairnessSummary {
  const dims = [
    ...new Set(cases.flatMap((c) => (c.groups ? Object.keys(c.groups) : []))),
  ].sort(comparePaths);
  if (!dims.length || !cases.length) {
    return {
      dimensionsChecked: 0,
      flaggedDimensions: [],
      reports: [],
      note: "No later closed QC cases with subgroup labels available for ongoing fairness monitoring.",
    };
  }
  const reports = dims.map((dim) => fairnessReport(cases, idx, dim));
  const flaggedDimensions = reports
    .filter((r) => r.comparisons.some((c) => c.flagged))
    .map((r) => r.groupName);
  const note = flaggedDimensions.length
    ? `Post-deployment subgroup differences flagged on: ${flaggedDimensions.join(", ")}. Review with program leadership; findings do not automatically disable the model.`
    : `Checked ${reports.length} subgroup dimension(s) on ${cases.length} later closed QC cases; no statistically and practically significant disparities flagged.`;
  return {
    dimensionsChecked: reports.length,
    flaggedDimensions,
    reports,
    note,
  };
}

/** Synthesizes monitoring signals into an explicit human-review retraining recommendation. Never auto-retrains. */
export function evaluateRetrainingTrigger(input: {
  latestPrecisionLevel: "thin" | "ok" | "warning" | "alert" | null;
  recallDrift: MetricDriftAssessment;
  flagRateDrift: MetricDriftAssessment;
  featureDrift: FeatureDriftSummary;
  outcomeStarvation: OutcomeStarvationAssessment;
  ongoingFairness: OngoingFairnessSummary;
}): RetrainingTrigger {
  const reasons: string[] = [];
  let retrain = false;
  let review = false;

  if (input.latestPrecisionLevel === "alert") {
    retrain = true;
    reasons.push(
      "Monthly closed-QC precision dropped below the approved 95% confidence range.",
    );
  } else if (input.latestPrecisionLevel === "warning") {
    review = true;
    reasons.push(
      "Monthly closed-QC precision is more than 10 points below stated approval precision.",
    );
  }

  if (input.recallDrift.level === "alert") {
    retrain = true;
    reasons.push(
      "Later closed-QC recall fell significantly below approved evidence.",
    );
  } else if (input.recallDrift.level === "warning") {
    review = true;
    reasons.push(
      "Later closed-QC recall dropped more than 10 points below approved evidence.",
    );
  }

  if (input.flagRateDrift.level === "alert") {
    retrain = true;
    reasons.push(
      "Flag volume rate shifted significantly outside the approved range.",
    );
  } else if (input.flagRateDrift.level === "warning") {
    review = true;
    reasons.push("Flag volume rate shifted by at least 5 percentage points.");
  }

  if (input.featureDrift.level === "alert") {
    retrain = true;
    reasons.push(
      `Significant SNAP input drift (PSI >= ${PSI_ALERT} or missingness shift >= ${Math.round(MISSING_SHIFT_ALERT * 100)}%) on: ${input.featureDrift.alertFeatures.join(", ")}.`,
    );
  } else if (input.featureDrift.level === "warning") {
    review = true;
    reasons.push(
      `Moderate SNAP input drift on: ${input.featureDrift.warningFeatures.join(", ")}.`,
    );
  }

  if (input.ongoingFairness.flaggedDimensions.length > 0) {
    review = true;
    reasons.push(
      `Ongoing subgroup fairness differences flagged on: ${input.ongoingFairness.flaggedDimensions.join(", ")}.`,
    );
  }

  if (input.outcomeStarvation.level === "alert") {
    review = true;
    reasons.push(
      "Outcome starvation: active model has live predictions with zero independent closed QC outcomes.",
    );
  } else if (input.outcomeStarvation.level === "warning") {
    review = true;
    reasons.push(
      "Outcome starvation warning: too few independent closed QC outcomes to verify live accuracy.",
    );
  }

  const recommendation = retrain
    ? "retrain_recommended"
    : review
      ? "review"
      : "none";
  const note =
    recommendation === "retrain_recommended"
      ? "Retraining recommended: collect recent closed QC cases, run Extra check model training, and route any new candidate through separated human approval. No automatic retraining occurs."
      : recommendation === "review"
        ? "Human review recommended before next review cycle. No automatic model change occurs."
        : "No retraining trigger active.";
  return { recommendation, reasons, note };
}
