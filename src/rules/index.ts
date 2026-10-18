// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Single entry point that re-exports the rules engine: types, rule set, evaluation, expression helpers, lint, integrity and the database store.
 * @module rules/index
 * @remarks
 * Data handled: none - re-exports only.
 * Access: none - pure re-export.
 */
export * from './types.js';
export {RuleSet, type FloorComparison} from './ruleset.js';
export {
  JurisdictionTree,
  JurisdictionError,
  loadJurisdictions,
  deliveredJurisdictions,
  type Jurisdiction,
} from './jurisdictions.js';
export {evaluate, flipPoint} from './evaluate.js';
export {pct} from './expr.js';
export {exprProblems} from './rule_expression_check.js';
export {lintRule, lintAll, overlaps} from './lint.js';
export {
  hashSnippet,
  snippetProblems,
  assertSnippetsIntact,
} from './integrity.js';
export {loadRuleRecords, readRuleFiles, ruleKey} from './store.js';
export {GOVERNING_ROLES, governingProblems} from './governing.js';
