// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that both QC comparisons measure against the allotment the State authorized, not a recomputation of the worker's figures (also when those figures recompute to ineligible), that a case cannot be cleared without it, that an ineligibility variance with basis of issuance variances is an eligibility error, and that the restored or retroactive part is left out of both the basis of issuance and an ineligible case's error.
 * @module authorized_allotment.test
 * @see 7 CFR 275.10(a); 7 CFR 275.12(a), (e), (f); Handbook 310 s.231-232, s.620-622; FNS-380-1 Items 8, 9, 10, 71
 * @remarks
 * Data handled: synthetic test data only (invented household income and allotments).
 * Access: none for the computation tests; the case test uses the demo world with synthetic users.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { testParams, toCents, type Inputs } from "./support.js";
import { variance } from "../server/domain/calc.js";
import { authorizedNet } from "../server/domain/cases.js";

/** One-person household, no shelter (see comparison2.test.ts): unearned 217 -> $306, 317 -> $276, 517 -> $216, 1547 -> $25. Test tolerance is $59. */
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

describe("REV-05: the agency figures recompute to ineligible, but the case still measures against what the agency issued (FNS-380-1 Items 8 to 10; Handbook 310 s.130)", () => {
  // Handbook 310 s.130: an active case is "A household certified prior to or during the sample month and issued a SNAP allotment for the sample month".
  // FNS-380-1 Item 10: "the difference between the benefits the State authorized and the benefits the State should have authorized". Handbook 310 s.130 "Underissuance":
  // "The amount of SNAP benefits the household was authorized to receive which was less than what they were eligible to receive."
  test("the worker figures fail the gross income test, the agency issued $100 and QC finds $306: an underissuance of $206 (Item 8 = 3)", () => {
    const v = variance(INELIG, u(217), P, undefined, $(100));
    assert.equal(
      v.a.elig,
      false,
      "the worker figures, recomputed, are ineligible",
    );
    assert.equal(v.aAllot, $(100));
    assert.equal(v.code, 3);
    assert.equal(v.amt, $(206));
    assert.equal(v.over, true);
  });
  test("the same worker figures with $306 issued and $306 found: amount correct (Item 8 = 1)", () => {
    const v = variance(INELIG, u(217), P, undefined, $(306));
    assert.equal(v.code, 1);
    assert.equal(v.amt, 0);
  });
});

describe("REV-23: an ineligibility variance with basis of issuance variances is an eligibility error (7 CFR 275.12(f)(1))", () => {
  // 7 CFR 275.12(f)(1): "Whenever a case contains a variance in an element which results in an ineligibility determination and there are also variances in elements which would cause a basis of issuance error, the case shall be treated as an eligibility error."
  // QC finds wages over the gross limit and a $400 rent the agency left out. The rent alone would be a basis of issuance error.
  const ineligibleWithRent = toCents({ ...B, earned: 1730, rent: 400 });
  test("the rent variance alone is a $75 underissuance ($291 found, $216 issued, Item 8 = 3)", () => {
    const v = variance(
      u(517),
      toCents({ ...B, unearned: 517, rent: 400 }),
      P,
      undefined,
      $(216),
    );
    assert.equal(v.b.allot, $(291));
    assert.equal(v.code, 3);
    assert.equal(v.amt, $(75));
  });
  test("with the wage variance as well, the case is ineligible: Item 8 = 4, the whole $216 issued is the error, Item 71 = 5", () => {
    const v = variance(u(517), ineligibleWithRent, P, undefined, $(216));
    assert.equal(v.b.elig, false);
    assert.equal(v.code, 4);
    assert.equal(v.amt, $(216));
    assert.equal(v.item71, 5);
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
  // 7 CFR 275.12(e): "the portion of the allotment which is the restored or retroactive benefit shall be excluded from the determination of the household's eligibility and/or basis of issuance".
  test("QC finds the household ineligible: the error is the $306 issued for the month, not the $406 with $100 restored", () => {
    const v = variance(
      u(217),
      INELIG,
      P,
      undefined,
      authorizedNet({
        authorized: { cents: $(406), restoredCents: $(100), source: "intake" },
      }),
    );
    assert.equal(v.code, 4);
    assert.equal(v.amt, $(306));
  });
});
