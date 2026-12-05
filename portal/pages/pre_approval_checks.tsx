// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Extra checks before approval: the cases a pattern suggests may have an error in one element, why, and a place to record what was done. Workers look up a case by number, supervisors see their team's cases and a count per element.
 * @module pages/pre_approval_checks
 * @see docs/PRE_APPROVAL_CHECKS.md
 * @remarks
 * Data handled: keyed case digests (first 12 characters), worker references for supervisors, element names and the plain reasons for each check. A case number typed into the lookup is sent once and is not kept in the browser.
 * Access: preapproval:read to see, preapproval:record to record what was done; the server enforces both, the menu entry hides without the first.
 */
import {safely} from '@/lib/safely';
import {useState} from 'react';
import {toast} from 'sonner';
import {S, api, agencyZone, has, errText} from '@/lib/api';
import {useApi} from '@/lib/hooks';
import {Button} from '@/components/ui/button';
import {RadioGroup, RadioGroupItem} from '@/components/ui/radio_group';
import {
  Actions,
  AreaField,
  Form,
  Field,
  Group,
  useCheck,
} from '@/components/app/form';
import {
  Banner,
  Chip,
  Disclosure,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from '@/components/app/bits';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface Response {
  outcome: string;
  label: string;
  reason: string | null;
  at: string;
}
interface Model {
  id: string;
  version: string;
  listFile: string;
  sha256: string;
  program: 'SNAP';
  scope: 'element';
}
interface Flag {
  id: string;
  model: Model;
  element: {code: string; name: string};
  why: string[];
  response: Response | null;
}
interface Item {
  caseCode: string;
  workerRef?: string;
  flags: Flag[];
}
interface View {
  checkedAt: string | null;
  practiceData: boolean;
  uncheckedCases: number;
  items: Item[];
  summary?: {code: string; name: string; flagged: number; answered: number}[];
}

const OUTCOMES: [string, string][] = [
  ['checked_no_change', 'Checked, no change needed'],
  ['checked_fixed', 'Checked and fixed'],
  ['not_needed', 'Not needed'],
];
const err = (e: unknown) => toast.error(errText(e));
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: agencyZone(),
  });

function Answer({flag, onDone}: {flag: Flag; onDone: () => void}) {
  const [outcome, setOutcome] = useState(flag.response?.outcome ?? '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const needReason = outcome === 'not_needed';
  const chk = useCheck([
    ['outcome', !!outcome, 'Choose what you did'],
    [
      'reason',
      !needReason || reason.trim().length >= 10,
      'Write at least 10 characters on why it is not needed',
    ],
  ]);
  const save = chk.submit(async () => {
    setBusy(true);
    try {
      await api('POST', '/api/pre-approval/respond', {
        flagId: flag.id,
        outcome,
        reason: needReason ? reason.trim() : undefined,
      });
      toast.success('Saved. The case itself did not change.');
      onDone();
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  });
  return (
    <Form onSubmit={save} className="mt-2" check={chk}>
      <Group
        id={chk.id('outcome')}
        error={chk.err('outcome')}
        legend={`What did you do about ${flag.element.name}?`}
      >
        <RadioGroup value={outcome} onValueChange={setOutcome}>
          {OUTCOMES.map(([k, l]) => (
            <label
              key={k}
              className="flex min-h-11 cursor-pointer items-center gap-3"
            >
              <RadioGroupItem value={k} />
              {l}
            </label>
          ))}
        </RadioGroup>
      </Group>
      {needReason && (
        <AreaField
          id={chk.id('reason')}
          error={chk.err('reason')}
          label="Why is it not needed?"
          hint={`Write at least 10 characters. Your supervisor can read this. ${reason.trim().length} typed.`}
          rows={3}
          value={reason}
          onChange={e => setReason(e.target.value)}
        />
      )}
      <Actions>
        <Button type="submit" disabled={busy}>
          Save the answer
        </Button>
      </Actions>
    </Form>
  );
}

function FlagRow({
  flag,
  canRecord,
  onDone,
}: {
  flag: Flag;
  canRecord: boolean;
  onDone: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const r = flag.response;
  return (
    <li className="border-t border-border py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold">{flag.element.name}</span>
        <span className="text-sm text-muted-foreground">
          Element {flag.element.code}
        </span>
        {r ? (
          <Chip tone="ok">{r.label}</Chip>
        ) : (
          <Chip tone="info">Not answered yet</Chip>
        )}
      </div>
      {r && (
        <p className="mt-1 text-sm text-muted-foreground">
          Recorded {when(r.at)}.{r.reason ? ` Reason: ${r.reason}` : ''}
        </p>
      )}
      <Disclosure summary="Why this check is suggested" className="mt-2">
        <ul className="list-disc pl-5">
          {flag.why.map(w => (
            <li key={w}>{w}</li>
          ))}
        </ul>
        <div className="mt-3 border-t border-border pt-3">
          <p className="text-sm font-bold">Approved model identity</p>
          <dl className="mt-1 grid min-w-0 gap-x-3 gap-y-1 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
            <dt className="text-muted-foreground">Program</dt>
            <dd>{flag.model.program}</dd>
            <dt className="text-muted-foreground">Scope</dt>
            <dd>{flag.model.scope}</dd>
            <dt className="text-muted-foreground">Model ID</dt>
            <dd className="min-w-0 break-all select-text">{flag.model.id}</dd>
            <dt className="text-muted-foreground">Version</dt>
            <dd className="min-w-0 break-all select-text">
              {flag.model.version}
            </dd>
            <dt className="text-muted-foreground">List file</dt>
            <dd className="min-w-0 break-all select-text">
              {flag.model.listFile}
            </dd>
            <dt className="text-muted-foreground">SHA-256</dt>
            <dd className="min-w-0 break-all select-text">
              {flag.model.sha256}
            </dd>
          </dl>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          This is a pattern in past cases. It does not mean this case has an
          error.
        </p>
      </Disclosure>
      {canRecord &&
        (editing || !r ? (
          <Answer
            flag={flag}
            onDone={() => {
              setEditing(false);
              onDone();
            }}
          />
        ) : (
          <Button variant="link" size="sm" onClick={() => setEditing(true)}>
            Change the answer
          </Button>
        ))}
    </li>
  );
}

function CaseCard({
  item,
  canRecord,
  onDone,
}: {
  item: Item;
  canRecord: boolean;
  onDone: () => void;
}) {
  return (
    <Panel
      className="mb-4"
      title={`Case ${item.caseCode}`}
      hint={item.workerRef ? `Worker ${item.workerRef}` : undefined}
    >
      <ul>
        {item.flags.map(f => (
          <FlagRow key={f.id} flag={f} canRecord={canRecord} onDone={onDone} />
        ))}
      </ul>
    </Panel>
  );
}

function Lookup({canRecord, onDone}: {canRecord: boolean; onDone: () => void}) {
  const [num, setNum] = useState('');
  const [found, setFound] = useState<View | null>(null);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const look = async () => {
    setBusy(true);
    try {
      setFound(
        await api('POST', '/api/pre-approval/lookup', {
          caseNumber: num.trim(),
        }),
      );
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-labelledby="lookup-h" className="mb-6">
      <h2 id="lookup-h" className="mb-2 text-xl font-bold">
        Look up a case
      </h2>
      <form
        role="search"
        noValidate
        onSubmit={e => {
          e.preventDefault();
          if (!num.trim()) {
            setMissing(true);
            return;
          }
          setMissing(false);
          void look();
        }}
      >
        <Field
          id="lookup-case"
          label="Case number"
          hint="The number from the eligibility system. It is not saved."
          error={missing ? 'Enter the case number' : undefined}
        >
          {a => (
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end">
              <input
                {...a}
                className={`usa-input min-w-0 flex-1${missing ? ' usa-input--error' : ''}`}
                type="search"
                name="case-number"
                autoComplete="off"
                spellCheck={false}
                value={num}
                onChange={e => {
                  setNum(e.target.value);
                  setFound(null);
                }}
              />
              <Button
                className="w-full sm:w-auto sm:shrink-0"
                type="submit"
                disabled={busy}
              >
                Look up the case
              </Button>
            </div>
          )}
        </Field>
      </form>
      <div aria-live="polite" className="mt-3">
        {found &&
          (found.items.length ? (
            found.items.map(i => (
              <CaseCard
                key={i.caseCode}
                item={i}
                canRecord={canRecord}
                onDone={() => {
                  onDone();
                  void look();
                }}
              />
            ))
          ) : (
            <Empty>
              No extra checks found for this case number, or the case is not on
              your list.
            </Empty>
          ))}
      </div>
    </section>
  );
}

export default function PreApprovalChecks() {
  const view = useApi<View>('/api/pre-approval');
  const canRecord = has('preapproval:record');
  if (view.loading) return <Loading />;
  if (view.error) return <ErrorBox e={view.error} />;
  const v = view.data!;
  const open = v.items.reduce(
    (n, i) => n + i.flags.filter(f => !f.response).length,
    0,
  );
  return (
    <div>
      <PageHead
        title="Extra checks before approval"
        sub="Cases where one part, such as wages or shelter costs, may need checking before you approve. This is separate from SNAP QC review prioritization, which guides human follow-up on cases already selected in the random QC sample."
      />
      <div className="usa-alert usa-alert--info usa-alert--slim mb-4">
        <div className="usa-alert__body">
          <p className="usa-alert__text">
            <b>Advice only.</b> A check never delays approval or the{' '}
            {S.ref!.processingDays}-day clock.
          </p>
        </div>
      </div>
      {v.practiceData && (
        <Banner tone="warn">
          These checks use practice data. Do not rely on them for real cases.
        </Banner>
      )}
      {v.uncheckedCases > 0 && (
        <Banner>
          {v.uncheckedCases === 1
            ? '1 case could not be checked in the last run.'
            : `${v.uncheckedCases} cases could not be checked in the last run.`}{' '}
          A case not listed here may still have errors.
        </Banner>
      )}

      <Lookup canRecord={canRecord} onDone={safely(view.reload)} />

      {v.summary && (
        <Panel
          className="mt-4 overflow-x-auto"
          title="Checks by element"
          hint="Counts for your team. No count is kept for a single worker."
        >
          {!v.summary.length ? (
            <Empty>No checks are listed for your team.</Empty>
          ) : (
            <Table aria-label="Extra checks by element">
              <TableHeader>
                <TableRow>
                  <TableHead>Element</TableHead>
                  <TableHead>Suggested</TableHead>
                  <TableHead>Answered</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {v.summary.map(s => (
                  <TableRow key={s.code}>
                    <TableCell>
                      {s.name}{' '}
                      <span className="text-sm text-muted-foreground">
                        ({s.code})
                      </span>
                    </TableCell>
                    <TableCell>{s.flagged}</TableCell>
                    <TableCell>{s.answered}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      )}

      <section aria-label="Cases with extra checks" className="mt-6">
        <h2 className="mb-1 text-xl font-bold">
          Cases with extra checks{open ? ` (${open} not answered)` : ''}
        </h2>
        {v.checkedAt && (
          <p className="mb-3 text-sm text-muted-foreground">
            Last checked {when(v.checkedAt)}.
          </p>
        )}
        {!v.items.length ? (
          <Panel>
            <Empty>
              {v.checkedAt
                ? `No cases are listed. The last check ran ${when(v.checkedAt)}. Checks run on the schedule your agency sets.`
                : 'No check has run yet. Checks run on the schedule your agency sets.'}{' '}
              To check one case now, use{' '}
              <a className="usa-link" href="#lookup-case">
                Look up a case
              </a>{' '}
              above.
            </Empty>
          </Panel>
        ) : (
          v.items.map(i => (
            <CaseCard
              key={i.caseCode}
              item={i}
              canRecord={canRecord}
              onDone={safely(view.reload)}
            />
          ))
        )}
      </section>
    </div>
  );
}
