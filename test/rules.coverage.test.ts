// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the policy footprint inventory, including inheritance, missing rule records, ambiguous jurisdiction paths, and exact quote-hash status.
 * @module rules.coverage.test
 * @remarks
 * Data handled: synthetic rule records and jurisdiction names only.
 * Access: none - pure computation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { JurisdictionTree } from "../server/rules/jurisdictions.js";
import { hashSnippet } from "../server/rules/integrity.js";
import { summarizeRuleCoverage } from "../server/rules/coverage.js";
import type { RuleRecord } from "../server/rules/types.js";

const record = (overrides: Partial<RuleRecord> = {}): RuleRecord => {
  const snippet = "Synthetic controlling text";
  return {
    id: "benefit.limit",
    jurisdiction: "US",
    program: "TEST-BENEFIT",
    kind: "parameter",
    title: "Synthetic benefit limit",
    effective: { from: "2025-01-01" },
    unit: "cents",
    value: 100,
    source: {
      citation: "Synthetic test source",
      snippet,
      snippetHash: hashSnippet(snippet),
      tier: 0,
    },
    status: "active",
    ...overrides,
  };
};

test("coverage inventory distinguishes directly issued and inherited records", () => {
  const tree = new JurisdictionTree([
    { id: "US", name: "United States", type: "federal", parents: [] },
    { id: "ST", name: "Test State", type: "state", parents: ["US"] },
    { id: "CITY", name: "Test City", type: "city", parents: ["ST"] },
    { id: "OTHER", name: "Unrelated Area", type: "territory", parents: [] },
  ]);
  const coverage = summarizeRuleCoverage([record()], tree, "2025-06-01");

  assert.equal(coverage.programCount, 1);
  assert.equal(coverage.jurisdictionCount, 4);
  assert.equal(coverage.limitations.completenessCertified, false);
  assert.equal(
    coverage.limitations.islandAreaReferenceIsNotACompleteUSJurisdictionCatalog,
    true,
  );
  assert.deepEqual(
    coverage.islandAreas.missing.map((area) => area.code),
    ["AS", "GU", "MP", "PR", "VI"],
  );
  assert.deepEqual(
    coverage.rows.map((r) => [
      r.jurisdiction,
      r.status,
      r.directRules,
      r.inheritedRules,
    ]),
    [
      ["CITY", "rules_found", 0, 1],
      ["ST", "rules_found", 0, 1],
      ["US", "rules_found", 1, 0],
      ["OTHER", "no_records", 0, 0],
    ],
  );
  assert.ok(
    coverage.rows.every(
      (r) => r.tier0Or1WithLockedQuote === 1 || r.status === "no_records",
    ),
  );
});

test("coverage inventory reports equally-near rules as ambiguous, not covered", () => {
  const tree = new JurisdictionTree([
    { id: "US", name: "United States", type: "federal", parents: [] },
    { id: "A", name: "Area A", type: "state", parents: ["US"] },
    { id: "B", name: "Area B", type: "state", parents: ["US"] },
    { id: "MIX", name: "Combined Area", type: "local", parents: ["A", "B"] },
  ]);
  const coverage = summarizeRuleCoverage(
    [record({ jurisdiction: "A" }), record({ jurisdiction: "B" })],
    tree,
    "2025-06-01",
  );
  const combined = coverage.rows.find((r) => r.jurisdiction === "MIX");
  assert.equal(combined?.status, "ambiguous");
  assert.equal(combined?.ambiguousRules, 1);
  assert.equal(combined?.resolvedRules, 0);
});

test("coverage inventory excludes draft, expired, and source-quote mismatch records", () => {
  const tree = new JurisdictionTree([
    { id: "US", name: "United States", type: "federal", parents: [] },
  ]);
  const coverage = summarizeRuleCoverage(
    [
      record({ status: "draft" }),
      record({
        id: "benefit.expired",
        effective: { from: "2024-01-01", to: "2024-12-31" },
      }),
      record({
        id: "benefit.quote-mismatch",
        source: {
          citation: "Synthetic test source",
          snippet: "Edited after review",
          snippetHash: hashSnippet("Original text"),
          tier: 0,
        },
      }),
    ],
    tree,
    "2025-06-01",
  );
  const [row] = coverage.rows;
  assert.equal(row.resolvedRules, 1);
  assert.equal(row.tier0Or1WithLockedQuote, 0);
  assert.equal(row.tier2Or3OrQuoteIssue, 1);
});
