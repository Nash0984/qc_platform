// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads the captured jawnarch registry as untrusted JSON and projects each
 * source body through the existing captured-rule adapter.
 * @module rules/jawnarch_capture
 * @remarks
 * Data handled: captured public policy JSON, hashes, and source occurrences.
 * Access: internal source reader; activation requires the governed rule-change path.
 * Source records are data only. This module never evaluates source code or
 * writes rule records; approved proposals still use RuleChangeService.
 */
import {
  referenceDataPath,
  referenceDataRoot,
} from "../reference_data_storage/reference_data_location.js";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import {
  inspectCapturedZ3Rule,
  prepareCapturedZ3RuleProposal,
  type CapturedZ3RuleProposal,
} from "./captured_z3.js";
import {
  canonicalJson,
  canonicalProgramOf,
  parseJsonBytes,
  sharedName,
  type CapturedRuleSourceDetail,
} from "./inventory.js";
import { currentJurisdictions } from "./jurisdictions.js";
import type {
  RuleRecord,
  RuleSourceCopy,
  RuleSourceOccurrence,
} from "./types.js";

const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const revision = z.string().regex(/^[a-f0-9]{40,64}$/);

const sourceOccurrenceSchema = z
  .object({
    sourceKey: z.string().min(1).max(300),
    sourceId: z.string().min(1).max(300),
    sourcePath: z.string().min(1).max(1000),
    exportName: z.string().min(1).max(200),
    revision,
    branches: z.array(z.string().min(1).max(200)).max(100),
    sourceBodySha256: sha256,
    sourceRegistryBodySha256: sha256,
    sourceNormalization: z.unknown().nullable().optional(),
    recordSha256: sha256,
  })
  .strict();

const rowSchema = z
  .object({
    sourceKey: z.string().min(1).max(300),
    sourceId: z.string().min(1).max(300),
    sourcePath: z.string().min(1).max(1000),
    exportName: z.string().min(1).max(200),
    ownerProduct: z.string().min(1).max(200),
    representation: z.string().min(1).max(40),
    sourcePayloadSha256: sha256,
    payload: z.record(z.string(), z.unknown()),
    recordSha256: sha256,
    sourceOccurrences: z.array(sourceOccurrenceSchema).max(100),
  })
  .strict();

const registrySchema = z
  .object({
    schemaVersion: z.number().int(),
    sourceRepository: z.literal("Nash0984/jawnarch"),
    branchCount: z.number().int().nonnegative(),
    revisionCount: z.number().int().nonnegative(),
    ruleOccurrences: z.number().int().nonnegative(),
    rules: z.array(rowSchema),
  })
  .passthrough();

export interface JawnarchCapturedRule {
  captureId: string;
  sourceKey: string;
  ruleId: string | null;
  program: string | null;
  canonicalProgram: string | null;
  jurisdiction: string | null;
  canonicalJurisdiction: string | null;
  title: string | null;
  contentSha256: string;
  versionSha256: string;
  sourceOccurrenceCount: number;
  sourceFamily?: "registry_z3" | "workbook_z3" | "registry_and_workbook_z3";
  sourcePayloadSha256?: string;
  captureSourceRecordSha256?: string;
  sourceRecordJson?: string;
  sourceOccurrences?: RuleSourceOccurrence[];
  sourceRecordCopies?: RuleSourceCopy[];
  proposal:
    | { available: true; record: RuleRecord }
    | { available: false; reason: string };
}

let captured:
  | {
      branchCount: number;
      revisionCount: number;
      ruleOccurrences: number;
      rules: JawnarchCapturedRule[];
    }
  | undefined;
let capturedTree: ReturnType<typeof currentJurisdictions> | undefined;
let capturedRoot: string | undefined;

export function capturedPayloadHash(payload: Record<string, unknown>): string {
  return createHash("sha256").update(canonicalJson(payload)).digest("hex");
}

function dateIdentity(value: unknown): unknown {
  if (typeof value !== "string" || !value.trim()) return value ?? null;
  const raw = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  if (/^\d{4}-\d{2}-\d{2}T/.test(raw) && Number.isFinite(Date.parse(raw)))
    return new Date(raw).toISOString().slice(0, 10);
  return raw;
}

/** Hashes only rule-version fields shared by the registry and Z3 workbook. */
export function capturedRuleVersionHash(
  payload: Record<string, unknown>,
): string {
  const normalized = {
    id: payload.id ?? null,
    jurisdictionCode:
      typeof payload.jurisdictionCode === "string"
        ? payload.jurisdictionCode.trim().toUpperCase()
        : null,
    programCode:
      typeof payload.programCode === "string"
        ? payload.programCode.trim().toLowerCase()
        : null,
    effectiveDate: dateIdentity(payload.effectiveDate),
    expirationDate: dateIdentity(payload.expirationDate),
    ruleName: payload.ruleName ?? null,
    description: payload.description ?? null,
    eligibilityDomain: payload.eligibilityDomain ?? null,
    ruleType: payload.ruleType ?? null,
    statutoryCitation: payload.statutoryCitation ?? null,
    z3Logic: payload.z3Logic ?? null,
  };
  return createHash("sha256").update(canonicalJson(normalized)).digest("hex");
}

function sourceDetail(
  row: z.infer<typeof rowSchema>,
  index: number,
  sourceOccurrences: RuleSourceOccurrence[],
): CapturedRuleSourceDetail {
  const contentSha256 = capturedPayloadHash(row.payload);
  const policyVersionSha256 = capturedRuleVersionHash(row.payload);
  const occurrenceId = createHash("sha256")
    .update(`${row.sourceKey}|${policyVersionSha256}`)
    .digest("hex");
  const jsonPointer = `/rules/${index}/payload`;
  return {
    occurrenceId,
    sourceId: row.sourceKey,
    locator: `${row.sourcePath}#${row.exportName}`,
    sourceSha256: null,
    jsonPointer,
    capturedValueJsonPointer: `/rules/${index}`,
    contentSha256,
    policyVersionSha256,
    capturedValueSha256: contentSha256,
    capturedValueIsSourceRecord: false,
    policyPayloadIsCapturedValue: true,
    sourceDocumentMetadata: {
      repository: "Nash0984/jawnarch",
      ownerProduct: row.ownerProduct,
      sourceId: row.sourceId,
      sourcePath: row.sourcePath,
      exportName: row.exportName,
      captureSourceRecordSha256: row.recordSha256,
      sourcePayloadSha256: row.sourcePayloadSha256,
      qcComputedSourcePayloadSha256: contentSha256,
      sourceOccurrences,
    },
    captureSourceRecordSha256: row.recordSha256,
    sourcePayloadSha256: contentSha256,
    sourceOccurrences,
    sourceRecord: row,
    capturedValue: row.payload,
    policyPayload: row.payload,
    citationFields: [],
    logicFields: [],
  };
}

function load(): NonNullable<typeof captured> {
  if (
    captured &&
    capturedTree === currentJurisdictions() &&
    capturedRoot === referenceDataRoot()
  )
    return captured;
  const raw = parseJsonBytes(
    readFileSync(
      referenceDataPath(
        "research/rules-mining/jawnarch-axioms/registry-rules.json",
      ),
    ),
  );
  const parsed = registrySchema.safeParse(raw);
  if (!parsed.success)
    throw new Error(
      `The captured jawnarch registry is invalid: ${parsed.error.issues
        .map((issue) => issue.path.join(".") || "root")
        .join(", ")}`,
    );

  const rules = parsed.data.rules.map((row, index) => {
    const sourceOccurrences: RuleSourceOccurrence[] = row.sourceOccurrences.map(
      (occurrence) => ({
        sourceKey: sharedName(occurrence.sourceKey),
        sourceId: sharedName(occurrence.sourceId),
        sourcePath: sharedName(occurrence.sourcePath),
        exportName: sharedName(occurrence.exportName),
        revision: sharedName(occurrence.revision),
        branches: occurrence.branches.map(sharedName),
        sourceBodySha256: sharedName(occurrence.sourceBodySha256),
        sourceRegistryBodySha256: sharedName(
          occurrence.sourceRegistryBodySha256,
        ),
        recordSha256: sharedName(occurrence.recordSha256),
      }),
    );
    const detail = sourceDetail(row, index, sourceOccurrences);
    const contentSha256 = detail.contentSha256;
    const ruleId = typeof row.payload.id === "string" ? row.payload.id : null;
    const program =
      typeof row.payload.programCode === "string"
        ? row.payload.programCode
        : null;
    let canonicalProgram = program
      ? canonicalProgramOf(program).canonicalProgram
      : null;
    const jurisdiction =
      typeof row.payload.jurisdictionCode === "string"
        ? row.payload.jurisdictionCode
        : null;
    const jurisdictionCode = jurisdiction?.toUpperCase();
    const canonicalJurisdiction =
      jurisdictionCode && currentJurisdictions().has(jurisdictionCode)
        ? jurisdictionCode
        : null;
    const title =
      typeof row.payload.ruleName === "string" ? row.payload.ruleName : null;
    let proposal: JawnarchCapturedRule["proposal"];
    try {
      inspectCapturedZ3Rule(detail);
      const prepared: CapturedZ3RuleProposal =
        prepareCapturedZ3RuleProposal(detail);
      canonicalProgram = prepared.programMapping.canonicalProgram;
      proposal = prepared.available
        ? { available: true, record: prepared.record }
        : { available: false, reason: prepared.reason };
    } catch (error) {
      proposal = {
        available: false,
        reason:
          error instanceof Error
            ? error.message
            : "The captured source could not be parsed.",
      };
    }
    return {
      captureId: detail.occurrenceId,
      sourceKey: row.sourceKey,
      ruleId,
      program,
      canonicalProgram,
      jurisdiction,
      canonicalJurisdiction,
      title,
      contentSha256,
      versionSha256: detail.policyVersionSha256 ?? contentSha256,
      sourceOccurrenceCount: sourceOccurrences.length,
      sourceFamily: "registry_z3" as const,
      sourcePayloadSha256: detail.sourcePayloadSha256,
      captureSourceRecordSha256: row.recordSha256,
      sourceRecordJson: JSON.stringify(row.payload),
      sourceOccurrences,
      proposal,
    };
  });

  captured = {
    branchCount: parsed.data.branchCount,
    revisionCount: parsed.data.revisionCount,
    ruleOccurrences: parsed.data.ruleOccurrences,
    rules,
  };
  capturedTree = currentJurisdictions();
  capturedRoot = referenceDataRoot();
  return captured;
}

/** The complete captured registry, including explicit unsupported entries. */
export function jawnarchCapturedAxioms() {
  return load();
}

/** Gets a prepared source version by its stable, content-specific capture ID. */
export function jawnarchCapturedAxiom(captureId: string) {
  return load().rules.find((rule) => rule.captureId === captureId) ?? null;
}
