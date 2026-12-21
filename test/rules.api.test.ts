// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the rules API: session requirement, rule listing with health and versions, the Applies to words the Rules and sources page shows for each row, evaluation with a trace, input validation, the utility-standard check, and the case utility comparison.
 * @module rules.api.test
 * @remarks
 * Data handled: synthetic test data only (invented utility facts).
 * Access: enforced by the API under test; needs a full session.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { installRuleFixture } from "./rule_fixture.js";
import { currentJurisdictions } from "../server/rules/index.js";
import { readJurisdictionFile } from "../server/rules/jurisdictions.js";
import { loadRuleRecords, readRuleFiles } from "../server/rules/store.js";
import { buildRulesInventory } from "../server/rules/inventory.js";
import { inventoryExportStream } from "../server/rules/inventory_export.js";
import { readFileSync } from "node:fs";
import type { UtilityStandard } from "../server/domain/utility.js";
import type { Evaluation, RuleRecord } from "../server/rules/types.js";

interface CoverageApiResponse {
  asOf: string;
  programCount: number;
  jurisdictionCount: number;
  limitations: { completenessCertified: boolean };
  programs: { program: string }[];
  rows: {
    program: string;
    jurisdiction: string;
    status: string;
    directRules: number;
    inheritedRules: number;
  }[];
  islandAreas: {
    source: string;
    baselineCount: number;
    missing: { code: string; name: string }[];
  };
}

type ApiCall = Awaited<ReturnType<typeof apiEnv>>["call"];
type RuleListResponse = ReturnType<
  typeof import("../server/routes/rules.js").summarize
>;
type InventoryResponse = Awaited<
  ReturnType<typeof import("../server/rules/inventory.js").buildRulesInventory>
>;
type InventoryExportResponse = InventoryResponse & {
  sourceRecords: import("../server/rules/inventory.js").CapturedRuleSourceDetail[];
  sqlDefinitionGroups: NonNullable<InventoryResponse["sqlDefinitionGroups"]>;
  sqlReconciliation: NonNullable<InventoryResponse["sqlReconciliation"]> & {
    counts: NonNullable<
      NonNullable<InventoryResponse["sqlReconciliation"]>["counts"]
    >;
    downloadableRegister?: never;
  };
  supplemental: InventoryResponse["supplemental"] & {
    sourceRecords: NonNullable<
      InventoryResponse["supplemental"]["sourceRecords"]
    >;
  };
};
type AssetDetailResponse = NonNullable<
  Awaited<
    ReturnType<
      typeof import("../server/rules/inventory_asset_detail.js").getCapturedInventoryAssetDetail
    >
  >
>;
interface SourceRecordData {
  statutoryCitation?: string;
  z3Logic?: unknown;
  payload?: unknown;
}
type SourceDetailResponse = Omit<
  import("../server/rules/inventory.js").CapturedRuleSourceDetail,
  "sourceRecord"
> & { sourceRecord: SourceRecordData };
interface AssetSourceRecord {
  sourceRecord: {
    payload: Record<string, { description: string; values: unknown[] }>;
  };
}
type ParameterAssetDetailResponse = Omit<
  AssetDetailResponse,
  "sourceRecord"
> & {
  sourceRecord: AssetSourceRecord | null;
};
interface RuleVersionsResponse {
  versions: (RuleRecord & {
    inForce: boolean;
    hash: string;
    problems: unknown[];
  })[];
}
interface CaseListItem {
  id: string;
  stage: number;
}
interface CaseResponse {
  summary: { version: number; sampleMonth: string };
  data: { sq: { util: number } };
}
interface CaseUtilityResponse {
  status: string;
  entered?: number;
  rulesInForceOn?: string;
  amount?: number | null;
  relation?: string;
}

async function callAs<T>(
  call: ApiCall,
  ...args: Parameters<ApiCall>
): Promise<{ status: number; json: T }> {
  const response = await call(...args);
  return { status: response.status, json: response.json as unknown as T };
}

const ruleRecords = readRuleFiles().map(({ rule }) => rule);
const jurisdictionIds = readJurisdictionFile().map(({ id }) => id);

async function installRuleCatalog(
  env: Awaited<ReturnType<typeof apiEnv>>,
): Promise<void> {
  await installRuleFixture(env, ruleRecords, jurisdictionIds);
}

test("rules API: needs a full session; lists rules with health; shows versions; evaluates with a trace", async (t) => {
  const e = await apiEnv();
  await installRuleCatalog(e);
  assert.equal((await e.call({}, "GET", "/api/rules")).status, 401);
  assert.equal((await e.call({}, "GET", "/api/rules/inventory")).status, 401);
  assert.equal(
    (await e.call({}, "GET", "/api/rules/inventory/export")).status,
    401,
  );
  assert.equal(
    (await e.call({}, "GET", `/api/rules/inventory/assets/${"0".repeat(64)}`))
      .status,
    401,
  );
  assert.equal(
    (await e.call({}, "GET", `/api/rules/inventory/records/${"0".repeat(64)}`))
      .status,
    401,
  );
  const reviewer = await createTestActor(e, {
    name: "Test Rules Reviewer",
    roles: ["qc_reviewer"],
  });
  const jar = await reviewer.signIn();

  const list = await callAs<RuleListResponse>(e.call, jar, "GET", "/api/rules");
  assert.equal(list.status, 200);
  assert.ok(list.json.rows.length >= 50);
  assert.equal(list.json.health.total, list.json.rows.length);
  assert.equal((await e.call(jar, "GET", "/api/rules/inventory")).status, 403);
  assert.equal(
    (await e.call(jar, "GET", "/api/rules/inventory/export")).status,
    403,
  );
  assert.equal(
    (await e.call(jar, "GET", `/api/rules/inventory/assets/${"0".repeat(64)}`))
      .status,
    403,
  );
  assert.equal(
    (await e.call(jar, "GET", `/api/rules/inventory/records/${"0".repeat(64)}`))
      .status,
    403,
  );
  const director = await createTestActor(e, {
    name: "Test Rules Director",
    roles: ["qc_director"],
  });
  const inventoryJar = await director.signIn();
  const inventory = await callAs<InventoryResponse>(
    e.call,
    inventoryJar,
    "GET",
    "/api/rules/inventory",
  );
  assert.equal(inventory.status, 200);
  assert.equal(inventory.json.schemaVersion, 2);
  const parameterAsset = inventory.json.supplemental.records.find(
    (item: { kind: string }) => item.kind === "parameter_value",
  );
  assert.ok(parameterAsset);
  const parameterDetail = await callAs<ParameterAssetDetailResponse>(
    e.call,
    inventoryJar,
    "GET",
    `/api/rules/inventory/assets/${parameterAsset.occurrenceId}`,
  );
  assert.equal(parameterDetail.status, 200);
  assert.ok(parameterDetail.json.sourceRecord);
  const parameterSourceRecord = parameterDetail.json.sourceRecord;
  assert.equal(
    parameterDetail.json.asset.occurrenceId,
    parameterAsset.occurrenceId,
  );
  assert.equal(parameterDetail.json.asset.authorityVerified, false);
  assert.equal(parameterDetail.json.asset.installed, false);
  assert.ok(
    parameterDetail.json.fieldDefinitions.some(
      (entry: { term: string; definition: string }) =>
        entry.term === "value_cents" && entry.definition.includes("cents"),
    ),
  );
  const parameterDefinition =
    parameterSourceRecord.sourceRecord.payload[parameterAsset.name];
  assert.equal(typeof parameterDefinition.description, "string");
  assert.ok(
    parameterDefinition.values.some(
      (value: unknown) =>
        JSON.stringify(value) ===
        JSON.stringify(parameterDetail.json.asset.capturedValue),
    ),
  );
  assert.equal(
    (
      await e.call(
        inventoryJar,
        "GET",
        `/api/rules/inventory/assets/${"0".repeat(64)}`,
      )
    ).status,
    404,
  );
  assert.equal(inventory.json.installed.totalRecords, list.json.health.total);
  assert.ok(inventory.json.scope.includes("tax preparation and filing"));
  assert.ok(inventory.json.sources.length > 0);
  const capturedRule = inventory.json.captured.records.find(
    (record: { id: string; locator: string }) =>
      record.id === "fr_al_snap_gross_income_130fpl" &&
      record.locator ===
        "research/rules-mining/recovered-jawnarch/jawn-iee/rules-001.json",
  );
  assert.ok(capturedRule, "the source register contains the Alabama SNAP rule");
  assert.ok(Array.isArray(inventory.json.glossary));
  const inventoryTerms = new Map(
    inventory.json.glossary.map((term: { key: string; definition: string }) => [
      term.key,
      term.definition,
    ]),
  );
  for (const record of inventory.json.captured.records) {
    for (const termKey of Object.values(record.termKeys)) {
      if (termKey) assert.ok(inventoryTerms.get(termKey));
    }
  }
  for (const [domain, value] of [
    ["program", capturedRule.program],
    ["jurisdiction", capturedRule.jurisdiction],
    ["kind", capturedRule.kind],
    ["status", capturedRule.status],
    ["representation", capturedRule.representation],
  ] as const) {
    const termKey: string = capturedRule.termKeys[domain];
    const entry = inventory.json.glossary.find(
      (term: { key: string }) => term.key === termKey,
    );
    assert.ok(termKey.startsWith("qcp:rules:"), `${domain} has a common key`);
    assert.ok(entry?.definition, `${domain} has a plain-language definition`);
    assert.ok(entry.aliases.includes(value));
  }
  assert.equal(
    "sourceDetails" in inventory.json.captured,
    false,
    "the summary remains compact and fetches complete source records on demand",
  );
  const chipRule = inventory.json.captured.records.find(
    (record: { id: string }) => record.id === "fr_ga_chip_income_247fpl",
  );
  assert.ok(chipRule, "the existing source register contains the GA CHIP rule");
  assert.equal(
    (
      await e.call(
        {},
        "GET",
        `/api/rules/inventory/records/${chipRule.occurrenceId}/test-info`,
      )
    ).status,
    401,
    "source-rule tests require a signed-in session",
  );
  const testInfo = await callAs<{
    testable: boolean;
    rule?: {
      ruleId: string;
      program: string;
      jurisdiction: string;
      sourceEffectiveFrom: string | null;
      inputTypes: Record<string, string>;
    };
  }>(
    e.call,
    inventoryJar,
    "GET",
    `/api/rules/inventory/records/${chipRule.occurrenceId}/test-info`,
  );
  assert.equal(testInfo.status, 200);
  assert.equal(testInfo.json.testable, true);
  assert.equal(testInfo.json.rule?.ruleId, "fr_ga_chip_income_247fpl");
  assert.equal(testInfo.json.rule?.program, "ga_chip");
  assert.equal(testInfo.json.rule?.jurisdiction, "GA");
  assert.equal(testInfo.json.rule?.sourceEffectiveFrom, "2025-10-01");
  assert.deepEqual(testInfo.json.rule?.inputTypes, {
    federalPovertyLevel: "number",
    monthlyGrossIncome: "number",
  });
  const sourceTrial = await callAs<{
    testOnly: boolean;
    installed: boolean;
    result: boolean;
    agreement: string;
    testDateBasis: string;
    proof: { ruleSetHash: string; scriptSha256: string };
    evidence: { contentSha256: string };
  }>(
    e.call,
    inventoryJar,
    "POST",
    `/api/rules/inventory/records/${chipRule.occurrenceId}/test`,
    {
      rulesInForceOn: "2026-01-01",
      facts: { monthlyGrossIncome: 4_000, federalPovertyLevel: 1_775 },
    },
  );
  assert.equal(sourceTrial.status, 200);
  assert.equal(sourceTrial.json.testOnly, true);
  assert.equal(sourceTrial.json.installed, false);
  assert.equal(sourceTrial.json.result, true);
  assert.equal(sourceTrial.json.agreement, "expression_evaluator_and_z3");
  assert.equal(sourceTrial.json.testDateBasis, "source_effective_date");
  assert.match(sourceTrial.json.proof.ruleSetHash, /^[a-f0-9]{64}$/);
  assert.match(sourceTrial.json.proof.scriptSha256, /^[a-f0-9]{64}$/);
  assert.equal(sourceTrial.json.evidence.contentSha256, chipRule.contentSha256);
  const stillNotInstalled = await e.call(
    inventoryJar,
    "POST",
    "/api/rules/evaluate",
    {
      rulesInForceOn: "2026-01-01",
      jurisdiction: "GA",
      facts: { monthlyGrossIncome: 4_000, federalPovertyLevel: 1_775 },
      targets: ["fr_ga_chip_income_247fpl"],
    },
  );
  assert.equal(stillNotInstalled.status, 422);
  assert.equal(
    (stillNotInstalled.json as { error: string }).error,
    "no_rule",
    "running a source trial does not install it into the runtime rules",
  );
  const sourceDetail = await callAs<SourceDetailResponse>(
    e.call,
    inventoryJar,
    "GET",
    `/api/rules/inventory/records/${capturedRule.occurrenceId}`,
  );
  assert.equal(sourceDetail.status, 200);
  assert.equal(sourceDetail.json.occurrenceId, capturedRule.occurrenceId);
  assert.equal(
    sourceDetail.json.sourceRecord.statutoryCitation,
    "Ala. Code § 38-8-1; 7 CFR 273.10(e)(1)(i)",
  );
  assert.ok(sourceDetail.json.sourceRecord.z3Logic);
  assert.ok(sourceDetail.json.sourceRecord.payload);
  assert.ok(sourceDetail.json.citationFields.length > 0);
  const citationTerm = inventory.json.glossary.find(
    (term: { key: string }) =>
      term.key === sourceDetail.json.citationFields[0].termKey,
  );
  assert.ok(citationTerm?.definition);
  assert.ok(sourceDetail.json.logicFields.length > 0);
  assert.ok(sourceDetail.json.sourceDocumentMetadata);
  assert.equal(inventory.json.sourceRecords, undefined);
  assert.ok(
    inventory.json.supplemental.records.every(
      (record: { capturedValue?: unknown }) =>
        record.capturedValue === undefined,
    ),
  );
  // The real source export exceeds Node's single-string limit; consume it as a download.
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const download = await e.app.inject({
    method: "GET",
    url: "/api/rules/inventory/export",
    headers: { cookie: inventoryJar.cookie! },
    payloadAsStream: true,
  });
  assert.equal(download.statusCode, 200);
  assert.match(String(download.headers["content-type"]), /application\/json/);
  assert.equal(download.headers["cache-control"], "private, no-store");
  let bytes = 0;
  const downloadHash = createHash("sha256");
  for await (const chunk of download.stream()) {
    assert.ok(Buffer.isBuffer(chunk));
    bytes += chunk.byteLength;
    downloadHash.update(chunk);
  }
  assert.ok(
    bytes > 0,
    "the source download completes without buffering a single string",
  );
  // Check the full export model separately from transport; stream serialization has its own round-trip test.
  const exported = {
    json: (await buildRulesInventory(await loadRuleRecords(e.db), undefined, {
      inspectRuntimeEvidence: true,
      includeSourceDetails: true,
    })) as InventoryExportResponse,
  };
  const expectedHash = createHash("sha256");
  for await (const chunk of inventoryExportStream(exported.json)) {
    assert.ok(typeof chunk === "string");
    expectedHash.update(chunk);
  }
  assert.equal(
    downloadHash.digest("hex"),
    expectedHash.digest("hex"),
    "the streamed HTTP download preserves every byte of the full inventory",
  );
  t.mock.timers.reset();
  assert.equal(
    exported.json.sourceRecords.length,
    exported.json.captured.totalOccurrences,
  );
  const exportedRule = exported.json.sourceRecords.find(
    (record: { occurrenceId: string }) =>
      record.occurrenceId === capturedRule.occurrenceId,
  );
  assert.ok(exportedRule);
  assert.deepEqual(exportedRule.sourceRecord, sourceDetail.json.sourceRecord);
  assert.deepEqual(exportedRule.logicFields, sourceDetail.json.logicFields);
  assert.ok(
    exported.json.supplemental.records.every(
      (record: { capturedValue?: unknown }) =>
        record.capturedValue !== undefined,
    ),
  );
  assert.ok(exported.json.supplemental.sourceRecords.length > 0);
  assert.ok(
    exported.json.supplemental.sourceRecords.some(
      (item: { sourceRecord: { payload?: unknown } }) =>
        JSON.stringify(item.sourceRecord.payload) ===
        JSON.stringify(parameterSourceRecord.sourceRecord.payload),
    ),
  );
  assert.equal(exported.json.sqlReconciliation.evidenceFreshness, "current");
  assert.equal(
    exported.json.sqlReconciliation.completeSemanticInspectionAccepted,
    false,
  );
  assert.equal(
    exported.json.sqlDefinitionGroups.length,
    exported.json.sqlReconciliation.counts.distinctDefinitionTexts,
  );
  assert.equal(
    exported.json.sqlDefinitionGroups.reduce(
      (n: number, group: { occurrences: unknown[] }) =>
        n + group.occurrences.length,
      0,
    ),
    exported.json.sqlReconciliation.counts.definitionOccurrences,
  );
  assert.equal(exported.json.sqlReconciliation.downloadableRegister, undefined);
  assert.equal(
    exported.json.sqlDefinitionGroups.filter(
      (group: { technicalReview: unknown }) => group.technicalReview !== null,
    ).length,
    (
      JSON.parse(
        readFileSync(
          "research/rules-inventory/sql-content-reviews.json",
          "utf8",
        ),
      ) as { definitions: unknown[] }
    ).definitions.length,
  );
  const historicalGuard = exported.json.sqlDefinitionGroups.find(
    (group: { definition: string }) =>
      group.definition ===
      "CHECK (decided_by IS NULL OR decided_by <> user_id)",
  );
  assert.ok(historicalGuard);
  assert.ok(historicalGuard.technicalReview);
  assert.equal(historicalGuard.technicalReview.category, "access_control");
  assert.match(
    historicalGuard.technicalReview.limitations,
    /software-owner exception/,
  );
  assert.ok(
    "ownerApprovalForReuse" in sourceDetail.json.sourceDocumentMetadata,
    "source-document provenance remains available beside the full rule record",
  );
  assert.equal(
    (
      await e.call(
        inventoryJar,
        "GET",
        `/api/rules/inventory/records/${"0".repeat(64)}`,
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await e.call(
        inventoryJar,
        "GET",
        "/api/rules/inventory/records/not-a-hash",
      )
    ).status,
    400,
  );
  assert.equal(list.json.health.hashMismatch, 0);
  assert.equal(list.json.health.lintProblems, 0);
  assert.deepEqual(list.json.health.overlaps, []);
  const tfp = list.json.rows.find(
    (r: { id: string; inForce: boolean }) =>
      r.id === "snap.param.tfp" && r.inForce,
  );
  assert.ok(tfp, "the food plan cost is in force today");
  assert.equal(tfp.jurisdiction, "US");
  assert.equal(typeof tfp.tier, "number");
  // The Applies to column (place() and jurisdictionName() in the web app) names each row from its jurisdiction id and the jurisdiction list: "Federal" for a root, the name otherwise. Nov 6, 2026: rows read a removed layer field and showed "US · undefined". The web app's own files cannot be imported here (the server type check refuses their browser imports), so this checks the data the names come from.
  const { rows } = list.json as { rows: { jurisdiction: string }[] };
  const tree = currentJurisdictions();
  for (const r of rows) {
    assert.ok(tree.has(r.jurisdiction), `${r.jurisdiction} is in the list`);
    assert.ok(!("layer" in r) && !("office" in r), "no layer or office field");
  }
  assert.deepEqual(tree.get("US").parents, [], "US is a root: Federal");
  assert.equal(tree.get("NYC").name, "New York City");
  const tolerance = list.json.rows.find(
    (r: { id: string; inForce: boolean }) =>
      r.id === "snap.param.tolerance" && r.inForce,
  );
  assert.ok(tolerance, "the FY2027 tolerance is in force today");

  const one = await callAs<RuleVersionsResponse>(
    e.call,
    jar,
    "GET",
    "/api/rules/snap.param.tolerance",
  );
  assert.equal(one.status, 200);
  assert.ok(
    one.json.versions.length >= 2,
    "tolerance has several fiscal years",
  );
  assert.ok(
    one.json.versions.every(
      (v: { problems: unknown; source: { citation: string } }) =>
        Array.isArray(v.problems) && v.source.citation,
    ),
  );
  assert.equal(
    (await e.call(jar, "GET", "/api/rules/no.such.rule")).status,
    404,
  );

  // FY2026 tolerance is $58 = 5800 cents (PM 25-04)
  const ev = await callAs<Evaluation>(
    e.call,
    jar,
    "POST",
    "/api/rules/evaluate",
    {
      rulesInForceOn: "2026-03-01",
      facts: {},
      targets: ["snap.param.tolerance"],
    },
  );
  assert.equal(ev.status, 200);
  assert.equal(ev.json.values["snap.param.tolerance"], 5800);
  assert.equal(ev.json.trace[0].tier, 0);
});

test("rules coverage API: inventory is signed-in, date-aware, and explicit about its limits", async () => {
  const e = await apiEnv();
  await installRuleCatalog(e);
  assert.equal((await e.call({}, "GET", "/api/rules/coverage")).status, 401);
  const reviewer = await createTestActor(e, {
    name: "Test Coverage Reviewer",
    roles: ["qc_reviewer"],
  });
  const jar = await reviewer.signIn();
  const response = await callAs<CoverageApiResponse>(
    e.call,
    jar,
    "GET",
    "/api/rules/coverage?asOf=2026-10-01",
  );
  assert.equal(response.status, 200, JSON.stringify(response.json));
  const coverage = response.json;
  assert.equal(coverage.asOf, "2026-10-01");
  assert.deepEqual(
    coverage.programs.map((program) => program.program),
    [
      "CHIP",
      "EITC",
      "Medicaid",
      "SNAP",
      "SNAP-QC",
      "aotc",
      "education_credit",
      "llc",
    ],
  );
  assert.equal(coverage.programCount, 8);
  assert.equal(coverage.jurisdictionCount, currentJurisdictions().all().length);
  assert.equal(coverage.limitations.completenessCertified, false);
  assert.equal(coverage.islandAreas.baselineCount, 5);
  assert.deepEqual(coverage.islandAreas.missing, []);
  assert.ok(coverage.programs.some((x) => x.program === "SNAP"));
  const ca = coverage.rows.find(
    (x) => x.program === "SNAP" && x.jurisdiction === "CA",
  );
  assert.ok(ca);
  assert.equal(ca.status, "rules_found");
  assert.ok(ca.directRules > 0);
  assert.ok(ca.inheritedRules > 0);
  const inheritedRules = coverage.rows.find(
    (x) => x.program === "SNAP-QC" && x.jurisdiction === "NYC",
  );
  assert.ok(inheritedRules);
  assert.equal(inheritedRules.status, "rules_found");
  assert.equal(inheritedRules.directRules, 0);
  assert.ok(inheritedRules.inheritedRules > 0);
  assert.equal(
    (await e.call(jar, "GET", "/api/rules/coverage?asOf=2026-02-30")).status,
    400,
  );
});

test("captured-source filters accept 80-character names and reject 81", async () => {
  const e = await apiEnv();
  await installRuleCatalog(e);
  const director = await createTestActor(e, {
    name: "Test Rules Director",
    roles: ["qc_director"],
  });
  const jar = await director.signIn();
  const program = "P".repeat(80);
  assert.equal(program.length, 80);

  const response = await e.call(
    jar,
    "GET",
    `/api/rules/captured-sources/axioms?program=${encodeURIComponent(program)}`,
  );
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(
    (response.json as { totalMatching: number }).totalMatching,
    0,
    "an unmatched name at the supported limit is a valid filter",
  );

  const rejected = await e.call(
    jar,
    "GET",
    `/api/rules/captured-sources/axioms?program=${encodeURIComponent("P".repeat(81))}`,
  );
  assert.equal(rejected.status, 400, JSON.stringify(rejected.json));
  assert.equal(
    (rejected.json as { error: string }).error,
    "invalid_source_filter",
  );
});

test("rules API: bad input is rejected and a missing fact is a 422 that names the rule", async () => {
  const e = await apiEnv();
  const reviewer = await createTestActor(e, {
    name: "Test Input Reviewer",
    roles: ["qc_reviewer"],
  });
  const jar = await reviewer.signIn();
  assert.equal(
    (
      await e.call(jar, "POST", "/api/rules/evaluate", {
        rulesInForceOn: "2026-02-30",
        facts: {},
        targets: ["x"],
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await e.call(jar, "POST", "/api/rules/evaluate", {
        rulesInForceOn: "2026-03-01",
        facts: {},
        targets: [],
      })
    ).status,
    400,
  );
  const noRule = await callAs<{ error: string }>(
    e.call,
    jar,
    "POST",
    "/api/rules/evaluate",
    {
      rulesInForceOn: "2026-03-01",
      facts: {},
      targets: ["no.such.rule"],
    },
  );
  assert.equal(noRule.status, 422);
  assert.equal(noRule.json.error, "no_rule");
  const noCsrf = await e.call(
    { cookie: jar.cookie },
    "POST",
    "/api/rules/evaluate",
    {
      rulesInForceOn: "2026-03-01",
      facts: {},
      targets: ["snap.param.tolerance"],
    },
  );
  assert.equal(noCsrf.status, 403);
});

test("rules API: utility standard resolves from the State rules and says plainly when it cannot", async () => {
  const e = await apiEnv();
  await installRuleCatalog(e);
  const reviewer = await createTestActor(e, {
    name: "Test Utility Reviewer",
    roles: ["qc_reviewer"],
  });
  const jar = await reviewer.signIn();
  const facts = {
    hh: 2,
    ed: true,
    heatCool: false,
    energyAssistance: true,
    otherUtility: false,
    phone: false,
  };
  const ok = await callAs<UtilityStandard>(
    e.call,
    jar,
    "POST",
    "/api/rules/utility-standard",
    {
      rulesInForceOn: "2026-10-01",
      jurisdiction: "CA",
      facts,
    },
  );
  assert.equal(ok.status, 200);
  assert.deepEqual(
    [ok.json.status, ok.json.basis, ok.json.amount, ok.json.ruleId],
    ["resolved", "heating_cooling", 68600, "snap.state.hcsua"],
  );
  const noEd = await callAs<UtilityStandard>(
    e.call,
    jar,
    "POST",
    "/api/rules/utility-standard",
    {
      rulesInForceOn: "2026-10-01",
      jurisdiction: "CA",
      facts: { ...facts, ed: false },
    },
  );
  assert.deepEqual(
    [noEd.json.status, noEd.json.basis, noEd.json.amount],
    ["resolved", "none", 0],
  );
  const none = await callAs<UtilityStandard>(
    e.call,
    jar,
    "POST",
    "/api/rules/utility-standard",
    {
      rulesInForceOn: "2026-10-01",
      jurisdiction: "DE",
      facts: { ...facts, heatCool: true, energyAssistance: false },
    },
  );
  assert.deepEqual(
    [none.status, none.json.status, none.json.amount],
    [200, "no_rule", null],
  );
  assert.equal(
    (
      await e.call(jar, "POST", "/api/rules/utility-standard", {
        rulesInForceOn: "2026-10-01",
        jurisdiction: "CA",
        facts: { ...facts, hh: 0 },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await e.call(
        { cookie: jar.cookie },
        "POST",
        "/api/rules/utility-standard",
        { rulesInForceOn: "2026-10-01", jurisdiction: "CA", facts },
      )
    ).status,
    403,
  );
});

test("case utility check: needs the facts, then compares the entered utilities with the State standard", async () => {
  const e = await apiEnv((c) => {
    c.brand.jurisdictionId = "CA";
  });
  await installRuleCatalog(e);
  const supervisor = await createTestActor(e, {
    name: "Test Case Supervisor",
    roles: ["qc_supervisor"],
    office: "Test County",
  });
  const reviewer = await createTestActor(e, {
    name: "Test Case Reviewer",
    roles: ["qc_reviewer"],
    office: "Test County",
    supervisorId: supervisor.id,
  });
  const adapter = await createTestActor(e, {
    name: "Test Case Intake Adapter",
    kind: "service",
    roles: ["service_adapter"],
  });
  const caseId = await e.svc.intake(adapter.principal, {
    reviewNo: "990001",
    caseNumber: "TST-UTIL-001",
    type: "Active",
    sampleMonth: "2026-10",
    office: "Test County",
    face: {
      head: "Test household",
      program: "SNAP",
      hh: 1,
      participation: "Participating",
      address: "100 Test Avenue, Test City",
    },
    ew: {
      hh: 1,
      ed: false,
      cat: false,
      earned: 0,
      unearned: 0,
      medical: 0,
      depcare: 0,
      child: 0,
      rent: 0,
      util: 0,
      homeless: false,
    },
    authorized: { cents: 0 },
  });
  await e.svc.assign(supervisor.principal, caseId, reviewer.id);
  const rev = await reviewer.signIn();
  const cases = await callAs<CaseListItem[]>(e.call, rev, "GET", "/api/cases");
  const mine = cases.json.find((x) => x.stage < 99);
  assert.ok(mine);
  const c = await callAs<CaseResponse>(
    e.call,
    rev,
    "GET",
    `/api/cases/${mine.id}`,
  );
  const first = await callAs<CaseUtilityResponse>(
    e.call,
    rev,
    "GET",
    `/api/cases/${mine.id}/utility-check`,
  );
  assert.equal(first.status, 200);
  assert.equal(first.json.status, "facts_missing");
  const uf = {
    heatCool: true,
    energyAssistance: false,
    otherUtility: false,
    phone: false,
  };
  const set = await e.call(rev, "PATCH", `/api/cases/${mine.id}`, {
    version: c.json.summary.version,
    patch: { sq: { ...c.json.data.sq, uf } },
  });
  assert.equal(set.status, 200, JSON.stringify(set.json));
  const chk = (
    await callAs<CaseUtilityResponse>(
      e.call,
      rev,
      "GET",
      `/api/cases/${mine.id}/utility-check`,
    )
  ).json;
  assert.ok(["resolved", "no_rule"].includes(chk.status), JSON.stringify(chk));
  assert.equal(chk.entered, c.json.data.sq.util);
  assert.equal(
    chk.rulesInForceOn,
    c.json.summary.sampleMonth + "-01",
    JSON.stringify(chk),
  );
  if (chk.status === "resolved")
    assert.equal(
      chk.relation,
      chk.amount === chk.entered ? "equals" : "differs",
    );
  else assert.equal(chk.relation, "unknown");
});
