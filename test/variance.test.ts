// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests variance(): the Item 8 code and error amount from EW and State QC figures, including ties, the $59 tolerance, minimum benefit and ineligible cases.
 * @module variance.test
 * @see Handbook 310 s.1220, 1231, 1232; FNS-380-1 Item 8
 * @remarks
 * Data handled: synthetic test data only (invented household income).
 * Access: none - pure computation.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  calc,
  variance,
  testParams,
  withTolerance,
  toCents,
  type Inputs,
} from "./support.js";
import { variance as varianceC } from "../server/domain/calc.js";
import { QcRules } from "../server/domain/qc_rules.js";
import { ruleSetFromSourceFiles } from "../server/rules/load.js";
import { RuleSet } from "../server/rules/ruleset.js";

/**
 * ew = EW (agency) figures = column 1; sq = State QC figures = column 2. Tolerance: error counts only when strictly greater than $59.
 *
 * One-person household allotments used (TFP 306, std 217, no shelter), allotment = 306 - ceil(0.3 * (U - 217)):
 *   U=217 net 0    -> 306        U=317 net 100 -> 30  -> 276      U=411 net 194 -> 58.2 -> 59 -> 247
 *   U=417 net 200 -> 60 -> 246      U=517 net 300 -> 90 -> 216      U=1547 net 1330 (at limit) -> 399 -> negative -> $25 minimum
 * Ineligible one-person household: earned 1730 (gross 1730 > 1729).
 */
const P = testParams();
const B: Inputs = {
  hh: 1,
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
};
const u = (unearned: number): Inputs => ({ ...B, unearned });
const INELIG: Inputs = { ...B, earned: 1730 };

test("fixture sanity: the hand-computed allotments above", () => {
  assert.deepEqual(
    [217, 317, 411, 417, 517, 1547].map((x) => calc(u(x), P).allot),
    [306, 276, 247, 246, 216, 25],
  );
  assert.equal(calc(INELIG, P).elig, false);
});

describe("both eligible", () => {
  test("equal allotments: code 1, amount 0, not over, diff 0", () => {
    const v = variance(u(317), u(317), P);
    assert.equal(v.code, 1);
    assert.equal(v.amt, 0);
    assert.equal(v.over, false);
    assert.equal(v.item8, 1);
    assert.equal(v.diff, 0);
  });
  test("different income but identical allotment (tie) is code 1: net 0 and net -50 both give 306", () => {
    const v = variance(u(217), u(100), P);
    assert.equal(v.a.allot, 306);
    assert.equal(v.b.allot, 306);
    assert.equal(v.code, 1);
    assert.equal(v.amt, 0);
  });
  // EW 306 vs SQ 276: EW issued 30 too much -> overissuance. 30 <= 59 so below the tolerance.
  test("EW higher than SQ by 30: code 2, amount 30, diff +30, below tolerance", () => {
    const v = variance(u(217), u(317), P);
    assert.equal(v.code, 2);
    assert.equal(v.amt, 30);
    assert.equal(v.diff, 30);
    assert.equal(v.over, false);
  });
  test("EW lower than SQ by 30: code 3, amount 30 (absolute), diff -30, below tolerance", () => {
    const v = variance(u(317), u(217), P);
    assert.equal(v.code, 3);
    assert.equal(v.amt, 30);
    assert.equal(v.diff, -30);
    assert.equal(v.over, false);
  });
  // EW 306 vs SQ 247 = exactly 59: not an error (strictly greater than $59 required)
  test("overissuance of exactly $59 is not over the threshold", () => {
    const v = variance(u(217), u(411), P);
    assert.equal(v.amt, 59);
    assert.equal(v.code, 2);
    assert.equal(v.over, false);
  });
  // EW 306 vs SQ 246 = 60
  test("overissuance of $60 is over the threshold: code 2 and item8 2", () => {
    const v = variance(u(217), u(417), P);
    assert.equal(v.amt, 60);
    assert.equal(v.code, 2);
    assert.equal(v.over, true);
    assert.equal(v.item8, 2);
  });
  test("underissuance of exactly $59 is not over; $60 is over with item8 3", () => {
    const at = variance(u(411), u(217), P);
    assert.equal(at.amt, 59);
    assert.equal(at.code, 3);
    assert.equal(at.over, false);
    const above = variance(u(417), u(217), P);
    assert.equal(above.amt, 60);
    assert.equal(above.code, 3);
    assert.equal(above.over, true);
    assert.equal(above.item8, 3);
  });
  // Larger gap: 306 vs 216 = 90
  test("overissuance of 90: over, item8 2", () => {
    const v = variance(u(217), u(517), P);
    assert.equal(v.amt, 90);
    assert.equal(v.over, true);
    assert.equal(v.item8, 2);
  });

  // Handbook 310 s.1231: Item 8 code 2 = "Overissuance (regardless of the error threshold)", code 3 = "Underissuance (regardless of the
  // error threshold)"; code 1 = "Amount correct (allotment difference $0)". s.1220: differences at or below the threshold are
  // still "an overissuance or an underissuance and must be recorded on Form FNS-380-1".
  // EW 306 vs SQ 276 is a $30 overissuance, so Item 8 must be 2 even though it is below the $59 tolerance.
  test("Item 8 for a $30 overissuance is 2, not 1 (Handbook s.1231: codes 2/3 apply regardless of the error threshold)", () => {
    const v = variance(u(217), u(317), P);
    assert.equal(v.item8, 2);
  });
  test("Item 8 for a $30 underissuance is 3, not 1 (Handbook s.1231)", () => {
    const v = variance(u(317), u(217), P);
    assert.equal(v.item8, 3);
  });
  test("Item 8 for a $59 overissuance (exactly at tolerance) is 2 (Handbook s.1231)", () => {
    assert.equal(variance(u(217), u(411), P).item8, 2);
  });
});

describe("eligibility differs", () => {
  // EW eligible with 306, SQ ineligible: whole allotment issued in error (s.1220), Item 8 code 4
  test("EW eligible, SQ ineligible: code 4, amount is the whole EW allotment (306), over", () => {
    const v = variance(u(217), INELIG, P);
    assert.equal(v.code, 4);
    assert.equal(v.amt, 306);
    assert.equal(v.over, true);
    assert.equal(v.item8, 4);
    assert.equal(v.diff, 306);
  });
  // s.1220: "For cases that are ineligible, the total allotment amount is issued in error, regardless of whether it exceeds the error threshold."
  test("EW eligible with the $25 minimum benefit, SQ ineligible: still code 4 and over although 25 < 59", () => {
    const v = variance(u(1547), INELIG, P);
    assert.equal(v.a.allot, 25);
    assert.equal(v.amt, 25);
    assert.equal(v.code, 4);
    assert.equal(v.over, true);
    assert.equal(v.item8, 4);
  });
  // Without the authorized amount the worker figures stand in for it, and an ineligible recompute stands in as $0 issued. Such a result is never cleared (REV-01).
  // A case the agency issued nothing for was listed in error (Handbook 310 s.332); with the authorized amount, authorized_allotment.test.ts covers REV-05.
  test("without the authorized amount: EW ineligible, SQ eligible with 306: code 3, amount 306, over, diff -306", () => {
    const v = variance(INELIG, u(217), P);
    assert.equal(v.code, 3);
    assert.equal(v.amt, 306);
    assert.equal(v.over, true);
    assert.equal(v.item8, 3);
    assert.equal(v.diff, -306);
  });
  test("without the authorized amount: EW ineligible, SQ eligible with only the $25 minimum: code 3, amount 25, not over", () => {
    const v = variance(INELIG, u(1547), P);
    assert.equal(v.code, 3);
    assert.equal(v.amt, 25);
    assert.equal(v.over, false);
  });
  test("both ineligible: code 1, amount 0, not over, diff 0", () => {
    const v = variance(INELIG, { ...B, earned: 2500 }, P);
    assert.equal(v.a.elig, false);
    assert.equal(v.b.elig, false);
    assert.equal(v.code, 1);
    assert.equal(v.amt, 0);
    assert.equal(v.over, false);
    assert.equal(v.item8, 1);
  });
  // net-test failure rather than gross: hh1 unearned 1548 -> net 1331 > 1330
  test("both ineligible for different reasons (gross vs net) still code 1", () => {
    const v = variance(u(1548), INELIG, P);
    assert.equal(v.a.netFail, true);
    assert.equal(v.b.grossFail, true);
    assert.equal(v.code, 1);
  });
});

describe("properties", () => {
  const rng = (seed: number) => () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gen = (r: () => number): Inputs => ({
    ...B,
    hh: 1 + Math.floor(r() * 6),
    ed: r() < 0.2,
    earned: r() < 0.5 ? 0 : Math.floor(r() * 4000),
    unearned: Math.floor(r() * 3000),
    rent: Math.floor(r() * 1500),
    medical: r() < 0.3 ? Math.floor(r() * 300) : 0,
  });

  test("structural invariants: amount >= 0, diff = a - b, code in 1..4, over iff code 4 or amount > 59, item8 = code when over", () => {
    const r = rng(11);
    for (let k = 0; k < 3000; k++) {
      const ew = gen(r),
        sq = gen(r);
      const v = variance(ew, sq, P);
      assert.ok(v.amt >= 0);
      assert.equal(v.diff, v.a.allot - v.b.allot);
      assert.ok([1, 2, 3, 4].includes(v.code));
      assert.equal(v.over, v.code === 4 || v.amt > 59);
      if (v.over) assert.equal(v.item8, v.code);
      if (v.code === 1) assert.equal(v.amt, 0);
    }
  });
  test("swapping EW and SQ swaps code 2 and 3 when both are eligible and keeps the amount", () => {
    const r = rng(12);
    for (let k = 0; k < 3000; k++) {
      const ew = gen(r),
        sq = gen(r);
      const v = variance(ew, sq, P),
        w = variance(sq, ew, P);
      if (v.a.elig && v.b.elig) {
        assert.equal(v.amt, w.amt);
        assert.equal(v.code, w.code === 2 ? 3 : w.code === 3 ? 2 : 1);
      }
    }
  });
  test("identical inputs always give code 1 and amount 0", () => {
    const r = rng(13);
    for (let k = 0; k < 500; k++) {
      const i = gen(r);
      const v = variance(i, i, P);
      assert.equal(v.code, 1);
      assert.equal(v.amt, 0);
      assert.equal(v.over, false);
    }
  });
  test("threshold comes from the rules: a State layer override of 29 makes a $30 overissuance an error; 30 does not", () => {
    assert.equal(variance(u(217), u(317), withTolerance(P, 29)).over, true);
    assert.equal(variance(u(217), u(317), withTolerance(P, 30)).over, false);
    assert.equal(
      variance(u(217), u(317), P).over,
      false,
      "the Federal threshold is unchanged for everyone else",
    );
  });
});

describe("tolerance not published", () => {
  // The shipped rules with the FY2027 tolerance taken out, as they stood before FNS published it.
  const unpublished = () =>
    new RuleSet(
      ruleSetFromSourceFiles()
        .all()
        .filter(
          (r) =>
            !(
              r.id === "snap.param.tolerance" &&
              r.effective.from === "2026-10-01"
            ),
        ),
    );
  const ctxFor = (m: string) => new QcRules(unpublished()).context(m);
  test("within FY2026 the tolerance is known and over is decided", () => {
    const v = varianceC(toCents(u(217)), toCents(u(317)), ctxFor("2026-09"));
    assert.equal(v.toleranceKnown, true);
    assert.equal(v.over, false);
    assert.equal(v.item8, 2);
  });
  test("with no published tolerance, over is null, not a thrown error, and nothing is guessed", () => {
    const v = varianceC(toCents(u(217)), toCents(u(317)), ctxFor("2026-10"));
    assert.equal(v.toleranceKnown, false);
    assert.equal(v.over, null);
    assert.equal(v.item8, 2);
    assert.equal(v.amt, 3000);
  });
  test("an ineligible finding (code 4) always counts, so it does not need the tolerance", () => {
    const v = varianceC(toCents(u(217)), toCents(INELIG), ctxFor("2026-10"));
    assert.equal(v.toleranceKnown, false);
    assert.equal(v.code, 4);
    assert.equal(v.over, true);
  });
});
