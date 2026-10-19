// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads rule files and the delivered jurisdiction list, seeds the database with the rules and jurisdictions it does not yet hold (correcting the start date of a seeded, unedited rule and recording it), and loads rule records, the rule set and the jurisdiction tree from the database, refusing a rule whose quote no longer matches its hash.
 * @module rules/store
 * @see DE-9.1 (docs/TEST_MAP.md); settings/rules; docs/rules-layout.md
 * @remarks
 * Data handled: none - rule records only.
 * Access: enforced by caller; this file does no permission check.
 */
import {readFileSync, readdirSync} from 'node:fs';
import type {Db} from '../db/client.js';
import {q} from '../db/client.js';
import {assertSnippetsIntact} from './integrity.js';
import {
  JurisdictionTree,
  readJurisdictionFile,
  type Jurisdiction,
} from './jurisdictions.js';
import {RuleSet} from './ruleset.js';
import type {RuleRecord} from './types.js';

type Queryable = Pick<Db, 'query'>;

export const ruleKey = (r: RuleRecord): string =>
  [r.id, r.jurisdiction, r.effective.from].join('|');

/** Reads settings/rules/*.json with the file each rule came from. */
export function readRuleFiles(
  dir = new URL('../../settings/rules/', import.meta.url),
): {file: string; rule: RuleRecord}[] {
  const out: {file: string; rule: RuleRecord}[] = [];
  for (const file of readdirSync(dir)
    .filter(x => x.endsWith('.json'))
    .sort()) {
    const j = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    if (!Array.isArray(j.rules))
      throw new Error(`${file}: expected a "rules" array`);
    for (const rule of j.rules as RuleRecord[]) out.push({file, rule});
  }
  return out;
}

/** JSON text with object keys in sorted order, so two records compare equal however the database ordered their keys. */
const canon = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(canon).join(',')}]`
    : v && typeof v === 'object'
      ? `{${Object.keys(v)
          .sort()
          .map(
            k =>
              `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`,
          )
          .join(',')}}`
      : JSON.stringify(v ?? null);
const sameButDate = (a: RuleRecord, b: RuleRecord): boolean => {
  const strip = (r: RuleRecord) => {
    const {effective, notes: _n, ...rest} = r;
    return canon([rest, effective.to ?? null]);
  };
  return strip(a) === strip(b);
};

/** Inserts the rules that are not in the database yet. A rule already seeded from a file, never edited in the app, and identical to the file except for its start date and notes has its start date corrected in place, and the correction is recorded. Any other existing row is never changed. Returns how many rules were added. */
export async function seedRules(
  db: Queryable,
  files = readRuleFiles(),
): Promise<number> {
  return (await seedRulesReport(db, files)).added;
}

export async function seedRulesReport(
  db: Queryable,
  files = readRuleFiles(),
): Promise<{added: number; corrected: number}> {
  assertSnippetsIntact(files.map(x => x.rule));
  let added = 0;
  let corrected = 0;
  const held = new Set(
    (await q<{rule_key: string}>(db, 'SELECT rule_key FROM rule_records')).map(
      x => x.rule_key,
    ),
  );
  // The usual start: every delivered rule is already held, so there is nothing to read back or write.
  if (files.every(({rule}) => held.has(ruleKey(rule))))
    return {added, corrected};
  const seeded = await q<{
    rule_key: string;
    id: string;
    jurisdiction: string;
    effective_from: string;
    record: RuleRecord;
  }>(
    db,
    "SELECT rule_key,id,jurisdiction,to_char(effective_from,'YYYY-MM-DD') AS effective_from,record FROM rule_records WHERE seeded_from IS NOT NULL",
  );
  const missing: Record<string, unknown>[] = [];
  for (const {file, rule} of files) {
    const key = ruleKey(rule);
    if (held.has(key)) continue;
    const old = seeded.filter(
      x =>
        x.id === rule.id &&
        x.jurisdiction === rule.jurisdiction &&
        x.rule_key !== key &&
        !(x.record as RuleRecord).changedBy &&
        sameButDate(x.record, rule),
    );
    if (old.length === 1) {
      const o = old[0]!;
      await db.query(
        'UPDATE rule_records SET rule_key=$1, effective_from=$2, record=$3::jsonb, updated_at=now() WHERE rule_key=$4',
        [key, rule.effective.from, JSON.stringify(rule), o.rule_key],
      );
      await db.query(
        'INSERT INTO rule_start_corrections (rule_id,rule_key_before,rule_key_after,start_before,start_after,seeded_from) VALUES ($1,$2,$3,$4,$5,$6)',
        [rule.id, o.rule_key, key, o.effective_from, rule.effective.from, file],
      );
      held.delete(o.rule_key);
      held.add(key);
      corrected += 1;
      continue;
    }
    missing.push({
      rule_key: key,
      id: rule.id,
      jurisdiction: rule.jurisdiction,
      program: rule.program,
      kind: rule.kind,
      status: rule.status,
      tier: rule.source.tier,
      effective_from: rule.effective.from,
      effective_to: rule.effective.to ?? null,
      record: rule,
      seeded_from: file,
    });
    held.add(key);
  }
  // Every missing rule goes in with one set-based statement: the batch travels as a single JSON parameter.
  if (missing.length) {
    const r = await db.query(
      `INSERT INTO rule_records (rule_key,id,jurisdiction,program,kind,status,tier,effective_from,effective_to,record,seeded_from)
       SELECT rule_key,id,jurisdiction,program,kind,status,tier,effective_from,effective_to,record,seeded_from
       FROM jsonb_to_recordset($1::jsonb) AS x(rule_key text, id text, jurisdiction text, program text, kind text, status text, tier integer,
                                                effective_from date, effective_to date, record jsonb, seeded_from text)
       ON CONFLICT (rule_key) DO NOTHING`,
      [JSON.stringify(missing)],
    );
    added += r.affectedRows ?? 0;
  }
  return {added, corrected};
}

/** Every rule record in the database, unchecked. Screens that report problems use this; evaluation uses loadRuleSet. */
export async function loadRuleRecords(db: Queryable): Promise<RuleRecord[]> {
  const rows = await q<{record: RuleRecord}>(
    db,
    'SELECT record FROM rule_records ORDER BY id, jurisdiction, effective_from',
  );
  return rows.map(x => x.record);
}

/** The rule set the application evaluates: every row in the database, refused if a quoted source no longer matches its hash. */
export async function loadRuleSet(db: Queryable): Promise<RuleSet> {
  const rules = await loadRuleRecords(db);
  assertSnippetsIntact(rules);
  return new RuleSet(rules);
}

/** Puts the delivered starting jurisdictions into the database. A jurisdiction already there, including one added in the app, is never changed. Returns how many rows were added. */
export async function seedJurisdictions(
  db: Queryable,
  list: Jurisdiction[] = readJurisdictionFile(),
): Promise<number> {
  const r = await db.query(
    `INSERT INTO jurisdictions (id,name,type,parents)
     SELECT id, name, type, ARRAY(SELECT jsonb_array_elements_text(parents))
     FROM jsonb_to_recordset($1::jsonb) AS x(id text, name text, type text, parents jsonb)
     ON CONFLICT (id) DO NOTHING`,
    [JSON.stringify(list)],
  );
  return r.affectedRows ?? 0;
}

/** The jurisdiction tree as the database holds it. */
export async function loadJurisdictionTree(
  db: Queryable,
): Promise<JurisdictionTree> {
  const rows = await q<Jurisdiction>(
    db,
    'SELECT id, name, type, parents FROM jurisdictions ORDER BY id',
  );
  return new JurisdictionTree(rows);
}
