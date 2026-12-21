// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the homeless shelter deduction in the SNAP budget: the standard amount for the year, that it replaces excess shelter costs instead of adding to them, that it cannot push net income below zero, and that a household that is not homeless gets none of it.
 * @module calc.homeless.test
 * @see 7 CFR 273.9(d)(6)(i); FNS-380 lines 21-24; FNS SNAP FY2026 and FY2027 deduction tables (Table 4)
 * @remarks
 * Data handled: synthetic household budgets only; no personal data.
 * Access: none - pure computation.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { calc, keepCents, testParams, type Inputs } from "./support.js";

/**
 * Every expected value is worked by hand, never copied from calc() output.
 * FY2027 (sample month October 2026): homeless shelter deduction $205.66 (FNS Table 4), standard deduction $217 for 1-3 people,
 * maximum allotment for one person $306, shelter cap $769. FY2026 (sample month September 2026): homeless shelter deduction $198.99.
 * 30% of net income is rounded up to the next dollar; the round-allotment-down option gives the same allotment in these cases.
 */
// These cases check arithmetic to the cent, so they run as a State that keeps cents (7 CFR 273.10(e)(1)(ii)(B)).
const P = keepCents(testParams());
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
const run = (o: Partial<Inputs>, params = P) => calc({ ...B, ...o }, params);

describe("homeless shelter deduction (7 CFR 273.9(d)(6)(i), FNS-380 line 21)", () => {
  test("the standard amount follows the sample month: $198.99 for FY2026, $205.66 for FY2027, nothing if not homeless", () => {
    assert.equal(
      run({ homeless: true, unearned: 1017 }, testParams("2026-09")).L[21],
      198.99,
    );
    assert.equal(run({ homeless: true, unearned: 1017 }).L[21], 205.66);
    assert.equal(run({ unearned: 1017 }).L[21], 0);
  });
  test("one person, $1,017 unearned: 1017 - 217 = 800; less 205.66 = 594.34; 30% = 178.30 -> 179; 306 - 179 = 127", () => {
    const r = run({ homeless: true, unearned: 1017 });
    assert.equal(r.L[21], 205.66);
    assert.equal(r.L[22], 594.34, "FNS-380 line 22 is income after line 21");
    assert.equal(r.L[30], 594.34);
    assert.equal(r.L[33], 179);
    assert.equal(r.elig, true);
    assert.equal(r.allot, 127);
  });
  test("the deduction replaces excess shelter: the same household with $900 rent entered gets the same budget", () => {
    const a = run({ homeless: true, unearned: 1017 }),
      b = run({ homeless: true, unearned: 1017, rent: 900, util: 100 });
    assert.equal(
      b.L[24],
      0,
      "FNS-380 line 24 is not used by a household taking the homeless deduction",
    );
    assert.equal(b.L[26], 0);
    assert.equal(b.L[30], a.L[30]);
    assert.equal(b.allot, a.allot);
  });
  test("a household that is not homeless with the same $900 rent gets excess shelter instead: 900 - 400 = 500; 800 - 500 = 300; 30% = 90; 306 - 90 = 216", () => {
    const r = run({ unearned: 1017, rent: 900 });
    assert.equal(r.L[21], 0);
    assert.equal(r.L[24], 900);
    assert.equal(r.L[23], 400);
    assert.equal(r.L[26], 500);
    assert.equal(r.L[30], 300);
    assert.equal(r.L[33], 90);
    assert.equal(r.allot, 216);
  });
  test("the deduction cannot push net income below zero: 300 - 217 = 83, less 205.66 -> 0; no 30% share; the full $306", () => {
    const r = run({ homeless: true, unearned: 300 });
    assert.equal(r.L[30], 0);
    assert.equal(r.L[33], 0);
    assert.equal(r.allot, 306);
  });
  test("a homeless household that chooses actual costs is budgeted like any household: $900 rent, 900 - 400 = 500 excess; 800 - 500 = 300; 30% = 90; 306 - 90 = 216", () => {
    const r = run({
      homeless: true,
      homelessActual: true,
      unearned: 1017,
      rent: 900,
    });
    assert.equal(
      r.L[21],
      0,
      "no standard homeless deduction when actual costs are chosen",
    );
    assert.equal(r.L[24], 900);
    assert.equal(r.L[26], 500);
    assert.equal(r.L[30], 300);
    assert.equal(r.allot, 216);
  });
  test("choosing actual costs with no shelter costs gives no deduction at all (800, 240, 306 - 240 = 66)", () => {
    const r = run({ homeless: true, homelessActual: true, unearned: 1017 });
    assert.equal(r.L[21], 0);
    assert.equal(r.L[26], 0);
    assert.equal(r.L[30], 800);
    assert.equal(r.allot, 66);
  });
  test("the choice means nothing for a household that is not homeless", () => {
    assert.equal(
      run({ homelessActual: true, unearned: 1017, rent: 900 }).allot,
      216,
    );
  });
  test("the homeless deduction does not change the gross income test: one person over $1,729 still fails", () => {
    const over = run({ homeless: true, unearned: 1730 }),
      at = run({ homeless: true, unearned: 1729 });
    assert.equal(over.grossFail, true);
    assert.equal(over.elig, false);
    assert.equal(at.grossFail, false);
  });
});
