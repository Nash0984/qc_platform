// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Corrective action plans: add a plan with what it will do, see its description, status, due date and history, and move it through draft, submitted, approved, in progress and closed, or withdraw it with a reason. Late plans are marked.
 * @module pages/corrective_actions
 * @see X-18
 * @remarks
 * Data handled: plan titles, offices, elements, owners and notes; no client data.
 * Access: Viewing needs ca:read; adding and moving need ca:write. The server enforces both, including that a plan's writer cannot approve it.
 */
import {useState} from 'react';
import {toast} from 'sonner';
import {api, has, fmtD, S} from '@/lib/api';
import {useApi} from '@/lib/hooks';
import {
  TextField,
  AreaField,
  ErrorSummary,
  Form,
  PickField,
  Actions as FormActions,
  useCheck,
} from '@/components/app/form';
import {
  PageHead,
  Panel,
  Loading,
  ErrorBox,
  Empty,
  Chip,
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {daysText} from '@/lib/terms';

interface Plan {
  id: string;
  title: string;
  description?: string | null;
  office?: string | null;
  element?: string | null;
  owner?: string | null;
  due?: string | null;
  caseId?: string | null;
  reviewNo?: string | null;
  status: string;
  daysLeft: number | null;
  flag: 'overdue' | 'due_soon' | null;
  moves: string[];
}
const STATUS: Record<string, string> = {
  draft: 'Draft',
  submitted: 'Waiting for approval',
  approved: 'Approved',
  in_progress: 'In progress',
  closed: 'Closed',
  withdrawn: 'Withdrawn',
};
const MOVE: Record<string, string> = {
  submitted: 'Send for approval',
  approved: 'Approve',
  draft: 'Return to draft',
  in_progress: 'Start work',
  closed: 'Close',
  withdrawn: 'Withdraw',
};
const NEEDS_NOTE = ['draft', 'withdrawn'];

/** Corrective action plans. */
export default function CorrectiveActions() {
  const {data, error, loading, reload} = useApi<Plan[]>(
    '/api/corrective-actions',
  );
  const [f, setF] = useState({
    title: '',
    office: '',
    element: '',
    owner: '',
    due: '',
    review: '',
    description: '',
  });
  const [moving, setMoving] = useState<Plan | null>(null);
  const [seeing, setSeeing] = useState<Plan | null>(null);
  const chk = useCheck([
    [
      'title',
      f.title.trim().length >= 3,
      'Enter a title of at least 3 characters',
    ],
  ]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({...f, [k]: e.target.value});
  // Element codes come from FNS Handbook 310; each is listed with its plain name so nobody has to know the number.
  const elOpts = (S.ref?.ELEMS ?? []).flatMap(g =>
    g[1].map(e => ({value: String(e[0]), label: `${e[0]} ${e[1]}`})),
  );
  const elName = (code?: string | null) =>
    code ? `${code} ${S.ref?.ELNAME?.[code] ?? ''}`.trim() : '';
  const late = (data ?? []).filter(p => p.flag === 'overdue').length;
  return (
    <>
      <PageHead
        title="Corrective actions"
        sub="Plans that come from finalized results. They cannot change a finding."
      />
      {late > 0 && (
        <p role="status" className="mb-4 border-2 border-bad p-3 font-bold">
          {late} {late === 1 ? 'plan is' : 'plans are'} past the due date.
        </p>
      )}
      {has('ca:write') && (
        <Panel title="New plan" className="mb-4">
          <Form
            check={chk}
            onSubmit={chk.submit(async () => {
              try {
                const b: Record<string, string> = {title: f.title.trim()};
                (
                  ['office', 'element', 'owner', 'due', 'description'] as const
                ).forEach(k => f[k] && (b[k] = f[k].trim()));
                if (f.review.trim()) b.reviewNo = f.review.trim();
                await api('POST', '/api/corrective-actions', b);
                setF({
                  title: '',
                  office: '',
                  element: '',
                  owner: '',
                  due: '',
                  review: '',
                  description: '',
                });
                toast.success('Plan added as a draft');
                void reload();
              } catch (e) {
                toast.error((e as Error).message);
              }
            })}
          >
            <TextField
              id={chk.id('title')}
              className="max-w-xl"
              label="Title"
              value={f.title}
              onChange={set('title')}
              error={chk.err('title')}
            />
            <TextField
              className="max-w-md"
              label="Office"
              optional
              value={f.office}
              onChange={set('office')}
            />
            <PickField
              className="max-w-xl"
              label="Element"
              optional
              hint="The part of a case the plan fixes, such as wages or shelter costs (FNS Handbook 310 element)."
              value={f.element}
              onChange={v => setF({...f, element: v})}
              placeholder="Choose an element"
              options={elOpts}
            />
            <TextField
              className="max-w-48"
              label="Review number"
              optional
              hint="The review this plan answers, from the case sheet. The plan links to that case."
              value={f.review}
              onChange={set('review')}
            />
            <TextField
              className="max-w-md"
              label="Owner"
              optional
              hint="You can add it later. A plan needs one before you submit it for approval."
              value={f.owner}
              onChange={set('owner')}
            />
            <TextField
              className="max-w-48"
              label="Due date"
              optional
              hint="You can add it later. A plan needs one before you submit it for approval."
              type="date"
              value={f.due}
              onChange={set('due')}
            />
            <AreaField
              className="max-w-xl"
              label="What the plan will do"
              optional
              hint="The actions, such as training on wage checks, and the finding or review the plan answers."
              rows={4}
              maxLength={2000}
              value={f.description}
              onChange={e => setF({...f, description: e.target.value})}
            />
            <FormActions>
              <Button type="submit">Add plan</Button>
            </FormActions>
          </Form>
        </Panel>
      )}
      <Panel title="Plans" className="overflow-x-auto">
        {!data?.length ? (
          <Empty>
            {has('ca:write')
              ? 'No plans yet. Add the first one with the form above.'
              : 'No plans yet. A person who can write plans adds them here.'}
          </Empty>
        ) : (
          <Table aria-label="Corrective action plans">
            <TableHeader>
              <TableRow>
                {[
                  'Plan',
                  'Office',
                  'Element',
                  'Owner',
                  'Due',
                  'Status',
                  'Actions',
                ].map(h => (
                  <TableHead key={h}>{h}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data ?? []).map(p => (
                <TableRow key={p.id}>
                  <TableCell>
                    <div>{p.title}</div>
                    {p.reviewNo && p.caseId && (
                      <div className="text-sm">
                        <a className="underline" href={`#/case/${p.caseId}`}>
                          Review {p.reviewNo}
                        </a>
                      </div>
                    )}
                    {p.description && (
                      <div className="whitespace-pre-line text-sm text-muted-foreground">
                        {p.description}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>{p.office}</TableCell>
                  <TableCell>{elName(p.element)}</TableCell>
                  <TableCell>{p.owner || 'No owner named'}</TableCell>
                  <TableCell>
                    {p.due ? fmtD(p.due) : ''}{' '}
                    {p.flag === 'overdue' && (
                      <Chip tone="bad">{daysText(p.daysLeft ?? 0)}</Chip>
                    )}
                    {p.flag === 'due_soon' && (
                      <Chip tone="warn">{daysText(p.daysLeft ?? 0)}</Chip>
                    )}
                  </TableCell>
                  <TableCell>
                    <Chip>{STATUS[p.status] ?? p.status}</Chip>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {p.moves.map(m => (
                        <Button
                          key={m}
                          size="sm"
                          variant="outline"
                          onClick={() => setMoving({...p, moves: [m]})}
                        >
                          {MOVE[m]}
                          <span className="sr-only"> {p.title}</span>
                        </Button>
                      ))}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setSeeing(p)}
                      >
                        History<span className="sr-only"> of {p.title}</span>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      {moving && (
        <MovePlan
          p={moving}
          onClose={done => {
            setMoving(null);
            if (done) void reload();
          }}
        />
      )}
      {seeing && <History p={seeing} onClose={() => setSeeing(null)} />}
    </>
  );
}

function MovePlan({p, onClose}: {p: Plan; onClose: (done: boolean) => void}) {
  const to = p.moves[0];
  const [note, setNote] = useState('');
  const [due, setDue] = useState(p.due ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const need = NEEDS_NOTE.includes(to);
  const askDue = to === 'submitted';
  // A plan needs an owner before it goes for approval (X-2.7).
  const askOwner = askDue && !p.owner;
  const [owner, setOwner] = useState('');
  const chk = useCheck([
    ['note', !need || note.trim().length >= 5, 'Write at least 5 characters'],
    ['due', !askDue || due !== '', 'Enter a due date'],
    ['owner', !askOwner || owner.trim() !== '', 'Enter who owns the plan'],
  ]);
  const go = async () => {
    setBusy(true);
    try {
      await api('POST', `/api/corrective-actions/${p.id}/move`, {
        to,
        note: note.trim() || undefined,
        due: askDue ? due : undefined,
        owner: askOwner ? owner.trim() : undefined,
      });
      toast.success(`${p.title}: ${STATUS[to].toLowerCase()}`);
      onClose(true);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={o => !o && onClose(false)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{MOVE[to]}</DialogTitle>
          <DialogDescription>
            {p.title}. This is recorded in the plan history.
          </DialogDescription>
        </DialogHeader>
        <ErrorSummary errors={chk.errors} />
        {err && (
          <p role="alert" className="border-2 border-bad p-2 font-bold">
            {err}
          </p>
        )}
        {askDue && (
          <TextField
            id={chk.id('due')}
            label="Due date"
            type="date"
            value={due}
            onChange={e => setDue(e.target.value)}
            error={chk.err('due')}
          />
        )}
        {askOwner && (
          <TextField
            id={chk.id('owner')}
            label="Owner"
            hint="The person who answers for this plan."
            value={owner}
            onChange={e => setOwner(e.target.value)}
            error={chk.err('owner')}
          />
        )}
        <AreaField
          label={need ? 'Reason' : 'Note'}
          optional={!need}
          id={chk.id('note')}
          error={chk.err('note')}
          rows={3}
          value={note}
          onChange={e => setNote(e.target.value)}
        />
        <DialogFooter>
          <Button disabled={busy} onClick={chk.submit(go)}>
            {MOVE[to]}
          </Button>
          <Button variant="outline" onClick={() => onClose(false)}>
            Close without saving
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function History({p, onClose}: {p: Plan; onClose: () => void}) {
  const {data, error, loading} = useApi<
    {
      from: string | null;
      to: string;
      note: string | null;
      byName: string | null;
      at: string;
    }[]
  >(`/api/corrective-actions/${p.id}/history`, [p.id]);
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>History</DialogTitle>
          <DialogDescription>{p.title}</DialogDescription>
        </DialogHeader>
        {loading ? (
          <Loading />
        ) : error ? (
          <ErrorBox e={error} />
        ) : (
          <ol className="grid gap-2">
            {(data ?? []).map((e, i) => (
              <li key={i} className="border-2 border-border p-2 text-sm">
                <b>{STATUS[e.to] ?? e.to}</b>
                {e.from
                  ? ` (from ${(STATUS[e.from] ?? e.from).toLowerCase()})`
                  : ''}
                , {e.byName ?? 'someone'}, {fmtD(e.at)}
                {e.note ? `. ${e.note}` : ''}
              </li>
            ))}
          </ol>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
