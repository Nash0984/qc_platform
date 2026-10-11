import type { GoverningSource } from './governing.js';

/**
 * Rule records. A rule is data: who made it, what it says, where it comes from, when it applies, and the expression that computes it.
 * Field names follow the JAWN rules workbook (axiom / policy variable / program parameter) where they exist: jurisdiction, program,
 * statutory citation, source snippet, evidence tier, effective/expires dates, jurisdiction layer.
 * This module must stay free of Node APIs: the same code runs in the server and in the browser.
 */

/** Evidence tier. 0 = checked against the primary source (regulation, Handbook, FNS notice) for this project; 1 = taken from a secondary
 *  source that quotes the primary one; 2 = seeded or recalled, not checked; 3 = citation only, no text seen. */
export type Tier = 0 | 1 | 2 | 3;
export type Layer = 'federal' | 'state' | 'office';
export const LAYER_RANK: Record<Layer, number> = { federal: 0, state: 1, office: 2 };
export type Unit = 'cents' | 'percent' | 'count' | 'days' | 'months' | 'bool' | 'code' | 'text' | 'date' | 'json';
export type RuleKind = 'parameter' | 'computation' | 'test' | 'validation' | 'deadline' | 'gate' | 'transition' | 'permission';
export type Rounding = 'half-up' | 'ceil' | 'floor';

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
  | number | boolean | string
  | { fact: string }
  | { ref: string }
  | { field: Expr; key: string }
  | { op: 'add' | 'sub' | 'mul' | 'min' | 'max' | 'and' | 'or'; args: Expr[] }
  | { op: 'not'; args: [Expr] }
  | { op: 'eq' | 'ne' | 'lt' | 'le' | 'gt' | 'ge'; args: [Expr, Expr] }
  | { op: 'if'; args: [Expr, Expr, Expr] }
  /** x * rate / 100, rounded to a multiple of `step` cents with an explicit mode. The only way to take a fraction of an amount. */
  | { op: 'pct'; of: Expr; rate: Expr; mode: Rounding; step?: number }
  /** table[key], where key is clamped to `clamp` if given. */
  | { op: 'lookup'; table: string; key: Expr; clamp?: number }
  /** table[key] up to `from`, then table[from] + (key - from) * addl. */
  | { op: 'lookupAddl'; table: string; addl: string; key: Expr; from: number };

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
  status: 'active' | 'draft' | 'retired';
  /** What a person needs to know to read the rule (rounding choice, scope, known limits). */
  notes?: string;
  changedBy?: string;
  changedAt?: string;
  reason?: string;
}

export type FactValue = number | boolean | string | null;
export type Facts = Record<string, FactValue>;

export interface Scope { asOf: string; state?: string; office?: string }
export interface TraceEntry {
  id: string; title: string; layer: Layer; jurisdiction: string; kind: RuleKind; effectiveFrom: string; effectiveTo?: string;
  unit: Unit; value: unknown; reads: Record<string, unknown>; citation: string; tier: Tier; belowTier: boolean; overrides?: { layer: Layer; jurisdiction: string }[];
}
export interface Evaluation { values: Record<string, unknown>; trace: TraceEntry[] }

export class RuleError extends Error {
  constructor(public code: 'no_rule' | 'cycle' | 'missing_fact' | 'bad_type' | 'tier' | 'bad_rule', message: string, public ruleId?: string) { super(message); this.name = 'RuleError'; }
}
