// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Creates a formula-safe CSV of the inventory's shared glossary.
 * @module pages/rules/source_inventory_export
 * @remarks
 * Data handled: shared term keys, source labels and plain-language definitions.
 * Access: invoked by the signed-in, config:read-protected inventory screen.
 */
import type { InventoryGlossaryEntry } from "./source_inventory_glossary_types.js";

const csvCell = (value: string) => {
  // Apostrophe-prefix formula-like cells so spreadsheet apps treat source text as text.
  const safe = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
};

export function inventoryGlossaryCsv(
  entries: InventoryGlossaryEntry[],
  generatedAt: string,
): string {
  const rows = [
    [
      "inventory_schema_version",
      "generated_at",
      "shared_term_key",
      "domain",
      "term",
      "source_aliases",
      "plain_language_definition",
      "definition_basis",
    ],
    ...entries.map((entry) => [
      "2",
      generatedAt,
      entry.key,
      entry.domain,
      entry.term,
      JSON.stringify(entry.aliases),
      entry.definition,
      entry.definitionBasis,
    ]),
  ];
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
