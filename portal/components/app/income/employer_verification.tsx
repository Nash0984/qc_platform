// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Case panel for consent-based employer or payroll verification: record consent, draft the request from the State's wording, log that it was sent, and log the answer.
 * @see X-6.3
 * @module components/app/income/employer_verification
 * @remarks
 * Data handled: the consenting person's name, consent dates, employer names, request wording and amounts; nothing is kept in the browser. Nothing is sent from here.
 * Access: anyone who can open the case sees it; the buttons that record something need doc:verify. The server enforces both.
 */
import {useState} from 'react';
import {toast} from 'sonner';
import {api, has, errText} from '@/lib/api';
import {useApi} from '@/lib/hooks';
import {Button} from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Actions,
  AreaField,
  CheckRow,
  Form,
  PickField,
  TextField,
  useCheck,
} from '@/components/app/form';
import {Chip, Empty, ErrorBox, Loading} from '@/components/app/bits';

const err = (e: unknown) => toast.error(errText(e));
const today = () => new Date().toISOString().slice(0, 10);
const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
const METHODS = [
  {value: 'written', label: 'In writing'},
  {value: 'verbal', label: 'Spoken'},
  {value: 'electronic', label: 'Electronic'},
];
const CHANNELS = [
  {value: 'mail', label: 'Mail'},
  {value: 'email', label: 'Email'},
  {value: 'portal', label: 'Employer portal'},
  {value: 'phone', label: 'Phone'},
];

type EmployerRequest = {
  id: string;
  employerName: string;
  incomeLabel: string;
  sentOn: string;
  status: string;
  answeredOn?: string | null;
  responseAmountCents?: number | null;
  responseNote?: string | null;
};
type EmployerConsent = {
  id: string;
  personName: string;
  givenOn: string;
  expiresOn?: string | null;
  status: string;
  expired?: boolean;
};
type EmployerData = {
  offered: boolean;
  wordingSet?: boolean;
  consents: EmployerConsent[];
  requests: EmployerRequest[];
};

function Response({
  caseId,
  r,
  done,
}: {
  caseId: string;
  r: EmployerRequest;
  done: () => void;
}) {
  const [f, setF] = useState({
    on: today(),
    amount: '',
    note: '',
    none: false,
  });
  const save = async () => {
    try {
      await api(
        'POST',
        `/api/cases/${caseId}/employer-verification/requests/${r.id}/response`,
        {
          answeredOn: f.on,
          noAnswer: f.none,
          ...(f.amount !== '' && !f.none
            ? {amountCents: Math.round(Number(f.amount) * 100)}
            : {}),
          ...(f.note ? {note: f.note} : {}),
        },
      );
      toast.success('Answer logged');
      done();
    } catch (e) {
      err(e);
    }
  };
  const chk = useCheck([
    ['on', /^\d{4}-\d{2}-\d{2}$/.test(f.on), 'Write the date like 2026-10-14'],
    [
      'amt',
      f.none || f.amount === '' || !Number.isNaN(Number(f.amount)),
      'Enter the amount in dollars',
    ],
  ]);
  return (
    <Form check={chk} onSubmit={chk.submit(save)}>
      <div className="flex flex-wrap items-end gap-3">
        <TextField
          label="Date of the answer"
          id={chk.id('on')}
          error={chk.err('on')}
          value={f.on}
          onChange={e => setF({...f, on: e.target.value})}
        />
        <TextField
          label="Monthly amount the employer gave, in dollars"
          inputMode="decimal"
          id={chk.id('amt')}
          error={chk.err('amt')}
          disabled={f.none}
          value={f.amount}
          onChange={e => setF({...f, amount: e.target.value})}
        />
        <TextField
          label="Note"
          optional
          value={f.note}
          onChange={e => setF({...f, note: e.target.value})}
        />
        <CheckRow
          label="The employer did not answer"
          checked={f.none}
          onChange={v => setF({...f, none: v})}
        />
        <Actions>
          <Button size="sm" type="submit">
            Log the answer
          </Button>
        </Actions>
      </div>
    </Form>
  );
}

/** The employer or payroll panel. */
export function EmployerVerification({
  caseId,
  onChange,
}: {
  caseId: string;
  onChange: () => void;
}) {
  const ev = useApi<EmployerData>(`/api/cases/${caseId}/employer-verification`);
  const inc = useApi<{lines: {id: string; label: string}[]}>(
    `/api/cases/${caseId}/income`,
  );
  const can = has('doc:verify');
  const [c, setC] = useState({
    personName: '',
    method: 'written',
    givenOn: today(),
    expiresOn: '',
  });
  const [rq, setRq] = useState({
    incomeId: '',
    consentId: '',
    employerName: '',
    channel: 'mail',
    sentOn: today(),
    body: '',
  });
  const [open, setOpen] = useState<string | null>(null);
  const [wd, setWd] = useState<string | null>(null);
  const [wdNote, setWdNote] = useState('');
  const [tryWd, setTryWd] = useState(false);
  const cChk = useCheck([
    [
      'person',
      c.personName.trim().length >= 2,
      'Write the name of the person who agreed',
    ],
    [
      'given',
      /^\d{4}-\d{2}-\d{2}$/.test(c.givenOn),
      'Write the date like 2026-10-14',
    ],
  ]);
  const rChk = useCheck([
    ['income', !!rq.incomeId, 'Choose the income line'],
    ['consent', !!rq.consentId, 'Choose the consent'],
    ['employer', rq.employerName.trim().length >= 2, 'Write the employer name'],
    [
      'sent',
      /^\d{4}-\d{2}-\d{2}$/.test(rq.sentOn),
      'Write the date like 2026-10-14',
    ],
  ]);
  if (ev.loading || inc.loading) return <Loading />;
  if (ev.error) return <ErrorBox e={ev.error} />;
  if (inc.error) return <ErrorBox e={inc.error} />;
  const d = ev.data!;
  const reloadAll = () => {
    void ev.reload();
    void inc.reload();
    onChange();
  };
  if (!d.offered)
    return (
      <Empty>
        Your State has not turned on consent-based employer verification. A
        State administrator can turn it on under Document checks.
      </Empty>
    );
  const live = d.consents.filter(x => x.status === 'active' && !x.expired);
  const consent = async () => {
    try {
      await api('POST', `/api/cases/${caseId}/employer-verification/consents`, {
        personName: c.personName.trim(),
        method: c.method,
        givenOn: c.givenOn,
        ...(c.expiresOn ? {expiresOn: c.expiresOn} : {}),
      });
      setC({...c, personName: '', expiresOn: ''});
      toast.success('Consent recorded');
      void ev.reload();
    } catch (e) {
      err(e);
    }
  };
  const withdraw = async () => {
    if (!wd) return;
    try {
      await api(
        'POST',
        `/api/cases/${caseId}/employer-verification/consents/${wd}/withdraw`,
        {note: wdNote.trim()},
      );
      setWd(null);
      setWdNote('');
      void ev.reload();
    } catch (e) {
      err(e);
    }
  };
  const draft = async () => {
    try {
      const r = await api<{body: string}>(
        'POST',
        `/api/cases/${caseId}/employer-verification/draft`,
        {
          incomeId: rq.incomeId,
          consentId: rq.consentId,
          employerName: rq.employerName.trim(),
        },
      );
      setRq({...rq, body: r.body});
    } catch (e) {
      err(e);
    }
  };
  const log = async () => {
    try {
      await api('POST', `/api/cases/${caseId}/employer-verification/requests`, {
        incomeId: rq.incomeId,
        consentId: rq.consentId,
        employerName: rq.employerName.trim(),
        channel: rq.channel,
        sentOn: rq.sentOn,
        ...(rq.body ? {letterBody: rq.body} : {}),
      });
      setRq({...rq, body: '', employerName: ''});
      toast.success('Request logged');
      reloadAll();
    } catch (e) {
      err(e);
    }
  };
  const ready =
    rq.incomeId && rq.consentId && rq.employerName.trim().length >= 2;
  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-semibold">Consent</h3>
        {!d.consents.length ? (
          <p className="text-sm text-muted-foreground">
            No consent is recorded for this case.
          </p>
        ) : (
          <ul className="divide-y text-sm">
            {d.consents.map(x => (
              <li key={x.id} className="flex flex-wrap items-center gap-2 py-2">
                <span>
                  {x.personName}, given {x.givenOn}
                  {x.expiresOn ? `, runs out ${x.expiresOn}` : ''}
                </span>
                <Chip tone={x.status === 'active' && !x.expired ? 'ok' : 'bad'}>
                  {x.status === 'withdrawn'
                    ? 'Withdrawn'
                    : x.expired
                      ? 'Ran out'
                      : 'Active'}
                </Chip>
                {can && x.status === 'active' && (
                  <Button variant="link" size="sm" onClick={() => setWd(x.id)}>
                    Withdraw this consent
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {can && (
          <Form check={cChk} onSubmit={cChk.submit(consent)}>
            <div className="mt-2 flex flex-wrap items-end gap-3">
              <TextField
                label="Person who agreed"
                id={cChk.id('person')}
                error={cChk.err('person')}
                value={c.personName}
                onChange={e => setC({...c, personName: e.target.value})}
              />
              <PickField
                label="How consent was given"
                value={c.method}
                onChange={v => setC({...c, method: v})}
                options={METHODS}
              />
              <TextField
                label="Date given"
                id={cChk.id('given')}
                error={cChk.err('given')}
                value={c.givenOn}
                onChange={e => setC({...c, givenOn: e.target.value})}
              />
              <TextField
                label="Runs out on"
                optional
                hint="For example 2027-10-14"
                value={c.expiresOn}
                onChange={e => setC({...c, expiresOn: e.target.value})}
              />
              <Actions>
                <Button type="submit">Record the consent</Button>
              </Actions>
            </div>
          </Form>
        )}
      </div>
      {can && (
        <div>
          <h3 className="font-semibold">Ask an employer</h3>
          {!live.length ? (
            <p className="text-sm text-muted-foreground">
              Record a consent first. A request needs a consent that is active.
            </p>
          ) : !inc.data!.lines.length ? (
            <p className="text-sm text-muted-foreground">
              Add an income line first.
            </p>
          ) : (
            <Form check={rChk} onSubmit={rChk.submit(log)}>
              <div className="flex flex-wrap items-end gap-3">
                <PickField
                  label="Income line"
                  id={rChk.id('income')}
                  error={rChk.err('income')}
                  value={rq.incomeId}
                  onChange={v => setRq({...rq, incomeId: v})}
                  options={inc.data!.lines.map(l => ({
                    value: l.id,
                    label: l.label,
                  }))}
                />
                <PickField
                  label="Consent"
                  id={rChk.id('consent')}
                  error={rChk.err('consent')}
                  value={rq.consentId}
                  onChange={v => setRq({...rq, consentId: v})}
                  options={live.map(x => ({
                    value: x.id,
                    label: x.personName,
                  }))}
                />
                <TextField
                  label="Employer"
                  id={rChk.id('employer')}
                  error={rChk.err('employer')}
                  value={rq.employerName}
                  onChange={e => setRq({...rq, employerName: e.target.value})}
                />
                <PickField
                  label="Sent by"
                  value={rq.channel}
                  onChange={v => setRq({...rq, channel: v})}
                  options={CHANNELS}
                />
                <TextField
                  label="Date sent"
                  id={rChk.id('sent')}
                  error={rChk.err('sent')}
                  value={rq.sentOn}
                  onChange={e => setRq({...rq, sentOn: e.target.value})}
                />
              </div>
              <AreaField
                label="Request wording"
                optional
                hint={
                  d.wordingSet
                    ? "Choose Draft the wording to fill this from your State's text, then edit it if you need to."
                    : 'Your State has not entered request wording yet, so there is nothing to draft from.'
                }
                value={rq.body}
                onChange={e => setRq({...rq, body: e.target.value})}
              />
              <Actions>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!d.wordingSet}
                  onClick={() =>
                    ready
                      ? draft()
                      : toast.error(
                          'Choose an income line and a consent, and write the employer, first.',
                        )
                  }
                >
                  Draft the wording
                </Button>
                <Button type="submit">Log that the request was sent</Button>
              </Actions>
              <p className="text-sm text-muted-foreground">
                This only keeps a record. Send the request yourself, by the
                channel you chose.
              </p>
            </Form>
          )}
        </div>
      )}
      <div>
        <h3 className="font-semibold">Requests and answers</h3>
        {!d.requests.length ? (
          <p className="text-sm text-muted-foreground">
            No requests logged yet.
          </p>
        ) : (
          <ul className="divide-y text-sm">
            {d.requests.map(r => (
              <li key={r.id} className="py-2">
                <div>
                  {r.employerName}, for {r.incomeLabel}, sent {r.sentOn}{' '}
                  <Chip
                    tone={
                      r.status === 'answered'
                        ? 'ok'
                        : r.status === 'no_answer'
                          ? 'bad'
                          : 'warn'
                    }
                  >
                    {r.status === 'answered'
                      ? 'Answered'
                      : r.status === 'no_answer'
                        ? 'No answer'
                        : 'Waiting for an answer'}
                  </Chip>
                </div>
                {r.status === 'answered' && (
                  <div>
                    Answered {r.answeredOn}
                    {r.responseAmountCents !== null &&
                    r.responseAmountCents !== undefined
                      ? `: ${usd(r.responseAmountCents)} a month`
                      : ''}
                    {r.responseNote ? `. ${r.responseNote}` : ''}
                  </div>
                )}
                {r.status === 'sent' &&
                  can &&
                  (open === r.id ? (
                    <Response
                      caseId={caseId}
                      r={r}
                      done={() => {
                        setOpen(null);
                        reloadAll();
                      }}
                    />
                  ) : (
                    <Button
                      variant="link"
                      size="sm"
                      onClick={() => setOpen(r.id)}
                    >
                      Log the answer
                    </Button>
                  ))}
              </li>
            ))}
          </ul>
        )}
      </div>
      <Dialog
        open={wd !== null}
        onOpenChange={o => {
          if (!o) {
            setWd(null);
            setWdNote('');
            setTryWd(false);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Withdraw this consent</DialogTitle>
            <DialogDescription>
              No more requests can be logged for this employer until new consent
              is recorded. Your reason is saved with the consent.
            </DialogDescription>
          </DialogHeader>
          <AreaField
            label="Why is the consent being withdrawn?"
            hint="Write at least 5 characters."
            error={
              tryWd && wdNote.trim().length < 5
                ? 'Write at least 5 characters.'
                : undefined
            }
            rows={3}
            value={wdNote}
            onChange={e => setWdNote(e.target.value)}
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setWd(null);
                setWdNote('');
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={() =>
                wdNote.trim().length >= 5 ? withdraw() : setTryWd(true)
              }
            >
              Withdraw the consent
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
