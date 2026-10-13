// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads rule files, seeds the database with rules it does not yet hold, and loads rule records and the rule set from the database, refusing a rule whose quote no longer matches its hash.
 * @module rules/store
 * @see DE-9.1 (docs/TEST_MAP.md); config/rules; docs/rules-layout.md
 * @remarks
 * Data handled: none - rule records only.
 * Access: enforced by caller; this file does no permission check.
 */
import { readFileSync, readdirSync } from 'node:fs';
import type { Db } from '../db/client.js';
import { q } from '../db/client.js';
import { assertSnippetsIntact } from './integrity.js';
import { RuleSet } from './ruleset.js';
import type { RuleRecord } from './types.js';

type Queryable = Pick<Db, 'query'>;

export const ruleKey = (r: RuleRecord): string => [r.id, r.layer, r.jurisdiction, r.office ?? '', r.effective.from].join('|');

/** Reads config/rules/*.json with the file each rule came from. */
export function readRuleFiles(dir = new URL('../../config/rules/', import.meta.url)): { file: string; rule: RuleRecord }[] {
  const out: { file: string; rule: RuleRecord }[] = [];
  for (const file of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const j = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    if (!Array.isArray(j.rules)) throw new Error(`${file}: expected a "rules" array`);
    for (const rule of j.rules as RuleRecord[]) out.push({ file, rule });
  }
  return out;
}

/** Inserts the rules that are not in the database yet. Existing rows are never changed. Returns how many were added. */
export async function seedRules(db: Queryable, files = readRuleFiles()): Promise<number> {
  assertSnippetsIntact(files.map((x) => x.rule));
  let added = 0;
  for (const { file, rule } of files) {
    const r = await db.query(
      `INSERT INTO rule_records (rule_key,id,layer,jurisdiction,office,program,kind,status,tier,effective_from,effective_to,record,seeded_from)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13) ON CONFLICT (rule_key) DO NOTHING`,
      [ruleKey(rule), rule.id, rule.layer, rule.jurisdiction, rule.office ?? '', rule.program, rule.kind, rule.status, rule.source.tier,
        rule.effective.from, rule.effective.to ?? null, JSON.stringify(rule), file]);
    added += r.affectedRows ?? 0;
  }
  return added;
}

/** Every rule record in the database, unchecked. Screens that report problems use this; evaluation uses loadRuleSet. */
export async function loadRuleRecords(db: Queryable): Promise<RuleRecord[]> {
  const rows = await q<{ record: RuleRecord }>(db, 'SELECT record FROM rule_records ORDER BY id, layer, effective_from');
  return rows.map((x) => x.record);
}

/** The rule set the application evaluates: every row in the database, refused if a quoted source no longer matches its hash. */
export async function loadRuleSet(db: Queryable): Promise<RuleSet> {
  const rules = await loadRuleRecords(db);
  assertSnippetsIntact(rules);
  return new RuleSet(rules);
}
