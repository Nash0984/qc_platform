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
import {
  referenceDataPath,
  referenceDataRoot,
} from "../reference_data_storage/reference_data_location.js";
import { readFileSync, readdirSync } from "node:fs";
import type { Db } from "../db/client.js";
import { q } from "../db/client.js";
import { assertSnippetsIntact } from "./integrity.js";
import { applyPinnedFigures } from "./rules_jawn.js";
import { JurisdictionTree, type Jurisdiction } from "./jurisdictions.js";
import { RuleSet } from "./ruleset.js";
import type { RuleRecord } from "./types.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

type Queryable = Pick<Db, "query">;

interface SavedSourceOccurrenceIndex {
  occurrences: {
    path?: string;
    archivePath?: string;
    memberPath?: string;
    sha256: string;
    branches: string[];
    revisions: string[];
  }[];
}

let savedSourceOccurrenceIndex: SavedSourceOccurrenceIndex | undefined;
let savedSourceOccurrenceRoot: string | undefined;

/** Adds exact saved branch/revision lineage to versioned rules that point at captured source files. */
function savedSourceOccurrences(rule: RuleRecord): RuleRecord {
  const origin = rule.origin;
  if (!origin || origin.sourceOccurrences?.length || !origin.locator)
    return rule;
  const [sourcePath] = origin.locator.split("#", 1);
  if (!sourcePath) return rule;
  if (savedSourceOccurrenceRoot !== referenceDataRoot()) {
    savedSourceOccurrenceIndex = undefined;
    savedSourceOccurrenceRoot = referenceDataRoot();
  }
  savedSourceOccurrenceIndex ??= JSON.parse(
    readFileSync(
      referenceDataPath(
        "research/rules-mining/jawnarch-axioms/source-occurrences.json",
      ),
      "utf8",
    ),
  ) as SavedSourceOccurrenceIndex;
  const match = savedSourceOccurrenceIndex.occurrences.filter(
    (occurrence) =>
      occurrence.path === sourcePath &&
      occurrence.sha256 === origin.versionSha256,
  );
  if (!match.length) return rule;
  const branches = new Set(match.flatMap((occurrence) => occurrence.branches));
  const revisions = new Set(
    match.flatMap((occurrence) => occurrence.revisions),
  );
  return {
    ...rule,
    origin: {
      ...origin,
      sourceOccurrences: [
        {
          sourceId: origin.sourceId,
          sourcePath,
          branches: [...branches].sort(comparePaths),
          revisions: [...revisions].sort(comparePaths),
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
