// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests phishing-resistant second factors: the break-glass administrator, and any role the State lists, can only use a passkey or security key; authenticator app codes and recovery codes are refused and logged; an app already set up does not count; other staff keep every method.
 * @module key_only.test
 * @see DE-7.7; NIST SP 800-63B-4 sec. 3.2.5; OMB M-22-09
 * @remarks
 * Data handled: invented test accounts only; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiEnv, type Jar} from './support.js';
import {DEMO_PASSWORD} from '../tools/demo/seed.js';
import type {AgencyConfig} from '../server/config.js';

const BG = 'breakglass@demo.example';
const BG_PW = 'Correct-Horse-Battery-Staple-42!';

async function withBreakGlass(mut?: (c: AgencyConfig) => void) {
  const e = await apiEnv((c: AgencyConfig) => {
    c.breakGlass = {email: BG, maxHours: 4};
    mut?.(c);
  });
  const id = await e.auth.createUser({
    email: BG,
    name: 'Break-glass administrator',
    password: BG_PW,
    roles: ['system_admin'],
    actorId: 'test',
  });
  const jar: Jar = {};
  const login = async (email = BG, password = BG_PW) => {
    const r = await e.call(jar, 'POST', '/api/auth/login', {email, password});
    jar.csrf = r.json?.csrf;
    return r;
  };
  return {e, id, jar, login};
}

test('the break-glass administrator is sent to register a passkey or security key; app codes and recovery codes are refused and logged', async () => {
  const {e, jar, login} = await withBreakGlass();
  const l = await login();
  assert.equal(l.status, 200);
  assert.equal(l.json.stage, 'enroll');
  assert.equal(l.json.keyOnly, true);
  assert.equal((await e.call(jar, 'GET', '/api/auth/me')).json.keyOnly, true);
  const t = await e.call(jar, 'POST', '/api/auth/mfa/totp/enroll/start');
  assert.equal(t.status, 403);
  assert.match(t.json.message, /passkey or security key/);
  assert.equal(
    (
      await e.call(jar, 'POST', '/api/auth/mfa/verify', {
        recoveryCode: 'abcd-efgh',
      })
    ).status,
    403,
  );
  assert.equal(
    (await e.call(jar, 'POST', '/api/auth/mfa/verify', {code: '123456'}))
      .status,
    403,
  );
  const denies = (
    await e.db.query<{1: unknown}>(
      "SELECT 1 FROM audit_log WHERE action='auth.mfa' AND outcome='deny'",
    )
  ).rows.length;
  assert.ok(denies >= 1);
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
  // Past the password, with a key on file: app codes and recovery codes are still refused.
  assert.equal(
    (await e.call(jar, 'POST', '/api/auth/mfa/verify', {code: '123456'}))
      .status,
    403,
  );
  assert.equal(
    (
      await e.call(jar, 'POST', '/api/auth/mfa/verify', {
        recoveryCode: 'abcd-efgh',
      })
    ).status,
    403,
  );
  const d = (
    await e.db.query<{1: unknown}>(
      "SELECT 1 FROM audit_log WHERE action='auth.mfa' AND outcome='deny'",
    )
  ).rows.length;
  assert.equal(d, 2);
});

test('a role the State lists is key-only too; other staff keep every method', async () => {
  const {e} = await withBreakGlass(c => {
    c.auth.mfa.phishingResistantRoles = ['system_admin'];
  });
  const admin = await e.call({}, 'POST', '/api/auth/login', {
    email: 'admin@demo.example',
    password: DEMO_PASSWORD,
  });
  assert.equal(admin.json.keyOnly, true);
  const rev = await e.call({}, 'POST', '/api/auth/login', {
    email: 'reviewer1@demo.example',
    password: DEMO_PASSWORD,
  });
  assert.equal(rev.json.keyOnly, false);
  await e.signin('reviewer1@demo.example'); // completes app-code enrollment, which asserts success
});

test('with no roles listed, a system administrator is not key-only', async () => {
  const {e} = await withBreakGlass();
  assert.equal(
    (
      await e.call({}, 'POST', '/api/auth/login', {
        email: 'admin@demo.example',
        password: DEMO_PASSWORD,
      })
    ).json.keyOnly,
    false,
  );
});
