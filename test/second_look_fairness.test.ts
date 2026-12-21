// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests for the second-look fairness report and promotion gates: normal and two-proportion statistics, minimum group size and insufficient_data, disparity detection with correction, sample-size basis, and every promotion gate including preparer and approver separation.
 * @module second_look_fairness.test
 * @see docs/SECOND_LOOK_DESIGN.md (slice 7)
 * @remarks
 * Data handled: synthetic grouped cases and a one-rule list built in memory; no real data.
 * Access: none - pure computation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fisherP,
  holmAdjust,
  fairnessReport,
  minFlaggedForLift,
  evaluatePromotion,
  type PromotionPolicy,
  type PromotionEvidence,
} from "../server/domain/second_look_fairness.js";
import {
  backtest,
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
} from "../server/domain/second_look_rules.js";

const v = (value: number) => ({ ok: true as const, value });
const feats = (kids: number | null): FeatureSet =>
  Object.fromEntries(
    FEATURE_NAMES.map((n) => [
      n,
      n === "HH_size_n"
        ? v(2)
        : n === "children_i" && kids !== null
          ? v(kids)
          : { ok: false, needs: ["x." + n] },
    ]),
  ) as FeatureSet;
const rule = (stratum: (typeof STRATA)[number]): SecondLookRule => ({
  rank: 1,
  role: "core",
  stratum,
  pool: "national",
  conditions: [{ feature: "children_i", op: ">=", value: 1 }],
  text: "children_i >= 1",
  precisionTrain: 0.5,
  precisionTrainLcb: 0.4,
  dollarsPerFlagTrain: 100,
  nFlaggedState: 10,
});
const idx: RuleIndex = {
  byStratum: new Map(STRATA.map((s) => [s, [rule(s)]])),
};
let k = 0;
const many = (
  n: number,
  group: string,
  flagged: number,
  errorsWhenFlagged: number,
  errorsWhenNot = 0,
  month = "2024-03",
): LabelledCase[] =>
  Array.from({ length: n }, (_, i) => ({
    key: `k${k++}`,
    month,
    features: feats(i < flagged ? 1 : 0),
    error: i < flagged ? i < errorsWhenFlagged : i - flagged < errorsWhenNot,
    errorDollars: 10,
    groups: { g: group },
  }));

test("Fisher exact test agrees with known values and is exact on tiny counts", () => {
  // Agresti (2002) tea tasting: [[3,1],[1,3]] two-sided p = 0.4857.
  assert.ok(Math.abs(fisherP(3, 4, 1, 4)! - 0.4857) < 1e-3);
  // Identical rates: nothing to detect.
  assert.ok(Math.abs(fisherP(50, 100, 50, 100)! - 1) < 1e-6);
  assert.ok(fisherP(80, 100, 50, 100)! < 0.001);
  // Tiny counts: 0 of 5 against 5 of 5 is p = 0.0079 (2 / C(10,5)); a z test would overstate it.
  assert.ok(Math.abs(fisherP(0, 5, 5, 5)! - 2 / 252) < 1e-6);
  assert.equal(fisherP(0, 0, 5, 10), null);
  assert.equal(fisherP(0, 10, 0, 10), null);
  assert.equal(fisherP(10, 10, 10, 10), null);
});

test("Holm correction adjusts for the number of tests run and skips untested slots", () => {
  // Three tests: 0.01, 0.04, 0.03 -> sorted 0.01*3 = 0.03, 0.03*2 = 0.06, 0.04*1 = 0.04 raised to 0.06 (monotone).
  assert.deepEqual(
    holmAdjust([0.01, 0.04, null, 0.03]).map((p) =>
      p === null ? null : Number(p.toFixed(4)),
    ),
    [0.03, 0.06, null, 0.06],
  );
  assert.deepEqual(holmAdjust([null, null]), [null, null]);
  assert.deepEqual(holmAdjust([0.2]), [0.2]);
});

test("a group name such as constructor or __proto__ reads only recorded groups, so every case is ungrouped", () => {
  const cases = [...many(40, "A", 10, 5), ...many(40, "B", 10, 5)];
  for (const name of ["constructor", "__proto__", "toString"]) {
    const r = fairnessReport(cases, idx, name);
    assert.equal(r.nUngrouped, cases.length, name);
    assert.equal(r.rows.length, 1, name);
    assert.equal(typeof r.rows[0].group, "string", name);
    assert.equal(r.comparable, false, name);
  }
});

test("a small group is insufficient_data and is not compared; one group is not comparable", () => {
  const cases = [...many(100, "A", 20, 10), ...many(10, "B", 9, 9)];
  const r = fairnessReport(cases, idx, "g");
  assert.equal(
    r.rows.find((x) => x.group === "B")!.status,
    "insufficient_data",
  );
  assert.equal(r.comparisons.length, 1);
  assert.equal(r.comparable, false);
  assert.ok(r.findings.some((f) => f.startsWith("B:")));
  assert.equal(
    JSON.stringify(r).includes("k0"),
    false,
    "no case key appears in a report",
  );
});

test("error-free households flagged far more often in one group is a finding; the same list on groups with more errors is not", () => {
  // B: 50 error-free cases flagged out of 150 error-free (33%); A: 10 of 190 (5%). That is the burden, and it is found.
  const diff = fairnessReport(
    [...many(200, "A", 20, 10), ...many(200, "B", 100, 50)],
    idx,
    "g",
  );
  assert.equal(diff.comparable, true);
  assert.ok(diff.comparisons.every((x) => x.falseFlag.flagged && x.flagged));
  assert.ok(
    diff.findings.some((f) => f.startsWith("B:") && f.includes("no error")),
  );
  assert.ok(diff.rows.find((x) => x.group === "B")!.burdenShare! > 0.8);
  // B has more errors and is flagged more often, but every extra flag is an error: the false-flag rate is the same, so no finding on it.
  const earned = fairnessReport(
    [...many(200, "A", 20, 20), ...many(200, "B", 100, 100)],
    idx,
    "g",
  );
  assert.ok(earned.comparisons.every((x) => !x.falseFlag.flagged));
  assert.ok(
    earned.rows.find((x) => x.group === "B")!.flagRate.estimate! >
      earned.rows.find((x) => x.group === "A")!.flagRate.estimate!,
  );
  const same = fairnessReport(
    [...many(200, "A", 40, 20), ...many(200, "B", 42, 21)],
    idx,
    "g",
  );
  assert.ok(same.comparisons.every((x) => !x.flagged));
});

test("a real but tiny difference on a large file is not a finding; recall and precision are tested too", () => {
  // 1.7 points apart on 6,000 cases each (300 of 5,700 error-free flagged against 390 of 5,610): real at p < 0.001 after correction, below the 5-point minimum, so not flagged.
  const tiny = fairnessReport(
    [...many(6000, "A", 600, 300), ...many(6000, "B", 780, 390)],
    idx,
    "g",
  );
  assert.ok(tiny.comparisons.every((x) => !x.falseFlag.flagged));
  assert.ok(
    tiny.comparisons.some(
      (x) => x.falseFlag.pAdjusted !== null && x.falseFlag.pAdjusted < 0.05,
    ),
    "the difference is real, only too small to matter",
  );
  // Recall: A's errors are all caught, B's are mostly missed (errors among unflagged cases).
  const miss = fairnessReport(
    [...many(300, "A", 60, 60), ...many(300, "B", 60, 20, 60)],
    idx,
    "g",
  );
  assert.ok(miss.comparisons.find((x) => x.group === "B")!.recall.flagged);
  assert.ok(miss.comparisons.find((x) => x.group === "B")!.precision.flagged);
  assert.ok(
    miss.findings.some((f) => f.startsWith("B:") && f.includes("errors")),
  );
});

test("cases with no group value are shown and never compared; an unscorable group shows an unavailable-rate difference", () => {
  const noGroup: LabelledCase[] = Array.from({ length: 40 }, (_, i) => ({
    key: `n${i}`,
    month: "2024-01",
    features: feats(0),
    error: false,
    errorDollars: 0,
  }));
  const ng = fairnessReport(
    [...noGroup, ...many(100, "A", 20, 10), ...many(100, "B", 20, 10)],
    idx,
    "g",
  );
  assert.equal(ng.nUngrouped, 40);
  assert.ok(
    ng.rows.some(
      (x) =>
        x.group === "(no group recorded)" && x.status === "insufficient_data",
    ),
  );
  assert.ok(ng.comparisons.every((x) => x.group !== "(no group recorded)"));
  assert.ok(ng.findings.some((f) => f.includes("no g recorded")));
  const unscored = Array.from({ length: 100 }, (_, i) => ({
    key: `u${i}`,
    month: "2024-01",
    features: feats(null),
    error: false,
    errorDollars: 0,
    groups: { g: "U" },
  }));
  const r = fairnessReport([...many(100, "A", 20, 10), ...unscored], idx, "g");
  assert.ok(
    r.comparisons.find((x) => x.group === "U")!.unavailable.difference! > 0.9,
  );
  assert.ok(r.comparisons.find((x) => x.group === "U")!.unavailable.flagged);
  assert.throws(
    () => fairnessReport([], idx, "g", { minGroup: 0 }),
    RangeError,
  );
});

test("minFlaggedForLift: stated basis, grows as the lift shrinks, bad inputs refused", () => {
  const n2 = minFlaggedForLift(0.1, 2);
  const n15 = minFlaggedForLift(0.1, 1.5);
  assert.ok(Number.isInteger(n2) && n2 > 20 && n2 < 200);
  assert.ok(n15 > n2);
  assert.throws(() => minFlaggedForLift(0.1, 1), RangeError);
  assert.throws(() => minFlaggedForLift(0, 2), RangeError);
  assert.throws(() => minFlaggedForLift(0.6, 2), RangeError);
});

const policy: PromotionPolicy = {
  minScored: 100,
  minFlagged: 20,
  minLiftLow: 1,
  maxUnavailableShare: 0.1,
  requireHealth: false,
  healthTolerance: 0.1,
};
const good = (): PromotionEvidence => {
  const cases = [
    ...many(300, "A", 60, 40, 10, "2023-05"),
    ...many(300, "B", 60, 40, 10, "2024-05"),
  ];
  const hold = cases.filter((c) => c.month.startsWith("2024"));
  return {
    backtest: backtest(cases, idx),
    holdout: backtest(hold, idx),
    fairness: fairnessReport(cases, idx, "g"),
    health: null,
    preparedBy: "u1",
    approverId: "u2",
  };
};
const gate = (r: ReturnType<typeof evaluatePromotion>, id: string) =>
  r.gates.find((g) => g.id === id)!;

test("explicit solo-owner authorization changes only the approval-separation gate, never model quality or evidence requirements", () => {
  const evidence = { ...good(), approverId: "u1" };
  assert.equal(
    gate(evaluatePromotion(evidence, policy), "separation").pass,
    false,
  );
  const solo = evaluatePromotion(evidence, policy, { soloOwnerApproval: true });
  assert.equal(solo.pass, true);
  assert.match(gate(solo, "separation").detail, /not an independent review/);
  const insufficient = evaluatePromotion(
    { ...evidence, holdout: null },
    { ...policy, minScored: 10_000, requireHealth: true },
    { soloOwnerApproval: true },
  );
  assert.equal(insufficient.pass, false);
  assert.equal(gate(insufficient, "separation").pass, true);
  for (const id of ["sample", "holdout", "health"])
    assert.equal(gate(insufficient, id).pass, false, id);
});

test("promotion: good evidence passes every gate", () => {
  const r = evaluatePromotion(good(), policy);
  assert.equal(r.pass, true, JSON.stringify(r.gates.filter((g) => !g.pass)));
  assert.equal(r.gates.length, 6);
});

test("promotion: each missing piece of evidence fails its own gate and all failures are reported", () => {
  const e = good();
  assert.equal(
    gate(evaluatePromotion({ ...e, holdout: null }, policy), "holdout").pass,
    false,
  );
  // Fairness is reported to the approver and never blocks going live (Graham, 2026-10-16).
  assert.equal(
    evaluatePromotion({ ...e, fairness: null }, policy).gates.some(
      (g) => (g.id as string) === "fairness",
    ),
    false,
  );
  assert.equal(
    gate(evaluatePromotion(e, { ...policy, minScored: 10_000 }), "sample").pass,
    false,
  );
  assert.equal(
    gate(evaluatePromotion(e, { ...policy, minFlagged: 10_000 }), "sample")
      .pass,
    false,
  );
  assert.equal(
    gate(evaluatePromotion(e, { ...policy, minLiftLow: 50 }), "accuracy").pass,
    false,
  );
  const all = evaluatePromotion(
    { ...e, holdout: null, fairness: null, preparedBy: "u1", approverId: "u1" },
    policy,
  );
  assert.equal(all.pass, false);
  assert.ok(all.gates.filter((g) => !g.pass).length >= 2);
});

test("promotion: separation needs two different people; availability counts unscored cases", () => {
  const e = good();
  assert.equal(
    gate(evaluatePromotion({ ...e, approverId: "u1" }, policy), "separation")
      .pass,
    false,
  );
  assert.equal(
    gate(
      evaluatePromotion({ ...e, preparedBy: "", approverId: "" }, policy),
      "separation",
    ).pass,
    false,
  );
  const unscored: LabelledCase[] = Array.from({ length: 100 }, (_, i) => ({
    key: `z${i}`,
    month: "2024-05",
    features: feats(null),
    error: false,
    errorDollars: 0,
  }));
  const hold = backtest(
    [...many(300, "A", 60, 40, 10, "2024-05"), ...unscored],
    idx,
  );
  assert.equal(
    gate(evaluatePromotion({ ...e, holdout: hold }, policy), "availability")
      .pass,
    false,
  );
});

test("promotion: health is checked only when replacing a live list, against the back-test precision", () => {
  const e = good();
  const p = { ...policy, requireHealth: true };
  assert.equal(gate(evaluatePromotion(e, p), "health").pass, false);
  const base = e.backtest.precision.estimate!;
  assert.equal(
    gate(
      evaluatePromotion(
        { ...e, health: { labelled: 50, rollingPrecision: base } },
        p,
      ),
      "health",
    ).pass,
    true,
  );
  assert.equal(
    gate(
      evaluatePromotion(
        { ...e, health: { labelled: 50, rollingPrecision: base - 0.3 } },
        p,
      ),
      "health",
    ).pass,
    false,
  );
  assert.equal(
    gate(
      evaluatePromotion(
        { ...e, health: { labelled: 5, rollingPrecision: base } },
        p,
      ),
      "health",
    ).pass,
    false,
  );
});
