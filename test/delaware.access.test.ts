// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Application tests for Delaware's account and security rules: disabling an account needs a reason and ends its sessions, the access report matches the user table, role changes are logged, a privileged role given by hand waits for a second administrator who is neither the requester nor the person and has a fresh second factor, break-glass needs two other people and approvals or a close at the same moment take turns, security events leave without case content, and a masked test copy has no real names.
 * @module delaware.access.test
 * @see DE-6.6; DE-6.9; DE-7.4; DE-7.7; DE-8.3
 * @remarks
 * Data handled: synthetic test data only; checks that security events omit case content and that the masked copy has no real names, case numbers or addresses.
 * Access: enforced by the application under test; the tests run as administrator and supervisor roles.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {apiEnv} from './support.js';
import {DEMO_PASSWORD} from '../tools/demo/seed.js';
import {startSecurityExport} from '../server/audit/siem.js';
import type {AgencyConfig} from '../server/config.js';

interface AdminUser {
  id: string;
  email: string;
  roles: string[];
  status: string;
}
interface AccessRow {
  id: string;
  roles: string;
  status: string;
}
const BG = 'breakglass@demo.example';
const BG_PASSWORD = randomBytes(24).toString('base64url');
const withBG = (c: AgencyConfig) => {
  c.breakGlass = {email: BG, maxHours: 4};
};

test('disabling an account ends its sessions at once and is logged; you cannot disable yourself', async () => {
  const e = await apiEnv();
  const admin = await e.signin('admin@demo.example');
  const rev = await e.signin('reviewer1@demo.example');
  assert.equal(
    (await e.call(rev, 'GET', '/api/auth/me')).json.authenticated,
    true,
  );
  const users = (await e.call(admin, 'GET', '/api/admin/users'))
    .json as AdminUser[];
  const target = users.find(u => u.email === 'reviewer1@demo.example')!;
  const self = users.find(u => u.email === 'admin@demo.example')!;
  assert.equal(
    (await e.call(admin, 'POST', `/api/admin/users/${self.id}/disable`)).status,
    400,
  );
  assert.equal(
    (await e.call(rev, 'POST', `/api/admin/users/${target.id}/disable`)).status,
    403,
    'a reviewer cannot disable accounts',
  );
  assert.equal(
    (
      await e.call(admin, 'POST', `/api/admin/users/${target.id}/disable`, {
        reason: 'left the unit',
      })
    ).status,
    200,
  );
  assert.equal(
    (await e.call(rev, 'GET', '/api/auth/me')).json.authenticated,
    false,
    'the signed-in reviewer is signed out on the very next request',
  );
  const again = await e.call({}, 'POST', '/api/auth/login', {
    email: 'reviewer1@demo.example',
    password: 'anything',
  });
  assert.notEqual(again.status, 200);
  const rows = (
    await e.db.query<{action: string}>(
      "SELECT action FROM audit_log WHERE action='user.disable'",
    )
  ).rows;
  assert.equal(rows.length, 1);
});

test('access report lists exactly the users and roles in the system; a role change shows in it and in the audit trail', async () => {
  const e = await apiEnv();
  const admin = await e.signin('admin@demo.example');
  const aud = await e.signin('auditor@demo.example');
  const users = (await e.call(admin, 'GET', '/api/admin/users'))
    .json as AdminUser[];
  const rep1 = (await e.call(aud, 'GET', '/api/reports/access'))
    .json as AccessRow[];
  assert.equal(rep1.length, users.length);
  for (const u of users) {
    const r = rep1.find(x => x.id === u.id);
    assert.ok(r, u.email);
    assert.deepEqual(
      r.roles.split(', ').filter(Boolean).sort(),
      [...u.roles].sort(),
    );
    assert.equal(r.status, u.status);
  }
  assert.equal(
    (
      await e.call(
        await e.signin('reviewer2@demo.example'),
        'GET',
        '/api/reports/access',
      )
    ).status,
    403,
  );
  const t = users.find(u => u.email === 'reviewer2@demo.example')!;
  const bad = await e.call(admin, 'POST', `/api/admin/users/${t.id}/roles`, {
    roles: ['qc_reviewer', 'security_auditor'],
  });
  assert.equal(bad.status, 400, 'incompatible duties are refused');
  assert.match(
    (
      (await e.call(aud, 'GET', '/api/reports/access')).json as AccessRow[]
    ).find(x => x.id === t.id)!.roles,
    /^qc_reviewer$/,
  );
  const sess = await e.signin('reviewer2@demo.example');
  assert.equal(
    (
      await e.call(admin, 'POST', `/api/admin/users/${t.id}/roles`, {
        roles: ['policy_staff'],
      })
    ).status,
    200,
  );
  assert.equal(
    (await e.call(sess, 'GET', '/api/auth/me')).json.authenticated,
    false,
    'a role change forces sign-in again',
  );
  const rep2 = (await e.call(aud, 'GET', '/api/reports/access'))
    .json as AccessRow[];
  assert.match(rep2.find(x => x.id === t.id)!.roles, /^policy_staff$/);
  const logged = (
    await e.db.query<{action: string}>(
      "SELECT action FROM audit_log WHERE action='user.roles'",
    )
  ).rows;
  assert.equal(
    logged.length,
    2,
    'the refused and the successful change are both in the audit trail',
  );
});

test('break-glass: not configured means refused', async () => {
  const off = await apiEnv();
  assert.equal(
    (
      await off.call(
        await off.signin('admin@demo.example'),
        'POST',
        '/api/break-glass/requests',
        {reason: 'systems are down and nobody can sign in'},
      )
    ).status,
    503,
  );
});

test('break-glass: needs two other people to enable; time-limited; closing turns it off; all logged', async () => {
  const e = await apiEnv(withBG);
  const admin = await e.signin('admin@demo.example');
  assert.equal(
    (await e.call(admin, 'GET', '/api/break-glass/state')).json.accountExists,
    false,
    'no account before set-up',
  );
  const {statusOf} = await provisionBreakGlass(e, admin);
  assert.deepEqual(
    (await e.call(admin, 'GET', '/api/break-glass/state')).json,
    {configured: true, accountExists: true, maxHours: 4},
    'set-up state shows the account and its time limit',
  );
  assert.equal(await statusOf(), 'disabled', 'created disabled');
  const rq = await e.call(admin, 'POST', '/api/break-glass/requests', {
    reason: REQUEST_REASON,
  });
  assert.equal(rq.status, 200);
  const id = (rq.json as {id: string}).id;
  await assertTwoOtherApprovers(e, id, statusOf);
  await e.db.query(
    "UPDATE break_glass_requests SET expires_at = now() - interval '1 minute' WHERE id=$1",
    [id],
  );
  await e.bg.sweep();
  assert.equal(await statusOf(), 'disabled', 'turned off when the time is up');
  const rq2 = await e.call(admin, 'POST', '/api/break-glass/requests', {
    reason: 'second outage, again nobody can sign in',
  });
  assert.equal(rq2.status, 200, 'a new request after the expiry');
  await e.call(admin, 'POST', `/api/break-glass/requests/${rq2.json.id}/close`);
  const acts = (
    await e.db.query<{action: string}>(
      "SELECT action FROM audit_log WHERE resource_type='break_glass' OR action LIKE 'breakglass.%'",
    )
  ).rows.map(r => r.action);
  for (const a of BG_ACTIONS) assert.ok(acts.includes(a), a);
});

/** The audit actions one break-glass cycle writes. */
const BG_ACTIONS = [
  'breakglass.provision',
  'breakglass.request',
  'breakglass.approve',
  'breakglass.enable',
  'breakglass.expire',
  'breakglass.close',
];

/** The requester, an approver twice and the auditor are refused; a second, different approver turns the account on for the configured hours. */
async function assertTwoOtherApprovers(
  e: Env,
  id: string,
  statusOf: () => Promise<string>,
) {
  const approve = async (email: string) =>
    e.call(
      await e.signin(email),
      'POST',
      `/api/break-glass/requests/${id}/approve`,
    );
  assert.equal(
    (await approve('admin@demo.example')).status,
    403,
    'requester cannot approve',
  );
  assert.equal((await approve('director@demo.example')).json.enabled, false);
  assert.equal(await statusOf(), 'disabled', 'one approval is not enough');
  for (const [who, code, why] of [
    ['director@demo.example', 409, 'the same person cannot approve twice'],
    [
      'auditor@demo.example',
      403,
      'the independent auditor never approves what it audits',
    ],
  ] as const)
    assert.equal((await approve(who)).status, code, why);
  const a2 = await approve('securitymgr@demo.example');
  assert.equal(a2.json.enabled, true);
  assert.equal(await statusOf(), 'active');
  const hrs = (Date.parse(a2.json.expiresAt) - Date.now()) / 3_600_000;
  const max = e.cfg.breakGlass!.maxHours;
  assert.ok(
    hrs > max - 0.1 && hrs <= max + 0.01,
    'limited to the configured hours',
  );
}

type Env = Awaited<ReturnType<typeof apiEnv>>;
type Jar = Awaited<ReturnType<Env['signin']>>;
const REQUEST_REASON = 'identity provider outage, no one can sign in';

/** Creates the break-glass account (turned off) and returns its id and a reader for its status. */
async function provisionBreakGlass(e: Env, admin: Jar) {
  const made = await e.call(admin, 'POST', '/api/break-glass/provision', {
    password: BG_PASSWORD,
  });
  assert.equal(made.status, 200);
  const id = (made.json as {id: string}).id;
  const statusOf = async () =>
    (
      await e.db.query<{status: string}>(
        'SELECT status FROM users WHERE id=$1',
        [id],
      )
    ).rows[0].status;
  return {id, statusOf};
}

/** Turns the account on the only way there is: a request and two other approvers. Returns the request id. */
async function turnOnBreakGlass(e: Env, admin: Jar): Promise<string> {
  const rq = await e.call(admin, 'POST', '/api/break-glass/requests', {
    reason: REQUEST_REASON,
  });
  const rqId = (rq.json as {id: string}).id;
  for (const who of ['director@demo.example', 'securitymgr@demo.example'])
    await e.call(
      await e.signin(who),
      'POST',
      `/api/break-glass/requests/${rqId}/approve`,
    );
  return rqId;
}

/** The success rows written for the break-glass close action, with their resource id and reason. */
async function closeRows(e: Env) {
  return (
    await e.db.query<{resource_id: string | null; detail: string}>(
      "SELECT resource_id, detail FROM audit_log WHERE action='breakglass.close' AND outcome='success' ORDER BY seq",
    )
  ).rows.map(r => ({
    id: r.resource_id,
    reason: (JSON.parse(r.detail) as {reason?: string}).reason,
  }));
}

/** The enable, roles and sign-in reset routes each refuse the account with 403 and a deny row, and change nothing. */
async function assertAdminRoutesRefuse(e: Env, admin: Jar, id: string) {
  const sm = await e.signin('securitymgr@demo.example');
  const tries = [
    {who: admin, path: 'enable', body: {reason: 'maintenance'}},
    {who: admin, path: 'roles', body: {roles: ['qc_director']}},
    {who: sm, path: 'reset-sign-in', body: {reason: 'lost the emergency key'}},
  ];
  for (const {who, path, body} of tries) {
    const r = await e.call(who, 'POST', `/api/admin/users/${id}/${path}`, body);
    assert.equal(r.status, 403, path);
    assert.equal(
      (r.json as {error?: string}).error,
      'break_glass_account',
      path,
    );
  }
  const roles = (
    await e.db.query<{role_id: string}>(
      'SELECT role_id FROM user_roles WHERE user_id=$1',
      [id],
    )
  ).rows.map(r => r.role_id);
  assert.deepEqual(roles, ['system_admin'], 'roles unchanged');
  const denies = (
    await e.db.query<{action: string}>(
      "SELECT action FROM audit_log WHERE resource_id=$1 AND outcome='deny' ORDER BY seq",
      [id],
    )
  ).rows.map(r => r.action);
  assert.deepEqual(denies, ['user.enable', 'user.roles', 'auth.mfa.reset']);
}

/** Another account is still turned off and on by an administrator. */
async function assertOtherAccountsTurnOffAndOn(e: Env, admin: Jar) {
  const users = (await e.call(admin, 'GET', '/api/admin/users'))
    .json as AdminUser[];
  const rev = users.find(u => u.email === 'reviewer2@demo.example')!;
  for (const [path, reason] of [
    ['disable', 'on leave'],
    ['enable', 'back from leave'],
  ])
    assert.equal(
      (
        await e.call(admin, 'POST', `/api/admin/users/${rev.id}/${path}`, {
          reason,
        })
      ).status,
      200,
      path,
    );
}

test('the admin routes cannot turn the break-glass account on, change its roles or reset its sign-in; turning it off ends its use at once; each step is logged (F2, CWE-863; NIST 800-53 AC-2(3), AC-14)', async () => {
  const e = await apiEnv(withBG);
  const admin = await e.signin('admin@demo.example');
  const {id, statusOf} = await provisionBreakGlass(e, admin);
  await assertAdminRoutesRefuse(e, admin, id);
  assert.equal(await statusOf(), 'disabled', 'still turned off');
  const rqId = await turnOnBreakGlass(e, admin);
  assert.equal(await statusOf(), 'active');
  // Emergency stop: one administrator turns it off from the account list, with no approvers.
  const off = await e.call(admin, 'POST', `/api/admin/users/${id}/disable`, {
    reason: 'outage over',
  });
  assert.equal(off.status, 200, JSON.stringify(off.json));
  assert.equal(await statusOf(), 'disabled', 'turned off at once');
  const req = await e.db.query<{status: string}>(
    'SELECT status FROM break_glass_requests WHERE id=$1',
    [rqId],
  );
  assert.equal(req.rows[0].status, 'closed', 'its use has ended');
  assert.deepEqual(await closeRows(e), [{id: rqId, reason: 'outage over'}]);
  await assertOtherAccountsTurnOffAndOn(e, admin);
});

test('turning an account off needs a reason, and the message says what to enter; a stop with no open request names the account (PR #89 second review, item 1; NIST 800-53 AC-2, AU-3)', async () => {
  const e = await apiEnv(withBG);
  const admin = await e.signin('admin@demo.example');
  const {id, statusOf} = await provisionBreakGlass(e, admin);
  await turnOnBreakGlass(e, admin);
  for (const body of [undefined, {}, {reason: ' x '}]) {
    const r = await e.call(
      admin,
      'POST',
      `/api/admin/users/${id}/disable`,
      body,
    );
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.match(
      (r.json as {message: string}).message,
      /Enter why you are turning off this account, in 3 to 500 characters\./,
    );
  }
  assert.equal(await statusOf(), 'active', 'no reason, no change');
  assert.deepEqual(await closeRows(e), []);
  // The request is over; a second stop has no request to name, so its row names the account.
  const say = async (reason: string) =>
    (await e.call(admin, 'POST', `/api/admin/users/${id}/disable`, {reason}))
      .status;
  assert.equal(await say('outage over'), 200);
  assert.equal(await say('checking it stays off'), 200);
  assert.deepEqual((await closeRows(e)).at(-1), {
    id,
    reason: 'checking it stays off',
  });
});

test('a break-glass stop changes the account, its request, its sessions and the log together, or none of them (PR #89 second review, item 1; third review, item 4)', async () => {
  const e = await apiEnv(withBG);
  const admin = await e.signin('admin@demo.example');
  const {statusOf, id} = await provisionBreakGlass(e, admin);
  const rqId = await turnOnBreakGlass(e, admin);
  const signedIn = await e.call({}, 'POST', '/api/auth/login', {
    email: BG,
    password: BG_PASSWORD,
  });
  assert.equal(signedIn.status, 200, JSON.stringify(signedIn.json));
  const openSessions = async () =>
    (
      await e.db.query<{n: number}>(
        'SELECT count(*)::int AS n FROM sessions WHERE user_id=$1 AND revoked_at IS NULL',
        [id],
      )
    ).rows[0].n;
  const before = await openSessions();
  assert.ok(before > 0, 'the account has a session to keep');
  // Make the audit write fail inside the stop, after the account, request and session rows have changed.
  // The embedded file database is reused by the next test, so the trigger is dropped in finally, while the
  // database is still open: the shared afterEach (test/support.ts) closes a Postgres copy before t.after runs.
  await e.db.exec(`
    CREATE FUNCTION test_refuse_close() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.action = 'breakglass.close' THEN RAISE EXCEPTION 'test: audit write failed'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER test_refuse_close BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION test_refuse_close();`);
  try {
    const off = await e.call(admin, 'POST', `/api/admin/users/${id}/disable`, {
      reason: 'outage over',
    });
    assert.equal(off.status, 500);
    assert.equal(await statusOf(), 'active', 'the account is unchanged');
    assert.equal(await openSessions(), before, 'its sessions are unchanged');
    const req = await e.db.query<{status: string}>(
      'SELECT status FROM break_glass_requests WHERE id=$1',
      [rqId],
    );
    assert.equal(req.rows[0].status, 'enabled', 'the request is unchanged');
  } finally {
    await e.db.exec(
      'DROP TRIGGER IF EXISTS test_refuse_close ON audit_log; DROP FUNCTION IF EXISTS test_refuse_close();',
    );
  }
});

/** The requester and the two approvers, as the break-glass service sees them, and a reader for a request's status and approvers. */
async function bgPeople(e: Env) {
  const as = async (email: string) => {
    const {id} = (
      await e.db.query<{id: string}>('SELECT id FROM users WHERE email=$1', [
        email,
      ])
    ).rows[0];
    return e.auth.principalOf(id, 2, new Date());
  };
  const request = async (id: string) => {
    const r = (
      await e.db.query<{status: string; approvals: string}>(
        'SELECT status, approvals FROM break_glass_requests WHERE id=$1',
        [id],
      )
    ).rows[0];
    const by = (JSON.parse(r.approvals) as {by: string}[]).map(a => a.by);
    return {status: r.status, approvers: by.sort()};
  };
  return {
    asker: await as('admin@demo.example'),
    approvers: [
      await as('director@demo.example'),
      await as('securitymgr@demo.example'),
    ],
    request,
  };
}

/** A refusal from a request that changed first: 409, and the message says to refresh the list. */
const refusedCleanly = (r: PromiseSettledResult<unknown>) => {
  assert.equal(r.status, 'rejected');
  const err = r.reason as {
    status: number;
    message: string;
  };
  assert.equal(err.status, 409, err.message);
  assert.match(err.message, /Refresh the request list/);
};

test('a close at the same moment as the second approval always leaves the account off and the request ended (PR #89 third review, item 1)', async () => {
  const e = await apiEnv(withBG);
  const {statusOf} = await provisionBreakGlass(
    e,
    await e.signin('admin@demo.example'),
  );
  const {asker, approvers, request} = await bgPeople(e);
  const [first, second] = approvers;
  for (const closeFirst of [false, true]) {
    const {id} = await e.bg.request(asker, REQUEST_REASON);
    await e.bg.approve(first, id);
    const steps = [() => e.bg.approve(second, id), () => e.bg.close(first, id)];
    if (closeFirst) steps.reverse();
    const [a, b] = await Promise.allSettled(steps.map(f => f()));
    const [approved, closed] = closeFirst ? [b, a] : [a, b];
    assert.equal(closed.status, 'fulfilled', String(closeFirst));
    assert.equal(await statusOf(), 'disabled', 'the account ends off');
    const {status} = await request(id);
    if (approved.status === 'fulfilled') assert.equal(status, 'closed');
    else {
      refusedCleanly(approved);
      assert.equal(status, 'cancelled');
    }
  }
});

test('two first approvals at the same moment both count, so the account turns on (PR #89 third review, item 1)', async () => {
  const e = await apiEnv(withBG);
  const {statusOf} = await provisionBreakGlass(
    e,
    await e.signin('admin@demo.example'),
  );
  const {asker, approvers, request} = await bgPeople(e);
  const {id} = await e.bg.request(asker, REQUEST_REASON);
  const both = await Promise.allSettled(
    approvers.map(p => e.bg.approve(p, id)),
  );
  assert.deepEqual(
    both.map(r => r.status),
    ['fulfilled', 'fulfilled'],
  );
  assert.deepEqual(await request(id), {
    status: 'enabled',
    approvers: approvers.map(p => p.id).sort(),
  });
  assert.equal(await statusOf(), 'active');
});

test('account messages say what to do next, in positive words (docs/COPY_STANDARD.md, Errors)', async () => {
  const e = await apiEnv();
  const admin = await e.signin('admin@demo.example');
  const rev = await e.signin('reviewer1@demo.example');
  const adminId = (
    await e.db.query<{id: string}>('SELECT id FROM users WHERE email=$1', [
      'admin@demo.example',
    ])
  ).rows[0].id;
  const said = async (
    who: typeof admin,
    path: string,
    body?: object,
  ): Promise<string> =>
    ((await e.call(who, 'POST', path, body)).json as {message: string}).message;
  const messages = [
    await said(admin, `/api/admin/users/${adminId}/disable`),
    await said(admin, `/api/admin/users/${adminId}/enable`, {reason: 'back'}),
    await said(admin, '/api/admin/users/no-such-id/disable', {reason: 'left'}),
    await said(admin, '/api/admin/users/no-such-id/api-key'),
    await said(rev, `/api/admin/users/${adminId}/disable`),
  ];
  assert.match(messages[0], /^Ask another administrator to turn off/);
  assert.match(messages[1], /^Ask another administrator to turn your account/);
  assert.match(messages[2], /Refresh the account list and try again\.$/);
  assert.match(messages[3], /^Choose a service account\./);
  assert.match(messages[4], /Ask one to make this change\.$/);
  for (const m of messages) assert.doesNotMatch(m, /cannot|not found/i, m);
});

test('security events go to the collector without case content; a collector outage loses nothing', async () => {
  const e = await apiEnv();
  const seen: string[] = [];
  let up = false;
  const fetchFn = (async (_u: string, init?: RequestInit) => {
    if (!up) return {ok: false, status: 503};
    seen.push(init!.body as string);
    return {ok: true, status: 200};
  }) as unknown as typeof fetch;
  await assert.rejects(
    async () =>
      startSecurityExport(e.audit, {
        url: 'http://insecure.example',
        fetchFn,
        outboundHosts: ['insecure.example'],
      }),
    /https/,
  );
  const stop = startSecurityExport(e.audit, {
    url: 'https://collector.example/in',
    intervalMs: 20,
    fetchFn,
    outboundHosts: ['collector.example'],
  });
  await e.audit.append({
    actorId: null,
    action: 'auth.login',
    resourceType: 'user',
    outcome: 'failure',
    detail: {clientName: 'Maria Secret', amount: 999},
  });
  await e.audit.append({
    actorId: null,
    action: 'case.view',
    resourceType: 'case',
    outcome: 'success',
    detail: {x: 1},
  });
  await new Promise(r => setTimeout(r, 120));
  assert.equal(seen.length, 0, 'collector down: nothing delivered yet');
  up = true;
  await new Promise(r => setTimeout(r, 120));
  stop();
  const all = seen.join('\n');
  assert.match(all, /auth\.login/);
  // Look for the detail's name and field, not the bare number: a timestamp such as 13:46:05.999Z also holds 999.
  assert.doesNotMatch(all, /Maria Secret|"amount"/, 'detail never leaves');
  assert.doesNotMatch(
    all,
    /case\.view/,
    'ordinary reads are not security events',
  );
});

// ---------- SEC-101(c): a privileged role given by hand waits for a second administrator (NIST 800-53 AC-2, AC-5) ----------

/** The admin routes' replies these tests read. */
interface Reply {
  id: string;
  roleGrant?: {id: string; roles: string[]};
  ok?: boolean;
  status?: string;
  error?: string;
  message: string;
  authenticated?: boolean;
}
/** The detail of a role_grant or user.create audit row. */
interface GrantDetail {
  request?: string;
  roles?: string[];
  decision?: string;
  reason?: string;
}
interface RoleGrantRow {
  id: string;
  userId: string;
  roles: string[];
  requestedBy: string;
}
/** The demo agency with a second administrator, signed in with a fresh passkey, and helpers to read accounts, requests and the audit log. */
async function twoAdmins(mut?: (c: AgencyConfig) => void) {
  const e = await apiEnv(mut);
  // The administrator role comes from the settings: the privileged role that holds user:admin.
  const adminRole = e.cfg.accountManagement.privilegedRoles.find(r =>
    e.cfg.roles[r].permissions.includes('user:admin'),
  )!;
  const admin2Id = await e.auth.createUser({
    email: 'admin2@demo.example',
    name: 'Second Admin',
    password: DEMO_PASSWORD,
    roles: [adminRole],
    provisionedBy: 'seed',
  });
  const admin = await e.signin('admin@demo.example');
  const admin2 = await e.signin('admin2@demo.example');
  const idOf = async (email: string) =>
    (
      await e.db.query<{id: string}>('SELECT id FROM users WHERE email=$1', [
        email,
      ])
    ).rows[0].id;
  const rolesOf = async (id: string) =>
    (
      await e.db.query<{role_id: string}>(
        'SELECT role_id FROM user_roles WHERE user_id=$1 ORDER BY role_id',
        [id],
      )
    ).rows.map(r => r.role_id);
  const grantRows = async (id: string) =>
    (
      await e.db.query<{
        status: string;
        decided_by: string | null;
        reason: string | null;
        roles: string;
      }>(
        'SELECT status, decided_by, reason, roles FROM role_grant_requests WHERE id=$1',
        [id],
      )
    ).rows;
  const audits = async (action: string, outcome?: string) =>
    (
      await e.db.query<{actor_id: string; resource_id: string; detail: string}>(
        'SELECT actor_id, resource_id, detail FROM audit_log WHERE action=$1 AND ($2::text IS NULL OR outcome=$2) ORDER BY seq',
        [action, outcome ?? null],
      )
    ).rows.map(r => ({...r, detail: JSON.parse(r.detail) as GrantDetail}));
  const send = async (
    who: typeof admin,
    method: string,
    url: string,
    body?: object,
  ) => {
    const r = await e.call(who, method, url, body);
    return {status: r.status, json: r.json as Reply};
  };
  const grants = async (who: typeof admin) => {
    const r = await e.call(who, 'GET', '/api/admin/role-grants');
    return {status: r.status, json: r.json as RoleGrantRow[]};
  };
  const decide = (who: typeof admin, id: string, body?: object) =>
    send(who, 'POST', `/api/admin/role-grants/${id}/decide`, body);
  return {
    e,
    adminRole,
    admin,
    admin2,
    adminId: await idOf('admin@demo.example'),
    admin2Id,
    idOf,
    rolesOf,
    grantRows,
    audits,
    send,
    grants,
    decide,
  };
}

test('an administrator who makes an account with a privileged role gets the account without it and one request for a second administrator (SEC-101(c))', async () => {
  const w = await twoAdmins();
  const made = await w.send(w.admin, 'POST', '/api/admin/users', {
    email: 'newadmin@demo.example',
    name: 'New Admin',
    password: 'Long-Enough-Passphrase-2026!',
    roles: [w.adminRole],
  });
  assert.equal(made.status, 200);
  assert.deepEqual(made.json.roleGrant!.roles, [w.adminRole]);
  assert.deepEqual(await w.rolesOf(made.json.id), [], 'no role applies yet');
  const list = await w.grants(w.admin2);
  assert.equal(list.status, 200);
  const pending = list.json;
  assert.equal(pending.length, 1);
  assert.equal(pending[0].id, made.json.roleGrant!.id);
  assert.equal(pending[0].userId, made.json.id);
  assert.equal(pending[0].requestedBy, w.adminId);
  assert.deepEqual(pending[0].roles, [w.adminRole]);
  assert.equal(
    (await w.grants(await w.e.signin('reviewer1@demo.example'))).status,
    403,
    'only an administrator sees role requests',
  );
  const asked = await w.audits('role_grant.request');
  assert.equal(asked.length, 1);
  assert.equal(asked[0].actor_id, w.adminId);
  assert.equal(asked[0].resource_id, made.json.id);
  assert.deepEqual(asked[0].detail.roles, [w.adminRole]);
  const created = await w.audits('user.create');
  assert.deepEqual(created.at(-1)!.detail.roles, []);
  assert.equal((await w.e.audit.verify()).ok, true);
});

test('the administrator who asked for a privileged role cannot decide it, and a stale second factor is refused; each refusal is logged (SEC-101(c))', async () => {
  const w = await twoAdmins();
  const made = await w.send(w.admin, 'POST', '/api/admin/users', {
    email: 'newadmin@demo.example',
    name: 'New Admin',
    password: 'Long-Enough-Passphrase-2026!',
    roles: [w.adminRole],
  });
  const gid = made.json.roleGrant!.id;
  const own = await w.decide(w.admin, gid, {
    decision: 'approve',
    reason: 'I need a second account',
  });
  assert.equal(own.status, 403);
  assert.equal(own.json.error, 'own_request');
  assert.match(own.json.message, /another administrator must decide/);
  const stale = await w.e.auth.principalOf(
    w.admin2Id,
    2,
    new Date(Date.now() - (w.e.cfg.auth.mfa.stepUpMinutes + 1) * 60_000),
  );
  await assert.rejects(
    () => w.e.auth.decideRoleGrant(stale, gid, 'approve', 'Looks right'),
    (e: {code?: string; status?: number}) =>
      e.code === 'step_up_required' && e.status === 401,
  );
  const denied = await w.audits('role_grant.decide', 'deny');
  assert.deepEqual(
    denied.map(d => [d.actor_id, d.detail.reason]),
    [
      [w.adminId, 'own request'],
      [w.admin2Id, 'step-up needed'],
    ],
  );
  assert.equal((await w.grantRows(gid))[0].status, 'pending');
  assert.deepEqual(await w.rolesOf(made.json.id), []);
});

test('the person a privileged role is for cannot decide it, even as an administrator; the setting lists which roles are privileged (SEC-101(c))', async () => {
  // A jurisdiction may list more privileged roles; here policy staff is one.
  const w = await twoAdmins(c => {
    c.accountManagement.privilegedRoles.push('policy_staff');
  });
  const r = await w.send(
    w.admin,
    'POST',
    `/api/admin/users/${w.admin2Id}/roles`,
    {roles: [w.adminRole, 'policy_staff']},
  );
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.roleGrant!.roles, ['policy_staff']);
  assert.deepEqual(await w.rolesOf(w.admin2Id), [w.adminRole]);
  const self = await w.decide(w.admin2, r.json.roleGrant!.id, {
    decision: 'approve',
    reason: 'It is for me',
  });
  assert.equal(self.status, 403);
  assert.equal(self.json.error, 'self');
  const denied = await w.audits('role_grant.decide', 'deny');
  assert.equal(denied.length, 1);
  assert.equal(denied[0].detail.reason, 'own account');
  assert.deepEqual(await w.rolesOf(w.admin2Id), [w.adminRole]);
});

test("a second administrator with a fresh second factor approves: the roles apply, the person's sessions end, and the request and decision are logged (SEC-101(c))", async () => {
  const w = await twoAdmins();
  const pid = await w.idOf('policy@demo.example');
  const before = await w.rolesOf(pid);
  const sess = await w.e.signin('policy@demo.example');
  const r = await w.send(w.admin, 'POST', `/api/admin/users/${pid}/roles`, {
    roles: [...before, w.adminRole],
  });
  assert.equal(r.status, 200);
  const gid = r.json.roleGrant!.id;
  assert.deepEqual(await w.rolesOf(pid), before, 'current roles kept');
  assert.equal(
    (await w.send(sess, 'GET', '/api/auth/me')).json.authenticated,
    true,
    'nothing changed yet, so the session stays',
  );
  const missing = await w.decide(w.admin2, gid, {decision: 'approve'});
  assert.equal(missing.status, 400);
  assert.match(missing.json.message, /^Enter why you are approving/);
  const ok = await w.decide(w.admin2, gid, {
    decision: 'approve',
    reason: 'Covers system administration while the team is short',
  });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.json, {
    ok: true,
    status: 'approved',
    roles: [w.adminRole],
  });
  assert.deepEqual(await w.rolesOf(pid), [...before, w.adminRole].sort());
  assert.equal(
    (await w.send(sess, 'GET', '/api/auth/me')).json.authenticated,
    false,
    'a role change forces sign-in again',
  );
  const [row] = await w.grantRows(gid);
  assert.equal(row.status, 'approved');
  assert.equal(row.decided_by, w.admin2Id);
  const logged = [
    ...(await w.audits('role_grant.request', 'success')),
    ...(await w.audits('role_grant.decide', 'success')),
  ].filter(a => a.detail.request === gid);
  assert.equal(logged.length, 2);
  assert.equal(logged[1].actor_id, w.admin2Id);
  assert.equal(logged[1].detail.decision, 'approve');
  assert.match(logged[1].detail.reason ?? '', /team is short/);
  const again = await w.decide(w.admin2, gid, {
    decision: 'refuse',
    reason: 'Changed my mind',
  });
  assert.equal(again.status, 409, 'a decided request stays decided');
  assert.equal((await w.grants(w.admin2)).json.length, 0);
  assert.equal((await w.e.audit.verify()).ok, true);
});

test('a second administrator refuses: the roles do not apply, and the request keeps the refusal and its reason (SEC-101(c))', async () => {
  const w = await twoAdmins();
  const made = await w.send(w.admin, 'POST', '/api/admin/users', {
    email: 'newadmin@demo.example',
    name: 'New Admin',
    password: 'Long-Enough-Passphrase-2026!',
    roles: [w.adminRole],
  });
  const gid = made.json.roleGrant!.id;
  const no = await w.decide(w.admin2, gid, {
    decision: 'refuse',
    reason: 'The unit already has two administrators',
  });
  assert.equal(no.status, 200);
  assert.equal(no.json.status, 'refused');
  assert.deepEqual(await w.rolesOf(made.json.id), []);
  const [row] = await w.grantRows(gid);
  assert.equal(row.status, 'refused');
  assert.equal(row.decided_by, w.admin2Id);
  assert.equal(row.reason, 'The unit already has two administrators');
  const decided = await w.audits('role_grant.decide', 'success');
  assert.equal(decided.length, 1);
  assert.equal(decided[0].detail.decision, 'refuse');
  assert.equal(decided[0].detail.reason, row.reason);
});

test('a role that is not privileged applies at once when an administrator makes an account, as before (SEC-101(c))', async () => {
  const w = await twoAdmins();
  const role = Object.keys(w.e.cfg.roles).find(
    r =>
      w.e.cfg.roles[r].kind === 'human' &&
      !w.e.cfg.accountManagement.privilegedRoles.includes(r) &&
      !w.e.cfg.roles[r].staffScoped,
  )!;
  const made = await w.send(w.admin, 'POST', '/api/admin/users', {
    email: 'newstaff@demo.example',
    name: 'New Staff',
    password: 'Long-Enough-Passphrase-2026!',
    roles: [role],
  });
  assert.equal(made.status, 200);
  assert.equal(made.json.roleGrant, undefined);
  assert.deepEqual(await w.rolesOf(made.json.id), [role]);
  assert.equal((await w.audits('role_grant.request')).length, 0);
});

/** Asks for the administrator role for the policy staff member, keeping their role, and returns the person and the request. */
async function askAdminRoleForPolicy(w: Awaited<ReturnType<typeof twoAdmins>>) {
  const pid = await w.idOf('policy@demo.example');
  const before = await w.rolesOf(pid);
  const r = await w.send(w.admin, 'POST', `/api/admin/users/${pid}/roles`, {
    roles: [...before, w.adminRole],
  });
  assert.equal(r.status, 200);
  return {pid, before, gid: r.json.roleGrant!.id};
}

test('a role that conflicts, given between the request and the approval, refuses the approval with 400 and a deny row; the request still waits (SEC-101(c))', async () => {
  const w = await twoAdmins();
  const {pid, gid} = await askAdminRoleForPolicy(w);
  // Another path (here the database itself) gives a role kept apart from the administrator role.
  const kept = w.e.cfg.roleExclusions.find(([a]) => a === w.adminRole)![1];
  await w.e.db.query(
    'INSERT INTO user_roles (user_id, role_id, granted_by) VALUES ($1,$2,NULL)',
    [pid, kept],
  );
  const roles = await w.rolesOf(pid);
  const r = await w.decide(w.admin2, gid, {
    decision: 'approve',
    reason: 'Covers system administration',
  });
  assert.equal(r.status, 400);
  assert.equal(r.json.error, 'role_conflict');
  assert.equal((await w.grantRows(gid))[0].status, 'pending');
  assert.deepEqual(await w.rolesOf(pid), roles);
  const denied = await w.audits('role_grant.decide', 'deny');
  assert.deepEqual(
    denied.map(d => [d.detail.request, d.detail.reason]),
    [[gid, 'role_conflict']],
  );
});

test("a request in another agency's rows is not listed, and deciding it gives 404 with a deny row (SEC-101(c))", async () => {
  const w = await twoAdmins();
  const pid = await w.idOf('policy@demo.example');
  await w.e.db.query(
    "INSERT INTO role_grant_requests (id, agency_id, user_id, roles, requested_by) VALUES ('g-other', 'other-agency', $1, $2, $3)",
    [pid, JSON.stringify([w.adminRole]), w.adminId],
  );
  assert.deepEqual((await w.grants(w.admin2)).json, []);
  const r = await w.decide(w.admin2, 'g-other', {
    decision: 'approve',
    reason: 'Looks right',
  });
  assert.equal(r.status, 404);
  assert.match(r.json.message, /Refresh the list of role requests/);
  const denied = await w.audits('role_grant.decide', 'deny');
  assert.deepEqual(
    denied.map(d => [d.detail.request, d.detail.reason]),
    [['g-other', 'not_found']],
  );
  assert.deepEqual(await w.rolesOf(pid), ['policy_staff']);
});

test('a person without the administrator permission who tries to decide gets 403 and a deny row (SEC-101(c))', async () => {
  const w = await twoAdmins();
  const {gid} = await askAdminRoleForPolicy(w);
  const rev = await w.e.signin('reviewer1@demo.example');
  const r = await w.decide(rev, gid, {decision: 'approve', reason: 'Fine'});
  assert.equal(r.status, 403);
  assert.equal(
    (await w.audits('role_grant.decide', 'deny')).length,
    1,
    'the refusal is logged',
  );
  assert.equal((await w.grantRows(gid))[0].status, 'pending');
});

test('the decision reason is 3 to 500 characters after trimming: 2, "  ab  " and 501 are refused, 3 and 500 are kept (SEC-101(c))', async () => {
  const w = await twoAdmins();
  const {gid} = await askAdminRoleForPolicy(w);
  for (const reason of ['ab', '  ab  ', 'x'.repeat(501)]) {
    const r = await w.decide(w.admin2, gid, {decision: 'refuse', reason});
    assert.equal(r.status, 400, JSON.stringify(reason));
    assert.match(r.json.message, /in 3 to 500 characters\.$/);
  }
  assert.equal((await w.grantRows(gid))[0].status, 'pending');
  const ok3 = await w.decide(w.admin2, gid, {
    decision: 'refuse',
    reason: 'abc',
  });
  assert.equal(ok3.status, 200);
  assert.equal((await w.grantRows(gid))[0].reason, 'abc');
  const second = await askAdminRoleForPolicy(w);
  const long = 'y'.repeat(500);
  const ok500 = await w.decide(w.admin2, second.gid, {
    decision: 'refuse',
    reason: long,
  });
  assert.equal(ok500.status, 200);
  assert.equal((await w.grantRows(second.gid))[0].reason, long);
});

test('a role change that removes one role and adds a privileged one removes it now and ends the sessions, while the privileged role waits (SEC-101(c))', async () => {
  const w = await twoAdmins();
  const pid = await w.idOf('policy@demo.example');
  const [keep] = await w.rolesOf(pid);
  // Give a second role that fits with both, then take it away while asking for the administrator role.
  const second = Object.keys(w.e.cfg.roles).find(
    r =>
      r !== keep &&
      w.e.cfg.roles[r].kind === 'human' &&
      !w.e.cfg.roles[r].staffScoped &&
      !w.e.cfg.accountManagement.privilegedRoles.includes(r) &&
      w.e.auth.policy.rolesAreCompatible([keep, r, w.adminRole]) === null,
  )!;
  assert.equal(
    (
      await w.send(w.admin, 'POST', `/api/admin/users/${pid}/roles`, {
        roles: [keep, second],
      })
    ).status,
    200,
  );
  const sess = await w.e.signin('policy@demo.example');
  const r = await w.send(w.admin, 'POST', `/api/admin/users/${pid}/roles`, {
    roles: [keep, w.adminRole],
  });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.roleGrant!.roles, [w.adminRole]);
  assert.deepEqual(await w.rolesOf(pid), [keep]);
  assert.equal(
    (await w.send(sess, 'GET', '/api/auth/me')).json.authenticated,
    false,
    'the removal ends the sessions',
  );
  assert.equal((await w.grantRows(r.json.roleGrant!.id))[0].status, 'pending');
});

test('a later role change that drops a waiting role closes its request, and approving it after is refused (SEC-101(c))', async () => {
  const w = await twoAdmins();
  const {pid, before, gid} = await askAdminRoleForPolicy(w);
  assert.equal(
    (
      await w.send(w.admin, 'POST', `/api/admin/users/${pid}/roles`, {
        roles: before,
      })
    ).status,
    200,
  );
  const [row] = await w.grantRows(gid);
  assert.equal(row.status, 'refused');
  assert.equal(row.decided_by, w.adminId);
  assert.equal(
    row.reason,
    'Closed because a later role change removed this role.',
  );
  const closed = (await w.audits('role_grant.decide', 'success')).filter(
    a => a.detail.request === gid,
  );
  assert.equal(closed.length, 1);
  assert.equal(closed[0].detail.decision, 'refuse');
  const late = await w.decide(w.admin2, gid, {
    decision: 'approve',
    reason: 'Approving the old ask',
  });
  assert.equal(late.status, 409);
  assert.deepEqual(await w.rolesOf(pid), before);
});

test('turning an account off closes its waiting requests, and an account that is off cannot get an approval (SEC-101(c))', async () => {
  const w = await twoAdmins();
  const {pid, gid} = await askAdminRoleForPolicy(w);
  assert.equal(
    (
      await w.send(w.admin, 'POST', `/api/admin/users/${pid}/disable`, {
        reason: 'Left the unit',
      })
    ).status,
    200,
  );
  const [row] = await w.grantRows(gid);
  assert.equal(row.status, 'refused');
  assert.equal(row.decided_by, w.adminId);
  assert.equal(row.reason, 'Closed because the account was turned off.');
  // A request that still waits on an account turned off some other way is refused at approval.
  const e2 = await twoAdmins();
  const asked = await askAdminRoleForPolicy(e2);
  await e2.e.db.query("UPDATE users SET status='disabled' WHERE id=$1", [
    asked.pid,
  ]);
  const r = await e2.decide(e2.admin2, asked.gid, {
    decision: 'approve',
    reason: 'Covers system administration',
  });
  assert.equal(r.status, 409);
  assert.equal(r.json.error, 'account_off');
  assert.match(r.json.message, /Turn it back on, then decide again\.$/);
  assert.equal((await e2.grantRows(asked.gid))[0].status, 'pending');
  assert.deepEqual(await e2.rolesOf(asked.pid), asked.before);
});

test('a twoPersonControl field sent to the account route is dropped, so the privileged role still waits (SEC-101(c))', async () => {
  const w = await twoAdmins();
  const made = await w.send(w.admin, 'POST', '/api/admin/users', {
    email: 'sneaky@demo.example',
    name: 'Sneaky Admin',
    password: 'Long-Enough-Passphrase-2026!',
    roles: [w.adminRole],
    twoPersonControl: true,
  });
  assert.equal(made.status, 200);
  assert.deepEqual(made.json.roleGrant!.roles, [w.adminRole]);
  assert.deepEqual(await w.rolesOf(made.json.id), []);
});

test('two administrators approving the same request at the same moment: one succeeds, the other gets 409, and the roles and the decision are written once (SEC-101(c))', async () => {
  const w = await twoAdmins();
  await w.e.auth.createUser({
    email: 'admin3@demo.example',
    name: 'Third Admin',
    password: DEMO_PASSWORD,
    roles: [w.adminRole],
    provisionedBy: 'seed',
  });
  const admin3 = await w.e.signin('admin3@demo.example');
  const {pid, before, gid} = await askAdminRoleForPolicy(w);
  const body = {decision: 'approve', reason: 'Covers system administration'};
  const both = await Promise.all([
    w.decide(w.admin2, gid, body),
    w.decide(admin3, gid, body),
  ]);
  assert.deepEqual(both.map(r => r.status).sort(), [200, 409]);
  assert.deepEqual(await w.rolesOf(pid), [...before, w.adminRole].sort());
  const added = (await w.audits('user.roles', 'success')).filter(
    a => a.resource_id === pid && a.detail.roles?.includes(w.adminRole),
  );
  assert.equal(added.length, 1, 'the roles are written once');
  const decided = (await w.audits('role_grant.decide', 'success')).filter(
    a => a.detail.request === gid,
  );
  assert.equal(decided.length, 1);
  assert.equal((await w.grantRows(gid))[0].status, 'approved');
});
