// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads one captured source asset and its enclosing context without executing it.
 * @module rules/inventory_asset_detail
 * @remarks
 * Data handled: hash-bound policy parameters, SQL definitions, graph rows and source metadata.
 * Access: called by the config:read-protected inventory detail route.
 */
import { createHash } from "node:crypto";
import {
  canonicalJson,
  collectInventorySources,
  snapshotReader,
  type InventorySource,
} from "./inventory.js";
import {
  captureSupplementalAssets,
  sourceAssetFieldNames,
} from "./inventory_assets.js";
import { buildInventoryGlossary } from "./inventory_glossary.js";

export async function getCapturedInventoryAssetDetail(
  occurrenceId: string,
  root?: string,
  /** The asset's own source, when the caller knows it. Otherwise every source file is read. */
  onlySources?: InventorySource[],
) {
  if (!/^[a-f0-9]{64}$/.test(occurrenceId)) return null;
  const parsed = new Map<string, unknown>();
  const sources = onlySources ?? (await collectInventorySources(root, parsed));
  const [only] = onlySources ?? [];
  if (only)
    parsed.set(only.locator, snapshotReader(root, [only]).get(only.locator));
  const snapshots: ReadonlyMap<string, unknown> = parsed;
  const captured = captureSupplementalAssets(
    sources,
    snapshots,
    (value) => createHash("sha256").update(canonicalJson(value)).digest("hex"),
    true,
  );
  const asset = captured.records.find(
    (item) => item.occurrenceId === occurrenceId,
  );
  if (!asset) return null;
  const sourceRecord =
    captured.sourceRecords?.find(
      (item) =>
        item.sourceId === asset.sourceId &&
        asset.jsonPointer.startsWith(`${item.jsonPointer}/`),
    ) ?? null;
  const snapshot = snapshots.get(asset.locator);
  const metadata =
    snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)
      ? Object.fromEntries(
          Object.entries(snapshot).filter(
            ([key]) => !["records", "objects", "tables"].includes(key),
          ),
        )
      : {};
  const fieldNames = new Set([
    ...sourceAssetFieldNames(asset.capturedValue),
    ...sourceAssetFieldNames(sourceRecord?.sourceRecord),
    ...sourceAssetFieldNames(metadata),
  ]);
  const fieldDefinitions = buildInventoryGlossary(
    [...fieldNames].map((term) => ({ domain: "field" as const, term })),
  ).filter(
    (entry) =>
      entry.domain === "field" &&
      entry.aliases.some((alias) => fieldNames.has(alias)),
  );
  return {
    asset,
    sourceRecord,
    sourceDocumentMetadata: metadata,
    fieldDefinitions,
    limitation:
      "Original captured source content, not an evaluated result, legal validation, current-policy certification or runtime approval.",
  };
}
