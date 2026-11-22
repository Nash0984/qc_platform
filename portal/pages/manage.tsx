// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Management screens: unit workload, the Federal upload file of cleared reviews (made and approved here, saved once approved and sent to SNAP-QCS by staff; a draft is withdrawn when a case in it is reopened), results for the person's area (state, office, unit or own), with the sample months and review count behind the sample rate, and a cost-share calculator.
 * @module pages/manage
 * @see QC Policy Memo 16-02
 * @see Handbook 623 and 1240
 * @see H.R.1 section 10105
 * @see docs/SUPERVISOR_DUTIES.md
 * @remarks
 * Data handled: Reviewer names and workload counts, aggregate error figures, the transmittal file with its SHA-256 hash. Reviewer error counts are deliberately not shown.
 * Access: Unit: coaching:read:unit. Transmit: transmit:create, with step-up to approve. Results: analytics:read:state, :office or :unit. Corrective actions: ca:read, and ca:write to add.
 */
import {
  Actions,
  Form,
  PickField,
  TextField,
  useCheck,
} from '@/components/app/form';
import {useState} from 'react';
import {ReviewIntakeForecast} from '@/components/app/review_intake_forecast';
import {TransmittalFollowUp} from '@/components/app/transmittal_follow_up';
import {
  S,
  api,
  ApiError,
  has,
  money,
  cite,
  fmtM,
  marks,
  saveText,
  type Analytics,
  type Case,
  todayYmd,
} from '@/lib/api';
import {useApi, useStepUp} from '@/lib/hooks';
import {
  PageHead,
  Panel,
  Stat,
  Loading,
  ErrorBox,
  Empty,
  Bar,
  Chip,
  Banner,
  Disclosure,
} from '@/components/app/bits';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {Button} from '@/components/ui/button';
import {
  DialogDescription,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {toast} from 'sonner';

export function Unit() {
  const co = useApi<
    {
      id: string;
      name: string;
      cases: number;
      submitted: number;
      returned: number;
    }[]
  >('/api/coaching');
  const cs = useApi<Case[]>('/api/cases');
  if (co.loading || cs.loading) return <Loading />;
  if (co.error || cs.error) return <ErrorBox e={(co.error || cs.error)!} />;
  const cases = cs.data ?? [];
  const stages: string[] = S.ref!.stages;
  const used = stages.map((s, i) => ({
    s,
    n: cases.filter(c => c.stage === i).length,
  }));
  const empty = used.filter(x => !x.n).map(x => x.s);
  return (
    <>
      <PageHead
        title="Unit workload"
        sub="Shows workload only. Error counts are left out so no one is rewarded for finding fewer errors (QC Policy Memo 16-02)."
      />
      {has('coaching:read:state') && has('coaching:read:unit') && (
        <ReviewIntakeForecast />
      )}
      <Panel className="mb-4 overflow-x-auto p-0">
        <Table aria-label="Workload and rework by reviewer">
          <TableHeader>
            <TableRow>
              <TableHead>Reviewer</TableHead>
              <TableHead className="text-right">Assigned</TableHead>
              <TableHead className="text-right">Submitted</TableHead>
              <TableHead className="text-right">Returned for rework</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(co.data ?? []).map(c => (
              <TableRow key={c.id}>
                <TableHead scope="row" className="font-normal">
                  {c.name}
                </TableHead>
                <TableCell className="text-right">{c.cases}</TableCell>
                <TableCell className="text-right">{c.submitted}</TableCell>
                <TableCell className="text-right">{c.returned}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>
      <Panel title="Cases by stage">
        {used.every(x => !x.n) ? (
          <Empty>
            No cases yet. Cases appear here when they come in from the sample
            list.
          </Empty>
        ) : (
          <>
            <ul className="space-y-1 text-base">
              {used
                .filter(x => x.n)
                .map(x => (
                  <li key={x.s}>
                    <b>{x.n}</b> at {x.s}
                  </li>
                ))}
            </ul>
            {empty.length > 0 && (
              <p className="mt-2 text-sm text-muted-foreground">
                No cases at {empty.join(', ')}.
              </p>
            )}
          </>
        )}
      </Panel>
    </>
  );
}

/** The federal fiscal year starts October 1 of the year before its number. */
const thisFy = () => {
  const [y, m] = todayYmd().split('-').map(Number);
  return y + (m >= 10 ? 1 : 0);
};
const STATUS: Record<string, string> = {
  drafted: 'Waiting for approval',
  approved: 'Approved · not recorded as sent',
  released: 'Recorded as sent',
  withdrawn: 'Withdrawn because a case in it was reopened',
};

export function Transmit() {
  const {data, error, loading, reload} = useApi<
    {
      id: string;
      review_count: number;
      fiscal_year: number;
      case_type: string;
      status: string;
    }[]
  >('/api/transmittals');
  const stepUp = useStepUp();
  const [fy, setFy] = useState(String(thisFy()));
  const [caseType, setCaseType] = useState('Active');
  /** The file open in the View file dialog, with the name it saves under and whether it is approved. */
  const [file, setFile] = useState<{
    hash: string;
    file: string;
    name: string;
    approved: boolean;
  } | null>(null);
  const [confirmSent, setConfirmSent] = useState<string | null>(null);
  const [followUp, setFollowUp] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [fail, setFail] = useState('');
  const [conflict, setConflict] = useState<{
    message: string;
    fileIds: string[];
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const chk = useCheck([['fy', fy !== '', 'Choose a fiscal year']]);
  const draft = async () => {
    setBusy(true);
    setFail('');
    setConflict(null);
    try {
      await api('POST', '/api/transmittals', {fiscalYear: +fy, caseType});
      toast.success('Upload file made. Check it, then approve it.');
      void reload();
    } catch (e) {
      if (
        e instanceof ApiError &&
        e.status === 409 &&
        (e.code === 'review_already_reserved' ||
          e.code === 'reviews_already_sent')
      ) {
        await reload();
        setConflict({
          message: e.message,
          fileIds: Array.isArray(e.detail)
            ? e.detail.filter((id): id is string => typeof id === 'string')
            : [],
        });
      } else {
        setFail((e as Error).message);
      }
    } finally {
      setBusy(false);
    }
  };
  const viewFile = async (t: {
    id: string;
    fiscal_year: number;
    case_type: string;
  }) => {
    try {
      const f = await api<{hash: string; file: string; status: string}>(
        'GET',
        `/api/transmittals/${t.id}`,
      );
      setFile({
        hash: f.hash,
        file: f.file,
        name: `snap-qcs-upload-fy${t.fiscal_year}-${t.case_type.toLowerCase()}.txt`,
        approved: f.status === 'approved' || f.status === 'released',
      });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const approve = async (id: string) => {
    try {
      await stepUp(() => api('POST', `/api/transmittals/${id}/approve`, {}));
      toast.success('Upload file approved. Send it to SNAP-QCS yourself.');
      void reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const recordSent = async () => {
    if (!confirmSent) return;
    setRecording(true);
    try {
      await stepUp(() =>
        api('POST', `/api/transmittals/${confirmSent}/record-sent`, {
          confirmed: true,
        }),
      );
      toast.success('Staff confirmation recorded.');
      setConfirmSent(null);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      void reload();
      setRecording(false);
    }
  };
  if (loading) return <Loading />;
  if (error && (!conflict || error.status === 401 || error.status === 403))
    return <ErrorBox e={error} retry={() => void reload()} />;
  const stages: string[] = S.ref!.stages;
  const years = [thisFy(), thisFy() - 1, thisFy() - 2].map(y => ({
    value: String(y),
    label: `FY${y}`,
  }));
  return (
    <>
      <PageHead
        title="Federal upload file"
        sub="This page makes one upload file of cleared cases for the SNAP Quality Control System (SNAP-QCS), the Federal office's system. You approve each file. You cannot approve a file that holds a case you cleared yourself."
      />
      <div className="usa-alert usa-alert--warning usa-alert--slim mb-4">
        <div className="usa-alert__body">
          <p className="usa-alert__text">
            This page does not send anything or check federal acceptance. Staff
            upload the file separately in SNAP-QCS. The file format has not yet
            been tested with SNAP-QCS.
          </p>
        </div>
      </div>
      <Panel title="How it works" className="mb-4">
        <ol className="usa-list text-base">
          <li>
            Choose a fiscal year and case type. Active and negative reviews go
            in separate files.
          </li>
          <li>Check the file with View file.</li>
          <li>
            Approve the file after confirming your sign-in. The cases stay
            cleared until you record sending the file.
          </li>
          <li>
            Open the approved file with View file, select Save the file, and
            send it to SNAP-QCS yourself.
          </li>
          <li>
            If SNAP-QCS rejects the file, do not record it as sent. Use the
            rejection details to correct the affected reviews and approve a new
            file.
          </li>
          <li>
            After the upload is sent, return here and select Record as sent. Its
            cases move to {stages[marks().released] ?? 'the final stage'}.
          </li>
        </ol>
      </Panel>
      {fail && (
        <Banner tone="bad">
          <b>The upload file was not made.</b> {fail}
        </Banner>
      )}
      <div role="status">
        {conflict && (
          <Banner>
            {conflict.message}{' '}
            {error ? (
              <>
                The upload list could not be refreshed.{' '}
                <Button variant="outline" onClick={() => void reload()}>
                  Retry loading the list
                </Button>
              </>
            ) : (
              <>
                Select <b>View file</b> on the matching upload file below.
              </>
            )}
          </Banner>
        )}
      </div>
      <Panel className="mb-4">
        <Form check={chk} onSubmit={chk.submit(draft)}>
          <div className="flex flex-wrap items-end gap-3">
            <PickField
              label="Fiscal year"
              id={chk.id('fy')}
              error={chk.err('fy')}
              className="w-40"
              value={fy}
              onChange={setFy}
              options={years}
            />
            <PickField
              label="Case type"
              id="transmittal-case-type"
              className="w-40"
              value={caseType}
              onChange={setCaseType}
              options={[
                {value: 'Active', label: 'Active reviews'},
                {value: 'Negative', label: 'Negative reviews'},
              ]}
            />
            <Button type="submit" disabled={busy}>
              Make an upload file from cleared cases
            </Button>
          </div>
        </Form>
      </Panel>
      <div className="space-y-3">
        {(data ?? []).map(t => (
          <Panel key={t.id}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b>
                {t.review_count} {t.review_count === 1 ? 'review' : 'reviews'} ·
                FY{t.fiscal_year} · {t.case_type}
              </b>
              <Chip tone={t.status === 'released' ? 'ok' : 'warn'}>
                {STATUS[t.status] ?? t.status}
              </Chip>
            </div>
            {conflict?.fileIds.includes(t.id) && (
              <p className="mt-2 text-sm">
                This file already includes reviews from your selection.
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => void viewFile(t)}
              >
                View file
              </Button>
              {t.status === 'drafted' && (
                <Button size="sm" onClick={() => void approve(t.id)}>
                  Approve the upload file
                </Button>
              )}
              {t.status === 'approved' && (
                <Button size="sm" onClick={() => setConfirmSent(t.id)}>
                  Record as sent
                </Button>
              )}
              {t.status === 'released' && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setFollowUp(t.id)}
                >
                  Eligibility follow-up
                </Button>
              )}
            </div>
          </Panel>
        ))}
        {!data?.length && (
          <Empty>
            No upload files yet. Choose a fiscal year above, then select “Make
            an upload file from cleared cases”.
          </Empty>
        )}
      </div>
      <Dialog
        open={followUp !== null}
        onOpenChange={open => !open && setFollowUp(null)}
      >
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-auto">
          <DialogHeader>
            <DialogTitle>Eligibility follow-up</DialogTitle>
            <DialogDescription>
              Use released SNAP underpayment findings to start or check
              follow-up in the eligibility system.
            </DialogDescription>
          </DialogHeader>
          {followUp && <TransmittalFollowUp key={followUp} id={followUp} />}
        </DialogContent>
      </Dialog>
      <Dialog
        open={confirmSent !== null}
        onOpenChange={open => {
          if (!open && !recording) setConfirmSent(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record the federal upload as sent</DialogTitle>
            <DialogDescription>
              Confirm only if this exact file was sent in SNAP-QCS. This records
              your confirmation; it does not send the file or mark it as
              federally accepted.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={recording}
              onClick={() => setConfirmSent(null)}
            >
              Close without recording
            </Button>
            <Button disabled={recording} onClick={() => void recordSent()}>
              Confirm it was sent
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={!!file} onOpenChange={o => !o && setFile(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="serif">Federal upload file</DialogTitle>
            <DialogDescription>
              {file?.approved
                ? 'This file is approved. Save it, then send it to SNAP-QCS.'
                : 'Check the rows before you approve the file. You can save it after it is approved.'}
            </DialogDescription>
          </DialogHeader>
          <div className="mono text-xs text-muted-foreground">
            SHA-256 {file?.hash}
          </div>
          <pre
            tabIndex={0}
            role="region"
            aria-label="Scrollable text"
            className="mono max-h-96 overflow-auto rounded bg-secondary p-3 text-xs"
          >
            {file?.file}
          </pre>
          {file?.approved && (
            <Actions>
              <Button onClick={() => saveText(file.file, file.name)}>
                Save the file
              </Button>
            </Actions>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

const num = (v: string) => Number(v.replace(/[,$%\s]/g, ''));
function CostShare() {
  const [per, setPer] = useState('');
  const [cost, setCost] = useState('');
  const [fy, setFy] = useState('');
  const [r, setR] = useState<{
    per: number;
    tier: string;
    sharePct: number;
    stateCost: number;
  } | null>(null);
  const [err, setErr] = useState('');
  const chk = useCheck([
    [
      'per',
      per.trim() !== '' && num(per) >= 0 && num(per) <= 100,
      'Enter the payment error rate as a percent from 0 to 100',
    ],
    [
      'fy',
      /^\d{4}$/.test(fy.trim()),
      'Enter the fiscal year as 4 digits, for example 2028',
    ],
    [
      'cost',
      cost.trim() !== '' && num(cost) >= 0,
      'Enter the annual benefit costs in dollars',
    ],
  ]);
  const run = async () => {
    try {
      setErr('');
      setR(
        await api<NonNullable<typeof r>>(
          'GET',
          `/api/cost-share?per=${encodeURIComponent(num(per))}&benefitCosts=${Math.round(num(cost) * 100)}&fiscalYear=${encodeURIComponent(fy.trim())}`,
        ),
      );
    } catch (e) {
      setR(null);
      setErr((e as Error).message);
    }
  };
  return (
    <Panel
      title="Jurisdiction cost share of benefits (H.R.1, the 2025 budget law, section 10105)"
      hint="Starts FY2028"
      className="mb-4"
    >
      <Form check={chk} onSubmit={chk.submit(run)}>
        <div className="flex flex-wrap items-start gap-3">
          <TextField
            label="Payment error rate (%)"
            id={chk.id('per')}
            error={chk.err('per')}
            hint="Enter your jurisdiction's official payment error rate. This page does not show the official rate."
            className="w-72"
            inputMode="decimal"
            value={per}
            onChange={e => setPer(e.target.value)}
          />
          <TextField
            label="Fiscal year"
            id={chk.id('fy')}
            error={chk.err('fy')}
            hint="For example, 2028"
            className="w-36"
            inputMode="numeric"
            value={fy}
            onChange={e => setFy(e.target.value)}
          />
          <TextField
            label="Annual benefit costs ($)"
            id={chk.id('cost')}
            error={chk.err('cost')}
            hint="For example, 150,000,000"
            className="w-56"
            inputMode="decimal"
            value={cost}
            onChange={e => setCost(e.target.value)}
          />
        </div>
        <div>
          <Button type="submit">Calculate</Button>
        </div>
      </Form>
      <div role="status" aria-live="polite">
        {err && (
          <p className="mt-3 text-base text-destructive">
            The share was not worked out. {err}
          </p>
        )}
        {r && (
          <div className="usa-summary-box mt-3">
            <div className="usa-summary-box__body">
              <p className="usa-summary-box__text m-0">
                At {r.per}% (the {r.tier} band) the jurisdiction pays{' '}
                <b>{r.sharePct}%</b> of benefit costs:{' '}
                <b>{money(r.stateCost)}</b> a year.
              </p>
            </div>
          </div>
        )}
      </div>
      <Disclosure summary="What this calculator leaves out" className="mt-3">
        <p className="text-base">
          The dollar error rate on this page comes from the sample. It is not
          the official, weighted payment error rate, so it is not filled in
          here. The calculator does not decide which year's rate applies to
          FY2028. It also leaves out the delay for jurisdictions with a high
          error rate.
        </p>
      </Disclosure>
    </Panel>
  );
}

const SCOPE: Record<string, string> = {
  state: 'Statewide results',
  office: 'Results for your office',
  unit: 'Results for your unit',
  self: 'Results for your own reviews',
};

export function Insights() {
  const {data, error, loading} = useApi<Analytics>('/api/analytics');
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const a = data!;
  const offices = Object.entries(a.byOffice).sort(
    (x, y) => y[1].err / (y[1].n || 1) - x[1].err / (x[1].n || 1),
  );
  const elems = Object.entries(a.byElem).sort(
    (x, y) => y[1].dollars - x[1].dollars,
  );
  const maxD = Math.max(1, ...elems.map(([, v]) => v.dollars));
  const months = Object.entries(a.byMonth).sort((x, y) =>
    x[0].localeCompare(y[0]),
  );
  const maxM = Math.max(
    0.0001,
    ...months.map(([, v]) => (v.issued ? v.dollars / v.issued : 0)),
  );
  const causes = Object.entries(a.byCause).sort(
    (x, y) => y[1].dollars - x[1].dollars,
  );
  const maxC = Math.max(1, ...causes.map(([, v]) => v.dollars));
  const hasData =
    months.length + causes.length + offices.length + elems.length > 0;
  return (
    <>
      <PageHead
        title="Error results"
        sub={
          a.postTransmissionOnly
            ? `Shows only reviews already sent to the Federal office (FNA). Results are not shared with the agency before then (${cite('post_transmission_results')}).`
            : (SCOPE[a.scope] ?? 'Results you can see')
        }
      />
      {a.unratedReviewsByMonth &&
        Object.keys(a.unratedReviewsByMonth).length > 0 && (
          <Banner tone="warn">
            The error tolerance has not been published for{' '}
            {Object.entries<number>(a.unratedReviewsByMonth)
              .map(([m, n]) => `${fmtM(m)} (${n} review${n === 1 ? '' : 's'})`)
              .join(', ')}
            . Those reviews are counted but not classed as error or no error.
          </Banner>
        )}
      <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
        <Stat label="Reviews" value={a.cases} />
        <Stat label="With errors" value={a.errors} />
        <Stat
          label="Dollar error rate (sample)"
          value={
            a.dollarErrorRate === null || a.dollarErrorRate === undefined
              ? 'None yet'
              : `${(a.dollarErrorRate * 100).toFixed(2)}%`
          }
          note={
            months.length
              ? `From ${a.cases} cleared ${a.cases === 1 ? 'review' : 'reviews'} in sample months ${fmtM(months[0][0])} to ${fmtM(months[months.length - 1][0])}, not weighted. Not the official rate. The Payment error rate page weights each fiscal year by its universe counts.`
              : `From ${a.cases} cleared ${a.cases === 1 ? 'review' : 'reviews'}, not weighted. Not the official rate.`
          }
        />
        <Stat
          label="Overissued and underissued error dollars"
          value={`${money(a.overissuedDollars)} / ${money(a.underissuedDollars)}`}
        />
      </div>
      {!hasData && (
        <Banner>
          Results appear here after the first review is cleared.{' '}
          {a.cases
            ? `${a.cases} ${a.cases === 1 ? 'review is' : 'reviews are'} counted so far, with no error dollars yet.`
            : 'No review has been cleared yet.'}
        </Banner>
      )}
      {hasData && (
        <>
          <div className="mb-4 grid gap-4 lg:grid-cols-2">
            <Panel title="Dollar error rate by sample month">
              {months.length === 0 ? (
                <Empty>
                  No results to show yet. They appear after reviews are cleared.
                </Empty>
              ) : (
                <div className="space-y-3">
                  {months.map(([m, v]) => (
                    <div key={m}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span>{fmtM(m)}</span>
                        <span className="text-xs text-muted-foreground">
                          {v.issued
                            ? ((100 * v.dollars) / v.issued).toFixed(2)
                            : '0.00'}
                          % · {v.err} of {v.n} reviews
                        </span>
                      </div>
                      <Bar
                        pct={
                          (100 * (v.issued ? v.dollars / v.issued : 0)) / maxM
                        }
                        tone="warn"
                      />
                    </div>
                  ))}
                </div>
              )}
            </Panel>
            <Panel title="Error dollars by cause">
              {causes.length === 0 ? (
                <Empty>No error dollars have been found.</Empty>
              ) : (
                <div className="space-y-3">
                  {causes.map(([c, v]) => (
                    <div key={c}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span>
                          {c} {S.ref!.CAUSE[c] || ''}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {v.party} · {v.n} · {money(v.dollars)}
                        </span>
                      </div>
                      <Bar pct={(100 * v.dollars) / maxC} tone="warn" />
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        </>
      )}
      <CostShare />
      {hasData && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="By office">
              {offices.length === 0 ? (
                <Empty>
                  No results have been sent to the Federal office yet.
                </Empty>
              ) : (
                <div className="space-y-3">
                  {offices.map(([o, v]) => (
                    <div key={o}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span>{o}</span>
                        <span className="text-xs text-muted-foreground">
                          {v.err} of {v.n} · {money(v.dollars)}
                        </span>
                      </div>
                      <Bar pct={v.n ? (100 * v.err) / v.n : 0} />
                    </div>
                  ))}
                </div>
              )}
            </Panel>
            <Panel title="By element">
              {elems.length === 0 ? (
                <Empty>No errors by element have been found.</Empty>
              ) : (
                <div className="space-y-3">
                  {elems.map(([e, v]) => (
                    <div key={e}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span>
                          {e} {S.ref!.ELNAME[e] || ''}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {v.n} · {money(v.dollars)}
                        </span>
                      </div>
                      <Bar pct={(100 * v.dollars) / maxD} tone="warn" />
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        </>
      )}
    </>
  );
}
