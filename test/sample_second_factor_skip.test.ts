// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests auth.sampleSignInsSkipSecondFactor and the sample list the sign-in page shows with it: the settings check refuses it outside a training deployment with demo sign-in and listed sample sign-ins; the sign-in code ignores it outside training, for an email that is not a public sample sign-in, for a sample account with extra roles, a privileged role, the break-glass account or a second factor already set up, and for the QC director, whose entry keeps the passkey rule; the other sample sign-ins reach a full session at assurance level 1; the audit log gets auth.sample_second_factor_skipped; step-up and human gates still refuse the session; a password that must change and a lock act as before.
 * @module sample_second_factor_skip.test
 * @see docs/TRAINING_ENVIRONMENT.md, "Public sandbox with sample cases"
 * @remarks
 * Data handled: invented sample accounts at example.invalid and one invented outside email; the public demo password. No real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiEnv} from './support.js';
import {loadStateConfig, validateInvariants} from '../server/config.js';
import type {AgencyConfig} from '../server/config.js';
import {createTestActor} from './actor_fixture.js';
import {
  isSkippedSampleSession,
  DEMO_PASSWORD,
  DEMO_SIGN_INS,
  sampleSecondFactorSkip,
  type SkipAccount,
} from '../server/domain/sample_sign_ins.js';

const SETTING = 'auth.sampleSignInsSkipSecondFactor';
const on = (c: AgencyConfig) => {
  c.environment = 'training';
  c.auth.localSignIn = 'demo';
  c.auth.showSampleSignIns = true;
  c.auth.sampleSignInsSkipSecondFactor = true;
};
const entry = (role: string) => {
  const e = DEMO_SIGN_INS.find(s => s.roles[0] === role);
  assert.ok(e, role);
  return e;
};
/** One sample account with its public password, made as the sample loader makes it. */
async function sample(
  e: Awaited<ReturnType<typeof apiEnv>>,
  role: string,
  roles: string[] = [role],
) {
  const s = entry(role);
  const a = await createTestActor(e, {
    email: s.email,
    name: s.name,
    roles,
    password: DEMO_PASSWORD,
  });
  // A privileged role waits for approval, which leaves the account off; the loader turns it on, so the test does too.
  await e.db.query("UPDATE users SET status='active' WHERE id=$1", [a.id]);
  return a;
}
/** The parts of a reply these tests read. */
interface Reply {
  stage?: string;
  csrf?: string;
  error?: string;
  mustChangePassword?: boolean;
}
type Env = Awaited<ReturnType<typeof apiEnv>>;
const call = async (
  e: Env,
  jar: {cookie?: string; csrf?: string},
  method: string,
  url: string,
  body?: unknown,
) => {
  const r = await e.call(jar, method, url, body);
  return {status: r.status, json: r.json as Reply};
};
const login = (
  e: Awaited<ReturnType<typeof apiEnv>>,
  email: string,
  password = DEMO_PASSWORD,
) => call(e, {}, 'POST', '/api/auth/login', {email, password});
const skippedRows = async (e: Awaited<ReturnType<typeof apiEnv>>) =>
  (
    await e.db.query<{detail: string; outcome: string}>(
      "SELECT detail, outcome FROM audit_log WHERE action='auth.sample_second_factor_skipped'",
    )
  ).rows.map(r => ({
    outcome: r.outcome,
    detail: JSON.parse(r.detail) as Record<string, unknown>,
  }));

test('config: the setting is on for the training agency only, and refused outside training with demo sign-in and the sample list', () => {
  // The public sandbox runs the training agency; its visitors have no passkey to register.
  assert.equal(
    loadStateConfig('training').auth.sampleSignInsSkipSecondFactor,
    true,
  );
  for (const state of ['demo', 'de', 'dev-keycloak'])
    assert.equal(
      loadStateConfig(state).auth.sampleSignInsSkipSecondFactor,
      false,
      state,
    );
  const ok = loadStateConfig('training');
  on(ok);
  const mentions = (c: AgencyConfig) =>
    validateInvariants(c).filter(m => m.includes(SETTING));
  assert.deepEqual(mentions(ok), []);
  for (const [name, change] of [
    ['production', (c: AgencyConfig) => (c.environment = 'production')],
    ['test', (c: AgencyConfig) => (c.environment = 'test')],
    [
      'no demo sign-in',
      (c: AgencyConfig) => (c.auth.localSignIn = 'break_glass_only'),
    ],
    ['no sample list', (c: AgencyConfig) => (c.auth.showSampleSignIns = false)],
  ] as const) {
    const c = structuredClone(ok);
    change(c);
    const m = mentions(c);
    assert.equal(m.length, 1, name);
    assert.match(m[0], /training deployment/);
  }
});

test('every public sample sign-in states skipsSecondFactor, and only the QC director keeps the passkey rule', () => {
  for (const s of DEMO_SIGN_INS)
    assert.equal(typeof s.skipsSecondFactor, 'boolean', s.email);
  assert.deepEqual(
    DEMO_SIGN_INS.filter(s => !s.skipsSecondFactor).map(s => s.roles[0]),
    ['qc_director'],
  );
});

test('with the setting on in training: the QC director still enrolls, the other three sample sign-ins reach a full session', async () => {
  // The director is also a privileged role by default, which would refuse it on its own. Taking it off that list leaves the entry's flag as the only reason.
  const e = await apiEnv(c => {
    on(c);
    c.accountManagement.privilegedRoles =
      c.accountManagement.privilegedRoles.filter(r => r !== 'qc_director');
  });
  for (const role of [
    'qc_supervisor',
    'qc_director',
    'qc_reviewer',
    'policy_staff',
  ])
    await sample(e, role);
  const stages: Record<string, string | undefined> = {};
  for (const s of DEMO_SIGN_INS)
    stages[s.roles[0]] = (await login(e, s.email)).json.stage;
  assert.deepEqual(stages, {
    qc_supervisor: 'full',
    qc_director: 'enroll',
    qc_reviewer: 'full',
    policy_staff: 'full',
  });
  assert.equal((await skippedRows(e)).length, 3);
});

test('with the shipped privileged roles the QC director also enrolls', async () => {
  const e = await apiEnv(on);
  const a = await sample(e, 'qc_director');
  assert.equal((await login(e, a.email)).json.stage, 'enroll');
  assert.equal((await skippedRows(e)).length, 0);
});

test('a skipped sign-in reaches the app, writes the audit entry beside auth.password with next full, and the session has no second-factor time', async () => {
  const e = await apiEnv(on);
  const a = await sample(e, 'qc_reviewer');
  const jar: {cookie?: string; csrf?: string} = {};
  const r = await call(e, jar, 'POST', '/api/auth/login', {
    email: a.email,
    password: DEMO_PASSWORD,
  });
  assert.equal(r.status, 200);
  assert.equal(r.json.stage, 'full');
  assert.equal((await call(e, jar, 'GET', '/api/auth/me')).json.stage, 'full');
  const rows = await skippedRows(e);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].outcome, 'success');
  assert.equal(rows[0].detail.setting, SETTING);
  assert.equal(rows[0].detail.account, a.email);
  assert.match(String(rows[0].detail.reason), /sample sign-in/);
  const pw = await e.db.query<{detail: string}>(
    "SELECT detail FROM audit_log WHERE action='auth.password' AND outcome='success'",
  );
  assert.deepEqual(
    pw.rows.map(x => (JSON.parse(x.detail) as {next: string}).next),
    ['full'],
  );
  const s = await e.db.query<{stage: string; aal: number; mfa_at: Date | null}>(
    'SELECT stage, aal, mfa_at FROM sessions WHERE user_id=$1',
    [a.id],
  );
  assert.deepEqual(
    s.rows.map(x => [x.stage, x.aal, x.mfa_at]),
    [['full', 1, null]],
  );
});

test('step-up: a skipped session cannot add a passkey, has no fresh step-up, and cannot decide a gate that asks for one', async () => {
  const e = await apiEnv(on);
  const a = await sample(e, 'qc_reviewer');
  const jar: {cookie?: string; csrf?: string} = {};
  const r = await call(e, jar, 'POST', '/api/auth/login', {
    email: a.email,
    password: DEMO_PASSWORD,
  });
  jar.csrf = r.json.csrf;
  assert.equal(r.json.stage, 'full');
  // Adding a method needs a second factor within auth.mfa.stepUpMinutes.
  const add = await call(
    e,
    jar,
    'POST',
    '/api/auth/webauthn/register/options',
    {},
  );
  assert.equal(add.status, 401);
  assert.equal(add.json.error, 'step_up_required');
  // The principal of that session fails the step-up rule and a step-up gate (HG-14) even when the role fits.
  const row = (
    await e.db.query<{aal: number; mfa_at: Date | null}>(
      'SELECT aal, mfa_at FROM sessions WHERE user_id=$1',
      [a.id],
    )
  ).rows[0];
  const p = await e.auth.principalOf(a.id, row.aal, row.mfa_at);
  assert.equal(e.auth.policy.hasFreshStepUp(p), false);
  const gate = e.cfg.humanGates.find(g => g.stepUp);
  assert.ok(gate);
  const asHolder = {...p, roles: [gate.requiredRole]};
  const d = e.auth.policy.canDecide(asHolder, gate.id);
  assert.equal(d.allow, false);
});

test('the setting off: the same account lands on enroll and no skip entry is written', async () => {
  const e = await apiEnv(c => {
    on(c);
    c.auth.sampleSignInsSkipSecondFactor = false;
  });
  const a = await sample(e, 'qc_reviewer');
  assert.equal((await login(e, a.email)).json.stage, 'enroll');
  assert.equal((await skippedRows(e)).length, 0);
});

test('the sign-in code ignores the setting outside training, even when the settings check is bypassed', async () => {
  for (const environment of ['test', 'production'] as const) {
    const e = await apiEnv(c => {
      on(c);
      c.environment = environment;
    });
    const a = await sample(e, 'qc_reviewer');
    assert.equal((await login(e, a.email)).json.stage, 'enroll', environment);
    assert.equal((await skippedRows(e)).length, 0);
  }
});

test('an outside account never skips, even with a sample-looking name', async () => {
  const e = await apiEnv(on);
  const a = await createTestActor(e, {
    email: 'qc_reviewer@example.com',
    name: 'Outside reviewer',
    roles: ['qc_reviewer'],
  });
  assert.equal((await login(e, a.email, a.password!)).json.stage, 'enroll');
  assert.equal((await skippedRows(e)).length, 0);
});

test('a sample account that someone gave an extra role never skips', async () => {
  const e = await apiEnv(on);
  const a = await sample(e, 'qc_reviewer', ['qc_reviewer', 'policy_staff']);
  assert.equal((await login(e, a.email)).json.stage, 'enroll');
  assert.equal((await skippedRows(e)).length, 0);
});

test('a sample account whose role is privileged never skips', async () => {
  const e = await apiEnv(c => {
    on(c);
    c.accountManagement.privilegedRoles = [
      ...c.accountManagement.privilegedRoles,
      'qc_reviewer',
    ];
  });
  const a = await sample(e, 'qc_reviewer');
  assert.equal((await login(e, a.email)).json.stage, 'enroll');
  assert.equal((await skippedRows(e)).length, 0);
});

test('the break-glass email never skips', async () => {
  const e = await apiEnv(on);
  const a = await sample(e, 'qc_reviewer');
  // The account service refuses to make an account at the break-glass address, so the address is set after the account exists.
  e.cfg.breakGlass = {email: a.email, maxHours: 4};
  assert.equal((await login(e, a.email)).json.stage, 'enroll');
  assert.equal((await skippedRows(e)).length, 0);
});

test('a sample account that already has a passkey keeps the normal second step', async () => {
  const e = await apiEnv(c => {
    on(c);
    c.auth.sampleSignInsSkipSecondFactor = false;
  });
  const a = await sample(e, 'qc_reviewer');
  await e.signin(a.email, DEMO_PASSWORD); // enrolls a passkey
  e.cfg.auth.sampleSignInsSkipSecondFactor = true;
  assert.equal((await login(e, a.email)).json.stage, 'pending');
  assert.equal((await skippedRows(e)).length, 0);
});

test('a password that must change and a lock act as before', async () => {
  const e = await apiEnv(c => {
    on(c);
    c.auth.lockout = {maxFailures: 3, lockMinutes: 15};
  });
  const a = await sample(e, 'qc_reviewer');
  await e.db.query('UPDATE users SET must_change_password=true WHERE id=$1', [
    a.id,
  ]);
  const jar: {cookie?: string; csrf?: string} = {};
  const r = await call(e, jar, 'POST', '/api/auth/login', {
    email: a.email,
    password: DEMO_PASSWORD,
  });
  assert.equal(r.json.mustChangePassword, true);
  const blocked = await call(e, jar, 'GET', '/api/cases');
  assert.equal(blocked.status, 403);
  assert.equal(blocked.json.error, 'password_change_required');
  await e.db.query('UPDATE users SET must_change_password=false WHERE id=$1', [
    a.id,
  ]);
  for (let i = 0; i < 3; i++)
    assert.equal((await login(e, a.email, 'wrong-password-77!')).status, 401);
  assert.equal((await login(e, a.email)).status, 423);
});

test('sampleSecondFactorSkip refuses service, identity provider and SCIM accounts and other agencies', () => {
  const cfg = loadStateConfig('training');
  on(cfg);
  const s = entry('qc_reviewer');
  const base: SkipAccount = {
    agencyId: cfg.agencyId,
    email: s.email,
    roles: [...s.roles],
    kind: 'human',
    hasPassword: true,
    provisionedBy: 'seed',
    idpIssuer: null,
    idpSubject: null,
    scimExternalId: null,
  };
  assert.equal(sampleSecondFactorSkip(cfg, base).skip, true);
  const refused: Partial<SkipAccount>[] = [
    {kind: 'service'},
    {hasPassword: false},
    {provisionedBy: 'scim'},
    {provisionedBy: 'sign_in'},
    {idpIssuer: 'https://idp.example.invalid'},
    {idpSubject: 'abc'},
    {scimExternalId: 'x1'},
    {agencyId: 'another-agency'},
    {email: 'someone@example.invalid'},
    {email: s.email.toUpperCase()},
  ];
  for (const change of refused)
    assert.equal(
      sampleSecondFactorSkip(cfg, {...base, ...change}).skip,
      false,
      JSON.stringify(change),
    );
});

test('sampleSecondFactorSkip checks demo sign-in and the sample list itself, as the settings check does', () => {
  const s = entry('qc_reviewer');
  const account: SkipAccount = {
    agencyId: 'x',
    email: s.email,
    roles: [...s.roles],
    kind: 'human',
    hasPassword: true,
    provisionedBy: 'seed',
    idpIssuer: null,
    idpSubject: null,
    scimExternalId: null,
  };
  const cfg = loadStateConfig('training');
  on(cfg);
  account.agencyId = cfg.agencyId;
  assert.equal(sampleSecondFactorSkip(cfg, account).skip, true);
  const notDemo = structuredClone(cfg);
  notDemo.auth.localSignIn = 'break_glass_only';
  assert.equal(sampleSecondFactorSkip(notDemo, account).skip, false);
  const notListed = structuredClone(cfg);
  notListed.auth.showSampleSignIns = false;
  assert.equal(sampleSecondFactorSkip(notListed, account).skip, false);
});

test('a decision that needs a second step tells a skipped sample session plainly, and keeps the old message for everyone else', async () => {
  const e = await apiEnv(on);
  const a = await sample(e, 'qc_supervisor');
  const jar: {cookie?: string; csrf?: string} = {};
  const r = await call(e, jar, 'POST', '/api/auth/login', {
    email: a.email,
    password: DEMO_PASSWORD,
  });
  assert.equal(r.json.stage, 'full');
  const skipped = await e.auth.getSession(jar.cookie!.split('=')[1]);
  assert.ok(skipped);
  assert.equal(skipped.principal.secondFactorSkipped, true);
  const d = e.auth.policy.canDecide(skipped.principal, 'HG-3');
  assert.equal(d.allow, false);
  assert.match(d.reason, /public sample sign-in cannot make this decision/);
  assert.match(d.reason, /agency account with a passkey or security key/);
  // An outside reviewer who has only given a password has no second step either, and keeps the general message.
  const o = await createTestActor(e, {
    email: 'outside@example.com',
    name: 'Outside reviewer',
    roles: ['qc_reviewer'],
  });
  const jar2: {cookie?: string; csrf?: string} = {};
  await call(e, jar2, 'POST', '/api/auth/login', {
    email: o.email,
    password: o.password,
  });
  const plain = await e.auth.getSession(jar2.cookie!.split('=')[1]);
  assert.ok(plain);
  assert.equal(plain.principal.secondFactorSkipped, undefined);
  const d2 = e.auth.policy.canDecide(plain.principal, 'HG-2');
  assert.equal(d2.allow, false);
  assert.equal(d2.reason, 'multi-factor authentication required');
});

test('isSkippedSampleSession reads the same four settings as the sign-in check', () => {
  const s = entry('qc_reviewer');
  const session = {email: s.email, roles: [...s.roles], mfaAt: null};
  const cfg = loadStateConfig('training');
  on(cfg);
  assert.equal(isSkippedSampleSession(cfg, session), true);
  assert.equal(
    isSkippedSampleSession(cfg, {...session, mfaAt: new Date()}),
    false,
  );
  const changes: [string, (c: AgencyConfig) => void][] = [
    ['setting off', c => (c.auth.sampleSignInsSkipSecondFactor = false)],
    ['not training', c => (c.environment = 'test')],
    ['not demo', c => (c.auth.localSignIn = 'break_glass_only')],
    ['list hidden', c => (c.auth.showSampleSignIns = false)],
  ];
  for (const [name, change] of changes) {
    const c = structuredClone(cfg);
    change(c);
    assert.equal(isSkippedSampleSession(c, session), false, name);
  }
  assert.equal(
    isSkippedSampleSession(cfg, {...session, roles: [...s.roles, 'x']}),
    false,
  );
  const d = entry('qc_director');
  assert.equal(
    isSkippedSampleSession(cfg, {
      email: d.email,
      roles: [...d.roles],
      mfaAt: null,
    }),
    false,
  );
});

test('the sign-in page leaves the QC director out of the sample list while the skip is on', async () => {
  const listed = async (mut: (c: AgencyConfig) => void) => {
    const e = await apiEnv(mut);
    const pub = (await e.call({}, 'GET', '/api/config/public')).json as {
      sampleSignIns: {accounts: {role: string}[]};
    };
    return pub.sampleSignIns.accounts.map(a => a.role);
  };
  assert.deepEqual(await listed(on), [
    'qc_supervisor',
    'qc_reviewer',
    'policy_staff',
  ]);
  assert.deepEqual(
    await listed(c => {
      on(c);
      c.auth.sampleSignInsSkipSecondFactor = false;
    }),
    DEMO_SIGN_INS.map(s => s.roles[0]),
  );
});
