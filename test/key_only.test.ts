// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests phishing-resistant second factors: by default every staff account, and always the break-glass administrator, can only use a passkey or security key; authenticator app codes are refused and logged; an app already set up does not count; a role the agency lists in auth.mfa.appCodeRoles, with a reason, may use app codes; the settings check refuses roles without a reason and unknown roles. A security manager resets another person's lost key with a reason and a fresh second factor, never their own; other roles cannot.
 * @module key_only.test
 * @see DE-7.7; NIST SP 800-63B-4 sec. 2.2.2; OMB M-22-09
 * @remarks
 * Data handled: invented test accounts only; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiEnv, enrollPasskey, type Jar} from './support.js';
import {DEMO_PASSWORD} from '../tools/demo/seed.js';
import {
  loadStateConfig,
  validateInvariants,
  type AgencyConfig,
} from '../server/config.js';
import {currentCode} from '../server/auth/totp.js';

const BG = 'breakglass@demo.example';
const BG_PW = 'Correct-Horse-Battery-Staple-42!';
const REASON = 'Field staff carry no phone that holds a passkey (test).';
/** HTTP status codes and assurance level the tests expect. */
const OK = 200;
const FORBIDDEN = 403;
const AAL2 = 2;
const BREAK_GLASS_HOURS = 4;

async function withBreakGlass(mut?: (c: AgencyConfig) => void) {
  const e = await apiEnv((c: AgencyConfig) => {
    c.breakGlass = {email: BG, maxHours: BREAK_GLASS_HOURS};
    mut?.(c);
  });
  const id = await e.auth.createUser({
    email: BG,
    name: 'Break-glass administrator',
    password: BG_PW,
    roles: ['system_admin'],
    actorId: 'test',
    twoPersonControl: true, // made the way BreakGlassService.provision makes it
  });
  const jar: Jar = {};
  const login = async (email = BG, password = BG_PW) => {
    const r = await e.call(jar, 'POST', '/api/auth/login', {email, password});
    jar.csrf = r.json?.csrf;
    return r;
  };
  return {e, id, jar, login};
}

const denies = async (e: Awaited<ReturnType<typeof apiEnv>>) =>
  (
    await e.db.query<{1: unknown}>(
      "SELECT 1 FROM audit_log WHERE action='auth.mfa' AND outcome='deny'",
    )
  ).rows.length;

test('by default a reviewer is key-only: app-code set-up is refused and logged, and a passkey works', async () => {
  const e = await apiEnv();
  const jar: Jar = {};
  const l = await e.call(jar, 'POST', '/api/auth/login', {
    email: 'reviewer1@demo.example',
    password: DEMO_PASSWORD,
  });
  jar.csrf = l.json.csrf;
  assert.equal(l.json.stage, 'enroll');
  assert.equal(l.json.keyOnly, true);
  const t = await e.call(jar, 'POST', '/api/auth/mfa/totp/enroll/start');
  assert.equal(t.status, FORBIDDEN);
  assert.equal(t.json.error, 'phishing_resistant_required');
  // Accepts any message naming the method, such as "This account must use a passkey or security key."; rejects "Use your app code".
  assert.match(t.json.message, /passkey or security key/);
  assert.equal(await denies(e), 1);
  // The shared sign-in helper registers a passkey, the default second factor.
  const rev = await e.signin('reviewer1@demo.example');
  const me = (await e.call(rev, 'GET', '/api/auth/me')).json;
  assert.equal(me.stage, 'full');
  assert.equal(me.aal, AAL2);
  // A second sign-in uses the same passkey.
  const again = await e.signin('reviewer1@demo.example');
  assert.equal((await e.call(again, 'GET', '/api/auth/me')).json.stage, 'full');
});

test('the break-glass administrator is sent to register a passkey or security key; app codes are refused and logged', async () => {
  const {e, jar, login} = await withBreakGlass();
  const l = await login();
  assert.equal(l.status, OK);
  assert.equal(l.json.stage, 'enroll');
  assert.equal(l.json.keyOnly, true);
  assert.equal((await e.call(jar, 'GET', '/api/auth/me')).json.keyOnly, true);
  const t = await e.call(jar, 'POST', '/api/auth/mfa/totp/enroll/start');
  assert.equal(t.status, FORBIDDEN);
  assert.equal(
    (await e.call(jar, 'POST', '/api/auth/mfa/verify', {code: '123456'}))
      .status,
    FORBIDDEN,
  );
  assert.ok((await denies(e)) >= 1);
});

test('an authenticator app already set up does not count for a key-only account; a registered key does', async () => {
  const {e, id, jar, login} = await withBreakGlass();
  await e.db.query(
    "INSERT INTO totp_secrets (user_id, secret_enc, confirmed_at, last_counter) VALUES ($1,'x',now(),NULL)",
    [id],
  );
  assert.equal((await login()).json.stage, 'enroll', 'app code does not count');
  await e.db.query(
    "INSERT INTO webauthn_credentials (id, user_id, public_key) VALUES ('cred-1',$1,'pk')",
    [id],
  );
  assert.equal((await login()).json.stage, 'pending', 'a passkey counts');
  // Past the password, with a key on file: app codes are still refused.
  assert.equal(
    (await e.call(jar, 'POST', '/api/auth/mfa/verify', {code: '123456'}))
      .status,
    FORBIDDEN,
  );
  assert.equal(await denies(e), 1);
});

test('a role listed in appCodeRoles with a reason may use app codes; other roles and the break-glass administrator may not', async () => {
  const {e, login} = await withBreakGlass(c => {
    c.auth.mfa.appCodeRoles = ['qc_reviewer', 'system_admin'];
    c.auth.mfa.appCodeReason = REASON;
  });
  const jar: Jar = {};
  const l = await e.call(jar, 'POST', '/api/auth/login', {
    email: 'reviewer1@demo.example',
    password: DEMO_PASSWORD,
  });
  jar.csrf = l.json.csrf;
  assert.equal(l.json.keyOnly, false);
  const s = await e.call(jar, 'POST', '/api/auth/mfa/totp/enroll/start');
  assert.equal(s.status, OK);
  const c = await e.call(jar, 'POST', '/api/auth/mfa/totp/enroll/confirm', {
    code: currentCode(s.json.secret),
  });
  assert.deepEqual(c.json, {ok: true});
  assert.equal((await e.call(jar, 'GET', '/api/auth/me')).json.aal, AAL2);
  const row = (
    await e.db.query<{detail: string}>(
      "SELECT detail FROM audit_log WHERE action='auth.mfa.enroll' AND outcome='success'",
    )
  ).rows[0];
  assert.equal(JSON.parse(String(row.detail)).allowedBecause, REASON);
  // The supervisor's role is not listed.
  const sup = await e.call({}, 'POST', '/api/auth/login', {
    email: 'supervisor@demo.example',
    password: DEMO_PASSWORD,
  });
  assert.equal(sup.json.keyOnly, true);
  // The break-glass administrator holds a listed role and is still key-only.
  assert.equal((await login()).json.keyOnly, true);
});

test('a person with one listed role and one role not listed must use a key', async () => {
  const {e} = await withBreakGlass(c => {
    c.auth.mfa.appCodeRoles = ['qc_reviewer'];
    c.auth.mfa.appCodeReason = REASON;
  });
  const uid = (
    await e.db.query<{id: string}>(
      "SELECT id FROM users WHERE email='reviewer1@demo.example'",
    )
  ).rows[0].id;
  await e.db.query(
    "INSERT INTO user_roles (user_id, role_id) VALUES ($1,'trainer') ON CONFLICT DO NOTHING",
    [uid],
  );
  assert.equal(await e.auth.keyOnly(uid), true);
});

test('settings check: appCodeRoles needs a reason and known roles', () => {
  const ok = loadStateConfig();
  assert.deepEqual(ok.auth.mfa.appCodeRoles, [], 'no role may use app codes');
  assert.deepEqual(
    validateInvariants(ok).filter(x => x.includes('appCode')),
    [],
  );
  const noReason = loadStateConfig();
  noReason.auth.mfa.appCodeRoles = ['qc_reviewer'];
  assert.ok(
    validateInvariants(noReason).some(x =>
      x.includes('give the reason in auth.mfa.appCodeReason'),
    ),
  );
  const unknown = loadStateConfig();
  unknown.auth.mfa.appCodeRoles = ['no_such_role'];
  unknown.auth.mfa.appCodeReason = REASON;
  assert.ok(
    validateInvariants(unknown).some(x =>
      x.includes('appCodeRoles names a role that does not exist: no_such_role'),
    ),
  );
  const fine = loadStateConfig();
  fine.auth.mfa.appCodeRoles = ['qc_reviewer'];
  fine.auth.mfa.appCodeReason = REASON;
  assert.deepEqual(
    validateInvariants(fine).filter(x => x.includes('appCode')),
    [],
  );
});

const UNAUTHORIZED = 401;
const BAD_REQUEST = 400;
const idOf = async (e: Awaited<ReturnType<typeof apiEnv>>, email: string) =>
  (
    await e.db.query<{id: string}>('SELECT id FROM users WHERE email=$1', [
      email,
    ])
  ).rows[0].id;

test('lost key: a security manager resets another person, their sessions end, an audit row and a notice are written, and they register a new passkey', async () => {
  const e = await apiEnv();
  const rev = await e.signin('reviewer1@demo.example');
  const revId = await idOf(e, 'reviewer1@demo.example');
  const sm = await e.signin('securitymgr@demo.example');
  const smId = await idOf(e, 'securitymgr@demo.example');
  const url = `/api/admin/users/${revId}/reset-sign-in`;
  const noReason = await e.call(sm, 'POST', url, {});
  assert.equal(noReason.status, BAD_REQUEST);
  assert.match(noReason.json.message, /Say why/);
  const r = await e.call(sm, 'POST', url, {
    reason: 'Lost security key; identity checked in person',
  });
  assert.equal(r.status, OK, JSON.stringify(r.json));
  assert.deepEqual(r.json, {
    ok: true,
    passkeys: 1,
    appCode: false,
    sessions: 1,
  });
  assert.equal(
    (await e.call(rev, 'GET', '/api/cases')).status,
    UNAUTHORIZED,
    'the old session ended',
  );
  const a = (
    await e.db.query<{actor_id: string; resource_id: string; detail: string}>(
      "SELECT actor_id, resource_id, detail FROM audit_log WHERE action='auth.mfa.reset' AND outcome='success'",
    )
  ).rows;
  assert.equal(a.length, 1);
  assert.equal(a[0].actor_id, smId);
  assert.equal(a[0].resource_id, revId);
  assert.equal(
    JSON.parse(String(a[0].detail)).reason,
    'Lost security key; identity checked in person',
  );
  const n = await e.db.query(
    "SELECT 1 FROM account_notices WHERE user_id=$1 AND kind='sign_in_reset'",
    [revId],
  );
  assert.equal(
    n.rows.length,
    1,
    'the person is told (SP 800-63B-4 sec. 4.2.3)',
  );
  // Next sign-in: password, then a new passkey before any case data.
  const jar: Jar = {};
  const l = await e.call(jar, 'POST', '/api/auth/login', {
    email: 'reviewer1@demo.example',
    password: DEMO_PASSWORD,
  });
  jar.csrf = l.json.csrf;
  assert.equal(l.json.stage, 'enroll');
  assert.equal(
    (await e.call(jar, 'GET', '/api/cases')).json.error,
    'mfa_required',
  );
  await enrollPasskey(e.call, jar, e.origin);
  assert.equal((await e.call(jar, 'GET', '/api/cases')).status, OK);
});

test('lost key: no self-reset, other roles are refused, and a stale second factor must be confirmed again', async () => {
  const e = await apiEnv();
  await e.signin('reviewer1@demo.example');
  const revId = await idOf(e, 'reviewer1@demo.example');
  const sm = await e.signin('securitymgr@demo.example');
  const smId = await idOf(e, 'securitymgr@demo.example');
  const body = {reason: 'Lost key'};
  const self = await e.call(
    sm,
    'POST',
    `/api/admin/users/${smId}/reset-sign-in`,
    body,
  );
  assert.equal(self.status, FORBIDDEN);
  assert.equal(self.json.error, 'self');
  for (const who of ['admin@demo.example', 'director@demo.example']) {
    const j = await e.signin(who);
    const r = await e.call(
      j,
      'POST',
      `/api/admin/users/${revId}/reset-sign-in`,
      body,
    );
    assert.equal(r.status, FORBIDDEN, who);
  }
  await e.db.query(
    "UPDATE sessions SET mfa_at = now() - interval '1 hour' WHERE user_id=$1",
    [smId],
  );
  const stale = await e.call(
    sm,
    'POST',
    `/api/admin/users/${revId}/reset-sign-in`,
    body,
  );
  assert.equal(stale.status, UNAUTHORIZED);
  assert.equal(stale.json.error, 'step_up_required');
  assert.equal(await e.stepUp('securitymgr@demo.example', sm), OK);
  assert.equal(
    (await e.call(sm, 'POST', `/api/admin/users/${revId}/reset-sign-in`, body))
      .status,
    OK,
  );
  const denied = await e.db.query(
    "SELECT 1 FROM audit_log WHERE action='auth.mfa.reset' AND outcome='deny'",
  );
  assert.equal(denied.rows.length, 4);
  assert.equal(
    (
      await e.db.query('SELECT 1 FROM webauthn_credentials WHERE user_id=$1', [
        revId,
      ])
    ).rows.length,
    0,
  );
});
