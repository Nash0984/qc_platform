// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Unit tests for pure statistical drift, outcome-starvation, ongoing-fairness, and retraining-trigger evaluators.
 * @module model_drift.test
 * @remarks Data handled: deterministic numeric test arrays only; no real agency data.
 * Access: none - pure unit tests with no database or network access.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classifyFlagRateDrift,
  classifyRecallDrift,
  computePsi,
  detectOutcomeStarvation,
  evaluateFeatureDrift,
  evaluateOngoingFairness,
  evaluateRetrainingTrigger,
} from "../server/domain/model_drift.js";
import type {
  BacktestResult,
  LabelledCase,
} from "../server/domain/second_look_backtest.js";
import {
  FEATURE_NAMES,
  type FeatureSet,
} from "../server/domain/second_look_features.js";
import { indexRules } from "../server/domain/second_look_rules.js";

function makeFeatures(
  overrides: Partial<Record<string, number | null>> = {},
): FeatureSet {
  const out: Record<
    string,
    { ok: true; value: number } | { ok: false; reason: "missing" }
  > = {};
  for (const name of FEATURE_NAMES) {
    if (Object.hasOwn(overrides, name)) {
      const v = overrides[name];
      out[name] =
        v === null || v === undefined
          ? { ok: false, reason: "missing" }
          : { ok: true, value: v };
    } else {
      out[name] = { ok: true, value: name === "HH_size_n" ? 2 : 100 };
    }
  }
  return out as unknown as FeatureSet;
}

function makeCase(
  i: number,
  overrides: Partial<Record<string, number | null>> = {},
  error = false,
  office = "North",
): LabelledCase {
  return {
    key: `c-${i}`,
    month: "2026-06",
    features: makeFeatures(overrides),
    error,
    errorDollars: error ? 120 : 0,
    groups: {
      office,
      household: i % 2 === 0 ? "With children" : "No children",
    },
  };
}

test("computePsi returns ~0 for identical distributions and alerts for shifted distributions", () => {
  const base = Array.from({ length: 100 }, (_, i) => i * 10);
  const same = Array.from({ length: 60 }, (_, i) => i * 16.5);
  const shifted = Array.from({ length: 60 }, (_, i) => 850 + i * 5);

  const psiSame = computePsi(base, same);
  const psiShifted = computePsi(base, shifted);
  assert.ok(
    psiSame !== null && psiSame < 0.1,
    `expected stable PSI, got ${psiSame}`,
  );
  assert.ok(
    psiShifted !== null && psiShifted >= 0.25,
    `expected alert PSI, got ${psiShifted}`,
  );
  assert.equal(
    computePsi(base.slice(0, 10), same),
    null,
    "too few baseline samples returns null",
  );
});

test("evaluateFeatureDrift flags PSI shifts and missingness shifts explicitly", () => {
  const baseline = Array.from({ length: 40 }, (_, i) =>
    makeCase(i, {
      earned_by_hh_size: 500 + i * 20,
      shelter_expenses_by_hh_size: 400 + i * 5,
    }),
  );
  const recent = Array.from({ length: 30 }, (_, i) =>
    makeCase(100 + i, {
      earned_by_hh_size: 2000 + i * 20, // major distribution shift
      shelter_expenses_by_hh_size: i < 15 ? null : 400 + i * 5, // 50% missingness shift
    }),
  );
  const summary = evaluateFeatureDrift(baseline, recent);
  assert.equal(summary.level, "alert");
  assert.ok(summary.alertFeatures.includes("earned_by_hh_size"));
  assert.ok(summary.alertFeatures.includes("shelter_expenses_by_hh_size"));
});

test("detectOutcomeStarvation flags active models with live predictions and zero closed outcomes", () => {
  const now = new Date("2026-09-01T00:00:00Z");
  const alert = detectOutcomeStarvation({
    status: "active",
    approvedAt: "2026-06-01T00:00:00Z",
    livePredictions: 45,
    closedOutcomes: 0,
    now,
  });
  assert.equal(alert.level, "alert");

  const ok = detectOutcomeStarvation({
    status: "active",
    approvedAt: "2026-06-01T00:00:00Z",
    livePredictions: 45,
    closedOutcomes: 25,
    now,
  });
  assert.equal(ok.level, "ok");

  const superseded = detectOutcomeStarvation({
    status: "superseded",
    approvedAt: "2026-01-01T00:00:00Z",
    livePredictions: 100,
    closedOutcomes: 0,
    now,
  });
  assert.equal(superseded.level, "not_applicable");
});

test("classifyRecallDrift and classifyFlagRateDrift detect significant drops and volume shifts", () => {
  const bt = {
    nCases: 100,
    nScored: 100,
    nUnavailable: 0,
    nUnavailableErrors: 0,
    nFlagged: 40,
    confusion: {
      truePositive: 5,
      falsePositive: 35,
      falseNegative: 25,
      trueNegative: 35,
    },
  } as unknown as BacktestResult;

  const recall = classifyRecallDrift(bt, 0.6);
  assert.equal(recall.level, "alert");

  const flag = classifyFlagRateDrift(bt, 0.1);
  assert.equal(flag.level, "alert");
});

test("evaluateOngoingFairness checks every group dimension present on later closed cases", () => {
  const cases = Array.from({ length: 60 }, (_, i) =>
    makeCase(
      i,
      { earned_by_hh_size: i < 30 ? 2000 : 100 },
      i % 5 === 0,
      i < 30 ? "North" : "South",
    ),
  );
  const idx = indexRules(
    {
      fileSha256: "a".repeat(64),
      rules: [
        {
          rank: 1,
          stratum: "2-3",
          role: "core",
          pool: "state",
          text: "earned_by_hh_size > 1000",
          conditions: [{ feature: "earned_by_hh_size", op: ">", value: 1000 }],
          precisionTrain: 0.4,
          precisionTrainLcb: 0.3,
          dollarsPerFlagTrain: 120,
          nFlaggedState: 30,
        },
      ],
      withheld: 0,
    },
    ["core"],
  );
  const fairness = evaluateOngoingFairness(cases, idx);
  assert.equal(fairness.dimensionsChecked, 2);
  assert.ok(fairness.flaggedDimensions.includes("office"));

  const trigger = evaluateRetrainingTrigger({
    latestPrecisionLevel: "ok",
    recallDrift: {
      level: "ok",
      stated: 0.5,
      observed: null,
      sampleSize: 30,
      note: "ok",
    },
    flagRateDrift: {
      level: "ok",
      stated: 0.2,
      observed: null,
      sampleSize: 60,
      note: "ok",
    },
    featureDrift: {
      level: "stable",
      baselineCases: 40,
      recentCases: 60,
      featuresChecked: 19,
      warningFeatures: [],
      alertFeatures: [],
      features: [],
      note: "stable",
    },
    outcomeStarvation: {
      level: "ok",
      activeDays: 30,
      livePredictions: 60,
      closedOutcomes: 60,
      note: "ok",
    },
    ongoingFairness: fairness,
  });
  assert.equal(trigger.recommendation, "review");
  assert.ok(trigger.reasons.some((r) => r.includes("fairness")));
});

test("computePsi detects shifts from a constant baseline and evaluateFeatureDrift propagates all-missing cohorts", () => {
  const psi = computePsi(
    Array.from({ length: 30 }, () => 0),
    Array.from({ length: 20 }, () => 1),
  );
  assert.ok(psi !== null && psi > 0.25);

  const allMissing = Object.fromEntries(
    FEATURE_NAMES.map((name) => [name, null]),
  );
  const base = Array.from({ length: 30 }, (_, i) => ({
    key: `m-b-${i}`,
    month: "2025-01",
    features: makeFeatures(allMissing),
    error: false,
    errorDollars: 0,
  }));
  const rec = Array.from({ length: 20 }, (_, i) => ({
    key: `m-r-${i}`,
    month: "2026-01",
    features: makeFeatures(allMissing),
    error: false,
    errorDollars: 0,
  }));
  const summary = evaluateFeatureDrift(base, rec);
  assert.equal(summary.level, "insufficient_data");
});
