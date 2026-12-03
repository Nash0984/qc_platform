// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Displays and verifies the agency audit trail.
 * @module pages/administration/audit_log
 * @remarks Data handled: signed-in account and agency access information.
 * Access: server-authorized pages; audit verification additionally requires audit:verify.
 */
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
import {Field, TextField} from '@/components/app/form';
import {Pager, usePages} from '@/components/app/pager';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {has, roleName, todayYmd} from '@/lib/api';
import {useApi} from '@/lib/hooks';
import {useMemo, useState} from 'react';
import {actionName, detailFields, detailLine} from '../audit_labels';

interface AuditRow {
  seq: number;
  ts: string;
  actor_id?: string | null;
  actor_name?: string | null;
  actor_roles?: string | null;
  action: string;
  outcome: string;
  resource_type?: string | null;
  resource_id?: string | null;
  /** What the entry is about in words: a person's name or a case's review number. */
  resource_name?: string | null;
  detail?: unknown;
  hash?: string;
}

interface AuditVerify {
  ok: boolean;
  checked?: number;
  brokenAtSeq?: number;
  reason?: string;
}

const when = (ts: string) =>
  new Date(ts)
    .toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    })
    .replace(' AM', ' am')
    .replace(' PM', ' pm');

const OUTCOME: Record<string, string> = {
  success: 'Done',
  deny: 'Refused',
  failure: 'Failed',
};

/** Audit log: who did what and when, 25 entries to a page, with filters. Actions show in plain words; the full stored entry stays one click away for auditors. */
export function Audit() {
  const canVerify = has('audit:verify');
  const v = useApi<AuditVerify>(canVerify ? '/api/audit/verify' : null);
  const a = useApi<{rows: AuditRow[]}>('/api/audit');
  const [f, setF] = useState({
    who: 'all',
    action: 'all',
    result: 'all',
    from: '',
    to: '',
  });
  const rows = useMemo(() => a.data?.rows ?? [], [a.data]);
  const list = useMemo(
    () =>
      rows.filter(
        r =>
          (f.who === 'all' || (r.actor_name ?? 'System') === f.who) &&
          (f.action === 'all' || r.action === f.action) &&
          (f.result === 'all' ||
            (f.result === 'problem'
              ? r.outcome !== 'success'
              : r.outcome === 'success')) &&
          (!f.from || todayYmd(new Date(r.ts)) >= f.from) &&
          (!f.to || todayYmd(new Date(r.ts)) <= f.to),
      ),
    [rows, f],
  );
  const pg = usePages(list, 25, JSON.stringify(f));
  if (v.loading || a.loading) return <Loading />;
  if (v.error || a.error) return <ErrorBox e={(v.error || a.error)!} />;
  const people = [...new Set(rows.map(r => r.actor_name ?? 'System'))].sort();
  const actions = [...new Set(rows.map(r => r.action))]
    .map(c => [c, actionName(c)] as [string, string])
    .sort((x, y) => x[1].localeCompare(y[1]));
  const sel = (
    k: keyof typeof f,
    label: string,
    all: string,
    opts: [string, string][],
  ) => (
    <Field label={label} className="w-56">
      {p => (
        <select
          {...p}
          className="usa-select"
          value={f[k]}
          onChange={e => setF({...f, [k]: e.target.value})}
        >
          <option value="all">{all}</option>
          {opts.map(([val, l]) => (
            <option key={val} value={val}>
              {l}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
  return (
    <>
      <PageHead
        title="Audit log"
        sub="Entries can only be added, never changed or deleted. Each entry is linked to the one before it by a hash (SHA-256), so any change would show."
      />
      {v.data ? (
        <Banner tone={v.data.ok ? 'ok' : 'bad'}>
          {v.data.ok
            ? `Log check passed: ${v.data.checked} entries checked, none changed. The check itself is then added to the log as the newest entry.`
            : `Log check failed at entry ${v.data.brokenAtSeq}: ${v.data.reason}. Tell the security manager now.`}
        </Banner>
      ) : (
        <Banner tone="info">
          Your role can read the log but cannot run the log check. The security
          auditor does that.
        </Banner>
      )}
      <div className="mb-3 flex flex-wrap items-end gap-x-4 gap-y-3">
        {sel(
          'who',
          'Who',
          'Everyone',
          people.map(n => [n, n]),
        )}
        {sel('action', 'Action', 'All actions', actions)}
        {sel('result', 'Result', 'All results', [
          ['problem', 'Refused or failed'],
          ['success', 'Done'],
        ])}
        <TextField
          label="From"
          type="date"
          className="w-44"
          value={f.from}
          onChange={e => setF({...f, from: e.target.value})}
        />
        <TextField
          label="To"
          type="date"
          className="w-44"
          value={f.to}
          onChange={e => setF({...f, to: e.target.value})}
        />
      </div>
      <p className="mb-2 text-sm text-muted-foreground" role="status">
        {list.length
          ? `Showing ${pg.from} to ${pg.to} of ${list.length} entries`
          : 'No entries shown'}
        {list.length !== rows.length ? ` (${rows.length} in all)` : ''}. This
        page shows the latest {rows.length} entries.
      </p>
      <Panel className="p-0">
        {list.length === 0 ? (
          <Empty>
            No entries match these filters. Choose "Everyone" or "All actions",
            or clear the dates.
          </Empty>
        ) : (
          <Table aria-label="Audit log">
            <TableHeader>
              <TableRow>
                {['Entry', 'Time', 'Who', 'Action', 'Result', 'Detail'].map(
                  x => (
                    <TableHead key={x}>{x}</TableHead>
                  ),
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {pg.rows.map(r => (
                <TableRow key={r.seq}>
                  <TableCell>{r.seq}</TableCell>
                  <TableCell className="lg:whitespace-nowrap">
                    {when(r.ts)}
                  </TableCell>
                  <TableCell>
                    {r.actor_name ?? 'System'}
                    {r.actor_roles && (
                      <div className="text-sm text-muted-foreground">
                        {String(r.actor_roles)
                          .split(',')
                          .filter(Boolean)
                          .map(roleName)
                          .join(', ')}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    {actionName(r.action, r.detail)}
                    {r.resource_name && (
                      <div className="text-sm text-muted-foreground">
                        {r.resource_type === 'case' ? 'Case' : 'About'}:{' '}
                        {r.resource_name}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    {r.outcome === 'success' ? (
                      OUTCOME.success
                    ) : (
                      <Chip tone="bad">{OUTCOME[r.outcome] ?? r.outcome}</Chip>
                    )}
                  </TableCell>
                  <TableCell className="min-w-48 text-sm">
                    {detailLine(r.detail)}
                    {detailFields(r.detail, roleName).map(x => (
                      <div key={x.label}>
                        <span className="font-semibold">{x.label}:</span>{' '}
                        {x.value}
                      </div>
                    ))}
                    <Disclosure summary="Show the full record">
                      <pre
                        tabIndex={0}
                        role="region"
                        aria-label={`Full entry ${r.seq}`}
                        className="mono max-h-56 max-w-md overflow-auto whitespace-pre-wrap break-all rounded-sm bg-secondary p-2 text-sm"
                      >
                        {JSON.stringify(
                          {
                            action: r.action,
                            outcome: r.outcome,
                            actor: r.actor_id,
                            roles: r.actor_roles,
                            resource: r.resource_type,
                            resourceId: r.resource_id,
                            detail: parse(r.detail),
                            ts: r.ts,
                            hash: r.hash,
                          },
                          null,
                          2,
                        )}
                      </pre>
                    </Disclosure>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      <Pager
        label="Audit log pages"
        page={pg.page}
        pages={pg.pages}
        onPage={pg.setPage}
      />
    </>
  );
}

const parse = (d: unknown) => {
  if (typeof d !== 'string') return d;
  try {
    return JSON.parse(d);
  } catch {
    return d;
  }
};
