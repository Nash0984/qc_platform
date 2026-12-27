// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves DB-5: the State payment error rate is set beside the national and published rates, and the cost-share tier that follows from it is the right one at each boundary, none before the statute starts, and none when no rate exists.
 * @module cost_share.verify.test
 * @see DB-5
 * @remarks
 * Data handled: isolated review facts in cents with no household data; the published rates are FNS tables stored in the repo.
 * Access: enforced by SampleService (statewide access); the tests run as the demo director.
 */
import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { installRuleFixture } from "./rule_fixture.js";
import { readRuleFiles } from "../server/rules/store.js";
import { SampleService } from "../server/domain/sample_service.js";
import { OfficialRates } from "../server/domain/official_rates.js";
import type { Principal } from "../server/policy/permissions.js";

interface Fact {
  sampleMonth: string;
  allot: number;
  over: number;
  under: number;
  rated: boolean;
}

/** One booted world per test, whose sample service reads the reviews in `facts`, so the rate under test is known to the cent. The test database is dropped or emptied after each test, so the world is rebuilt for the next one. */
let shared: Promise<{ sample: SampleService; dir: Principal }> | undefined;
const facts: Fact[] = [];
afterEach(() => {
  shared = undefined;
});
function world() {
  return (shared ??= (async () => {
    const e = await apiEnv((c) => {
      c.brand.jurisdictionId = "DE";
    });
    const costShareRule = readRuleFiles().find(
      ({ rule }) => rule.id === "snap.cost_share.tiers",
    )?.rule;
    assert.ok(costShareRule, "the cost-share rule is installed in the product");
    await installRuleFixture(e, [costShareRule], ["DE"]);
    const director = await createTestActor(e, {
      email: "director@example.test",
      name: "Test QC director",
      roles: ["qc_director"],
    });
    const sample = new SampleService(
      e.db,
      e.cfg,
      e.audit,
      { paymentErrorFacts: async () => facts },
      e.svc.qc,
      new OfficialRates(),
    );
    return { sample, dir: director.principal };
  })());
}
/** One month, one review: `over` cents wrong out of 100,000 issued, and a frame of 1,000 cases. */
async function rateOf(month: string, overCents: number, fy: number) {
  const w = await world();
  facts.splice(0, facts.length, {
    sampleMonth: month,
    allot: 100_000,
    over: overCents,
    under: 0,
    rated: true,
  });
  await w.sample.setFrame(w.dir, {
    sampleMonth: month,
    caseType: "Active",
    universeSize: 1000,
  });
  return w.sample.paymentErrorRate(w.dir, fy);
}

test("DB-5.1: a test rate maps to the right cost-share tier using the third preceding fiscal year, with each boundary in the higher tier", async () => {
  // Fiscal year 2030 (October 2029 to September 2030) is the first the statute covers, and uses the FY2027 rate.
  const cases: [number, number, string][] = [
    [0, 0, "0% to below 6%"],
    [5990, 0, "0% to below 6%"],
    [6000, 5, "6% to below 8%"],
    [7990, 5, "6% to below 8%"],
    [8000, 10, "8% to below 10%"],
    [9990, 10, "8% to below 10%"],
    [10000, 15, "10% or more"],
    [30000, 15, "10% or more"],
  ];
  for (const [over, share, tier] of cases) {
    const r = await rateOf("2027-01", over, 2030);
    assert.equal(r.computed.rate, null, "no FY2030 reviews are loaded");
    assert.equal(r.costShare.rateYearMapping, "FY2027");
    assert.deepEqual(
      r.costShare.computed,
      { inForce: true, sharePct: share, tier },
      `tier for a ${over / 1000}% FY2027 rate`,
    );
  }
  // A FY2030 review alone does not set FY2030's cost-share tier when FY2027 has no rate.
  const sameYearOnly = await rateOf("2030-01", 10000, 2030);
  assert.equal(sameYearOnly.computed.ratePct, 10);
  assert.equal(sameYearOnly.costShare.rateYearMapping, "FY2027");
  assert.equal(sameYearOnly.costShare.computed, null);
});

test("DB-5.3: the computed rate is compared with the published State rate and the national rate for the same year", async () => {
  // FY2025 published figures: Delaware 16.0 percent, nation 10.62 percent. A rate of 8 percent sits 2.62 points under the nation.
  const r = await rateOf("2025-01", 8000, 2025);
  assert.equal(r.computed.ratePct, 8);
  assert.equal(r.published.state!.pct, 16);
  assert.equal(r.published.national!.pct, 10.62);
  assert.deepEqual(r.comparison, {
    computedMinusPublishedPoints: -8,
    computedMinusNationalPoints: -2.62,
    publishedToNationalPct: 150.66,
  });
  // A rate above the nation is a positive gap.
  const high = await rateOf("2025-01", 12000, 2025);
  assert.equal(high.comparison.computedMinusNationalPoints, 1.38);
  assert.equal(high.comparison.computedMinusPublishedPoints, -4);
  // FY2025 is before the statute, so even the 16 percent published rate carries no tier.
  assert.equal(high.costShare.published!.inForce, false);
  assert.equal(high.costShare.rateYearMapping, "FY2022");
});
