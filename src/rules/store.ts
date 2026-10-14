// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads rule files, seeds the database with rules it does not yet hold (correcting the start date of a seeded, unedited rule and recording it), and loads rule records and the rule set from the database, refusing a rule whose quote no longer matches its hash.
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

/** JSON text with object keys in sorted order, so two records compare equal however the database ordered their keys. */
const canon = (v: unknown): string => Array.isArray(v) ? `[${v.map(canon).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(',')}}` : JSON.stringify(v ?? null);
const sameButDate = (a: RuleRecord, b: RuleRecord): boolean => {
  const strip = (r: RuleRecord) => { const { effective, notes: _n, ...rest } = r; return canon([rest, effective.to ?? null]); };
  return strip(a) === strip(b);
};

/** Inserts the rules that are not in the database yet. A rule already seeded from a file, never edited in the app, and identical to the file except for its start date and notes has its start date corrected in place, and the correction is recorded. Any other existing row is never changed. Returns how many rules were added. */
export async function seedRules(db: Queryable, files = readRuleFiles()): Promise<number> { return (await seedRulesReport(db, files)).added; }

export async function seedRulesReport(db: Queryable, files = readRuleFiles()): Promise<{ added: number; corrected: number }> {
  assertSnippetsIntact(files.map((x) => x.rule));
  let added = 0; let corrected = 0;
  const seeded = await q<{ rule_key: string; id: string; layer: string; jurisdiction: string; office: string; effective_from: string; record: RuleRecord }>(
    db, `SELECT rule_key,id,layer,jurisdiction,office,to_char(effective_from,'YYYY-MM-DD') AS effective_from,record FROM rule_records WHERE seeded_from IS NOT NULL`);
  const held = new Set((await q<{ rule_key: string }>(db, 'SELECT rule_key FROM rule_records')).map((x) => x.rule_key));
  for (const { file, rule } of files) {
    const key = ruleKey(rule);
    if (!held.has(key)) {
      const old = seeded.filter((x) => x.id === rule.id && x.layer === rule.layer && x.jurisdiction === rule.jurisdiction && x.office === (rule.office ?? '') && x.rule_key !== key
        && !(x.record as RuleRecord).changedBy && sameButDate(x.record, rule));
      if (old.length === 1) {
        const o = old[0]!;
        await db.query(`UPDATE rule_records SET rule_key=$1, effective_from=$2, record=$3::jsonb, updated_at=now() WHERE rule_key=$4`, [key, rule.effective.from, JSON.stringify(rule), o.rule_key]);
        await db.query(`INSERT INTO rule_start_corrections (rule_id,rule_key_before,rule_key_after,start_before,start_after,seeded_from) VALUES ($1,$2,$3,$4,$5,$6)`,
          [rule.id, o.rule_key, key, o.effective_from, rule.effective.from, file]);
        held.delete(o.rule_key); held.add(key); corrected += 1; continue;
      }
    }
    const r = await db.query(
      `INSERT INTO rule_records (rule_key,id,layer,jurisdiction,office,program,kind,status,tier,effective_from,effective_to,record,seeded_from)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13) ON CONFLICT (rule_key) DO NOTHING`,
      [key, rule.id, rule.layer, rule.jurisdiction, rule.office ?? '', rule.program, rule.kind, rule.status, rule.source.tier,
        rule.effective.from, rule.effective.to ?? null, JSON.stringify(rule), file]);
    if (r.affectedRows) { added += r.affectedRows; held.add(key); }
  }
  return { added, corrected };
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
