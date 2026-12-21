// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Applies source-hash-bound policy corrections without changing captured evidence.
 * @module rules/captured_rule_resolutions
 * @remarks
 * Data handled: public rule data and exact capture lineage; no case facts.
 * Access: preparation only; installation uses the existing governed rule path.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { prepareCapturedZ3RuleProposal } from "./captured_z3.js";
import {
  capturedPayloadHash,
  capturedRuleVersionHash,
  type JawnarchCapturedRule,
} from "./jawnarch_capture.js";
import { canonicalJson } from "./inventory.js";
import type { CapturedRuleSourceDetail } from "./inventory.js";
import type { Expr } from "./types.js";
import { reads } from "./expr.js";
import { governingProblems, GOVERNING_ROLES } from "./governing.js";
import { currentJurisdictions } from "./jurisdictions.js";

const resolutionSchema = z
  .object({
    sourceReview: z
      .object({
        checkedAt: z.iso.date(),
        checkedBy: z.string().min(1).max(200),
      })
      .strict(),
    resolutions: z.array(
      z
        .object({
          sourceVersionSha256: z.string().regex(/^[a-f0-9]{64}$/),
          replacesRuleId: z
            .string()
            .regex(/^[a-z][a-z0-9_.]{2,100}$/)
            .optional(),
          relatedSourceVersions: z
            .array(z.string().regex(/^[a-f0-9]{64}$/))
            .max(100),
          sourceReview: z
            .object({
              checkedAt: z.iso.date(),
              checkedBy: z.string().min(1).max(200),
            })
            .strict()
            .optional(),
          kind: z.enum(["test", "computation", "validation"]),
          documentType: z.string().min(1).max(40),
          governingRole: z.enum(GOVERNING_ROLES),
          supportingSources: z
            .array(
              z
                .object({
                  id: z.string().min(1).max(200),
                  documentType: z.string().min(1).max(40),
                  citation: z.string().min(1).max(500),
                  url: z.url().startsWith("https://"),
                  role: z.enum(GOVERNING_ROLES),
                  roleExplanation: z.string().min(1).max(1000),
                })
                .strict(),
            )
            .default([]),
          reason: z.string().min(12).max(2000),
          effectiveDate: z.iso.date().optional(),
          expirationDate: z.iso.date().nullable().optional(),
          payload: z.record(z.string(), z.unknown()).optional(),
          references: z.record(z.string(), z.string()).optional(),
          source: z
            .object({
              citation: z.string().min(1).max(500),
              url: z.url().startsWith("https://"),
              snippet: z.string().min(1).max(10000),
              tier: z.literal(0),
            })
            .strict(),
        })
        .strict()
        .refine(
          (item) => Boolean(item.payload) !== Boolean(item.effectiveDate),
          "Each policy resolution must provide either a replacement payload or a source-verified effectiveDate.",
        ),
    ),
  })
  .strict();

/** Resolves only explicitly reviewed hashes; unknown versions remain unchanged. */
export function resolveCapturedRules(
  rules: JawnarchCapturedRule[],
): JawnarchCapturedRule[] {
  const data = resolutionSchema.parse(
    JSON.parse(
      readFileSync(
        new URL(
          "../../settings/captured-rule-resolutions.json",
          import.meta.url,
        ),
        "utf8",
      ),
    ),
  );
  const byVersion = new Map(rules.map((rule) => [rule.versionSha256, rule]));
  const resolved = new Map<string, JawnarchCapturedRule>();
  for (const resolution of data.resolutions) {
    const original = byVersion.get(resolution.sourceVersionSha256);
    if (!original?.sourceRecordJson || !original.sourcePayloadSha256)
      throw new Error(
        `Policy resolution has no exact captured source: ${resolution.sourceVersionSha256}`,
      );
    const originalCapturedPayload = JSON.parse(
      original.sourceRecordJson,
    ) as Record<string, unknown>;
    const textField = (value: unknown): string =>
      typeof value === "string" ? value : "";
    const payload: Record<string, unknown> = resolution.payload ?? {
      ...originalCapturedPayload,
      effectiveDate: resolution.effectiveDate,
      ...(resolution.expirationDate !== undefined
        ? { expirationDate: resolution.expirationDate }
        : {}),
    };
    const expectedRuleId = resolution.replacesRuleId ?? textField(payload.id);
    const expectedJurisdiction = (
      textField(payload.jurisdictionCode) ||
      (original.jurisdiction ?? "")
    ).toUpperCase();
    const expectedProgram = (
      textField(payload.programCode) ||
      (original.program ?? "")
    ).toLowerCase();
    const versions = [
      resolution.sourceVersionSha256,
      ...resolution.relatedSourceVersions,
    ];
    const originals = versions.map((version) => {
      if (resolved.has(version))
        throw new Error(
          "A captured source version has more than one policy resolution.",
        );
      const source = byVersion.get(version);
      if (!source?.sourceRecordJson || !source.sourcePayloadSha256)
        throw new Error(
          `Policy resolution has no exact captured source: ${version}`,
        );
      const capturedPayload = JSON.parse(source.sourceRecordJson) as Record<
        string,
        unknown
      >;
      if (
        capturedPayloadHash(capturedPayload) !== source.sourcePayloadSha256 ||
        capturedRuleVersionHash(capturedPayload) !== version
      )
        throw new Error(`Policy resolution source bytes changed: ${version}`);
      const isRelatedCopy = version !== resolution.sourceVersionSha256;
      const sourceJurisdiction = source.jurisdiction;
      const sourceProgram = source.program;
      if (
        expectedRuleId !== source.ruleId ||
        (sourceJurisdiction !== null &&
          sourceJurisdiction !== undefined &&
          expectedJurisdiction !== sourceJurisdiction.toUpperCase()) ||
        (!isRelatedCopy &&
          (sourceJurisdiction === null || sourceJurisdiction === undefined)) ||
        (sourceProgram !== null &&
          sourceProgram !== undefined &&
          expectedProgram !== sourceProgram.toLowerCase()) ||
        (!isRelatedCopy &&
          (sourceProgram === null || sourceProgram === undefined))
      )
        throw new Error(
          "A policy resolution cannot silently change its source rule, program or jurisdiction.",
        );
      if (!resolution.payload && isRelatedCopy) {
        const primaryLogic = (
          textField(originalCapturedPayload.z3Logic) ||
          textField(originalCapturedPayload.z3_logic) ||
          textField(originalCapturedPayload.logic)
        ).trim();
        const relatedLogic = (
          textField(capturedPayload.z3Logic) ||
          textField(capturedPayload.z3_logic) ||
          textField(capturedPayload.logic)
        ).trim();
        if (primaryLogic !== relatedLogic)
          throw new Error(
            `An effectiveDate-only resolution cannot overwrite differing Z3 logic on related source version ${version}; provide an explicit reviewed payload.`,
          );
      }
      return source;
    });
    const sourceReview = resolution.sourceReview ?? data.sourceReview;
    const jurisdiction = expectedJurisdiction;
    if (!currentJurisdictions().has(jurisdiction)) {
      for (const source of originals)
        resolved.set(source.versionSha256, {
          ...source,
          proposal: {
            available: false,
            reason: `The reviewed source needs jurisdiction "${jurisdiction}" in the installed jurisdiction tree before it can be proposed.`,
          },
        });
      continue;
    }
    const occurrences = [
      ...new Map(
        originals
          .flatMap((source) => source.sourceOccurrences ?? [])
          .map((occurrence) => [canonicalJson(occurrence), occurrence]),
      ).values(),
    ];
    const copies = [
      ...originals.flatMap((source) => source.sourceRecordCopies ?? []),
      ...originals
        .filter((source) => source !== original)
        .map((source) => ({
          family:
            source.sourceFamily === "workbook_z3"
              ? ("workbook_z3" as const)
              : ("registry_z3" as const),
          sourceKey: source.sourceKey,
          sourceId: source.sourceOccurrences?.[0]?.sourceId ?? source.sourceKey,
          sourcePath:
            source.sourceOccurrences?.[0]?.sourcePath ?? source.sourceKey,
          sourcePayloadSha256: source.sourcePayloadSha256!,
          captureRecordSha256: source.captureSourceRecordSha256!,
          payloadJson: source.sourceRecordJson!,
        })),
    ];
    const detail: CapturedRuleSourceDetail = {
      occurrenceId: original.captureId,
      sourceId: original.sourceKey,
      locator:
        original.sourceOccurrences?.[0]?.sourcePath ?? original.sourceKey,
      sourceSha256: original.sourceOccurrences?.[0]?.sourceBodySha256 ?? null,
      jsonPointer: "/payload",
      capturedValueJsonPointer: "",
      contentSha256: original.contentSha256,
      policyVersionSha256: createHash("sha256")
        .update(canonicalJson(resolution))
        .digest("hex"),
      capturedValueSha256: original.contentSha256,
      capturedValueIsSourceRecord: false,
      policyPayloadIsCapturedValue: true,
      sourceDocumentMetadata: {},
      sourceRecord: { representation: "z3" },
      capturedValue: payload,
      policyPayload: payload,
      citationFields: [],
      logicFields: [],
      captureSourceRecordSha256: original.captureSourceRecordSha256,
      sourcePayloadSha256: original.sourcePayloadSha256,
      sourceOccurrences: occurrences,
      sourceRecordCopies: copies,
    };
    const prepared = prepareCapturedZ3RuleProposal(detail);
    if (!prepared.available)
      throw new Error(`Invalid policy resolution: ${prepared.reason}`);
    const references = resolution.references ?? {};
    const replaceReferences = (value: Expr): Expr => {
      if (typeof value !== "object" || value === null) return value;
      if ("fact" in value && Object.hasOwn(references, value.fact))
        return { ref: references[value.fact] };
      if ("op" in value && "args" in value)
        return { ...value, args: value.args.map(replaceReferences) } as Expr;
      return value;
    };
    const expr = replaceReferences(prepared.record.expr!);
    const dependencies = reads(expr);
    for (const name of Object.keys(references))
      if (!prepared.record.inputs?.includes(`fact:${name}`))
        throw new Error(`Policy resolution names an unread reference: ${name}`);
    const governing = [
      {
        identity: resolution.sourceVersionSha256,
        citation: resolution.source.citation,
        documentType: resolution.documentType,
        url: resolution.source.url,
        readOnline: true,
        retrievedAt: sourceReview.checkedAt,
        reviewedBy: sourceReview.checkedBy,
        role: resolution.governingRole,
        roleExplanation: resolution.reason,
      },
      ...resolution.supportingSources.map((source) => ({
        identity: source.id,
        citation: source.citation,
        documentType: source.documentType,
        url: source.url,
        readOnline: true,
        retrievedAt: sourceReview.checkedAt,
        reviewedBy: sourceReview.checkedBy,
        role: source.role,
        roleExplanation: source.roleExplanation,
      })),
    ];
    const problems = governingProblems(governing);
    if (problems.length)
      throw new Error(`Invalid policy source review: ${problems.join("; ")}`);
    const record = {
      ...prepared.record,
      kind: resolution.kind,
      expr,
      inputs: [
        ...dependencies.refs,
        ...[...dependencies.facts].map((name) => `fact:${name}`),
      ],
      source: {
        ...resolution.source,
        snippetHash: createHash("sha256")
          .update(resolution.source.snippet)
          .digest("hex"),
        verifiedAt: sourceReview.checkedAt,
        verifiedBy: sourceReview.checkedBy,
        governing,
      },
      origin: {
        ...prepared.record.origin!,
        ...(original.proposal.available &&
        original.proposal.record.origin?.sourceTaxYear
          ? { sourceTaxYear: original.proposal.record.origin.sourceTaxYear }
          : {}),
        sourceRecordJson: original.sourceRecordJson,
      },
      notes: `${resolution.reason} Original captured bytes and lineage are retained in origin. This correction is package data, not a recorded human approval. ${prepared.record.notes}`,
    };
    for (const source of originals)
      resolved.set(source.versionSha256, {
        ...source,
        proposal: { available: true, record },
      });
  }
  return rules.map((rule) => resolved.get(rule.versionSha256) ?? rule);
}
