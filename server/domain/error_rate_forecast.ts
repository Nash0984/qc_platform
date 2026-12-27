// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Forecasts the State's next-month case error rate from finished monthly results: three plain methods are tried on the State's own past months (back-test), the one with the smallest average miss is used, and the forecast comes with the method, the evidence behind it and a range. Pure functions; every rate shows how many cases stand behind it.
 * @module domain/error_rate_forecast
 * @see X-16.7; 7 CFR 275.23
 * @remarks
 * Data handled: monthly counts of finished reviews and reviews with an error, no household or worker detail.
 * Access: none - pure computation; the report route decides who may read it.
 */
import { wilson, type Interval } from "./second_look_backtest.js";

export interface MonthCount {
  month: string;
  cases: number;
  errors: number;
}
export type MethodId =
  "last_month" | "pooled_3" | "pooled_6" | "damped_trend" | "seasonal_naive";
export const METHODS: Record<MethodId, string> = {
  last_month: "Same as last month",
  pooled_3: "Average of the last 3 months (all cases pooled)",
  pooled_6: "Average of the last 6 months (all cases pooled)",
  damped_trend: "Damped linear trend (Holt, fitted on agency history)",
  seasonal_naive: "Same calendar month last year (seasonal naive)",
};
const CORE_METHODS: readonly MethodId[] = [
  "last_month",
  "pooled_3",
  "pooled_6",
  "damped_trend",
];
const WINDOW: Record<MethodId, number> = {
  last_month: 1,
  pooled_3: 3,
  pooled_6: 6,
  damped_trend: 6,
  seasonal_naive: 12,
};
/** Minimum out-of-sample residuals required before reporting an empirical future prediction interval. */
export const MIN_PREDICTION_INTERVAL_RESIDUALS = 4;

/** Damped Holt linear trend over non-empty monthly rates; alpha/beta selected by grid search on prefix SSE (no hardcoded seasonal factors). */
function predictDampedTrendRate(
  history: readonly MonthCount[],
  lead: number,
): number | null {
  const rates = history
    .filter((m) => m.cases > 0)
    .map((m) => m.errors / m.cases);
  if (rates.length < 3) return null;
  const phi = 0.85;
  let bestSse = Infinity;
  let bestLevel = rates[rates.length - 1];
  let bestTrend = 0;
  for (const alpha of [0.2, 0.4, 0.6, 0.8]) {
    for (const beta of [0.05, 0.15, 0.3]) {
      let level = rates[0];
      let trend = rates[1] - rates[0];
      let sse = 0;
      for (let t = 1; t < rates.length; t++) {
        const pred = Math.min(1, Math.max(0, level + phi * trend));
        const err = rates[t] - pred;
        sse += err * err;
        const prevLevel = level;
        level = alpha * rates[t] + (1 - alpha) * (level + phi * trend);
        trend = beta * (level - prevLevel) + (1 - beta) * phi * trend;
      }
      if (sse < bestSse) {
        bestSse = sse;
        bestLevel = level;
        bestTrend = trend;
      }
    }
  }
  let dampingSum = 0;
  for (let h = 1; h <= lead; h++) dampingSum += phi ** h;
  return Math.min(1, Math.max(0, bestLevel + dampingSum * bestTrend));
}

/** Rate predicted for the month `lead` steps after `history`. Null when there is not enough history or no cases. */
export function predict(
  method: MethodId,
  history: readonly MonthCount[],
  lead = 1,
): number | null {
  if (method === "damped_trend") return predictDampedTrendRate(history, lead);
  if (method === "seasonal_naive") {
    const idx = history.length - (12 - (lead - 1));
    if (idx < 0 || idx >= history.length) return null;
    const sameLastYear = history[idx];
    return sameLastYear.cases > 0
      ? sameLastYear.errors / sameLastYear.cases
      : null;
  }
  const w = history.slice(-WINDOW[method]);
  const n = w.reduce((s, m) => s + m.cases, 0);
  return n > 0 ? w.reduce((s, m) => s + m.errors, 0) / n : null;
}

export interface PredictionInterval {
  /** Nominal coverage level (0.80 when 4-18 residuals; 0.95 when >= 19 residuals). */
  level: number;
  low: number;
  high: number;
  residuals: number;
  note: string;
}

/** Distribution-free empirical prediction interval from out-of-sample absolute residuals (split-conformal quantile). */
export function empiricalPredictionInterval(
  estimate: number,
  absResiduals: readonly number[],
  bounds: { min: number; max: number },
): PredictionInterval | null {
  const n = absResiduals.length;
  if (n < MIN_PREDICTION_INTERVAL_RESIDUALS) return null;
  const sorted = [...absResiduals].sort((a, b) => a - b);
  const level = n >= 19 ? 0.95 : 0.8;
  const idx = Math.min(n - 1, Math.max(0, Math.ceil(level * (n + 1)) - 1));
  const radius = sorted[idx];
  return {
    level,
    low: Math.max(bounds.min, estimate - radius),
    high: Math.min(bounds.max, estimate + radius),
    residuals: n,
    note: `Empirical ${Math.round(level * 100)}% prediction interval from ${n} out-of-sample rolling-origin forecast errors (half-width ${(radius * (bounds.max <= 1 ? 100 : 1)).toFixed(1)}${bounds.max <= 1 ? " percentage points" : ""}).`,
  };
}

export interface BacktestRow {
  month: string;
  actual: number;
  predicted: number;
  error: number;
}
export interface MethodScore {
  method: MethodId;
  label: string;
  periods: number;
  mape: number | null;
  bias: number | null;
  meanAbsoluteError: number | null;
  rows: BacktestRow[];
}

/** Fewer closed cases than this in a month makes its rate a thin sample: shown, never used to rank methods. */
export const THIN_CASES = 20;
/** A back-test with this many usable months or fewer is weak evidence. */
export const WEAK_PERIODS = 4;

/** All eligible methods use identical targets after the shared lookback window, at the deployment horizon. MAE includes zero-error outcomes; legacy MAPE is informational only. */
export function backtestMethod(
  method: MethodId,
  months: readonly MonthCount[],
  lead = 1,
  eligibleMethods: readonly MethodId[] = CORE_METHODS,
): MethodScore {
  const rows: BacktestRow[] = [];
  const startIdx =
    (eligibleMethods.includes("seasonal_naive") ? 12 : 6) + lead - 1;
  // Identical targets and full calendar windows for all competing methods.
  for (let i = startIdx; i < months.length; i++) {
    const m = months[i];
    if (m.cases < THIN_CASES) continue;
    const history = months.slice(0, i - lead + 1);
    const preds = new Map(
      eligibleMethods.map((candidate) => [
        candidate,
        predict(candidate, history, lead),
      ]),
    );
    if ([...preds.values()].some((p) => p === null)) continue;
    const p = preds.get(method) ?? predict(method, history, lead);
    if (p === null) continue;
    const actual = m.errors / m.cases;
    rows.push({ month: m.month, actual, predicted: p, error: p - actual });
  }
  const usable = rows.filter((r) => r.actual > 0);
  return {
    method,
    label: METHODS[method],
    periods: rows.length,
    mape: usable.length
      ? usable.reduce((s, r) => s + Math.abs(r.error) / r.actual, 0) /
        usable.length
      : null,
    bias: rows.length
      ? rows.reduce((s, r) => s + r.error, 0) / rows.length
      : null,
    meanAbsoluteError: rows.length
      ? rows.reduce((s, r) => s + Math.abs(r.error), 0) / rows.length
      : null,
    rows,
  };
}

export interface Forecast {
  /** The month the forecast is for. */
  forMonth: string | null;
  method: MethodId | null;
  methodLabel: string | null;
  rate: number | null;
  /** Number of closed cases in the pooled window the winning method used, or null when no forecast is made. */
  windowCases: number | null;
  /** 95 percent Wilson range for the pooled window the method used. It reflects sample size only; month-to-month swings can be wider, see `observedMonthlyRange` and `predictionInterval`. */
  range: Interval | null;
  /** Empirical out-of-sample future prediction interval derived from the winning method's rolling-origin residuals, or null when fewer than 4 residuals exist. */
  predictionInterval: PredictionInterval | null;
  observedMonthlyRange: { low: number; high: number; months: number } | null;
  evidence: "weak" | "some" | "none";
  evidenceNote: string;
  scores: MethodScore[];
  thinMonths: string[];
}

const nextMonth = (ym: string): string => {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

/** Ranks comparable rolling-origin forecasts by MAE, shorter-window ties first. A current month uses only full earlier months and forecasts next calendar month (two-step horizon). */
export function forecastErrorRate(
  history: readonly MonthCount[],
  currentMonth?: string,
): Forecast {
  const validMonth = (month: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
  if (
    (currentMonth && !validMonth(currentMonth)) ||
    history.some(
      (m) =>
        !validMonth(m.month) ||
        !Number.isSafeInteger(m.cases) ||
        !Number.isSafeInteger(m.errors) ||
        m.cases < 0 ||
        m.errors < 0 ||
        m.errors > m.cases,
    )
  )
    throw new Error(
      "Forecast history must contain valid calendar months and nonnegative integer counts, with errors no greater than cases.",
    );
  if (new Set(history.map((m) => m.month)).size !== history.length)
    throw new Error(
      "Forecast history must contain one aggregate per calendar month.",
    );
  const recorded = [...history]
    .filter((m) => !currentMonth || m.month < currentMonth)
    .sort((a, b) => a.month.localeCompare(b.month));
  const months: MonthCount[] = [];
  const byMonth = new Map(recorded.map((m) => [m.month, m]));
  if (recorded.length)
    for (
      let month = recorded[0].month;
      month <= recorded.at(-1)!.month;
      month = nextMonth(month)
    )
      months.push(byMonth.get(month) ?? { month, cases: 0, errors: 0 });
  const thinMonths = months
    .filter((m) => m.cases < THIN_CASES)
    .map((m) => m.month);
  const none = (note: string): Forecast => ({
    forMonth: currentMonth
      ? nextMonth(currentMonth)
      : months.length
        ? nextMonth(months[months.length - 1].month)
        : null,
    method: null,
    methodLabel: null,
    rate: null,
    windowCases: null,
    range: null,
    predictionInterval: null,
    observedMonthlyRange: null,
    evidence: "none",
    evidenceNote: note,
    scores: [],
    thinMonths,
  });
  if (months.length < 2)
    return none(
      "At least 2 months of finished reviews are needed. No forecast is made.",
    );
  if (currentMonth && nextMonth(months.at(-1)!.month) !== currentMonth)
    return none(
      "The latest completed review month is stale. No next-calendar-month estimate is made; check the reporting history.",
    );
  const lead = currentMonth ? 2 : 1;
  const eligibleMethods: readonly MethodId[] =
    months.length >= 12 + lead + 2
      ? [...CORE_METHODS, "seasonal_naive"]
      : CORE_METHODS;
  const scores = eligibleMethods.map((m) =>
    backtestMethod(m, months, lead, eligibleMethods),
  );
  const ranked = scores
    .filter(
      (s) =>
        s.meanAbsoluteError !== null &&
        predict(s.method, months, lead) !== null,
    )
    .sort(
      (a, b) =>
        a.meanAbsoluteError! - b.meanAbsoluteError! ||
        WINDOW[a.method] - WINDOW[b.method],
    );
  if (!ranked.length)
    return {
      ...none(
        "Not enough comparable calendar months with at least 20 cases to check full six-month windows. Zero-error months count; missing months do not become observed rates. No forecast is made.",
      ),
      scores,
    };
  const best = ranked[0];
  const predictedRate = predict(best.method, months, lead);
  const w =
    best.method === "seasonal_naive"
      ? [months[months.length - (12 - (lead - 1))]].filter(Boolean)
      : months.slice(-WINDOW[best.method]);
  const n = w.reduce((s, m) => s + m.cases, 0);
  const k = w.reduce((s, m) => s + m.errors, 0);
  if (n === 0 || predictedRate === null)
    return {
      ...none(
        "No closed cases in the selected forecast window. No forecast is made.",
      ),
      scores,
    };
  const rates = w.filter((m) => m.cases > 0).map((m) => m.errors / m.cases);
  const weak = best.periods <= WEAK_PERIODS;
  const predictionInterval = empiricalPredictionInterval(
    predictedRate,
    best.rows.map((r) => Math.abs(r.error)),
    { min: 0, max: 1 },
  );
  const pooledRange = wilson(k, n);
  // Keep `range` consistent with `rate` when the winning method is a trend rather than a pooled average.
  const range: Interval =
    best.method === "damped_trend"
      ? predictionInterval
        ? {
            ...pooledRange,
            estimate: predictedRate,
            low: predictionInterval.low,
            high: predictionInterval.high,
          }
        : {
            ...pooledRange,
            estimate: predictedRate,
            low: Math.min(predictedRate, pooledRange.low ?? predictedRate),
            high: Math.max(predictedRate, pooledRange.high ?? predictedRate),
          }
      : pooledRange;
  return {
    forMonth: currentMonth
      ? nextMonth(currentMonth)
      : nextMonth(months[months.length - 1].month),
    method: best.method,
    methodLabel: best.label,
    rate: predictedRate,
    windowCases: n,
    range,
    predictionInterval,
    observedMonthlyRange:
      rates.length > 1
        ? {
            low: Math.min(...rates),
            high: Math.max(...rates),
            months: rates.length,
          }
        : null,
    evidence: weak ? "weak" : "some",
    evidenceNote: weak
      ? `Weak evidence: the method was checked on only ${best.periods} past month(s).`
      : `The method was checked on ${best.periods} past months.`,
    scores,
    thinMonths,
  };
}
