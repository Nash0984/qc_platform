// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Unit tests for Empirical-Bayes calibration and Inductive Conformal Prediction uncertainty gating.
 * @module conformal_calibration.test
 * @remarks Data handled: deterministic fabricated feature/label records only.
 * Access: none - pure unit tests with no database or network access.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  evaluateConformalCalibration,
  fitConformalCalibrator,
  scoreCalibratedCase,
} from "../server/domain/conformal_calibration.js";
import type { LabelledCase } from "../server/domain/second_look_backtest.js";
import {
  FEATURE_NAMES,
  type FeatureSet,
} from "../server/domain/second_look_features.js";
import { indexRules } from "../server/domain/second_look_rules.js";

function makeCase(i: number, earned: number, error: boolean): LabelledCase {
  const features: Record<string, { ok: true; value: number }> = {};
  for (const name of FEATURE_NAMES) {
    features[name] = {
      ok: true,
      value:
        name === "HH_size_n" ? 2 : name === "earned_by_hh_size" ? earned : 100,
    };
  }
  return {
    key: `cal-${i}`,
    month: "2025-06",
    features: features as unknown as FeatureSet,
    error,
    errorDollars: error ? 150 : 0,
  };
}

const idx = indexRules(
  {
    fileSha256: "c".repeat(64),
    rules: [
      {
        rank: 1,
        stratum: "2-3",
        role: "core",
        pool: "state",
        text: "earned_by_hh_size > 1000",
        conditions: [{ feature: "earned_by_hh_size", op: ">", value: 1000 }],
        precisionTrain: 0.85,
        precisionTrainLcb: 0.75,
        dollarsPerFlagTrain: 150,
        nFlaggedState: 40,
      },
    ],
    withheld: 0,
  },
  ["core"],
);

test("Inductive Conformal Prediction achieves target marginal coverage on exchangeable evaluation data", () => {
  // High-signal regime: flagged cases are 90% errors; unflagged cases are 5% errors.
  const calibration = Array.from({ length: 100 }, (_, i) => {
    const flagged = i < 40;
    const error = flagged ? i % 10 !== 0 : i % 20 === 0;
    return makeCase(i, flagged ? 1500 : 200, error);
  });
  const evaluation = Array.from({ length: 100 }, (_, i) => {
    const flagged = i < 40;
    const error = flagged ? i % 10 !== 0 : i % 20 === 0;
    return makeCase(1000 + i, flagged ? 1500 : 200, error);
  });

  const report = evaluateConformalCalibration(
    calibration,
    evaluation,
    idx,
    0.1,
  );
  assert.equal(report.nCalibration, 100);
  assert.equal(report.nEvaluationScored, 100);
  assert.ok(
    report.empiricalCoverage !== null && report.empiricalCoverage >= 0.88,
  );
  assert.ok(report.brierScore !== null && report.brierScore < 0.12);
  assert.ok(report.ece !== null && report.ece < 0.15);

  const cal = fitConformalCalibrator(calibration, idx, 0.1);
  const flaggedScore = scoreCalibratedCase(
    cal,
    idx,
    makeCase(9999, 1500, true),
  );
  const cleanScore = scoreCalibratedCase(cal, idx, makeCase(9998, 200, false));
  assert.ok(flaggedScore.pError! > cleanScore.pError!);
  assert.equal(cleanScore.uncertainty, "confident_clean");
});

test("Conformal calibration rejects out-of-range alpha and degrades gracefully on tiny samples", () => {
  assert.throws(
    () => fitConformalCalibrator([], idx, 0.5),
    /alpha must be within/,
  );
  const tiny = Array.from({ length: 5 }, (_, i) => makeCase(i, 200, false));
  const report = evaluateConformalCalibration(tiny, tiny, idx, 0.1);
  assert.equal(report.quantile, null);
  assert.equal(report.uncertainRate, 1);

  // Rank ceil(0.99 * 21) = 21 exceeds n = 20, so quantile stays null instead of clamping.
  const twenty = Array.from({ length: 20 }, (_, i) =>
    makeCase(i, 200, i === 0),
  );
  const tight = fitConformalCalibrator(twenty, idx, 0.01);
  assert.equal(tight.quantile, null);
  assert.equal(
    scoreCalibratedCase(tight, idx, makeCase(500, 200, false)).uncertainty,
    "uncertain",
  );

  // Empty conformal set (neither label <= quantile) routes as uncertain, never confident.
  const emptySetScore = scoreCalibratedCase(
    {
      alpha: 0.1,
      nCalibration: 50,
      quantile: 0.2,
      globalBaseRate: 0.5,
      stratumBaseRates: { "2-3": 0.5 },
      bucketProbabilities: { "2-3:unflagged": 0.5 },
    },
    idx,
    makeCase(501, 200, false),
  );
  assert.deepEqual(emptySetScore.predictionSet, ["error", "no_error"]);
  assert.equal(emptySetScore.uncertainty, "uncertain");
});
