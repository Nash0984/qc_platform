// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file One-off maintenance script that adds a snippetHash to every checked (tier 0 and 1) rule in settings/rules/*.json that quotes a source but has no hash. Lower tiers are left alone because their quotes are unchecked and a hash would imply assurance they lack.
 * @module scripts/backfill_snippet_hashes
 * @see docs/CHANGELOG.md (hash backfill entry)
 * @remarks
 * Data handled: none; it reads and rewrites rule files holding public legal source quotes, with no personal data.
 * Access: run by a developer from the command line; it only reports unless given --write; needs only read and write access to settings/rules, with no credentials.
 */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { hashSnippet } from "../server/rules/integrity.js";

const dir = join(import.meta.dirname, "..", "settings", "rules");
const write = process.argv.includes("--write"); // without it, only report what would change
let added = 0;
for (const f of readdirSync(dir).filter((n) => n.endsWith(".json"))) {
  const path = join(dir, f);
  const doc = JSON.parse(readFileSync(path, "utf8"));
  let touched = false;
  for (const r of doc.rules ?? []) {
    const s = r.source;
    if (s && s.tier <= 1 && s.snippet && !s.snippetHash) {
      s.snippetHash = hashSnippet(s.snippet);
      added++;
      touched = true;
    }
  }
  if (touched && write)
    writeFileSync(path, JSON.stringify(doc, null, 2) + "\n");
}
console.log(
  write
    ? `added ${added} hashes`
    : `${added} hashes would be added; run again with --write to save them`,
);
