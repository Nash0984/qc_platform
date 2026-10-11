import { RuleSet } from './ruleset.js';
import { readRuleFiles } from './store.js';
import { assertSnippetsIntact } from './integrity.js';
import type { RuleRecord } from './types.js';

/** Every rule in config/rules/*.json. These files only seed the database; the application reads rules from the database (store.ts). */
export function loadRuleFiles(dir?: URL): RuleRecord[] { const rules = readRuleFiles(dir).map((x) => x.rule); assertSnippetsIntact(rules); return rules; }
/** In-memory rule set straight from the files, for tests that have no database. */
export function seedRuleSet(): RuleSet { return new RuleSet(loadRuleFiles()); }
