// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that the compiled state income rules keep their source groups, jurisdictions and review status, and pick the right group and percentage.
 * @module state_income_policy.test
 * @remarks
 * Data handled: synthetic household figures only; no personal data.
 * Access: none - pure computation over checked-in rule files.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate } from "../server/rules/evaluate.js";
import {
  JurisdictionTree,
  readJurisdictionFile,
} from "../server/rules/jurisdictions.js";
import { RuleSet } from "../server/rules/ruleset.js";
import { readRuleFiles } from "../server/rules/store.js";

const rules = readRuleFiles().map(({ rule }) => rule);
const stateIncomeRules = rules.filter((rule) =>
  rule.origin?.sourceId?.startsWith("portal/assets/"),
);
const ruleSet = new RuleSet(
  rules,
  new JurisdictionTree(readJurisdictionFile()),
);

test("state income batch preserves source groups, jurisdictions, and review status", () => {
  assert.equal(stateIncomeRules.length, 16);
  assert.equal(
    stateIncomeRules.filter((rule) => rule.status === "active").length,
    12,
  );
  assert.equal(
    stateIncomeRules.filter((rule) => rule.status === "draft").length,
    4,
  );
  assert.deepEqual(
    new Set(
      stateIncomeRules.map((rule) => `${rule.program}:${rule.jurisdiction}`),
    ),
    new Set(["CHIP:GA", "CHIP:MN", "Medicaid:MN"]),
  );
  assert.ok(
    stateIncomeRules.every(
      (rule) =>
        rule.source.tier === 0 &&
        rule.source.governing?.length &&
        rule.origin?.sourcePayloadSha256,
    ),
  );
});

test("Minnesota Medicaid income screen uses the selected group and sourced percentage", () => {
  const scope = { jurisdiction: "MN", rulesInForceOn: "2026-10-01" };
  const target = "medicaid.mn.income_screen.infants_under_2";
  const check = (group: string, incomePercent: number) =>
    evaluate(
      ruleSet,
      {
        verifiedCoverageGroupCode: group,
        countableIncomePercentOfFPL: incomePercent,
      },
      scope,
      [target],
    ).values[target];
  assert.equal(check("infants_under_2", 283), true);
  assert.equal(check("infants_under_2", 284), false);
  assert.equal(
    check("children_2_to_18", 284),
    true,
    "a different verified coverage group does not inherit the infant limit",
  );
});
