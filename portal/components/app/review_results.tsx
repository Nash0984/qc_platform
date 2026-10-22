// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The State review results report: finished Active reviews by sample month and county office, with a State total, an optional month range, and a spreadsheet download. Its hint says these are sample results and not the official rate; the page above says so in full once.
 * @module components/app/review_results
 * @see X-15.1; 7 CFR 275.23
 * @remarks
 * Data handled: counts, dollar totals and rates per month and office; no household or worker detail; nothing is kept in the browser.
 * Access: whoever can read analytics; the server decides what each person sees.
 */
import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {useApi} from '@/lib/hooks';
import {fmtM} from '@/lib/api';
import {Empty, ErrorBox, Loading, Panel} from '@/components/app/bits';
import {TextField} from '@/components/app/form';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const usd = (c: number) =>
  (c / 100).toLocaleString('en-US', {style: 'currency', currency: 'USD'});
const pc = (v: number | null) => (v === null ? 'No data' : `${v.toFixed(2)}%`);
const ym = /^\d{4}-\d{2}$/;
type ResultRow = {
  month: string;
  office: string;
  cases: number;
  errorCases: number;
  caseErrorRatePct: number | null;
  issuedDollars: number;
  errorDollars: number;
  dollarErrorRatePct: number | null;
};
type Results = {
  csv: string;
  rows: ResultRow[];
  total: ResultRow;
  unrated: {month: string}[];
};

/** The report panel. */
export function ReviewResults() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const bad = (from && !ym.test(from)) || (to && !ym.test(to));
  const q = [
    from && ym.test(from) ? `from=${from}` : '',
    to && ym.test(to) ? `to=${to}` : '',
  ]
    .filter(Boolean)
    .join('&');
  const {data, error, loading} = useApi<Results>(
    `/api/reports/review-results${q ? `?${q}` : ''}`,
    [q],
  );
  const save = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data!.csv], {type: 'text/csv'}));
    a.download = `state-review-results${from ? `-from-${from}` : ''}${to ? `-to-${to}` : ''}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <Panel
      title="State review results by month and county office"
      hint="Finished active-case reviews already sent to the Federal office (Food and Nutrition Administration, FNA, formerly FNS). These are sample results, not the official rate. Negative-case reviews have their own rate and are not in this report."
      actions={
        data?.rows ? (
          <Button variant="outline" onClick={save}>
            Download spreadsheet
          </Button>
        ) : undefined
      }
      className="overflow-x-auto"
    >
      <p role="status" className="sr-only">
        {!bad && !loading && !error && data?.rows
          ? `${data.rows.length} rows shown`
          : ''}
      </p>
      <div className="my-3 flex flex-wrap items-end gap-3">
        <TextField
          label="From month"
          optional
          inputMode="numeric"
          autoComplete="off"
          hint="Year and month, for example 2026-01"
          error={
            from && !ym.test(from)
              ? 'Enter the month as year and month, for example 2026-01'
              : undefined
          }
          value={from}
          onChange={e => setFrom(e.target.value.trim())}
          className="w-52"
        />
        <TextField
          label="To month"
          optional
          inputMode="numeric"
          autoComplete="off"
          hint="Year and month, for example 2026-06"
          error={
            to && !ym.test(to)
              ? 'Enter the month as year and month, for example 2026-06'
              : undefined
          }
          value={to}
          onChange={e => setTo(e.target.value.trim())}
          className="w-52"
        />
      </div>
      {bad ? (
        <Empty>Fix the month above to see the report.</Empty>
      ) : loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox e={error} />
      ) : (
        <>
          {!data!.rows.length ? (
            <Empty>
              No active-case reviews sent to the Federal office in this view
              yet.
            </Empty>
          ) : (
            <Table aria-label="Finished Active reviews by sample month and county office">
              <TableHeader>
                <TableRow>
                  <TableHead>Sample month</TableHead>
                  <TableHead>County office</TableHead>
                  <TableHead className="text-right">Finished reviews</TableHead>
                  <TableHead className="text-right">With an error</TableHead>
                  <TableHead className="text-right">Case error rate</TableHead>
                  <TableHead className="text-right">Benefits issued</TableHead>
                  <TableHead className="text-right">Error dollars</TableHead>
                  <TableHead className="text-right">
                    Dollar error rate
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...data!.rows, data!.total].map((r, i, all) => (
                  <TableRow
                    key={`${r.month}|${r.office}`}
                    className={i === all.length - 1 ? 'font-semibold' : ''}
                  >
                    <TableHead scope="row">{fmtM(r.month)}</TableHead>
                    <TableCell>{r.office}</TableCell>
                    <TableCell className="text-right">{r.cases}</TableCell>
                    <TableCell className="text-right">{r.errorCases}</TableCell>
                    <TableCell className="text-right">
                      {pc(r.caseErrorRatePct)}
                    </TableCell>
                    <TableCell className="text-right">
                      {usd(r.issuedDollars)}
                    </TableCell>
                    <TableCell className="text-right">
                      {usd(r.errorDollars)}
                    </TableCell>
                    <TableCell className="text-right">
                      {pc(r.dollarErrorRatePct)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {data!.unrated.length > 0 && (
            <p className="mt-2 text-sm text-muted-foreground">
              No published error limit is on file for{' '}
              {data!.unrated.map(u => fmtM(u.month)).join(', ')}. Those reviews
              are counted but cannot be marked as errors.
            </p>
          )}
        </>
      )}
    </Panel>
  );
}
