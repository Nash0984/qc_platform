// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Loads every rule record from the JSON files in config/rules, checking quoted passages against their hashes, and builds an in-memory rule set for tests without a database.
 * @module rules/load
 * @see config/rules; docs/rules-layout.md
 * @remarks
 * Data handled: none - rule records only.
 * Access: none - reads local files.
 */
import { RuleSet } from "./ruleset.js";
import { readRuleFiles } from "./store.js";
import { assertSnippetsIntact } from "./integrity.js";
import type { RuleRecord } from "./types.js";

/** Every rule in config/rules/*.json. These files only seed the database; the application reads rules from the database (store.ts). */
export function loadRuleFiles(dir?: URL): RuleRecord[] {
  const rules = readRuleFiles(dir).map((x) => x.rule);
  assertSnippetsIntact(rules);
  return rules;
}
/** In-memory rule set straight from the files, for tests that have no database. */
export function seedRuleSet(): RuleSet {
  return new RuleSet(loadRuleFiles());
}
