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
import {wilson, type Interval} from './second_look_backtest.js';

export interface MonthCount {
  month: string;
  cases: number;
  errors: number;
}
export type MethodId = 'last_month' | 'pooled_3' | 'pooled_6';
export const METHODS: Record<MethodId, string> = {
  last_month: 'Same as last month',
  pooled_3: 'Average of the last 3 months (all cases pooled)',
  pooled_6: 'Average of the last 6 months (all cases pooled)',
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
  meanAbsoluteError: number | null;
  rows: BacktestRow[];
}

/** All methods use identical targets after a full six-month window, at the deployment horizon. MAE includes zero-error outcomes; legacy MAPE is informational only. */
export function backtestMethod(
  method: MethodId,
  months: readonly MonthCount[],
  lead = 1,
): MethodScore {
  const rows: BacktestRow[] = [];
  // Identical targets and full calendar windows for all competing methods.
  for (let i = 6 + lead - 1; i < months.length; i++) {
    const m = months[i];
    if (m.cases < THIN_CASES) continue;
    const history = months.slice(0, i - lead + 1);
    const predictions = new Map(
      (Object.keys(METHODS) as MethodId[]).map(candidate => [
        candidate,
        predict(candidate, history),
      ]),
    );
    // A missing origin can leave pooled predictions available but not the
    // one-month prediction. Exclude that target for every competing method.
    if ([...predictions.values()].some(p => p === null)) continue;
    const p = predictions.get(method)!;
    const actual = m.errors / m.cases;
    rows.push({month: m.month, actual, predicted: p, error: p - actual});
  }
  const usable = rows.filter(r => r.actual > 0);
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
  /** 95 percent Wilson range for the pooled window the method used. It reflects sample size only; month-to-month swings can be wider, see `observedMonthlyRange`. */
  range: Interval | null;
  observedMonthlyRange: {low: number; high: number; months: number} | null;
  evidence: 'weak' | 'some' | 'none';
  evidenceNote: string;
  scores: MethodScore[];
  thinMonths: string[];
}

const nextMonth = (ym: string): string => {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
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
      m =>
        !validMonth(m.month) ||
        !Number.isSafeInteger(m.cases) ||
        !Number.isSafeInteger(m.errors) ||
        m.cases < 0 ||
        m.errors < 0 ||
        m.errors > m.cases,
    )
  )
    throw new Error(
      'Forecast history must contain valid calendar months and nonnegative integer counts, with errors no greater than cases.',
    );
  if (new Set(history.map(m => m.month)).size !== history.length)
    throw new Error(
      'Forecast history must contain one aggregate per calendar month.',
    );
  const recorded = [...history]
    .filter(m => !currentMonth || m.month < currentMonth)
    .sort((a, b) => a.month.localeCompare(b.month));
  const months: MonthCount[] = [];
  const byMonth = new Map(recorded.map(m => [m.month, m]));
  if (recorded.length)
    for (
      let month = recorded[0].month;
      month <= recorded.at(-1)!.month;
      month = nextMonth(month)
    )
      months.push(byMonth.get(month) ?? {month, cases: 0, errors: 0});
  const thinMonths = months.filter(m => m.cases < THIN_CASES).map(m => m.month);
  const none = (note: string): Forecast => ({
    forMonth: currentMonth
      ? nextMonth(currentMonth)
      : months.length
        ? nextMonth(months[months.length - 1].month)
        : null,
    method: null,
    methodLabel: null,
    rate: null,
    range: null,
    observedMonthlyRange: null,
    evidence: 'none',
    evidenceNote: note,
    scores: [],
    thinMonths,
  });
  if (months.length < 2)
    return none(
      'At least 2 months of finished reviews are needed. No forecast is made.',
    );
  if (currentMonth && nextMonth(months.at(-1)!.month) !== currentMonth)
    return none(
      'The latest completed review month is stale. No next-calendar-month estimate is made; check the reporting history.',
    );
  const scores = (Object.keys(METHODS) as MethodId[]).map(m =>
    backtestMethod(m, months, currentMonth ? 2 : 1),
  );
  const ranked = scores
    .filter(s => s.meanAbsoluteError !== null)
    .sort(
      (a, b) =>
        a.meanAbsoluteError! - b.meanAbsoluteError! ||
        WINDOW[a.method] - WINDOW[b.method],
    );
  if (!ranked.length)
    return {
      ...none(
        'Not enough comparable calendar months with at least 20 cases to check full six-month windows. Zero-error months count; missing months do not become observed rates. No forecast is made.',
      ),
      scores,
    };
  const best = ranked[0];
  const w = months.slice(-WINDOW[best.method]);
  const n = w.reduce((s, m) => s + m.cases, 0);
  const k = w.reduce((s, m) => s + m.errors, 0);
  if (n === 0)
    return {
      ...none(
        'No closed cases in the selected forecast window. No forecast is made.',
      ),
      scores,
    };
  const rates = w.filter(m => m.cases > 0).map(m => m.errors / m.cases);
  const weak = best.periods <= WEAK_PERIODS;
  return {
    forMonth: currentMonth
      ? nextMonth(currentMonth)
      : nextMonth(months[months.length - 1].month),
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
    evidence: weak ? 'weak' : 'some',
    evidenceNote: weak
      ? `Weak evidence: the method was checked on only ${best.periods} past month(s).`
      : `The method was checked on ${best.periods} past months.`,
    scores,
    thinMonths,
  };
}
