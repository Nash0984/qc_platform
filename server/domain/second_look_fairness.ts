// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Fairness report and promotion gates for the Recheck flagged cases list, as pure evaluators. The report, per group the State names (aggregate only, minimum group size, insufficient_data state): the false-flag rate first (error-free households pulled for extra review), then recall, precision and the unavailable rate, each tested against the rest with Fisher's exact test, corrected with Holm over every test run, and counted only when the difference is at least 5 points. Cases with no group value are shown and never compared. Then the gate check a rule list must pass before it goes live (sample size, accuracy floor, availability, hold-out, health on labelled results, and an approver who is not the preparer). The fairness report is shown to the approver and never blocks.
 * @module domain/second_look_fairness
 * @see docs/SECOND_LOOK_DESIGN.md (Fairness and regulatory guardrails; Labels, validation and promotion; slice 7); X-16.3; X-16.4
 * @remarks
 * Data handled: group labels and outcome counts only. A report carries counts and rates, never a case key. Protected attributes are never screen inputs; groups here are for monitoring only.
 * Access: none - pure computation; the caller decides who may run or read it.
 */
import type {
  LabelledCase,
  BacktestResult,
  Interval,
} from "./second_look_backtest.js";
import { wilson } from "./second_look_backtest.js";
import { secondLookIndexed, type RuleIndex } from "./second_look_rules.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

export const MIN_GROUP_DEFAULT = 30;
/** Minimum errors (or flags) on each side before recall (or precision) is compared. */
export const MIN_GROUP_ERRORS = 10;

/** Log of the gamma function (Lanczos, g = 7), used for log binomial coefficients. */
function lgamma(x: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return (
    0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a)
  );
}
const logChoose = (n: number, k: number) =>
  lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1);
/** Two-sided Fisher exact test on the 2x2 table [[k1, n1 - k1], [k2, n2 - k2]]: the sum of the probabilities of every table at least as unlikely as the observed one. Exact at any count, so it replaces the z test for small groups. Null when either side is empty or the pooled rate is 0 or 1. */
export function fisherP(
  k1: number,
  n1: number,
  k2: number,
  n2: number,
): number | null {
  if (n1 === 0 || n2 === 0) return null;
  const K = k1 + k2,
    N = n1 + n2;
  if (K === 0 || K === N) return null;
  const lo = Math.max(0, K - n2),
    hi = Math.min(K, n1);
  const denom = logChoose(N, K);
  const logP = (x: number) => logChoose(n1, x) + logChoose(n2, K - x) - denom;
  const observed = logP(k1);
  let p = 0;
  for (let x = lo; x <= hi; x++) {
    const l = logP(x);
    if (l <= observed + 1e-9) p += Math.exp(l);
  }
  return Math.min(1, p);
}
/** Holm step-down correction: each p-value is adjusted for the number of tests actually run, so the chance of any false alarm across the whole report stays at alpha. Null entries are left null and not counted. */
export function holmAdjust(ps: (number | null)[]): (number | null)[] {
  const order = ps
    .map((p, i) => ({ p, i }))
    .filter((x): x is { p: number; i: number } => x.p !== null)
    .sort((a, b) => a.p - b.p);
  const m = order.length;
  const out: (number | null)[] = ps.map(() => null);
  let running = 0;
  order.forEach((x, rank) => {
    running = Math.max(running, Math.min(1, (m - rank) * x.p));
    out[x.i] = running;
  });
  return out;
}

export interface GroupRow {
  group: string;
  n: number;
  nScored: number;
  nUnavailable: number;
  nFlagged: number;
  flagRate: Interval;
  errorRate: Interval;
  precision: Interval;
  recall: Interval;
  /** Share of this group's error-free cases that the list flags: the extra review carried by households with nothing wrong. The first measure, because that is the harm. */
  falseFlagRate: Interval;
  /** This group's share of all flags: the review burden it carries. */
  burdenShare: number | null;
  status: "ok" | "insufficient_data";
}
export interface MeasureComparison {
  /** Difference between this group and all other scored cases, as a fraction (0.05 = 5 percentage points). Null when a side has too few cases to measure. */
  difference: number | null;
  /** Fisher exact two-sided p, before correction. */
  p: number | null;
  /** The same p after the Holm correction over every test in the report. */
  pAdjusted: number | null;
  /** True when the adjusted p is below 0.05 and the difference is at least the minimum that matters. */
  flagged: boolean;
}
export interface GroupComparison {
  group: string;
  /** Error-free cases flagged, this group against the rest. The measure that carries the burden. */
  falseFlag: MeasureComparison;
  /** Errors caught, this group against the rest. Lower means the list misses this group's errors. */
  recall: MeasureComparison;
  /** Share of flags that are errors, this group against the rest. Lower means the list is less accurate for this group. */
  precision: MeasureComparison;
  /** Cases the list cannot score, this group against the rest. A group the screen cannot score is also treated differently. */
  unavailable: MeasureComparison;
  /** Any of the four measures is flagged. */
  flagged: boolean;
}
export interface FairnessReport {
  groupName: string;
  minGroup: number;
  minErrors: number;
  /** Smallest difference, in percentage points as a fraction, that counts as a finding. Significance alone is not size. */
  minDifference: number;
  nCases: number;
  rows: GroupRow[];
  comparisons: GroupComparison[];
  /** Cases with no value for the group, reported but never compared. */
  nUngrouped: number;
  /** Plain-language findings, aggregate only. */
  findings: string[];
  /** True when at least two groups had enough data to compare. */
  comparable: boolean;
}

/** Smallest difference that counts: 5 percentage points. */
export const MIN_DIFFERENCE_DEFAULT = 0.05;
const UNGROUPED = "(no group recorded)";

export function fairnessReport(
  cases: readonly LabelledCase[],
  idx: RuleIndex,
  groupName: string,
  opts: { minGroup?: number; minDifference?: number } = {},
): FairnessReport {
  const minGroup = opts.minGroup ?? MIN_GROUP_DEFAULT;
  const minDifference = opts.minDifference ?? MIN_DIFFERENCE_DEFAULT;
  if (!Number.isInteger(minGroup) || minGroup < 1)
    throw new RangeError(
      "minimum group size must be a whole number of at least 1",
    );
  if (!(minDifference >= 0 && minDifference < 1))
    throw new RangeError(
      "minimum difference must be a fraction from 0 up to 1",
    );
  interface Acc {
    n: number;
    scored: number;
    unavail: number;
    flagged: number;
    errors: number;
    flaggedErrors: number;
  }
  const empty = (): Acc => ({
    n: 0,
    scored: 0,
    unavail: 0,
    flagged: 0,
    errors: 0,
    flaggedErrors: 0,
  });
  const acc = new Map<string, Acc>();
  let nUngrouped = 0;
  for (const c of cases) {
    const raw =
      c.groups && Object.hasOwn(c.groups, groupName)
        ? c.groups[groupName]
        : undefined;
    if (raw === undefined || raw === null || raw === "") nUngrouped += 1;
    const g = raw === undefined || raw === null || raw === "" ? UNGROUPED : raw;
    const a = acc.get(g) ?? empty();
    a.n += 1;
    const s = secondLookIndexed(idx, c.features);
    if (s.status === "unavailable") a.unavail += 1;
    else {
      a.scored += 1;
      if (c.error) a.errors += 1;
      if (s.status === "flagged") {
        a.flagged += 1;
        if (c.error) a.flaggedErrors += 1;
      }
    }
    acc.set(g, a);
  }
  const totalFlags = [...acc.values()].reduce((s, a) => s + a.flagged, 0);
  const names = [...acc.keys()].sort(comparePaths);
  const rows: GroupRow[] = names.map((g) => {
    const a = acc.get(g)!;
    const clean = a.scored - a.errors,
      falseFlags = a.flagged - a.flaggedErrors;
    return {
      group: g,
      n: a.n,
      nScored: a.scored,
      nUnavailable: a.unavail,
      nFlagged: a.flagged,
      flagRate: wilson(a.flagged, a.scored),
      errorRate: wilson(a.errors, a.scored),
      precision: wilson(a.flaggedErrors, a.flagged),
      recall: wilson(a.flaggedErrors, a.errors),
      falseFlagRate: wilson(falseFlags, clean),
      burdenShare: totalFlags ? a.flagged / totalFlags : null,
      status: g !== UNGROUPED && a.n >= minGroup ? "ok" : "insufficient_data",
    };
  });
  // Only real groups of at least minGroup cases are compared. Cases with no group are shown, never compared: they are not a group.
  const okNames = names.filter(
    (g) => g !== UNGROUPED && acc.get(g)!.n >= minGroup,
  );
  const total = [...acc.entries()]
    .filter(([g]) => g !== UNGROUPED)
    .map(([, a]) => a)
    .reduce(
      (t, a) => ({
        n: t.n + a.n,
        scored: t.scored + a.scored,
        unavail: t.unavail + a.unavail,
        flagged: t.flagged + a.flagged,
        errors: t.errors + a.errors,
        flaggedErrors: t.flaggedErrors + a.flaggedErrors,
      }),
      empty(),
    );
  const rate = (k: number, n: number) => (n ? k / n : null);
  const sub = (x: number | null, y: number | null) =>
    x === null || y === null ? null : x - y;
  // Every test is built first, then corrected together, so the correction divides by the true number of tests run.
  interface Raw {
    difference: number | null;
    p: number | null;
  }
  const raw = okNames.map((g) => {
    const a = acc.get(g)!;
    const r = {
      n: total.n - a.n,
      scored: total.scored - a.scored,
      unavail: total.unavail - a.unavail,
      flagged: total.flagged - a.flagged,
      errors: total.errors - a.errors,
      flaggedErrors: total.flaggedErrors - a.flaggedErrors,
    };
    const aClean = a.scored - a.errors,
      rClean = r.scored - r.errors;
    const aFalse = a.flagged - a.flaggedErrors,
      rFalse = r.flagged - r.flaggedErrors;
    const enoughErrors =
      a.errors >= MIN_GROUP_ERRORS && r.errors >= MIN_GROUP_ERRORS;
    const enoughFlags =
      a.flagged >= MIN_GROUP_ERRORS && r.flagged >= MIN_GROUP_ERRORS;
    const falseFlag: Raw =
      aClean && rClean
        ? {
            difference: sub(rate(aFalse, aClean), rate(rFalse, rClean)),
            p: fisherP(aFalse, aClean, rFalse, rClean),
          }
        : { difference: null, p: null };
    const recall: Raw = enoughErrors
      ? {
          difference: sub(
            rate(a.flaggedErrors, a.errors),
            rate(r.flaggedErrors, r.errors),
          ),
          p: fisherP(a.flaggedErrors, a.errors, r.flaggedErrors, r.errors),
        }
      : { difference: null, p: null };
    const precision: Raw = enoughFlags
      ? {
          difference: sub(
            rate(a.flaggedErrors, a.flagged),
            rate(r.flaggedErrors, r.flagged),
          ),
          p: fisherP(a.flaggedErrors, a.flagged, r.flaggedErrors, r.flagged),
        }
      : { difference: null, p: null };
    const unavailable: Raw = {
      difference: sub(rate(a.unavail, a.n), rate(r.unavail, r.n)),
      p: fisherP(a.unavail, a.n, r.unavail, r.n),
    };
    return { g, falseFlag, recall, precision, unavailable };
  });
  const adjusted = holmAdjust(
    raw.flatMap((x) => [
      x.falseFlag.p,
      x.recall.p,
      x.precision.p,
      x.unavailable.p,
    ]),
  );
  const finish = (x: Raw, pAdj: number | null): MeasureComparison => ({
    difference: x.difference,
    p: x.p,
    pAdjusted: pAdj,
    flagged:
      pAdj !== null &&
      pAdj < 0.05 &&
      x.difference !== null &&
      Math.abs(x.difference) >= minDifference,
  });
  const comparisons: GroupComparison[] = raw.map((x, i) => {
    const c = {
      group: x.g,
      falseFlag: finish(x.falseFlag, adjusted[4 * i]),
      recall: finish(x.recall, adjusted[4 * i + 1]),
      precision: finish(x.precision, adjusted[4 * i + 2]),
      unavailable: finish(x.unavailable, adjusted[4 * i + 3]),
      flagged: false,
    };
    c.flagged =
      c.falseFlag.flagged ||
      c.recall.flagged ||
      c.precision.flagged ||
      c.unavailable.flagged;
    return c;
  });
  const pts = (d: number | null) =>
    `${Math.abs((d ?? 0) * 100).toFixed(0)} points`;
  const findings: string[] = [];
  if (nUngrouped)
    findings.push(
      `${nUngrouped} ${nUngrouped === 1 ? "case has" : "cases have"} no ${groupName} recorded. They are shown and not compared.`,
    );
  for (const r of rows)
    if (r.group !== UNGROUPED && r.status === "insufficient_data")
      findings.push(
        `${r.group}: only ${r.n} cases, below the minimum of ${minGroup}; not compared.`,
      );
  for (const c of comparisons) {
    if (c.falseFlag.flagged)
      findings.push(
        `${c.group}: households with no error are flagged ${pts(c.falseFlag.difference)} ${c.falseFlag.difference! > 0 ? "more" : "less"} often than other groups. They carry ${c.falseFlag.difference! > 0 ? "more" : "less"} of the extra review.`,
      );
    if (c.recall.flagged)
      findings.push(
        `${c.group}: the list finds ${pts(c.recall.difference)} ${c.recall.difference! > 0 ? "more" : "fewer"} of this group's errors than of other groups' errors.`,
      );
    if (c.precision.flagged)
      findings.push(
        `${c.group}: a flag in this group is ${pts(c.precision.difference)} ${c.precision.difference! > 0 ? "more" : "less"} often a real error than in other groups.`,
      );
    if (c.unavailable.flagged)
      findings.push(
        `${c.group}: ${pts(c.unavailable.difference)} ${c.unavailable.difference! > 0 ? "more" : "fewer"} of this group's cases cannot be scored than in other groups.`,
      );
  }
  return {
    groupName,
    minGroup,
    minErrors: MIN_GROUP_ERRORS,
    minDifference,
    nCases: cases.length,
    rows,
    comparisons,
    nUngrouped,
    findings,
    comparable: okNames.length >= 2,
  };
}

const DEFAULT_LIFT_Z = { alpha: 1.6449, power: 0.8416 };

/** Flagged cases needed to show that precision beats the base error rate by the given factor (one-sided, normal approximation). Recorded in the promotion policy so the minimum sample has a stated basis. */
export function minFlaggedForLift(
  baseRate: number,
  lift: number,
  z = DEFAULT_LIFT_Z,
): number {
  const p1 = baseRate * lift;
  if (!(baseRate > 0 && baseRate < 1) || !(lift > 1) || p1 >= 1)
    throw new RangeError(
      "needs 0 < base rate < 1 and a lift above 1 that keeps precision below 1",
    );
  const n =
    ((z.alpha * Math.sqrt(baseRate * (1 - baseRate)) +
      z.power * Math.sqrt(p1 * (1 - p1))) /
      (p1 - baseRate)) **
    2;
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
export interface Gate {
  id:
    | "sample"
    | "accuracy"
    | "availability"
    | "holdout"
    | "health"
    | "separation";
  pass: boolean;
  detail: string;
}

/** Every gate is reported, so a person sees all that failed, not only the first. A missing piece of evidence fails its gate. */
export function evaluatePromotion(
  ev: PromotionEvidence,
  policy: PromotionPolicy,
  options: { soloOwnerApproval?: boolean } = {},
): { pass: boolean; gates: Gate[] } {
  const b = ev.holdout ?? ev.backtest;
  const pct = (x: number | null) =>
    x === null ? "n/a" : `${(x * 100).toFixed(1)}%`;
  const gates: Gate[] = [];
  gates.push({
    id: "sample",
    pass: b.nScored >= policy.minScored && b.nFlagged >= policy.minFlagged,
    detail: `${b.nScored} scored (need ${policy.minScored}) and ${b.nFlagged} flagged (need ${policy.minFlagged})`,
  });
  const liftOk = b.liftLow !== null && b.liftLow >= policy.minLiftLow;
  gates.push({
    id: "accuracy",
    pass: liftOk,
    detail: `precision ${pct(b.precision.estimate)} (95% low ${pct(b.precision.low)}) against base rate ${pct(b.baseRate.estimate)}; lift low end ${b.liftLow === null ? "n/a" : b.liftLow.toFixed(2)} (need ${policy.minLiftLow})`,
  });
  const unShare = b.nCases ? b.nUnavailable / b.nCases : 1;
  gates.push({
    id: "availability",
    pass: b.nCases > 0 && unShare <= policy.maxUnavailableShare,
    detail: `${pct(unShare)} of cases could not be scored (limit ${pct(policy.maxUnavailableShare)})`,
  });
  gates.push({
    id: "holdout",
    pass: ev.holdout !== null,
    detail: ev.holdout
      ? `evaluated on a held-out year (${ev.holdout.nCases} cases)`
      : "no held-out year: the back-test was run on the data the list was judged on",
  });
  let hOk = true;
  let hDetail = "not required (first activation)";
  if (policy.requireHealth) {
    const h = ev.health;
    const base = ev.backtest.precision.estimate;
    hOk =
      !!h &&
      h.labelled >= policy.minFlagged &&
      h.rollingPrecision !== null &&
      base !== null &&
      h.rollingPrecision >= base - policy.healthTolerance;
    hDetail = !h
      ? "no labelled production results"
      : `${h.labelled} labelled; rolling precision ${pct(h.rollingPrecision)} against ${pct(base)} in the back-test`;
  }
  gates.push({ id: "health", pass: hOk, detail: hDetail });
  gates.push({
    id: "separation",
    pass:
      !!ev.preparedBy &&
      !!ev.approverId &&
      (ev.preparedBy !== ev.approverId || !!options.soloOwnerApproval),
    detail:
      options.soloOwnerApproval && ev.preparedBy === ev.approverId
        ? "explicit solo software-owner approval; not an independent review"
        : ev.preparedBy === ev.approverId
          ? "the approver prepared this evidence"
          : "approver differs from preparer",
  });
  return { pass: gates.every((g) => g.pass), gates };
}
