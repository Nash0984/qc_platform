// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests password policy, MFA enrolment and TOTP login (including replay and lockout), tamper detection on the audit chain, and the rule that service accounts never hold decision permissions.
 * @module auth.test
 * @remarks
 * Data handled: synthetic test data only (demo users, throwaway passwords and TOTP secrets).
 * Access: none - exercises the auth service directly.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bootWorld} from './support.js';
import {loadStateConfig} from '../server/config.js';
import {currentCode} from '../server/auth/totp.js';

async function setup() {
  const {cfg, db, audit, auth} = await bootWorld();
  return {cfg, db, audit, auth};
}
const PW = 'correct horse battery staple 77';

test('password policy and role conflicts are enforced', async () => {
  const {auth} = await setup();
  await assert.rejects(
    () =>
      auth.createUser({
        email: 'a@x.gov',
        name: 'A',
        password: 'short',
        roles: ['qc_reviewer'],
      }),
    (e: {code?: string}) => e.code === 'weak_password',
  );
  await assert.rejects(
    () =>
      auth.createUser({
        email: 'a@x.gov',
        name: 'A',
        password: PW,
        roles: ['system_admin', 'qc_reviewer'],
      }),
    (e: {code?: string}) => e.code === 'role_conflict',
  );
  await assert.rejects(
    () =>
      auth.createUser({
        email: 'svc@x.gov',
        name: 'S',
        roles: ['qc_reviewer'],
        kind: 'service',
      }),
    (e: {code?: string}) => e.code === 'role_kind',
  );
});

test('login requires MFA enrolment, then TOTP; replay is rejected; audit chain verifies', async () => {
  const {auth, audit} = await setup();
  await auth.createUser({
    email: 'rev@x.gov',
    name: 'Rev',
    password: PW,
    roles: ['qc_reviewer'],
  });
  await assert.rejects(
    () => auth.login('rev@x.gov', 'wrong wrong wrong wrong', {}),
    (e: {code?: string}) => e.code === 'invalid_credentials',
  );
  const s = await auth.login('rev@x.gov', PW, {});
  assert.equal(s.stage, 'enroll');
  let sess = (await auth.getSession(s.token))!;
  assert.equal(sess.principal.aal, 1, 'password alone is AAL1');
  const en = await auth.startTotpEnroll(sess, 'rev@x.gov');
  await assert.rejects(
    () => auth.confirmTotpEnroll(sess, '000000', {}),
    (e: {code?: string}) => e.code === 'bad_code',
  );
  const rc = await auth.confirmTotpEnroll(sess, currentCode(en.secret), {});
  assert.equal(rc.recoveryCodes.length, 10);
  sess = (await auth.getSession(s.token))!;
  assert.equal(sess.stage, 'full');
  assert.equal(sess.principal.aal, 2);

  // second login: pending until TOTP verified; a replayed code is refused
  const s2 = await auth.login('rev@x.gov', PW, {});
  assert.equal(s2.stage, 'pending');
  let p2 = (await auth.getSession(s2.token))!;
  assert.equal(p2.principal.aal, 1);
  await assert.rejects(
    () => auth.verifyTotp(p2, currentCode(en.secret), 'login'),
    (e: {code?: string}) => e.code === 'code_reused',
  );
  const later = Date.now() + 30_000;
  const realNow = Date.now;
  Date.now = () => later;
  try {
    await auth.verifyTotp(p2, currentCode(en.secret, later), 'login');
  } finally {
    Date.now = realNow;
  }
  p2 = (await auth.getSession(s2.token))!;
  assert.equal(p2.stage, 'full');

  // recovery code works once
  const s3 = await auth.login('rev@x.gov', PW, {});
  const p3 = (await auth.getSession(s3.token))!;
  await auth.verifyRecovery(p3, rc.recoveryCodes[0]);
  const s4 = await auth.login('rev@x.gov', PW, {});
  await assert.rejects(
    async () =>
      auth.verifyRecovery(
        (await auth.getSession(s4.token))!,
        rc.recoveryCodes[0],
      ),
    (e: {code?: string}) => e.code === 'bad_code',
  );

  const v = await audit.verify();
  assert.equal(v.ok, true);
  assert.ok(v.checked > 5);
});

test('lockout after repeated failures; unknown user looks the same as bad password', async () => {
  const {auth} = await setup();
  await auth.createUser({
    email: 'l@x.gov',
    name: 'L',
    password: PW,
    roles: ['qc_reviewer'],
  });
  for (let i = 0; i < 5; i++)
    await assert.rejects(
      () => auth.login('l@x.gov', 'nope nope nope nope nope', {}),
      (e: {code?: string}) => e.code === 'invalid_credentials',
    );
  await assert.rejects(
    () => auth.login('l@x.gov', PW, {}),
    (e: {code?: string}) => e.code === 'locked',
  );
  await assert.rejects(
    () => auth.login('ghost@x.gov', 'whatever whatever', {}),
    (e: {code?: string; message?: string}) =>
      e.code === 'invalid_credentials' &&
      e.message === 'Email or password is incorrect',
  );
});

test('parallel wrong passwords still reach the lockout', async () => {
  const {auth} = await setup();
  await auth.createUser({
    email: 'p@x.gov',
    name: 'P',
    password: PW,
    roles: ['qc_reviewer'],
  });
  await Promise.allSettled(
    Array.from({length: 6}, () =>
      auth.login('p@x.gov', 'nope nope nope nope nope', {}),
    ),
  );
  await assert.rejects(
    () => auth.login('p@x.gov', PW, {}),
    (e: {code?: string}) => e.code === 'locked',
  );
});

test('wrong authenticator codes lock the account, and a password sign-in does not reset the count', async () => {
  const {auth} = await setup();
  await auth.createUser({
    email: 't@x.gov',
    name: 'T',
    password: PW,
    roles: ['qc_reviewer'],
  });
  const s = await auth.login('t@x.gov', PW, {});
  const sess = (await auth.getSession(s.token))!;
  const en = await auth.startTotpEnroll(sess, 't@x.gov');
  await auth.confirmTotpEnroll(sess, currentCode(en.secret), {});
  // Three wrong codes, then a good password: the count must stay at three.
  for (let i = 0; i < 3; i++) {
    const p = (await auth.getSession(
      (await auth.login('t@x.gov', PW, {})).token,
    ))!;
    await assert.rejects(
      () => auth.verifyTotp(p, '000000', 'login'),
      (e: {code?: string}) => e.code === 'bad_code',
    );
  }
  const p = (await auth.getSession(
    (await auth.login('t@x.gov', PW, {})).token,
  ))!;
  await assert.rejects(
    () => auth.verifyTotp(p, '000000', 'login'),
    (e: {code?: string}) => e.code === 'bad_code',
  );
  await assert.rejects(
    () => auth.verifyTotp(p, '000000', 'login'),
    (e: {code?: string}) => e.code === 'bad_code',
  );
  await assert.rejects(
    () => auth.login('t@x.gov', PW, {}),
    (e: {code?: string}) => e.code === 'locked',
  );
});

async function enrolledReviewer(email: string) {
  const {cfg, auth, db} = await setup();
  await auth.createUser({
    email,
    name: 'T',
    password: PW,
    roles: ['qc_reviewer'],
  });
  const s = await auth.login(email, PW, {});
  const sess = (await auth.getSession(s.token))!;
  const en = await auth.startTotpEnroll(sess, email);
  const rc = await auth.confirmTotpEnroll(sess, currentCode(en.secret), {});
  const pendingSession = async () => {
    const token = (await auth.login(email, PW, {})).token;
    return {...(await auth.getSession(token))!, token};
  };
  const {maxFailures} = cfg.auth.lockout;
  return {
    auth,
    db,
    maxFailures,
    secret: en.secret,
    codes: rc.recoveryCodes,
    pendingSession,
  };
}

/** Runs fn with the clock one TOTP step ahead, so the code made at enrolment is not a replay. */
async function nextStep<T>(fn: (later: number) => Promise<T>): Promise<T> {
  const later = Date.now() + 30_000;
  const realNow = Date.now;
  Date.now = () => later;
  try {
    return await fn(later);
  } finally {
    Date.now = realNow;
  }
}

test('a session opened before the lock cannot keep guessing, and a right code does not lift the lock', async () => {
  const {auth, secret, maxFailures, pendingSession} =
    await enrolledReviewer('lk@x.gov');
  const first = await pendingSession();
  const second = await pendingSession();
  for (let i = 0; i < maxFailures; i++)
    await assert.rejects(
      () => auth.verifyTotp(first, '000000', 'login'),
      (e: {code?: string}) => e.code === 'bad_code',
    );
  await assert.rejects(
    () => auth.verifyTotp(second, '000000', 'login'),
    (e: {code?: string}) => e.code === 'locked',
  );
  const later = Date.now() + 30_000;
  const realNow = Date.now;
  Date.now = () => later;
  try {
    await assert.rejects(
      () => auth.verifyTotp(second, currentCode(secret, later), 'login'),
      (e: {code?: string}) => e.code === 'locked',
    );
  } finally {
    Date.now = realNow;
  }
  assert.equal((await auth.getSession(second.token))!.stage, 'pending');
});

test('wrong recovery codes lock the account, and a right one is refused during the lock', async () => {
  const {auth, db, codes, maxFailures, pendingSession} =
    await enrolledReviewer('rc@x.gov');
  const first = await pendingSession();
  for (let i = 0; i < maxFailures; i++)
    await assert.rejects(
      () => auth.verifyRecovery(first, 'aaaaa-aaaaa'),
      (e: {code?: string}) => e.code === 'bad_code',
    );
  await assert.rejects(
    () => auth.verifyRecovery(first, codes[0]),
    (e: {code?: string}) => e.code === 'locked',
  );
  // A wrong code during the lock gets the same answer and does not move the count.
  await assert.rejects(
    () => auth.verifyRecovery(first, 'bbbbb-bbbbb'),
    (e: {code?: string}) => e.code === 'locked',
  );
  const u = (
    await db.query("SELECT failed_attempts FROM users WHERE email='rc@x.gov'")
  ).rows[0];
  assert.equal(Number(u.failed_attempts), 0);
});

test('a lock that starts after the early check still refuses a right code', async () => {
  const {auth, db, secret, pendingSession} = await enrolledReviewer('gd@x.gov');
  const s = await pendingSession();
  // Skip the early check to stand in for a lock that begins just after it.
  (auth as unknown as {refuseIfLocked: () => Promise<void>}).refuseIfLocked =
    async () => {};
  await db.query(
    "UPDATE users SET locked_until = now() + interval '10 minutes' WHERE email='gd@x.gov'",
  );
  await nextStep(later =>
    assert.rejects(
      () => auth.verifyTotp(s, currentCode(secret, later), 'login'),
      (e: {code?: string}) => e.code === 'locked',
    ),
  );
});

test('two requests with the same right authenticator code cannot both sign in', async () => {
  const {auth, secret, pendingSession} = await enrolledReviewer('rp@x.gov');
  const a = await pendingSession();
  const b = await pendingSession();
  const out = await nextStep(later =>
    Promise.allSettled([
      auth.verifyTotp(a, currentCode(secret, later), 'login'),
      auth.verifyTotp(b, currentCode(secret, later), 'login'),
    ]),
  );
  assert.equal(out.filter(o => o.status === 'fulfilled').length, 1);
});

test('two requests with the same recovery code cannot both sign in', async () => {
  const {auth, codes, pendingSession} = await enrolledReviewer('rr@x.gov');
  const a = await pendingSession();
  const b = await pendingSession();
  const out = await Promise.allSettled([
    auth.verifyRecovery(a, codes[0]),
    auth.verifyRecovery(b, codes[0]),
  ]);
  assert.equal(out.filter(o => o.status === 'fulfilled').length, 1);
});

test('audit log is append-only and tampering is detected', async () => {
  const {db, audit} = await setup();
  await audit.append({action: 'a', outcome: 'success'});
  await audit.append({action: 'b', outcome: 'success'});
  await assert.rejects(
    () => db.query("UPDATE audit_log SET action='x'"),
    /append-only/,
  );
  await assert.rejects(() => db.query('DELETE FROM audit_log'), /append-only/);
  assert.equal((await audit.verify()).ok, true);
});

test('config invariants: a service account may never hold decision permissions', async () => {
  const {validateInvariants} = await import('../server/config.js');
  const cfg = loadStateConfig();
  cfg.roles.service_adapter.permissions.push('case:clear');
  assert.ok(validateInvariants(cfg).some(e => e.includes('service role')));
  const cfg2 = loadStateConfig();
  cfg2.humanGates[0].systemMayDecide = true;
  assert.ok(validateInvariants(cfg2).some(e => e.includes('systemMayDecide')));
});
