// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests Comparison I and Comparison II and the FNS-380-1 Item 71 code, including which figures are used and how the Item 8 code follows them.
 * @module comparison2.test
 * @see Handbook 310 s.620-622, s.1220
 * @remarks
 * Data handled: synthetic test data only (invented household income).
 * Access: none - pure computation.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { testParams, toCents, type Inputs } from "./support.js";
import {
  variance,
  rulesInForceOnForSampleMonth,
} from "../server/domain/calc.js";
import { ruleSetFromSourceFiles } from "../server/rules/load.js";
import { RuleSet } from "../server/rules/ruleset.js";
import { evaluate } from "../server/rules/evaluate.js";

/**
 * One-person household, no shelter (see variance.test.ts): unearned 217 -> 306, 317 -> 276, 410 -> 248, 517 -> 216, 567 -> 201, 1547 -> 25.
 * Test tolerance is $59 (the FY2027 figure). EW = column 1; sq = Comparison I reviewer figures; cmp2 = Comparison II reviewer figures.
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
const u = (unearned: number): Inputs => toCents({ ...B, unearned });
const INELIG = toCents({ ...B, earned: 1730 });
const dollars = (c: number) => c / 100;

describe("Item 71 and the choice between comparisons", () => {
  test("Comparison I at or below the threshold: Comparison II is not needed (Item 71 = 1), and a supplied Comparison II is ignored", () => {
    const v = variance(u(217), u(317), P, u(517));
    assert.equal(dollars(v.amt), 30);
    assert.equal(v.item71, 1);
    assert.equal(v.comparisonII, "not_needed");
    assert.equal(v.over, false);
  });
  test("Comparison I over the threshold and no Comparison II supplied: Item 71 is not guessed and the case is flagged", () => {
    const v = variance(u(217), u(517), P);
    assert.equal(dollars(v.amt), 90);
    assert.equal(v.item71, null);
    assert.equal(v.comparisonII, "required");
    assert.equal(v.over, true);
  });
  test("Comparison II lower: its figures are used (Item 71 = 3); at or below the threshold it is not an error", () => {
    const v = variance(u(217), u(517), P, u(317));
    assert.equal(v.item71, 3);
    assert.equal(v.comparisonII, "done");
    assert.equal(dollars(v.amt), 30);
    assert.equal(v.code, 2);
    assert.equal(v.over, false);
  });
  test("Comparison I lower: Comparison I is recorded (Item 71 = 2) and the error stays over the threshold", () => {
    const v = variance(u(217), u(517), P, u(1547));
    assert.equal(v.item71, 2);
    assert.equal(dollars(v.amt), 90);
    assert.equal(v.over, true);
  });
  test("Equal results: Comparison I is recorded and Item 71 is 4 (s.1220)", () => {
    const v = variance(u(217), u(517), P, u(517));
    assert.equal(v.item71, 4);
    assert.equal(dollars(v.amt), 90);
    assert.equal(v.code, 2);
    assert.equal(v.over, true);
  });
  test("Comparison II can reverse the direction: the Item 8 code follows the figures used", () => {
    // EW 216; Comparison I computes 306 (90 under); Comparison II computes 201 (15 over).
    const v = variance(u(517), u(217), P, u(567));
    assert.equal(v.item71, 3);
    assert.equal(dollars(v.amt), 15);
    assert.equal(v.code, 2);
    assert.equal(v.over, false);
  });
  test("Reviewer finds the household ineligible: Item 71 = 5, no comparison, always an error", () => {
    const v = variance(u(217), INELIG, P);
    assert.equal(v.item71, 5);
    assert.equal(v.comparisonII, "not_applicable");
    assert.equal(v.code, 4);
    assert.equal(v.over, true);
  });
  test("Comparison II that finds the household ineligible is not resolved by guessing (the Handbook text we hold does not cover it)", () => {
    const v = variance(u(217), u(517), P, INELIG);
    assert.equal(v.item71, null);
    assert.equal(v.comparisonII, "ineligible_unresolved");
  });
  test("No tolerance published for the sample month: Item 71 is undetermined unless the case is ineligible", () => {
    const rules = new RuleSet(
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
    const ctx = {
      rules,
      scope: { rulesInForceOn: rulesInForceOnForSampleMonth("2026-10") },
    };
    const v = variance(u(217), u(517), ctx);
    assert.equal(v.toleranceKnown, false);
    assert.equal(v.item71, null);
    assert.equal(v.comparisonII, "threshold_unpublished");
    assert.equal(v.over, null);
    const w = variance(u(217), INELIG, ctx);
    assert.equal(w.item71, 5);
    assert.equal(w.over, true);
  });
  test("the trace names the rules that chose the figures", () => {
    const v = variance(u(217), u(517), P, u(317));
    const ids = v.trace.map((t) => t.id);
    for (const id of [
      "snap.param.tolerance",
      "qc.item71",
      "qc.cmp2_required",
      "qc.chosen_allot",
      "qc.item8",
    ])
      assert.ok(ids.includes(id), id);
  });
});

describe("error tolerance threshold history (FNA page)", () => {
  const at = (d: string) =>
    evaluate(ruleSetFromSourceFiles(), {}, { rulesInForceOn: d }, [
      "snap.param.tolerance",
    ]).values["snap.param.tolerance"] as number;
  test("fiscal years 2010 to 2014", () => {
    assert.equal(at("2009-10-01"), 2500);
    assert.equal(at("2011-09-30"), 2500);
    assert.equal(at("2011-10-01"), 5000);
    assert.equal(at("2013-09-30"), 5000);
    assert.equal(at("2013-10-01"), 3700);
    assert.equal(at("2014-09-30"), 3700);
    assert.equal(at("2014-10-01"), 3800);
  });
});
