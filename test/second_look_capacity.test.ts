// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks overlapping rule unions against hand-counted review-capacity outcomes.
 * @module second_look_capacity.test
 * @remarks Data handled: fabricated features and labels only.
 * Access: test only.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { capacityAnalysis } from "../server/domain/second_look_capacity.js";
import type { LabelledCase } from "../server/domain/second_look_backtest.js";
import {
  FEATURE_NAMES,
  type FeatureSet,
} from "../server/domain/second_look_features.js";
import type { RuleList } from "../server/domain/second_look_rules.js";

test("capacity unions count overlaps once and expose excluded errors and unknowns", () => {
  const cases: LabelledCase[] = Array.from({ length: 10 }, (_, i) => ({
    key: String(i),
    month: "2025-01",
    error: [0, 2, 8, 9].includes(i),
    errorDollars: 0,
    features: Object.fromEntries(
      FEATURE_NAMES.map((f) => [
        f,
        f === "HH_size_n"
          ? { ok: true, value: 2 }
          : f === "earned_by_hh_size" && i !== 9
            ? { ok: true, value: i }
            : { ok: false, needs: [f] },
      ]),
    ) as FeatureSet,
  }));
  const list: RuleList = {
    fileSha256: "test",
    rules: [2, 3].map((value, i) => ({
      rank: i + 1,
      role: "core",
      pool: "state",
      stratum: "2-3",
      conditions: [{ feature: "earned_by_hh_size", op: "<", value }],
      text: `earned_by_hh_size < ${value}`,
      precisionTrain: 0.5,
      precisionTrainLcb: 0.1,
      dollarsPerFlagTrain: 0,
      nFlaggedState: 10,
    })),
  };
  const report = capacityAnalysis(cases, list, [0.3, 0.2]);
  assert.equal(report.denominator, 10);
  assert.equal(report.unavailable, 1);
  assert.equal(report.sweeps[0].flagged, 3);
  assert.equal(report.sweeps[0].errorsFound, 2);
  assert.equal(report.sweeps[0].recallAllEligibleRecords.estimate, 0.5);
  assert.equal(report.sweeps[0].exclusion.cases, 6);
  assert.equal(report.sweeps[0].exclusion.errors, 1);
  assert.equal(report.sweeps[0].missedErrors, 2);
  assert.equal(report.sweeps[1].flagged, 2);
  assert.deepEqual(report.sweeps[1].selectedRanks, [1]);
  assert.equal(report.impact.measured, false);
  assert.throws(() => capacityAnalysis(cases, list, [NaN]));
});
