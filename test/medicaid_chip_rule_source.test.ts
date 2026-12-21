// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies generated Medicaid and CHIP rule source remains aligned with reviewed proposals and the shared rules engine.
 * @module medicaid_chip_rule_source.test
 * @remarks
 * Data handled: rule records and cited source excerpts from checked-in policy assets.
 * Access: none - test code.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { reviewedMedicaidChipRules } from "../scripts/compile_medicaid_chip_rule_source.js";
import { assertSnippetsIntact } from "../server/rules/integrity.js";
import { lintAll } from "../server/rules/lint.js";
import { RuleSet, readRuleFiles } from "../server/rules/index.js";
import type { RuleRecord } from "../server/rules/types.js";

test("Medicaid and CHIP rule source stays aligned with reviewed assets", () => {
  const bundle = JSON.parse(
    readFileSync(
      new URL("../settings/rules/medicaid-chip-renewal.json", import.meta.url),
      "utf8",
    ),
  ) as { rules: RuleRecord[] };
  const expected = reviewedMedicaidChipRules();
  assert.deepEqual(bundle.rules, expected);

  const all = readRuleFiles().map(({ rule }) => rule);
  const rules = new RuleSet(all);
  assert.deepEqual(lintAll(rules), []);
  assertSnippetsIntact(all);
  assert.ok(
    all.some(
      (rule) =>
        rule.id === "medicaid.qc.renewal.income.magi.infants_under_2" &&
        rule.jurisdiction === "MN",
    ),
  );
  assert.ok(
    all.some(
      (rule) =>
        rule.id === "chip.qc.renewal.income.peachcare_children" &&
        rule.jurisdiction === "GA",
    ),
  );
  assert.ok(
    !all.some((rule) => rule.id === "medicaid_chip.evidence.cms_magi_income"),
    "historical CMS figures remain outside executable rules",
  );
});
