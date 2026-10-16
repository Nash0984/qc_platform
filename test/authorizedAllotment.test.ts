// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that both QC comparisons measure against the allotment the State authorized, not a recomputation of the worker's figures, and that a case cannot be cleared without it.
 * @module authorizedAllotment.test
 * @see 7 CFR 275.10(a); 7 CFR 275.12(a), (e), (f); Handbook 310 s.231-232, s.620-622; FNS-380-1 Items 8, 9, 10, 71
 * @remarks
 * Data handled: synthetic test data only (invented household income and allotments).
 * Access: none for the computation tests; the case test uses the demo world with synthetic users.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { testParams, toCents, type Inputs } from "./support.js";
import { variance } from "../src/domain/calc.js";
import { authorizedNet } from "../src/domain/cases.js";

/** One-person household, no shelter (see comparison2.test.ts): unearned 217 -> $306, 317 -> $276, 517 -> $216, 1547 -> $25. Test tolerance is $58. */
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
const u = (unearned: number): Inputs => toCents({ ...B, unearned });
const INELIG = toCents({ ...B, earned: 1730 });
const $ = (d: number) => d * 100;

describe("comparisons are measured against the authorized allotment (7 CFR 275.12(a); Handbook 310 s.621.2, s.622.2)", () => {
  test("a State arithmetic error is found: the worker figures give $306 but the State authorized $376, and QC verifies $306", () => {
    const v = variance(u(217), u(217), P, undefined, $(376));
    assert.equal(v.a.allot, $(306)); // the worker's figures, recomputed: no difference there
    assert.equal(v.authorizedCents, $(376));
    assert.equal(v.aAllot, $(376));
    assert.equal(v.code, 2);
    assert.equal(v.amt, $(70));
    assert.equal(v.over, true);
    assert.equal(v.comparisonII, "required");
  });
  test("the same case measured without the authorized amount finds nothing, which is why the amount is required", () => {
    const v = variance(u(217), u(217), P);
    assert.equal(v.authorizedCents, null);
    assert.equal(v.amt, 0);
    assert.equal(v.code, 1);
  });
  test("authorized equals the QC allotment: correct (Item 8 = 1)", () => {
    const v = variance(u(517), u(217), P, undefined, $(306));
    assert.equal(v.code, 1);
    assert.equal(v.amt, 0);
    assert.equal(v.item71, 1);
  });
  test("an underissuance against the authorized amount is Item 8 = 3", () => {
    const v = variance(u(217), u(217), P, undefined, $(276));
    assert.equal(v.code, 3);
    assert.equal(v.amt, $(30));
    assert.equal(v.over, false);
    assert.equal(v.item71, 1);
  });
  test("QC finds the household ineligible: the error is the whole authorized allotment (Item 8 = 4, Item 71 = 5)", () => {
    const v = variance(u(217), INELIG, P, undefined, $(250));
    assert.equal(v.code, 4);
    assert.equal(v.amt, $(250));
    assert.equal(v.item71, 5);
    assert.equal(v.over, true);
  });
  test("Comparison II is measured against the same authorized amount, and the smaller error is used (s.622.4)", () => {
    // Authorized $306. Comparison I computes $216 (90 over). Comparison II computes $276 (30 over): it is used, Item 71 = 3.
    const v = variance(u(217), u(517), P, u(317), $(306));
    assert.equal(v.item71, 3);
    assert.equal(v.amt, $(30));
    assert.equal(v.code, 2);
    assert.equal(v.over, false);
  });
  test("Comparison II larger than Comparison I: Comparison I is recorded (Item 71 = 2)", () => {
    const v = variance(u(217), u(517), P, u(1547), $(306));
    assert.equal(v.item71, 2);
    assert.equal(v.amt, $(90));
    assert.equal(v.over, true);
  });
});

describe("the restored or retroactive part of the sample-month allotment is left out (7 CFR 275.12(e))", () => {
  test("authorizedNet subtracts the restored part", () => {
    assert.equal(
      authorizedNet({
        authorized: {
          cents: $(406),
          restoredCents: $(100),
          source: "reviewer",
        },
      }),
      $(306),
    );
    assert.equal(authorizedNet({}), undefined);
  });
  test("a $406 issuance with $100 restored, reviewed at $306, is correct", () => {
    const v = variance(
      u(217),
      u(217),
      P,
      undefined,
      authorizedNet({
        authorized: { cents: $(406), restoredCents: $(100), source: "intake" },
      }),
    );
    assert.equal(v.code, 1);
    assert.equal(v.amt, 0);
  });
});
