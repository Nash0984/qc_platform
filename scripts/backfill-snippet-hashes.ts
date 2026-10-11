// Adds snippetHash to checked (tier 0 and 1) rules in config/rules/*.json that quote a source but have no hash.
// Lower tiers are left alone: their quotes have not been checked, so a hash would imply assurance they do not have.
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
