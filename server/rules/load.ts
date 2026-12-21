// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads rule source records from settings/rules, checks quoted passages against their hashes, and builds an in-memory rule set without writing to a database.
 * @module rules/load
 * @see settings/rules; docs/rules-layout.md
 * @remarks
 * Data handled: none - rule records only.
 * Access: none - reads local files.
 */
import { RuleSet } from "./ruleset.js";
import { readRuleFiles } from "./store.js";
import { assertSnippetsIntact } from "./integrity.js";
import { deliveredJurisdictions } from "./jurisdictions.js";
import type { RuleRecord } from "./types.js";

/** Every rule in settings/rules/*.json. Reading source records here never writes database rows. */
export function loadRuleFiles(dir?: URL): RuleRecord[] {
  const rules = readRuleFiles(dir).map((x) => x.rule);
  assertSnippetsIntact(rules);
  return rules;
}
/** In-memory rule set built from authoritative rule source files; writes no database rows. */
export function ruleSetFromSourceFiles(): RuleSet {
  return new RuleSet(loadRuleFiles(), deliveredJurisdictions());
}
