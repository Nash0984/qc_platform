// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Application tests for Delaware's account and security rules: disabling an account needs a reason and ends its sessions, the access report matches the user table, role changes are logged, break-glass needs two other people and approvals or a close at the same moment take turns, security events leave without case content, and a masked test copy has no real names.
 * @module delaware.access.test
 * @see DE-6.6; DE-6.9; DE-7.4; DE-7.7; DE-8.3
 * @remarks
 * Data handled: synthetic test data only; checks that security events omit case content and that the masked copy has no real names, case numbers or addresses.
 * Access: enforced by the application under test; the tests run as administrator and supervisor roles.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiEnv} from './support.js';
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
const BG_PASSWORD = 'Correct-Horse-Battery-Staple-42!';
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
