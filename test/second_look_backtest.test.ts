// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests for the second-look back-test: Wilson intervals, no-data nulls, unavailable cases counted apart, precision, recall, lift and dollar recall, the latest-year hold-out and the two-list comparison.
 * @module second_look_backtest.test
 * @see docs/SECOND_LOOK_DESIGN.md (slice 6)
 * @remarks
 * Data handled: synthetic cases and a one-rule list built in memory; no real data.
 * Access: none - pure computation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  wilson,
  backtest,
  holdOutLatestYear,
  compareLists,
  type LabelledCase,
} from "../server/domain/second_look_backtest.js";
import {
  FEATURE_NAMES,
  type FeatureSet,
} from "../server/domain/second_look_features.js";
import {
  STRATA,
  type RuleIndex,
  type SecondLookRule,
  type Stratum,
} from "../server/domain/second_look_rules.js";

const v = (value: number) => ({ ok: true as const, value });
const feats = (o: Record<string, number | null>): FeatureSet =>
  Object.fromEntries(
    FEATURE_NAMES.map((n) => [
      n,
      o[n] === undefined || o[n] === null
        ? { ok: false, needs: ["x." + n] }
        : v(o[n]),
    ]),
  ) as FeatureSet;
const rule = (
  rank: number,
  stratum: Stratum,
  value: number,
): SecondLookRule => ({
  rank,
  role: "core",
  stratum,
  pool: "national",
  conditions: [{ feature: "children_i", op: ">=", value }],
  text: `children_i >= ${value}`,
  precisionTrain: 0.5,
  precisionTrainLcb: 0.4,
  dollarsPerFlagTrain: 100,
  nFlaggedState: 10,
});
const idx = (value: number): RuleIndex => ({
  byStratum: new Map(STRATA.map((s) => [s, [rule(1, s, value)]])),
});
const c = (
  key: string,
  month: string,
  kids: number | null,
  error: boolean,
  errorDollars = 0,
  hh: number | null = 2,
): LabelledCase => ({
  key,
  month,
  features: feats({ HH_size_n: hh, children_i: kids }),
  error,
  errorDollars,
});

test("wilson: known value, bounds, and no data is null not zero", () => {
  const w = wilson(5, 10);
  assert.equal(w.estimate, 0.5);
  assert.ok(
    Math.abs(w.low! - 0.2366) < 0.001 && Math.abs(w.high! - 0.7634) < 0.001,
  );
  const z = wilson(0, 10);
  assert.equal(z.low, 0);
  assert.ok(z.high! > 0.2 && z.high! < 0.35);
  assert.deepEqual(wilson(0, 0), {
    estimate: null,
    low: null,
    high: null,
    n: 0,
  });
  assert.throws(() => wilson(3, 2), RangeError);
  assert.throws(() => wilson(-1, 2), RangeError);
  assert.throws(() => wilson(1.5, 4), RangeError);
});

test("backtest: counts, precision, recall, lift and dollar recall", () => {
  const cases = [
    c("a", "2024-01", 1, true, 300),
    c("b", "2024-01", 1, false),
    c("c", "2024-02", 0, true, 100),
    c("d", "2024-02", 0, false),
    c("e", "2024-03", 0, false),
    c("f", "2024-03", 0, false),
  ];
  const r = backtest(cases, idx(1));
  assert.equal(r.nScored, 6);
  assert.equal(r.nFlagged, 2);
  assert.equal(r.nUnavailable, 0);
  assert.equal(r.baseRate.estimate, 2 / 6);
  assert.equal(r.precision.estimate, 0.5);
  assert.equal(r.recall.estimate, 0.5);
  assert.deepEqual(r.confusion, {
    truePositive: 1,
    falsePositive: 1,
    falseNegative: 1,
    trueNegative: 3,
  });
  assert.equal(r.falseFlagRate.estimate, 1 / 4);
  assert.equal(r.specificity.estimate, 3 / 4);
  assert.ok(Math.abs(r.lift! - 1.5) < 1e-9);
  assert.ok(r.liftLow! < r.lift!);
  assert.equal(r.dollarRecall, 0.75);
  assert.equal(r.dollarsPerFlag, 150);
});

test("backtest reports direction-specific capture and dollars when labels include direction", () => {
  const cases = [
    { ...c("over", "2024-01", 1, true, 100), errorDirection: "over" as const },
    { ...c("under", "2024-01", 0, true, 50), errorDirection: "under" as const },
    {
      ...c("ineligible", "2024-01", 0, true, 25),
      errorDirection: "ineligible" as const,
    },
  ];
  const r = backtest(cases, idx(1));
  assert.equal(r.errorDirections.over.errors, 1);
  assert.equal(r.errorDirections.over.flaggedErrors, 1);
  assert.equal(r.errorDirections.over.dollarRecall, 1);
  assert.equal(r.errorDirections.under.flaggedErrors, 0);
  assert.equal(r.errorDirections.under.dollarRecall, 0);
  assert.equal(r.errorDirections.ineligible.dollarRecall, 0);
  assert.equal(r.errorDirections.unknown.errors, 0);
  assert.equal(r.errorDirections.unknown.dollarRecall, null);
});

test("backtest: unavailable cases are counted apart and never as right or wrong", () => {
  const cases = [
    c("a", "2024-01", 1, true, 50),
    c("b", "2024-01", 0, false),
    c("x", "2024-01", null, true, 900),
    c("y", "2024-01", 1, false, 0, null),
  ];
  const r = backtest(cases, idx(1));
  assert.equal(r.nCases, 4);
  assert.equal(r.nScored, 2);
  assert.equal(r.nUnavailable, 2);
  assert.equal(r.nUnavailableErrors, 1);
  assert.equal(r.baseRate.n, 2);
  assert.equal(r.dollarRecall, 1);
});

test("backtest: nothing scored or nothing flagged gives nulls, not zeros", () => {
  const none = backtest([c("x", "2024-01", null, true)], idx(1));
  assert.equal(none.nScored, 0);
  assert.equal(none.precision.estimate, null);
  assert.equal(none.lift, null);
  assert.equal(none.dollarRecall, null);
  assert.equal(none.dollarsPerFlag, null);
  assert.equal(none.falseFlagRate.estimate, null);
  assert.equal(none.specificity.estimate, null);
  const noFlag = backtest([c("a", "2024-01", 0, true, 10)], idx(1));
  assert.equal(noFlag.nFlagged, 0);
  assert.equal(noFlag.precision.estimate, null);
  assert.equal(noFlag.recall.estimate, 0);
  assert.equal(noFlag.dollarRecall, 0);
  const noErrors = backtest([c("a", "2024-01", 1, false)], idx(1));
  assert.equal(noErrors.lift, null);
  assert.equal(noErrors.recall.estimate, null);
  assert.equal(noErrors.falseFlagRate.estimate, 1);
  assert.equal(noErrors.specificity.estimate, 0);
});

test("backtest refuses a negative or non-finite dollar figure", () => {
  assert.throws(
    () => backtest([c("a", "2024-01", 1, true, -5)], idx(1)),
    RangeError,
  );
  assert.throws(
    () => backtest([c("a", "2024-01", 1, true, Number.NaN)], idx(1)),
    RangeError,
  );
});

test("hold-out: the latest calendar year is split off; one year cannot be held out", () => {
  const cases = [
    c("a", "2023-12", 1, true),
    c("b", "2024-01", 1, false),
    c("c", "2024-06", 0, false),
  ];
  const h = holdOutLatestYear(cases)!;
  assert.equal(h.year, "2024");
  assert.equal(h.train.length, 1);
  assert.equal(h.holdout.length, 2);
  assert.equal(
    holdOutLatestYear([c("a", "2024-01", 1, true), c("b", "2024-09", 1, true)]),
    null,
  );
  assert.equal(holdOutLatestYear([]), null);
});

test("compare: both lists run on the same cases and the differences are signed", () => {
  const cases = [
    c("a", "2024-01", 2, true, 200),
    c("b", "2024-01", 1, false),
    c("c", "2024-02", 0, true, 100),
    c("d", "2024-02", 0, false),
  ];
  const cmp = compareLists(cases, idx(2), idx(1));
  assert.equal(cmp.sameCases, 4);
  assert.equal(cmp.a.nFlagged, 1);
  assert.equal(cmp.b.nFlagged, 2);
  assert.equal(cmp.precisionDifference, 1 - 0.5);
  assert.ok(
    Math.abs(cmp.dollarRecallDifference! - (200 / 300 - 200 / 300)) < 1e-9,
  );
  const empty = compareLists([c("x", "2024-01", null, true)], idx(2), idx(1));
  assert.equal(empty.precisionDifference, null);
});
