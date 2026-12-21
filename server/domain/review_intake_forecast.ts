// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Estimates incoming QC reviews for staffing, using complete calendar months only.
 * @module domain/review_intake_forecast
 * @remarks Data handled: agency-level monthly intake counts only.
 * Access: the report route enforces agency-wide coaching permission.
 */
import type { Db } from "../db/client.js";
import { q } from "../db/client.js";
import { todayYmd } from "./deadlines.js";
import {
  empiricalPredictionInterval,
  type PredictionInterval,
} from "./error_rate_forecast.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

interface MonthCount {
  month: string;
  count: number;
}
type IntakeMethodId =
  "last_month" | "mean_3" | "damped_trend" | "seasonal_naive";
const methods: readonly {
  id: IntakeMethodId;
  label: string;
  window: number;
}[] = [
  { id: "last_month", label: "Last full month", window: 1 },
  { id: "mean_3", label: "Average of the last three full months", window: 3 },
  {
    id: "damped_trend",
    label: "Damped linear trend (Holt, fitted on agency history)",
    window: 4,
  },
  {
    id: "seasonal_naive",
    label: "Same calendar month last year (seasonal naive)",
    window: 12,
  },
];
const LOOKBACK = 24;
const LEAD = 2; // Forecast next calendar month from the last complete month.
const MIN_COMPARISONS = 3;
const SHARED_WINDOW = 3;

function offsetMonth(month: string, offset: number): string {
  const [year, number] = month.split("-").map(Number);
  const index = year * 12 + number - 1 + offset;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

function predictDampedTrendCount(
  months: readonly MonthCount[],
  cutoff: number,
  lead: number,
): number | null {
  if (cutoff < 3) return null;
  const series = months.slice(0, cutoff).map((m) => m.count);
  const phi = 0.85;
  let bestSse = Infinity;
  let bestLevel = series[series.length - 1];
  let bestTrend = 0;
  for (const alpha of [0.2, 0.4, 0.6, 0.8]) {
    for (const beta of [0.05, 0.15, 0.3]) {
      let level = series[0];
      let trend = series[1] - series[0];
      let sse = 0;
      for (let t = 1; t < series.length; t++) {
        const pred = Math.max(0, level + phi * trend);
        const err = series[t] - pred;
        sse += err * err;
        const prevLevel = level;
        level = alpha * series[t] + (1 - alpha) * (level + phi * trend);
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
  return Math.max(0, Math.round(bestLevel + dampingSum * bestTrend));
}

function predict(
  months: readonly MonthCount[],
  cutoff: number,
  method: { id: IntakeMethodId; window: number },
): number | null {
  if (method.id === "damped_trend")
    return predictDampedTrendCount(months, cutoff, LEAD);
  if (method.id === "seasonal_naive") {
    const idx = cutoff - (12 - (LEAD - 1));
    return idx >= 0 && idx < cutoff ? months[idx].count : null;
  }
  if (cutoff < method.window) return null;
  const recent = months.slice(cutoff - method.window, cutoff);
  return Math.round(
    recent.reduce((total, month) => total + month.count, 0) / method.window,
  );
}

export function forecastReviewIntake(
  recorded: readonly MonthCount[],
  currentMonth: string,
) {
  const start = offsetMonth(currentMonth, -(LOOKBACK + 1));
  const counts = new Map(
    recorded
      .filter((row) => row.month >= start && row.month < currentMonth)
      .map((row) => [row.month, row.count]),
  );
  const earliest = [...counts.keys()].sort(comparePaths)[0];
  const history: MonthCount[] = [];
  // The first recorded month might be a partial observation. Later months
  // with no intake are real zeroes, not skipped calendar time.
  if (earliest)
    for (
      let month = offsetMonth(earliest, 1);
      month < currentMonth;
      month = offsetMonth(month, 1)
    )
      history.push({ month, count: counts.get(month) ?? 0 });

  const latest = [...counts.keys()].sort(comparePaths).at(-1) ?? null;
  const base = {
    forMonth: offsetMonth(currentMonth, 1),
    history,
    historyNote:
      latest && latest < offsetMonth(currentMonth, -1)
        ? `No stored intake since ${latest}. Later empty months are counted as zero; confirm that intake reporting is current.`
        : "Complete calendar months of stored intake; empty months after the first observation count as zero.",
  };
  const firstTarget = SHARED_WINDOW + LEAD - 1;
  const comparisons = Math.max(0, history.length - firstTarget);
  if (comparisons < MIN_COMPARISONS)
    return {
      ...base,
      status: "insufficient_history" as const,
      fullMonthsNeeded: firstTarget + MIN_COMPARISONS,
    };

  // Determine eligible contenders first, then score every contender on the exact same target months so MAEs are comparable.
  const eligibleMethods = methods.filter((method) => {
    if (predict(history, history.length, method) === null) return false;
    let available = 0;
    for (let target = firstTarget; target < history.length; target++) {
      if (predict(history, target - LEAD + 1, method) !== null) available++;
    }
    return available >= MIN_COMPARISONS;
  });
  const sharedTargets: number[] = [];
  for (let target = firstTarget; target < history.length; target++) {
    if (
      eligibleMethods.every(
        (method) => predict(history, target - LEAD + 1, method) !== null,
      )
    )
      sharedTargets.push(target);
  }
  const scores = eligibleMethods.map((method) => {
    const residuals: number[] = [];
    for (const target of sharedTargets) {
      const estimate = predict(history, target - LEAD + 1, method);
      const observed = history.at(target);
      if (estimate === null || !observed)
        throw new Error("Eligible forecast score lost a shared target.");
      residuals.push(Math.abs(estimate - observed.count));
    }
    const nextEstimate = predict(history, history.length, method);
    if (nextEstimate === null)
      throw new Error("Eligible forecast method has no next estimate.");
    const meanAbsoluteError =
      residuals.reduce((s, r) => s + r, 0) / residuals.length;
    return {
      ...method,
      meanAbsoluteError,
      residuals,
      estimate: nextEstimate,
    };
  });
  const best = [...scores].sort(
    (a, b) => a.meanAbsoluteError - b.meanAbsoluteError || a.window - b.window,
  )[0];
  const rawPi = empiricalPredictionInterval(best.estimate, best.residuals, {
    min: 0,
    max: Number.POSITIVE_INFINITY,
  });
  const predictionInterval: PredictionInterval | null = rawPi
    ? {
        ...rawPi,
        low: Math.floor(rawPi.low),
        high: Math.ceil(rawPi.high),
      }
    : null;
  return {
    ...base,
    status: "forecast" as const,
    estimate: best.estimate,
    predictionInterval,
    method: best.id,
    methodLabel: best.label,
    meanAbsoluteError: best.meanAbsoluteError,
    comparisons: best.residuals.length,
    scores: scores.map(({ id, label, meanAbsoluteError }) => ({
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
  const rows = await q<{ month: string; count: number | string }>(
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
    rows.map((row) => ({ month: row.month, count: Number(row.count) })),
    current,
  );
}
