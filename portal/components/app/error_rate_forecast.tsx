// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file A forecast of next month's case error rate: the number, the range, the method that backtested best on past months, and how much past data stands behind it. Its hint says it is not the official rate. The words of the forecast (`ForecastNotes`) are also used by the director start page.
 * @module components/app/error_rate_forecast
 * @see X-16.7
 * @remarks
 * Data handled: monthly counts and rates for released reviews; no household or worker detail; nothing is kept in the browser.
 * Access: whoever can read analytics; the server decides what each person sees.
 */
import { useApi } from "@/lib/hooks";
import { fmtM } from "@/lib/api";
import { formatRate } from "@/lib/rates";
import { Banner, Empty, ErrorBox, Loading, Panel } from "@/components/app/bits";

export interface Forecast {
  forMonth: string;
  rate: number | null;
  range: { low: number; high: number } | null;
  predictionInterval?: {
    level: number;
    low: number;
    high: number;
    residuals: number;
    note: string;
  } | null;
  methodLabel: string | null;
  evidence: "weak" | "some" | "none";
  evidenceNote: string;
  thinMonths: string[];
}

/** The forecast in words: the month, the rate and its range, the method, how strong the evidence is and the thin months. Shared by this panel and the director start page. */
export function ForecastNotes({ data }: { data: Forecast }) {
  return (
    <div className="space-y-2 text-sm">
      <p>
        <b>{fmtM(data.forMonth)}:</b> planning estimate {formatRate(data.rate)}.
        Historical pooled sample 95% interval: {formatRate(data.range?.low)} to{" "}
        {formatRate(data.range?.high)}. This measures sample uncertainty, not
        the range of next month’s rate.
      </p>
      {data.predictionInterval && (
        <p>
          Empirical {Math.round(data.predictionInterval.level * 100)}% future
          prediction interval: {formatRate(data.predictionInterval.low)} to{" "}
          {formatRate(data.predictionInterval.high)} (from{" "}
          {data.predictionInterval.residuals} out-of-sample rolling-origin
          months).
        </p>
      )}
      <p>
        Method: {data.methodLabel}. Chosen by the smallest mean absolute error
        on the same past target months, including zero-error months. Incomplete
        current months are excluded.
      </p>
      {data.evidence === "weak" && (
        <Banner tone="warn">
          Weak evidence. Four or fewer past months could be tested, so treat
          this as a rough guide.
        </Banner>
      )}
      {data.thinMonths.length > 0 && (
        <p>
          {data.thinMonths.length}{" "}
          {data.thinMonths.length === 1 ? "month had" : "months had"} under 20
          cases and {data.thinMonths.length === 1 ? "was" : "were"} left out of
          the test.
        </p>
      )}
    </div>
  );
}

/** The forecast panel. */
export function ErrorRateForecast() {
  const { data, error, loading } = useApi<Forecast>(
    "/api/reports/error-rate-forecast",
  );
  return (
    <Panel
      title="Next month's error rate: forecast"
      hint="Worked out from past months of reviews sent to the Federal office. A forecast, not the official rate."
    >
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox e={error} />
      ) : !data || data.rate === null || data.rate === undefined ? (
        <Empty>
          {data?.evidenceNote ?? "Not enough finished months to estimate."}
        </Empty>
      ) : (
        <div className="mt-3">
          <ForecastNotes data={data} />
        </div>
      )}
    </Panel>
  );
}
