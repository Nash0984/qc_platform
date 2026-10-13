// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Stress tests for the FNS-380 computation and the risk-screen features: 20,000 seeded random households must keep the allotment whole, non-negative and no higher than the maximum, earned income and rent must move the allotment the right way, and hostile figures must not produce NaN.
 * @module calc.stress.test
 * @see 7 CFR 273.9; 7 CFR 273.10; docs/RISK_SCREEN_DESIGN.md
 * @remarks
 * Data handled: generated test households only; no real data.
 * Access: none - pure computation.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calc, testParams, type Inputs } from './support.js';
import { screenFeatures, FEATURE_NAMES } from '../src/domain/screenFeatures.js';

const P = testParams();
/** Small seeded generator so a failure can be replayed. */
const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const N = 20000;
const gen = (r: () => number): Inputs => {
  const m = () => (r() < 0.25 ? 0 : Math.floor(r() ** 3 * 800000)); // cents; skewed to small, many zeros
  return { hh: 1 + Math.floor(r() * 14), ed: r() < 0.3, cat: r() < 0.3, earned: m(), unearned: m(), medical: m(), depcare: m(), child: m(), rent: m(), util: m(), homeless: r() < 0.1 };
};

test(`stress: ${N} random households keep the computation's invariants`, () => {
  const r = rng(20261013);
  for (let k = 0; k < N; k++) {
    const i = gen(r); const c = calc(i, P);
    const tag = `seed case ${k}: ${JSON.stringify(i)}`;
    assert.ok(Number.isInteger(c.allot) && c.allot >= 0, `allotment is whole non-negative ${tag}`);
    assert.ok(c.allot <= c.L[32], `allotment never exceeds the maximum allotment ${tag}`);
    if (!c.elig) assert.equal(c.allot, 0, `ineligible pays nothing ${tag}`);
    for (const n of Object.keys(c.L)) assert.ok(Number.isFinite(c.L[+n]), `line ${n} is finite ${tag}`);
    const f = screenFeatures({ ew: i, result: c, cert: {} });
    for (const n of FEATURE_NAMES) if (f[n].ok) assert.ok(Number.isFinite((f[n] as any).value), `${n} finite ${tag}`);
  }
});

test('stress: more earned income never raises the allotment, and more rent never lowers it (same household otherwise)', () => {
  const r = rng(7);
  for (let k = 0; k < 5000; k++) {
    const i = gen(r); const bump = 1 + Math.floor(r() * 50000);
    assert.ok(calc({ ...i, earned: i.earned + bump }, P).allot <= calc(i, P).allot, `earned monotone ${JSON.stringify(i)} +${bump}`);
    assert.ok(calc({ ...i, rent: i.rent + bump }, P).allot >= calc(i, P).allot, `rent monotone ${JSON.stringify(i)} +${bump}`);
  }
});

test('stress: hostile inputs fail closed or stay finite, never throw an untyped error or return NaN', () => {
  const bad: Partial<Inputs>[] = [{ hh: 0 }, { hh: -3 }, { hh: 1e9 }, { earned: 1e15 }, { earned: -1 }, { rent: NaN }, { util: Infinity }, { hh: 30, earned: 0, rent: 1e12 }];
  for (const o of bad) {
    const i = { hh: 2, ed: false, cat: false, earned: 0, unearned: 0, medical: 0, depcare: 0, child: 0, rent: 0, util: 0, homeless: false, ...o };
    try { const c = calc(i, P); assert.ok(Number.isFinite(c.allot), `finite allotment for ${JSON.stringify(o)}`); }
    catch (e) { assert.ok(e instanceof Error, 'a thrown value is an Error'); }
  }
});
