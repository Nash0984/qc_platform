// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Calibrated error-probability estimation and Inductive Conformal Prediction (ICP) uncertainty gating for SNAP QC rule lists.
 * @module domain/conformal_calibration
 * @remarks
 * Statistical basis:
 * - Empirical-Bayes (m-estimate) shrinkage toward each household-size stratum's base error rate so small rules never yield overconfident 0/1 scores.
 * - Inductive Conformal Prediction (Shafer & Vovk, 2008; Angelopoulos & Bates, 2021): distribution-free finite-sample marginal coverage >= 1 - alpha on exchangeable cases.
 * Data handled: aggregate counts and probability summaries only; no case identifiers or household data leave this module.
 * Access: none - pure computation; callers enforce agency-scoped model training and monitoring permissions.
 */
import type { LabelledCase } from "./second_look_backtest.js";
import type { FeatureSet } from "./second_look_features.js";
import { secondLookIndexed, type RuleIndex } from "./second_look_rules.js";

export const CONFORMAL_ALPHA_DEFAULT = 0.1;
export const CONFORMAL_ALPHA_MIN = 0.01;
export const CONFORMAL_ALPHA_MAX = 0.2;
export const CONFORMAL_MIN_CALIBRATION = 20;
/** Empirical-Bayes prior pseudo-count shrinking small rule buckets toward the stratum base error rate without over-shrinking large buckets. */
const PRIOR_STRENGTH = 5;

export interface CalibratedScore {
  status: "scored" | "unavailable";
  /** Calibrated probability of a QC payment error in [0, 1], or null if unavailable. */
  pError: number | null;
  /** Conformal prediction set guaranteeing coverage >= 1 - alpha under exchangeability. */
  predictionSet: ("error" | "no_error")[];
  /** Plain-language uncertainty tier: confident_error, confident_clean, uncertain, or unavailable. */
  uncertainty:
    "confident_error" | "confident_clean" | "uncertain" | "unavailable";
}

export interface Calibrator {
  alpha: number;
  nModelFit: number;
  nCalibration: number;
  /** Nonconformity quantile q_hat = ceil((1 - alpha) * (n + 1)) / n quantile of calibration scores. */
  quantile: number | null;
  globalBaseRate: number;
  stratumBaseRates: Record<string, number>;
  /** Calibrated probability by key ("stratum:rank" for flagged rules, or "stratum:unflagged"). */
  bucketProbabilities: Record<string, number>;
}

export interface CalibrationEvaluation {
  alpha: number;
  targetCoverage: number;
  nModelFit: number;
  nCalibration: number;
  nEvaluationScored: number;
  nEvaluationUnavailable: number;
  /** Brier score on untouched evaluation cases (lower is better; 0 = perfect, 0.25 = uninformative 0.5). */
  brierScore: number | null;
  /** 5-bin Expected Calibration Error on untouched evaluation cases (lower is better). */
  ece: number | null;
  /** Empirical share of untouched evaluation cases whose true label lies inside the conformal prediction set. */
  empiricalCoverage: number | null;
  /** Share of scored cases receiving a decisive single-label prediction set (either ['error'] or ['no_error']). */
  singletonRate: number | null;
  /** Share of scored cases routed as uncertain (['error', 'no_error']) for human review. */
  uncertainRate: number | null;
  quantile: number | null;
  note: string;
}

/**
 * Fits bucket probabilities on model-fit cases, then calibrates the fixed score
 * function on a disjoint cohort. Evaluation must use a third, untouched cohort.
 */
export function fitConformalCalibrator(
  modelCases: readonly LabelledCase[],
  calibrationCases: readonly LabelledCase[],
  idx: RuleIndex,
  alpha = CONFORMAL_ALPHA_DEFAULT,
): Calibrator {
  if (!(alpha >= CONFORMAL_ALPHA_MIN && alpha <= CONFORMAL_ALPHA_MAX))
    throw new RangeError(
      `alpha must be within [${CONFORMAL_ALPHA_MIN}, ${CONFORMAL_ALPHA_MAX}]`,
    );

  const modelKeys = new Set<string>();
  for (const c of modelCases) {
    if (modelKeys.has(c.key))
      throw new RangeError("Model-fit case keys must be unique.");
    modelKeys.add(c.key);
  }
  const calibrationKeys = new Set<string>();
  for (const c of calibrationCases) {
    if (calibrationKeys.has(c.key) || modelKeys.has(c.key))
      throw new RangeError(
        "Model-fit and calibration case keys must be unique and disjoint.",
      );
    calibrationKeys.add(c.key);
  }

  const modelScored: { c: LabelledCase; stratum: string; bucket: string }[] =
    [];
  for (const c of modelCases) {
    const bucket = bucketKeyOfFeatures(c.features, idx);
    if (!bucket) continue;
    modelScored.push({ c, stratum: stratumOfFeatures(c.features), bucket });
  }

  const calibrationScored: {
    c: LabelledCase;
    stratum: string;
    bucket: string;
  }[] = [];
  for (const c of calibrationCases) {
    const bucket = bucketKeyOfFeatures(c.features, idx);
    if (!bucket) continue;
    calibrationScored.push({
      c,
      stratum: stratumOfFeatures(c.features),
      bucket,
    });
  }

  const totalErrors = modelScored.filter((x) => x.c.error).length;
  const globalBaseRate =
    modelScored.length > 0 ? totalErrors / modelScored.length : 0.5;

  const stratumCounts = new Map<string, { n: number; err: number }>();
  const bucketCounts = new Map<string, { n: number; err: number }>();
  for (const { c, stratum, bucket } of modelScored) {
    const st = stratumCounts.get(stratum) ?? { n: 0, err: 0 };
    st.n++;
    if (c.error) st.err++;
    stratumCounts.set(stratum, st);

    const bk = bucketCounts.get(bucket) ?? { n: 0, err: 0 };
    bk.n++;
    if (c.error) bk.err++;
    bucketCounts.set(bucket, bk);
  }

  const stratumBaseRates = Object.create(null) as Record<string, number>;
  for (const [st, { n, err }] of stratumCounts) {
    stratumBaseRates[st] = (err + 5 * globalBaseRate) / (n + 5);
  }

  const bucketProbabilities = Object.create(null) as Record<string, number>;
  for (const [bucket, { n, err }] of bucketCounts) {
    const st = bucket.split(":")[0];
    const prior = stratumBaseRates[st] ?? globalBaseRate;
    bucketProbabilities[bucket] =
      (err + PRIOR_STRENGTH * prior) / (n + PRIOR_STRENGTH);
  }

  // Calibration labels set only the quantile; model probabilities above are frozen.
  let quantile: number | null = null;
  if (calibrationScored.length >= CONFORMAL_MIN_CALIBRATION) {
    const nonconformity: number[] = [];
    for (const { c, stratum, bucket } of calibrationScored) {
      const pErr =
        bucketProbabilities[bucket] ??
        stratumBaseRates[stratum] ??
        globalBaseRate;
      const pTrue = c.error ? pErr : 1 - pErr;
      nonconformity.push(1 - pTrue);
    }
    nonconformity.sort((a, b) => a - b);
    const rank = Math.ceil((1 - alpha) * (nonconformity.length + 1));
    // Finite-sample coverage >= 1 - alpha requires rank <= n; otherwise leave quantile null so every case routes as uncertain.
    if (rank <= nonconformity.length)
      quantile = nonconformity[Math.max(0, rank - 1)];
  }

  return {
    alpha,
    nModelFit: modelScored.length,
    nCalibration: calibrationScored.length,
    quantile,
    globalBaseRate,
    stratumBaseRates,
    bucketProbabilities,
  };
}

/** Returns the stratum key for a FeatureSet based on household size. */
function stratumOfFeatures(features: FeatureSet): string {
  const hh = features.HH_size_n;
  if (!hh?.ok) return "unknown";
  return hh.value <= 1 ? "1" : hh.value <= 3 ? "2-3" : "4+";
}

/** Returns the calibrated bucket key for a FeatureSet, or null when unscoreable. */
function bucketKeyOfFeatures(
  features: FeatureSet,
  idx: RuleIndex,
): string | null {
  const scored = secondLookIndexed(idx, features);
  if (scored.status === "unavailable") return null;
  const st = stratumOfFeatures(features);
  if (scored.status === "flagged") return `${st}:r${scored.topRank}`;
  return `${st}:unflagged`;
}

/** Scores a live FeatureSet with an error probability estimate and conformal prediction set. */
export function scoreCalibratedFeatures(
  calibrator: Calibrator,
  idx: RuleIndex,
  features: FeatureSet,
): CalibratedScore {
  const bucket = bucketKeyOfFeatures(features, idx);
  if (!bucket) {
    return {
      status: "unavailable",
      pError: null,
      predictionSet: [],
      uncertainty: "unavailable",
    };
  }
  const st = stratumOfFeatures(features);
  const pError =
    calibrator.bucketProbabilities[bucket] ??
    calibrator.stratumBaseRates[st] ??
    calibrator.globalBaseRate;

  if (calibrator.quantile === null) {
    return {
      status: "scored",
      pError,
      predictionSet: ["error", "no_error"],
      uncertainty: "uncertain",
    };
  }
  const set: ("error" | "no_error")[] = [];
  if (1 - pError <= calibrator.quantile) set.push("error");
  if (pError <= calibrator.quantile) set.push("no_error");
  if (set.length === 0) set.push("error", "no_error");

  const uncertainty =
    set.length === 2
      ? "uncertain"
      : set[0] === "error"
        ? "confident_error"
        : "confident_clean";
  return { status: "scored", pError, predictionSet: set, uncertainty };
}

/** Scores a single case with calibrated error probability and conformal prediction set. */
export function scoreCalibratedCase(
  calibrator: Calibrator,
  idx: RuleIndex,
  c: LabelledCase,
): CalibratedScore {
  return scoreCalibratedFeatures(calibrator, idx, c.features);
}

/** Evaluates calibration quality (Brier, ECE) and conformal empirical coverage on an untouched evaluation cohort. */
export function evaluateConformalCalibration(
  modelCases: readonly LabelledCase[],
  calibrationCases: readonly LabelledCase[],
  evaluationCases: readonly LabelledCase[],
  idx: RuleIndex,
  alpha = CONFORMAL_ALPHA_DEFAULT,
): CalibrationEvaluation {
  const cohortKeys = new Set<string>();
  for (const cohort of [modelCases, calibrationCases, evaluationCases]) {
    for (const c of cohort) {
      if (cohortKeys.has(c.key))
        throw new RangeError(
          "Model-fit, calibration, and evaluation case keys must be unique and disjoint.",
        );
      cohortKeys.add(c.key);
    }
  }
  const cal = fitConformalCalibrator(modelCases, calibrationCases, idx, alpha);
  let nScored = 0;
  let nUnavailable = 0;
  let brierSum = 0;
  let covered = 0;
  let singletons = 0;
  let uncertain = 0;

  const bins = Array.from({ length: 5 }, () => ({ n: 0, pSum: 0, ySum: 0 }));
  for (const c of evaluationCases) {
    const out = scoreCalibratedCase(cal, idx, c);
    if (out.status === "unavailable" || out.pError === null) {
      nUnavailable++;
      continue;
    }
    nScored++;
    const y = c.error ? 1 : 0;
    brierSum += (out.pError - y) ** 2;
    const binIdx = Math.min(4, Math.floor(out.pError * 5));
    bins[binIdx].n++;
    bins[binIdx].pSum += out.pError;
    bins[binIdx].ySum += y;

    const trueLabel = c.error ? "error" : "no_error";
    if (out.predictionSet.includes(trueLabel)) covered++;
    if (out.predictionSet.length === 1) singletons++;
    else uncertain++;
  }

  const brierScore = nScored > 0 ? brierSum / nScored : null;
  const ece =
    nScored > 0
      ? bins.reduce(
          (sum, b) =>
            b.n > 0
              ? sum + (b.n / nScored) * Math.abs(b.pSum / b.n - b.ySum / b.n)
              : sum,
          0,
        )
      : null;
  const empiricalCoverage = nScored > 0 ? covered / nScored : null;
  const singletonRate = nScored > 0 ? singletons / nScored : null;
  const uncertainRate = nScored > 0 ? uncertain / nScored : null;
  const targetCoverage = 1 - alpha;

  const note =
    cal.quantile === null
      ? `Fewer than ${CONFORMAL_MIN_CALIBRATION} scoreable calibration cases (${cal.nCalibration}); conformal sets default to uncertain.`
      : nScored === 0
        ? "No scoreable untouched evaluation cases available for calibration assessment."
        : `Under exchangeability, model probabilities fit on ${cal.nModelFit} cases, the conformal threshold calibrated on ${cal.nCalibration} separate cases, and evaluation on ${nScored} untouched cases measured ${((empiricalCoverage ?? 0) * 100).toFixed(1)}% marginal coverage (target ${(targetCoverage * 100).toFixed(0)}%). Brier ${(brierScore ?? 0).toFixed(3)}; ECE ${(ece ?? 0).toFixed(3)}.`;

  return {
    alpha,
    targetCoverage,
    nModelFit: cal.nModelFit,
    nCalibration: cal.nCalibration,
    nEvaluationScored: nScored,
    nEvaluationUnavailable: nUnavailable,
    brierScore,
    ece,
    empiricalCoverage,
    singletonRate,
    uncertainRate,
    quantile: cal.quantile,
    note,
  };
}
