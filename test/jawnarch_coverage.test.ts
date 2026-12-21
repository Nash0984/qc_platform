// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies source-family reconciliation and complete jurisdiction rows.
 * @module jawnarch_coverage.test
 * @remarks
 * Data handled: captured public source inventories and local rule definitions.
 * Access: none; tests do not write rule records.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { ruleSetFromSourceFiles } from "../server/rules/load.js";
import { buildJawnarchCoverage } from "../server/rules/jawnarch_coverage.js";
import { jawnarchPolicyPackage } from "../server/rules/jawnarch_policy_package.js";

test("coverage reconciles every captured source family and its copies", () => {
  const coverage = buildJawnarchCoverage(ruleSetFromSourceFiles().all());
  const family = (id: string) =>
    coverage.families.find((item) => item.id === id);

  assert.equal(coverage.capture.branchCount, 47);
  assert.equal(coverage.capture.revisionCount, 46);
  assert.equal(coverage.capture.sourceFileOccurrences, 3_632);
  assert.equal(coverage.capture.distinctSourceFileBodies, 2_515);
  assert.equal(family("registry_z3")?.records, 584);
  assert.equal(family("workbook_z3")?.records, 565);
  assert.equal(family("ontology")?.records, 463);
  assert.equal(family("workbook_ontology")?.records, 456);
  assert.equal(family("education_credit_rules")?.records, 16);
  assert.equal(family("federal_eitc_rules")?.records, 25);
  assert.deepEqual(coverage.relations, {
    workbookZ3NormalizedApplicabilityMatches: 131,
    workbookZ3SameIdAndLogic: 531,
    workbookOntologySameRuleBody: 455,
  });
});

test("the matrix includes every QC jurisdiction for every discovered program", () => {
  const coverage = buildJawnarchCoverage(ruleSetFromSourceFiles().all());
  assert.ok(coverage.programs.includes("SNAP"));
  assert.ok(coverage.programs.includes("Medicaid"));
  assert.ok(coverage.programs.includes("CHIP"));
  assert.ok(coverage.programs.includes("TANF"));
  assert.equal(
    coverage.matrix.length,
    coverage.programs.length * coverage.jurisdictionCount,
  );
  assert.equal(
    coverage.matrix.filter(
      (row) => row.program === "SNAP" && row.jurisdiction.type === "state",
    ).length,
    50,
  );
  const snapStates = coverage.matrix.filter(
    (row) => row.program === "SNAP" && row.jurisdiction.type === "state",
  );
  assert.equal(snapStates.filter((row) => row.registryRules > 0).length, 50);
  assert.equal(
    snapStates.filter((row) => row.registryProposalReady > 0).length,
    50,
    "all 50 states now have proposal-ready SNAP rules after effective-date resolution",
  );
  assert.deepEqual(
    coverage.outsideQcTree.map((row) => row.id),
    [],
  );
  assert.equal(
    coverage.activeRuleVersions,
    16,
    "source-file rules are available in the package but are not a database installation claim",
  );
  const eitcFromFiles = coverage.matrix.find(
    (row) =>
      row.program === "Earned Income Tax Credit" &&
      row.jurisdiction.id === "US",
  );
  assert.ok(eitcFromFiles);
  assert.equal(eitcFromFiles.sourceRecords, 38);
  assert.equal(eitcFromFiles.activeExternalRuleVersions, 25);
  assert.equal(eitcFromFiles.externalRulesBoundToProgramReview, 20);
  assert.equal(eitcFromFiles.externalRulesNotBound, 5);
});

test("installed versions distinguish drafts and expose non-SNAP program review availability", () => {
  const pkg = jawnarchPolicyPackage();
  const coverage = buildJawnarchCoverage(pkg.rules);
  assert.equal(coverage.installedRuleVersions, pkg.rules.length);
  assert.equal(coverage.activeRuleVersions, pkg.accounting.active);
  assert.equal(coverage.draftRuleVersions, pkg.accounting.draft);
  const tanf = coverage.matrix.find(
    (row) => row.program === "TANF" && row.jurisdiction.id === "WA",
  );
  assert.ok(tanf && tanf.activeRuleVersions > 0);
  assert.equal(tanf.boundToProgramReview, tanf.activeRuleVersions);
  assert.equal(tanf.boundToSnapCase, 0);
  assert.equal(tanf.workflowStatus, "program_rule_review_available");
  assert.ok(coverage.programs.includes("American Opportunity Tax Credit"));
  assert.ok(coverage.programs.includes("Lifetime Learning Credit"));
  assert.ok(coverage.programs.includes("Tax Credits"));
  assert.ok(
    coverage.programs.includes("Philadelphia Longtime Owner Occupants Program"),
  );
  assert.ok(
    coverage.programs.includes("Philadelphia SPLASH utility assistance"),
  );
  assert.ok(
    coverage.programs.includes("Philadelphia Utility Emergency Services Fund"),
  );
  for (const program of [
    "American Opportunity Tax Credit",
    "Lifetime Learning Credit",
  ]) {
    const row = coverage.matrix.find(
      (item) => item.program === program && item.jurisdiction.id === "US",
    );
    assert.ok(row && row.activeRuleVersions > 0);
    assert.equal(row.boundToProgramReview, row.activeRuleVersions);
    assert.equal(row.workflowStatus, "program_rule_review_available");
  }
  const sharedTaxCredit = coverage.matrix.find(
    (item) => item.program === "Tax Credits" && item.jurisdiction.id === "US",
  );
  assert.ok(sharedTaxCredit);
  assert.equal(sharedTaxCredit.activeRuleVersions, 8);
  assert.equal(sharedTaxCredit.boundToProgramReview, 8);
  const eitc = coverage.matrix.find(
    (item) =>
      item.program === "Earned Income Tax Credit" &&
      item.jurisdiction.id === "US",
  );
  assert.ok(eitc);
  assert.equal(eitc.sourceRecords, 38);
  assert.equal(eitc.activeExternalRuleVersions, 0);
  assert.equal(eitc.externalRulesNotBound, 0);
  assert.equal(
    eitc.externalRulesBoundToProgramReview,
    0,
    "a source-file candidate is not counted as an installed IRS rule",
  );
});
