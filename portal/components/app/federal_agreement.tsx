// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file How often the agency's findings match the Regional Office's results, by sample month and element, with arbitration decisions and a spreadsheet download. Cases with no Regional Office result are counted apart and never treated as agreeing.
 * @module components/app/federal_agreement
 * @see X-15.2; 7 CFR 275.3(d)
 * @remarks
 * Data handled: counts and rates by sample month and element; no household or worker detail; nothing is kept in the browser.
 * Access: Agency-level analytics readers. The server enforces it.
 */
import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {useApi} from '@/lib/hooks';
import {fmtM} from '@/lib/api';
import {Banner, Empty, ErrorBox, Loading, Panel} from '@/components/app/bits';
import {TextField} from '@/components/app/form';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const pc = (v: number | null) => (v === null ? 'No data' : `${v.toFixed(2)}%`);
const ym = /^\d{4}-\d{2}$/;
interface AgreementRow {
  month: string;
  element?: number | null;
  elementName: string;
  compared: number;
  agreed: number;
  differed: number;
  agreementPct: number | null;
  stateUpheld: number;
  regionalUpheld: number;
  alternate: number;
  undecided: number;
  returned: number;
}
interface Agreement {
  csv: string;
  rows: AgreementRow[];
  total: AgreementRow;
  notCompared: {month: string; cases: number}[];
}

/** The agreement report panel. */
export function FederalAgreement() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const bad = (from && !ym.test(from)) || (to && !ym.test(to));
  const q = [
    from && ym.test(from) ? `from=${from}` : '',
    to && ym.test(to) ? `to=${to}` : '',
  ]
    .filter(Boolean)
    .join('&');
  const {data, error, loading} = useApi<Agreement>(
    `/api/reports/federal-agreement${q ? `?${q}` : ''}`,
    [q],
  );
  const save = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data!.csv], {type: 'text/csv'}));
    a.download = 'state-and-regional-office-agreement.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <Panel
      title="Agency findings compared with Regional Office results"
      hint="Finished Active reviews that have a Regional Office result on file."
      actions={
        data?.rows ? (
          <Button variant="outline" onClick={save}>
            Download spreadsheet
          </Button>
        ) : undefined
      }
      className="overflow-x-auto"
    >
      <Banner tone="info">
        A case agrees when the Regional Office approved it. It differs when the
        Regional Office returned it or disagreed. For an element, a case counts
        when the agency found that element or the Regional Office named it.
        Cases with no Regional Office result are not counted as agreeing. They
        are listed below the table.
      </Banner>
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
              No Regional Office results are on file for this period yet.
            </Empty>
          ) : (
            <Table aria-label="Agreement between agency findings and Regional Office results">
              <TableHeader>
                <TableRow>
                  <TableHead>Sample month</TableHead>
                  <TableHead>Element</TableHead>
                  <TableHead className="text-right">Compared</TableHead>
                  <TableHead className="text-right">Agreed</TableHead>
                  <TableHead className="text-right">Differed</TableHead>
                  <TableHead className="text-right">Agreement</TableHead>
                  <TableHead className="text-right">Agency upheld</TableHead>
                  <TableHead className="text-right">Regional upheld</TableHead>
                  <TableHead className="text-right">
                    Alternate finding
                  </TableHead>
                  <TableHead className="text-right">
                    Arbitration not decided
                  </TableHead>
                  <TableHead className="text-right">
                    Returned, no arbitration
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...data!.rows, data!.total].map((r, i, all) => (
                  <TableRow
                    key={`${r.month}|${r.element}`}
                    className={
                      i === all.length - 1
                        ? 'font-semibold'
                        : r.element === null || r.element === undefined
                          ? 'font-medium'
                          : ''
                    }
                  >
                    <TableHead scope="row">{fmtM(r.month)}</TableHead>
                    <TableCell>
                      {r.element === null || r.element === undefined
                        ? r.elementName
                        : `${r.element} ${r.elementName}`}
                    </TableCell>
                    <TableCell className="text-right">{r.compared}</TableCell>
                    <TableCell className="text-right">{r.agreed}</TableCell>
                    <TableCell className="text-right">{r.differed}</TableCell>
                    <TableCell className="text-right">
                      {pc(r.agreementPct)}
                    </TableCell>
                    <TableCell className="text-right">
                      {r.stateUpheld}
                    </TableCell>
                    <TableCell className="text-right">
                      {r.regionalUpheld}
                    </TableCell>
                    <TableCell className="text-right">{r.alternate}</TableCell>
                    <TableCell className="text-right">{r.undecided}</TableCell>
                    <TableCell className="text-right">{r.returned}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {data!.notCompared.length > 0 && (
            <p className="mt-2 text-sm text-muted-foreground">
              Sent to the Federal office with no Regional Office result yet:{' '}
              {data!.notCompared
                .map(n => `${fmtM(n.month)} (${n.cases})`)
                .join(', ')}
              .
            </p>
          )}
        </>
      )}
    </Panel>
  );
}
