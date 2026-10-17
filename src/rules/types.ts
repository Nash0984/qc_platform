// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Types and constants for rule records: layers, evidence tiers, units, expressions, override authorities, evaluation results and the rule error. Free of Node APIs so the server and browser share it.
 * @module rules/types
 * @see 7 CFR 272.3(c), 273 and 274; FNS State Options Report 17 (named in this file); docs/rules-layout.md
 * @remarks
 * Data handled: none - types only.
 * Access: none - pure definitions.
 */
import type { GoverningSource } from "./governing.js";

/** Evidence tier. 0 = checked against the primary source (regulation, Handbook, FNS notice) for this project; 1 = taken from a secondary
 *  source that quotes the primary one; 2 = seeded or recalled, not checked; 3 = citation only, no text seen. */
export type Tier = 0 | 1 | 2 | 3;
export type Layer = "federal" | "state" | "office";
export const LAYER_RANK: Record<Layer, number> = {
  federal: 0,
  state: 1,
  office: 2,
};
export type Unit =
  | "cents"
  | "percent"
  | "count"
  | "days"
  | "months"
  | "bool"
  | "code"
  | "text"
  | "date"
  | "json";
export type RuleKind =
  | "parameter"
  | "computation"
  | "test"
  | "validation"
  | "deadline"
  | "gate"
  | "transition"
  | "permission";
export type Rounding = "half-up" | "ceil" | "floor";
/** What lets a State or office rule differ from federal law (FNS State Options Report 17; 7 CFR 272.3(c), 273, 274; Act s.17(b)(1)(A)).
 *  Only the first five may override a Federal rule of the same id. `federal_restatement` and `federal_mandatory` record a State copy of a federal requirement: it can never override. */
export const AUTHORITIES = [
  "option",
  "demonstration",
  "waiver",
  "state_only",
  "state_set_fns_approved",
  "federal_restatement",
  "federal_mandatory",
] as const;
export type Authority = (typeof AUTHORITIES)[number];
export const OVERRIDE_AUTHORITIES: readonly Authority[] = [
  "option",
  "demonstration",
  "waiver",
  "state_only",
  "state_set_fns_approved",
];

export interface RuleSource {
  citation: string;
  /** Quoted passage the rule is based on. */
  snippet?: string;
  /** SHA-256 of the snippet, so a change to the underlying text can be detected. */
  snippetHash?: string;
  url?: string;
  tier: Tier;
  verifiedBy?: string;
  verifiedAt?: string;
  /** Every document that sets, implements, changes, explains or excepts the requirement, each with a reviewer-assigned role. Required on new and revised tier 0-1 rules; rules seeded before this field existed are left as they were. */
  governing?: GoverningSource[];
}

/** Expression tree stored as JSON so it can be shown, diffed, tested and edited without running code. */
export type Expr =
  | number
  | boolean
  | string
  | { fact: string }
  | { ref: string }
  | { field: Expr; key: string }
  | { op: "add" | "sub" | "mul" | "min" | "max" | "and" | "or"; args: Expr[] }
  | { op: "not"; args: [Expr] }
  | { op: "eq" | "ne" | "lt" | "le" | "gt" | "ge"; args: [Expr, Expr] }
  | { op: "if"; args: [Expr, Expr, Expr] }
  /** x * rate / 100, rounded to a multiple of `step` cents with an explicit mode. The only way to take a fraction of an amount. */
  | { op: "pct"; of: Expr; rate: Expr; mode: Rounding; step?: number }
  /** table[key], where key is clamped to `clamp` if given. */
  | { op: "lookup"; table: string; key: Expr; clamp?: number }
  /** table[key] up to `from`, then table[from] + (key - from) * addl. */
  | { op: "lookupAddl"; table: string; addl: string; key: Expr; from: number };

export interface RuleRecord {
  /** Stable across layers and versions. A State rule with the same id as a Federal rule overrides it. */
  id: string;
  layer: Layer;
  /** 'US' for Federal; a State postal code for State and office layers. */
  jurisdiction: string;
  office?: string;
  program: string;
  kind: RuleKind;
  title: string;
  description?: string;
  /** Inclusive ISO dates. */
  effective: { from: string; to?: string };
  unit: Unit;
  /** Parameters carry `value`; everything else carries `expr`. */
  value?: unknown;
  expr?: Expr;
  /** Rule ids and fact keys the expression reads. Checked against the expression by lintRules. */
  inputs?: string[];
  source: RuleSource;
  status: "active" | "draft" | "retired";
  /** State and office rules only: the authority under which this differs from, or restates, federal law. Required when the rule reuses a Federal rule id. */
  authority?: Authority;
  /** State and office rules only: the Federal rule this one stands in for when the ids differ, so the two values can be shown side by side. A State rule that reuses a Federal id is already paired by id. */
  federalId?: string;
  /** What a person needs to know to read the rule (rounding choice, scope, known limits). */
  notes?: string;
  changedBy?: string;
  changedAt?: string;
  reason?: string;
}

export type FactValue = number | boolean | string | null;
export type Facts = Record<string, FactValue>;

export interface Scope {
  rulesInForceOn: string;
  state?: string;
  office?: string;
}
export interface TraceEntry {
  id: string;
  title: string;
  layer: Layer;
  jurisdiction: string;
  kind: RuleKind;
  effectiveFrom: string;
  effectiveTo?: string;
  unit: Unit;
  value: unknown;
  reads: Record<string, unknown>;
  citation: string;
  tier: Tier;
  belowTier: boolean;
  overrides?: { layer: Layer; jurisdiction: string }[];
}
export interface Evaluation {
  values: Record<string, unknown>;
  trace: TraceEntry[];
}

export class RuleError extends Error {
  constructor(
    public code:
      "no_rule" | "cycle" | "missing_fact" | "bad_type" | "tier" | "bad_rule",
    message: string,
    public ruleId?: string,
  ) {
    super(message);
    this.name = "RuleError";
  }
}
