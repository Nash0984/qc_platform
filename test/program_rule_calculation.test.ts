// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests program, jurisdiction, date, and missing-fact boundaries with Z3.
 * @module program_rule_calculation.test
 * @remarks
 * Data handled: public policy rules and fictional case facts.
 * Access: isolated evaluator and solver calls; no hosted database.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import {
  calculateProgramRules,
  programRuleFactsSchema,
} from "../server/domain/case_eligibility.js";
import { jawnarchCapturedAxioms } from "../server/rules/jawnarch_capture.js";
import { RuleSet } from "../server/rules/ruleset.js";
import { stopSolver } from "../server/rules/solve.js";

after(stopSolver);

test("TANF, Medicaid, and CHIP retain their own facts, programs, and exact boundaries", async () => {
  const samples = [
    {
      id: "fr_wa_tanf_60_month_limit",
      program: "TANF",
      jurisdiction: "WA",
      facts: {
        workFirstCountableMonths: { value: 60, unit: "countable months" },
      },
      over: {
        workFirstCountableMonths: { value: 61, unit: "countable months" },
      },
    },
    {
      id: "fr_ks_medicaid_non_expansion_parents_33fpl",
      program: "Medicaid",
      jurisdiction: "KS",
      facts: {
        magiIncome: { value: 3300, unit: "cents per month" },
        federalPovertyLevel: { value: 10000, unit: "cents per month" },
      },
      over: {
        magiIncome: { value: 3301, unit: "cents per month" },
        federalPovertyLevel: { value: 10000, unit: "cents per month" },
      },
    },
    {
      id: "fr_de_chip_income_212fpl",
      program: "CHIP",
      jurisdiction: "DE",
      facts: {
        monthlyGrossIncome: { value: 21200, unit: "cents per month" },
        federalPovertyLevel: { value: 10000, unit: "cents per month" },
      },
      over: {
        monthlyGrossIncome: { value: 21201, unit: "cents per month" },
        federalPovertyLevel: { value: 10000, unit: "cents per month" },
      },
    },
  ];
  const records = samples.map((sample) => {
    const captured = jawnarchCapturedAxioms().rules.find(
      (rule) => rule.ruleId === sample.id,
    );
    assert.ok(captured?.proposal.available);
    return captured.proposal.record;
  });
  const rules = new RuleSet(records);
  for (const sample of samples) {
    const ctx = {
      rules,
      scope: {
        jurisdiction: sample.jurisdiction,
        rulesInForceOn: "2026-10-01",
      },
      solverTimeoutMs: 2000,
    };
    const at = await calculateProgramRules(
      ctx,
      sample.program,
      programRuleFactsSchema.parse(sample.facts),
    );
    assert.equal(at.result.sourceAxioms.length, 1);
    assert.equal(at.result.sourceAxioms[0].program, sample.program);
    assert.equal(at.result.sourceAxioms[0].status, "verified");
    assert.equal(at.result.sourceAxioms[0].result, true);
    assert.equal(at.result.elig, undefined);
    const over = await calculateProgramRules(
      ctx,
      sample.program,
      programRuleFactsSchema.parse(sample.over),
    );
    assert.equal(over.result.sourceAxioms[0].result, false);
    const missing = await calculateProgramRules(ctx, sample.program, {});
    assert.equal(missing.result.sourceAxioms[0].status, "facts_missing");
    assert.equal(missing.result.sourceAxioms[0].result, undefined);
    const earlier = await calculateProgramRules(
      { ...ctx, scope: { ...ctx.scope, rulesInForceOn: "2025-09-30" } },
      sample.program,
      {},
    );
    assert.deepEqual(earlier.result.sourceAxioms, []);
  }
});

test("program fact input requires an explicit primitive value and unit", () => {
  assert.equal(
    programRuleFactsSchema.safeParse({ income: { value: 1 } }).success,
    false,
  );
  assert.equal(
    programRuleFactsSchema.safeParse({
      income: { value: Infinity, unit: "cents" },
    }).success,
    false,
  );
  assert.equal(
    programRuleFactsSchema.safeParse({ income: { value: {}, unit: "cents" } })
      .success,
    false,
  );
  assert.equal(
    programRuleFactsSchema.safeParse({ income: { value: 0, unit: "cents" } })
      .success,
    true,
  );
});

test("the existing CCDF program alias reaches the imported child-care rule without widening to CHIP", async () => {
  const source = jawnarchCapturedAxioms().rules.find(
    (rule) => rule.ruleId === "fr_az_ccdf_100fpl_full",
  );
  assert.ok(source?.proposal.available);
  const ctx = {
    rules: new RuleSet([source.proposal.record]),
    scope: { jurisdiction: "AZ", rulesInForceOn: "2026-10-01" },
    solverTimeoutMs: 2000,
  };
  const result = await calculateProgramRules(ctx, "CCDF", {
    federalPovertyLevel: { value: 10000, unit: "cents per month" },
    monthlyGrossIncome: { value: 10000, unit: "cents per month" },
  });
  assert.equal(result.result.sourceAxioms.length, 1);
  assert.equal(result.result.sourceAxioms[0].status, "verified");
  assert.equal(result.result.sourceAxioms[0].result, true);
  assert.deepEqual(
    (await calculateProgramRules(ctx, "CHIP", {})).result.sourceAxioms,
    [],
  );
});
