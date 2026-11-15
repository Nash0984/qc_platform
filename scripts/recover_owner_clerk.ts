// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Links a confirmed software owner to Clerk using the target application's configured instance.
 * @module scripts/recover_owner_clerk
 * @remarks
 * Data handled: owner email, password hash and provider identity; never prints credentials or account identifiers.
 * Access: trusted operator with explicit agency, environment and confirmation; not an HTTP endpoint.
 */
import {parseArgs} from 'node:util';
import {createClerkClient, type User} from '@clerk/backend';
import {parsePublishableKey, publishableKeyFromHost} from '@clerk/shared/keys';
import {loadStateConfig} from '../server/config.js';
import {openDbFromEnv} from '../server/db/client.js';
import {bindAgency} from '../server/db/agency.js';
import {Audit} from '../server/audit/chain.js';
import {recoverOwnerClerk} from '../server/auth/owner_clerk_recovery.js';

const {values} = parseArgs({
  options: {
    email: {type: 'string'},
    agency: {type: 'string'},
    environment: {type: 'string'},
    'confirm-owner-link': {type: 'boolean'},
    'create-clerk-user': {type: 'boolean'},
  },
});
const cfg = loadStateConfig();
if (
  !values.email ||
  !values['confirm-owner-link'] ||
  values.agency !== cfg.agencyId ||
  values.environment !== cfg.environment
) {
  console.error(
    'Confirm --email, --agency, --environment and --confirm-owner-link. Add --create-clerk-user only for an explicitly authorized password-hash migration.',
  );
  process.exitCode = 2;
} else {
  const host = new URL(
    process.env.BASE_URL ?? `https://${process.env.REPLIT_DEV_DOMAIN}`,
  ).hostname;
  const publishableKey = publishableKeyFromHost(
    host,
    process.env.CLERK_PUBLISHABLE_KEY,
  );
  const frontendApi = parsePublishableKey(publishableKey)?.frontendApi;
  if (!frontendApi || !process.env.CLERK_SECRET_KEY)
    throw new Error('The target application must have Clerk configured.');
  const clerk = createClerkClient({
    secretKey: process.env.CLERK_SECRET_KEY,
    publishableKey,
  });
  const identity = (user: User) => ({
    id: user.id,
    banned: user.banned,
    locked: user.locked,
    verifiedEmails: user.emailAddresses
      .filter(email => email.verification?.status === 'verified')
      .map(email => email.emailAddress),
  });
  const db = await openDbFromEnv(process.env, {
    production:
      cfg.environment === 'production' || process.env.NODE_ENV === 'production',
  });
  try {
    await bindAgency(db, cfg.agencyId, {
      allowMigrationLogin: process.env.NODE_ENV !== 'production',
    });
    const result = await recoverOwnerClerk(
      db,
      new Audit(db, cfg.agencyId, cfg.softwareOwnership.soloApproval),
      cfg.agencyId,
      {
        async find(email) {
          const users = await clerk.users.getUserList({
            emailAddress: [email],
            limit: 2,
          });
          if (users.totalCount > 1)
            throw new Error('Ambiguous provider identity.');
          return users.data.map(identity);
        },
        async create(email, digest) {
          return identity(
            await clerk.users.createUser({
              emailAddress: [email],
              passwordDigest: digest,
              passwordHasher: 'pbkdf2_sha512_hex',
            }),
          );
        },
      },
      {
        email: values.email,
        issuer: `https://${frontendApi}`,
        confirm: true,
        createIfMissing: values['create-clerk-user'] === true,
      },
    );
    console.log(
      JSON.stringify({
        ownerClerkRecovery: 'passed',
        ...result,
        nativePasswordAndMfaPreserved: true,
      }),
    );
  } catch {
    console.error(
      'Owner Clerk recovery failed. No credentials were printed. Verify the exact target, account status, supported password format and provider identity; no existing link was replaced.',
    );
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
