// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Exercises private-practice password recovery with one-time email links, account privacy, lockout clearing and session revocation.
 * @module practice_password_reset.test
 * @remarks Data handled: invented accounts and credentials in a disposable database and in-memory mailbox.
 * Access: public recovery endpoints; no authentication bypass or live email.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiEnv} from './support.js';
import {createTestActor, randomPassword} from './actor_fixture.js';
import {sha256} from '../server/auth/crypto.js';

test(
  'practice password recovery is generic, one-use, and preserves the second factor',
  {timeout: 120_000},
  async () => {
    const messages: {
      email: string;
      code: string;
      subject: string;
      text: string;
    }[] = [];
    const e = await apiEnv(
      c => {
        c.auth.practiceRegistration = true;
      },
      undefined,
      undefined,
      {
        send: (email, code, message) => {
          messages.push({
            email,
            code,
            subject: message?.subject ?? '',
            text: message?.text ?? '',
          });
          return Promise.resolve();
        },
      },
    );
    try {
      const email = 'recovery@example.test';
      const oldPassword = randomPassword(email);
      const newPassword = randomPassword(`${email}-new`);
      const registered = await e.call(
        {},
        'POST',
        '/api/auth/practice/request',
        {email},
      );
      assert.equal(registered.status, 200);
      const verificationCode = messages[0].code;
      assert.equal(
        (
          await e.call({}, 'POST', '/api/auth/practice/verify', {
            token: verificationCode,
            password: oldPassword,
          })
        ).status,
        200,
      );
      const session = await e.signin(email, oldPassword);
      const before = (await e.call(session, 'GET', '/api/auth/me')).json as {
        authenticated: boolean;
        practice: boolean;
        user: {id: string};
      };
      assert.equal(before.authenticated, true);
      assert.equal(before.practice, true);
      const staff = await createTestActor(e, {
        email: 'staff-password-reset@example.test',
        name: 'Staff account',
        roles: ['trainer'],
      });
      const owner = await createTestActor(e, {
        email: 'owner-password-reset@example.test',
        name: 'Software owner account',
        roles: ['trainer'],
      });
      await e.db.query(
        "INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'software_owner')",
        [owner.id],
      );
      await e.db.query(
        `INSERT INTO users (id, agency_id, email, display_name, kind, status, provisioned_by, password_hash)
         VALUES ($1,$2,'federated-staff@example.test','Federated Staff','human','active','sign_in',NULL)`,
        ['00000000-0000-4000-8000-00000000fed1', e.cfg.agencyId],
      );

      const request = (address: string) =>
        e.call({}, 'POST', '/api/auth/password-reset/request', {
          email: address,
        });
      const known = await request(email);
      const unknown = await request('no-account@example.test');
      const federatedRequest = await request('federated-staff@example.test');
      const staffRequest = await request(staff.email);
      const ownerRequest = await e.call(
        {},
        'POST',
        '/api/auth/practice/password-reset/request',
        {email: owner.email},
      );
      assert.equal(known.status, 200);
      assert.deepEqual(known.json, unknown.json);
      assert.deepEqual(known.json, federatedRequest.json);
      assert.deepEqual(known.json, staffRequest.json);
      assert.deepEqual(known.json, ownerRequest.json);
      assert.equal(messages[1].subject, 'Reset your QC Platform password');
      assert.match(
        messages[1].text,
        new RegExp(`/#/password-reset/${messages[1].code}`),
      );
      assert.match(messages[1].text, /expires in 30 minutes and works once/);
      assert.equal(messages[1].email, email);
      const knownChallenge = (
        await e.db.query<{token_hash: string; user_id: string | null}>(
          'SELECT token_hash,user_id FROM practice_password_reset_challenges WHERE user_id=$1',
          [before.user.id],
        )
      ).rows[0];
      assert.equal(knownChallenge.token_hash, sha256(messages[1].code));
      const unknownChallenge = (
        await e.db.query<{user_id: string | null}>(
          'SELECT user_id FROM practice_password_reset_challenges WHERE token_hash=$1',
          [sha256(messages[2].code)],
        )
      ).rows[0];
      assert.equal(unknownChallenge.user_id, null);
      // Agency-managed federated accounts (OIDC/SAML/SCIM) are never eligible for local password recovery.
      const federatedChallenge = (
        await e.db.query<{user_id: string | null}>(
          'SELECT user_id FROM practice_password_reset_challenges WHERE token_hash=$1',
          [sha256(messages[3].code)],
        )
      ).rows[0];
      assert.equal(federatedChallenge.user_id, null);
      // Local password-backed staff accounts ARE eligible for standard local password recovery.
      const staffChallenge = (
        await e.db.query<{user_id: string | null}>(
          'SELECT user_id FROM practice_password_reset_challenges WHERE token_hash=$1',
          [sha256(messages[4].code)],
        )
      ).rows[0];
      assert.equal(staffChallenge.user_id, staff.id);
      // Software owner accounts are excluded from unauthenticated email password recovery.
      const ownerChallenge = (
        await e.db.query<{user_id: string | null}>(
          'SELECT user_id FROM practice_password_reset_challenges WHERE token_hash=$1',
          [sha256(messages[5].code)],
        )
      ).rows[0];
      assert.equal(ownerChallenge.user_id, null);
      const columns = await e.db.query<{column_name: string}>(
        `SELECT column_name FROM information_schema.columns
         WHERE table_name='practice_password_reset_challenges'`,
      );
      assert.equal(
        columns.rows.some(row => row.column_name === 'email'),
        false,
      );

      const sentBeforeCooldown = messages.length;
      const cooldown = await request(email);
      assert.deepEqual(cooldown.json, known.json);
      assert.equal(messages.length, sentBeforeCooldown);

      const completed = await e.call(
        {},
        'POST',
        '/api/auth/practice/password-reset/complete',
        {token: messages[1].code, password: newPassword},
      );
      assert.deepEqual(completed.json, {ok: true, notificationSent: true});
      assert.equal(
        messages.at(-1)?.subject,
        'Your QC Platform password was changed',
      );
      const oldSession = (await e.call(session, 'GET', '/api/auth/me'))
        .json as {authenticated: boolean};
      assert.equal(oldSession.authenticated, false);
      assert.equal(
        (
          await e.call(
            {},
            'POST',
            '/api/auth/practice/password-reset/complete',
            {
              token: messages[1].code,
              password: newPassword,
            },
          )
        ).status,
        400,
      );
      assert.equal(
        (
          await e.call(
            {},
            'POST',
            '/api/auth/practice/password-reset/complete',
            {
              token: messages[2].code,
              password: newPassword,
            },
          )
        ).status,
        400,
      );
      assert.equal(
        (
          await e.call(
            {},
            'POST',
            '/api/auth/practice/password-reset/complete',
            {
              token: messages[3].code,
              password: randomPassword(`${staff.email}-reset`),
            },
          )
        ).status,
        400,
      );
      const renewed = await e.signin(email, newPassword);
      const after = (await e.call(renewed, 'GET', '/api/auth/me')).json as {
        authenticated: boolean;
        practice: boolean;
      };
      assert.equal(after.authenticated, true);
      assert.equal(after.practice, true);
      assert.ok(await staff.signIn());
      const resetAudit = await e.db.query<{outcome: string}>(
        `SELECT outcome FROM audit_log
         WHERE action='practice.password_reset' AND resource_id=$1`,
        [before.user.id],
      );
      assert.deepEqual(resetAudit.rows, [{outcome: 'success'}]);
    } finally {
      await e.app.close();
      await e.db.close();
    }
  },
);

test(
  'practice password recovery rejects expired links and reports delivery failure',
  {timeout: 90_000},
  async () => {
    let failDelivery = false;
    const codes: string[] = [];
    const e = await apiEnv(
      c => {
        c.auth.practiceRegistration = true;
      },
      undefined,
      undefined,
      {
        send: (_email, code) => {
          codes.push(code);
          if (failDelivery) throw new Error('mail rejected');
          return Promise.resolve();
        },
      },
    );
    try {
      const email = 'expired@example.test';
      const signupRequest = await e.call(
        {},
        'POST',
        '/api/auth/practice/request',
        {email},
      );
      assert.equal(signupRequest.status, 200);
      assert.equal(
        (
          await e.call({}, 'POST', '/api/auth/practice/verify', {
            token: codes[0],
            password: randomPassword(email),
          })
        ).status,
        200,
      );
      const request = (email: string) =>
        e.call({}, 'POST', '/api/auth/practice/password-reset/request', {
          email,
        });
      const expired = await request(email);
      assert.equal(expired.status, 200);
      const code = codes[1];
      await e.db.query(
        `UPDATE practice_password_reset_challenges
         SET expires_at=now()-interval '1 minute'
         WHERE token_hash=$1`,
        [sha256(code)],
      );
      assert.equal(
        (
          await e.call(
            {},
            'POST',
            '/api/auth/practice/password-reset/complete',
            {token: code, password: randomPassword('expired-reset')},
          )
        ).status,
        400,
      );
      failDelivery = true;
      assert.equal(
        (await request('delivery-failure@example.test')).status,
        503,
      );
      const failed = await e.db.query<{consumed_at: Date | null}>(
        `SELECT consumed_at FROM practice_password_reset_challenges
         WHERE token_hash=$1`,
        [sha256(codes[2])],
      );
      assert.equal(failed.rows.length, 1);
      assert.ok(failed.rows[0].consumed_at);
    } finally {
      await e.app.close();
      await e.db.close();
    }
  },
);
