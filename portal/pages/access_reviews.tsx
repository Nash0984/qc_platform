// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Access reviews: privileged accounts every 3 months and all other accounts every 12. The security manager marks each account "Keep" or "Remove"; Remove switches the account off at once.
 * @module pages/access_reviews
 * @see NIST SP 800-53 Rev. 5 AC-2(j); docs/ACCOUNT_MANAGEMENT.md
 * @remarks
 * Data handled: staff names, email addresses, roles, offices and the date each account was last used; the reviewer's optional note. No case data.
 * Access: open with access:notices (security manager, security auditor). Keep and Remove need access:review. Nobody decides on their own account. The warning that scheduled checks are off reads System health and shows only with ops:read or ops:manage.
 */
import {useState} from 'react';
import {toast} from 'sonner';
import {api, has, hasAny, roleName} from '@/lib/api';
import {useApi, useStepUp} from '@/lib/hooks';
import {Button} from '@/components/ui/button';
import {
  Banner,
  Chip,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {AreaField} from '@/components/app/form';

/** Dates of events, in the reader's own time zone (fmtD is for calendar dates and reads them as UTC). */
const fmtD = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
const scopeName = (s: string) =>
  s === 'privileged'
    ? 'Privileged accounts (every 3 months)'
    : 'All other accounts (every 12 months)';

type AccessReview = {
  id: string;
  scope: string;
  openedAt: string;
  dueAt: string;
  completedAt?: string | null;
  accounts: number;
  decided: number;
  removed: number;
};
type ReviewAccount = {
  userId: string;
  name: string;
  email: string;
  office?: string | null;
  kind?: string;
  roles?: string | null;
  lastActiveAt?: string | null;
  decision?: 'keep' | 'remove' | null;
  decidedBy?: string | null;
  decidedAt?: string | null;
  self?: boolean;
};

export default function AccessReviews() {
  const {data, error, loading, reload} = useApi<AccessReview[]>(
    '/api/access-reviews',
  );
  const [pick, setPick] = useState<string | null>(null);
  // Only people who can read System health learn whether the scheduled checks run.
  const watch = useApi<{accountWatch?: {running?: boolean}}>(
    hasAny('ops:read', 'ops:manage') ? '/api/ops/status' : null,
  );
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const current =
    pick ?? data?.find(r => !r.completedAt)?.id ?? data?.[0]?.id ?? null;
  return (
    <>
      <PageHead
        title="Access reviews"
        sub="Check that each account still needs its access."
      />
      {has('access:review') ? (
        <p className="usa-hint mb-3">
          Remove switches the account off at once.
        </p>
      ) : (
        <Banner tone="info">
          You can read these reviews. Only the security manager can keep or
          remove an account.
        </Banner>
      )}
      {watch.data && !watch.data.accountWatch?.running && (
        <Banner tone="warn">
          Automatic account checks are off, so no review can open. Ask your
          technical team to turn them on.
        </Banner>
      )}
      <Panel title="Reviews" className="mb-4">
        {!data?.length ? (
          <Empty>
            No reviews yet. Reviews open by themselves when the scheduled
            account checks run: every 3 months for privileged accounts and every
            12 months for the rest.
          </Empty>
        ) : (
          <Table aria-label="Reviews">
            <TableHeader>
              <TableRow>
                <TableHead>Review</TableHead>
                <TableHead>Opened</TableHead>
                <TableHead>Due</TableHead>
                <TableHead>Progress</TableHead>
                <TableHead>
                  <span className="usa-sr-only">Open</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map(r => {
                const late = !r.completedAt && new Date(r.dueAt) < new Date();
                return (
                  <TableRow key={r.id}>
                    <TableCell>{scopeName(r.scope)}</TableCell>
                    <TableCell>{fmtD(r.openedAt)}</TableCell>
                    <TableCell>
                      {fmtD(r.dueAt)} {late && <Chip tone="bad">Late</Chip>}
                    </TableCell>
                    <TableCell>
                      {r.completedAt
                        ? `Finished ${fmtD(r.completedAt)}`
                        : `${r.decided} of ${r.accounts} decided`}
                      {r.removed ? `, ${r.removed} removed` : ''}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant={r.id === current ? 'default' : 'outline'}
                        size="sm"
                        aria-pressed={r.id === current}
                        onClick={() => setPick(r.id)}
                      >
                        {r.id === current ? 'Showing' : 'Show'}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Panel>
      {current && (
        <ReviewAccounts
          id={current}
          closed={!!data?.find(r => r.id === current)?.completedAt}
          onChange={reload}
        />
      )}
    </>
  );
}

function ReviewAccounts({
  id,
  closed,
  onChange,
}: {
  id: string;
  closed: boolean;
  onChange: () => void;
}) {
  const {data, error, loading, reload} = useApi<ReviewAccount[]>(
    `/api/access-reviews/${id}`,
  );
  const [removing, setRemoving] = useState<ReviewAccount | null>(null);
  const stepUp = useStepUp();
  const [note, setNote] = useState('');
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const decide = async (
    userId: string,
    decision: 'keep' | 'remove',
    n?: string,
  ) => {
    try {
      const send = () =>
        api('POST', `/api/access-reviews/${id}/accounts/${userId}`, {
          decision,
          note: n,
        });
      // Removing access switches an account off, so it asks for a fresh second-factor check first.
      if (decision === 'remove') await stepUp(send);
      else await send();
      toast.success(
        decision === 'keep' ? 'Kept' : 'Removed. The account is turned off.',
      );
      setRemoving(null);
      setNote('');
      void reload();
      onChange();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const can = has('access:review') && !closed;
  return (
    <Panel title="Accounts in this review">
      {!data?.length ? (
        <Empty>This review has no accounts.</Empty>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Person</TableHead>
              <TableHead>Roles</TableHead>
              <TableHead>Last used</TableHead>
              <TableHead>Decision</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map(a => (
              <TableRow key={a.userId}>
                <TableCell>
                  {a.name}
                  <div className="text-xs text-muted-foreground">
                    {a.email}
                    {a.office ? ` · ${a.office}` : ''}
                    {a.kind === 'service' ? ' · service account' : ''}
                  </div>
                </TableCell>
                <TableCell className="whitespace-normal">
                  {a.roles
                    ? a.roles.split(',').map(roleName).join(', ')
                    : 'No roles'}
                </TableCell>
                <TableCell>
                  {a.lastActiveAt ? fmtD(a.lastActiveAt) : 'Never'}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {a.decision ? (
                    <>
                      <Chip tone={a.decision === 'keep' ? 'ok' : 'bad'}>
                        {a.decision === 'keep' ? 'Kept' : 'Removed'}
                      </Chip>
                      <div className="text-xs text-muted-foreground">
                        {a.decidedBy}, {fmtD(a.decidedAt!)}
                      </div>
                    </>
                  ) : a.self ? (
                    'Someone else must review your access'
                  ) : can ? (
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => decide(a.userId, 'keep')}
                        aria-label={`Keep ${a.name}'s access`}
                      >
                        Keep
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setRemoving(a)}
                        aria-label={`Remove ${a.name}'s access`}
                      >
                        Remove
                      </Button>
                    </div>
                  ) : (
                    'Not decided'
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Dialog open={!!removing} onOpenChange={o => !o && setRemoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {removing?.name}'s access?</DialogTitle>
            <DialogDescription>
              The account is turned off now and every session ends. An
              administrator can switch it back on later. If the account comes
              from the State's sign-in system, also ask the identity team to
              remove the person's groups.
            </DialogDescription>
          </DialogHeader>
          <AreaField
            label="Why (optional)"
            rows={2}
            value={note}
            onChange={e => setNote(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoving(null)}>
              Keep access
            </Button>
            <Button
              onClick={() =>
                decide(removing!.userId, 'remove', note.trim() || undefined)
              }
            >
              Remove access
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
