// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that the rule learner finds a planted pattern through one false-discovery pass, ranks kept rules by their lower bound, drops a pattern that does not hold on later cases, finds nothing in noise, and marks seeded runs as unable to support an accuracy claim; also checks the exact binomial tail and the Benjamini-Hochberg step against hand-worked values.
 * @module second_look_train.test
 * @see docs/SECOND_LOOK_DESIGN.md
 * @remarks
 * Data handled: synthetic cases made from a fixed pseudo-random sequence; no real data.
 * Access: none - test only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type {LabelledCase} from '../server/domain/second_look_backtest.js';
import {
  FEATURE_NAMES,
  type FeatureSet,
} from '../server/domain/second_look_features.js';
import {
  benjaminiHochberg,
  binomialUpperP,
  learnRules,
} from '../server/domain/second_look_train.js';

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}
function build(
  months: string[],
  perMonth: number,
  errP: (earned: number, kids: number, m: string) => number,
  seed: number,
): LabelledCase[] {
  const r = rng(seed);
  const out: LabelledCase[] = [];
  let k = 0;
  for (const month of months)
    for (let i = 0; i < perMonth; i++) {
      const earned = Math.round(r() * 1000);
      const kids = r() < 0.5 ? 1 : 0;
      const f = Object.fromEntries(
        FEATURE_NAMES.map(n => [
          n,
          n === 'HH_size_n'
            ? {ok: true, value: 2}
            : n === 'earned_by_hh_size'
              ? {ok: true, value: earned}
              : n === 'children_i'
                ? {ok: true, value: kids}
                : {ok: false, needs: ['x.' + n]},
        ]),
      ) as FeatureSet;
      const err = r() < errP(earned, kids, month);
      out.push({
        key: `k${k++}`,
        month,
        features: f,
        error: err,
        errorDollars: err ? 50 : 0,
      });
    }
  return out;
}
const M1 = ['2023-01', '2023-02', '2023-03', '2023-04', '2023-05', '2023-06'];
const M2 = ['2024-01', '2024-02', '2024-03'];

test('finds a planted pattern and keeps it because it holds on later cases', () => {
  const p = (e: number, k: number) => (e > 600 && k === 1 ? 0.45 : 0.06);
  const res = learnRules({
    train: build(M1, 200, p, 1),
    validation: build(M2, 200, p, 2),
    provenance: 'seeded',
  });
  assert.ok(res.list.rules.length >= 1);
  assert.ok(
    res.list.rules[0].conditions.some(
      c => c.feature === 'earned_by_hh_size' || c.feature === 'children_i',
    ),
  );
  assert.ok(res.card.rules.every(r => r.validation.n >= 0));
  assert.equal(res.card.claimAllowed, false);
  assert.ok(res.card.warnings.some(w => w.startsWith('Seeded labels')));
  assert.ok(
    res.list.rules
      .flatMap(rule => rule.conditions)
      .every(
        condition => Number(condition.value.toPrecision(3)) === condition.value,
      ),
  );
});

test('drops a pattern that vanishes on later cases', () => {
  const early = (e: number, k: number) => (e > 600 && k === 1 ? 0.45 : 0.06);
  const res = learnRules({
    train: build(M1, 200, early, 3),
    validation: build(M2, 200, () => 0.06, 4),
    provenance: 'seeded',
  });
  assert.equal(res.list.rules.length, 0);
  assert.ok(
    res.card.rules.some(
      r => r.admitted && !r.kept && r.reason.includes('later cases'),
    ),
  );
});

test('admits a planted pattern through the false-discovery pass with a tiny p value, and ranks kept rules by their lower bound', () => {
  const p = (e: number, k: number) => (e > 600 && k === 1 ? 0.45 : 0.06);
  const res = learnRules({
    train: build(M1, 200, p, 11),
    validation: build(M2, 200, p, 12),
    provenance: 'seeded',
  });
  const kept = res.card.rules.filter(r => r.kept);
  assert.ok(kept.length >= 1);
  assert.ok(kept.every(r => r.admitted && r.pValue < 1e-6));
  assert.ok(res.card.fdr.tests >= kept.length);
  assert.ok(res.card.fdr.cutoffP !== null);
  const lows = res.list.rules.map(r => r.precisionTrainLcb);
  assert.deepEqual(
    lows,
    [...lows].sort((a, b) => b - a),
  );
  assert.deepEqual(
    res.list.rules.map(r => r.rank),
    res.list.rules.map((_, i) => i + 1),
  );
});

test('exact binomial upper tail matches hand-worked values', () => {
  // 8 or more heads in 10 fair tosses: (45 + 10 + 1) / 1024.
  assert.ok(Math.abs(binomialUpperP(8, 10, 0.5) - 56 / 1024) < 1e-12);
  // At least one error in 3 cases at 10 percent each: 1 - 0.9^3.
  assert.ok(Math.abs(binomialUpperP(1, 3, 0.1) - (1 - 0.729)) < 1e-12);
  assert.equal(binomialUpperP(0, 5, 0.3), 1);
  assert.equal(binomialUpperP(6, 5, 0.3), 0);
});

test('Benjamini-Hochberg admits the sorted prefix that clears the stepped limit', () => {
  // Four tests at q = 0.05: every p value clears its step, so all are admitted.
  const all = benjaminiHochberg([0.01, 0.04, 0.03, 0.005], 0.05);
  assert.deepEqual(all.admitted, [true, true, true, true]);
  assert.equal(all.cutoffP, 0.04);
  // Only the smallest clears 0.0125; 0.03 misses 0.025, so the rest are out.
  const one = benjaminiHochberg([0.01, 0.04, 0.03, 0.2], 0.05);
  assert.deepEqual(one.admitted, [true, false, false, false]);
  assert.equal(one.cutoffP, 0.01);
  const none = benjaminiHochberg([0.2, 0.5], 0.1);
  assert.deepEqual(none.admitted, [false, false]);
  assert.equal(none.cutoffP, null);
});

test('finds nothing in noise', () => {
  const res = learnRules({
    train: build(M1, 200, () => 0.1, 5),
    validation: build(M2, 200, () => 0.1, 6),
    provenance: 'seeded',
  });
  assert.equal(res.list.rules.length, 0);
});

test('a seeded run cannot support an accuracy claim and says so', () => {
  const p = (e: number, k: number) => (e > 600 && k === 1 ? 0.45 : 0.06);
  const res = learnRules({
    train: build(M1, 100, p, 7),
    validation: build(M2, 100, p, 8),
    provenance: 'seeded',
  });
  assert.equal(res.card.claimAllowed, false);
  assert.ok(res.card.warnings.some(w => w.startsWith('Seeded labels')));
});

test('seeded case output names no real county or state', async () => {
  const {seedCases} = await import('../tools/demo/seed.js');
  const hh = ['WICOMICO COUNTY', 'HOWARD COUNTY'].flatMap((county, i) =>
    Array.from({length: 5}, (_, k) => ({
      id: `${i}-${k}`,
      county,
      size: 2,
      earned: 100,
      unearned: 0,
      children: false,
      married: false,
      elderlyDisabled: false,
    })),
  );
  const text = JSON.stringify(seedCases(hh));
  assert.ok(!/wicomico|howard|maryland|pennsylvania|allegh/i.test(text));
  assert.ok(text.includes('County 01') && text.includes('State A'));
});
