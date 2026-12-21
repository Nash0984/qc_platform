// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Summarizes source, proposal, activation, and workflow coverage by program and jurisdiction.
 * @module rules/jawnarch_coverage
 * @remarks
 * Data handled: public policy source records and rule coverage summaries.
 * Access: internal coverage computation; routes enforce permissions on returned records.
 * Source files are read as JSON data only. Counts distinguish source presence
 * from import readiness, activation, and case binding.
 */
import {
  referenceDataPath,
  referenceDataRoot,
} from "../reference_data_storage/reference_data_location.js";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { z } from "zod";
import { canonicalJson, canonicalProgramOf } from "./inventory.js";
import {
  currentJurisdictions,
  type JurisdictionTree,
} from "./jurisdictions.js";
import { jawnarchCapturedAxioms } from "./jawnarch_capture.js";
import { jawnarchAllZ3Axioms } from "./jawnarch_all_z3.js";
import { readRuleFiles } from "./store.js";
import { capturedRuleVersionHash } from "./jawnarch_capture.js";
import type { RuleRecord } from "./types.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

const sourceRowSchema = z
  .object({
    sourceKey: z.string(),
    sourceOccurrences: z.array(z.unknown()).optional(),
    payload: z.record(z.string(), z.unknown()),
  })
  .passthrough();

const sourceSetSchema = z
  .object({
    branchCount: z.number().int().nonnegative().optional(),
    revisionCount: z.number().int().nonnegative().optional(),
    ruleOccurrences: z.number().int().nonnegative().optional(),
    sourceRuleOccurrences: z.number().int().nonnegative().optional(),
    occurrenceCount: z.number().int().nonnegative().optional(),
    distinctBodyCount: z.number().int().nonnegative().optional(),
    rules: z.array(sourceRowSchema),
  })
  .passthrough();

interface CapturedSourceRow {
  family:
    | "registry_z3"
    | "workbook_z3"
    | "ontology"
    | "workbook_ontology"
    | "education_credit_rules"
    | "federal_eitc_rules";
  sourceKey: string;
  id: string | null;
  program: string | null;
  sourceProgram: string | null;
  jurisdiction: string | null;
  sourceJurisdiction: string | null;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  logic: string | null;
  versionSha256: string;
  ready?: boolean;
}

let cachedRoot: string | undefined;
let cached:
  | {
      capture: {
        branchCount: number;
        revisionCount: number;
        sourceFileOccurrences: number;
        distinctSourceFileBodies: number;
      };
      families: {
        id: CapturedSourceRow["family"] | "source_files";
        records: number;
        occurrences: number;
      }[];
      relations: {
        workbookZ3NormalizedApplicabilityMatches: number;
        workbookZ3SameIdAndLogic: number;
        workbookOntologySameRuleBody: number;
      };
      rows: CapturedSourceRow[];
    }
  | undefined;

function readSourceSet(relativePath: string) {
  const raw: unknown = JSON.parse(
    readFileSync(referenceDataPath(relativePath), "utf8"),
  );
  const parsed = sourceSetSchema.safeParse(raw);
  if (!parsed.success)
    throw new Error(
      `The captured source set at ${relativePath} is invalid: ${parsed.error.issues
        .map((issue) => issue.path.join(".") || "root")
        .join(", ")}`,
    );
  return parsed.data;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function date(value: unknown): string | null {
  const raw = text(value);
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  if (/^\d{4}-\d{2}-\d{2}T/.test(raw) && Number.isFinite(Date.parse(raw)))
    return new Date(raw).toISOString().slice(0, 10);
  return raw;
}

function listIdentity(value: unknown): unknown {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return value ?? null;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : value;
  } catch {
    return value;
  }
}

function ontologyVersionHash(payload: Record<string, unknown>): string {
  const version = {
    ruleId: payload.ruleId ?? null,
    statutoryCitation: payload.statutoryCitation ?? null,
    hasText: payload.hasText ?? null,
    domain: payload.domain ?? null,
    subclass: payload.subclass ?? null,
    program:
      typeof payload.program === "string"
        ? payload.program.trim().toLowerCase()
        : null,
    jurisdiction:
      typeof payload.jurisdiction === "string"
        ? payload.jurisdiction.trim().toUpperCase()
        : null,
    appliesTo: listIdentity(payload.appliesTo),
    determines: listIdentity(payload.determines),
    hasLogic: payload.hasLogic ?? null,
    modality: payload.modality ?? null,
    priority: payload.priority ?? null,
  };
  return createHash("sha256").update(canonicalJson(version)).digest("hex");
}

function signature(row: CapturedSourceRow): string {
  return JSON.stringify([
    row.id,
    row.jurisdiction?.toLowerCase() ?? null,
    row.sourceProgram?.toLowerCase() ?? null,
    row.sourceJurisdiction?.toLowerCase() ?? null,
    row.program?.toLowerCase() ?? null,
    row.effectiveFrom,
    row.effectiveTo,
    row.logic?.trim() ?? null,
  ]);
}

function loadSourceCoverage(): NonNullable<typeof cached> {
  if (cached && cachedRoot === referenceDataRoot()) return cached;
  const registry = jawnarchCapturedAxioms();
  const registrySource = readSourceSet(
    "research/rules-mining/jawnarch-axioms/registry-rules.json",
  );
  const workbookZ3 = readSourceSet(
    "research/rules-mining/jawnarch-axioms/workbook-z3-axioms-ae6da139aef0.json",
  );
  const ontology = readSourceSet(
    "research/rules-mining/jawnarch-axioms/ontology-rules.json",
  );
  const workbookOntology = readSourceSet(
    "research/rules-mining/jawnarch-axioms/workbook-ontology-axioms-ae6da139aef0.json",
  );
  const captureFiles = JSON.parse(
    readFileSync(
      referenceDataPath(
        "research/rules-mining/jawnarch-axioms/source-occurrences.json",
      ),
      "utf8",
    ),
  ) as Record<string, unknown>;
  const readiness = new Map<string, boolean>();
  for (const rule of jawnarchAllZ3Axioms().rules) {
    readiness.set(rule.versionSha256, rule.proposal.available);
    for (const copy of rule.sourceRecordCopies ?? []) {
      try {
        const copyPayload = JSON.parse(copy.payloadJson) as Record<
          string,
          unknown
        >;
        readiness.set(
          capturedRuleVersionHash(copyPayload),
          rule.proposal.available,
        );
      } catch {
        // Ignore unparseable copy JSON; primary versionSha256 remains indexed.
      }
    }
  }
  const registryRows: CapturedSourceRow[] = registrySource.rules.map((row) => {
    const payload = row.payload;
    const sourceKey = row.sourceKey;
    const code = text(payload.programCode);
    const jurisdiction = text(payload.jurisdictionCode)?.toUpperCase() ?? null;
    return {
      family: "registry_z3",
      sourceKey,
      id: text(payload.id),
      program: code ? canonicalProgramOf(code).canonicalProgram : null,
      sourceProgram: code,
      jurisdiction,
      sourceJurisdiction: text(payload.jurisdictionCode),
      effectiveFrom: date(payload.effectiveDate),
      effectiveTo: date(payload.expirationDate),
      logic: text(payload.z3Logic),
      versionSha256: capturedRuleVersionHash(payload),
      ready: readiness.get(capturedRuleVersionHash(payload)) ?? false,
    };
  });
  const z3Rows: CapturedSourceRow[] = workbookZ3.rules.map((rule) => ({
    family: "workbook_z3",
    sourceKey: rule.sourceKey,
    id: text(rule.payload.id),
    program: text(rule.payload.programCode)
      ? canonicalProgramOf(text(rule.payload.programCode)!).canonicalProgram
      : null,
    sourceProgram: text(rule.payload.programCode),
    jurisdiction: text(rule.payload.jurisdictionCode)?.toUpperCase() ?? null,
    sourceJurisdiction: text(rule.payload.jurisdictionCode),
    effectiveFrom: date(rule.payload.effectiveDate),
    effectiveTo: date(rule.payload.expirationDate),
    logic: text(rule.payload.z3Logic),
    versionSha256: capturedRuleVersionHash(rule.payload),
    ready: readiness.get(capturedRuleVersionHash(rule.payload)) ?? false,
  }));
  const ontologyRows: CapturedSourceRow[] = ontology.rules.map((rule) => ({
    family: "ontology",
    sourceKey: rule.sourceKey,
    id: text(rule.payload.ruleId),
    program: text(rule.payload.program)
      ? canonicalProgramOf(text(rule.payload.program)!).canonicalProgram
      : null,
    sourceProgram: text(rule.payload.program),
    jurisdiction: text(rule.payload.jurisdiction)?.toUpperCase() ?? null,
    sourceJurisdiction: text(rule.payload.jurisdiction),
    effectiveFrom: null,
    effectiveTo: null,
    logic: text(rule.payload.hasLogic),
    versionSha256: ontologyVersionHash(rule.payload),
  }));
  const workbookOntologyRows: CapturedSourceRow[] = workbookOntology.rules.map(
    (rule) => ({
      family: "workbook_ontology",
      sourceKey: rule.sourceKey,
      id: text(rule.payload.ruleId),
      program: text(rule.payload.program)
        ? canonicalProgramOf(text(rule.payload.program)!).canonicalProgram
        : null,
      sourceProgram: text(rule.payload.program),
      jurisdiction: text(rule.payload.jurisdiction)?.toUpperCase() ?? null,
      sourceJurisdiction: text(rule.payload.jurisdiction),
      effectiveFrom: null,
      effectiveTo: null,
      logic: text(rule.payload.hasLogic),
      versionSha256: ontologyVersionHash(rule.payload),
    }),
  );
  const educationCreditRows: CapturedSourceRow[] = readRuleFiles()
    .filter(({ file }) => file === "education-credits.json")
    .map(({ rule }) => ({
      family: "education_credit_rules",
      sourceKey: `${rule.id}|${rule.effective.from}`,
      id: rule.id,
      program: canonicalProgramOf(rule.program).canonicalProgram,
      sourceProgram: rule.program,
      jurisdiction: rule.jurisdiction,
      sourceJurisdiction: rule.jurisdiction,
      effectiveFrom: rule.effective.from,
      effectiveTo: rule.effective.to ?? null,
      logic: canonicalJson(rule.kind === "parameter" ? rule.value : rule.expr),
      versionSha256: createHash("sha256")
        .update(canonicalJson(rule))
        .digest("hex"),
    }));
  const federalEitcRows: CapturedSourceRow[] = readRuleFiles()
    .filter(({ file }) => file === "federal-eitc.json")
    .map(({ rule }) => ({
      family: "federal_eitc_rules",
      sourceKey: `${rule.id}|${rule.effective.from}`,
      id: rule.id,
      program: canonicalProgramOf(rule.program).canonicalProgram,
      sourceProgram: rule.program,
      jurisdiction: rule.jurisdiction,
      sourceJurisdiction: rule.jurisdiction,
      effectiveFrom: rule.effective.from,
      effectiveTo: rule.effective.to ?? null,
      logic: canonicalJson(rule.kind === "parameter" ? rule.value : rule.expr),
      versionSha256:
        rule.origin?.versionSha256 ??
        createHash("sha256").update(canonicalJson(rule)).digest("hex"),
    }));
  const rows = [
    ...registryRows,
    ...z3Rows,
    ...ontologyRows,
    ...workbookOntologyRows,
    ...educationCreditRows,
    ...federalEitcRows,
  ];
  const registryByPolicy = new Set(registryRows.map(signature));
  const workbookByPolicy = new Set(z3Rows.map(signature));
  const registryByIdLogic = new Set(
    registryRows.map((row) => JSON.stringify([row.id, row.logic])),
  );
  const workbookByIdLogic = new Set(
    z3Rows.map((row) => JSON.stringify([row.id, row.logic])),
  );
  const ontologyByPolicy = new Set(ontologyRows.map(signature));
  const workbookOntologyByPolicy = new Set(workbookOntologyRows.map(signature));
  const overlaps = (left: Set<string>, right: Set<string>) =>
    [...right].filter((value) => left.has(value)).length;
  const familyStats = [
    {
      id: "source_files" as const,
      records: Number(captureFiles.occurrenceCount ?? 0),
      occurrences: Number(captureFiles.occurrenceCount ?? 0),
    },
    {
      id: "registry_z3" as const,
      records: registry.rules.length,
      occurrences: registry.ruleOccurrences,
    },
    {
      id: "workbook_z3" as const,
      records: workbookZ3.rules.length,
      occurrences: workbookZ3.rules.reduce(
        (count, rule) => count + (rule.sourceOccurrences?.length ?? 0),
        0,
      ),
    },
    {
      id: "ontology" as const,
      records: ontology.rules.length,
      occurrences: ontology.sourceRuleOccurrences ?? ontology.rules.length,
    },
    {
      id: "workbook_ontology" as const,
      records: workbookOntology.rules.length,
      occurrences: workbookOntology.rules.reduce(
        (count, rule) => count + (rule.sourceOccurrences?.length ?? 0),
        0,
      ),
    },
    {
      id: "education_credit_rules" as const,
      records: educationCreditRows.length,
      occurrences: educationCreditRows.length,
    },
    {
      id: "federal_eitc_rules" as const,
      records: federalEitcRows.length,
      occurrences: federalEitcRows.length,
    },
  ];
  cachedRoot = referenceDataRoot();
  cached = {
    capture: {
      branchCount: Number(captureFiles.branchCount ?? 0),
      revisionCount: Number(captureFiles.revisionCount ?? 0),
      sourceFileOccurrences: Number(captureFiles.occurrenceCount ?? 0),
      distinctSourceFileBodies: Number(captureFiles.distinctBodyCount ?? 0),
    },
    families: familyStats,
    relations: {
      workbookZ3NormalizedApplicabilityMatches: overlaps(
        registryByPolicy,
        workbookByPolicy,
      ),
      workbookZ3SameIdAndLogic: overlaps(registryByIdLogic, workbookByIdLogic),
      workbookOntologySameRuleBody: overlaps(
        ontologyByPolicy,
        workbookOntologyByPolicy,
      ),
    },
    rows,
  };
  return cached;
}

const SNAP_BOUND_FACTS = new Set([
  "monthlyGrossIncome",
  "grossMonthlyIncome",
  "GrossMonthlyIncome",
  "monthlyNetIncome",
  "netMonthlyIncome",
  "householdSize",
  "ed",
  "resourceCents",
  "snapApplicableResourceLimitCents",
  "snapGrossIncomeLimitCents",
  "snapNetIncomeLimitCents",
  "federalPovertyLevel",
]);

function activeOriginRules(ruleRecords: RuleRecord[]) {
  return ruleRecords.filter(
    (rule) =>
      rule.status === "active" &&
      rule.origin?.repository === "Nash0984/jawnarch",
  );
}

export function buildJawnarchCoverage(
  ruleRecords: RuleRecord[],
  tree: JurisdictionTree = currentJurisdictions(),
) {
  const source = loadSourceCoverage();
  const z3Import = jawnarchAllZ3Axioms();
  const active = activeOriginRules(ruleRecords);
  const installed = ruleRecords.filter(
    (rule) => rule.origin?.repository === "Nash0984/jawnarch",
  );
  const externalActive = ruleRecords.filter(
    (rule) =>
      rule.status === "active" &&
      rule.origin?.repository === "Internal Revenue Service",
  );
  const programLabel = (value: string) =>
    canonicalProgramOf(value).canonicalProgram.toLowerCase();
  const programs = [
    ...new Set([
      ...source.rows
        .map((row) => row.program)
        .filter((value): value is string => !!value),
      ...active.map(
        (rule) => canonicalProgramOf(rule.program).canonicalProgram,
      ),
    ]),
  ].sort((a, b) => a.localeCompare(b));
  const jurisdictions = tree.all().sort((a, b) => a.id.localeCompare(b.id));
  const matrix = programs.flatMap((program) =>
    jurisdictions.map((jurisdiction) => {
      const matching = source.rows.filter(
        (row) =>
          row.program?.toLowerCase() === program.toLowerCase() &&
          row.jurisdiction?.toUpperCase() === jurisdiction.id.toUpperCase(),
      );
      const registryRows = matching.filter(
        (row) => row.family === "registry_z3",
      );
      const activeRows = active.filter(
        (rule) =>
          programLabel(rule.program) === program.toLowerCase() &&
          rule.jurisdiction.toUpperCase() === jurisdiction.id.toUpperCase(),
      );
      const activeExternalRows = externalActive.filter(
        (rule) =>
          programLabel(rule.program) === program.toLowerCase() &&
          rule.jurisdiction.toUpperCase() === jurisdiction.id.toUpperCase(),
      );
      const snapBindable = activeRows.filter(
        (rule) =>
          rule.program.toLowerCase() === "snap" &&
          (rule.inputs ?? [])
            .filter((input) => input.startsWith("fact:"))
            .every((input) => SNAP_BOUND_FACTS.has(input.slice(5))),
      );
      const referencedByProgramTests = new Set(
        active
          .filter(
            (rule) =>
              (rule.kind === "test" || rule.kind === "validation") &&
              rule.unit === "bool",
          )
          .flatMap((rule) =>
            (rule.inputs ?? []).filter((input) => !input.startsWith("fact:")),
          ),
      );
      const programReview = activeRows.filter(
        (rule) =>
          ((rule.kind === "test" || rule.kind === "validation") &&
            rule.unit === "bool") ||
          referencedByProgramTests.has(rule.id),
      );
      const externalReviewRefs = new Set(
        activeExternalRows
          .filter((rule) => rule.kind === "test" && rule.unit === "bool")
          .flatMap((rule) =>
            (rule.inputs ?? []).filter((input) => !input.startsWith("fact:")),
          ),
      );
      const externalProgramReview = activeExternalRows.filter(
        (rule) =>
          (rule.kind === "test" && rule.unit === "bool") ||
          externalReviewRefs.has(rule.id),
      );
      return {
        program,
        jurisdiction: {
          id: jurisdiction.id,
          name: jurisdiction.name,
          type: jurisdiction.type,
        },
        sourceRecords: matching.length,
        distinctSourceVersions: new Set(
          matching.map((row) => row.versionSha256),
        ).size,
        registryRules: registryRows.length,
        registryProposalReady: registryRows.filter((row) => row.ready).length,
        registryProposalBlocked: registryRows.filter(
          (row) => row.ready === false,
        ).length,
        workbookZ3Rows: matching.filter((row) => row.family === "workbook_z3")
          .length,
        workbookZ3ProposalReady: matching.filter(
          (row) => row.family === "workbook_z3" && row.ready,
        ).length,
        workbookZ3ProposalBlocked: matching.filter(
          (row) => row.family === "workbook_z3" && row.ready === false,
        ).length,
        ontologyRows: matching.filter((row) => row.family === "ontology")
          .length,
        workbookOntologyRows: matching.filter(
          (row) => row.family === "workbook_ontology",
        ).length,
        activeRuleVersions: activeRows.length,
        activeExternalRuleVersions: activeExternalRows.length,
        externalRulesNotBound: Math.max(
          0,
          activeExternalRows.length - externalProgramReview.length,
        ),
        boundToSnapCase: snapBindable.length,
        boundToProgramReview: programReview.length,
        externalRulesBoundToProgramReview: externalProgramReview.length,
        workflowStatus:
          activeRows.length === 0
            ? "not_active"
            : programReview.length > 0
              ? snapBindable.length > 0
                ? "snap_worksheet_and_program_review_available"
                : "program_rule_review_available"
              : "active_but_workflow_not_bound",
      };
    }),
  );
  const sourceJurisdictions = new Set(
    source.rows
      .map((row) => row.jurisdiction?.toUpperCase())
      .filter((value): value is string => !!value),
  );
  const outsideQcTree = [...sourceJurisdictions]
    .filter((id) => !tree.has(id))
    .sort(comparePaths);
  return {
    capture: source.capture,
    families: source.families,
    relations: source.relations,
    programs,
    unresolvedProgramLabels: programs.filter((program) =>
      program.startsWith("Unresolved program label:"),
    ),
    unmappedSourceRecords: source.rows.filter((row) => !row.program).length,
    z3Import: {
      registryRuleVersions: z3Import.registryRuleVersions,
      workbookRuleVersions: z3Import.workbookRuleVersions,
      linkedVersionGroups: z3Import.linkedVersionGroups,
      uniquePolicyVersions: z3Import.rules.length,
      proposalReady: z3Import.rules.filter((rule) => rule.proposal.available)
        .length,
      proposalBlocked: z3Import.rules.filter((rule) => !rule.proposal.available)
        .length,
    },
    jurisdictionCount: jurisdictions.length,
    matrix,
    outsideQcTree: outsideQcTree.map((id) => ({
      id,
      sourceRecords: source.rows.filter(
        (row) => row.jurisdiction?.toUpperCase() === id,
      ).length,
    })),
    activeRuleVersions: active.length,
    installedRuleVersions: installed.length,
    draftRuleVersions: installed.filter((rule) => rule.status === "draft")
      .length,
  };
}
