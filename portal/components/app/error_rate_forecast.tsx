// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file A planning estimate of next month's case error rate: the number, the range, the method that backtested best on past months, and how much past data stands behind it. Its hint says it is not the official rate.
 * @module components/app/error_rate_forecast
 * @see X-16.7
 * @remarks
 * Data handled: monthly counts and rates for released reviews; no household or worker detail; nothing is kept in the browser.
 * Access: whoever can read analytics; the server decides what each person sees.
 */
import {useApi} from '@/lib/hooks';
import {fmtM} from '@/lib/api';
import {Banner, Empty, ErrorBox, Loading, Panel} from '@/components/app/bits';

const pc = (v: number | null | undefined) =>
  v === null || v === undefined ? 'No data' : `${(v * 100).toFixed(1)}%`;

interface Forecast {
  forMonth: string;
  rate: number | null;
  range: {low: number; high: number} | null;
  methodLabel: string | null;
  evidence: 'weak' | 'some' | 'none';
  evidenceNote: string;
  thinMonths: string[];
}

/** The forecast panel. */
export function ErrorRateForecast() {
  const {data, error, loading} = useApi<Forecast>(
    '/api/reports/error-rate-forecast',
  );
  return (
    <Panel
      title="Next month's error rate: planning estimate"
      hint="Worked out from past months of reviews sent to the Federal office. A planning estimate, not the official rate."
    >
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox e={error} />
      ) : !data || data.rate === null || data.rate === undefined ? (
        <Empty>
          {data?.evidenceNote ?? 'Not enough finished months to estimate.'}
        </Empty>
      ) : (
        <div className="mt-3 space-y-2 text-sm">
          <p>
            <b>{fmtM(data.forMonth)}:</b> about {pc(data.rate)}, likely between{' '}
            {pc(data.range?.low)} and {pc(data.range?.high)}.
          </p>
          <p>
            Method: {data.methodLabel}. Chosen because it was closest on past
            months.
          </p>
          {data.evidence === 'weak' && (
            <Banner tone="warn">
              Weak evidence. Four or fewer past months could be tested, so treat
              this as a rough guide.
            </Banner>
          )}
          {data.thinMonths.length > 0 && (
            <p>
              {data.thinMonths.length}{' '}
              {data.thinMonths.length === 1 ? 'month had' : 'months had'} under
              20 cases and {data.thinMonths.length === 1 ? 'was' : 'were'} left
              out of the test.
            </p>
          )}
        </div>
      )}
    </Panel>
  );
}
