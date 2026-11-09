// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Parts of the case page: one case history that merges stage and assignment moves with the work log, the Regional Office outcome panel, the household's language and interpreter need, and the dialog that asks for a reason when a case is reassigned.
 * @module pages/case_extras
 * @remarks
 * Data handled: Reviewer names, change reasons, work log lines, Regional Office notes and letter dates, and the household's spoken and written language and interpreter need; no household identifiers.
 * Access: History: whoever can open the case. Language: staff who may open the language pages see it; letter:send, call:handle or language:manage change it. Recording an outcome needs regional:record on a released case. The reassign dialog is gated by its caller (case:assign on the Cases page).
 */
import {useState} from 'react';
import {toast} from 'sonner';
import {
  api,
  has,
  hasAny,
  fmtD,
  type Languages,
  type Reference,
} from '@/lib/api';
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
import {RadioGroup, RadioGroupItem} from '@/components/ui/radio_group';
import {
  Actions,
  AreaField,
  CheckRow,
  ErrorSummary,
  Form,
  PickField,
  TextField,
  useCheck,
} from '@/components/app/form';
import {Chip, Empty, Panel} from '@/components/app/bits';

const HOW: Record<string, string> = {
  normal: '',
  skip: 'Skipped ahead',
  return: 'Returned',
  system: 'Automatic',
  reopen: 'Reopened',
};
/** A date and time in the reader's time zone, for example "Oct 16, 2026, 1:07 pm EDT". */
export const fmtWhen = (iso: string) =>
  new Date(iso)
    .toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    })
    .replace(/\s?([AP])M/, (_m, x: string) => ` ${x.toLowerCase()}m`);

interface Entry {
  at: string;
  text: string;
  how?: string;
  by?: string;
  reason?: string;
}

interface CaseEvent {
  kind: string;
  at: string;
  how?: string;
  from_value?: string | null;
  from?: string | null;
  to_value?: string | null;
  to?: string | null;
  by_user?: string | null;
  by?: string | null;
  byName?: string | null;
  reason?: string | null;
}
interface RegionalOutcome {
  id: string;
  outcome: string;
  letterDate: string;
  note?: string | null;
  elements?: number[];
  disputeId?: string | null;
  reopenedTo?: number | null;
}

const REGIONAL: Record<string, string> = {
  approved: 'Regional Office approved the review',
  returned: 'Regional Office returned the case',
  disagreement: 'Regional Office disagreed with the finding',
};

/** Case history: every stage move, assignment and Regional Office outcome (who, when, why), with the work log entries that have no matching move, in one dated list. */
export function CaseHistory({
  id,
  log = [],
}: {
  id: string;
  log?: {at: string; text: string; by?: string; byName?: string | null}[];
}) {
  const {data, error, loading} = useApi<CaseEvent[]>(`/api/cases/${id}/events`);
  const events: Entry[] = (data ?? []).map(e => {
    const from = e.from_value ?? e.from;
    const to = e.to_value ?? e.to;
    const text =
      e.kind === 'regional_office'
        ? (REGIONAL[String(to)] ?? `Regional Office: ${to}`)
        : e.kind === 'stage'
          ? from
            ? `Moved from ${from} to ${to}`
            : `Started at ${to}`
          : from
            ? `Reviewer changed from ${from} to ${to}`
            : `Assigned to ${to}`;
    return {
      at: e.at,
      text,
      how: e.how,
      by:
        e.how === 'system'
          ? undefined
          : e.by_user || e.by
            ? (e.byName ?? 'a former user')
            : undefined,
      reason: e.reason ?? undefined,
    };
  });
  // A stage move or assignment also writes a work log line at the same moment; keep only the move, which has the reason.
  const near = (a: string) =>
    events.some(e => Math.abs(+new Date(e.at) - +new Date(a)) < 5000);
  const all: Entry[] = [
    ...events,
    ...log
      .filter(h => !near(h.at))
      .map(h => ({
        at: h.at,
        text: h.text,
        by:
          h.byName ?? (h.by && h.by !== 'system' ? 'a former user' : undefined),
      })),
  ].sort((x, y) => +new Date(y.at) - +new Date(x.at));
  return (
    <Panel
      title="Case history"
      hint="Newest first. Entries cannot be edited or removed."
    >
      {loading ? (
        <Empty>Loading…</Empty>
      ) : error ? (
        <Empty>
          The history did not load. {error.message} Reload the page to try
          again.
        </Empty>
      ) : !all.length ? (
        <Empty>Nothing has been recorded on this case yet.</Empty>
      ) : (
        <ol className="space-y-2">
          {all.map((e, i) => (
            <li key={i} className="text-base">
              <span className="text-sm text-muted-foreground">
                {fmtWhen(e.at)}
              </span>{' '}
              {e.text}
              {e.how && HOW[e.how] ? (
                <>
                  {' '}
                  <Chip tone={e.how === 'return' ? 'warn' : 'info'}>
                    {HOW[e.how]}
                  </Chip>
                </>
              ) : null}
              {e.by ? (
                <span className="text-muted-foreground"> · by {e.by}</span>
              ) : null}
              {e.reason && (
                <div className="ml-4 text-muted-foreground">
                  Reason: {e.reason}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

/** Regional Office outcome for a released case. */
export function RegionalPanel({id, released}: {id: string; released: boolean}) {
  const {data, reload} = useApi<RegionalOutcome[]>(
    `/api/cases/${id}/regional-outcomes`,
  );
  const [f, setF] = useState({outcome: '', letterDate: '', note: ''});
  const [els, setEls] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const ref = useApi<Reference>('/api/reference');
  const elOpts = (ref.data?.ELEMS ?? []).flatMap(g =>
    g[1].map(e => ({value: String(e[0]), label: `${e[0]} ${e[1]}`})),
  );
  const needEls = f.outcome === 'returned' || f.outcome === 'disagreement';
  const can = has('regional:record') && released;
  const chk = useCheck([
    ['out', !!f.outcome, 'Choose an outcome'],
    [
      'date',
      /^\d{4}-\d{2}-\d{2}$/.test(f.letterDate),
      'Enter the date on the letter',
    ],
    ['note', f.note.trim().length >= 5, 'Write at least 5 characters'],
    [
      'els',
      !needEls || els.length > 0,
      'Choose each element the Regional Office found differently',
    ],
  ]);
  const save = async () => {
    setBusy(true);
    try {
      await api('POST', `/api/cases/${id}/regional-outcomes`, {
        ...f,
        note: f.note.trim(),
        elements: needEls ? els.map(Number) : [],
      });
      toast.success('Outcome recorded');
      setF({outcome: '', letterDate: '', note: ''});
      setEls([]);
      void reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
    setBusy(false);
  };
  if (!can && !data?.length) return null;
  const label: Record<string, string> = {
    approved: 'Approved',
    returned: 'Returned for rework',
    disagreement: 'Disagreement',
  };
  return (
    <Panel
      title="Regional Office outcome"
      hint="Record what the Federal Regional Office decided after the case was sent to the Federal office."
    >
      {(data ?? []).map(o => (
        <div key={o.id} className="mb-2 border-b pb-2 text-sm">
          <Chip
            tone={
              o.outcome === 'approved'
                ? 'ok'
                : o.outcome === 'returned'
                  ? 'warn'
                  : 'bad'
            }
          >
            {label[o.outcome] ?? o.outcome}
          </Chip>{' '}
          letter dated {fmtD(o.letterDate)}
          <p className="mt-1 text-muted-foreground">{o.note}</p>
          {!!o.elements?.length && (
            <p className="text-xs">
              Elements that differed:{' '}
              {o.elements
                .map((e: number) =>
                  ref.data?.ELNAME?.[String(e)]
                    ? `${e} ${ref.data.ELNAME[String(e)]}`
                    : e,
                )
                .join(', ')}
              .
            </p>
          )}
          {o.disputeId && (
            <p className="text-xs">
              A dispute was opened for this disagreement.
            </p>
          )}
          {o.reopenedTo !== null && o.reopenedTo !== undefined && (
            <p className="text-xs">The case was reopened for further review.</p>
          )}
        </div>
      ))}
      {can && (
        <Form className="mt-3" check={chk} onSubmit={chk.submit(save)}>
          <fieldset>
            <legend className="text-base font-medium">Outcome</legend>
            <RadioGroup
              className="mt-1"
              value={f.outcome}
              onValueChange={v => setF({...f, outcome: v})}
            >
              {Object.entries(label).map(([k, l]) => (
                <label
                  key={k}
                  className="flex min-h-11 cursor-pointer items-center gap-3"
                >
                  <RadioGroupItem value={k} />
                  {l}
                </label>
              ))}
            </RadioGroup>
          </fieldset>
          {f.outcome === 'returned' && (
            <p className="text-sm text-muted-foreground">
              This reopens the case at the stage your jurisdiction has set for
              returns.
            </p>
          )}
          {needEls && (
            <div id={chk.id('els')}>
              <PickField
                label="Elements the Regional Office found differently from the agency"
                hint="Add one at a time. Include an element the agency did not find if the Regional Office added it."
                error={chk.err('els')}
                value=""
                onChange={v => v && !els.includes(v) && setEls([...els, v])}
                options={elOpts.filter(o => !els.includes(o.value))}
                placeholder="Add an element"
              />
              <ul className="mt-1 flex flex-wrap gap-2">
                {els.map(v => (
                  <li key={v}>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label={`Remove element ${elOpts.find(o => o.value === v)?.label ?? v}`}
                      onClick={() => {
                        setEls(els.filter(x => x !== v));
                        setTimeout(
                          () =>
                            document
                              .getElementById(chk.id('els'))
                              ?.querySelector<HTMLElement>('select')
                              ?.focus(),
                          0,
                        );
                      }}
                    >
                      {elOpts.find(o => o.value === v)?.label ?? v}: remove
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <TextField
            label="Date on the Regional Office letter"
            id={chk.id('date')}
            error={chk.err('date')}
            type="date"
            className="max-w-xs"
            value={f.letterDate}
            onChange={e => setF({...f, letterDate: e.target.value})}
          />
          <AreaField
            label="Note"
            id={chk.id('note')}
            error={chk.err('note')}
            hint="Write at least 5 characters."
            rows={3}
            value={f.note}
            onChange={e => setF({...f, note: e.target.value})}
          />
          <Actions>
            <Button type="submit" disabled={busy}>
              Record outcome
            </Button>
          </Actions>
        </Form>
      )}
    </Panel>
  );
}

/** Asks why before a case is moved from one reviewer to another. */
export function ReassignDialog({
  caseNo,
  toName,
  onCancel,
  onSubmit,
}: {
  caseNo: string;
  toName: string;
  onCancel: () => void;
  onSubmit: (reason: string) => void;
}) {
  const [r, setR] = useState('');
  const chk = useCheck([
    ['why', r.trim().length >= 5, 'Write at least 5 characters'],
  ]);
  return (
    <Dialog open onOpenChange={o => !o && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Reassign {caseNo} to {toName}
          </DialogTitle>
          <DialogDescription>
            The case already has a reviewer. Your reason is saved in the case
            history.
          </DialogDescription>
        </DialogHeader>
        <ErrorSummary errors={chk.errors} />
        <AreaField
          label="Reason"
          id={chk.id('why')}
          error={chk.err('why')}
          hint="Write at least 5 characters."
          rows={3}
          value={r}
          onChange={e => setR(e.target.value)}
        />
        <DialogFooter>
          <Button onClick={chk.submit(() => onSubmit(r.trim()))}>
            Reassign
          </Button>
          <Button variant="outline" onClick={onCancel}>
            Close without saving
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A household's language choice as /api/language-access/cases/:id/preference sends it; an empty object when none is recorded. */
interface LanguageChoice {
  spokenLanguage?: string | null;
  writtenLanguage?: string | null;
  needsInterpreter?: boolean;
  source?: string;
  updatedAt?: string;
}
/** Where the language choice came from, in the words staff use. */
const FROM: Record<string, string> = {
  self_reported: 'The household told us',
  state_system: "The State's eligibility system",
  worker_entered: 'A worker entered it',
};

/**
 * The household's spoken and written language and whether they need an interpreter (X-13.1).
 * Letters set to "Household's choice" use the written language; with none recorded they go in English.
 * Shown to staff who may open the language pages; changed by staff who send letters, take calls or manage languages (the server checks both).
 */
export function LanguagePanel({id}: {id: string}) {
  const P = useApi<LanguageChoice>(
    `/api/language-access/cases/${id}/preference`,
  );
  const L = useApi<Languages>('/api/language-access/languages');
  const [f, setF] = useState<LanguageChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const chk = useCheck([
    ['from', !!f?.source, 'Choose where this language choice came from'],
  ]);
  const can = hasAny('letter:send', 'call:handle', 'language:manage');
  const langs = L.data?.languages ?? [];
  const name = (c?: string | null) =>
    c ? (langs.find(x => x.code === c)?.label ?? c) : 'Not recorded';
  const opts = langs.map(x => ({value: x.code, label: x.label}));
  const cur = P.data ?? {};
  const close = () => {
    setF(null);
    chk.reset();
  };
  const save = async () => {
    setBusy(true);
    try {
      await api('PUT', `/api/language-access/cases/${id}/preference`, {
        spokenLanguage: f!.spokenLanguage ? f!.spokenLanguage : null,
        writtenLanguage: f!.writtenLanguage ? f!.writtenLanguage : null,
        needsInterpreter: !!f!.needsInterpreter,
        source: f!.source,
      });
      toast.success('Language saved');
      close();
      void P.reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
    setBusy(false);
  };
  if (P.error || L.error) return null;
  return (
    <Panel title="Language">
      {f ? (
        <Form check={chk} onSubmit={chk.submit(save)}>
          <PickField
            label="Language the household speaks"
            optional
            placeholder="Not recorded"
            className="max-w-md"
            value={f.spokenLanguage ?? ''}
            onChange={v => setF({...f, spokenLanguage: v})}
            options={opts}
          />
          <PickField
            label="Language for letters"
            hint="Letters set to “Household's choice” use this language. With none, letters go in English. A language missing from the list is added under Language access."
            optional
            placeholder="Not recorded"
            className="max-w-md"
            value={f.writtenLanguage ?? ''}
            onChange={v => setF({...f, writtenLanguage: v})}
            options={opts}
          />
          <CheckRow
            label="The household needs an interpreter"
            checked={!!f.needsInterpreter}
            onChange={v => setF({...f, needsInterpreter: v})}
          />
          <PickField
            id={chk.id('from')}
            error={chk.err('from')}
            label="Where this came from"
            className="max-w-md"
            value={f.source ?? ''}
            onChange={v => setF({...f, source: v})}
            options={Object.entries(FROM).map(([value, label]) => ({
              value,
              label,
            }))}
          />
          <Actions>
            <Button type="submit" disabled={busy}>
              Save language
            </Button>
            <Button type="button" variant="ghost" onClick={close}>
              Close without saving
            </Button>
          </Actions>
        </Form>
      ) : (
        <>
          <dl className="grid grid-cols-[12rem_1fr] gap-y-1 text-sm">
            <dt className="text-muted-foreground">Speaks</dt>
            <dd>{name(cur.spokenLanguage)}</dd>
            <dt className="text-muted-foreground">Letters in</dt>
            <dd>
              {cur.writtenLanguage
                ? name(cur.writtenLanguage)
                : 'English (no choice recorded)'}
            </dd>
            <dt className="text-muted-foreground">Interpreter</dt>
            <dd>{cur.needsInterpreter ? 'Needed' : 'Not needed'}</dd>
            {cur.source && (
              <>
                <dt className="text-muted-foreground">Where this came from</dt>
                <dd>
                  {FROM[cur.source] ?? cur.source}
                  {cur.updatedAt && `, ${fmtD(cur.updatedAt)}`}
                </dd>
              </>
            )}
          </dl>
          {can && (
            <div className="mt-3">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setF({...cur})}
              >
                {cur.source ? 'Change language' : 'Record language'}
              </Button>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
