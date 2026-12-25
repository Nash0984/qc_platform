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
import {
  canonicalJson,
  canonicalProgramOf,
  parseJsonBytes,
} from "./inventory.js";
import {
  currentJurisdictions,
  type JurisdictionTree,
} from "./jurisdictions.js";
import {
  capturedRuleVersionHash,
  jawnarchCapturedAxioms,
  type JawnarchCapturedRule,
} from "./jawnarch_capture.js";
import { jawnarchWorkbookZ3Axioms } from "./jawnarch_workbook_capture.js";
import { jawnarchAllZ3Axioms } from "./jawnarch_all_z3.js";
import { readRuleFiles } from "./store.js";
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

const NO_SOURCE_ROWS = {
  sourceRecords: 0,
  distinctSourceVersions: 0,
  registryRules: 0,
  registryProposalReady: 0,
  registryProposalBlocked: 0,
  workbookZ3Rows: 0,
  workbookZ3ProposalReady: 0,
  workbookZ3ProposalBlocked: 0,
  ontologyRows: 0,
  workbookOntologyRows: 0,
};

/** The coverage counts that come from source files alone. They hold for one jurisdiction tree, so a container image can store them. */
export interface SourceCoverage {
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
  programs: string[];
  unmappedSourceRecords: number;
  /** Source records by jurisdiction code. */
  jurisdictions: Record<string, number>;
  /** Counts by `cellKey`. A pair with no source record has no entry. */
  cells: Record<string, typeof NO_SOURCE_ROWS>;
  z3Import: {
    registryRuleVersions: number;
    workbookRuleVersions: number;
    linkedVersionGroups: number;
    uniquePolicyVersions: number;
    proposalReady: number;
    proposalBlocked: number;
  };
}

const cellKey = (program: string, jurisdiction: string) =>
  `${program.toLowerCase()}|${jurisdiction.toUpperCase()}`;

let cachedRoot: string | undefined;
let cachedTree: JurisdictionTree | undefined;
let cached: SourceCoverage | undefined;

function countRows(rows: CapturedSourceRow[]): typeof NO_SOURCE_ROWS {
  const count = (family: CapturedSourceRow["family"], ready?: boolean) =>
    rows.filter(
      (row) =>
        row.family === family && (ready === undefined || row.ready === ready),
    ).length;
  return {
    sourceRecords: rows.length,
    distinctSourceVersions: new Set(rows.map((row) => row.versionSha256)).size,
    registryRules: count("registry_z3"),
    registryProposalReady: count("registry_z3", true),
    registryProposalBlocked: count("registry_z3", false),
    workbookZ3Rows: count("workbook_z3"),
    workbookZ3ProposalReady: count("workbook_z3", true),
    workbookZ3ProposalBlocked: count("workbook_z3", false),
    ontologyRows: count("ontology"),
    workbookOntologyRows: count("workbook_ontology"),
  };
}

function readSourceSet(relativePath: string) {
  const raw = parseJsonBytes(readFileSync(referenceDataPath(relativePath)));
  const parsed = sourceSetSchema.safeParse(raw);
  if (!parsed.success)
    throw new Error(
      `The captured source set at ${relativePath} is invalid: ${parsed.error.issues
        .map((issue) => issue.path.join(".") || "root")
        .join(", ")}`,
    );
  return parsed.data;
}

/** The four totals of the source file list. The list itself is 13 MB, so it is dropped when this returns. */
function readCaptureCounts() {
  const files = JSON.parse(
    readFileSync(
      referenceDataPath(
        "research/rules-mining/jawnarch-axioms/source-occurrences.json",
      ),
      "utf8",
    ),
  ) as Record<string, unknown>;
  return {
    branchCount: Number(files.branchCount ?? 0),
    revisionCount: Number(files.revisionCount ?? 0),
    sourceFileOccurrences: Number(files.occurrenceCount ?? 0),
    distinctSourceFileBodies: Number(files.distinctBodyCount ?? 0),
  };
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

/** Counts the source records. Whether a rule is ready to propose depends on the jurisdictions the application uses. */
export function loadSourceCoverage(): SourceCoverage {
  if (
    cached &&
    cachedRoot === referenceDataRoot() &&
    cachedTree === currentJurisdictions()
  )
    return cached;
  // The registry and the Z3 workbook are 35 MB together. Their prepared rules are already in memory with each source record, so neither file is read again here.
  const registry = jawnarchCapturedAxioms();
  const workbookZ3 = jawnarchWorkbookZ3Axioms();
  const captureCounts = readCaptureCounts();
  const ontology = readSourceSet(
    "research/rules-mining/jawnarch-axioms/ontology-rules.json",
  );
  const workbookOntology = readSourceSet(
    "research/rules-mining/jawnarch-axioms/workbook-ontology-axioms-ae6da139aef0.json",
  );
  const readiness = new Map<string, boolean>();
  const z3Import = jawnarchAllZ3Axioms();
  for (const rule of z3Import.rules) {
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
  const z3Row = (
    family: "registry_z3" | "workbook_z3",
    rule: JawnarchCapturedRule,
  ): CapturedSourceRow => {
    const payload = JSON.parse(rule.sourceRecordJson ?? "{}") as Record<
      string,
      unknown
    >;
    const code = text(payload.programCode);
    const jurisdiction = text(payload.jurisdictionCode);
    return {
      family,
      sourceKey: rule.sourceKey,
      id: text(payload.id),
      program: code ? canonicalProgramOf(code).canonicalProgram : null,
      sourceProgram: code,
      jurisdiction: jurisdiction?.toUpperCase() ?? null,
      sourceJurisdiction: jurisdiction,
      effectiveFrom: date(payload.effectiveDate),
      effectiveTo: date(payload.expirationDate),
      logic: text(payload.z3Logic),
      versionSha256: rule.versionSha256,
      ready: readiness.get(rule.versionSha256) ?? false,
    };
  };
  const registryRows = registry.rules.map((rule) => z3Row("registry_z3", rule));
  const z3Rows = workbookZ3.map((rule) => z3Row("workbook_z3", rule));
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
      records: captureCounts.sourceFileOccurrences,
      occurrences: captureCounts.sourceFileOccurrences,
    },
    {
      id: "registry_z3" as const,
      records: registry.rules.length,
      occurrences: registry.ruleOccurrences,
    },
    {
      id: "workbook_z3" as const,
      records: workbookZ3.length,
      occurrences: workbookZ3.reduce(
        (count, rule) => count + rule.sourceOccurrenceCount,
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
  const cells = new Map<string, CapturedSourceRow[]>();
  const jurisdictions = new Map<string, number>();
  for (const row of rows) {
    if (!row.jurisdiction) continue;
    const jurisdiction = row.jurisdiction.toUpperCase();
    jurisdictions.set(jurisdiction, (jurisdictions.get(jurisdiction) ?? 0) + 1);
    if (!row.program) continue;
    const key = cellKey(row.program, jurisdiction);
    const cell = cells.get(key);
    if (cell) cell.push(row);
    else cells.set(key, [row]);
  }
  cachedRoot = referenceDataRoot();
  cachedTree = currentJurisdictions();
  cached = {
    capture: captureCounts,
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
    programs: [
      ...new Set(rows.flatMap((row) => (row.program ? [row.program] : []))),
    ],
    unmappedSourceRecords: rows.filter((row) => !row.program).length,
    jurisdictions: Object.fromEntries(jurisdictions),
    cells: Object.fromEntries(
      [...cells].map(([key, cell]) => [key, countRows(cell)]),
    ),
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
  source: SourceCoverage = loadSourceCoverage(),
) {
  const active = activeOriginRules(ruleRecords);
  const installed = ruleRecords.filter(
    (rule) => rule.origin?.repository === "Nash0984/jawnarch",
  );
  const externalActive = ruleRecords.filter(
    (rule) =>
      rule.status === "active" &&
      rule.origin?.repository === "Internal Revenue Service",
  );
  const byCell = (rules: RuleRecord[]) => {
    const found = new Map<string, RuleRecord[]>();
    for (const rule of rules) {
      const key = cellKey(
        canonicalProgramOf(rule.program).canonicalProgram,
        rule.jurisdiction,
      );
      const cell = found.get(key);
      if (cell) cell.push(rule);
      else found.set(key, [rule]);
    }
    return found;
  };
  const activeByCell = byCell(active);
  const externalByCell = byCell(externalActive);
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
  const programs = [
    ...new Set([
      ...source.programs,
      ...active.map(
        (rule) => canonicalProgramOf(rule.program).canonicalProgram,
      ),
    ]),
  ].sort((a, b) => a.localeCompare(b));
  const jurisdictions = tree.all().sort((a, b) => a.id.localeCompare(b.id));
  const matrix = programs.flatMap((program) =>
    jurisdictions.map((jurisdiction) => {
      const key = cellKey(program, jurisdiction.id);
      const activeRows = activeByCell.get(key) ?? [];
      const activeExternalRows = externalByCell.get(key) ?? [];
      const snapBindable = activeRows.filter(
        (rule) =>
          rule.program.toLowerCase() === "snap" &&
          (rule.inputs ?? [])
            .filter((input) => input.startsWith("fact:"))
            .every((input) => SNAP_BOUND_FACTS.has(input.slice(5))),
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
        ...(source.cells[key] ?? NO_SOURCE_ROWS),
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
  const outsideQcTree = Object.keys(source.jurisdictions)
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
    unmappedSourceRecords: source.unmappedSourceRecords,
    z3Import: source.z3Import,
    jurisdictionCount: jurisdictions.length,
    matrix,
    outsideQcTree: outsideQcTree.map((id) => ({
      id,
      sourceRecords: source.jurisdictions[id],
    })),
    activeRuleVersions: active.length,
    installedRuleVersions: installed.length,
    draftRuleVersions: installed.filter((rule) => rule.status === "draft")
      .length,
  };
}
