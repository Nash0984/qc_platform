// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Refreshes or checks a reproducible source-only export of existing registers.
 * @module tools/dev/rules_inventory
 * @remarks
 * Data handled: policy metadata only; no database credentials or row connections.
 * Access: local developer command. Runtime inventory separately requires config:read.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import {
  buildRulesInventory,
  canonicalJson,
} from "../../server/rules/inventory.js";
import { readRuleFiles } from "../../server/rules/store.js";

const OUT = "generated-artifacts/rules-inventory.json";
if (process.argv.slice(2).some((arg) => arg !== "--check"))
  throw new Error(
    "Usage: node --import tsx tools/dev/rules_inventory.ts [--check]",
  );
const inventory = await buildRulesInventory([], undefined, {
  includeSourceDetails: true,
});
const exportData = {
  ...inventory,
  mode: "source-only",
  installed: null,
  captured: {
    ...inventory.captured,
    records: inventory.captured.records.map((record) => ({
      ...record,
      matchesInstalledPayload: null,
    })),
  },
  checkedOutSourceRecords: {
    records: readRuleFiles().length,
    note: "Records found in this workspace checkout. This does not mean the app was published, shared with other users, or deployed; runtime installation is unknown in a source-only export.",
  },
};
if (process.argv.includes("--check")) {
  const previous: unknown = JSON.parse(await readFile(OUT, "utf8"));
  if (
    previous === null ||
    typeof previous !== "object" ||
    Array.isArray(previous)
  )
    throw new Error("Existing inventory export is invalid; refresh it.");
  // Capture time changes on every run; source hashes and review freshness do not.
  if (
    canonicalJson({ ...previous, generatedAt: null }) !==
    canonicalJson({ ...exportData, generatedAt: null })
  )
    throw new Error(
      "Source inventory is stale. Refresh it before relying on the export.",
    );
  console.log(
    "Source inventory is current against this checkout and saved external observations.",
  );
} else {
  await mkdir("generated-artifacts", { recursive: true });
  await writeFile(OUT, JSON.stringify(exportData, null, 2) + "\n");
  console.log(
    `Wrote compatibility projection ${OUT}: ${inventory.sources.length} sources; ${inventory.captured.totalOccurrences} projected candidates, NOT the whole corpus. Authoritative entry: research/rules-inventory/portable-corpus-index.json. Refresh the master with npm run rules:register:refresh. No database queried or changed.`,
  );
}
