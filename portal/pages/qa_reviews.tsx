// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Pre-sample QA page: set reviews per worker, upload a case list, draw each month's reviews, and see each worker's count.
 * @see X-2.1; X-2.2
 * @module pages/qa_reviews
 * @remarks
 * Data handled: case numbers pasted into the upload box; to start a review, the case number, the head of household's name, the office and household facts the reviewer types, including earned and unearned income and expense amounts. All of it goes to the server and none is kept in the browser.
 * Access: sample:manage, enforced by the server; the menu entry hides without it.
 */
import {useState} from 'react';
import {toast} from 'sonner';
import {api, fmtM, errText, todayYmd} from '@/lib/api';
import {useApi} from '@/lib/hooks';
import {Button} from '@/components/ui/button';
import {
  Actions,
  AreaField,
  Form,
  PickField,
  TextField,
  useCheck,
} from '@/components/app/form';
import {MonthField} from '@/components/app/month_field';
import {
  Banner,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
  SummaryBox,
} from '@/components/app/bits';
import QaRecordErrors from '@/components/app/qa_record_errors';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const err = (e: unknown) => toast.error(errText(e));
const thisMonth = () => todayYmd().slice(0, 7);

const STATUS: Record<string, string> = {
  drawn: 'Drawn',
  assigned: 'Assigned',
  in_review: 'In review',
  done: 'Done',
};
const cents = (v: string) => Math.round((Number(v) || 0) * 100);
const BLANK = {
  reviewerId: '',
  caseNumber: '',
  type: 'Active',
  office: '',
  head: '',
  program: '',
  participation: 'Ongoing',
  hh: '1',
  earned: '',
  unearned: '',
  medical: '',
  depcare: '',
  child: '',
  rent: '',
  util: '',
  ed: false,
  homeless: false,
};

interface Draw {
  id: string;
  period: string;
  source: string;
  perWorkerCount: number;
  poolSize: number;
  excludedQc: number;
  drawn: number;
}
interface DrawReviews {
  workers: {workerRef: string; target: number; drawn: number; done: number}[];
  reviews: {
    id: string;
    workerRef: string;
    reviewNo?: string | null;
    source: string;
    caseRef?: string | null;
    office?: string | null;
    status: string;
    caseId?: string | null;
  }[];
}

export default function QaReviews({go}: {go: (t: string) => void}) {
  const settings = useApi<{perWorkerCount: number | null}>('/api/qa/settings');
  const draws = useApi<Draw[]>('/api/qa/draws');
  const [count, setCount] = useState('');
  const [period, setPeriod] = useState(thisMonth());
  const [source, setSource] = useState('extract');
  const [rows, setRows] = useState('');
  const [viewed, setViewed] = useState('');
  const reviews = useApi<DrawReviews>(
    viewed ? `/api/qa/reviews?period=${viewed}` : null,
  );
  const people = useApi<{id: string; name: string}[]>('/api/coaching');
  const [starting, setStarting] = useState<string | null>(null);
  const [recording, setRecording] = useState<string | null>(null);
  const [f, setF] = useState(BLANK);
  const set = (k: keyof typeof BLANK, v: string | boolean) =>
    setF({...f, [k]: v});
  const perWorker = settings.data?.perWorkerCount ?? null;
  const n = Number(count);
  const countChk = useCheck([
    [
      'count',
      count.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= 50,
      'Enter a number of reviews from 0 to 50',
    ],
  ]);
  const drawChk = useCheck([
    [
      'count',
      perWorker !== null && perWorker !== undefined,
      'Set the number of reviews for each worker in step 1 first',
    ],
    ['month', !!period, 'Choose a month and type a 4-digit year'],
  ]);
  const listChk = useCheck([
    ['rows', !!rows.trim(), 'Paste at least one case, one case to a line'],
  ]);
  const startChk = useCheck([
    ['reviewer', !!f.reviewerId, 'Choose the reviewer'],
    ['case', !!f.caseNumber.trim(), 'Enter the case number'],
    ['program', !!f.program.trim(), 'Enter the program under review'],
    [
      'program',
      f.program.trim().length <= 80,
      'Program name must be 80 characters or fewer',
    ],
    ['office', !!f.office.trim(), 'Enter the office'],
    ['head', !!f.head.trim(), 'Enter the head of household'],
  ]);
  if (settings.loading || draws.loading) return <Loading />;
  if (settings.error) return <ErrorBox e={settings.error} />;
  const saveCount = async () => {
    try {
      await api('PUT', '/api/qa/settings', {perWorkerCount: Number(count)});
      toast.success('Saved. It applies to the next draw.');
      setCount('');
      void settings.reload();
    } catch (e) {
      err(e);
    }
  };
  const upload = async () => {
    const parsed = rows
      .split('\n')
      .map(l => l.trim())
      .filter(Boolean)
      .map(l => {
        const [caseNumber, workerRef, office] = l.split(',').map(x => x.trim());
        return {
          caseNumber,
          workerRef: workerRef || undefined,
          office: office || undefined,
        };
      });
    try {
      const r = await api<{loaded: number}>('POST', '/api/qa/pool', {
        period,
        rows: parsed,
      });
      toast.success(`${r.loaded} cases loaded for ${fmtM(period)}`);
      setRows('');
    } catch (e) {
      err(e);
    }
  };
  const start = async () => {
    const ew = {
      hh: Number(f.hh),
      ed: f.ed,
      cat: false,
      earned: cents(f.earned),
      unearned: cents(f.unearned),
      medical: cents(f.medical),
      depcare: cents(f.depcare),
      child: cents(f.child),
      rent: cents(f.rent),
      util: cents(f.util),
      homeless: f.homeless,
    };
    try {
      const r = await api<{caseId: string}>(
        'POST',
        `/api/qa/reviews/${starting}/start`,
        {
          reviewerId: f.reviewerId,
          caseNumber: f.caseNumber,
          type: f.type,
          office: f.office,
          head: f.head,
          program: f.program.trim(),
          participation: f.participation,
          ew,
        },
      );
      toast.success('Review started and assigned');
      setStarting(null);
      setF(BLANK);
      void reviews.reload();
      go(`/case/${r.caseId}`);
    } catch (e) {
      err(e);
    }
  };
  const draw = async () => {
    try {
      const r = await api<{drawn: number; workers: number}>(
        'POST',
        '/api/qa/draws',
        {period, source},
      );
      toast.success(`${r.drawn} reviews drawn for ${r.workers} workers`);
      void draws.reload();
      setViewed(period);
    } catch (e) {
      err(e);
    }
  };
  return (
    <div>
      <PageHead
        title="QA reviews"
        sub="Quality assurance (QA) reviews check cases that were not drawn for the QC sample. They are kept apart from QC counts and exports."
      />
      <ol className="usa-process-list mb-4">
        <li className="usa-process-list__item">
          <h2 className="usa-process-list__heading">
            Set the reviews for each worker
          </h2>
          <p className="margin-top-05">
            The number of QA reviews each worker gets each month.
          </p>
        </li>
        <li className="usa-process-list__item">
          <h2 className="usa-process-list__heading">Draw a month</h2>
          <p className="margin-top-05">
            Pick the cases for each worker. This needs step 1.
          </p>
        </li>
      </ol>
      <Panel title="1. Reviews for each worker each month" className="mb-4">
        <SummaryBox title="Reviews per worker">
          {perWorker === null || perWorker === undefined
            ? 'Not set yet. Set a number below before you draw a month.'
            : `${perWorker} each month. A change applies to the next draw only.`}
        </SummaryBox>
        <Form check={countChk} onSubmit={countChk.submit(saveCount)}>
          <TextField
            id={countChk.id('count')}
            error={countChk.err('count')}
            className="max-w-xs"
            label="Number of reviews"
            type="number"
            min={0}
            max={50}
            value={count}
            onChange={e => setCount(e.target.value)}
          />
          <Actions>
            <Button type="submit">Save number</Button>
          </Actions>
        </Form>
      </Panel>
      <Panel title="2. Draw a month" className="mb-4">
        <Form check={drawChk} onSubmit={drawChk.submit(draw)}>
          <MonthField
            id={drawChk.id('month')}
            error={drawChk.err('month')}
            legend="Month to draw"
            value={period}
            onChange={setPeriod}
          />
          <PickField
            className="max-w-sm"
            label="Case list"
            value={source}
            onChange={v => setSource(v || 'extract')}
            options={[
              {value: 'extract', label: 'Eligibility-system extract'},
              {value: 'upload', label: 'List you uploaded'},
            ]}
          />
          {drawChk.err('count') && (
            <p
              id={drawChk.id('count')}
              tabIndex={-1}
              className="usa-error-message"
            >
              Error: {drawChk.err('count')}
            </p>
          )}
          <Actions>
            <Button type="submit">
              {period ? `Draw reviews for ${fmtM(period)}` : 'Draw the reviews'}
            </Button>
          </Actions>
        </Form>
        {source === 'upload' && (
          <div className="mt-4">
            <Form check={listChk} onSubmit={listChk.submit(upload)}>
              <AreaField
                id={listChk.id('rows')}
                error={listChk.err('rows')}
                label="Case list for this month"
                hint="One case per line: case number, worker, office. Worker and office are optional."
                value={rows}
                onChange={e => setRows(e.target.value)}
              />
              <Actions>
                <Button type="submit" variant="outline">
                  Load the list
                </Button>
              </Actions>
            </Form>
          </div>
        )}
      </Panel>
      <Panel title="Past draws" className="mb-4 overflow-x-auto">
        {!draws.data?.length ? (
          <Empty>Nothing has been drawn yet.</Empty>
        ) : (
          <Table aria-label="Past draws">
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                <TableHead>List</TableHead>
                <TableHead>Per worker</TableHead>
                <TableHead>Cases in list</TableHead>
                <TableHead>Left out (in QC sample)</TableHead>
                <TableHead>Drawn</TableHead>
                <TableHead>
                  <span className="sr-only">Open</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {draws.data.map(d => (
                <TableRow key={d.id}>
                  <TableCell>{fmtM(d.period)}</TableCell>
                  <TableCell>
                    {d.source === 'extract' ? 'Extract' : 'Uploaded'}
                  </TableCell>
                  <TableCell>{d.perWorkerCount}</TableCell>
                  <TableCell>{d.poolSize}</TableCell>
                  <TableCell>{d.excludedQc}</TableCell>
                  <TableCell>{d.drawn}</TableCell>
                  <TableCell>
                    <Button
                      variant="link"
                      size="sm"
                      onClick={() => setViewed(d.period)}
                    >
                      Show workers
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      {viewed && reviews.data && (
        <Panel title={`Workers in ${fmtM(viewed)}`} className="overflow-x-auto">
          {!reviews.data.workers.length ? (
            <Empty>No reviews drawn.</Empty>
          ) : (
            <Table aria-label="Workers and their QA review targets">
              <TableHeader>
                <TableRow>
                  <TableHead>Worker</TableHead>
                  <TableHead>Target</TableHead>
                  <TableHead>Drawn</TableHead>
                  <TableHead>Done</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {reviews.data.workers.map(w => (
                  <TableRow key={w.workerRef}>
                    <TableCell>{w.workerRef}</TableCell>
                    <TableCell>{w.target}</TableCell>
                    <TableCell>{w.drawn}</TableCell>
                    <TableCell>{w.done}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      )}
      {viewed && reviews.data && (
        <Panel
          title={`Reviews in ${fmtM(viewed)}`}
          className="mt-4 overflow-x-auto"
        >
          {!reviews.data.reviews.length ? (
            <Empty>No reviews drawn.</Empty>
          ) : (
            <Table aria-label="QA reviews drawn for the month">
              <TableHeader>
                <TableRow>
                  <TableHead>Worker</TableHead>
                  <TableHead>Case</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>
                    <span className="sr-only">Action</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {reviews.data.reviews.map(r => (
                  <TableRow key={r.id}>
                    <TableCell>{r.workerRef}</TableCell>
                    <TableCell>
                      {r.reviewNo ??
                        (r.source === 'upload'
                          ? r.caseRef
                          : 'Held in the extract')}
                    </TableCell>
                    <TableCell>{STATUS[r.status]}</TableCell>
                    <TableCell>
                      {r.caseId ? (
                        <>
                          <Button
                            variant="link"
                            size="sm"
                            onClick={() => go(`/case/${r.caseId}`)}
                          >
                            Open the case
                          </Button>
                          <Button
                            variant="link"
                            size="sm"
                            onClick={() => setRecording(r.id)}
                          >
                            Record errors
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="link"
                          size="sm"
                          onClick={() => {
                            setStarting(r.id);
                            setF({
                              ...BLANK,
                              caseNumber:
                                r.source === 'upload' ? (r.caseRef ?? '') : '',
                              office: r.office ?? '',
                            });
                          }}
                        >
                          Start this review
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      )}
      {recording && (
        <QaRecordErrors
          reviewId={recording}
          onClose={() => setRecording(null)}
        />
      )}
      {starting && (
        <Panel title="Start the review" className="mt-4">
          <Banner>
            Type the case facts as the eligibility worker recorded them. The
            reviewer then records what they find, and the review moves through
            the same stages as a QC case. It is never sent to the Federal
            office.
          </Banner>
          <Form check={startChk} onSubmit={startChk.submit(start)}>
            <PickField
              id={startChk.id('reviewer')}
              error={startChk.err('reviewer')}
              label="Reviewer"
              value={f.reviewerId}
              onChange={v => set('reviewerId', v)}
              options={(people.data ?? []).map(u => ({
                value: u.id,
                label: u.name,
              }))}
            />
            <TextField
              id={startChk.id('case')}
              error={startChk.err('case')}
              label="Case number"
              hint="Must be the case that was drawn"
              value={f.caseNumber}
              onChange={e => set('caseNumber', e.target.value)}
            />
            <PickField
              label="Case type"
              value={f.type}
              onChange={v => set('type', v)}
              options={[
                {value: 'Active', label: 'Active'},
                {value: 'Negative', label: 'Negative'},
              ]}
            />
            <TextField
              id={startChk.id('program')}
              error={startChk.err('program')}
              label="Program"
              hint="Enter the program under review, such as SNAP, Medicaid, CHIP, or TANF"
              maxLength={80}
              value={f.program}
              onChange={e => set('program', e.target.value)}
            />
            <TextField
              id={startChk.id('office')}
              error={startChk.err('office')}
              label="Office"
              value={f.office}
              onChange={e => set('office', e.target.value)}
            />
            <TextField
              id={startChk.id('head')}
              error={startChk.err('head')}
              label="Head of household"
              value={f.head}
              onChange={e => set('head', e.target.value)}
            />
            <TextField
              label="Household size"
              type="number"
              min={1}
              value={f.hh}
              onChange={e => set('hh', e.target.value)}
            />
            {(
              [
                'earned',
                'unearned',
                'medical',
                'depcare',
                'child',
                'rent',
                'util',
              ] as const
            ).map(k => (
              <TextField
                key={k}
                label={
                  {
                    earned: 'Earned income per month ($)',
                    unearned: 'Other income per month ($)',
                    medical: 'Medical costs per month ($)',
                    depcare: 'Dependent care per month ($)',
                    child: 'Child support paid per month ($)',
                    rent: 'Rent or mortgage per month ($)',
                    util: 'Utilities per month ($)',
                  }[k]
                }
                type="number"
                min={0}
                value={f[k]}
                onChange={e => set(k, e.target.value)}
              />
            ))}
            <Actions>
              <Button type="submit">Start and assign</Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setStarting(null)}
              >
                Close without saving
              </Button>
            </Actions>
          </Form>
        </Panel>
      )}
    </div>
  );
}
