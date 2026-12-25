// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Tests source extraction, review freshness, and runtime/source separation.
 * @module rules.inventory.test
 * @remarks
 * Data handled: synthetic source files and rule records only.
 * Access: none; local temporary fixtures.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { RuleRecord } from "../server/rules/types.js";
import {
  collectInventorySources,
  countStructuredRecords,
  summarizeInstalledRecords,
  canonicalJson,
  inventoryRuleIdentity,
  projectCapturedRule,
  captureLocalRuleMetadata,
  canonicalProgramOf,
  parseJsonBytes,
  sharedName,
  buildRulesInventory,
  getCapturedRuleSourceDetail,
} from "../server/rules/inventory.js";
import {
  buildInventoryGlossary,
  inventoryTermKey,
} from "../server/rules/inventory_glossary.js";
import { inventoryGlossaryCsv } from "../portal/pages/rules/source_inventory_export.js";
import {
  captureSupplementalAssets,
  linkInventoryProvenance,
  summarizeHistoricalSchema,
} from "../server/rules/inventory_assets.js";
import { prepareCapturedZ3RuleProposal } from "../server/rules/captured_z3.js";

test("structured counts describe actual arrays, not filenames or comments", () => {
  assert.equal(countStructuredRecords({ rules: [{}, {}] }), 2);
  assert.equal(countStructuredRecords({ description: "10,000 rules" }), null);
  assert.equal(countStructuredRecords(null), null);
  assert.equal(countStructuredRecords(["=====END====="]), 1);
  assert.equal(
    canonicalJson({ a: 1, b: { z: 0, y: 2 } }),
    canonicalJson({ b: { y: 2, z: 0 }, a: 1 }),
  );
  const rule = {
    id: "limit",
    jurisdiction: "US",
    effective: { from: "2026-01-01" },
  };
  assert.notEqual(
    inventoryRuleIdentity({ ...rule, program: "TAX" }),
    inventoryRuleIdentity({ ...rule, program: "BENEFIT" }),
  );
});

test("canonical program aliases normalize consistently without merging local programs", () => {
  assert.equal(canonicalProgramOf("SNAP QC").canonicalProgram, "SNAP");
  assert.equal(canonicalProgramOf("nyc_sna").canonicalProgram, "SNAP");
  assert.equal(
    canonicalProgramOf("tax_eitc").canonicalProgram,
    "Earned Income Tax Credit",
  );
  assert.equal(
    canonicalProgramOf("md_ohep").canonicalProgram,
    "Maryland Office of Home Energy Programs",
  );
  assert.notEqual(
    canonicalProgramOf("phl_bsrp").canonicalProgram,
    canonicalProgramOf("phl_homestead").canonicalProgram,
  );
  assert.equal(
    canonicalProgramOf("phl_loop").canonicalProgram,
    "Philadelphia Longtime Owner Occupants Program",
  );
  assert.equal(
    canonicalProgramOf("unknown_local_program").mappingStatus,
    "unresolved",
  );
});

test("program codes accept known jurisdiction suffixes without inventing program or jurisdiction identities", () => {
  for (const label of ["ccdf_az", "CCDF_AZ", "ccdf-AZ", "CCDF AZ"]) {
    const mapped = canonicalProgramOf(label);
    assert.equal(
      mapped.canonicalProgram,
      canonicalProgramOf("az_ccdf").canonicalProgram,
    );
    assert.equal(mapped.mappingBasis, "jurisdiction-suffixed alias (az)");
  }
  assert.equal(canonicalProgramOf("unknown_az").mappingStatus, "unresolved");
  assert.equal(canonicalProgramOf("ccdf_zz").mappingStatus, "unresolved");
  assert.notEqual(
    canonicalProgramOf("medicaid_az").canonicalProgram,
    canonicalProgramOf("chip_az").canonicalProgram,
  );
});

test("local discovery includes prior sources outside historical subfolder allowlists", async () => {
  const root = await mkdtemp(join(tmpdir(), "qcp-open-source-roots-"));
  try {
    const locators = [
      "research/sources/prior-register.data",
      "analysis/earlier-project/axioms.data",
      "settings/another-program/parameters.data",
    ];
    for (const locator of locators) {
      const target = join(root, locator);
      await mkdir(join(target, ".."), { recursive: true });
      await writeFile(
        target,
        JSON.stringify({
          unfamiliarProgram: "synthetic-local-program",
          unfamiliarJurisdiction: "synthetic-special-district",
          parameters: { amount: 0, units: "cents", optional: null },
        }),
      );
    }
    const derivedViews = [
      "research/rules-inventory/portable-corpus-index.json",
      "research/rules-inventory/README.md",
    ];
    for (const locator of derivedViews) {
      const target = join(root, locator);
      await mkdir(join(target, ".."), { recursive: true });
      await writeFile(target, "Generated view, not a source body");
    }
    const snapshots = new Map<string, unknown>();
    const sources = await collectInventorySources(root, snapshots);
    for (const locator of derivedViews) {
      assert.ok(!sources.some((source) => source.locator === locator));
      assert.ok(!snapshots.has(locator));
    }
    for (const locator of locators) {
      assert.ok(sources.some((source) => source.locator === locator));
      assert.deepEqual(snapshots.get(locator), {
        unfamiliarProgram: "synthetic-local-program",
        unfamiliarJurisdiction: "synthetic-special-district",
        parameters: { amount: 0, units: "cents", optional: null },
      });
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("the shared glossary gives stable common keys and plain-language definitions", () => {
  assert.equal(
    inventoryTermKey("program", "SNAP"),
    inventoryTermKey("program", "snap"),
    "case variants share one canonical term key",
  );
  assert.notEqual(
    inventoryTermKey("program", "SNAP"),
    inventoryTermKey("jurisdiction", "SNAP"),
    "the same label in different domains remains distinct",
  );
  const glossary = buildInventoryGlossary([
    { domain: "program", term: "SNAP" },
    { domain: "program", term: "snap" },
    { domain: "kind", term: "earned_income_disregard" },
    { domain: "field", term: "programCode" },
    { domain: "program", term: "synthetic_unknown" },
  ]);
  assert.equal(
    glossary.filter(
      (entry) => entry.key === inventoryTermKey("program", "SNAP"),
    ).length,
    1,
  );
  assert.ok(
    glossary.every(
      (entry) =>
        entry.key.startsWith("qcp:rules:") &&
        entry.definition.trim().length > 0 &&
        !entry.definition.includes("undefined"),
    ),
  );
  assert.match(
    glossary.find((entry) => entry.term === "earned_income_disregard")!
      .definition,
    /earned income/i,
  );
  assert.match(
    glossary.find((entry) => entry.term === "synthetic_unknown")!.definition,
    /not been independently verified/i,
  );
  const csv = inventoryGlossaryCsv(
    glossary.map((entry) =>
      entry.term === "synthetic_unknown" ? { ...entry, term: "=2+2" } : entry,
    ),
    "2026-11-13T12:00:00.000Z",
  );
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes("shared_term_key"));
  assert.ok(csv.includes("plain_language_definition"));
  assert.ok(
    csv.includes("'=2+2"),
    "CSV formula-like source text is neutralized",
  );
});

test("native sibling projection retains codes and never invents approval or execution", () => {
  const projected = projectCapturedRule({
    id: "synthetic-tax-rule",
    jurisdictionCode: "test-city",
    programCode: "test_tax_program",
    ruleType: "filing_test",
    effectiveDate: "2026-01-01",
    expirationDate: null,
    ownerProduct: "synthetic-sibling",
    representation: "z3",
    z3Logic: "(assert true)",
    ownerApprovalForReuse: true,
  });
  assert.equal(projected?.program, "test_tax_program");
  assert.equal(projected?.jurisdiction, "test-city");
  assert.equal(projected?.sourceDeclaredProduct, "synthetic-sibling");
  assert.equal(projected?.status, "not_recorded_in_source");
  assert.equal(projectCapturedRule({ id: "filename-only" }), null);
  assert.equal(
    projectCapturedRule({
      id: "synthetic-undated",
      jurisdictionCode: "test-city",
      programCode: "other_program",
      ruleType: "rule",
      effectiveDate: null,
      ownerProduct: "synthetic-sibling",
      representation: "z3",
    })?.effective.from,
    null,
    "Undated source records must not be silently dropped or assigned invented dates",
  );
});

test("wrapped JAWN sources preserve body hashes and keep provenance outside payload identity", () => {
  const payload = {
    id: "fr_al_snap_gross_income_130fpl",
    jurisdictionCode: "al",
    programCode: "al_snap",
    ruleType: "eligibility_test",
    effectiveDate: "2025-10-01",
    expirationDate: null,
    ruleName: "Alabama SNAP gross income test",
    statutoryCitation: "7 CFR 273.10(e)(1)(i)",
    z3Logic:
      "(assert (<= (* 100 monthlyGrossIncome) (* 130 federalPovertyLevel)))",
    ownerApprovedTier: 9,
  };
  const sources = [
    {
      id: "jawn-source-one",
      locator: "research/rules-mining/source-one.json",
      origin: "research",
      sha256: "a".repeat(64),
      inspection: "discovered_unread" as const,
      classification: "unclassified",
      recordCount: 1,
      countsAs: "array entries",
      note: "Captured source body.",
      extraction: "parsed" as const,
      bytes: 1,
      reviewFreshness: "not_reviewed" as const,
    },
    {
      id: "jawn-source-two",
      locator: "research/rules-mining/source-two.json",
      origin: "research",
      sha256: "b".repeat(64),
      inspection: "discovered_unread" as const,
      classification: "unclassified",
      recordCount: 1,
      countsAs: "array entries",
      note: "Captured duplicate source body.",
      extraction: "parsed" as const,
      bytes: 1,
      reviewFreshness: "not_reviewed" as const,
    },
  ];
  const snapshots = new Map<string, unknown>(
    sources.map((source, index) => [
      source.locator,
      {
        rules: [
          {
            sourceKey: `source-${index}`,
            sourceId: source.id,
            representation: "z3",
            sourceOccurrences: [{ sourceBodySha256: source.sha256 }],
            payload,
          },
        ],
      },
    ]),
  );
  const captured = captureLocalRuleMetadata(sources, [], snapshots);
  assert.equal(captured.records.length, 2);
  assert.equal(captured.distinctPayloads, 1);
  assert.equal(
    captured.records[0]?.contentSha256,
    createHash("sha256").update(canonicalJson(payload)).digest("hex"),
  );
  assert.equal(captured.records[0]?.canonicalProgram, "SNAP");
  assert.equal(captured.records[0]?.authorityVerified, false);
  assert.equal(
    (captured.sourceDetails[0]?.policyPayload as Record<string, unknown>)
      .ownerApprovedTier,
    9,
  );
  const proposed = prepareCapturedZ3RuleProposal(captured.sourceDetails[0]);
  assert.equal(proposed.available, true);
  if (proposed.available) {
    assert.equal(proposed.record.program, "SNAP");
    assert.equal(proposed.record.source.tier, 3);
    assert.deepEqual(proposed.record.inputs, [
      "fact:federalPovertyLevel",
      "fact:monthlyGrossIncome",
    ]);
  }
  assert.deepEqual(
    projectCapturedRule({
      ruleId: "snap_gross_income_130_fpl",
      program: "snap",
      jurisdiction: "us",
    }),
    {
      id: "snap_gross_income_130_fpl",
      program: "snap",
      jurisdiction: "us",
      kind: "ontology_predicate",
      effective: { from: null },
      status: "not_recorded_in_source",
      declaredTaxYear: null,
      sourceDeclaredProduct: null,
      representation: "ontology_predicate",
    },
  );
});

test("explicit tax years are part of identity, never inferred from an effective date", () => {
  const rule = {
    id: "synthetic-credit",
    jurisdiction: "US",
    program: "synthetic_tax",
    effective: { from: "2025-01-01" },
  };
  assert.notEqual(
    inventoryRuleIdentity({ ...rule, declaredTaxYear: 2025 }),
    inventoryRuleIdentity({ ...rule, declaredTaxYear: 2026 }),
  );
  assert.equal(
    projectCapturedRule({ ...rule, kind: "credit", status: "candidate" })
      ?.declaredTaxYear,
    null,
  );
});

test("database, ontology, tax and parameter captures stay separate from runtime approval", async () => {
  const root = await mkdtemp(join(tmpdir(), "qcp-representations-"));
  try {
    await mkdir(join(root, "research/rules-mining"), { recursive: true });
    await writeFile(
      join(root, "research/rules-mining/arbitrary.data"),
      JSON.stringify({
        sourcePlatform: "synthetic-sibling",
        records: [
          {
            rule_key: "synthetic",
            record: {
              id: "housing-limit",
              jurisdiction: "synthetic-tribal",
              program: "housing",
              kind: "parameter",
              effective: { from: "2026-01-01" },
            },
          },
          {
            payload: {
              ruleId: "tax-credit",
              jurisdiction: "synthetic-city",
              program: "synthetic_tax",
              hasLogic: "credit >= 0",
              hasText: "Synthetic fixture",
              taxYear: 2025,
            },
          },
          {
            sourcePath: "synthetic/parameters.yaml",
            payload: {
              "synthetic_tax.credit": {
                description: "Credit amount stored in cents, not dollars.",
                values: [
                  {
                    jurisdiction_code: "US",
                    start_date: "2025-01-01",
                    end_date: "2025-12-31",
                    status: "approved",
                    value_cents: 10000,
                  },
                  {
                    jurisdiction_code: "US",
                    start_date: "2026-01-01",
                    end_date: null,
                    status: "approved",
                    value_cents: 12000,
                  },
                ],
              },
            },
          },
          {
            payload: {
              id: "synthetic-node",
              type: "decisionTableNode",
              content: { inputs: [] },
            },
          },
          {
            id: "native-tax",
            jurisdictionCode: "US",
            programCode: "native_tax",
            ruleType: "predicate",
            effectiveDate: null,
            ownerProduct: "synthetic-native",
            representation: "z3",
            payload: { assertion: "(assert true)" },
          },
          {
            payload: {
              _meta: { total_rows: 999, programs: ["synthetic_tax"] },
            },
          },
        ],
      }),
    );
    await writeFile(
      join(root, "research/rules-mining/unrelated-name.txt"),
      JSON.stringify({
        sourceDatabase: "synthetic-only",
        objects: [
          {
            object_kind: "function",
            schema_name: "public",
            object_name: "synthetic",
            definition: "SELECT 1 /* NEVER_EXECUTE_SOURCE */",
          },
        ],
      }),
    );
    const snapshots = new Map<string, unknown>();
    const sources = await collectInventorySources(root, snapshots);
    const captured = captureLocalRuleMetadata(sources, [], snapshots);
    assert.equal(captured.totalOccurrences, 3);
    assert.equal(
      captured.canonicalByProgram.reduce(
        (sum, group) => sum + group.occurrences,
        0,
      ),
      captured.totalOccurrences,
    );
    assert.ok(
      captured.canonicalByProgram.every(
        (group) =>
          group.runtimeSupportStatus === "not_assessed" &&
          group.exercisedTestTraceStatus === "not_linked" &&
          group.substantiveBodyStatus === "not_semantically_deduplicated",
      ),
    );
    assert.deepEqual(
      captured.byProgram.map((p) => p.program),
      ["housing", "native_tax", "synthetic_tax"],
    );
    assert.ok(
      captured.records.some(
        (r) =>
          r.jsonPointer === "/records/1/payload" && r.declaredTaxYear === 2025,
      ),
    );
    const capturedTax = captured.records.find(
      (r) => r.program === "synthetic_tax",
    )!;
    assert.equal(
      capturedTax.termKeys.program,
      inventoryTermKey("program", "synthetic_tax"),
    );
    assert.ok(
      captured.glossary.some(
        (entry) =>
          entry.key === capturedTax.termKeys.program &&
          entry.definition.length > 0,
      ),
    );
    assert.ok(
      captured.glossary.some(
        (entry) =>
          entry.key === inventoryTermKey("field", "jurisdictionCode") &&
          entry.definition.includes("jurisdiction code"),
      ),
      "source field names receive a plain-language glossary entry",
    );
    const assets = captureSupplementalAssets(sources, snapshots, (value) =>
      createHash("sha256").update(canonicalJson(value)).digest("hex"),
    );
    assert.equal(assets.totalOccurrences, 5);
    assert.equal(assets.byKind.parameter_value, 2);
    assert.equal(assets.byKind.database_definition, 1);
    assert.equal(assets.byKind.decision_graph_node, 1);
    assert.equal(assets.byKind.source_index_metadata, 1);
    assert.ok(
      assets.records.every((r) => !r.authorityVerified && !r.installed),
    );
    assert.equal(new Set(assets.records.map((r) => r.occurrenceId)).size, 5);
    assert.ok(!JSON.stringify(assets).includes("NEVER_EXECUTE_SOURCE"));
    assert.ok(assets.records.every((record) => !("capturedValue" in record)));
    assert.ok(assets.fieldNames.includes("value_cents"));
    assert.equal(assets.sourceRecords, undefined);
    const detailedAssets = captureSupplementalAssets(
      sources,
      snapshots,
      (value) =>
        createHash("sha256").update(canonicalJson(value)).digest("hex"),
      true,
    );
    assert.ok(
      detailedAssets.records.every(
        (record) => record.capturedValue !== undefined,
      ),
    );
    assert.equal(
      detailedAssets.records.find(
        (record) => record.kind === "database_definition",
      )!.capturedValue instanceof Object,
      true,
    );
    assert.equal(detailedAssets.sourceRecords!.length, 3);
    const parameterContext = detailedAssets.sourceRecords!.find(
      (record) => record.jsonPointer === "/records/2",
    )!;
    assert.equal(
      parameterContext.sourceRecord.sourcePath,
      "synthetic/parameters.yaml",
    );
    assert.equal(
      (
        parameterContext.sourceRecord.payload as Record<
          string,
          { description: string }
        >
      )["synthetic_tax.credit"].description,
      "Credit amount stored in cents, not dollars.",
    );
    const source = sources.find((s) => s.sha256)!;
    const capture = {
      locator: source.locator,
      repository: "synthetic/repo",
      revision: "a".repeat(40),
      path: "source.data",
      blobSha: "b".repeat(40),
      sha256: source.sha256,
    };
    const linked = linkInventoryProvenance([source], {
      schemaVersion: 1,
      sources: [capture, { ...capture, repository: "synthetic/overlap" }],
    });
    assert.equal(linked.sources[0].upstreamCaptures.length, 2);
    const changed = linkInventoryProvenance(
      [{ ...source, sha256: "c".repeat(64) }],
      { schemaVersion: 1, sources: [capture] },
    );
    assert.equal(changed.sources[0].upstream, null);
    assert.equal(
      changed.sources[0].provenanceFreshness,
      "changed_since_capture",
    );
    const schema = {
      schemaVersion: 1,
      sourceLocator: source.locator,
      sourceSha256: source.sha256,
      registerDate: null,
      queryObservedAt: null,
      inspection: "metadata_read",
      tableCount: 2,
      columnRows: 3,
      distinctColumnIdentities: 2,
      duplicateColumnOccurrences: 1,
      schemas: [{ schema: "synthetic_tax", tableCount: 2, columnRows: 3 }],
      limitation: "Synthetic historical metadata only",
    };
    const historical = summarizeHistoricalSchema(schema, [source])!;
    assert.equal(historical.matchesSourceBytes, true);
    assert.equal(historical.queryObservedAt, null);
    assert.equal(
      summarizeHistoricalSchema({ ...schema, sourceSha256: "0".repeat(64) }, [
        source,
      ])!.matchesSourceBytes,
      false,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("captured architecture intent is downloadable without inventing policy coverage", async () => {
  const root = await mkdtemp(join(tmpdir(), "qcp-model-asset-"));
  try {
    await mkdir(join(root, "settings/rules"), { recursive: true });
    await mkdir(join(root, "research/rules-mining"), { recursive: true });
    const envelope = {
      assetKind: "portfolio_architecture_model",
      title: "Synthetic model",
      sourceDatabase: "synthetic_model",
      sourceStatus: "working_direction_not_approval",
      capture: { transactionSnapshot: "synthetic" },
      tables: {
        model_revisions: [
          { id: "synthetic", document: { targets: [{ id: "rules-as-code" }] } },
        ],
      },
    };
    await writeFile(
      join(root, "research/rules-mining/model.json"),
      JSON.stringify(envelope),
    );
    const snapshots = new Map<string, unknown>();
    const sources = await collectInventorySources(root, snapshots);
    const digest = (value: unknown) =>
      createHash("sha256").update(canonicalJson(value)).digest("hex");
    const captured = captureSupplementalAssets(
      sources,
      snapshots,
      digest,
      true,
    );
    assert.equal(captured.records.length, 1);
    const asset = captured.records[0];
    assert.equal(asset.kind, "portfolio_architecture_model");
    assert.equal(asset.programNamespace, null);
    assert.equal(asset.jurisdiction, null);
    assert.equal(asset.authorityVerified, false);
    assert.equal(asset.installed, false);
    assert.deepEqual(asset.capturedValue, envelope);
    assert.equal(
      captureLocalRuleMetadata(sources, [], snapshots).totalOccurrences,
      0,
    );
    assert.equal(
      "capturedValue" in
        captureSupplementalAssets(sources, snapshots, digest).records[0],
      false,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("overlapping source records are retained with their own provenance, not silently merged", async () => {
  const root = await mkdtemp(join(tmpdir(), "qcp-overlap-"));
  try {
    await mkdir(join(root, "settings/rules"), { recursive: true });
    await mkdir(join(root, "research/rules-staging"), { recursive: true });
    const record = {
      id: "synthetic-income-disregard",
      jurisdiction: "synthetic-tribal-jurisdiction",
      program: "housing_assistance",
      kind: "parameter",
      status: "candidate",
      effective: { from: "2026-01-01" },
      value: 12000,
    };
    await writeFile(
      join(root, "settings/rules/synthetic.json"),
      JSON.stringify([record]),
    );
    await writeFile(
      join(root, "research/rules-staging/synthetic.json"),
      JSON.stringify({ rules: [record, { ...record, value: 12500 }] }),
    );
    const snapshots = new Map<string, unknown>();
    const sources = await collectInventorySources(root, snapshots);
    const captured = captureLocalRuleMetadata(sources, [], snapshots);
    assert.equal(captured.totalOccurrences, 3);
    assert.equal(captured.distinctPayloads, 2);
    assert.equal(captured.identitiesWithDifferentPayloads.length, 1);
    assert.equal(new Set(captured.records.map((r) => r.sourceId)).size, 2);
    assert.equal(
      new Set(captured.records.map((r) => `${r.locator}#${r.jsonPointer}`))
        .size,
      3,
    );
    assert.ok(
      captured.records.every(
        (r) => !r.authorityVerified && !r.matchesInstalledPayload,
      ),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("hash and parse do not certify inspection; reviews expire on content change", async () => {
  const root = await mkdtemp(join(tmpdir(), "qcp-inventory-"));
  try {
    await mkdir(join(root, "settings/rules"), { recursive: true });
    await mkdir(join(root, "research/rules-inventory"), { recursive: true });
    const text = '{"rules":[{"id":"synthetic"}]}';
    await writeFile(join(root, "settings/rules/arbitrary.data"), text);
    const snapshots = new Map<string, unknown>();
    let source = (await collectInventorySources(root, snapshots)).find(
      (s) => s.locator === "settings/rules/arbitrary.data",
    )!;
    assert.equal(source.inspection, "discovered_unread");
    assert.equal(source.classification, "unclassified");
    assert.equal(source.recordCount, 1);
    assert.equal(source.extraction, "parsed");
    await writeFile(
      join(root, "research/rules-inventory/reviews.json"),
      JSON.stringify({
        schemaVersion: 1,
        reviews: [
          {
            locator: source.locator,
            sha256: createHash("sha256").update(text).digest("hex"),
            inspection: "classified_after_review",
            classification: "synthetic_fixture",
            note: "Full synthetic fixture reviewed; no policy approval implied.",
          },
        ],
      }),
    );
    source = (await collectInventorySources(root)).find(
      (s) => s.locator === source.locator,
    )!;
    assert.equal(source.reviewFreshness, "current");
    assert.equal(source.inspection, "classified_after_review");
    const id = source.id;
    await writeFile(join(root, source.locator), '{"rules":[]}');
    assert.deepEqual(
      snapshots.get(source.locator),
      { rules: [{ id: "synthetic" }] },
      "Later filesystem changes cannot alter the parsed snapshot used for source provenance",
    );
    source = (await collectInventorySources(root)).find((s) => s.id === id)!;
    assert.equal(source.reviewFreshness, "changed_since_review");
    assert.equal(source.inspection, "discovered_unread");
    assert.equal(source.classification, "unclassified");
    assert.equal(source.recordCount, 0);
    assert.equal(summarizeInstalledRecords([]).totalRecords, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("database-row metadata does not create false policy differences or hide changed status", async () => {
  const root = await mkdtemp(join(tmpdir(), "qcp-snapshot-payload-"));
  try {
    const record: RuleRecord = {
      id: "synthetic-parameter",
      jurisdiction: "US",
      program: "synthetic_tax",
      kind: "parameter",
      title: "Synthetic comparison fixture",
      effective: { from: "2026-01-01" },
      unit: "json",
      value: 12000,
      source: { citation: "Synthetic fixture, not legal authority", tier: 0 },
      status: "draft",
    };
    const row = { rule_key: record.id, record, captured_at: "2026-01-01" };
    const native = {
      id: "synthetic-native",
      jurisdictionCode: "US",
      programCode: "synthetic_tax",
      ruleType: "parameter",
      effectiveDate: "2026-01-01",
      ownerProduct: "synthetic-sibling",
      representation: "qc_database_snapshot_record",
      statutoryCitation: "Synthetic Revenue Code § 1",
      z3Logic: "(assert (= annualIncome 12000))",
      ...row,
    };
    await mkdir(join(root, "research/rules-mining"), { recursive: true });
    await writeFile(
      join(root, "research/rules-mining/rows.json"),
      JSON.stringify({
        records: [
          row,
          { ...row, captured_at: "2026-02-01" },
          { ...row, record: { ...record, value: 12001 } },
          { ...row, record: { ...record, status: "active" } },
          native,
          { payload: { ...row, captured_at: "2026-03-01" } },
        ],
      }),
    );
    const snapshots = new Map<string, unknown>();
    const sources = await collectInventorySources(root, snapshots);
    const captured = captureLocalRuleMetadata(sources, [record], snapshots);
    assert.equal(captured.totalOccurrences, 6);
    assert.equal(captured.distinctPayloads, 4);
    assert.equal(
      captured.records.filter((r) => r.matchesInstalledPayload).length,
      3,
    );
    assert.equal(new Set(captured.records.map((r) => r.occurrenceId)).size, 6);
    const [first, second, changedValue, changedStatus, nativeRecord, workbook] =
      captured.records;
    assert.equal(first.contentSha256, second.contentSha256);
    assert.notEqual(first.capturedValueSha256, second.capturedValueSha256);
    assert.equal(first.jsonPointer, "/records/0/record");
    assert.equal(first.capturedValueJsonPointer, "/records/0");
    assert.equal(workbook.jsonPointer, "/records/5/payload/record");
    assert.equal(changedValue.matchesInstalledPayload, false);
    assert.equal(changedStatus.matchesInstalledPayload, false);
    assert.equal(nativeRecord.jsonPointer, "/records/4");
    assert.equal(nativeRecord.matchesInstalledPayload, false);
    assert.ok(captured.records.every((r) => !r.authorityVerified));
    const glossaryByKey = new Map(
      captured.glossary.map((term) => [term.key, term]),
    );
    for (const capturedRecord of captured.records) {
      for (const termKey of Object.values(capturedRecord.termKeys)) {
        if (termKey) assert.ok(glossaryByKey.get(termKey)?.definition);
      }
    }
    for (const sourceField of captured.sourceDetails.flatMap((detail) => [
      ...detail.citationFields,
      ...detail.logicFields,
    ])) {
      assert.ok(glossaryByKey.get(sourceField.termKey)?.definition);
    }
    const nativeDetail = captured.sourceDetails.find(
      (detail) => detail.occurrenceId === nativeRecord.occurrenceId,
    );
    assert.deepEqual(nativeDetail?.sourceRecord, native);
    assert.deepEqual(nativeDetail?.policyPayload, native);
    assert.ok(
      nativeDetail?.citationFields.some(
        (field) =>
          field.value === "Synthetic Revenue Code § 1" &&
          field.termKey === inventoryTermKey("field", "statutoryCitation"),
      ),
    );
    assert.ok(
      nativeDetail?.logicFields.some(
        (field) => field.value === "(assert (= annualIncome 12000))",
      ),
    );
    const workbookDetail = captured.sourceDetails.find(
      (detail) => detail.occurrenceId === workbook.occurrenceId,
    );
    assert.deepEqual(workbookDetail?.sourceRecord, {
      payload: { ...row, captured_at: "2026-03-01" },
    });
    assert.deepEqual(workbookDetail?.policyPayload, record);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a large file read from its bytes gives what JSON.parse gives", () => {
  const filler = "x".repeat(1_100_000);
  for (const value of [
    { filler, rules: [{ id: 'a "quoted" \\ name', n: [1, [2]] }, {}, []] },
    [
      filler,
      null,
      true,
      -1.5e3,
      "\u2014 \u00e9 \ud83d\ude00",
      { a: { b: [] } },
    ],
    { filler, empty: {}, none: [], text: "]}," },
  ])
    for (const text of [JSON.stringify(value), JSON.stringify(value, null, 2)])
      assert.deepEqual(parseJsonBytes(Buffer.from(text)), value);
  for (const text of [
    `{"a":"${filler}"`,
    `{"a":"${filler}" "b":1}`,
    `{"a" "${filler}"}`,
    `{1:"${filler}"}`,
    `["${filler}",]`,
    `["${filler}"] x`,
    `["${filler}"]\u0000`,
    `[\f"${filler}"]`,
    `%PDF-1.7 ${filler}`,
    `plain ${filler}`,
  ])
    assert.throws(() => parseJsonBytes(Buffer.from(text)), SyntaxError);
  assert.deepEqual(parseJsonBytes(Buffer.from('{"small":1}')), { small: 1 });
  assert.equal(sharedName("main"), sharedName(["ma", "in"].join("")));
});

test("a captured record is read back from its file, and not after the file changes", async () => {
  const root = await mkdtemp(join(tmpdir(), "qcp-record-readback-"));
  const catalogs = [
    "research/rules-mining/neon-catalog.json",
    "research/rules-mining/recovered-jawnarch/findings.json",
    "research/rules-mining/github-census-summary.json",
    "research/rules-mining/drive-census-summary.json",
  ];
  try {
    for (const locator of catalogs) {
      await mkdir(join(root, locator, ".."), { recursive: true });
      await cp(
        fileURLToPath(new URL(`../${locator}`, import.meta.url)),
        join(root, locator),
      );
    }
    const native = {
      id: "synthetic.readback",
      jurisdiction: "US",
      program: "SNAP",
      kind: "parameter",
      status: "draft",
      effective: { from: "2026-01-01" },
      unit: "cents",
      value: 100,
      source: { citation: "Synthetic Code section 1", tier: 2 },
    };
    await mkdir(join(root, "settings"), { recursive: true });
    const file = join(root, "settings/readback.json");
    await writeFile(file, JSON.stringify({ rules: [native] }));
    const inventory = await buildRulesInventory([], root);
    const record = inventory.captured.records.find(
      (item) => item.locator === "settings/readback.json",
    );
    assert.ok(record);
    assert.deepEqual(
      getCapturedRuleSourceDetail(record.occurrenceId)?.sourceRecord,
      native,
    );
    assert.equal(getCapturedRuleSourceDetail("0".repeat(64)), null);
    await writeFile(
      file,
      JSON.stringify({ rules: [{ ...native, value: 200 }] }),
    );
    assert.equal(getCapturedRuleSourceDetail(record.occurrenceId), null);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("the Coverage and gaps tab builds within a small server's memory", async () => {
  // The heap a 512 MB server can give these builds. Before 2026-12-25 they ran out of memory here and restarted the site.
  const build = `
    const { buildRulesInventory } = await import("./server/rules/inventory.ts");
    const { buildJawnarchCoverage } = await import("./server/rules/jawnarch_coverage.ts");
    const both = await Promise.all([buildRulesInventory([]), buildRulesInventory([])]);
    const coverage = buildJawnarchCoverage([]);
    console.log(both.every((x) => x.sources.length > 0) && coverage.matrix.length > 0);`;
  const {
    NODE_OPTIONS: _options,
    NODE_V8_COVERAGE: _coverage,
    ...env
  } = process.env;
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [
      "--max-old-space-size=190",
      "--import",
      "tsx",
      "--input-type=module",
      "--eval",
      build,
    ],
    { cwd: fileURLToPath(new URL("..", import.meta.url)), env },
  );
  assert.equal(stdout.trim(), "true");
});
