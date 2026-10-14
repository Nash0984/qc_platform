// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests for the second-look fairness report and promotion gates: normal and two-proportion statistics, minimum group size and insufficient_data, disparity detection with correction, sample-size basis, and every promotion gate including preparer and approver separation.
 * @module secondLookFairness.test
 * @see docs/SECOND_LOOK_DESIGN.md (slice 7)
 * @remarks
 * Data handled: synthetic grouped cases and a one-rule list built in memory; no real data.
 * Access: none - pure computation.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalCdf, twoProportionP, fairnessReport, minFlaggedForLift, evaluatePromotion, type PromotionPolicy, type PromotionEvidence } from '../src/domain/secondLookFairness.js';
import { backtest, type LabelledCase } from '../src/domain/secondLookBacktest.js';
import { FEATURE_NAMES, type FeatureSet } from '../src/domain/secondLookFeatures.js';
import { STRATA, type RuleIndex, type SecondLookRule } from '../src/domain/secondLookRules.js';

const v = (value: number) => ({ ok: true as const, value });
const feats = (kids: number | null): FeatureSet =>
  Object.fromEntries(FEATURE_NAMES.map((n) => [n, n === 'HH_size_n' ? v(2) : n === 'children_i' && kids !== null ? v(kids) : { ok: false, needs: ['x.' + n] }])) as FeatureSet;
const rule = (stratum: (typeof STRATA)[number]): SecondLookRule => ({ rank: 1, role: 'core', stratum, pool: 'national', conditions: [{ feature: 'children_i', op: '>=', value: 1 }], text: 'children_i >= 1', precisionTrain: 0.5, precisionTrainLcb: 0.4, dollarsPerFlagTrain: 100, nFlaggedState: 10 });
const idx: RuleIndex = { byStratum: new Map(STRATA.map((s) => [s, [rule(s)]])) };
let k = 0;
const many = (n: number, group: string, flagged: number, errorsWhenFlagged: number, errorsWhenNot = 0, month = '2024-03'): LabelledCase[] =>
  Array.from({ length: n }, (_, i) => ({ key: `k${k++}`, month, features: feats(i < flagged ? 1 : 0), error: i < flagged ? i < errorsWhenFlagged : i - flagged < errorsWhenNot, errorDollars: 10, groups: { g: group } }));

test('normalCdf and the two-proportion test agree with known values', () => {
  assert.ok(Math.abs(normalCdf(0) - 0.5) < 1e-7);
  assert.ok(Math.abs(normalCdf(1.96) - 0.975) < 1e-3);
  assert.ok(Math.abs(normalCdf(-1.96) - 0.025) < 1e-3);
  assert.ok(Math.abs(twoProportionP(50, 100, 50, 100)! - 1) < 1e-6);
  assert.ok(twoProportionP(80, 100, 50, 100)! < 0.001);
  assert.equal(twoProportionP(0, 0, 5, 10), null);
  assert.equal(twoProportionP(0, 10, 0, 10), null);
  assert.equal(twoProportionP(10, 10, 10, 10), null);
});

test('a small group is insufficient_data and is not compared; one group is not comparable', () => {
  const cases = [...many(100, 'A', 20, 10), ...many(10, 'B', 9, 9)];
  const r = fairnessReport(cases, idx, 'g');
  assert.equal(r.rows.find((x) => x.group === 'B')!.status, 'insufficient_data');
  assert.equal(r.comparisons.length, 1);
  assert.equal(r.comparable, false);
  assert.ok(r.findings.some((f) => f.startsWith('B:')));
  assert.equal(JSON.stringify(r).includes('k0'), false, 'no case key appears in a report');
});

test('a group flagged far more often is detected after correction; similar groups are not', () => {
  const diff = fairnessReport([...many(200, 'A', 20, 10), ...many(200, 'B', 100, 50)], idx, 'g');
  assert.equal(diff.comparable, true);
  assert.ok(diff.comparisons.every((x) => x.flagged));
  assert.ok(diff.rows.find((x) => x.group === 'B')!.burdenShare! > 0.8);
  const same = fairnessReport([...many(200, 'A', 40, 20), ...many(200, 'B', 42, 21)], idx, 'g');
  assert.ok(same.comparisons.every((x) => !x.flagged));
});

test('cases with no group value fall in unknown; an unscorable group shows an unavailable-rate difference', () => {
  const noGroup: LabelledCase[] = Array.from({ length: 40 }, (_, i) => ({ key: `n${i}`, month: '2024-01', features: feats(0), error: false, errorDollars: 0 }));
  assert.equal(fairnessReport(noGroup, idx, 'g').rows[0]!.group, 'unknown');
  const unscored = Array.from({ length: 100 }, (_, i) => ({ key: `u${i}`, month: '2024-01', features: feats(null), error: false, errorDollars: 0, groups: { g: 'U' } }));
  const r = fairnessReport([...many(100, 'A', 20, 10), ...unscored], idx, 'g');
  assert.ok(r.comparisons.find((x) => x.group === 'U')!.unavailableRateDifference! > 0.9);
  assert.throws(() => fairnessReport([], idx, 'g', { minGroup: 0 }), RangeError);
});

test('minFlaggedForLift: stated basis, grows as the lift shrinks, bad inputs refused', () => {
  const n2 = minFlaggedForLift(0.1, 2); const n15 = minFlaggedForLift(0.1, 1.5);
  assert.ok(Number.isInteger(n2) && n2 > 20 && n2 < 200);
  assert.ok(n15 > n2);
  assert.throws(() => minFlaggedForLift(0.1, 1), RangeError);
  assert.throws(() => minFlaggedForLift(0, 2), RangeError);
  assert.throws(() => minFlaggedForLift(0.6, 2), RangeError);
});

const policy: PromotionPolicy = { minScored: 100, minFlagged: 20, minLiftLow: 1, maxUnavailableShare: 0.1, requireFairness: true, requireHealth: false, healthTolerance: 0.1 };
const good = (): PromotionEvidence => {
  const cases = [...many(300, 'A', 60, 40, 10, '2023-05'), ...many(300, 'B', 60, 40, 10, '2024-05')];
  const hold = cases.filter((c) => c.month.startsWith('2024'));
  return { backtest: backtest(cases, idx), holdout: backtest(hold, idx), fairness: fairnessReport(cases, idx, 'g'), health: null, preparedBy: 'u1', approverId: 'u2' };
};
const gate = (r: ReturnType<typeof evaluatePromotion>, id: string) => r.gates.find((g) => g.id === id)!;

test('promotion: good evidence passes every gate', () => {
  const r = evaluatePromotion(good(), policy);
  assert.equal(r.pass, true, JSON.stringify(r.gates.filter((g) => !g.pass)));
  assert.equal(r.gates.length, 7);
});

test('promotion: each missing piece of evidence fails its own gate and all failures are reported', () => {
  const e = good();
  assert.equal(gate(evaluatePromotion({ ...e, holdout: null }, policy), 'holdout').pass, false);
  assert.equal(gate(evaluatePromotion({ ...e, fairness: null }, policy), 'fairness').pass, false);
  assert.equal(gate(evaluatePromotion({ ...e, fairness: null }, { ...policy, requireFairness: false }), 'fairness').pass, true);
  assert.equal(gate(evaluatePromotion(e, { ...policy, minScored: 10_000 }), 'sample').pass, false);
  assert.equal(gate(evaluatePromotion(e, { ...policy, minFlagged: 10_000 }), 'sample').pass, false);
  assert.equal(gate(evaluatePromotion(e, { ...policy, minLiftLow: 50 }), 'accuracy').pass, false);
  const all = evaluatePromotion({ ...e, holdout: null, fairness: null, preparedBy: 'u1', approverId: 'u1' }, policy);
  assert.equal(all.pass, false);
  assert.ok(all.gates.filter((g) => !g.pass).length >= 3);
});

test('promotion: separation needs two different people; availability counts unscored cases', () => {
  const e = good();
  assert.equal(gate(evaluatePromotion({ ...e, approverId: 'u1' }, policy), 'separation').pass, false);
  assert.equal(gate(evaluatePromotion({ ...e, preparedBy: '', approverId: '' }, policy), 'separation').pass, false);
  const unscored: LabelledCase[] = Array.from({ length: 100 }, (_, i) => ({ key: `z${i}`, month: '2024-05', features: feats(null), error: false, errorDollars: 0 }));
  const hold = backtest([...many(300, 'A', 60, 40, 10, '2024-05'), ...unscored], idx);
  assert.equal(gate(evaluatePromotion({ ...e, holdout: hold }, policy), 'availability').pass, false);
});

test('promotion: health is checked only when replacing a live list, against the back-test precision', () => {
  const e = good(); const p = { ...policy, requireHealth: true };
  assert.equal(gate(evaluatePromotion(e, p), 'health').pass, false);
  const base = e.backtest.precision.estimate!;
  assert.equal(gate(evaluatePromotion({ ...e, health: { labelled: 50, rollingPrecision: base } }, p), 'health').pass, true);
  assert.equal(gate(evaluatePromotion({ ...e, health: { labelled: 50, rollingPrecision: base - 0.3 } }, p), 'health').pass, false);
  assert.equal(gate(evaluatePromotion({ ...e, health: { labelled: 5, rollingPrecision: base } }, p), 'health').pass, false);
});
