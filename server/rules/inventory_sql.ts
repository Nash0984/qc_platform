// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Rebuilds SQL-text groups from hash-bound source captures for portable exports.
 * @module rules/inventory_sql
 * @remarks
 * Data handled: captured SQL and proposal citations, never live database rows.
 * Access: used only by the config:read-protected export or local developer export.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import type { summarizeSqlReconciliation } from "./inventory_portfolio.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

const auditSchema = z.object({
  schemaVersion: z.literal(1),
  accountingVerified: z.literal(true),
  completeSemanticInspectionAccepted: z.literal(false),
  sources: z.array(
    z.object({
      locator: z.string(),
      sha256: z.string().regex(/^[a-f0-9]{64}$/),
      objectCount: z.number().int().nonnegative(),
      citations: z.array(
        z.tuple([
          z.number().int().nonnegative(),
          z.enum([
            "policy_logic",
            "policy_vocabulary",
            "workflow_logic",
            "access_control",
            "storage_integrity",
            "storage_structure",
            "external_implementation",
            "needs_context",
          ]),
          z.number().int().positive(),
          z.number().int().positive(),
        ]),
      ),
    }),
  ),
});
const envelopeSchema = z.object({
  source: z.unknown().optional(),
  sourceDatabase: z.unknown().optional(),
  objects: z.array(
    z
      .object({
        definition: z.string(),
        definitionSha256: z.string().optional(),
      })
      .passthrough(),
  ),
});
const technicalReviewsSchema = z.object({
  schemaVersion: z.literal(1),
  completeSourceFilesInspected: z.literal(false),
  definitions: z.array(
    z.object({
      key: z.string(),
      definitionSha256: z.string().regex(/^[a-f0-9]{64}$/),
      category: z.string(),
      summary: z.string().min(1),
      limitations: z.string().min(1),
      evidence: z.object({
        firstLine: z.number().int().positive(),
        lastLine: z.number().int().positive(),
        definitionSha256: z.string().regex(/^[a-f0-9]{64}$/),
      }),
      reviewKind: z.literal("technical_definition_read"),
      policyAuthorityVerified: z.literal(false),
    }),
  ),
});

export function buildSqlDefinitionGroups(
  reconciliation: ReturnType<typeof summarizeSqlReconciliation>,
  snapshots: Pick<ReadonlyMap<string, unknown>, "get">,
) {
  if (!reconciliation) return [];
  if (!reconciliation.counts || reconciliation.evidenceFreshness !== "current")
    throw new Error(
      "Source reconciliation changed; refresh it before exporting.",
    );
  const reviewValue = snapshots.get(
    "research/rules-inventory/sql-content-reviews.json",
  );
  const technicalReviews =
    reviewValue === undefined
      ? []
      : technicalReviewsSchema.parse(reviewValue).definitions;
  if (
    new Set(technicalReviews.map((row) => row.key)).size !==
    technicalReviews.length
  )
    throw new Error("Duplicate SQL technical review identity.");
  const reviews = new Map(technicalReviews.map((row) => [row.key, row]));
  const audit = auditSchema.parse(
    snapshots.get(reconciliation.inputAudit.locator),
  );
  const inputs = new Map(
    reconciliation.inputSources.map((row) => [row.locator, row.sha256]),
  );
  const groups = new Map<
    string,
    {
      key: string;
      definitionSha256: string;
      definition: string;
      occurrences: {
        locator: string;
        sourceSha256: string;
        jsonPointer: string;
        sourceContext: Record<string, unknown>;
        objectMetadata: Record<string, unknown>;
        proposedCategory: string;
        citation: { firstLine: number; lastLine: number };
      }[];
    }
  >();
  const seen = new Set<string>();
  let occurrences = 0;
  const categoryCounts: Record<string, number> = {};
  for (const source of audit.sources) {
    if (
      seen.has(source.locator) ||
      inputs.get(source.locator) !== source.sha256
    )
      throw new Error("SQL source evidence is inconsistent.");
    seen.add(source.locator);
    const envelope = envelopeSchema.parse(snapshots.get(source.locator));
    if (
      envelope.objects.length !== source.objectCount ||
      source.citations.length !== source.objectCount
    )
      throw new Error("SQL source accounting is incomplete.");
    const indices = new Set<number>();
    for (const [index, category, first, last] of source.citations) {
      const obj = envelope.objects[index];
      if (!obj || indices.has(index))
        throw new Error("SQL source occurrence is missing or duplicated.");
      indices.add(index);
      const lines = obj.definition.split(/\r\n|\n|\r/);
      if (first > last || last > lines.length)
        throw new Error("SQL citation is outside its source definition.");
      const sha = createHash("sha256").update(obj.definition).digest("hex");
      if (obj.definitionSha256 && obj.definitionSha256 !== sha)
        throw new Error("SQL definition changed.");
      const group = groups.get(sha) ?? {
        key: `qcp:sql-definition:${sha}`,
        definitionSha256: sha,
        definition: obj.definition,
        occurrences: [],
      };
      const { definition: _definition, ...objectMetadata } = obj;
      group.occurrences.push({
        locator: source.locator,
        sourceSha256: source.sha256,
        jsonPointer: `/objects/${index}`,
        sourceContext: Object.fromEntries(
          ["source", "sourceDatabase"]
            .filter((key) => key in envelope)
            .map((key) => [key, envelope[key as "source" | "sourceDatabase"]]),
        ),
        objectMetadata,
        proposedCategory: category,
        citation: { firstLine: first, lastLine: last },
      });
      groups.set(sha, group);
      occurrences++;
      categoryCounts[category] = (categoryCounts[category] ?? 0) + 1;
    }
  }
  const definitions = [...groups.values()]
    .sort((a, b) => a.definitionSha256.localeCompare(b.definitionSha256))
    .map((group) => {
      const proposedCategories = [
        ...new Set(group.occurrences.map((row) => row.proposedCategory)),
      ].sort(comparePaths);
      const technicalReview = reviews.get(group.key) ?? null;
      if (
        technicalReview &&
        (technicalReview.definitionSha256 !== group.definitionSha256 ||
          technicalReview.evidence.definitionSha256 !==
            group.definitionSha256 ||
          technicalReview.evidence.firstLine >
            technicalReview.evidence.lastLine ||
          technicalReview.evidence.lastLine >
            group.definition.split(/\r\n|\n|\r/).length)
      )
        throw new Error("SQL technical review does not match its source text.");
      return {
        ...group,
        proposedCategories,
        conflictingProposals: proposedCategories.length > 1,
        technicalReview,
      };
    });
  const conflicts = definitions.filter((group) => group.conflictingProposals);
  const c = reconciliation.counts;
  if (
    seen.size !== inputs.size ||
    c.sourceFiles !== seen.size ||
    c.definitionOccurrences !== occurrences ||
    c.distinctDefinitionTexts !== groups.size ||
    c.textsWithConflictingProposals !== conflicts.length ||
    c.occurrencesWithConflictingProposals !==
      conflicts.reduce((n, group) => n + group.occurrences.length, 0) ||
    JSON.stringify(
      Object.entries(categoryCounts).sort((a, b) => comparePaths(a[0], b[0])),
    ) !==
      JSON.stringify(
        Object.entries(c.proposedCategoryOccurrences).sort((a, b) =>
          comparePaths(a[0], b[0]),
        ),
      )
  )
    throw new Error(
      "SQL reconciliation counts changed; refresh before exporting.",
    );
  return definitions;
}
