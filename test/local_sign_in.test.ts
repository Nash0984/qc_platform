// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the per-deployment local sign-in setting: demo lets any local account use a password, break_glass_only lets only the break-glass administrator, off lets nobody, refusals are logged, and a production deployment cannot choose demo. Also tests auth.showSampleSignIns: the public settings list the sandbox's sample sign-ins only when it is on, and only demo sign-in outside production may turn it on.
 * @module local_sign_in.test
 * @see DE-7.7; DQ-11; NIST 800-53 AC-2(2)
 * @remarks
 * Data handled: invented test accounts only; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {apiEnv} from './support.js';
import {loadStateConfig, validateInvariants} from '../server/config.js';
import {createTestActor, createTestActors} from './actor_fixture.js';
import type {AgencyConfig} from '../server/config.js';
import {
  DEMO_PASSWORD,
  DEMO_SIGN_INS,
} from '../server/domain/sample_sign_ins.js';

const BG = 'breakglass@demo.example';
const BG_PW = `${randomBytes(24).toString('base64url')}Aa9!`;
const mode = (m: 'off' | 'break_glass_only' | 'demo') => (c: AgencyConfig) => {
  c.breakGlass = {email: BG, maxHours: 4};
  c.auth.localSignIn = m;
};
/** The part of the public settings reply these tests read. */
interface PublicSettings {
  localSignIn?: string;
  sampleSignIns?: {
    password: string;
    accounts: {email: string; role: string}[];
  };
}
/** A refused sign-in reply: the error code and the message shown to the person. */
interface Refusal {
  code?: string;
  error?: string;
  message: string;
}
const login = (
  e: Awaited<ReturnType<typeof apiEnv>>,
  email: string,
  password: string,
) => e.call({}, 'POST', '/api/auth/login', {email, password});
async function activeBreakGlass(e: Awaited<ReturnType<typeof apiEnv>>) {
  const actors = await createTestActors(e, {
    admin: {name: 'Test administrator', roles: ['system_admin']},
    director: {name: 'Test QC director', roles: ['qc_director']},
    securityManager: {
      name: 'Test security manager',
      roles: ['security_manager'],
    },
  });
  const {id} = await e.bg.provision(actors.admin.principal, BG_PW);
  const request = await e.bg.request(
    actors.admin.principal,
    'Test setup requires emergency access.',
  );
  await e.bg.approve(
    actors.director.principal,
    request.id,
    'Confirmed test setup for emergency access.',
  );
  await e.bg.approve(
    actors.securityManager.principal,
    request.id,
    'Confirmed test setup for emergency access.',
  );
  return {id, actors};
}

test('the shipped deployments: demo and training use demo; Delaware keeps the default, break-glass only', () => {
  assert.equal(loadStateConfig('demo').auth.localSignIn, 'demo');
  assert.equal(loadStateConfig('training').auth.localSignIn, 'demo');
  assert.equal(loadStateConfig('de').auth.localSignIn, 'break_glass_only');
});

test('a production deployment cannot let every local account sign in with a password', () => {
  const c = loadStateConfig('demo');
  c.environment = 'production';
  assert.ok(validateInvariants(c).some(m => m.includes('localSignIn')));
  c.auth.localSignIn = 'break_glass_only';
  assert.ok(!validateInvariants(c).some(m => m.includes('localSignIn')));
});

test('demo: any local account signs in with its password, and the sign-in screen is told the mode', async () => {
  const e = await apiEnv(mode('demo'));
  const reviewer = await createTestActor(e, {
    email: 'reviewer1@demo.example',
    name: 'Test QC reviewer',
    roles: ['qc_reviewer'],
  });
  assert.equal(
    (await login(e, reviewer.email, reviewer.password!)).status,
    200,
  );
  assert.equal(
    ((await e.call({}, 'GET', '/api/config/public')).json as PublicSettings)
      .localSignIn,
    'demo',
  );
});

test('the sample sign-ins: the training agency lists them, other agencies do not, and the setting needs demo sign-in outside production', async () => {
  assert.equal(loadStateConfig('training').auth.showSampleSignIns, true);
  for (const state of ['demo', 'de', 'dev-keycloak'])
    assert.equal(loadStateConfig(state).auth.showSampleSignIns, false, state);
  const on = loadStateConfig('training');
  const mentions = (c: AgencyConfig) =>
    validateInvariants(c).filter(m => m.startsWith('auth.showSampleSignIns'));
  assert.deepEqual(mentions(on), []);
  assert.equal(mentions({...on, environment: 'production'}).length, 1);
  const noDemo = structuredClone(on);
  noDemo.auth.localSignIn = 'break_glass_only';
  assert.equal(mentions(noDemo).length, 1);

  const listed = await apiEnv(c => {
    mode('demo')(c);
    c.auth.showSampleSignIns = true;
  });
  const pub = (await listed.call({}, 'GET', '/api/config/public'))
    .json as PublicSettings;
  assert.equal(pub.sampleSignIns?.password, DEMO_PASSWORD);
  assert.deepEqual(
    pub.sampleSignIns?.accounts,
    DEMO_SIGN_INS.map(s => ({email: s.email, role: s.roles[0]})),
  );
  const hidden = await apiEnv(mode('demo'));
  assert.equal(
    (
      (await hidden.call({}, 'GET', '/api/config/public'))
        .json as PublicSettings
    ).sampleSignIns,
    undefined,
  );
});

test('break_glass_only: staff are sent to the State sign-in, the break-glass administrator may use a password, and refusals are logged', async () => {
  const e = await apiEnv(mode('break_glass_only'));
  const reviewer = await createTestActor(e, {
    email: 'reviewer1@demo.example',
    name: 'Test QC reviewer',
    roles: ['qc_reviewer'],
  });
  const r = await login(e, reviewer.email, reviewer.password!);
  assert.equal(r.status, 403);
  const refusal = r.json as Refusal;
  assert.equal(refusal.code ?? refusal.error, 'local_signin_off');
  assert.match(refusal.message, /agency account/);
  await activeBreakGlass(e);
  assert.equal(
    (await login(e, BG, 'wrong-password-for-test')).status,
    401,
    'the break-glass account still needs its own password',
  );
  assert.equal(
    (await login(e, BG.toUpperCase(), BG_PW)).status,
    200,
    'email case does not matter',
  );
  const denies = (
    await e.db.query<{detail: string}>(
      "SELECT detail FROM audit_log WHERE action='auth.login' AND outcome='deny'",
    )
  ).rows;
  assert.ok(
    denies.some(d =>
      JSON.stringify(d.detail).includes('localSignIn break_glass_only'),
    ),
  );
  assert.equal(
    ((await e.call({}, 'GET', '/api/config/public')).json as PublicSettings)
      .localSignIn,
    'break_glass_only',
  );
});

test('break_glass_only with no break-glass account configured: nobody signs in with a password', async () => {
  const e = await apiEnv((c: AgencyConfig) => {
    c.auth.localSignIn = 'break_glass_only';
    delete c.breakGlass;
  });
  const reviewer = await createTestActor(e, {
    email: 'reviewer1@demo.example',
    name: 'Test QC reviewer',
    roles: ['qc_reviewer'],
  });
  assert.equal(
    (await login(e, reviewer.email, reviewer.password!)).status,
    403,
  );
});

test('off: nobody signs in with a password, not even the break-glass administrator', async () => {
  const e = await apiEnv(mode('off'));
  await activeBreakGlass(e);
  const r = await login(e, BG, BG_PW);
  assert.equal(r.status, 403);
  assert.match((r.json as Refusal).message, /turned off/);
});
