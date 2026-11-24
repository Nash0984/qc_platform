// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads rule source files and loads rule records, the rule set and the jurisdiction tree from the database, refusing a rule whose quote no longer matches its hash.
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
import {JurisdictionTree, type Jurisdiction} from './jurisdictions.js';
import {RuleSet} from './ruleset.js';
import type {RuleRecord} from './types.js';

type Queryable = Pick<Db, 'query'>;

/** Stable database identity for a rule's jurisdiction and effective start date. */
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
