// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the first Virginia Medicaid rules-as-code slice: source locks, dates, jurisdiction, every supported monthly activity route, and the explicit boundary between this subtest and a full eligibility decision.
 * @module medicaid_rules.test
 * @remarks
 * Data handled: synthetic facts only, in memory.
 * Access: none - pure computation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  evaluate,
  hashSnippet,
  lintRule,
  RuleError,
  RuleSet,
} from "../server/rules/index.js";
import { loadRuleFiles } from "../server/rules/load.js";

const TARGET = "medicaid.va.community_engagement.monthly_activity_route_met";
const records = loadRuleFiles(new URL("./fixtures/", import.meta.url));
const rules = new RuleSet(records);
const scope = { rulesInForceOn: "2027-01-01", jurisdiction: "VA" };

function result(facts: Record<string, number | boolean>) {
  return evaluate(rules, facts, scope, [TARGET]);
}

test("Virginia Medicaid activity rules have locked source quotes and no lint issues", () => {
  const medicaid = records.filter((r) => r.id.startsWith("medicaid."));
  const shipped = new Set(loadRuleFiles().map((r) => r.id));
  assert.ok(medicaid.every((r) => !shipped.has(r.id)));
  assert.equal(medicaid.length, 3);
  for (const rule of medicaid) {
    assert.equal(hashSnippet(rule.source.snippet!), rule.source.snippetHash);
    assert.deepEqual(lintRule(rule, rules), [], rule.id);
    assert.equal(rule.program, "Medicaid");
    assert.equal(rule.effective.from, "2027-01-01");
  }
});

test("the activity route passes at the threshold and each listed alternative, with a repeatable trace", () => {
  const facts = { "m.qualifying_activity_hours": 80 };
  const first = result(facts);
  assert.deepEqual(result(facts), first);
  assert.equal(
    first.trace.some(
      (entry) => entry.jurisdiction === "US" && entry.value === 80,
    ),
    true,
  );
  assert.equal(
    result({
      "m.qualifying_activity_hours": 80,
      "m.education_half_time": false,
      "m.qualifying_income_cents": 0,
      "m.seasonal_worker": false,
      "m.seasonal_six_month_average_income_cents": 0,
    }).values[TARGET],
    true,
  );
  assert.equal(
    result({
      "m.qualifying_activity_hours": 0,
      "m.education_half_time": true,
    }).values[TARGET],
    true,
  );
  assert.equal(
    result({
      "m.qualifying_activity_hours": 0,
      "m.education_half_time": false,
      "m.qualifying_income_cents": 58_000,
    }).values[TARGET],
    true,
  );
  assert.equal(
    result({
      "m.qualifying_activity_hours": 0,
      "m.education_half_time": false,
      "m.qualifying_income_cents": 57_999,
      "m.seasonal_worker": true,
      "m.seasonal_six_month_average_income_cents": 58_000,
    }).values[TARGET],
    true,
  );
});

test("below-threshold facts do not pass and incomplete facts are not defaulted", () => {
  assert.equal(
    result({
      "m.qualifying_activity_hours": 79,
      "m.education_half_time": false,
      "m.qualifying_income_cents": 57_999,
      "m.seasonal_worker": false,
      "m.seasonal_six_month_average_income_cents": 57_999,
    }).values[TARGET],
    false,
  );
  assert.throws(
    () =>
      result({
        "m.qualifying_activity_hours": 79,
        "m.education_half_time": false,
      }),
    (error: unknown) =>
      error instanceof RuleError && error.code === "missing_fact",
  );
});

test("the rule is not available before its effective date or outside Virginia", () => {
  assert.throws(
    () =>
      evaluate(
        rules,
        { "m.qualifying_activity_hours": 80 },
        { rulesInForceOn: "2026-12-31", jurisdiction: "VA" },
        [TARGET],
      ),
    (error: unknown) => error instanceof RuleError && error.code === "no_rule",
  );
  assert.throws(
    () =>
      evaluate(
        rules,
        { "m.qualifying_activity_hours": 80 },
        { rulesInForceOn: "2027-01-01", jurisdiction: "MD" },
        [TARGET],
      ),
    (error: unknown) => error instanceof RuleError && error.code === "no_rule",
  );
});
