// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Back-test of a second-look rule list against cases whose final QC result is known: how many it flags, precision, recall, lift over the base error rate and share of error dollars caught, each with a Wilson interval, plus a held-out latest year and a side-by-side comparison of two lists. Pure functions; cases the screen could not score are counted apart and never read as correct or incorrect.
 * @module domain/second_look_backtest
 * @see docs/SECOND_LOOK_DESIGN.md (Labels, validation and promotion; slice 6); X-16.1
 * @remarks
 * Data handled: certified-record features and the final QC outcome per case, keyed by an opaque case key; results are aggregate counts and rates with no case keys.
 * Access: none - pure computation; the caller decides who may run or read it.
 */
import type {FeatureSet} from './second_look_features.js';
import {secondLookIndexed, type RuleIndex} from './second_look_rules.js';

/** A sampled case as it stood at certification, with its final QC result. Only random-sample cases may be used as labels (cases sent for extra review by the screen never are). */
export interface LabelledCase {
  key: string;
  /** Sample month, YYYY-MM. */
  month: string;
  features: FeatureSet;
  /** The final QC result found an error (any direction). */
  error: boolean;
  /** Absolute dollars of error found, whole dollars. Zero when there was none. */
  errorDollars: number;
  /** Group name to group value (for the fairness report), e.g. { household: '4+' }. Aggregate use only. */
  groups?: Record<string, string>;
  /** FNS 380-1 element codes of the error found. Present only on error cases, and only when the source reports them. */
  elements?: string[];
  /** FNS 380-1 error direction, when the source has a usable Item 8 result. */
  errorDirection?: 'over' | 'under' | 'ineligible';
}

export interface Interval {
  estimate: number | null;
  low: number | null;
  high: number | null;
  n: number;
}

/** Wilson score interval for k of n (z = 1.96, 95 percent). With n = 0 every figure is null: no data is never a zero. */
export function wilson(k: number, n: number, z = 1.96): Interval {
  if (!Number.isInteger(k) || !Number.isInteger(n) || n < 0 || k < 0 || k > n)
    throw new RangeError('wilson needs 0 <= k <= n, both whole numbers');
  if (n === 0) return {estimate: null, low: null, high: null, n: 0};
  const p = k / n;
  const z2 = z * z;
  const centre = (p + z2 / (2 * n)) / (1 + z2 / n);
  const half =
    (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
  return {
    estimate: p,
    low: Math.max(0, centre - half),
    high: Math.min(1, centre + half),
    n,
  };
}

export interface BacktestResult {
  nCases: number;
  /** Cases the list could check (flagged or not flagged). */
  nScored: number;
  nUnavailable: number;
  /** Errors among the unavailable cases: the screen cannot help with these, so they are shown, not hidden. */
  nUnavailableErrors: number;
  nFlagged: number;
  /** Scored cases split into true/false positives and negatives. */
  confusion: {
    truePositive: number;
    falsePositive: number;
    falseNegative: number;
    trueNegative: number;
  };
  flagRate: Interval;
  /** Error rate among scored cases. */
  baseRate: Interval;
  /** Errors among flagged cases. */
  precision: Interval;
  /** Share of non-error cases that were flagged. */
  falseFlagRate: Interval;
  /** Share of non-error cases that were not flagged. */
  specificity: Interval;
  /** Flagged errors among all scored errors. */
  recall: Interval;
  /** precision / base rate; null when either is missing or the base rate is zero. */
  lift: number | null;
  /** Lower end of precision over the base rate: the figure to rely on. */
  liftLow: number | null;
  /** Error dollars in flagged cases over error dollars in all scored cases; null when there are none. */
  dollarRecall: number | null;
  /** Error dollars per flagged case. */
  dollarsPerFlag: number | null;
  /** Directional error counts and supported dollar totals; unknown remains explicit. */
  errorDirections: Record<
    'over' | 'under' | 'ineligible' | 'unknown',
    {
      errors: number;
      flaggedErrors: number;
      recall: Interval;
      errorDollars: number;
      flaggedErrorDollars: number;
      dollarRecall: number | null;
    }
  >;
}

export function backtest(
  cases: readonly LabelledCase[],
  idx: RuleIndex,
): BacktestResult {
  let scored = 0;
  let unavailable = 0;
  let unavailableErrors = 0;
  let flagged = 0;
  let errors = 0;
  let flaggedErrors = 0;
  let dollarsAll = 0;
  let dollarsFlagged = 0;
  const directionCounts = Object.fromEntries(
    (['over', 'under', 'ineligible', 'unknown'] as const).map(direction => [
      direction,
      {errors: 0, flaggedErrors: 0, errorDollars: 0, flaggedErrorDollars: 0},
    ]),
  ) as Record<
    'over' | 'under' | 'ineligible' | 'unknown',
    {
      errors: number;
      flaggedErrors: number;
      errorDollars: number;
      flaggedErrorDollars: number;
    }
  >;
  for (const c of cases) {
    if (!Number.isFinite(c.errorDollars) || c.errorDollars < 0)
      throw new RangeError('errorDollars must be a number of at least 0');
    const s = secondLookIndexed(idx, c.features);
    if (s.status === 'unavailable') {
      unavailable += 1;
      if (c.error) unavailableErrors += 1;
      continue;
    }
    scored += 1;
    if (c.error) {
      errors += 1;
      dollarsAll += c.errorDollars;
      const direction = c.errorDirection ?? 'unknown';
      const counts = directionCounts[direction];
      counts.errors += 1;
      counts.errorDollars += c.errorDollars;
      if (s.status === 'flagged') {
        counts.flaggedErrors += 1;
        counts.flaggedErrorDollars += c.errorDollars;
      }
    }
    if (s.status === 'flagged') {
      flagged += 1;
      if (c.error) {
        flaggedErrors += 1;
        dollarsFlagged += c.errorDollars;
      }
    }
  }
  const base = wilson(errors, scored);
  const prec = wilson(flaggedErrors, flagged);
  const lift =
    prec.estimate !== null && base.estimate
      ? prec.estimate / base.estimate
      : null;
  const liftLow =
    prec.low !== null && base.estimate ? prec.low / base.estimate : null;
  const falseFlags = flagged - flaggedErrors;
  const nonErrors = scored - errors;
  const errorDirections = Object.fromEntries(
    Object.entries(directionCounts).map(([direction, counts]) => [
      direction,
      {
        ...counts,
        recall: wilson(counts.flaggedErrors, counts.errors),
        dollarRecall:
          counts.errorDollars > 0
            ? counts.flaggedErrorDollars / counts.errorDollars
            : null,
      },
    ]),
  ) as BacktestResult['errorDirections'];
  return {
    nCases: cases.length,
    nScored: scored,
    nUnavailable: unavailable,
    nUnavailableErrors: unavailableErrors,
    nFlagged: flagged,
    confusion: {
      truePositive: flaggedErrors,
      falsePositive: falseFlags,
      falseNegative: errors - flaggedErrors,
      trueNegative: nonErrors - falseFlags,
    },
    flagRate: wilson(flagged, scored),
    baseRate: base,
    precision: prec,
    falseFlagRate: wilson(falseFlags, nonErrors),
    specificity: wilson(nonErrors - falseFlags, nonErrors),
    recall: wilson(flaggedErrors, errors),
    lift,
    liftLow,
    dollarRecall: dollarsAll > 0 ? dollarsFlagged / dollarsAll : null,
    dollarsPerFlag: flagged ? dollarsFlagged / flagged : null,
    errorDirections,
  };
}

/** Splits off the latest calendar year of sample months as the hold-out. Null when the cases cover one year or fewer, because nothing can then be held out. */
export function holdOutLatestYear(
  cases: readonly LabelledCase[],
): {train: LabelledCase[]; holdout: LabelledCase[]; year: string} | null {
  const years = [...new Set(cases.map(c => c.month.slice(0, 4)))].sort();
  if (years.length < 2) return null;
  const year = years[years.length - 1];
  return {
    train: cases.filter(c => c.month.slice(0, 4) !== year),
    holdout: cases.filter(c => c.month.slice(0, 4) === year),
    year,
  };
}

export interface ListComparison {
  a: BacktestResult;
  b: BacktestResult;
  sameCases: number;
  precisionDifference: number | null;
  dollarRecallDifference: number | null;
}
/** Both lists on the same cases, as upstream recommends: national-only against blended. */
export function compareLists(
  cases: readonly LabelledCase[],
  a: RuleIndex,
  b: RuleIndex,
): ListComparison {
  const ra = backtest(cases, a);
  const rb = backtest(cases, b);
  const diff = (x: number | null, y: number | null) =>
    x === null || y === null ? null : x - y;
  return {
    a: ra,
    b: rb,
    sameCases: cases.length,
    precisionDifference: diff(ra.precision.estimate, rb.precision.estimate),
    dollarRecallDifference: diff(ra.dollarRecall, rb.dollarRecall),
  };
}
