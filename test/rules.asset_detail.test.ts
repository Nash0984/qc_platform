// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests source asset context, table-row extraction and stale identity handling.
 * @module rules.asset_detail.test
 * @remarks
 * Data handled: synthetic local source records only.
 * Access: no credentials, database or external services.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  canonicalJson,
  collectInventorySources,
} from "../server/rules/inventory.js";
import { captureSupplementalAssets } from "../server/rules/inventory_assets.js";
import { getCapturedInventoryAssetDetail } from "../server/rules/inventory_asset_detail.js";

test("source assets retain their complete context and reject changed-source identifiers", async () => {
  const root = await mkdtemp(join(tmpdir(), "qcp-asset-detail-"));
  try {
    await mkdir(join(root, "research/rules-mining"), { recursive: true });
    const path = join(root, "research/rules-mining/synthetic.json");
    const source = {
      sourcePlatform: "synthetic-only",
      records: [
        {
          sourcePath: "synthetic/parameters.yaml",
          payload: {
            "synthetic.amount": {
              description: "A synthetic amount stored in cents, not dollars.",
              values: [{ jurisdiction_code: "SYNTHETIC", value_cents: 100 }],
            },
          },
        },
        {
          payload: {
            id: "synthetic-table",
            type: "decisionTableNode",
            content: {
              inputs: [{ field: "amount" }],
              outputs: [{ field: "result" }],
              rules: [
                {
                  id: "synthetic-row",
                  condition: "amount >= 100",
                  result: "true",
                },
              ],
            },
          },
        },
        { payload: { _meta: { total_rows: 999, programs: ["synthetic"] } } },
      ],
    };
    await writeFile(path, JSON.stringify(source));
    const snapshots = new Map<string, unknown>();
    const sources = await collectInventorySources(root, snapshots);
    const assets = captureSupplementalAssets(
      sources,
      snapshots,
      (value) =>
        createHash("sha256").update(canonicalJson(value)).digest("hex"),
      true,
    );
    assert.equal(assets.totalOccurrences, 4);
    assert.equal(assets.byKind.decision_table_row, 1);
    const row = assets.records.find(
      (item) => item.kind === "decision_table_row",
    )!;
    assert.equal(row.programNamespace, null);
    assert.equal(row.jurisdiction, null);
    const detail = await getCapturedInventoryAssetDetail(
      row.occurrenceId,
      root,
    );
    assert.ok(detail);
    assert.deepEqual(
      detail.asset.capturedValue,
      source.records[1].payload.content!.rules[0],
    );
    assert.deepEqual(detail.sourceRecord!.sourceRecord, source.records[1]);
    assert.equal(detail.asset.installed, false);
    assert.equal(detail.asset.authorityVerified, false);
    assert.equal(
      detail.sourceDocumentMetadata.sourcePlatform,
      "synthetic-only",
    );
    assert.ok(
      detail.fieldDefinitions.some(
        (entry) =>
          entry.term === "condition" &&
          entry.key.startsWith("qcp:rules:field:"),
      ),
    );
    assert.equal(
      await getCapturedInventoryAssetDetail(
        "../../outside-source-root",
        "/not/a/source",
      ),
      null,
    );
    await writeFile(
      path,
      JSON.stringify({ ...source, changedSourceContext: true }),
    );
    assert.equal(
      await getCapturedInventoryAssetDetail(row.occurrenceId, root),
      null,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
