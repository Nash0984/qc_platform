// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Corrective action plans: add a plan with what it will do, see its description, status, due date and history, and move it through draft, submitted, approved, in progress and closed, or withdraw it with a reason. Late plans are marked.
 * @module pages/corrective_actions
 * @see X-18
 * @remarks
 * Data handled: plan details and, for SNAP payment corrections, agency evidence references and payment amounts.
 * Access: Viewing needs ca:read; adding and moving need ca:write. The server enforces both, including that a plan's writer cannot approve it.
 */
import {useState} from 'react';
import {toast} from 'sonner';
import {api, has, fmtD, money, S} from '@/lib/api';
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
  tracksSnapPayment: boolean;
  paymentReview: {
    round: number;
    sampleMonth: string;
    authorizedCents: number;
    expectedCents: number;
    citation: string;
  } | null;
  paymentEvidence: {
    originalIssuedCents: number;
    supplementalIssuedCents: number;
    reference: string;
  } | null;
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

const EMPTY_PLAN = {
  title: '',
  office: '',
  element: '',
  owner: '',
  due: '',
  review: '',
  description: '',
  trackSnapPayment: false,
};

/** Parse money as whole cents without rounding an input with too many places. */
function dollarsToCents(input: string): number | null {
  const parts = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!parts) return null;
  const cents = Number(parts[1] + (parts[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
}

/** Corrective action plans. */
export default function CorrectiveActions() {
  const {data, error, loading, reload} = useApi<Plan[]>(
    '/api/corrective-actions',
  );
  const [f, setF] = useState(EMPTY_PLAN);
  const [moving, setMoving] = useState<Plan | null>(null);
  const [seeing, setSeeing] = useState<Plan | null>(null);
  const chk = useCheck([
    [
      'title',
      f.title.trim().length >= 3,
      'Enter a title of at least 3 characters',
    ],
    [
      'review',
      !f.trackSnapPayment || !!f.review.trim(),
      'Enter the review number for this SNAP payment correction',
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
                const b: Record<string, string | boolean> = {
                  title: f.title.trim(),
                };
                (
                  ['office', 'element', 'owner', 'due', 'description'] as const
                ).forEach(k => f[k] && (b[k] = f[k].trim()));
                if (f.review.trim()) b.reviewNo = f.review.trim();
                if (f.trackSnapPayment) b.trackSnapPayment = true;
                await api('POST', '/api/corrective-actions', b);
                setF(EMPTY_PLAN);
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
              id={chk.id('review')}
              className="max-w-48"
              label="Review number"
              optional={!f.trackSnapPayment}
              hint="The review this plan answers, from the case sheet. The plan links to that case."
              value={f.review}
              onChange={set('review')}
              error={chk.err('review')}
            />
            <div>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  aria-describedby="snap-payment-plan-hint"
                  checked={f.trackSnapPayment}
                  onChange={e =>
                    setF({...f, trackSnapPayment: e.target.checked})
                  }
                />
                Verify a SNAP underpayment correction
              </label>
              <p
                id="snap-payment-plan-hint"
                className="text-sm text-muted-foreground"
              >
                Use a complete, released active review. An authorized staff
                member must check the agency payment record before closing the
                plan.
              </p>
            </div>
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
                    {p.tracksSnapPayment && (
                      <div className="text-sm">
                        {p.paymentEvidence
                          ? 'Payment correction confirmed'
                          : 'SNAP payment correction'}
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
                          {m === 'closed' && p.tracksSnapPayment
                            ? 'Verify payment'
                            : MOVE[m]}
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
  const verifyPayment = to === 'closed' && p.tracksSnapPayment;
  const [original, setOriginal] = useState('');
  const [supplemental, setSupplemental] = useState('');
  const [reference, setReference] = useState('');
  const originalCents = dollarsToCents(original);
  const supplementalCents = dollarsToCents(supplemental);
  const action = verifyPayment ? 'Confirm payment and close' : MOVE[to];
  const chk = useCheck([
    ['note', !need || note.trim().length >= 5, 'Write at least 5 characters'],
    ['due', !askDue || due !== '', 'Enter a due date'],
    ['owner', !askOwner || owner.trim() !== '', 'Enter who owns the plan'],
    [
      'original',
      !verifyPayment || originalCents !== null,
      'Enter the original payment in dollars and cents',
    ],
    [
      'supplemental',
      !verifyPayment || (supplementalCents !== null && supplementalCents > 0),
      'Enter a supplemental payment greater than $0',
    ],
    [
      'reference',
      !verifyPayment || !!reference.trim(),
      'Enter the agency payment record reference',
    ],
  ]);
  const go = async () => {
    setBusy(true);
    try {
      await api('POST', `/api/corrective-actions/${p.id}/move`, {
        to,
        note: note.trim() || undefined,
        due: askDue ? due : undefined,
        owner: askOwner ? owner.trim() : undefined,
        paymentEvidence: verifyPayment
          ? {
              originalIssuedCents: originalCents,
              supplementalIssuedCents: supplementalCents,
              reference: reference.trim(),
            }
          : undefined,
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
          <DialogTitle>{action}</DialogTitle>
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
        {verifyPayment && (
          <>
            {p.paymentReview ? (
              <PaymentBaseline review={p.paymentReview} />
            ) : (
              <p role="alert">
                The frozen payment review is unavailable. This plan cannot be
                confirmed.
              </p>
            )}
            <TextField
              id={chk.id('original')}
              label="Original payment ($)"
              hint="Enter what the agency actually issued for the sampled month."
              inputMode="decimal"
              value={original}
              onChange={e => setOriginal(e.target.value)}
              error={chk.err('original')}
            />
            <TextField
              id={chk.id('supplemental')}
              label="Supplemental payment ($)"
              inputMode="decimal"
              value={supplemental}
              onChange={e => setSupplemental(e.target.value)}
              error={chk.err('supplemental')}
            />
            <TextField
              id={chk.id('reference')}
              label="Agency payment record reference"
              hint="Use a reference you checked, not a household name, card number, or other personal information. This does not issue a payment."
              maxLength={120}
              value={reference}
              onChange={e => setReference(e.target.value)}
              error={chk.err('reference')}
            />
          </>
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
          <Button
            disabled={busy || (verifyPayment && !p.paymentReview)}
            onClick={chk.submit(go)}
          >
            {action}
          </Button>
          <Button variant="outline" onClick={() => onClose(false)}>
            Close without saving
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PaymentBaseline({
  review,
}: {
  review: NonNullable<Plan['paymentReview']>;
}) {
  return (
    <div className="grid gap-1 text-sm">
      <div>
        Sample month {review.sampleMonth} · Frozen review round {review.round}
      </div>
      <div>Original agency authorization: {money(review.authorizedCents)}</div>
      <div>Expected QC amount: {money(review.expectedCents)}</div>
      <div className="text-muted-foreground">{review.citation}</div>
    </div>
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
        {p.paymentReview && <PaymentBaseline review={p.paymentReview} />}
        {p.paymentEvidence && (
          <div className="grid gap-1 text-sm">
            <b>Payment correction confirmed</b>
            <div>
              Original payment: {money(p.paymentEvidence.originalIssuedCents)}
            </div>
            <div>
              Supplemental payment:{' '}
              {money(p.paymentEvidence.supplementalIssuedCents)}
            </div>
            <div>
              Confirmed total:{' '}
              {money(
                p.paymentEvidence.originalIssuedCents +
                  p.paymentEvidence.supplementalIssuedCents,
              )}
            </div>
            <div className="break-all">
              Agency payment record: {p.paymentEvidence.reference}
            </div>
          </div>
        )}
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
