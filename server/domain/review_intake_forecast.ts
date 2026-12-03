// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Estimates incoming QC reviews for staffing, using complete calendar months only.
 * @module domain/review_intake_forecast
 * @remarks Data handled: agency-level monthly intake counts only.
 * Access: the report route enforces agency-wide coaching permission.
 */
import type {Db} from '../db/client.js';
import {q} from '../db/client.js';
import {todayYmd} from './deadlines.js';

interface MonthCount {
  month: string;
  count: number;
}
const methods = [
  {id: 'last_month', label: 'Last full month', window: 1},
  {id: 'mean_3', label: 'Average of the last three full months', window: 3},
] as const;
const LOOKBACK = 18;
const LEAD = 2; // Forecast next calendar month from the last complete month.
const MIN_COMPARISONS = 3;
const SHARED_WINDOW = Math.max(...methods.map(m => m.window));

function offsetMonth(month: string, offset: number): string {
  const [year, number] = month.split('-').map(Number);
  const index = year * 12 + number - 1 + offset;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

function predict(
  months: readonly MonthCount[],
  cutoff: number,
  window: number,
) {
  const recent = months.slice(cutoff - window, cutoff);
  return Math.round(
    recent.reduce((total, month) => total + month.count, 0) / window,
  );
}

export function forecastReviewIntake(
  recorded: readonly MonthCount[],
  currentMonth: string,
) {
  const start = offsetMonth(currentMonth, -(LOOKBACK + 1));
  const counts = new Map(
    recorded
      .filter(row => row.month >= start && row.month < currentMonth)
      .map(row => [row.month, row.count]),
  );
  const earliest = [...counts.keys()].sort()[0];
  const history: MonthCount[] = [];
  // The first recorded month might be a partial observation. Later months
  // with no intake are real zeroes, not skipped calendar time.
  if (earliest)
    for (
      let month = offsetMonth(earliest, 1);
      month < currentMonth;
      month = offsetMonth(month, 1)
    )
      history.push({month, count: counts.get(month) ?? 0});

  const latest = [...counts.keys()].sort().at(-1) ?? null;
  const base = {
    forMonth: offsetMonth(currentMonth, 1),
    history,
    historyNote:
      latest && latest < offsetMonth(currentMonth, -1)
        ? `No stored intake since ${latest}. Later empty months are counted as zero; confirm that intake reporting is current.`
        : 'Complete calendar months of stored intake; empty months after the first observation count as zero.',
  };
  const firstTarget = SHARED_WINDOW + LEAD - 1;
  const comparisons = Math.max(0, history.length - firstTarget);
  if (comparisons < MIN_COMPARISONS)
    return {
      ...base,
      status: 'insufficient_history' as const,
      fullMonthsNeeded: firstTarget + MIN_COMPARISONS,
    };

  const scores = methods.map(method => {
    let absoluteError = 0;
    for (let target = firstTarget; target < history.length; target++) {
      const estimate = predict(history, target - LEAD + 1, method.window);
      absoluteError += Math.abs(estimate - history[target].count);
    }
    return {...method, meanAbsoluteError: absoluteError / comparisons};
  });
  const best = [...scores].sort(
    (a, b) => a.meanAbsoluteError - b.meanAbsoluteError || a.window - b.window,
  )[0];
  return {
    ...base,
    status: 'forecast' as const,
    estimate: predict(history, history.length, best.window),
    method: best.id,
    methodLabel: best.label,
    meanAbsoluteError: best.meanAbsoluteError,
    comparisons,
    scores: scores.map(({id, label, meanAbsoluteError}) => ({
      id,
      label,
      meanAbsoluteError,
    })),
  };
}

export type ReviewIntakeForecast = ReturnType<typeof forecastReviewIntake>;

/** Read stored QC intake only. Sample month, findings and household details are not used. */
export async function reviewIntakeForecast(
  db: Db,
  agencyId: string,
  timeZone: string,
  now = new Date(),
): Promise<ReviewIntakeForecast> {
  const current = todayYmd(timeZone, now).slice(0, 7);
  const start = offsetMonth(current, -(LOOKBACK + 1));
  const rows = await q<{month: string; count: number | string}>(
    db,
    `SELECT to_char(created_at AT TIME ZONE $2, 'YYYY-MM') AS month, count(*) AS count
     FROM cases
     WHERE agency_id=$1 AND kind='qc'
       AND created_at >= ($3::date::timestamp AT TIME ZONE $2)
       AND created_at < ($4::date::timestamp AT TIME ZONE $2)
     GROUP BY 1`,
    [agencyId, timeZone, `${start}-01`, `${current}-01`],
  );
  return forecastReviewIntake(
    rows.map(row => ({month: row.month, count: Number(row.count)})),
    current,
  );
}
