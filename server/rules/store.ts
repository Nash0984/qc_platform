// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads rule source files, setting each shared figure from its pinned rules jawn record, and loads rule records, the rule set and the jurisdiction tree from the database, refusing a rule whose quote no longer matches its hash.
 * @module rules/store
 * @see DE-9.1 (docs/TEST_MAP.md); settings/rules; settings/rules-jawn/release-lock.json; docs/rules-layout.md
 * @remarks
 * Data handled: none - rule records only.
 * Access: enforced by caller; this file does no permission check.
 */
import { setImmediate } from "node:timers/promises";
import {
  referenceDataPath,
  referenceDataRoot,
} from "../reference_data_storage/reference_data_location.js";
import { readFileSync, readdirSync } from "node:fs";
import type { Db } from "../db/client.js";
import { q } from "../db/client.js";
import { assertSnippetsIntact } from "./integrity.js";
import { sharedName } from "./inventory.js";
import { installedPayloadHash } from "./inventory_installed.js";
import { applyPinnedFigures } from "./rules_jawn.js";
import { JurisdictionTree, type Jurisdiction } from "./jurisdictions.js";
import { RuleSet } from "./ruleset.js";
import type { RuleRecord } from "./types.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

type Queryable = Pick<Db, "query">;

interface SavedSourceOccurrenceIndex {
  occurrences: {
    path?: string;
    sha256: string;
    branches: string[];
    revisions: string[];
  }[];
}

/** The branches and commits that hold one version of a source file, both in path order. */
interface SavedSourceLineage {
  branches: string[];
  revisions: string[];
}

const savedSourceKey = (path: string, sha256: string) => `${path}|${sha256}`;
const lineageOfSavedSources = new Map<string, SavedSourceLineage>();
let savedSourceOccurrenceRoot: string | undefined;

/** Reads the source file list once and keeps only what the rules need. The list is 13 MB, so it is dropped when this returns. */
function loadSavedSourceLineage(): void {
  const { occurrences } = JSON.parse(
    readFileSync(
      referenceDataPath(
        "research/rules-mining/jawnarch-axioms/source-occurrences.json",
      ),
      "utf8",
    ),
  ) as SavedSourceOccurrenceIndex;
  const found = new Map<
    string,
    { branches: Set<string>; revisions: Set<string> }
  >();
  for (const { path, sha256, branches, revisions } of occurrences) {
    if (!path) continue;
    const key = savedSourceKey(path, sha256);
    const lineage = found.get(key) ?? {
      branches: new Set<string>(),
      revisions: new Set<string>(),
    };
    for (const branch of branches) lineage.branches.add(sharedName(branch));
    for (const revision of revisions)
      lineage.revisions.add(sharedName(revision));
    found.set(key, lineage);
  }
  lineageOfSavedSources.clear();
  for (const [key, { branches, revisions }] of found)
    lineageOfSavedSources.set(key, {
      branches: [...branches].sort(comparePaths),
      revisions: [...revisions].sort(comparePaths),
    });
}

/** Adds exact saved branch/revision lineage to versioned rules that point at captured source files. */
function savedSourceOccurrences(rule: RuleRecord): RuleRecord {
  const origin = rule.origin;
  if (!origin || origin.sourceOccurrences?.length || !origin.locator)
    return rule;
  const [sourcePath] = origin.locator.split("#", 1);
  if (!sourcePath) return rule;
  if (savedSourceOccurrenceRoot !== referenceDataRoot()) {
    loadSavedSourceLineage();
    savedSourceOccurrenceRoot = referenceDataRoot();
  }
  const lineage = lineageOfSavedSources.get(
    savedSourceKey(sourcePath, origin.versionSha256),
  );
  if (!lineage) return rule;
  return {
    ...rule,
    origin: {
      ...origin,
      sourceOccurrences: [
        {
          sourceId: origin.sourceId,
          sourcePath,
          branches: [...lineage.branches],
          revisions: [...lineage.revisions],
          sourceBodySha256: origin.versionSha256,
          recordSha256: origin.versionSha256,
        },
      ],
    },
  };
}

/** Stable identity for one rule version, including a captured source payload when present. */
export const ruleKey = (r: RuleRecord): string => {
  const identity = [r.id, r.jurisdiction, r.effective.from].join("|");
  return r.origin ? `${identity}|${r.origin.versionSha256}` : identity;
};

/** Reads settings/rules/*.json with the file each rule came from. A parameter's figure comes from its pinned rules jawn record when there is one (rules/rules_jawn). */
export function readRuleFiles(
  dir = new URL("../../settings/rules/", import.meta.url),
): { file: string; rule: RuleRecord }[] {
  const out: { file: string; rule: RuleRecord }[] = [];
  for (const file of readdirSync(dir)
    .filter((x) => x.endsWith(".json"))
    .sort()) {
    const j = JSON.parse(readFileSync(new URL(file, dir), "utf8"));
    if (!Array.isArray(j.rules))
      throw new Error(`${file}: expected a "rules" array`);
    for (const unhydrated of j.rules as RuleRecord[]) {
      out.push({ file, rule: savedSourceOccurrences(unhydrated) });
    }
  }
  // Figures added from rules jawn come after the settings/rules records; each is listed under the file of its newest settings/rules version.
  const fileOf = new Map(
    [...out]
      .sort((a, b) =>
        a.rule.effective.from.localeCompare(b.rule.effective.from),
      )
      .map((x) => [`${x.rule.id}|${x.rule.jurisdiction}`, x.file]),
  );
  return applyPinnedFigures(out.map((x) => x.rule)).map((rule, i) => ({
    file: out[i]?.file ?? fileOf.get(`${rule.id}|${rule.jurisdiction}`) ?? "",
    rule,
  }));
}

/** Every rule record in the database, unchecked. Screens that report problems use this; evaluation uses loadRuleSet. */
export async function loadRuleRecords(db: Queryable): Promise<RuleRecord[]> {
  const rows = await q<{ record: RuleRecord }>(
    db,
    "SELECT record FROM rule_records ORDER BY id, jurisdiction, effective_from",
  );
  return rows.map((x) => x.record);
}

/**
 * Every rule record without the copies of its captured source, which are most of a captured rule's size.
 * For lists and counts: linting, coverage and summaries do not read those copies.
 */
export async function loadRuleOutlines(db: Queryable): Promise<RuleRecord[]> {
  const rows = await q<{ record: RuleRecord }>(
    db,
    `SELECT record #- '{origin,sourceRecordJson}' #- '{origin,sourceRecordCopies}' #- '{origin,sourceOccurrences}' AS record
     FROM rule_records ORDER BY id, jurisdiction, effective_from`,
  );
  return rows.map((x) => x.record);
}

const HASHED_AT_ONCE = 50;

/** The content hash of each stored rule by its key, or of the named rules only. Reads a few whole records at a time, so other requests are answered in between. */
export async function loadRuleHashes(
  db: Queryable,
  keys?: string[],
): Promise<Map<string, string>> {
  const hashes = new Map<string, string>();
  let after = "";
  for (;;) {
    const rows = await q<{ rule_key: string; record: RuleRecord }>(
      db,
      `SELECT rule_key, record FROM rule_records
       WHERE rule_key > $1 AND ($2::text[] IS NULL OR rule_key = ANY($2))
       ORDER BY rule_key LIMIT ${HASHED_AT_ONCE}`,
      [after, keys ?? null],
    );
    for (const { rule_key, record } of rows)
      hashes.set(rule_key, installedPayloadHash(record));
    if (rows.length < HASHED_AT_ONCE) return hashes;
    after = rows[rows.length - 1].rule_key;
    await setImmediate();
  }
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
    "SELECT id, name, type, parents FROM jurisdictions ORDER BY id",
  );
  return new JurisdictionTree(rows);
}
