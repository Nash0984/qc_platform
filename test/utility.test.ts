// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests utility-standard lookup from State rules: California, Arizona, Virginia and Illinois figures, date-effective versions, regional variants, drafts never used, and no borrowing across States or years.
 * @module utility.test
 * @remarks
 * Data handled: none (published standards).
 * Access: none - pure computation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  utilityStandard,
  type UtilityFacts,
} from "../server/domain/utility.js";
import { ruleSetFromSourceFiles } from "../server/rules/load.js";
import { RuleSet } from "../server/rules/ruleset.js";
import { lintRule } from "../server/rules/index.js";
import type { RuleRecord } from "../server/rules/types.js";

const rules = ruleSetFromSourceFiles();
const F = (x: Partial<UtilityFacts> = {}): UtilityFacts => ({
  hh: 2,
  ed: false,
  heatCool: true,
  energyAssistance: false,
  otherUtility: false,
  phone: false,
  ...x,
});
const at = (state: string, rulesInForceOn: string) => ({
  rules,
  scope: { rulesInForceOn, jurisdiction: state },
});

test("California FFY2027 heating/cooling, limited and phone-only standards come from the State rules", () => {
  assert.deepEqual(
    [
      utilityStandard(F(), at("CA", "2026-10-01")).amount,
      utilityStandard(
        F({ heatCool: false, otherUtility: true }),
        at("CA", "2026-10-01"),
      ).amount,
      utilityStandard(
        F({ heatCool: false, phone: true }),
        at("CA", "2026-10-01"),
      ).amount,
    ],
    [68600, 17600, 2100],
  );
});
test("the rule in force on the date applies: California FFY2026 before October 1, FFY2027 after", () => {
  assert.equal(utilityStandard(F(), at("CA", "2026-09-30")).amount, 66300);
  assert.equal(utilityStandard(F(), at("CA", "2026-10-01")).amount, 68600);
});
test("Arizona and Virginia pick the household-size tier", () => {
  assert.equal(
    utilityStandard(F({ hh: 3 }), at("AZ", "2026-10-01")).ruleId,
    "snap.state.hcsua.hh1_3",
  );
  assert.equal(
    utilityStandard(F({ hh: 3 }), at("AZ", "2026-10-01")).amount,
    33500,
  );
  assert.equal(
    utilityStandard(F({ hh: 4 }), at("AZ", "2026-10-01")).amount,
    45400,
  );
  assert.equal(
    utilityStandard(F({ hh: 5 }), at("VA", "2025-12-01")).amount,
    47600,
  );
});
test("a regional variant beats the statewide figure, and the statewide figure applies without a region", () => {
  assert.equal(
    utilityStandard(F({ region: "nassau_suffolk" }), at("NY", "2026-03-01"))
      .amount,
    98800,
  );
  assert.equal(utilityStandard(F(), at("NY", "2026-03-01")).amount, 87700);
});
test("Illinois has its own single-person limited standard", () => {
  const r = utilityStandard(
    F({ hh: 1, heatCool: false, otherUtility: true }),
    at("IL", "2026-03-01"),
  );
  assert.equal(r.ruleId, "snap.state.il.sua_single");
  assert.equal(r.amount, 7800);
  assert.equal(
    utilityStandard(
      F({ hh: 2, heatCool: false, otherUtility: true }),
      at("IL", "2026-03-01"),
    ).amount,
    45700,
  );
});
test("a draft figure is never used: Maine FFY2027 is a draft, so there is no rule rather than a guess", () => {
  assert.equal(utilityStandard(F(), at("ME", "2026-09-30")).amount, 109600);
  const r = utilityStandard(F(), at("ME", "2026-10-15"));
  assert.equal(r.status, "no_rule");
  assert.equal(r.amount, null);
});
test("no figure is borrowed from another State or year", () => {
  assert.equal(utilityStandard(F(), at("DE", "2026-03-01")).status, "no_rule");
  const md = utilityStandard(F(), at("MD", "2026-10-01"));
  assert.deepEqual(
    [md.status, md.amount],
    ["resolved", 59200],
    "Maryland FFY2027 heating and cooling allowance, from rules jawn (FIA Action Transmittal 27-06)",
  );
  assert.equal(
    utilityStandard(F(), at("MD", "2027-10-01")).status,
    "no_rule",
    "Maryland FFY2027 ends 2027-09-30",
  );
  const pa = utilityStandard(F(), at("PA", "2026-03-01"));
  assert.deepEqual(
    [pa.status, pa.amount, pa.ruleId],
    ["resolved", 33300, "snap.state.hcsua"],
    "Pennsylvania's own printed 2001 figure, used on instruction until its current Bulletin notice is stored",
  );
  assert.equal(
    utilityStandard(F(), at("PA", "2001-09-30")).status,
    "no_rule",
    "nothing before the printed start date",
  );
});
test("no qualifying utility cost means no standard", () => {
  const r = utilityStandard(F({ heatCool: false }), at("CA", "2026-10-01"));
  assert.deepEqual([r.status, r.basis, r.amount], ["resolved", "none", 0]);
});
test("energy assistance as the only route: with the federal rule in force it qualifies only an elderly or disabled household", () => {
  const ctx = at("CA", "2026-10-01");
  assert.equal(
    utilityStandard(
      F({ heatCool: false, energyAssistance: true, ed: true }),
      ctx,
    ).amount,
    68600,
  );
  const no = utilityStandard(
    F({
      heatCool: false,
      energyAssistance: true,
      ed: false,
      otherUtility: true,
    }),
    ctx,
  );
  assert.deepEqual([no.basis, no.amount], ["non_heating", 17600]);
  const none = utilityStandard(
    F({ heatCool: false, energyAssistance: true, ed: false }),
    ctx,
  );
  assert.deepEqual(
    [none.status, none.basis, none.amount],
    ["resolved", "none", 0],
  );
});
test("before the amendment took effect the resolver says needs_rule rather than guess which law applied", () => {
  const r = utilityStandard(
    F({ heatCool: false, energyAssistance: true, ed: true }),
    at("CA", "2025-06-30"),
  );
  assert.equal(r.status, "needs_rule");
});
test("stale State energy-assistance wording ends 2025-07-03 and is never used after that", () => {
  for (const st of ["MD", "PA", "NJ", "DE", "IL", "NY"]) {
    const id = `snap.state.${st.toLowerCase()}.liheap_route_without_elderly_disabled`;
    const v = rules.versions(id);
    assert.equal(v.length, 1, id);
    assert.equal(v[0].effective.to, "2025-07-03", id);
    assert.throws(
      () =>
        rules.resolve(id, { rulesInForceOn: "2026-10-01", jurisdiction: st }),
      /no_rule|No rule/i,
      id,
    );
  }
});
test("Virginia restates the elderly or disabled limit from 2025-11-01 (active), and not before", () => {
  const id = "snap.state.va.liheap_requires_elderly_disabled";
  assert.equal(
    rules.resolve(id, { rulesInForceOn: "2025-11-01", jurisdiction: "VA" }).rule
      .id,
    id,
  );
  assert.throws(() =>
    rules.resolve(id, { rulesInForceOn: "2025-10-31", jurisdiction: "VA" }),
  );
});
test("lint: a rule that reuses the id of a rule above must carry an overriding authority", () => {
  const fed = rules.versions("snap.sua.liheap_prorated_over_season")[0];
  const st = (authority?: RuleRecord["authority"]): RuleRecord => ({
    ...fed,
    jurisdiction: "MD",
    ...(authority ? { authority } : {}),
  });
  const rs = new RuleSet([fed]);
  assert.match(lintRule(st(), rs).join("|"), /must say what authority/);
  assert.match(
    lintRule(st("federal_mandatory"), rs).join("|"),
    /cannot override/,
  );
  assert.match(
    lintRule(st("federal_restatement"), rs).join("|"),
    /cannot override/,
  );
  assert.deepEqual(lintRule(st("jurisdiction_only"), rs), []);
  assert.match(
    lintRule({ ...fed, authority: "option" }, rs).join("|"),
    /no authority label/,
  );
});
