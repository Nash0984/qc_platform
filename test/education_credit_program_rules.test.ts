// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests federal education-credit income rules through the shared evaluator and Z3.
 * @module education_credit_program_rules.test
 * @remarks
 * Data handled: public tax rules and fictional filing-status and income examples.
 * Access: isolated rule calculations; no application accounts or database writes.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { calculateProgramRules } from "../server/domain/case_eligibility.js";
import { readRuleFiles } from "../server/rules/store.js";
import { RuleSet } from "../server/rules/ruleset.js";
import { stopSolver } from "../server/rules/solve.js";

after(stopSolver);

const rules = readRuleFiles()
  .filter(({ file }) => file === "education-credits.json")
  .map(({ rule }) => rule);
const ruleSet = new RuleSet(rules);
const ctx = (date: string) => ({
  rules: ruleSet,
  scope: { jurisdiction: "US", rulesInForceOn: date },
  solverTimeoutMs: 2_000,
});
const run = (
  program: string,
  date: string,
  filingStatus: string,
  annualMAGI: number,
) =>
  calculateProgramRules(ctx(date), program, {
    filingStatus: { value: filingStatus, unit: "filing-status code" },
    annualMAGI: { value: annualMAGI, unit: "cents per tax year" },
  });

test("AOTC and Lifetime Learning income rules run at both year-specific boundaries", async () => {
  for (const [year, date] of [
    [2024, "2024-12-31"],
    [2025, "2025-12-31"],
  ] as const) {
    for (const program of ["aotc", "llc"]) {
      const checks = async (filingStatus: string, annualMAGI: number) => {
        const result = await run(program, date, filingStatus, annualMAGI);
        assert.equal(result.result.elig, undefined);
        assert.equal(result.result.sourceAxioms.length, 2);
        assert.deepEqual(
          result.result.sourceAxioms.map((check) => check.status),
          ["verified", "verified"],
        );
        return Object.fromEntries(
          result.result.sourceAxioms.map((check) => [
            check.ruleId,
            check.result,
          ]),
        );
      };
      const lower = await checks("single", 8_000_000);
      assert.equal(
        lower[`${program}.income_within_limit`],
        true,
        `${year} lower limit`,
      );
      assert.equal(
        lower[`${program}.in_phaseout_range`],
        false,
        `${year} phaseout starts above lower limit`,
      );

      const entering = await checks("single", 8_000_001);
      assert.equal(entering[`${program}.income_within_limit`], true);
      assert.equal(entering[`${program}.in_phaseout_range`], true);

      const upper = await checks("single", 9_000_000);
      assert.equal(
        upper[`${program}.income_within_limit`],
        false,
        `${year} upper limit is exclusive`,
      );
      assert.equal(upper[`${program}.in_phaseout_range`], false);

      const jointStart = await checks("married_joint", 16_000_000);
      assert.equal(jointStart[`${program}.income_within_limit`], true);
      assert.equal(jointStart[`${program}.in_phaseout_range`], false);

      const jointEntering = await checks("married_joint", 16_000_001);
      assert.equal(jointEntering[`${program}.in_phaseout_range`], true);

      const jointUpper = await checks("married_joint", 18_000_000);
      assert.equal(jointUpper[`${program}.income_within_limit`], false);

      const separate = await checks("married_separate", 1_000_000);
      assert.equal(separate[`${program}.income_within_limit`], false);
      assert.equal(separate[`${program}.in_phaseout_range`], false);

      const historical = await calculateProgramRules(
        {
          ...ctx("2023-12-31"),
          scope: { jurisdiction: "US", rulesInForceOn: "2023-12-31" },
        },
        program,
        {
          filingStatus: { value: "single", unit: "filing-status code" },
          annualMAGI: { value: 1_000_000, unit: "cents per tax year" },
        },
      );
      assert.deepEqual(
        historical.result.sourceAxioms,
        [],
        `${year} rules must not run before their first represented year`,
      );
    }
  }

  const missing = await calculateProgramRules(ctx("2024-12-31"), "aotc", {});
  assert.equal(missing.result.sourceAxioms.length, 2);
  assert.ok(
    missing.result.sourceAxioms.every(
      (check) => check.status === "facts_missing",
    ),
  );
  assert.ok(
    missing.result.sourceAxioms.every((check) => check.result === undefined),
  );
});
