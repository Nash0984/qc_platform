// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Forecasts the State's next-month case error rate from finished monthly results: three plain methods are tried on the State's own past months (back-test), the one with the smallest average miss is used, and the forecast comes with the method, the evidence behind it and a range. Pure functions; every rate shows how many cases stand behind it.
 * @module domain/errorRateForecast
 * @see X-16.7; 7 CFR 275.23
 * @remarks
 * Data handled: monthly counts of finished reviews and reviews with an error, no household or worker detail.
 * Access: none - pure computation; the report route decides who may read it.
 */
import { wilson, type Interval } from "./secondLookBacktest.js";

export interface MonthCount {
  month: string;
  cases: number;
  errors: number;
}
export type MethodId = "last_month" | "pooled_3" | "pooled_6";
export const METHODS: Record<MethodId, string> = {
  last_month: "Same as last month",
  pooled_3: "Average of the last 3 months (all cases pooled)",
  pooled_6: "Average of the last 6 months (all cases pooled)",
};
const WINDOW: Record<MethodId, number> = {
  last_month: 1,
  pooled_3: 3,
  pooled_6: 6,
};
/** Fewer closed cases than this in a month makes its rate a thin sample: shown, never used to rank methods. */
export const THIN_CASES = 20;
/** A back-test with this many usable months or fewer is weak evidence. */
export const WEAK_PERIODS = 4;

/** Rate predicted for the month after `history`, from the last `WINDOW` months. Null when there is no data or no cases. */
export function predict(
  method: MethodId,
  history: readonly MonthCount[],
): number | null {
  const w = history.slice(-WINDOW[method]);
  const n = w.reduce((s, m) => s + m.cases, 0);
  return n > 0 ? w.reduce((s, m) => s + m.errors, 0) / n : null;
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
  rows: BacktestRow[];
}

/** Each month from the 2nd on is predicted from only the months before it. Months with no cases, or an actual rate of zero, are left out of the percentage miss. */
export function backtestMethod(
  method: MethodId,
  months: readonly MonthCount[],
): MethodScore {
  const rows: BacktestRow[] = [];
  for (let i = 1; i < months.length; i++) {
    const m = months[i]!;
    if (m.cases < THIN_CASES) continue;
    const p = predict(method, months.slice(0, i));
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
    rows,
  };
}

export interface Forecast {
  /** The month the forecast is for. */
  forMonth: string | null;
  method: MethodId | null;
  methodLabel: string | null;
  rate: number | null;
  /** 95 percent Wilson range for the pooled window the method used. It reflects sample size only; month-to-month swings can be wider, see `observedMonthlyRange`. */
  range: Interval | null;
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

/** Needs at least 2 months with cases. The method with the smallest average miss wins; a tie goes to the simpler (shorter window) method. With 4 or fewer usable back-test months the evidence is labelled weak. */
export function forecastErrorRate(history: readonly MonthCount[]): Forecast {
  const months = [...history].sort((a, b) => a.month.localeCompare(b.month));
  const thinMonths = months
    .filter((m) => m.cases < THIN_CASES)
    .map((m) => m.month);
  const none = (note: string): Forecast => ({
    forMonth: months.length
      ? nextMonth(months[months.length - 1]!.month)
      : null,
    method: null,
    methodLabel: null,
    rate: null,
    range: null,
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
  const scores = (Object.keys(METHODS) as MethodId[]).map((m) =>
    backtestMethod(m, months),
  );
  const ranked = scores
    .filter((s) => s.mape !== null)
    .sort((a, b) => a.mape! - b.mape! || WINDOW[a.method] - WINDOW[b.method]);
  if (!ranked.length)
    return {
      ...none(
        "No past month has a non-zero error rate with enough cases to check a method against. No forecast is made.",
      ),
      scores,
    };
  const best = ranked[0]!;
  const w = months.slice(-WINDOW[best.method]);
  const n = w.reduce((s, m) => s + m.cases, 0);
  const k = w.reduce((s, m) => s + m.errors, 0);
  const rates = w.filter((m) => m.cases > 0).map((m) => m.errors / m.cases);
  const weak = best.periods <= WEAK_PERIODS;
  return {
    forMonth: nextMonth(months[months.length - 1]!.month),
    method: best.method,
    methodLabel: best.label,
    rate: n ? k / n : null,
    range: wilson(k, n),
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
