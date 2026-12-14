// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows the agency-wide QC review intake estimate beside current workloads.
 * @module components/app/review_intake_forecast
 * @remarks Data handled: agency-level monthly intake counts only.
 * Access: the Unit workload page shows this for agency-wide coaching readers.
 */
import {Disclosure, ErrorBox, Loading, Panel} from '@/components/app/bits';
import {fmtM} from '@/lib/api';
import {useApi} from '@/lib/hooks';

type Forecast = {
  forMonth: string;
  history: {month: string; count: number}[];
  historyNote: string;
} & (
  | {status: 'insufficient_history'; fullMonthsNeeded: number}
  | {
      status: 'forecast';
      estimate: number;
      predictionInterval?: {
        level: number;
        low: number;
        high: number;
        residuals: number;
        note: string;
      } | null;
      methodLabel: string;
      meanAbsoluteError: number;
      comparisons: number;
    }
);

const count = new Intl.NumberFormat(undefined, {maximumFractionDigits: 1});

export function ReviewIntakeForecast() {
  const {data, loading, error} = useApi<Forecast>(
    '/api/reports/review-intake-forecast',
  );
  return (
    <Panel
      title="Review intake forecast"
      hint="Agency-wide staffing estimate. It does not set sample sizes or change individual reviews."
      className="mb-4"
    >
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox e={error} />
      ) : data ? (
        <>
          {data.status === 'forecast' ? (
            <>
              <p>
                <strong>{count.format(data.estimate)} new QC reviews</strong>{' '}
                expected in {fmtM(data.forMonth)}.
                {data.predictionInterval && (
                  <>
                    {' '}
                    (Empirical{' '}
                    {Math.round(data.predictionInterval.level * 100)}% interval:{' '}
                    {count.format(data.predictionInterval.low)} to{' '}
                    {count.format(data.predictionInterval.high)} reviews.)
                  </>
                )}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Method: {data.methodLabel}. In the comparison used to choose
                this method, it missed by an average of{' '}
                {count.format(data.meanAbsoluteError)} reviews across{' '}
                {data.comparisons} past forecasts. That is not a guaranteed
                range.
              </p>
            </>
          ) : (
            <p>
              No forecast yet. There are {data.history.length} of{' '}
              {data.fullMonthsNeeded} full months needed to compare forecasts.
            </p>
          )}
          <Disclosure summary="What goes into this estimate?">
            <p className="text-sm">{data.historyNote}</p>
            <p className="text-sm">
              Counts active and negative QC reviews by when they entered the
              platform, not by their sample month. Uses complete calendar months
              in the agency’s time zone. Pre-sample QA reviews are excluded.
              Large imports or changes to intake can make the estimate less
              useful.
            </p>
            {data.history.length > 0 && (
              <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                {data.history.slice(-6).map(row => (
                  <li key={row.month}>
                    {fmtM(row.month)}: {count.format(row.count)}
                  </li>
                ))}
              </ul>
            )}
          </Disclosure>
        </>
      ) : null}
    </Panel>
  );
}
