// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Fairness report and promotion gates for the extra check list, as pure evaluators: flag rate, error rate, precision, recall and review burden per group the State names (aggregate only, with a minimum group size and an insufficient_data state), a two-proportion test of each group against the rest, and the gate check a rule list must pass before it goes live (sample size, accuracy floor, availability, hold-out, fairness evidence, health on labelled results, and an approver who is not the preparer).
 * @module domain/secondLookFairness
 * @see docs/SECOND_LOOK_DESIGN.md (Fairness and regulatory guardrails; Labels, validation and promotion; slice 7); X-16.3; X-16.4
 * @remarks
 * Data handled: group labels and outcome counts only. A report carries counts and rates, never a case key. Protected attributes are never screen inputs; groups here are for monitoring only.
 * Access: none - pure computation; the caller decides who may run or read it.
 */
import type { LabelledCase, BacktestResult, Interval } from './secondLookBacktest.js';
import { wilson } from './secondLookBacktest.js';
import { secondLookIndexed, type RuleIndex } from './secondLookRules.js';

export const MIN_GROUP_DEFAULT = 30;
/** Minimum errors in a group before its recall is compared. */
export const MIN_GROUP_ERRORS = 10;

/** Standard normal CDF (Abramowitz and Stegun 7.1.26 on erf; absolute error under 1.5e-7). */
export function normalCdf(z: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}
/** Two-sided p-value for a two-proportion z test with a pooled estimate. Null when either side is empty or the pooled rate is 0 or 1 (nothing to test). */
export function twoProportionP(k1: number, n1: number, k2: number, n2: number): number | null {
  if (n1 === 0 || n2 === 0) return null;
  const p = (k1 + k2) / (n1 + n2);
  if (p === 0 || p === 1) return null;
  const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  const z = (k1 / n1 - k2 / n2) / se;
  return 2 * (1 - normalCdf(Math.abs(z)));
}

export interface GroupRow {
  group: string; n: number; nScored: number; nUnavailable: number; nFlagged: number;
  flagRate: Interval; errorRate: Interval; precision: Interval; recall: Interval;
  /** This group's share of all flags: the review burden it carries. */
  burdenShare: number | null;
  status: 'ok' | 'insufficient_data';
}
export interface GroupComparison {
  group: string;
  /** Flag-rate difference against all other scored cases (percentage points as a fraction), and its two-sided p. */
  flagRateDifference: number | null; flagRateP: number | null;
  /** Recall difference against all others, when both sides have enough errors. */
  recallDifference: number | null; recallP: number | null;
  /** Unavailable-rate difference: a group the screen cannot score is also treated differently. */
  unavailableRateDifference: number | null; unavailableP: number | null;
  /** Significant after correcting for the number of groups compared (Bonferroni, 0.05). */
  flagged: boolean;
}
export interface FairnessReport {
  groupName: string; minGroup: number; nCases: number; rows: GroupRow[]; comparisons: GroupComparison[];
  /** Plain-language findings, aggregate only. */
  findings: string[];
  /** True when at least two groups had enough data to compare. */
  comparable: boolean;
}

export function fairnessReport(cases: readonly LabelledCase[], idx: RuleIndex, groupName: string, opts: { minGroup?: number } = {}): FairnessReport {
  const minGroup = opts.minGroup ?? MIN_GROUP_DEFAULT;
  if (!Number.isInteger(minGroup) || minGroup < 1) throw new RangeError('minimum group size must be a whole number of at least 1');
  type Acc = { n: number; scored: number; unavail: number; flagged: number; errors: number; flaggedErrors: number };
  const acc = new Map<string, Acc>();
  for (const c of cases) {
    const g = c.groups?.[groupName] ?? 'unknown';
    const a = acc.get(g) ?? { n: 0, scored: 0, unavail: 0, flagged: 0, errors: 0, flaggedErrors: 0 };
    a.n += 1;
    const s = secondLookIndexed(idx, c.features);
    if (s.status === 'unavailable') a.unavail += 1;
    else { a.scored += 1; if (c.error) a.errors += 1; if (s.status === 'flagged') { a.flagged += 1; if (c.error) a.flaggedErrors += 1; } }
    acc.set(g, a);
  }
  const totalFlags = [...acc.values()].reduce((s, a) => s + a.flagged, 0);
  const names = [...acc.keys()].sort();
  const rows: GroupRow[] = names.map((g) => {
    const a = acc.get(g)!;
    return { group: g, n: a.n, nScored: a.scored, nUnavailable: a.unavail, nFlagged: a.flagged, flagRate: wilson(a.flagged, a.scored), errorRate: wilson(a.errors, a.scored),
      precision: wilson(a.flaggedErrors, a.flagged), recall: wilson(a.flaggedErrors, a.errors), burdenShare: totalFlags ? a.flagged / totalFlags : null,
      status: a.n >= minGroup ? 'ok' : 'insufficient_data' };
  });
  const okNames = names.filter((g) => acc.get(g)!.n >= minGroup);
  const total = [...acc.values()].reduce((t, a) => ({ n: t.n + a.n, scored: t.scored + a.scored, unavail: t.unavail + a.unavail, flagged: t.flagged + a.flagged, errors: t.errors + a.errors, flaggedErrors: t.flaggedErrors + a.flaggedErrors }),
    { n: 0, scored: 0, unavail: 0, flagged: 0, errors: 0, flaggedErrors: 0 });
  const alpha = 0.05 / Math.max(1, okNames.length);
  const comparisons: GroupComparison[] = okNames.map((g) => {
    const a = acc.get(g)!;
    const rest = { scored: total.scored - a.scored, flagged: total.flagged - a.flagged, errors: total.errors - a.errors, flaggedErrors: total.flaggedErrors - a.flaggedErrors, n: total.n - a.n, unavail: total.unavail - a.unavail };
    const rate = (k: number, n: number) => (n ? k / n : null);
    const sub = (x: number | null, y: number | null) => (x === null || y === null ? null : x - y);
    const flagP = twoProportionP(a.flagged, a.scored, rest.flagged, rest.scored);
    const enough = a.errors >= MIN_GROUP_ERRORS && rest.errors >= MIN_GROUP_ERRORS;
    const recP = enough ? twoProportionP(a.flaggedErrors, a.errors, rest.flaggedErrors, rest.errors) : null;
    const unP = twoProportionP(a.unavail, a.n, rest.unavail, rest.n);
    return { group: g, flagRateDifference: sub(rate(a.flagged, a.scored), rate(rest.flagged, rest.scored)), flagRateP: flagP,
      recallDifference: enough ? sub(rate(a.flaggedErrors, a.errors), rate(rest.flaggedErrors, rest.errors)) : null, recallP: recP,
      unavailableRateDifference: sub(rate(a.unavail, a.n), rate(rest.unavail, rest.n)), unavailableP: unP,
      flagged: [flagP, recP, unP].some((p) => p !== null && p < alpha) };
  });
  const findings: string[] = [];
  for (const r of rows) if (r.status === 'insufficient_data') findings.push(`${r.group}: only ${r.n} cases, below the minimum of ${minGroup}; not compared`);
  for (const c of comparisons) if (c.flagged) findings.push(`${c.group}: differs from the other groups on flag rate, recall or unavailable rate (p below ${alpha.toFixed(4)})`);
  return { groupName, minGroup, nCases: cases.length, rows, comparisons, findings, comparable: okNames.length >= 2 };
}

/** Flagged cases needed to show that precision beats the base error rate by the given factor (one-sided, normal approximation). Recorded in the promotion policy so the minimum sample has a stated basis. */
export function minFlaggedForLift(baseRate: number, lift: number, z = { alpha: 1.6449, power: 0.8416 }): number {
  const p1 = baseRate * lift;
  if (!(baseRate > 0 && baseRate < 1) || !(lift > 1) || p1 >= 1) throw new RangeError('needs 0 < base rate < 1 and a lift above 1 that keeps precision below 1');
  const n = ((z.alpha * Math.sqrt(baseRate * (1 - baseRate)) + z.power * Math.sqrt(p1 * (1 - p1))) / (p1 - baseRate)) ** 2;
  return Math.ceil(n);
}

export interface PromotionPolicy {
  /** Minimum scored cases in the evaluated back-test. */
  minScored: number;
  /** Minimum flagged cases (from minFlaggedForLift, recorded with its inputs). */
  minFlagged: number;
  /** The lower end of precision must beat the base error rate by this factor. 1 means beat it at all. */
  minLiftLow: number;
  /** Largest share of cases the list may be unable to score. */
  maxUnavailableShare: number;
  /** Fairness evidence is required. */
  requireFairness: boolean;
  /** True when replacing a list already live: labelled production results must show it is healthy. */
  requireHealth: boolean;
  /** Largest drop of rolling precision below the back-test precision that still counts as green. */
  healthTolerance: number;
}
export interface PromotionEvidence {
  backtest: BacktestResult;
  /** The latest year held out, scored separately. */
  holdout: BacktestResult | null;
  fairness: FairnessReport | null;
  health: { labelled: number; rollingPrecision: number | null } | null;
  preparedBy: string;
  approverId: string;
}
export interface Gate { id: 'sample' | 'accuracy' | 'availability' | 'holdout' | 'fairness' | 'health' | 'separation'; pass: boolean; detail: string }

/** Every gate is reported, so a person sees all that failed, not only the first. A missing piece of evidence fails its gate. */
export function evaluatePromotion(ev: PromotionEvidence, policy: PromotionPolicy): { pass: boolean; gates: Gate[] } {
  const b = ev.holdout ?? ev.backtest;
  const pct = (x: number | null) => (x === null ? 'n/a' : `${(x * 100).toFixed(1)}%`);
  const gates: Gate[] = [];
  gates.push({ id: 'sample', pass: b.nScored >= policy.minScored && b.nFlagged >= policy.minFlagged,
    detail: `${b.nScored} scored (need ${policy.minScored}) and ${b.nFlagged} flagged (need ${policy.minFlagged})` });
  const liftOk = b.liftLow !== null && b.liftLow >= policy.minLiftLow;
  gates.push({ id: 'accuracy', pass: liftOk, detail: `precision ${pct(b.precision.estimate)} (95% low ${pct(b.precision.low)}) against base rate ${pct(b.baseRate.estimate)}; lift low end ${b.liftLow === null ? 'n/a' : b.liftLow.toFixed(2)} (need ${policy.minLiftLow})` });
  const unShare = b.nCases ? b.nUnavailable / b.nCases : 1;
  gates.push({ id: 'availability', pass: b.nCases > 0 && unShare <= policy.maxUnavailableShare, detail: `${pct(unShare)} of cases could not be scored (limit ${pct(policy.maxUnavailableShare)})` });
  gates.push({ id: 'holdout', pass: ev.holdout !== null, detail: ev.holdout ? `evaluated on a held-out year (${ev.holdout.nCases} cases)` : 'no held-out year: the back-test was run on the data the list was judged on' });
  const fOk = !policy.requireFairness || (ev.fairness !== null && ev.fairness.comparable && !ev.fairness.comparisons.some((c) => c.flagged));
  gates.push({ id: 'fairness', pass: fOk, detail: !policy.requireFairness ? 'not required' : ev.fairness === null ? 'no fairness report' : !ev.fairness.comparable ? 'fewer than two groups had enough data to compare' : ev.fairness.comparisons.some((c) => c.flagged) ? ev.fairness.findings.join('; ') : 'no group differs after correction' });
  let hOk = true; let hDetail = 'not required (first activation)';
  if (policy.requireHealth) {
    const h = ev.health; const base = ev.backtest.precision.estimate;
    hOk = !!h && h.labelled >= policy.minFlagged && h.rollingPrecision !== null && base !== null && h.rollingPrecision >= base - policy.healthTolerance;
    hDetail = !h ? 'no labelled production results' : `${h.labelled} labelled; rolling precision ${pct(h.rollingPrecision)} against ${pct(base)} in the back-test`;
  }
  gates.push({ id: 'health', pass: hOk, detail: hDetail });
  gates.push({ id: 'separation', pass: !!ev.preparedBy && !!ev.approverId && ev.preparedBy !== ev.approverId, detail: ev.preparedBy === ev.approverId ? 'the approver prepared this evidence' : 'approver differs from preparer' });
  return { pass: gates.every((g) => g.pass), gates };
}
