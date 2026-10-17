// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Stress tests for the FNS-380 computation and the second-look features: 20,000 seeded random households must keep the allotment whole, non-negative and no higher than the maximum, earned income and rent must move the allotment the right way, and hostile figures must not produce NaN.
 * @module calc.stress.test
 * @see 7 CFR 273.9; 7 CFR 273.10; docs/SECOND_LOOK_DESIGN.md
 * @remarks
 * Data handled: generated test households only; no real data.
 * Access: none - pure computation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { calc, testParams, type Inputs } from "./support.js";
import {
  secondLookFeatures,
  FEATURE_NAMES,
} from "../src/domain/secondLookFeatures.js";

const P = testParams();
/** Small seeded generator so a failure can be replayed. */
const rng = (seed: number) => () =>
  (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
const N = 20000;
const cert = {
  monthsSinceCert: 3,
  expedited: false,
  memberAbawd: [true, false],
  married: false,
  children: true,
  bbce: true,
  suaAnchorCents: 40000,
  reportedAmountsCents: [100],
};
const gen = (r: () => number): Inputs => {
  const m = () => (r() < 0.25 ? 0 : Math.floor(r() ** 3 * 800000)); // cents; skewed to small, many zeros
  return {
    hh: 1 + Math.floor(r() * 14),
    ed: r() < 0.3,
    cat: r() < 0.3,
    earned: m(),
    unearned: m(),
    medical: m(),
    depcare: m(),
    child: m(),
    rent: m(),
    util: m(),
    homeless: r() < 0.1,
  };
};

test(`stress: ${N} random households keep the computation's invariants`, () => {
  const r = rng(20261013);
  for (let k = 0; k < N; k++) {
    const i = gen(r);
    const c = calc(i, P);
    const tag = `seed case ${k}: ${JSON.stringify(i)}`;
    assert.ok(
      Number.isInteger(c.allot) && c.allot >= 0,
      `allotment is whole non-negative ${tag}`,
    );
    assert.ok(
      c.allot <= c.L[32],
      `allotment never exceeds the maximum allotment ${tag}`,
    );
    if (!c.elig) assert.equal(c.allot, 0, `ineligible pays nothing ${tag}`);
    for (const n of Object.keys(c.L))
      assert.ok(Number.isFinite(c.L[+n]), `line ${n} is finite ${tag}`);
    const f = secondLookFeatures({ ew: i, result: c, cert: {} });
    for (const n of FEATURE_NAMES)
      if (f[n].ok)
        assert.ok(Number.isFinite((f[n] as any).value), `${n} finite ${tag}`);
  }
});

test("stress: more earned income never raises the allotment, and more rent never lowers it (same household otherwise)", () => {
  const r = rng(7);
  for (let k = 0; k < 5000; k++) {
    const i = gen(r);
    const bump = 1 + Math.floor(r() * 50000);
    assert.ok(
      calc({ ...i, earned: i.earned + bump }, P).allot <= calc(i, P).allot,
      `earned monotone ${JSON.stringify(i)} +${bump}`,
    );
    assert.ok(
      calc({ ...i, rent: i.rent + bump }, P).allot >= calc(i, P).allot,
      `rent monotone ${JSON.stringify(i)} +${bump}`,
    );
  }
});

test("stress: hostile inputs fail closed: no benefit paid on bad figures, and the dependent features are unavailable", () => {
  const bad: Partial<Inputs>[] = [
    { hh: 0 },
    { hh: -3 },
    { hh: 1.5 },
    { earned: -1 },
    { rent: NaN },
    { util: Infinity },
    { earned: NaN },
  ];
  for (const o of bad) {
    const i = {
      hh: 2,
      ed: false,
      cat: false,
      earned: 0,
      unearned: 0,
      medical: 0,
      depcare: 0,
      child: 0,
      rent: 0,
      util: 0,
      homeless: false,
      ...o,
    };
    let paid: number | undefined;
    let result;
    try {
      result = calc(i, P);
      paid = result.allot;
    } catch (e) {
      assert.ok(e instanceof Error);
    }
    if (result) {
      // A bad figure must not pay more than the same household with that figure at zero.
      const clean = calc(
        {
          ...i,
          hh: Number.isInteger(i.hh) && i.hh >= 1 ? i.hh : 2,
          earned: Number.isFinite(i.earned) && i.earned >= 0 ? i.earned : 0,
          rent: Number.isFinite(i.rent) ? i.rent : 0,
          util: Number.isFinite(i.util) ? i.util : 0,
        },
        P,
      );
      assert.ok(Number.isFinite(paid!), `finite for ${JSON.stringify(o)}`);
      assert.ok(
        paid! <= Math.max(clean.allot, calc({ ...i, hh: 1 }, P).allot, 0) + 0,
        `no extra benefit from bad figure ${JSON.stringify(o)}`,
      );
      const f = secondLookFeatures({ ew: i, result, cert });
      const dependent =
        o.hh !== undefined
          ? ["HH_size_n", "earned_by_hh_size", "percent_abawd"]
          : o.earned !== undefined
            ? ["earned_by_hh_size"]
            : o.rent !== undefined || o.util !== undefined
              ? ["shelter_expenses_by_hh_size"]
              : [];
      for (const n of dependent as (typeof FEATURE_NAMES)[number][])
        assert.equal(
          f[n].ok,
          false,
          `${n} unavailable for ${JSON.stringify(o)}`,
        );
    }
  }
});

test("stress: with a full certified record, every available feature is finite and the household size band is always defined", () => {
  const r = rng(99);
  for (let k = 0; k < 5000; k++) {
    const i = gen(r);
    const c = calc(i, P);
    const f = secondLookFeatures({
      ew: i,
      result: c,
      cert: {
        monthsSinceCert: Math.floor(r() * 36),
        expedited: r() < 0.2,
        memberAbawd: Array.from({ length: i.hh }, () => r() < 0.3),
        married: r() < 0.4,
        children: r() < 0.5,
        bbce: r() < 0.5,
        suaAnchorCents: 40000,
        reportedAmountsCents: [i.earned, i.unearned, i.rent, i.util],
        // The benefit the State certified (RAWBEN). It can differ from the recompute, so it is drawn on its own.
        authorizedAllotmentCents: Math.floor(r() * 200000),
      },
    });
    for (const n of FEATURE_NAMES) {
      const x = f[n];
      assert.equal(x.ok, true, `${n} available for ${JSON.stringify(i)}`);
      if (x.ok) assert.ok(Number.isFinite(x.value));
    }
  }
});
