// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Account administration (find, create, change roles and reviewer grades, saying when a privileged role waits for the role of gate HG-14, turn an account off or back on with a confirmation and a reason (one with a privileged role comes back on through a request to the role of gate HG-14 that keeps all its roles), say in each role change message whether the role applied or waits for that role, issue API keys), the audit log viewer with filters, pages, plain action names and its hash-chain check, the How it works page, and the personal account page with passkey setup.
 * @module pages/admin
 * @see docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: Staff names, emails, roles and reviewer grades; a temporary password is typed and sent to the server, and a new API key is shown once. Turning an account off asks for the reason, which the server keeps on the audit row; a cancelled or closed turn-off forgets it. Audit rows show who acted (name and roles), the action (a second sign-in step named by its kind), whom or which case it is about, outcome, a plain summary and labeled fields (decision, roles), with the full stored record behind a "Show the full record" disclosure. The server stores passwords hashed and API keys hashed.
 * Access: Users page: user:admin (a grade can let a reviewer read lower grades' cases in the same unit, case:read:grade); a privileged role, or turning back on a turned-off account with one, waits for the role of gate HG-14 (named from the settings), who decides it on the Security notices page. Audit log: audit:read. How it works and My account: any signed-in user. Enforced by the route table in App and by the server.
 */
import {useMemo, useState} from 'react';
import {
  S,
  api,
  has,
  passkeyRegister,
  roleName,
  roleWords,
  todayYmd,
} from '@/lib/api';
import {useApi} from '@/lib/hooks';
import {PasskeyHelp} from '@/components/app/passkey_help';
import {
  PageHead,
  Panel,
  Loading,
  ErrorBox,
  Chip,
  Banner,
  Disclosure,
  Empty,
} from '@/components/app/bits';
import {Pager, usePages} from '@/components/app/pager';
import {actionName, detailFields, detailLine} from './audit_labels';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Form,
  Field,
  TextField,
  PickField,
  Actions,
  CheckRow,
  useCheck,
} from '@/components/app/form';
import {Button} from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {toast} from 'sonner';
import {gradeWords} from '@/lib/grades';

/** The server's reply when a privileged role waits for the role of gate HG-14 (SEC-101(c)). */
interface HeldReply {
  roleGrant?: {id: string; roles: string[]};
}
/** Says which roles wait and who decides (`decider`, the role of gate HG-14), in the roles' display names. Empty when nothing waits. */
function waitingNote(r: HeldReply | undefined, decider: string): string {
  const roles = r?.roleGrant?.roles ?? [];
  if (!roles.length) return '';
  const names = roles.map(roleName);
  const list =
    names.length === 1
      ? names[0]
      : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  return names.length === 1
    ? `The ${list} role waits for the ${decider} to approve it.`
    : `The ${list} roles wait for the ${decider} to approve them.`;
}

interface AdminUser {
  id: string;
  display_name: string;
  email: string;
  kind?: string;
  totp?: boolean;
  keys?: number;
  roles: string[];
  grade?: string | null;
  status?: string;
}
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
interface HowRole {
  label?: string;
  kind?: string;
  postTransmissionOnly?: boolean;
  readOnly?: boolean;
  /** Given by hand only when the role of gate HG-14 approves it (accountManagement.privilegedRoles). */
  privileged?: boolean;
  permissions: string[];
  duties: {text: string; source: string}[];
}
interface HowItWorks {
  roles: Record<string, HowRole>;
  gates: {
    id: string;
    name: string;
    decides: string;
    requiredRole: string;
    stepUp?: boolean;
  }[];
  sod: {id: string; text: string}[];
  exclusions: string[][];
  params: Record<string, {verified?: boolean}>;
}

/** "Authenticator, 2 security keys" or "Not set up". */
const factors = (x: AdminUser) => {
  if (x.kind === 'service') return 'API key';
  const f = [
    x.totp && 'Authenticator app',
    x.keys && (x.keys === 1 ? '1 security key' : `${x.keys} security keys`),
  ]
    .filter(Boolean)
    .join(', ');
  return f || <Chip tone="warn">Not set up</Chip>;
};
const noFactor = (x: AdminUser) => x.kind !== 'service' && !x.totp && !x.keys;

export function Users() {
  const u = useApi<AdminUser[]>('/api/admin/users');
  const h = useApi<HowItWorks>('/api/how-it-works');
  const grades = useApi<string[]>('/api/grades');
  const [nu, setNu] = useState({
    email: '',
    name: '',
    office: '',
    role: '',
    password: '',
  });
  const [err, setErr] = useState('');
  const [adding, setAdding] = useState(false);
  const [roleFor, setRoleFor] = useState<AdminUser | null>(null);
  const [newRole, setNewRole] = useState('');
  const [newGrade, setNewGrade] = useState('');
  const [key, setKey] = useState('');
  /** The account being turned off (on: false) or back on (on: true), and the reason the audit log keeps. */
  const [sw, setSw] = useState<{who: AdminUser; on: boolean} | null>(null);
  const [swWhy, setSwWhy] = useState('');
  const [q, setQ] = useState('');
  const [onlyNo, setOnlyNo] = useState(false);
  const localDemoAccounts =
    S.pub?.localSignIn === 'demo' &&
    S.pub?.providers.length === 0 &&
    S.pub?.environment !== 'production';
  const chk = useCheck([
    [
      'email',
      /.+@.+/.test(nu.email),
      'Enter an email address, for example name@agency.example',
    ],
    ['name', nu.name.trim().length > 0, "Enter the person's name"],
    ['role', !!nu.role, 'Choose a role'],
    [
      'pw',
      !localDemoAccounts || nu.password.length > 0,
      'Enter a temporary password',
    ],
  ]);
  // The server keeps the reason on the audit row and asks for 3 to 500 characters.
  /** A privileged account turns back on through a request to the decider, which takes no reason here. */
  const swAsk =
    !!sw?.on && sw.who.roles.some(r => !!h.data?.roles[r]?.privileged);
  const swChk = useCheck([
    [
      'why',
      swAsk || (swWhy.trim().length >= 3 && swWhy.trim().length <= 500),
      `Enter why you are turning ${sw?.on ? 'on' : 'off'} this account, in 3 to 500 characters.`,
    ],
  ]);
  if (u.loading || h.loading) return <Loading />;
  if (u.error || h.error) return <ErrorBox e={(u.error || h.error)!} />;
  const roles = Object.keys(h.data!.roles).filter(
    r => r !== 'service_adapter' && r !== 'software_owner',
  );
  /** Who decides privileged role requests, in the agency's own words, from gate HG-14 in the settings. */
  const decider = roleWords(
    h.data!.gates.find(g => g.id === 'HG-14')?.requiredRole ?? '',
  );
  const roleDefs = new Map(Object.entries(h.data!.roles));
  const privileged = (r: string) => !!roleDefs.get(r)?.privileged;
  /** A turned-off account that keeps a privileged role turns back on only when the decider approves a request. */
  const askToTurnOn = (who: AdminUser | null, r: string) =>
    who?.status === 'disabled' && privileged(r);
  const gradeList = grades.data ?? [];
  /** Roles that work cases carry a grade; the grade decides whose cases a reviewer may also read (DQ-1). */
  const graded = (r: string) =>
    gradeList.length > 0 &&
    !!roleDefs.get(r)?.permissions?.includes('case:work:assigned');
  const saveRole = async () => {
    try {
      const same = roleFor!.roles.length === 1 && roleFor!.roles[0] === newRole;
      if (!same || askToTurnOn(roleFor, newRole)) {
        const r = await api<HeldReply>(
          'POST',
          `/api/admin/users/${roleFor!.id}/roles`,
          {roles: [newRole]},
        );
        if (same)
          toast.success(
            `Request sent to the ${decider}. The account turns back on when they approve it.`,
          );
        else if (r.roleGrant)
          toast.success(
            `Request sent to the ${decider}. ${roleFor!.display_name} keeps their current role until they approve ${roleName(newRole)}.`,
          );
        else
          toast.success(
            `${roleFor!.display_name}'s role is now ${roleName(newRole)}.`,
          );
      }
      if (graded(newRole) && newGrade !== (roleFor!.grade ?? ''))
        await api('PUT', `/api/users/${roleFor!.id}/grade`, {
          grade: newGrade || null,
        });
      setRoleFor(null);
      void u.reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const create = async () => {
    try {
      setErr('');
      const made = await api<HeldReply>('POST', '/api/admin/users', {
        email: nu.email,
        name: nu.name,
        office: nu.office || undefined,
        roles: [nu.role],
        password: localDemoAccounts ? nu.password : undefined,
      });
      setNu({email: '', name: '', office: '', role: '', password: ''});
      setAdding(false);
      void u.reload();
      toast.success(`Account created. ${waitingNote(made, decider)}`.trim());
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const set =
    (k: keyof typeof nu) => (e: React.ChangeEvent<HTMLInputElement>) =>
      setNu({...nu, [k]: e.target.value});
  const all = u.data ?? [];
  const missing = all.filter(noFactor).length;
  const t = q.trim().toLowerCase();
  const shown = all.filter(
    x =>
      (!onlyNo || noFactor(x)) &&
      (!t || `${x.display_name} ${x.email}`.toLowerCase().includes(t)),
  );
  const newKey = async (x: AdminUser) => {
    try {
      setKey(
        (
          await api<{key: string}>(
            'POST',
            `/api/admin/users/${x.id}/api-key`,
            {},
          )
        ).key,
      );
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  /** Puts the turn-off or turn-on dialog away and forgets its reason and errors, so the next account starts with an empty field. */
  const closeSw = () => {
    setSw(null);
    setSwWhy('');
    swChk.reset();
  };
  /** Turning back on an account with a privileged role is a role request for the decider that keeps every role the account has. */
  const askOn = (x: AdminUser) => setSw({who: x, on: true});
  const switchAccount = async () => {
    const {who, on} = sw!;
    try {
      if (on && who.roles.some(privileged)) {
        await api('POST', `/api/admin/users/${who.id}/roles`, {
          roles: who.roles,
        });
        toast.success(
          `Request sent to the ${decider}. ${who.display_name}'s account turns back on, with the same roles, when they approve it.`,
        );
        closeSw();
        void u.reload();
        return;
      }
      await api(
        'POST',
        `/api/admin/users/${who.id}/${on ? 'enable' : 'disable'}`,
        {reason: swWhy.trim()},
      );
      toast.success(
        `${who.display_name}'s account is turned ${on ? 'on' : 'off'}`,
      );
      closeSw();
      void u.reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <>
      <PageHead
        title="Accounts"
        sub="Administrators manage accounts and roles. They have no access to cases or to the audit log."
        actions={
          localDemoAccounts ? (
            <Button onClick={() => setAdding(true)}>Create an account</Button>
          ) : undefined
        }
      />
      {!localDemoAccounts && (
        <Banner tone="info">
          {S.pub?.providers.length
            ? 'Staff accounts and roles come from the agency sign-in system. Use its group mapping or SCIM; QC does not issue staff passwords.'
            : 'Staff sign-in is not configured for this deployment. Set up the agency identity provider before adding staff accounts.'}
        </Banner>
      )}
      {missing > 0 && (
        <Banner tone="warn">
          {missing === 1 ? '1 person has' : `${missing} people have`} no second
          sign-in step set up. They are asked to set one up when they next sign
          in.{' '}
          <button
            type="button"
            className="usa-button usa-button--unstyled"
            onClick={() => setOnlyNo(true)}
          >
            Show only these people
          </button>
        </Banner>
      )}
      <div className="mb-3 flex flex-wrap items-end gap-x-4 gap-y-3">
        <TextField
          label="Find an account"
          hint="Name or email"
          type="search"
          className="w-72"
          value={q}
          onChange={e => setQ(e.target.value)}
        />
        <div className="min-h-11">
          <CheckRow
            label="Only accounts with no second sign-in step"
            checked={onlyNo}
            onChange={setOnlyNo}
          />
        </div>
      </div>
      <p className="mb-2 text-sm text-muted-foreground" role="status">
        Showing {shown.length} of {all.length} accounts.
      </p>
      <Panel className="p-0">
        {shown.length === 0 ? (
          <Empty>
            No accounts match. Clear the search or the "Only accounts with no
            second sign-in step" box.
          </Empty>
        ) : (
          <Table aria-label="Accounts">
            <TableHeader>
              <TableRow>
                {[
                  'Account',
                  'Roles',
                  'Second sign-in step',
                  'Status',
                  'Actions',
                ].map(x => (
                  <TableHead key={x}>{x}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map(x => (
                <TableRow key={x.id}>
                  <TableCell>
                    <div>{x.display_name}</div>
                    <div className="break-all text-sm text-muted-foreground">
                      {x.email}
                    </div>
                  </TableCell>
                  <TableCell>
                    {x.roles.map(r => (
                      <Chip key={r} className="mr-1">
                        {roleName(r)}
                      </Chip>
                    ))}
                    {x.grade && (
                      <span className="text-sm text-muted-foreground">
                        {gradeWords(x.grade)}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>{factors(x)}</TableCell>
                  <TableCell>
                    {x.status
                      ? x.status[0].toUpperCase() + x.status.slice(1)
                      : ''}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      {x.kind === 'service' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => newKey(x)}
                        >
                          New API key
                          <span className="usa-sr-only">
                            {' '}
                            for {x.display_name}
                          </span>
                        </Button>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setRoleFor(x);
                              setNewRole(x.roles[0]);
                              setNewGrade(x.grade ?? '');
                            }}
                          >
                            Change role or grade
                            <span className="usa-sr-only">
                              {' '}
                              for {x.display_name}
                            </span>
                          </Button>
                          {x.status === 'active' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setSw({who: x, on: false})}
                            >
                              Turn off
                              <span className="usa-sr-only">
                                {' '}
                                {x.display_name}'s account
                              </span>
                            </Button>
                          )}
                          {x.status === 'disabled' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => askOn(x)}
                            >
                              Turn on
                              <span className="usa-sr-only">
                                {' '}
                                {x.display_name}'s account
                              </span>
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create an account</DialogTitle>
            <DialogDescription>
              The person signs in with the temporary password, then sets their
              own.
            </DialogDescription>
          </DialogHeader>
          <Form check={chk} onSubmit={chk.submit(create)}>
            <TextField
              id={chk.id('email')}
              error={chk.err('email')}
              label="Email"
              type="email"
              autoComplete="off"
              value={nu.email}
              onChange={set('email')}
            />
            <TextField
              id={chk.id('name')}
              error={chk.err('name')}
              label="Name"
              value={nu.name}
              onChange={set('name')}
            />
            <TextField
              optional
              label="Office"
              value={nu.office}
              onChange={set('office')}
            />
            <PickField
              id={chk.id('role')}
              error={chk.err('role')}
              label="Role"
              value={nu.role}
              onChange={v => setNu({...nu, role: v})}
              options={roles.map(r => ({value: r, label: roleName(r)}))}
            />
            <TextField
              id={chk.id('pw')}
              error={chk.err('pw')}
              label="Temporary password"
              hint="The person changes it when they first sign in."
              type="password"
              autoComplete="new-password"
              value={nu.password}
              onChange={set('password')}
            />
            {err && (
              <div role="alert" className="usa-alert usa-alert--error">
                <div className="usa-alert__body">
                  <p className="usa-alert__text">{err}</p>
                </div>
              </div>
            )}
            <Actions>
              <Button type="submit">Create account</Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setAdding(false)}
              >
                Close without saving
              </Button>
            </Actions>
          </Form>
        </DialogContent>
      </Dialog>
      <Dialog open={!!sw} onOpenChange={o => !o && closeSw()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Turn {sw?.on ? 'on' : 'off'} {sw?.who.display_name}'s account?
            </DialogTitle>
            <DialogDescription>
              {swAsk
                ? `${sw.who.display_name} has a privileged role, so the ${decider} must approve turning the account back on. The account keeps all its roles.`
                : sw?.on
                  ? `${sw.who.display_name} can sign in again.`
                  : `${sw?.who.display_name} is signed out now and cannot sign in until an agency administrator turns the account back on.`}
            </DialogDescription>
          </DialogHeader>
          <Form check={swChk} onSubmit={swChk.submit(switchAccount)}>
            {!swAsk && (
              <TextField
                id={swChk.id('why')}
                error={swChk.err('why')}
                label={`Why are you turning ${sw?.on ? 'on' : 'off'} this account?`}
                hint="The audit log keeps this reason."
                value={swWhy}
                onChange={e => setSwWhy(e.target.value)}
              />
            )}
            <Actions>
              <Button
                type="submit"
                variant={sw?.on ? 'default' : 'destructive'}
              >
                {swAsk
                  ? 'Send request'
                  : `Turn ${sw?.on ? 'on' : 'off'} account`}
              </Button>
              <Button type="button" variant="ghost" onClick={closeSw}>
                {sw?.on ? 'Keep account off' : 'Keep account on'}
              </Button>
            </Actions>
          </Form>
        </DialogContent>
      </Dialog>
      <Dialog open={!!roleFor} onOpenChange={o => !o && setRoleFor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Change role or grade for {roleFor?.display_name}
            </DialogTitle>
            <DialogDescription>
              A new role signs the person out everywhere, and they must sign in
              again.
            </DialogDescription>
          </DialogHeader>
          <PickField
            label="Role"
            value={newRole}
            onChange={setNewRole}
            options={roles.map(r => ({value: r, label: roleName(r)}))}
          />
          {privileged(newRole) && !roleFor?.roles.includes(newRole) && (
            <p className="usa-hint">
              {roleName(newRole)} is a privileged role. The {decider} must
              approve it before the person gets it.
            </p>
          )}
          {askToTurnOn(roleFor, newRole) && (
            <p className="usa-hint">
              This account is turned off and has a privileged role. Send the
              request, and the account turns back on when the {decider} approves
              it.
            </p>
          )}
          {graded(newRole) && (
            <PickField
              label="Reviewer grade"
              hint="A higher grade can open, but not change, the cases of lower grades who have the same supervisor."
              optional
              placeholder="Not set"
              value={newGrade}
              onChange={setNewGrade}
              options={gradeList.map(g => ({
                value: g,
                label: gradeWords(g),
              }))}
            />
          )}
          <Actions>
            <Button onClick={saveRole}>
              {askToTurnOn(roleFor, newRole) ? 'Send request' : 'Save'}
            </Button>
            <Button variant="ghost" onClick={() => setRoleFor(null)}>
              Keep current role
            </Button>
          </Actions>
        </DialogContent>
      </Dialog>
      <Dialog open={!!key} onOpenChange={o => !o && setKey('')}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>API key</DialogTitle>
            <DialogDescription>
              This key is shown only once. Copy it now and give it to your
              technical team to store safely.
            </DialogDescription>
          </DialogHeader>
          <pre className="mono break-all rounded bg-secondary p-3 text-sm whitespace-pre-wrap">
            {key}
          </pre>
          <Button onClick={() => setKey('')}>Done</Button>
        </DialogContent>
      </Dialog>
    </>
  );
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

/** The agency's current name in running text. Citation titles ("FNS Handbook 310", "FNS-380") keep the printed name. */
const fna = (t: string) => t.replace(/\bFNS\b(?![- ]?(Handbook|\d))/g, 'FNA');
/** Only public sources (regulations, handbooks, federal memos, standards) are shown beside a duty. Design notes and job postings stay in the design docs. */
const PUBLIC =
  /CFR|U\.S\.C|Handbook|\bFN[AS]\b|Public Law|NIST|OMB|Policy Memo|\bFR\b/;
const NOTE = /design choice|\(design\)|^design$|sidecar|graham|spec X-/i;
const publicSource = (s: string) =>
  !NOTE.test(s)
    ? PUBLIC.test(s)
      ? s
      : ''
    : s
        .split(/;\s*|\.\s+(?=[A-Z0-9])/)
        .filter(x => PUBLIC.test(x) && !NOTE.test(x))
        .join('; ');

export function How() {
  const {data, error, loading} = useApi<HowItWorks>('/api/how-it-works');
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const h = data!;
  const name = (k: string) =>
    h.roles[k]?.label && h.roles[k].label !== k
      ? h.roles[k].label
      : roleName(k);
  const conflicts = (k: string) =>
    h.exclusions
      .filter(e => e.includes(k))
      .map((e: string[]) => name(e[0] === k ? e[1] : e[0]));
  const params = Object.values(h.params);
  const unchecked = params.filter(p => !p.verified).length;
  return (
    <>
      <PageHead
        title="How it works"
        sub="Who decides what, and the public rule behind each duty. Your agency can rename roles, change duties and change who decides what without a software update. USDA's Food and Nutrition Administration (FNA, formerly FNS) is the Federal agency."
      />
      <Panel title="Decisions a person must make" className="mb-4">
        <Table aria-label="Decisions a person must make">
          <TableHeader>
            <TableRow>
              <TableHead>Decision point</TableHead>
              <TableHead>Decision</TableHead>
              <TableHead>Who decides</TableHead>
              <TableHead>Sign in again first</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {h.gates.map(g => (
              <TableRow key={g.id}>
                <TableCell>{fna(g.name)}</TableCell>
                <TableCell>{fna(g.decides)}</TableCell>
                <TableCell>{name(g.requiredRole)}</TableCell>
                <TableCell>{g.stepUp ? 'Yes' : 'No'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <p className="mt-3 text-sm text-muted-foreground">
          "Sign in again first" means the person confirms with their second
          sign-in step just before deciding.
        </p>
      </Panel>
      <Panel
        title="Jobs one person cannot combine"
        hint="Each role card below also lists the roles that person cannot hold at the same time."
        className="mb-4"
      >
        <ul className="usa-list">
          {h.sod.map(s => (
            <li key={s.id}>{fna(s.text)}</li>
          ))}
        </ul>
      </Panel>
      <div className="mb-4 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        {Object.entries(h.roles).map(([k, r]) => (
          <Panel
            key={k}
            title={name(k)}
            actions={
              <div className="flex flex-wrap gap-1">
                {r.kind === 'service' && (
                  <Chip tone="warn">System account</Chip>
                )}
                {r.postTransmissionOnly && (
                  <Chip tone="info">After sending to the Federal office</Chip>
                )}
                {r.readOnly && <Chip>View only</Chip>}
              </div>
            }
          >
            {r.postTransmissionOnly && (
              <p className="mb-2 text-sm">
                Sees results only after they are sent to the Federal office.
              </p>
            )}
            <ul className="mb-3 list-disc space-y-1 wrap-break-word pl-5">
              {r.duties.map(d => (
                <li key={d.text}>
                  {fna(d.text)}
                  {publicSource(d.source) && (
                    <span className="text-sm text-muted-foreground">
                      {' '}
                      ({publicSource(d.source)})
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {conflicts(k).length > 0 && (
              <p className="mb-3 text-sm">
                <b>Cannot also be:</b> {conflicts(k).join(', ')}
              </p>
            )}
            <Disclosure summary="Permission names (for administrators)">
              <div className="flex flex-wrap gap-1">
                {r.permissions.map(p => (
                  <Chip key={p} className="mono">
                    {p}
                  </Chip>
                ))}
              </div>
            </Disclosure>
          </Panel>
        ))}
      </div>
      <Panel title="Benefit tables and error threshold">
        <p>
          {params.length} rule figures are in force today.{' '}
          {unchecked === 0
            ? 'All are checked against their source.'
            : `${unchecked} are not yet checked against their source.`}
        </p>
        <p className="mt-2">
          <a className="usa-link" href="#/rules">
            See every figure and its source in Rules and sources
          </a>
        </p>
      </Panel>
    </>
  );
}

export function Account({go}: {go: (to: string) => void}) {
  const m = S.me!;
  const [msg, setMsg] = useState<{ok: boolean; t: string} | null>(null);
  return (
    <>
      <PageHead title="My account" />
      {m.softwareOwner?.enabled && (
        <Panel
          title="Software owner access"
          hint={
            m.softwareOwner.soloApproval
              ? 'Explicitly authorized solo approval is enabled. Any such action is recorded as a single-owner exception, not an independent review.'
              : 'Independent approval requirements remain in force. Owner actions do not replace the required independent approval.'
          }
          className="mb-4"
        >
          <Button variant="outline" onClick={() => go('/')}>
            Open owner workspace
          </Button>
        </Panel>
      )}
      <Panel className="mb-4">
        <div>
          <b>{m.user!.name}</b> · {m.user!.email}
        </div>
        <div className="text-sm text-muted-foreground">
          Roles: {m.user!.roles.map(roleName).join(', ')}
        </div>
      </Panel>
      {m.stepUpProvider && (
        <Panel title="Agency sign-in security" className="mb-4">
          <p>
            Your agency sign-in verifies your identity. You can use{' '}
            {m.stepUpProvider.label} again to confirm sensitive actions without
            setting up another QC authenticator.
          </p>
        </Panel>
      )}
      {(!m.stepUpProvider || m.softwareOwner?.enabled) && (
        <Panel
          title="Security keys and passkeys"
          hint={
            m.stepUpProvider
              ? 'The software owner can retain a QC passkey for the separately enabled local recovery path.'
              : 'Add a security key or passkey to complete sign-in and confirm decisions.'
          }
          className="mb-4"
        >
          <PasskeyHelp />
          <Button
            onClick={async () => {
              try {
                await passkeyRegister('Passkey');
                setMsg({ok: true, t: 'Security key or passkey added.'});
              } catch (e) {
                setMsg({ok: false, t: (e as Error).message});
              }
            }}
          >
            Add a security key or passkey
          </Button>
          {msg && (
            <p
              role="status"
              className={`mt-2 text-sm ${msg.ok ? 'text-ok' : 'text-bad'}`}
            >
              {msg.t}
            </p>
          )}
        </Panel>
      )}
    </>
  );
}
