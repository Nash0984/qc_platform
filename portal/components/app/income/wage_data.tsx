// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Case panel for the wage data the State supplies: the rows on file, one amount a reviewer can type in, and the comparison with the case's earned income against the State's dollar threshold.
 * @see X-6.4; X-6.5
 * @module components/app/income/wage_data
 * @remarks
 * Data handled: employer names, months and wage amounts; nothing is kept in the browser.
 * Access: anyone who can open the case sees it; typing an amount needs doc:verify. The server enforces both, and refuses IRS or SSA rows while the State has not turned that on.
 */
import {useState} from 'react';
import {toast} from 'sonner';
import {api, has, errText} from '@/lib/api';
import {useApi} from '@/lib/hooks';
import {Button} from '@/components/ui/button';
import {
  Actions,
  Form,
  PickField,
  TextField,
  useCheck,
} from '@/components/app/form';
import {Banner, Empty, ErrorBox, Loading} from '@/components/app/bits';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
const ROUTE: Record<string, string> = {
  file: 'File',
  feed: 'Electronic feed',
  reviewer: 'Typed in',
};
const SRC = [
  {value: 'case', label: 'State wage data'},
  {value: 'irs', label: 'IRS'},
  {value: 'ssa', label: 'SSA'},
];

/** The wage data panel. */
type WageRecord = {
  periodMonth: string;
  employer: string;
  amountCents: number;
  dataSource: string;
  route: string;
};
type WageComparison = {
  flagged: boolean;
  periodMonth: string;
  wageCents: number;
  earnedCents: number;
  differenceCents: number;
  thresholdCents: number;
  thresholdSet: boolean;
};

export function WageData({caseId}: {caseId: string}) {
  const w = useApi<{
    comparison?: WageComparison | null;
    hiddenRestrictedRows: number;
    records: WageRecord[];
  }>(`/api/cases/${caseId}/wage-data`);
  const [f, setF] = useState({
    employer: '',
    periodMonth: '',
    amount: '',
    dataSource: 'case',
  });
  const chk = useCheck([
    ['employer', f.employer.trim().length >= 2, 'Write the employer name'],
    [
      'month',
      /^\d{4}-(0[1-9]|1[0-2])$/.test(f.periodMonth),
      'Write the month as year, dash, month, like 2026-09',
    ],
    [
      'amount',
      f.amount !== '' && !Number.isNaN(Number(f.amount)),
      'Enter the amount in dollars',
    ],
  ]);
  if (w.loading) return <Loading />;
  if (w.error) return <ErrorBox e={w.error} />;
  const cmp = w.data!.comparison;
  const add = async () => {
    try {
      await api('POST', `/api/cases/${caseId}/wage-data`, {
        employer: f.employer.trim(),
        periodMonth: f.periodMonth,
        amountCents: Math.round(Number(f.amount) * 100),
        dataSource: f.dataSource,
      });
      setF({...f, employer: '', amount: ''});
      toast.success('Wage amount saved');
      void w.reload();
    } catch (e) {
      toast.error(errText(e));
    }
  };
  return (
    <div>
      {cmp &&
        (cmp.flagged ? (
          <Banner tone="warn">
            For {cmp.periodMonth}, wage data shows {usd(cmp.wageCents)} and the
            case has {usd(cmp.earnedCents)} of earned income. The difference,{' '}
            {usd(cmp.differenceCents)}, is above your State's limit of{' '}
            {usd(cmp.thresholdCents)}. Look at this case. This is advice only.
          </Banner>
        ) : (
          <p className="mb-2 text-sm">
            For {cmp.periodMonth}, wage data shows {usd(cmp.wageCents)} and the
            case has {usd(cmp.earnedCents)} of earned income.{' '}
            {cmp.thresholdSet
              ? "The difference is within your State's limit."
              : 'Your State has not set a limit yet, so nothing is flagged.'}
          </p>
        ))}
      {w.data!.hiddenRestrictedRows > 0 && (
        <p className="mb-2 text-sm text-muted-foreground">
          {w.data!.hiddenRestrictedRows === 1
            ? '1 wage row from the IRS or SSA is'
            : `${w.data!.hiddenRestrictedRows} wage rows from the IRS or SSA are`}{' '}
          hidden and left out of the comparison while your State has that data
          turned off.
        </p>
      )}
      {!w.data!.records.length ? (
        <Empty>No wage data on file for this case.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <Table aria-label="Wage data on file for this case">
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                <TableHead>Employer</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>How it arrived</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {w.data!.records.map((r, i) => (
                <TableRow key={i}>
                  <TableCell>{r.periodMonth}</TableCell>
                  <TableCell>{r.employer}</TableCell>
                  <TableCell>{usd(r.amountCents)}</TableCell>
                  <TableCell>
                    {SRC.find(s => s.value === r.dataSource)?.label}
                  </TableCell>
                  <TableCell>{ROUTE[r.route]}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {has('doc:verify') && (
        <Form check={chk} onSubmit={chk.submit(add)}>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <TextField
              label="Employer"
              id={chk.id('employer')}
              error={chk.err('employer')}
              value={f.employer}
              onChange={e => setF({...f, employer: e.target.value})}
            />
            <TextField
              label="Month"
              hint="For example 2026-09"
              id={chk.id('month')}
              error={chk.err('month')}
              value={f.periodMonth}
              onChange={e => setF({...f, periodMonth: e.target.value})}
            />
            <TextField
              label="Amount for the month, in dollars"
              inputMode="decimal"
              id={chk.id('amount')}
              error={chk.err('amount')}
              value={f.amount}
              onChange={e => setF({...f, amount: e.target.value})}
            />
            <PickField
              label="Where the data came from"
              value={f.dataSource}
              onChange={v => setF({...f, dataSource: v})}
              options={SRC}
            />
            <Actions>
              <Button type="submit">Save the wage amount</Button>
            </Actions>
          </div>
        </Form>
      )}
    </div>
  );
}
