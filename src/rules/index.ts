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
export { RuleSet } from './ruleset.js';
export { evaluate, flipPoint, type EvalOptions } from './evaluate.js';
export { evalExpr, pct, divRound, reads } from './expr.js';
export { exprProblems } from './exprShape.js';
export { lintRule, lintAll, overlaps } from './lint.js';
export { hashSnippet, snippetProblems, assertSnippetsIntact } from './integrity.js';
export { seedRules, loadRuleSet, loadRuleRecords, readRuleFiles, ruleKey } from './store.js';
export { GOVERNING_ROLES, ROLE_LABELS, governingProblems, type GoverningRole, type GoverningSource } from './governing.js';
