// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests exact SQL grouping without losing source identities or approving proposals.
 * @module sql.definition_reconciliation.test
 * @remarks
 * Data handled: synthetic SQL only. No network or database access.
 * Access: isolated temporary source fixtures.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { summarizeSqlReconciliation } from "../server/rules/inventory_portfolio.js";
import { buildSqlDefinitionGroups } from "../server/rules/inventory_sql.js";
import { inventoryExportStream } from "../server/rules/inventory_export.js";
import { createHash } from "node:crypto";

test("SQL reconciliation preserves every source and rejects corrupt or incomplete evidence", () => {
  const output = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      String.raw`
import hashlib, importlib.util, json, tempfile
from pathlib import Path
spec = importlib.util.spec_from_file_location("reconcile", Path.cwd() / "tools/dev/reconcile_sql_definitions.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    (root / "research/rules-inventory").mkdir(parents=True)
    source = root / "research/synthetic.json"
    definition = "CHECK (amount >= 0)"
    source.write_text(json.dumps({"objects": [
        {"definition": definition, "object_name": "one"},
        {"definition": definition, "object_name": "two"}]}))
    row = {"locator": "research/synthetic.json",
           "sha256": m.digest(source.read_bytes()), "objectCount": 2,
           "citations": [[0, "storage_integrity", 1, 1], [1, "policy_logic", 1, 1]]}
    audit = {"schemaVersion": 1, "accountingVerified": True,
             "completeSemanticInspectionAccepted": False, "sources": [row]}
    audit_path = root / m.AUDIT
    def save(value):
        audit_path.write_text(json.dumps(value))
    save(audit)
    compact, full = m.reconcile(root)
    assert compact["counts"]["definitionOccurrences"] == 2
    assert compact["counts"]["distinctDefinitionTexts"] == 1
    assert compact["counts"]["textsWithConflictingProposals"] == 1
    assert compact["completeSemanticInspectionAccepted"] is False
    group = full["definitions"][0]
    assert group["definition"] == definition
    assert len(group["occurrences"]) == 2
    assert group["occurrences"][0]["objectMetadata"]["object_name"] == "one"
    assert group["occurrences"][1]["jsonPointer"] == "/objects/1"
    assert m.reconcile(root) == (compact, full)
    for bad in [
        {**audit, "completeSemanticInspectionAccepted": True},
        {**audit, "sources": [row, row]},
        {**audit, "sources": [{**row, "sha256": "0" * 64}]},
        {**audit, "sources": [{**row, "citations": row["citations"][:1]}]},
        {**audit, "sources": [{**row, "citations": [[0, "storage_integrity", 1, 99], row["citations"][1]]}]},
        {**audit, "sources": [{**row, "locator": "../outside.json"}]},
    ]:
        save(bad)
        try:
            m.reconcile(root)
        except (ValueError, KeyError):
            pass
        else:
            raise AssertionError("Invalid evidence was accepted")
print("guard-tests: ok")
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /guard-tests: ok/);
});

test("SQL proposal counts expire when an input changes and cannot claim semantic acceptance", () => {
  const input = { locator: "research/synthetic.json", sha256: "1".repeat(64) };
  const fixture = {
    schemaVersion: 1,
    completeSemanticInspectionAccepted: false,
    scope: "Exact text, not policy coverage",
    inputAudit: input,
    inputSources: [input],
    counts: {
      sourceFiles: 1,
      definitionOccurrences: 2,
      distinctDefinitionTexts: 1,
      textsWithConflictingProposals: 1,
      occurrencesWithConflictingProposals: 2,
      proposedCategoryOccurrences: { storage_integrity: 1, policy_logic: 1 },
    },
    downloadableRegister: {
      locator: "generated-artifacts/sql-definition-register.json",
      sha256: "2".repeat(64),
      bytes: 10,
    },
  };
  assert.equal(
    summarizeSqlReconciliation(fixture, [input])!.evidenceFreshness,
    "current",
  );
  const stale = summarizeSqlReconciliation(fixture, [])!;
  assert.equal(stale.evidenceFreshness, "changed_or_missing");
  assert.equal(stale.counts, null);
  assert.equal("downloadableRegister" in stale, false);
  assert.throws(() => buildSqlDefinitionGroups(stale, new Map()));
  assert.throws(() =>
    summarizeSqlReconciliation(
      {
        ...fixture,
        completeSemanticInspectionAccepted: true,
      },
      [input],
    ),
  );
  assert.throws(() =>
    summarizeSqlReconciliation(
      {
        ...fixture,
        counts: { ...fixture.counts, definitionOccurrences: 3 },
      },
      [input],
    ),
  );
});

test("streamed exports preserve JSON data without a full serialized intermediate", async () => {
  const value = {
    unicode: "全国",
    omitted: undefined,
    rows: Array.from({ length: 5000 }, (_, index) => ({
      index,
      sql: "CHECK (x > 0)",
      null: null,
    })),
  };
  const chunks: string[] = [];
  for await (const chunk of inventoryExportStream(value))
    chunks.push(String(chunk));
  assert.ok(chunks.length > 1);
  assert.deepEqual(
    JSON.parse(chunks.join("")),
    JSON.parse(JSON.stringify(value)),
  );
});

test("SQL groups rebuild from tracked source data without a generated register file", () => {
  const definition = "CHECK (amount >= 0)";
  const sha = createHash("sha256").update(definition).digest("hex");
  const source = { locator: "research/source.json", sha256: "1".repeat(64) };
  const inputAudit = { locator: "research/audit.json", sha256: "2".repeat(64) };
  const fixture = {
    schemaVersion: 1,
    completeSemanticInspectionAccepted: false,
    scope: "Exact text",
    inputAudit,
    inputSources: [source],
    counts: {
      sourceFiles: 1,
      definitionOccurrences: 2,
      distinctDefinitionTexts: 1,
      textsWithConflictingProposals: 1,
      occurrencesWithConflictingProposals: 2,
      proposedCategoryOccurrences: { storage_integrity: 1, policy_logic: 1 },
    },
    downloadableRegister: {
      locator: "generated-artifacts/sql-definition-register.json",
      sha256: "3".repeat(64),
      bytes: 10,
    },
  };
  const reconciliation = summarizeSqlReconciliation(fixture, [
    source,
    inputAudit,
  ]);
  const snapshots = new Map<string, unknown>([
    [
      source.locator,
      {
        objects: [
          { definition, object_name: "one" },
          { definition, object_name: "two" },
        ],
      },
    ],
    [
      inputAudit.locator,
      {
        schemaVersion: 1,
        accountingVerified: true,
        completeSemanticInspectionAccepted: false,
        sources: [
          {
            ...source,
            objectCount: 2,
            citations: [
              [0, "storage_integrity", 1, 1],
              [1, "policy_logic", 1, 1],
            ],
          },
        ],
      },
    ],
  ]);
  const groups = buildSqlDefinitionGroups(reconciliation, snapshots);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].key, `qcp:sql-definition:${sha}`);
  assert.equal(groups[0].occurrences.length, 2);
  assert.equal(groups[0].technicalReview, null);
  const review = {
    key: groups[0].key,
    definitionSha256: sha,
    category: "storage_integrity",
    summary: "Requires a nonnegative amount if not NULL.",
    limitations: "No statutory authority established.",
    evidence: { firstLine: 1, lastLine: 1, definitionSha256: sha },
    reviewKind: "technical_definition_read",
    policyAuthorityVerified: false,
  };
  snapshots.set("research/rules-inventory/sql-content-reviews.json", {
    schemaVersion: 1,
    completeSourceFilesInspected: false,
    definitions: [review],
  });
  assert.equal(
    buildSqlDefinitionGroups(reconciliation, snapshots)[0].technicalReview!
      .category,
    "storage_integrity",
  );
  review.evidence.lastLine = 2;
  assert.throws(() => buildSqlDefinitionGroups(reconciliation, snapshots));
  snapshots.delete(source.locator);
  assert.throws(() => buildSqlDefinitionGroups(reconciliation, snapshots));
});
