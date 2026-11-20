// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Side panel showing one proposed rule change (who, why, what differs, evidence) with approve, reject and withdraw controls.
 * @module pages/rules/change_review
 * @see docs/rules-layout.md
 * @remarks
 * Data handled: Names of the proposer and decider and the rule text under review.
 * Access: Opening the list needs config:read or param:propose; the server decides whether this person may approve or reject, including the configured solo-owner exception and step-up.
 */
import {useState} from 'react';
import {toast} from 'sonner';
import {api, fmtD} from '@/lib/api';
import {useApi, useStepUp} from '@/lib/hooks';
import {Banner, Chip, ErrorBox, Loading} from '@/components/app/bits';
import {Button} from '@/components/ui/button';
import {AreaField, useCheck} from '@/components/app/form';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {S} from '@/lib/api';
import {
  CHANGE_TONE,
  place,
  STATUS_WORDS,
  TIER,
  type RuleChangeDetail,
} from './rule_display';
import {fmtLong} from '@/lib/terms';
import {ChangeTest} from './change_test';

const show = (v: unknown) =>
  v === null || v === undefined
    ? '(none)'
    : typeof v === 'object'
      ? JSON.stringify(v)
      : String(v);

/** One proposal: who asked for what and why, exactly what differs, current problems, and the decision controls. */
export function ChangeReview({
  id,
  onClose,
  onChanged,
}: {
  id: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const {
    data: c,
    error,
    loading,
    reload,
  } = useApi<RuleChangeDetail>(id ? `/api/rule-changes/${id}` : null);
  const stepUp = useStepUp();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const chk = useCheck([
    ['note', note.trim().length >= 5, 'Write at least 5 characters to reject'],
  ]);
  const mine = c && c.proposedById === S.me?.user?.id;
  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setErr('');
    try {
      await stepUp(fn);
      toast.success(done);
      setNote('');
      await reload();
      onChanged();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const decide = (approve: boolean) =>
    act(
      () => api('POST', `/api/rule-changes/${id}/decide`, {approve, note}),
      approve ? 'Approved. The rule is now live.' : 'Rejected.',
    );
  return (
    <Sheet open={!!id} onOpenChange={o => !o && onClose()}>
      <SheetContent className="w-full overflow-x-hidden overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle className="serif break-words text-base">
            {c?.proposed?.title ?? 'Rule change'}
          </SheetTitle>
          <SheetDescription>
            {c
              ? `${c.kind === 'new' ? 'New version' : 'Revision'} proposed by ${c.proposedBy ?? 'unknown'} on ${fmtLong(c.proposedAt)}`
              : 'Loading'}
          </SheetDescription>
        </SheetHeader>
        <div className="min-w-0 space-y-4 px-4 pb-6">
          {loading && <Loading />}
          {error && <ErrorBox e={error} />}
          {c && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone={CHANGE_TONE[c.status]}>
                  {STATUS_WORDS[c.status] ?? c.status}
                </Chip>
                <span className="text-sm text-muted-foreground">
                  {place(c.proposed)} · from {c.proposed.effective.from}
                  {c.proposed.effective.to
                    ? ` to ${c.proposed.effective.to}`
                    : ''}
                </span>
              </div>
              <section>
                <h3 className="text-sm font-semibold">Why</h3>
                <p className="mt-1 text-sm">{c.reason}</p>
              </section>
              <section>
                <h3 className="text-sm font-semibold">
                  {c.kind === 'new' ? 'What is being added' : 'What changes'}
                </h3>
                {c.kind === 'new' ? (
                  <p className="mt-1 text-sm text-muted-foreground">
                    A new version of the rule. Its value or expression is shown
                    below.
                  </p>
                ) : (
                  <table className="mt-1 w-full text-sm">
                    <thead className="text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="py-1 pr-2">Field</th>
                        <th className="pr-2">Now</th>
                        <th>Proposed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {c.changes.map(d => (
                        <tr key={d.field} className="border-t align-top">
                          <td className="mono py-1 pr-2 text-xs">{d.field}</td>
                          <td className="break-all pr-2 text-muted-foreground line-through decoration-1">
                            {show(d.from)}
                          </td>
                          <td className="break-all">{show(d.to)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {c.kind === 'new' && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm font-medium">
                      View rule definition
                    </summary>
                    <pre
                      tabIndex={0}
                      role="region"
                      aria-label="Rule definition"
                      className="mono mt-2 max-h-48 overflow-auto rounded-sm bg-secondary p-2 text-xs"
                    >
                      {JSON.stringify(
                        c.proposed.kind === 'parameter'
                          ? c.proposed.value
                          : c.proposed.expr,
                        null,
                        2,
                      )}
                    </pre>
                  </details>
                )}
              </section>
              <section>
                <h3 className="text-sm font-semibold">Evidence</h3>
                <p className="mt-1 text-sm">{c.proposed.source.citation}</p>
                {c.proposed.source.snippet && (
                  <blockquote className="mt-1 border-l-2 pl-2 text-sm italic">
                    {c.proposed.source.snippet}
                  </blockquote>
                )}
                <p className="mt-1 text-xs text-muted-foreground">
                  {TIER[c.proposed.source.tier]?.short ?? 'Not checked'}
                  {c.proposed.source.verifiedBy
                    ? `, checked by ${c.proposed.source.verifiedBy} on ${c.proposed.source.verifiedAt ? fmtD(c.proposed.source.verifiedAt) : 'an unknown date'}`
                    : ''}
                </p>
              </section>
              {c.status === 'proposed' &&
                c.proposed.status === 'active' &&
                !c.stale &&
                c.problems.length === 0 && <ChangeTest key={c.id} change={c} />}
              {c.status === 'proposed' && c.stale && (
                <Banner tone="bad">
                  The rule has changed since this was proposed, so it cannot be
                  approved. Withdraw it and propose again from the current
                  version.
                </Banner>
              )}
              {c.status === 'proposed' && c.problems.length > 0 && (
                <Banner tone="bad">
                  This no longer passes its checks: {c.problems.join('; ')}
                </Banner>
              )}
              {c.status !== 'proposed' && (
                <Banner tone={c.status === 'approved' ? 'info' : 'warn'}>
                  {c.status[0].toUpperCase() + c.status.slice(1)}
                  {c.decidedBy ? ` by ${c.decidedBy}` : ''}
                  {c.decidedAt ? ` on ${fmtLong(c.decidedAt)}` : ''}.
                  {c.decisionNote ? ` ${c.decisionNote}` : ''}
                </Banner>
              )}
              {c.status === 'proposed' && (
                <section className="space-y-2 rounded-md border p-3">
                  {c.canDecide ? (
                    <>
                      <AreaField
                        optional
                        label="Note"
                        id={chk.id('note')}
                        error={chk.err('note')}
                        hint="Required to reject."
                        rows={2}
                        value={note}
                        onChange={e => setNote(e.target.value)}
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button
                          disabled={busy || c.stale || c.problems.length > 0}
                          onClick={() => decide(true)}
                        >
                          Approve and apply
                        </Button>
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={chk.submit(() => decide(false))}
                        >
                          Reject
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Approving needs a recent second sign-in step. The change
                        takes effect at once for every review.
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {mine
                        ? S.me?.softwareOwner?.enabled &&
                          S.me.softwareOwner.soloApproval
                          ? 'You proposed this. As the solo software owner, you may decide it after the required sign-in check.'
                          : 'You proposed this, so another authorized person must decide it.'
                        : (c.decideBlockedBy ?? 'Only a director can decide.')}
                    </p>
                  )}
                  {mine && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        act(
                          () => api('POST', `/api/rule-changes/${id}/withdraw`),
                          'Withdrawn.',
                        )
                      }
                    >
                      Withdraw this proposal
                    </Button>
                  )}
                  {err && (
                    <p role="alert" className="text-sm text-bad">
                      {err}
                    </p>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
