// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Security notices for the security manager: account changes (switched off, roles removed, moved to another office), unusual use of privileged accounts, inactivity and access-review events, each marked done once looked at.
 * @module pages/security_notices
 * @see NIST SP 800-53 Rev. 5 AC-2(h), AC-2(12); docs/ACCOUNT_MANAGEMENT.md
 * @remarks
 * Data handled: staff names and what happened to their accounts; no case data.
 * Access: open with access:notices (security manager, security auditor). "Mark as looked at" needs access:review. Nobody sees notices about their own account here.
 */
import {useState} from 'react';
import {toast} from 'sonner';
import {api, has, agencyZone} from '@/lib/api';
import {useApi} from '@/lib/hooks';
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

/** Plain names for each kind of notice. */
const SIGNAL: Record<string, string> = {
  disabled: 'Account switched off',
  roles_removed: 'Roles removed',
  transferred: 'Moved or changed job',
  privileged_role_granted: 'Privileged role given',
  new_network: 'New network',
  new_device: 'New browser or device',
  off_hours: 'Outside work hours',
  bulk_reads: 'Many records read',
  repeated_refusals: 'Many refusals',
  break_glass_used: 'Emergency account used',
  break_glass_enabled: 'Emergency account switched on',
  key_revoked: 'Unused key revoked',
  authenticator_added: 'New sign-in method',
  recovery_code_used: 'Recovery code used',
  locked_out: 'Locked out',
  review_opened: 'Access review opened',
  review_overdue: 'Access review late',
};
const TONE: Record<string, 'warn' | 'bad' | 'neutral'> = {
  account_change: 'neutral',
  unusual_use: 'bad',
  inactivity: 'neutral',
  access_review: 'warn',
};
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: agencyZone(),
  });

type Notice = {
  id: string;
  kind: string;
  signal: string;
  message: string;
  happenedAt: string;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
};

export default function SecurityNotices() {
  const [open, setOpen] = useState(true);
  const {data, error, loading, reload} = useApi<Notice[]>(
    `/api/security/notices${open ? '?open=1' : ''}`,
  );
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const done = async (id: string) => {
    try {
      await api('POST', `/api/security/notices/${id}/acknowledge`, {});
      toast.success('Marked as looked at');
      void reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <>
      <PageHead
        title="Security notices"
        sub="Account changes and unusual use of admin accounts."
      />
      <p className="usa-hint mb-3">
        Each notice goes to the security manager in the app, and by email once
        the State sets up email.
      </p>
      {!has('access:review') && (
        <Banner tone="info">
          You can read these notices. Only the security manager can mark them as
          looked at.
        </Banner>
      )}
      <ul
        className="usa-button-group usa-button-group--segmented mb-3"
        aria-label="Which notices to show"
      >
        <li className="usa-button-group__item">
          <button
            type="button"
            className={`usa-button ${open ? '' : 'usa-button--outline'}`}
            aria-pressed={open}
            onClick={() => setOpen(true)}
          >
            Not yet looked at
          </button>
        </li>
        <li className="usa-button-group__item">
          <button
            type="button"
            className={`usa-button ${!open ? '' : 'usa-button--outline'}`}
            aria-pressed={!open}
            onClick={() => setOpen(false)}
          >
            All notices
          </button>
        </li>
      </ul>
      <Panel>
        {!data?.length ? (
          <Empty>
            {open
              ? 'Nothing new. Every notice has been looked at.'
              : 'No notices yet.'}
          </Empty>
        ) : (
          <Table
            aria-label={
              open ? 'Notices not yet looked at' : 'All security notices'
            }
          >
            <TableHeader>
              <TableRow>
                <TableHead>What</TableHead>
                <TableHead>Details</TableHead>
                <TableHead>When</TableHead>
                <TableHead>Looked at</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map(n => (
                <TableRow key={n.id}>
                  <TableCell>
                    <Chip tone={TONE[n.kind] ?? 'neutral'}>
                      {SIGNAL[n.signal] ?? n.signal}
                    </Chip>
                  </TableCell>
                  <TableCell className="min-w-64 whitespace-normal">
                    {n.message}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {when(n.happenedAt)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {n.acknowledgedAt ? (
                      `${n.acknowledgedBy}, ${when(n.acknowledgedAt)}`
                    ) : has('access:review') ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => done(n.id)}
                        aria-label={`Mark as looked at: ${n.message}`}
                      >
                        Mark as looked at
                      </Button>
                    ) : (
                      'Not yet'
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </>
  );
}
