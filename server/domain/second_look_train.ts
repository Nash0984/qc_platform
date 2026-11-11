// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Learns a short, readable second-look rule list from labelled sampled cases, one household-size group at a time; admits rules with one false-discovery pass on the earlier cases, then keeps only those that also hold on later cases, and ranks them by the lower bound of their earlier-case precision.
 * @module domain/second_look_train
 * @see docs/SECOND_LOOK_DESIGN.md; docs/ML_PIPELINE_REVIEW_2026-10-14.md; 7 CFR 275.11
 * @remarks
 * Data handled: numeric case features, an error flag and error dollars; no names, addresses or identifiers; nothing is stored here.
 * Access: none - pure computation; the caller decides who may train and where the result goes. A learned list is a candidate only: it still needs the back-test, the promotion gates and a second person.
 */
import {createHash} from 'node:crypto';
import {wilson, type LabelledCase} from './second_look_backtest.js';
import {canonicalizeBglRuleConditions} from './bgl_rule_normalization.js';
import {FEATURE_NAMES, type FeatureName} from './second_look_features.js';
import {
  STRATA,
  type Condition,
  type RuleList,
  type SecondLookRule,
  type Stratum,
} from './second_look_rules.js';

export const TRAIN_LIMITS = {
  maxDepth: 3,
  minSupport: 30,
  minValidation: 20,
  thresholds: 9,
  maxRulesPerStratum: 6,
  fdrQ: 0.1,
  minCoverShare: 0.03,
  minGain: 0.02,
} as const;
export type Provenance = 'real' | 'seeded';

/** One-sided 99 percent z for a rule's lower bound (Better Government Lab snap_qc, 99% Wilson lower bound). The default; a State sets its own in config qcSafeguards.ruleZ and the caller passes it as `z`. */
export const RULE_Z = 2.326;

export interface TrainOptions {
  /** Cases the rules are learned from (earlier months). */
  train: readonly LabelledCase[];
  /** Later cases used only to keep or drop each learned rule. */
  validation: readonly LabelledCase[];
  /** `seeded` marks labels planted in clean cases. The card then states that no accuracy claim is allowed. */
  provenance: Provenance;
  /** Width of the interval a rule's later-case precision must clear (default 2.326, the 99 percent one-sided lower bound used by the Better Government Lab rule lists, which held up out of time where raw precision did not). Many rule lists tested at once, as with one per element code, use a wider one. */
  z?: number;
}

export interface LearnedRuleEvidence {
  rank: number;
  stratum: Stratum;
  text: string;
  train: {n: number; precision: number; low: number};
  validation: {n: number; precision: number | null; low: number | null};
  /** One-sided exact binomial p value that the rule's earlier-case precision is no higher than the group's base rate. */
  pValue: number;
  /** True when the rule passed the false-discovery check (Benjamini-Hochberg) and had at least `minSupport` earlier cases. */
  admitted: boolean;
  kept: boolean;
  reason: string;
}
export interface ModelCard {
  kind: 'second_look_learned_rules';
  provenance: Provenance;
  claimAllowed: boolean;
  trainedOn: {n: number; months: string[]; baseRate: number | null};
  validatedOn: {n: number; months: string[]; baseRate: number | null};
  limits: typeof TRAIN_LIMITS;
  baseline: {
    name: 'flag at random at the same rate';
    precision: number | null;
  };
  /** One false-discovery pass over every rule tried in this run. `cutoffP` is the largest p value admitted, or null when none was. */
  fdr: {q: number; tests: number; cutoffP: number | null};
  rules: LearnedRuleEvidence[];
  warnings: string[];
}
export interface TrainResult {
  list: RuleList;
  card: ModelCard;
}

const num = (c: LabelledCase, f: FeatureName): number | null => {
  const x = c.features[f];
  return x?.ok ? x.value : null;
};
const stratumOf = (c: LabelledCase): Stratum | null => {
  const h = num(c, 'HH_size_n');
  return h === null ? null : h <= 1 ? '1' : h <= 3 ? '2-3' : '4+';
};
const holds = (c: LabelledCase, k: Condition): boolean => {
  const v = num(c, k.feature);
  if (v === null) return false;
  return k.op === '>'
    ? v > k.value
    : k.op === '>='
      ? v >= k.value
      : k.op === '<'
        ? v < k.value
        : v <= k.value;
};
const text = (cs: Condition[]) =>
  cs.map(k => `${k.feature} ${k.op} ${k.value}`).join(' & ');
const months = (cs: readonly LabelledCase[]) =>
  [...new Set(cs.map(c => c.month))].sort();
const rate = (cs: readonly LabelledCase[]) =>
  cs.length ? cs.filter(c => c.error).length / cs.length : null;

/** Candidate cut points: distinct values at evenly spaced quantiles, so no cut point is an individual's value alone. */
function cutPoints(cs: readonly LabelledCase[], f: FeatureName): number[] {
  const v = cs
    .map(c => num(c, f))
    .filter((x): x is number => x !== null)
    .sort((a, b) => a - b);
  if (v.length < TRAIN_LIMITS.minSupport) return [];
  const out = new Set<number>();
  for (let i = 1; i <= TRAIN_LIMITS.thresholds; i++)
    out.add(
      v[
        Math.min(
          v.length - 1,
          Math.floor((i * v.length) / (TRAIN_LIMITS.thresholds + 1)),
        )
      ],
    );
  return [...out];
}

/** Grows one rule: add the test that most raises the lower bound of the error rate among covered cases, until nothing helps or the depth limit. */
function growRule(
  cs: readonly LabelledCase[],
  floor: number,
): Condition[] | null {
  let cover = [...cs];
  let conds: Condition[] = [];
  let best = wilson(cover.filter(c => c.error).length, cover.length).low ?? 0;
  // Broad rules generalise: a rule must cover at least 3% of the group's cases, and each added test must raise the lower bound by at least 0.02.
  const support = Math.max(
    TRAIN_LIMITS.minSupport,
    Math.ceil(TRAIN_LIMITS.minCoverShare * cs.length),
  );
  // The gain a test must add scales down for rare outcomes: 2 points suits a 15 percent rate, and would rule out every test for a 1 percent rate.
  const baseRate = cover.filter(c => c.error).length / (cover.length || 1);
  const minGain = Math.min(TRAIN_LIMITS.minGain, 0.13 * baseRate);
  let depth = 0;
  while (depth < TRAIN_LIMITS.maxDepth) {
    let pick: {
      conditions: Condition[];
      cover: LabelledCase[];
      low: number;
    } | null = null;
    for (const f of FEATURE_NAMES) {
      if (f === 'HH_size_n') continue;
      for (const t of cutPoints(cover, f)) {
        for (const op of ['>', '<='] as const) {
          const k: Condition = {feature: f, op, value: t};
          const conditions = canonicalizeBglRuleConditions([...conds, k]);
          if (
            !conditions ||
            JSON.stringify(conditions) === JSON.stringify(conds)
          )
            continue;
          const sub = cover.filter(c =>
            conditions.every(condition => holds(c, condition)),
          );
          if (sub.length < support) continue;
          const low =
            wilson(sub.filter(c => c.error).length, sub.length).low ?? 0;
          if (low > best + minGain && (!pick || low > pick.low))
            pick = {conditions, cover: sub, low};
        }
      }
    }
    if (!pick) break;
    conds = pick.conditions;
    cover = pick.cover;
    best = pick.low;
    depth += 1;
  }
  return conds.length && best >= floor ? conds : null;
}

/** Natural log of the gamma function (Lanczos, g = 7, n = 9). No maintained statistics package is a dependency here; this is the one function the exact binomial test needs. */
function lnGamma(x: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5)
    return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
  const y = x - 1;
  const a = c.slice(1).reduce((sum, ci, j) => sum + ci / (y + j + 1), c[0]);
  const t = y + 7.5;
  return (
    0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(a)
  );
}

/** Exact one-sided binomial p value: the chance of `k` or more errors in `n` cases when each case carries an error with chance `p0`. */
export function binomialUpperP(k: number, n: number, p0: number): number {
  if (k <= 0) return 1;
  if (k > n) return 0;
  const p = Math.min(Math.max(p0, 1e-12), 1 - 1e-12);
  const lp = Math.log(p);
  const lq = Math.log(1 - p);
  const lnN = lnGamma(n + 1);
  let sum = 0;
  const mean = n * p;
  for (let i = k; i <= n; i++) {
    const term = Math.exp(
      lnN - lnGamma(i + 1) - lnGamma(n - i + 1) + i * lp + (n - i) * lq,
    );
    sum += term;
    // Past the mean the terms only fall, so stop once they no longer move the sum.
    if (i > mean && term < sum * 1e-15) break;
  }
  return Math.min(1, sum);
}

/** Benjamini-Hochberg: which tests to call real while keeping the expected share of false calls among them at or under `q`. Returns the admitted flags in input order and the largest admitted p value. */
export function benjaminiHochberg(
  p: readonly number[],
  q: number,
): {admitted: boolean[]; cutoffP: number | null} {
  const order = p.map((v, i) => ({v, i})).sort((a, b) => a.v - b.v);
  const m = p.length;
  let cut = -1;
  order.forEach((o, r) => {
    if (o.v <= ((r + 1) / m) * q) cut = r;
  });
  const passed = order.slice(0, cut + 1);
  const passedIdx = new Set(passed.map(o => o.i));
  return {
    admitted: p.map((_, i) => passedIdx.has(i)),
    cutoffP: passed.at(-1)?.v ?? null,
  };
}

/** One rule tried by `learnRules`, with its earlier-case (`hit`, `tp`) and later-case (`vh`, `vp`) results and its binomial p value. */
interface Candidate {
  stratum: Stratum;
  conds: Condition[];
  hit: LabelledCase[];
  tp: ReturnType<typeof wilson>;
  vh: LabelledCase[];
  vp: ReturnType<typeof wilson>;
  valBase: number | null;
  p: number;
}

/** Why a tried rule was kept or dropped, in words for the model card. */
function reasonFor(
  t: Candidate,
  admitted: boolean,
  confirmed: boolean,
): string {
  if (!admitted)
    return t.hit.length < TRAIN_LIMITS.minSupport
      ? `only ${t.hit.length} earlier cases matched (need ${TRAIN_LIMITS.minSupport})`
      : `not admitted: its p value ${t.p.toExponential(1)} is above the false-discovery limit`;
  if (t.vh.length < TRAIN_LIMITS.minValidation)
    return `only ${t.vh.length} later cases matched (need ${TRAIN_LIMITS.minValidation})`;
  return confirmed
    ? 'passed the false-discovery check and held on later cases'
    : 'did not hold on later cases';
}

/** Admitted: passed the false-discovery pass with enough earlier cases. Kept: admitted and its later-case lower bound reaches the later base rate. */
function judge(
  t: Candidate,
  passedFdr: boolean,
): {admitted: boolean; kept: boolean; reason: string} {
  const admitted = passedFdr && t.hit.length >= TRAIN_LIMITS.minSupport;
  const confirmed =
    t.vh.length >= TRAIN_LIMITS.minValidation &&
    t.vp.estimate !== null &&
    t.valBase !== null &&
    (t.vp.low ?? 0) >= t.valBase;
  return {
    admitted,
    kept: admitted && confirmed,
    reason: reasonFor(t, admitted, confirmed),
  };
}

export function learnRules(o: TrainOptions): TrainResult {
  const warnings: string[] = [];
  const tried: Candidate[] = [];
  for (const stratum of STRATA) {
    let left = o.train.filter(c => stratumOf(c) === stratum);
    const val = o.validation.filter(c => stratumOf(c) === stratum);
    const base = rate(left) ?? 0;
    const floor = base;
    for (let i = 0; i < TRAIN_LIMITS.maxRulesPerStratum; i++) {
      const conds = growRule(left, floor);
      if (!conds) break;
      const hit = left.filter(c => conds.every(k => holds(c, k)));
      const tp = wilson(hit.filter(c => c.error).length, hit.length);
      const vh = val.filter(c => conds.every(k => holds(c, k)));
      const vp = wilson(
        vh.filter(c => c.error).length,
        vh.length,
        o.z ?? RULE_Z,
      );
      tried.push({
        stratum,
        conds,
        hit,
        tp,
        vh,
        vp,
        valBase: rate(val),
        p: binomialUpperP(hit.filter(c => c.error).length, hit.length, base),
      });
      const set = new Set(hit);
      left = left.filter(c => !set.has(c));
    }
    if (val.length < TRAIN_LIMITS.minValidation * 2)
      warnings.push(
        `Household size ${stratum}: only ${val.length} newer cases were available to test these rules. Check picks for this size by hand.`,
      );
  }
  // One false-discovery pass over every rule tried, so a search that tries many patterns cannot pass chance finds off as rules. The newer cases then confirm each admitted rule; they are never used to pick among rules.
  const fdr = benjaminiHochberg(
    tried.map(t => t.p),
    TRAIN_LIMITS.fdrQ,
  );
  const judged = tried.map((t, i) => ({
    t,
    i,
    ...judge(t, fdr.admitted.at(i) ?? false),
  }));
  // Rank the kept rules by the lower bound of their earlier-case precision, best first.
  const keptOrder = judged
    .filter(x => x.kept)
    .sort((a, b) => (b.t.tp.low ?? 0) - (a.t.tp.low ?? 0) || a.i - b.i);
  const rankOf = new Map(keptOrder.map((x, r) => [x.i, r + 1]));
  const rules: SecondLookRule[] = keptOrder.map(({t}, r) => ({
    rank: r + 1,
    role: 'core',
    stratum: t.stratum,
    pool: 'state',
    conditions: t.conds,
    text: text(t.conds),
    precisionTrain: t.tp.estimate ?? 0,
    precisionTrainLcb: t.tp.low ?? 0,
    dollarsPerFlagTrain:
      t.hit.reduce((s, c) => s + c.errorDollars, 0) / t.hit.length,
    nFlaggedState: t.hit.length,
  }));
  const evidence: LearnedRuleEvidence[] = judged.map(({t, i, ...j}) => ({
    rank: rankOf.get(i) ?? 0,
    stratum: t.stratum,
    text: text(t.conds),
    train: {n: t.hit.length, precision: t.tp.estimate ?? 0, low: t.tp.low ?? 0},
    validation: {n: t.vh.length, precision: t.vp.estimate, low: t.vp.low},
    pValue: t.p,
    admitted: j.admitted,
    kept: j.kept,
    reason: j.reason,
  }));
  const months1 = months(o.train);
  const months2 = months(o.validation);
  if (months1.length <= 4)
    warnings.push(
      `These rules come from ${months1.length} months of cases or fewer. Add more months before relying on them.`,
    );
  if (o.provenance === 'seeded')
    warnings.push(
      'Seeded labels: errors were planted in clean cases. This run tests the code only. It supports no claim about real accuracy.',
    );
  if (!rules.length)
    warnings.push(
      'No rule passed the false-discovery check and held on later cases. Nothing to deliver.',
    );
  const sha = createHash('sha256')
    .update(JSON.stringify(rules.map(r => [r.stratum, r.text])))
    .digest('hex');
  const card: ModelCard = {
    kind: 'second_look_learned_rules',
    provenance: o.provenance,
    claimAllowed: o.provenance === 'real',
    trainedOn: {n: o.train.length, months: months1, baseRate: rate(o.train)},
    validatedOn: {
      n: o.validation.length,
      months: months2,
      baseRate: rate(o.validation),
    },
    limits: TRAIN_LIMITS,
    baseline: {
      name: 'flag at random at the same rate',
      precision: rate(o.validation),
    },
    fdr: {q: TRAIN_LIMITS.fdrQ, tests: tried.length, cutoffP: fdr.cutoffP},
    rules: evidence,
    warnings,
  };
  return {list: {fileSha256: sha, rules}, card};
}
