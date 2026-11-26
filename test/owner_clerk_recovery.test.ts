// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Verifies explicit owner Clerk recovery preserves credentials, authorization and application MFA.
 * @module owner_clerk_recovery.test
 * @remarks
 * Data handled: test emails, password hashes and provider identifiers in isolated test storage.
 * Access: exercises trusted operator recovery only; no real provider calls or account changes.
 */
import assert from 'node:assert/strict';
import {pbkdf2Sync} from 'node:crypto';
import {test} from 'node:test';
import {apiEnv} from './support.js';
import {createTestActor} from './actor_fixture.js';
import {hashPassword} from '../server/auth/crypto.js';
import {claimSoftwareOwner} from '../server/auth/software_owner.js';
import {ClerkAccounts} from '../server/auth/clerk.js';
import {
  ownerClerkDigest,
  recoverOwnerClerk,
  type OwnerClerkDirectory,
  type OwnerClerkIdentity,
} from '../server/auth/owner_clerk_recovery.js';

test('password import preserves the native password without recovering plaintext', async () => {
  const password = 'Synthetic-only-import-check-2026!';
  const native = await hashPassword(password);
  const [scheme, rounds, salt, digest] = ownerClerkDigest(native).split('$');
  assert.equal(scheme, 'pbkdf2_sha512_hex');
  assert.equal(
    pbkdf2Sync(
      password,
      Buffer.from(salt, 'hex'),
      Number(rounds),
      64,
      'sha512',
    ).toString('hex'),
    digest,
  );
  for (const invalid of [
    '',
    'scrypt$legacy',
    native + '$extra',
    native.replace('pbkdf2-sha512', 'unknown'),
  ])
    assert.throws(() => ownerClerkDigest(invalid));
});

test('trusted recovery is idempotent, owner-only, agency-bound and preserves MFA', async t => {
  const e = await apiEnv(cfg => {
    cfg.softwareOwnership.localSignIn = true;
    cfg.auth.password.pbkdf2Iterations = 210_000;
  });
  // support.ts resets the isolated database after every native subtest.
  // Keep these sequential checks inside one test-owned fixture.
  const check = async (label: string, run: () => Promise<void>) => {
    t.diagnostic(label);
    await run();
  };
  const ownerActor = await createTestActor(e, {
    email: 'owner@example.test',
    name: 'Test software owner',
    roles: ['system_admin'],
  });
  const ordinaryActor = await createTestActor(e, {
    email: 'policy@example.test',
    name: 'Test policy staff',
    roles: ['policy_staff'],
  });
  const email = ownerActor.email;
  const args = {
    email,
    issuer: 'https://test-owner.clerk.accounts.dev',
    confirm: true as const,
    createIfMissing: true,
  };
  const identity: OwnerClerkIdentity = {
    id: 'user_testowner',
    banned: false,
    locked: false,
    verifiedEmails: [email],
  };
  let providerUsers: OwnerClerkIdentity[] = [];
  let creations = 0;
  const directory: OwnerClerkDirectory = {
    find() {
      return Promise.resolve(providerUsers);
    },
    create(_email, digest) {
      assert.match(digest, /^pbkdf2_sha512_hex\$/);
      creations++;
      providerUsers = [identity];
      return Promise.resolve(identity);
    },
  };
  const recover = (
    overrides = {},
    agency = e.cfg.agencyId,
    provider = directory,
  ) =>
    recoverOwnerClerk(e.db, e.audit, agency, provider, {...args, ...overrides});
  try {
    await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, email);
    // Enroll the same passkey flow normal sign-in uses before recovery.
    await ownerActor.signIn();
    const ownerId = ownerActor.id;
    const before = (
      await e.db.query(
        'SELECT password_hash,status,must_change_password FROM users WHERE id=$1',
        [ownerId],
      )
    ).rows;
    const roles = (
      await e.db.query(
        'SELECT role_id FROM user_roles WHERE user_id=$1 ORDER BY role_id',
        [ownerId],
      )
    ).rows;
    const keys = (
      await e.db.query('SELECT id FROM webauthn_credentials WHERE user_id=$1', [
        ownerId,
      ])
    ).rows;
    assert.ok(keys.length);

    await check(
      'ordinary accounts and other agencies cannot invoke owner recovery',
      async () => {
        await assert.rejects(
          recover({email: ordinaryActor.email}),
          /software owner/,
        );
        await assert.rejects(recover({}, 'another-agency'), /software owner/);
        await assert.rejects(recover({confirm: false}));
        await assert.rejects(recover({issuer: 'http://untrusted.example'}));
        await assert.rejects(
          recover({createIfMissing: false}),
          /Explicit creation/,
        );
        assert.equal(creations, 0);
      },
    );
    await check(
      'unverified, blocked and ambiguous provider identities cannot acquire access',
      async () => {
        for (const users of [
          [{...identity, verifiedEmails: []}],
          [{...identity, banned: true}],
          [{...identity, locked: true}],
          [identity, {...identity, id: 'user_duplicate'}],
        ]) {
          await assert.rejects(
            recover({}, e.cfg.agencyId, {
              ...directory,
              find() {
                return Promise.resolve(users);
              },
            }),
          );
        }
        assert.equal(
          (await e.db.query('SELECT * FROM clerk_identities')).rows.length,
          0,
        );
        await e.db.query(
          'INSERT INTO clerk_identities (agency_id,issuer,subject,user_id) VALUES ($1,$2,$3,$4)',
          [
            e.cfg.agencyId,
            args.issuer,
            identity.id,
            ordinaryActor.id,
          ],
        );
        try {
          await assert.rejects(
            recover({}, e.cfg.agencyId, {
              ...directory,
              find() {
                return Promise.resolve([identity]);
              },
            }),
            /another account/,
          );
        } finally {
          await e.db.query(
            'DELETE FROM clerk_identities WHERE issuer=$1 AND subject=$2',
            [args.issuer, identity.id],
          );
        }
      },
    );
    await check(
      'creation links the same owner without changing credentials, roles or passkeys',
      async () => {
        assert.deepEqual(await recover(), {changed: true, created: true});
        assert.deepEqual(
          (
            await e.db.query(
              'SELECT password_hash,status,must_change_password FROM users WHERE id=$1',
              [ownerId],
            )
          ).rows,
          before,
        );
        assert.deepEqual(
          (
            await e.db.query(
              'SELECT role_id FROM user_roles WHERE user_id=$1 ORDER BY role_id',
              [ownerId],
            )
          ).rows,
          roles,
        );
        assert.deepEqual(
          (
            await e.db.query(
              'SELECT id FROM webauthn_credentials WHERE user_id=$1',
              [ownerId],
            )
          ).rows,
          keys,
        );
        assert.deepEqual(await recover(), {changed: false, created: false});
        assert.equal(creations, 1);
        const audit = (
          await e.db.query<{detail: string}>(
            "SELECT detail FROM audit_log WHERE action='auth.clerk.link'",
          )
        ).rows;
        assert.equal(audit.length, 1);
        assert.equal(
          (JSON.parse(audit[0].detail) as {via: string}).via,
          'trusted_owner_recovery',
        );
        const accounts = new ClerkAccounts(
          e.db,
          e.audit,
          e.auth,
          e.cfg.agencyId,
        );
        const signIn = await accounts.signIn(
          {
            issuer: args.issuer,
            subject: identity.id,
            sessionId: 'sess_test',
            expiresAt: new Date(Date.now() + 60_000),
          },
          {},
        );
        assert.equal(
          signIn.stage,
          'pending',
          'Clerk does not bypass application MFA',
        );
      },
    );
    await check(
      'a different link is never substituted during a rerun',
      async () => {
        await assert.rejects(
          recover({issuer: 'https://other.clerk.accounts.dev'}),
          /another Clerk instance/,
        );
        await assert.rejects(
          recover({}, e.cfg.agencyId, {
            ...directory,
            find() {
              return Promise.resolve([{...identity, id: 'user_different'}]);
            },
          }),
          /different Clerk identity/,
        );
      },
    );
  } finally {
    await e.app.close();
    await e.db.close();
  }
});
