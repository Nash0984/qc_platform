// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Compiles reviewed Medicaid and CHIP renewal proposals into a versioned source-data file.
 * @module scripts/compile_medicaid_chip_rule_source
 * @remarks
 * Data handled: rule records and cited source excerpts from checked-in policy assets.
 * Access: explicit rules-data generation; never writes to an application database.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  chipReviewProposals,
  percentageIncomeProposals,
} from "../contracts/renewal_rule_proposals.js";
import { ProposedRuleSchema } from "../server/domain/rule_changes.js";
import { assertSnippetsIntact } from "../server/rules/integrity.js";
import { lintAll } from "../server/rules/lint.js";
import { RuleSet, type RuleRecord } from "../server/rules/index.js";
import { readRuleFiles } from "../server/rules/store.js";

const outputFile = new URL(
  "../settings/rules/medicaid-chip-renewal.json",
  import.meta.url,
);
const outputName = "medicaid-chip-renewal.json";
const asset = <T>(name: string): T =>
  JSON.parse(
    readFileSync(
      new URL(`../portal/assets/${name}.json`, import.meta.url),
      "utf8",
    ),
  ) as T;
const percentageRules = (name: string): RuleRecord[] =>
  percentageIncomeProposals(
    asset<
      Parameters<typeof percentageIncomeProposals<RuleRecord["source"]>>[0]
    >(name),
  ).rules;

export function reviewedMedicaidChipRules(): RuleRecord[] {
  const direct = [
    ...asset<{ rules: RuleRecord[] }>("medicaid-chip-renewal-rule-proposals")
      .rules,
    ...asset<{ rules: RuleRecord[] }>(
      "federal-medicaid-chip-renewal-role-proposals",
    ).rules,
    ...asset<{ rules: RuleRecord[] }>(
      "minnesota-medicaid-renewal-role-proposals",
    ).rules,
  ];
  const generated = [
    percentageRules("minnesota-medicaid-renewal-income"),
    percentageRules("georgia-peachcare-renewal-income"),
    percentageRules("minnesota-chip-fcep-renewal-income"),
    chipReviewProposals(
      asset<Parameters<typeof chipReviewProposals<RuleRecord["source"]>>[0]>(
        "alabama-all-kids-review",
      ),
    ).rules as RuleRecord[],
  ].flat();
  const records = [...direct, ...generated];
  const keys = new Set<string>();
  for (const record of records) {
    if (record.status !== "active" || record.source.tier !== 0)
      throw new Error(
        `${record.id} is not an active, primary-source rule record`,
      );
    if (!ProposedRuleSchema.safeParse(record).success)
      throw new Error(`${record.id} does not match the rule-change contract`);
    if (record.source.snippet && !record.source.snippetHash)
      throw new Error(
        `${record.id} is missing its reviewed source excerpt hash`,
      );
    const key = [record.id, record.jurisdiction, record.effective.from].join(
      "|",
    );
    if (keys.has(key))
      throw new Error(`Duplicate Medicaid and CHIP rule: ${key}`);
    keys.add(key);
  }

  const existing = readRuleFiles()
    .filter(({ file }) => file !== outputName)
    .map(({ rule }) => rule);
  const all = [...existing, ...records];
  assertSnippetsIntact(all);
  const problems = lintAll(new RuleSet(all));
  if (problems.length)
    throw new Error(
      `Medicaid and CHIP rule lint failed: ${JSON.stringify(problems)}`,
    );
  return records;
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const bundle = {
    $comment:
      "Generated from the reviewed Medicaid and CHIP proposal assets and shared rule transforms. Historical 2023 CMS snapshots are excluded.",
    rules: reviewedMedicaidChipRules(),
  };
  writeFileSync(outputFile, `${JSON.stringify(bundle, null, 2)}\n`);
  console.log(
    `Generated ${bundle.rules.length} Medicaid and CHIP renewal rules.`,
  );
}
