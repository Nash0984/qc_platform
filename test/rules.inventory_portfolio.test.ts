// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests capture completeness guards and hash-bound review freshness.
 * @module rules.inventory_portfolio.test
 * @remarks
 * Data handled: synthetic source metadata only.
 * Access: none; no network, credentials or databases.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizePortfolioCapture } from "../server/rules/inventory_portfolio.js";
import { withPortfolioCaptureEvidence } from "../server/rules/inventory_portfolio.js";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";

const fixture = () => ({
  schemaVersion: 1,
  completePortfolioInspection: false,
  scope: "Synthetic capture, not installed policy",
  repositories: [
    {
      repository: "Nash0984/synthetic",
      revision: "1".repeat(40),
      commitTree: "2".repeat(40),
      filesCaptured: 2,
      filesExpected: 2,
      bytesCaptured: 20,
      treeMerkleVerified: true,
      manifest: "generated-artifacts/synthetic.json",
      manifestSha256: "3".repeat(64),
      scope: "Saved revision only",
    },
  ],
  databases: [],
  workbooks: {
    knownNativeWorkbooks: 10,
    capturedNativeWorkbooks: 1,
    versionBoundNativeWorkbooks: 0,
    scope: "Synthetic fixture",
  },
  notion: {
    capturedRepresentations: 2,
    reviewedRepresentations: 2,
    scope: "Returned representations only",
  },
});

test("captured content cannot silently claim completed portfolio inspection", () => {
  assert.equal(summarizePortfolioCapture(undefined, []), null);
  assert.equal(
    summarizePortfolioCapture(fixture(), [])!.completePortfolioInspection,
    false,
  );
  assert.throws(() =>
    summarizePortfolioCapture(
      { ...fixture(), completePortfolioInspection: true },
      [],
    ),
  );
  const incomplete = fixture();
  incomplete.repositories[0].filesCaptured = 1;
  assert.throws(() => summarizePortfolioCapture(incomplete, []));
  const misleading = fixture();
  misleading.notion.reviewedRepresentations = 3;
  assert.throws(() => summarizePortfolioCapture(misleading, []));
});

test("Notion review counts expire when the hash-bound source review is stale", () => {
  const source = {
    locator: "research/rules-mining/notion-content-capture.json",
    reviewFreshness: "current",
    inspection: "classified_after_review",
  };
  assert.equal(
    summarizePortfolioCapture(fixture(), [source])!.notion
      .reviewedRepresentations,
    2,
  );
  assert.equal(
    summarizePortfolioCapture(fixture(), [
      { ...source, reviewFreshness: "changed_since_review" },
    ])!.notion.reviewedRepresentations,
    0,
  );
  assert.equal(
    summarizePortfolioCapture(fixture(), [
      { ...source, inspection: "content_read_partial" },
    ])!.notion.reviewedRepresentations,
    0,
  );
});

test("historical capture counts expose missing or changed runtime evidence", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "capture-evidence-"));
  try {
    const value = fixture();
    const row = value.repositories[0];
    row.manifest = `generated-artifacts/source-census/repository-content/synthetic-${row.revision}.json`;
    row.manifestSha256 = createHash("sha256").update("{}").digest("hex");
    const read = () =>
      withPortfolioCaptureEvidence(summarizePortfolioCapture(value, []), root);
    assert.equal(
      (await read())!.repositories[0].evidenceState,
      "manifest_unavailable",
    );
    await mkdir(path.dirname(path.join(root, row.manifest)), {
      recursive: true,
    });
    await writeFile(path.join(root, row.manifest), "{}");
    assert.equal(
      (await read())!.repositories[0].evidenceState,
      "blob_cache_unavailable",
    );
    await mkdir(path.join(root, "generated-artifacts/source-census/git-blobs"));
    const available = (await read())!.repositories[0];
    assert.equal(
      available.evidenceState,
      "manifest_available_blobs_not_reverified",
    );
    assert.equal(available.blobHashesReverifiedInRuntime, false);
    await writeFile(path.join(root, row.manifest), '{"changed":true}');
    assert.equal(
      (await read())!.repositories[0].evidenceState,
      "manifest_changed",
    );
    row.manifest = "../private-file";
    assert.equal(
      (await read())!.repositories[0].evidenceState,
      "manifest_locator_invalid",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
