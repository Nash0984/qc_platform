// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Validates stored portfolio capture progress without treating captures as approved policy.
 * @module rules/inventory_portfolio
 * @remarks
 * Data handled: source identities, capture counts and review freshness; no source bodies.
 * Access: consumed by the permission-gated inventory API.
 */
import { z } from "zod";
import { readFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const count = z.number().int().nonnegative();
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const revision = z.string().regex(/^[a-f0-9]{40}$/);
const sqlReconciliationSchema = z
  .object({
    schemaVersion: z.literal(1),
    completeSemanticInspectionAccepted: z.literal(false),
    scope: z.string(),
    inputAudit: z.object({ locator: z.string(), sha256: hash }),
    inputSources: z.array(z.object({ locator: z.string(), sha256: hash })),
    counts: z.object({
      sourceFiles: count,
      definitionOccurrences: count,
      distinctDefinitionTexts: count,
      textsWithConflictingProposals: count,
      occurrencesWithConflictingProposals: count,
      proposedCategoryOccurrences: z.record(z.string(), count),
    }),
    downloadableRegister: z.object({
      locator: z.literal("generated-artifacts/sql-definition-register.json"),
      sha256: hash,
      bytes: count,
    }),
  })
  .refine((value) => {
    const c = value.counts;
    return (
      c.sourceFiles === value.inputSources.length &&
      new Set(value.inputSources.map((row) => row.locator)).size ===
        c.sourceFiles &&
      c.distinctDefinitionTexts <= c.definitionOccurrences &&
      c.textsWithConflictingProposals <= c.distinctDefinitionTexts &&
      c.occurrencesWithConflictingProposals <= c.definitionOccurrences &&
      Object.values(c.proposedCategoryOccurrences).reduce(
        (a, b) => a + b,
        0,
      ) === c.definitionOccurrences
    );
  });

/** Exact-text grouping never certifies semantic equivalence or policy coverage. */
export function summarizeSqlReconciliation(
  value: unknown,
  sources: { locator: string; sha256: string | null }[],
) {
  if (value === undefined) return null;
  const parsed = sqlReconciliationSchema.parse(value);
  const hashes = new Map(sources.map((row) => [row.locator, row.sha256]));
  const current = [parsed.inputAudit, ...parsed.inputSources].every(
    (row) => hashes.get(row.locator) === row.sha256,
  );
  const { downloadableRegister: _localArtifact, counts, ...evidence } = parsed;
  return {
    ...evidence,
    counts: current ? counts : null,
    registerDistribution: "included_in_full_inventory_export",
    evidenceFreshness: current ? "current" : "changed_or_missing",
  };
}

const schema = z.object({
  schemaVersion: z.literal(1),
  completePortfolioInspection: z.literal(false),
  repositories: z.array(
    z
      .object({
        repository: z.string().regex(/^Nash0984\/[A-Za-z0-9_.-]+$/),
        revision,
        commitTree: revision,
        filesCaptured: count,
        filesExpected: count,
        bytesCaptured: count,
        treeMerkleVerified: z.literal(true),
        manifest: z.string(),
        manifestSha256: hash,
        verifiedAt: z.string().nullable().optional(),
        scope: z.string(),
      })
      .refine((value) => value.filesCaptured === value.filesExpected),
  ),
  databases: z.array(
    z
      .object({
        projectId: z.string(),
        branchId: z.string(),
        database: z.string(),
        capturedDefinitions: count,
        expectedDefinitions: count,
        pages: count,
        kinds: z.record(z.string(), count),
        inspection: z.literal("discovered_unread"),
        captureConsistency: z
          .enum([
            "single_statement_snapshot",
            "separate_statement_observations",
          ])
          .default("separate_statement_observations"),
        completeDatabaseInspection: z.literal(false).default(false),
      })
      .refine(
        (value) => value.capturedDefinitions === value.expectedDefinitions,
      ),
  ),
  workbooks: z.object({
    knownNativeWorkbooks: count,
    capturedNativeWorkbooks: count,
    versionBoundNativeWorkbooks: count,
    scope: z.string(),
  }),
  notion: z
    .object({
      capturedRepresentations: count,
      reviewedRepresentations: count,
      scope: z.string(),
    })
    .refine(
      (value) => value.reviewedRepresentations <= value.capturedRepresentations,
    ),
  scope: z.string(),
});

/** Missing captures are unknown; changed review inputs cannot retain reviewed counts. */
export function summarizePortfolioCapture(
  value: unknown,
  sources: { locator: string; reviewFreshness: string; inspection: string }[],
) {
  if (value === undefined || value === null) return null;
  const result = schema.parse(value);
  const source = sources.find(
    (item) =>
      item.locator === "research/rules-mining/notion-content-capture.json",
  );
  const currentReview =
    source?.reviewFreshness === "current" &&
    ["content_reviewed", "classified_after_review"].includes(source.inspection);
  return {
    ...result,
    repositories: result.repositories.map((row) => ({
      ...row,
      evidenceState: "not_checked",
      blobHashesReverifiedInRuntime: false as const,
    })),
    notion: {
      ...result.notion,
      reviewedRepresentations: currentReview
        ? result.notion.reviewedRepresentations
        : 0,
      reviewFreshness: source?.reviewFreshness ?? "not_reviewed",
    },
  };
}

/** Availability checks are not a new verification of the captured blob bodies. */
export async function withPortfolioCaptureEvidence(
  capture: ReturnType<typeof summarizePortfolioCapture>,
  root: string,
) {
  if (!capture) return null;
  let cachePresent = false;
  try {
    cachePresent = (
      await stat(path.join(root, "generated-artifacts/source-census/git-blobs"))
    ).isDirectory();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const repositories = await Promise.all(
    capture.repositories.map(async (row) => {
      const expected = `generated-artifacts/source-census/repository-content/${row.repository.split("/")[1]}-${row.revision}.json`;
      let evidenceState = "manifest_locator_invalid";
      if (row.manifest === expected) {
        try {
          const body = await readFile(path.join(root, expected));
          evidenceState =
            createHash("sha256").update(body).digest("hex") !==
            row.manifestSha256
              ? "manifest_changed"
              : cachePresent
                ? "manifest_available_blobs_not_reverified"
                : "blob_cache_unavailable";
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
          evidenceState = "manifest_unavailable";
        }
      }
      return {
        ...row,
        evidenceState,
        blobHashesReverifiedInRuntime: false as const,
      };
    }),
  );
  return { ...capture, repositories };
}
