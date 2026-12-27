// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the state cost-share tiers: boundaries fall in the higher tier, dollars are the tier percentage of benefit costs, bad input is rejected, and the stored statute tiers.
 * @module costshare.test
 * @remarks
 * Data handled: none (percentages and dollar totals only).
 * Access: none - pure computation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  COST_SHARE_RATE_LAG_YEARS,
  costShare,
  costShareRateFiscalYear,
} from "../server/domain/costshare.js";
import { TIERS } from "./support.js";

test("cost share tiers: boundaries fall in the higher tier at 6, 8 and 10", () => {
  const t = (per: number) => costShare(per, 1_000_000, TIERS).sharePct;
  assert.equal(t(0), 0);
  assert.equal(t(5.99), 0);
  assert.equal(t(6), 5);
  assert.equal(t(7.99), 5);
  assert.equal(t(8), 10);
  assert.equal(t(9.99), 10);
  assert.equal(t(10), 15);
  assert.equal(t(10.62), 15);
  assert.equal(t(25), 15);
});
test("cost share dollars are the tier percentage of benefit costs, not a per-point penalty", () => {
  assert.equal(costShare(7.5, 150_000_000, TIERS).stateCost, 7_500_000);
  // The earlier prototype formula (rate - 6)/100 x issuance would give 2,250,000 here, which the statute does not produce.
  assert.notEqual(costShare(7.5, 150_000_000, TIERS).stateCost, 2_250_000);
  assert.equal(costShare(5, 150_000_000, TIERS).stateCost, 0);
});
test("cost share rejects bad input", () => {
  assert.throws(() => costShare(-1, 10, TIERS), RangeError);
  assert.throws(() => costShare(NaN, 10, TIERS), RangeError);
  assert.throws(() => costShare(5, -10, TIERS), RangeError);
});

test("the stored statute tiers: none before fiscal year 2030, then 0/5/10/15 percent with boundaries in the higher tier", async () => {
  const { ruleSetFromSourceFiles } = await import("../server/rules/load.js");
  const { rulesInForceOnForSampleMonth } =
    await import("../server/domain/calc.js");
  const rules = ruleSetFromSourceFiles();
  const scopeFor = (month: string) => ({
    rulesInForceOn: rulesInForceOnForSampleMonth(month),
  });
  assert.throws(() =>
    rules.resolve("snap.cost_share.tiers", scopeFor("2029-09")),
  );
  const P = { rules, scope: scopeFor("2029-10") };
  const tiers = P.rules.resolve("snap.cost_share.tiers", P.scope).rule
    .value as { minPer: number; sharePct: number }[];
  const t = (per: number) => costShare(per, 1_000_000, tiers).sharePct;
  assert.deepEqual(
    [5.99, 6, 7.99, 8, 9.99, 10, 30].map(t),
    [0, 5, 5, 10, 10, 15, 15],
  );
  assert.equal(
    P.rules.resolve("snap.admin.federal_share_pct", P.scope).rule.value,
    25,
  );
});

test("costShareRateFiscalYear picks the third preceding fiscal year and rejects bad years", () => {
  assert.equal(COST_SHARE_RATE_LAG_YEARS, 3);
  assert.equal(costShareRateFiscalYear(2030), 2027);
  assert.equal(costShareRateFiscalYear(2031), 2028);
  assert.throws(() => costShareRateFiscalYear(1999), RangeError);
  assert.throws(() => costShareRateFiscalYear(2030.5), RangeError);
  assert.throws(() => costShareRateFiscalYear(Number.NaN), RangeError);
});
