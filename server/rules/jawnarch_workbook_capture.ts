// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads the captured Z3 workbook as JSON data through the existing rule adapter.
 * @module rules/jawnarch_workbook_capture
 * @remarks
 * Data handled: captured public workbook policy rows and their source provenance.
 * Access: internal read-only source adapter; does not install or approve rules.
 * Workbook rows remain separate source versions unless their normalized rule
 * version hash matches a registry rule exactly.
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
  canonicalProgramOf,
  parseJsonBytes,
  sharedName,
  type CapturedRuleSourceDetail,
} from "./inventory.js";
import { currentJurisdictions } from "./jurisdictions.js";
import {
  capturedPayloadHash,
  capturedRuleVersionHash,
  type JawnarchCapturedRule,
} from "./jawnarch_capture.js";
import type { RuleSourceOccurrence } from "./types.js";

const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const sourcePointer = z.union([
  z.string().min(1).max(1000),
  z
    .object({
      sheet: z.string().min(1).max(200),
      row: z.number().int().positive(),
    })
    .strict(),
]);

const occurrenceSchema = z
  .object({
    repository: z.literal("Nash0984/jawnarch"),
    sourceId: z.string().min(1).max(300),
    sourcePath: z.string().min(1).max(1000),
    sourceBodySha256: sha256,
    sourcePointer,
    branches: z.array(z.string().min(1).max(200)).max(100),
    revisions: z.array(z.string().regex(/^[a-f0-9]{40,64}$/)).max(100),
    recordSha256: sha256,
  })
  .passthrough();

const rowSchema = z
  .object({
    sourceKey: z.string().min(1).max(300),
    sourceId: z.string().min(1).max(300),
    sourcePath: z.string().min(1).max(1000),
    sourceDigest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
    sourceOccurrences: z.array(occurrenceSchema).max(100),
    sourceCells: z.array(z.unknown()).max(1000),
    payload: z.record(z.string(), z.unknown()),
    sourcePayload: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

const workbookSchema = z
  .object({
    schemaVersion: z.number().int(),
    sourceRepository: z.literal("Nash0984/jawnarch"),
    branchCapture: z.unknown(),
    sourceCapture: z.unknown(),
    sourcePath: z.string().min(1),
    sourceBodySha256: sha256,
    branches: z.array(z.string().min(1)).max(100),
    revisions: z.array(z.string().regex(/^[a-f0-9]{40,64}$/)).max(100),
    sheet: z.literal("Rules (Z3 Axioms)"),
    rules: z.array(rowSchema),
  })
  .passthrough();

let cached: JawnarchCapturedRule[] | undefined;
let cachedTree: ReturnType<typeof currentJurisdictions> | undefined;
let cachedRoot: string | undefined;

function detailFor(
  row: z.infer<typeof rowSchema>,
  index: number,
  occurrences: RuleSourceOccurrence[],
  payload: Record<string, unknown>,
): CapturedRuleSourceDetail {
  const contentSha256 = capturedPayloadHash(payload);
  const policyVersionSha256 = capturedRuleVersionHash(payload);
  const occurrenceId = createHash("sha256")
    .update(`${row.sourceKey}|${policyVersionSha256}`)
    .digest("hex");
  const pointer = row.sourceOccurrences[0]?.sourcePointer;
  const pointerLabel =
    typeof pointer === "string"
      ? pointer
      : pointer
        ? `${pointer.sheet} row ${pointer.row}`
        : "workbook";
  const sourceRecord = {
    ...row,
    representation: "z3",
  };
  return {
    occurrenceId,
    sourceId: row.sourceKey,
    locator: `${row.sourcePath}#${pointerLabel}`,
    sourceSha256: row.sourceOccurrences[0]?.sourceBodySha256 ?? null,
    jsonPointer: `/rules/${index}/payload`,
    capturedValueJsonPointer: `/rules/${index}`,
    contentSha256,
    policyVersionSha256,
    capturedValueSha256: contentSha256,
    capturedValueIsSourceRecord: false,
    policyPayloadIsCapturedValue: true,
    sourceDocumentMetadata: {
      repository: "Nash0984/jawnarch",
      sourceFamily: "workbook_z3",
      sourceId: row.sourceId,
      sourcePath: row.sourcePath,
      sourcePointer: pointer ?? null,
      sourceCells: row.sourceCells,
      captureSourceRecordSha256: row.sourceDigest.slice("sha256:".length),
      sourceOccurrences: occurrences,
    },
    captureSourceRecordSha256: row.sourceDigest.slice("sha256:".length),
    sourcePayloadSha256: contentSha256,
    sourceOccurrences: occurrences,
    sourceRecord: sourceRecord,
    capturedValue: payload,
    policyPayload: payload,
    citationFields: [],
    logicFields: [],
  };
}

function load(): JawnarchCapturedRule[] {
  if (
    cached &&
    cachedTree === currentJurisdictions() &&
    cachedRoot === referenceDataRoot()
  )
    return cached;
  const raw = parseJsonBytes(
    readFileSync(
      referenceDataPath(
        "research/rules-mining/jawnarch-axioms/workbook-z3-axioms-ae6da139aef0.json",
      ),
    ),
  );
  const parsed = workbookSchema.safeParse(raw);
  if (!parsed.success)
    throw new Error(
      `The captured jawnarch Z3 workbook is invalid: ${parsed.error.issues
        .map((issue) => issue.path.join(".") || "root")
        .join(", ")}`,
    );
  cached = parsed.data.rules.map((row, index) => {
    const occurrences: RuleSourceOccurrence[] = row.sourceOccurrences.map(
      (occurrence) => ({
        sourceKey: row.sourceKey,
        sourceId: occurrence.sourceId,
        sourcePath: occurrence.sourcePath,
        sourcePointer: occurrence.sourcePointer,
        revisions: occurrence.revisions.map(sharedName),
        branches: occurrence.branches.map(sharedName),
        sourceBodySha256: sharedName(occurrence.sourceBodySha256),
        recordSha256: occurrence.recordSha256,
      }),
    );
    const detail = detailFor(row, index, occurrences, row.payload);
    const sourceProgram =
      typeof row.payload.programCode === "string"
        ? row.payload.programCode
        : null;
    const sourceJurisdiction =
      typeof row.payload.jurisdictionCode === "string"
        ? row.payload.jurisdictionCode
        : null;
    const jurisdictionCode = sourceJurisdiction?.toUpperCase();
    const title =
      typeof row.payload.ruleName === "string" ? row.payload.ruleName : null;
    let canonicalProgram = sourceProgram
      ? canonicalProgramOf(sourceProgram).canonicalProgram
      : null;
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
            : "The captured workbook rule could not be parsed.",
      };
    }
    return {
      captureId: detail.occurrenceId,
      sourceKey: row.sourceKey,
      ruleId: typeof row.payload.id === "string" ? row.payload.id : null,
      program: sourceProgram,
      canonicalProgram,
      jurisdiction: sourceJurisdiction,
      canonicalJurisdiction:
        jurisdictionCode && currentJurisdictions().has(jurisdictionCode)
          ? jurisdictionCode
          : null,
      title,
      contentSha256: detail.contentSha256,
      versionSha256: detail.policyVersionSha256 ?? detail.contentSha256,
      sourceOccurrenceCount: occurrences.length,
      sourceFamily: "workbook_z3",
      sourcePayloadSha256: detail.sourcePayloadSha256,
      captureSourceRecordSha256: detail.captureSourceRecordSha256,
      sourceRecordJson: JSON.stringify(row.payload),
      sourceOccurrences: occurrences,
      proposal,
    };
  });
  cachedTree = currentJurisdictions();
  cachedRoot = referenceDataRoot();
  return cached;
}

/** All captured workbook Z3 rows, with unsupported rows retained explicitly. */
export function jawnarchWorkbookZ3Axioms() {
  return load();
}
