// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file One-off maintenance script that adds a snippetHash to every checked (tier 0 and 1) rule in config/rules/*.json that quotes a source but has no hash. Lower tiers are left alone because their quotes are unchecked and a hash would imply assurance they lack.
 * @module scripts/backfill-snippet-hashes
 * @see docs/CHANGELOG.md (hash backfill entry)
 * @remarks
 * Data handled: none; it reads and rewrites rule files holding public legal source quotes, with no personal data.
 * Access: run by a developer from the command line; needs only read and write access to config/rules, with no credentials.
 */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { hashSnippet } from '../src/rules/integrity.js';

const dir = join(import.meta.dirname, '..', 'config', 'rules');
let added = 0;
for (const f of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
  const path = join(dir, f);
  const doc = JSON.parse(readFileSync(path, 'utf8'));
  let touched = false;
  for (const r of doc.rules ?? []) {
    const s = r.source;
    if (s && s.tier <= 1 && s.snippet && !s.snippetHash) { s.snippetHash = hashSnippet(s.snippet); added++; touched = true; }
  }
  if (touched) writeFileSync(path, JSON.stringify(doc, null, 2) + '\n');
}
console.log(`added ${added} hashes`);
