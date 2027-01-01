// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file A chart of finished reviews with an error by month, with each month's range and next month's forecast, and a "Show as table" section with the same numbers. Shown on the Payment error rate page.
 * @module components/app/rate_by_month
 * @remarks
 * Data handled: counts and rates by month only; no household detail.
 * Access: reads GET /api/reports/review-results and /api/reports/error-rate-forecast (analytics:read:state); the server checks both.
 */
import { fmtM } from "@/lib/api";
import { plural } from "@/lib/terms";
import { useApi } from "@/lib/hooks";
import { Empty, ErrorBox, Loading, Panel } from "@/components/app/bits";
import type { Forecast } from "@/components/app/error_rate_forecast";
import { ChartFigure } from "@/components/app/charts/chart_frame";
import { RateChartGraphic } from "@/components/app/charts/rate_chart";
import { cv } from "@/components/app/charts/chart_colors";
import {
  forecastPoint,
  monthlyRates,
  rateChart,
  shortMonth,
  type ResultRow,
} from "@/lib/director_start";

export function RateByMonth() {
  const results = useApi<{ rows: ResultRow[] }>("/api/reports/review-results");
  const forecast = useApi<Forecast>("/api/reports/error-rate-forecast");
  if (results.loading || forecast.loading) return <Loading />;
  const chart = results.data
    ? rateChart(
        monthlyRates(results.data.rows),
        forecastPoint(forecast.error ? null : (forecast.data ?? null)),
        { plural, month: fmtM },
      )
    : null;
  return (
    <Panel title="Error rate by month" className="mb-6">
      {results.error ? (
        <ErrorBox
          e={results.error}
          what="section"
          retry={() => void results.reload()}
        />
      ) : chart && chart.observed > 0 ? (
        <ChartFigure
          title="Finished reviews with an error, by month"
          summary={chart.summary}
          note="This counts finished reviews with an error. The rate above counts dollars, so the two numbers differ. The range is where the true rate probably is, because only some cases are reviewed."
          legend={
            <ul
              aria-label="Key"
              className="m-0 mt-2 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-sm"
            >
              <li className="flex items-center gap-2">
                <svg width="22" height="14" aria-hidden>
                  <line
                    x1="0"
                    x2="22"
                    y1="7"
                    y2="7"
                    strokeWidth="2"
                    style={{ stroke: cv("series") }}
                  />
                  <circle cx="11" cy="7" r="4" style={{ fill: cv("series") }} />
                </svg>
                Finished reviews with an error
              </li>
              <li className="flex items-center gap-2">
                <svg width="22" height="14" aria-hidden>
                  <line
                    x1="11"
                    x2="11"
                    y1="0"
                    y2="14"
                    strokeWidth="2"
                    style={{ stroke: cv("series") }}
                  />
                </svg>
                Range for the month
              </li>
              {chart.forecast && (
                <li className="flex items-center gap-2">
                  <svg width="22" height="14" aria-hidden>
                    <circle
                      cx="11"
                      cy="7"
                      r="4"
                      strokeWidth="2"
                      style={{ fill: cv("surface"), stroke: cv("series") }}
                    />
                  </svg>
                  Forecast and its range
                </li>
              )}
            </ul>
          }
          table={chart.table}
        >
          <RateChartGraphic
            chart={chart}
            label="Finished reviews with an error, by month. The same values are in the table below."
            month={fmtM}
            shortMonth={shortMonth}
          />
        </ChartFigure>
      ) : (
        <Empty>
          No month has a rate yet. A month appears here after its finished
          reviews are recorded as sent to the Federal office.
        </Empty>
      )}
    </Panel>
  );
}
