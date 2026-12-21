// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests for the second-look features: dollars not cents, the $10 utility band, the $100 multiple count, benefit ratios, and that each missing input makes only its own feature unavailable.
 * @module second_look_features.test
 * @see docs/SECOND_LOOK_DESIGN.md; settings/screening/giannella-snap-qc/DATA_DICTIONARY.md
 * @remarks
 * Data handled: synthetic test households only.
 * Access: none - pure computation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { calc, testParams, type Inputs } from "./support.js";
import {
  secondLookFeatures,
  FEATURE_NAMES,
  type CertFacts,
  type FeatureName,
} from "../server/domain/second_look_features.js";

const P = testParams();
const base: Inputs = {
  hh: 2,
  ed: false,
  cat: false,
  earned: 120000,
  unearned: 30000,
  medical: 0,
  depcare: 0,
  child: 0,
  rent: 90000,
  util: 30000,
  homeless: false,
};
const cert: CertFacts = {
  monthsSinceCert: 5,
  expedited: false,
  memberAbawd: [true, false],
  married: false,
  children: true,
  bbce: true,
  suaAnchorCents: 40000,
  reportedAmountsCents: [120000, 30000, 90000, 30000, 4550],
  authorizedAllotmentCents: 300,
}; // same unit as calc() here, which support.ts returns in dollars
const feats = (o: Partial<Inputs> = {}, c: Partial<CertFacts> = {}) => {
  const ew = { ...base, ...o };
  return secondLookFeatures({
    ew,
    result: calc(ew, P),
    cert: { ...cert, ...c },
  });
};
const val = (f: ReturnType<typeof feats>, n: FeatureName) => {
  const x = f[n];
  assert.ok(x.ok, `${n} should be available`);
  return x.value;
};

test("the feature list matches the variables the vendored rule lists use (no rule variable is silently missing)", () => {
  assert.equal(FEATURE_NAMES.length, 19);
  assert.equal(new Set(FEATURE_NAMES).size, 19);
});

test("threshold units: money features are dollars, not cents (the upstream rules are written in dollars)", () => {
  const f = feats();
  assert.equal(val(f, "earned_by_hh_size"), 600); // $1,200 over 2 people
  assert.equal(val(f, "unearned_by_hh_size"), 150); // $300 over 2
  assert.equal(val(f, "shelter_expenses_by_hh_size"), 600); // ($900 rent + $300 utilities) over 2
  assert.equal(val(f, "gross_by_hh_size"), 750); // $1,500 over 2
  assert.equal(val(f, "HH_size_n"), 2);
});

test("benefit ratios: the State-certified allotment (RAWBEN) over the maximum allotment, and the uncapped form before the cap", () => {
  const ew = base;
  const r = calc(ew, P);
  const f = feats();
  assert.equal(val(f, "rawben_rel_max"), 300 / r.L[32]);
  assert.equal(val(f, "unc_rawben_rel_max"), (r.L[32] - r.L[33]) / r.L[32]);
  assert.ok(val(f, "unc_rawben_rel_max") <= 1);
});

test("uncapped benefit: net income may go below zero, so a household with more deductions than income reads above 1.0 (Better Government Lab brief, May 22, 2026, Table 1)", () => {
  // Same income, two deduction totals. Both households get the maximum benefit under the standard calculation (net income floored at zero).
  const dedLow = feats({
    earned: 0,
    unearned: 100000,
    depcare: 0,
    medical: 0,
    child: 0,
    rent: 0,
    util: 0,
  });
  const dedHigh = feats({
    earned: 0,
    unearned: 100000,
    depcare: 130000,
    medical: 0,
    child: 0,
    rent: 0,
    util: 0,
  });
  const low = val(dedLow, "unc_rawben_rel_max");
  const high = val(dedHigh, "unc_rawben_rel_max");
  assert.ok(high > 1, `deductions above income read above 1.0, got ${high}`);
  assert.ok(high > low, "more deductions give a larger buffer");
  const ew = {
    ...base,
    earned: 0,
    unearned: 100000,
    depcare: 130000,
    rent: 0,
    util: 0,
  };
  const r = calc(ew, P);
  // The standard line 30 is floored at zero for this household; the uncapped ratio is not.
  assert.equal(r.L[30], 0);
  assert.ok(val(dedHigh, "unc_rawben_rel_max") > r.L[32] / r.L[32]);
});

test("uncapped benefit: the share of net income comes from the rate line 33 used, not a number typed in the feature code", () => {
  const ew = base;
  const r = calc(ew, P);
  const entry = r.trace.find((t) => t.id === "snap.l33");
  assert.ok(entry, "line 33 is in the trace");
  assert.equal(typeof entry.reads["snap.param.net_income_pct"], "number");
});

test("uncapped benefit: below zero, the traced rate sets the ratio; a missing rate, source line, household size or allotment makes this feature unavailable", () => {
  const ew = {
    ...base,
    earned: 0,
    unearned: 100000,
    depcare: 130000,
    rent: 0,
    util: 0,
  };
  const r = calc(ew, P);
  const run = (result: typeof r, o: Partial<Inputs> = {}) =>
    secondLookFeatures({ ew: { ...ew, ...o }, result, cert });
  const withRate = (pct: unknown) => ({
    ...r,
    trace: r.trace.map((t) =>
      t.id === "snap.l33"
        ? { ...t, reads: { ...t.reads, "snap.param.net_income_pct": pct } }
        : t,
    ),
  });
  const at30 = val(run(withRate(30)), "unc_rawben_rel_max");
  const at50 = val(run(withRate(50)), "unc_rawben_rel_max");
  assert.ok(
    at30 > 1 && at50 > at30,
    "a larger share of a negative net raises the ratio more",
  );
  // The benefit grows by the share of the (negative) net income: max - share x net, over max.
  const net =
    r.L[12] - r.L[13] - r.L[15] - r.L[17] - r.L[19] - r.L[21] - r.L[29];
  assert.ok(net < 0);
  assert.equal(at50, (r.L[32] - (net * 50) / 100) / r.L[32]);
  for (const bad of [
    withRate(undefined),
    withRate("30"),
    { ...r, trace: r.trace.filter((t) => t.id !== "snap.l33") },
    { ...r, L: { ...r.L, 12: NaN } },
    { ...r, L: { ...r.L, 29: undefined as unknown as number } },
    { ...r, L: { ...r.L, 32: 0 } },
  ]) {
    const f = run(bad);
    assert.equal(f.unc_rawben_rel_max.ok, false);
  }
  assert.equal(run(r, { hh: 0 }).unc_rawben_rel_max.ok, false);
  // At or above zero net income the worksheet's own line 33 is used, so a missing line 33 is unavailable there only.
  const pos = calc(base, P);
  assert.equal(
    secondLookFeatures({
      ew: base,
      result: { ...pos, L: { ...pos.L, 33: NaN } },
      cert,
    }).unc_rawben_rel_max.ok,
    false,
  );
});

test("total deductions are earned, medical, dependent care, child support and shelter, and exclude the standard deduction", () => {
  const r = calc(base, P);
  const f = feats();
  assert.equal(
    val(f, "total_deductions_by_hh_size"),
    (r.L[11] + r.L[15] + r.L[17] + r.L[19] + r.L[29]) / 100 / 2,
  );
});

test("utilities tier: none is 0; more than $10 below the anchor is 1; within $10 or above is 2", () => {
  assert.equal(val(feats({ util: 0 }), "utilities_sua"), 0);
  assert.equal(val(feats({ util: 30000 }), "utilities_sua"), 1); // $300 against $400
  assert.equal(val(feats({ util: 39000 }), "utilities_sua"), 2); // exactly $10 below: within
  assert.equal(val(feats({ util: 38999 }), "utilities_sua"), 1); // one cent past $10 below
  assert.equal(val(feats({ util: 45000 }), "utilities_sua"), 2); // above
});

test("divisible by 100 counts positive amounts that are whole multiples of $100 (10,000 cents), not of 100 cents", () => {
  assert.equal(val(feats(), "count_divisible_by_100"), 4); // $1,200, $300, $900, $300; $45.50 is not
  assert.equal(
    val(
      feats({}, { reportedAmountsCents: [100, 5000, 10000, 0] }),
      "count_divisible_by_100",
    ),
    1,
  ); // only $100; zero is not counted
  assert.equal(
    val(feats({}, { reportedAmountsCents: [] }), "count_divisible_by_100"),
    0,
  );
});

test("ABAWD share is members with ABAWD status over certified household size", () => {
  assert.equal(val(feats(), "percent_abawd"), 0.5);
  assert.equal(
    val(feats({}, { memberAbawd: [false, false] }), "percent_abawd"),
    0,
  );
});

test("flags map to 1 and 0", () => {
  const f = feats(
    { ed: true, homeless: true },
    { married: true, children: false, expedited: true, bbce: false },
  );
  assert.deepEqual(
    [
      val(f, "elderly_disabled_i"),
      val(f, "homeless"),
      val(f, "married"),
      val(f, "children_i"),
      val(f, "expedited_i"),
      val(f, "bbce_state_i"),
    ],
    [1, 1, 1, 0, 1, 0],
  );
  assert.equal(
    val(feats({}, { monthsSinceCert: 0 }), "months_since_cert_n"),
    0,
  );
});

// Missing-input rule: every certified-record fact, when absent, makes exactly its own feature unavailable and never a zero.
const missing: [Partial<CertFacts>, FeatureName][] = [
  [{ monthsSinceCert: null }, "months_since_cert_n"],
  [{ monthsSinceCert: undefined }, "months_since_cert_n"],
  [{ monthsSinceCert: -1 }, "months_since_cert_n"],
  [{ monthsSinceCert: NaN }, "months_since_cert_n"],
  [{ expedited: null }, "expedited_i"],
  [{ memberAbawd: null }, "percent_abawd"],
  [{ memberAbawd: [] }, "percent_abawd"],
  [{ memberAbawd: [true, true, true] }, "percent_abawd"],
  [{ memberAbawd: [true] }, "percent_abawd"],
  [{ memberAbawd: [true, null as unknown as boolean] }, "percent_abawd"],
  [{ memberAbawd: ["false" as unknown as boolean, true] }, "percent_abawd"],
  [{ married: null }, "married"],
  [{ children: null }, "children_i"],
  [{ bbce: null }, "bbce_state_i"],
  [{ suaAnchorCents: null }, "utilities_sua"],
  [{ suaAnchorCents: 0 }, "utilities_sua"],
  [{ reportedAmountsCents: null }, "count_divisible_by_100"],
  [{ reportedAmountsCents: [1.5] }, "count_divisible_by_100"],
  [{ reportedAmountsCents: [-100] }, "count_divisible_by_100"],
];
for (const [c, name] of missing)
  test(`missing input ${JSON.stringify(c)} makes only ${name} unavailable`, () => {
    const f = feats({}, c);
    assert.equal(f[name].ok, false);
    for (const n of FEATURE_NAMES)
      if (n !== name) assert.equal(f[n].ok, true, `${n} must not be affected`);
  });

test("a household with no utility cost needs no anchor: utilities tier is 0 even when none is published", () => {
  assert.equal(
    val(feats({ util: 0 }, { suaAnchorCents: null }), "utilities_sua"),
    0,
  );
});

test("bad certified figures make the dependent features unavailable, never zero", () => {
  for (const o of [{ hh: 0 }, { hh: 1.5 }, { hh: NaN }] as Partial<Inputs>[]) {
    const ew = { ...base, ...o };
    const f = secondLookFeatures({ ew, result: calc({ ...base }, P), cert });
    for (const n of [
      "HH_size_n",
      "earned_by_hh_size",
      "unearned_by_hh_size",
      "gross_by_hh_size",
      "total_deductions_by_hh_size",
      "shelter_expenses_by_hh_size",
      "rawben_rel_max",
      "unc_rawben_rel_max",
      "percent_abawd",
    ] as FeatureName[])
      assert.equal(f[n].ok, false, `${n} with hh=${o.hh}`);
  }
  const f = feats({ earned: -5 });
  assert.equal(f.earned_by_hh_size.ok, false);
  assert.equal(f.unearned_by_hh_size.ok, true);
});

test("the unavailable result names what it needed, so a reviewer can see why", () => {
  const x = feats({}, { monthsSinceCert: null }).months_since_cert_n;
  assert.ok(!x.ok && x.needs.includes("cert.monthsSinceCert"));
});

test("shelter expenses: a null or non-numeric rent or utility is unavailable and names the field at fault, never read as zero", () => {
  const direct = (o: Partial<Inputs>) =>
    secondLookFeatures({ ew: { ...base, ...o }, result: calc(base, P), cert })
      .shelter_expenses_by_hh_size;
  const a = direct({ rent: null as unknown as number });
  assert.ok(!a.ok && a.needs.join() === "ew.rent");
  const b = direct({ util: true as unknown as number });
  assert.ok(!b.ok && b.needs.join() === "ew.util");
  const c = direct({ rent: undefined, util: -1 });
  assert.ok(!c.ok && c.needs.join() === "ew.rent,ew.util");
});

test("rawben uses the State-certified allotment, never the recompute: a State arithmetic error moves it, and a missing figure makes only it unavailable", () => {
  const r = calc(base, P);
  assert.equal(
    val(
      feats({}, { authorizedAllotmentCents: r.L[34] + 50 }),
      "rawben_rel_max",
    ),
    (r.L[34] + 50) / r.L[32],
  );
  const f = feats({}, { authorizedAllotmentCents: null });
  assert.ok(
    !f.rawben_rel_max.ok &&
      f.rawben_rel_max.needs.join() === "cert.authorizedAllotmentCents",
  );
  assert.ok(f.unc_rawben_rel_max.ok);
});

test("benefit ratios stay between 0 and 1 for the capped one, and are never infinite", () => {
  const f = feats();
  assert.ok(val(f, "rawben_rel_max") >= 0 && val(f, "rawben_rel_max") <= 1);
  const r = calc(base, P);
  const bad = secondLookFeatures({
    ew: base,
    result: { ...r, L: { ...r.L, 32: 1e-300 } },
    cert,
  });
  for (const n of ["rawben_rel_max", "unc_rawben_rel_max"] as FeatureName[]) {
    const x = bad[n];
    assert.ok(!x.ok || Number.isFinite(x.value), n);
  }
});
