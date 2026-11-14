// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Explicit operator recovery linking an existing software owner to the configured Clerk instance.
 * @module auth/owner_clerk_recovery
 * @remarks
 * Data handled: owner email, existing password hash and verified provider identifiers; never plaintext passwords.
 * Access: trusted operator only, never a network route. Preserves roles, native credentials and MFA.
 */
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {Db} from '../db/client.js';
import {one} from '../db/client.js';
import type {Audit} from '../audit/chain.js';

export interface OwnerClerkIdentity {
  id: string;
  banned: boolean;
  locked: boolean;
  verifiedEmails: string[];
}

export interface OwnerClerkDirectory {
  find(email: string): Promise<OwnerClerkIdentity[]>;
  create(email: string, digest: string): Promise<OwnerClerkIdentity>;
}

/** Convert only the supported native hash; never recover or reset a password. */
export function ownerClerkDigest(stored: string): string {
  const parts = stored.split('$');
  if (
    parts.length !== 4 ||
    parts[0] !== 'pbkdf2-sha512' ||
    !/^[1-9]\d{4,7}$/.test(parts[1]) ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(parts[2]) ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(parts[3])
  )
    throw new Error(
      'Owner credential cannot be imported without a password reset.',
    );
  const salt = Buffer.from(parts[2], 'base64');
  const hash = Buffer.from(parts[3], 'base64');
  if (salt.length !== 16 || hash.length !== 64)
    throw new Error('Owner credential has an unsupported format.');
  return `pbkdf2_sha512_hex$${parts[1]}$${salt.toString('hex')}$${hash.toString('hex')}`;
}

const inputSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  issuer: z
    .string()
    .url()
    .refine(value => {
      const url = new URL(value);
      return url.protocol === 'https:' && url.origin === value;
    }),
  confirm: z.literal(true),
  createIfMissing: z.boolean(),
});

/** Provider email matching is allowed only by this explicit, agency-bound owner operation. */
export async function recoverOwnerClerk(
  db: Db,
  audit: Audit,
  agencyId: string,
  directory: OwnerClerkDirectory,
  input: z.input<typeof inputSchema>,
): Promise<{changed: boolean; created: boolean}> {
  const args = inputSchema.parse(input);
  const result = await db.transaction(async tx => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `software-owner:${agencyId}`,
    ]);
    const owner = await one<{
      id: string;
      password_hash: string | null;
      must_change_password: boolean;
    }>(
      tx,
      `SELECT u.id,u.password_hash,u.must_change_password FROM users u
       WHERE u.agency_id=$1 AND u.email=$2 AND u.kind='human' AND u.status='active'
         AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role_id='software_owner')
       FOR UPDATE`,
      [agencyId, args.email],
    );
    if (!owner || owner.must_change_password)
      throw new Error(
        'An active, fully bootstrapped software owner is required.',
      );
    const prior = await one<{issuer: string; subject: string}>(
      tx,
      'SELECT issuer,subject FROM clerk_identities WHERE agency_id=$1 AND user_id=$2',
      [agencyId, owner.id],
    );
    // A different identity must never be replaced as an incidental recovery action.
    if (prior && prior.issuer !== args.issuer)
      throw new Error(
        'Owner is linked to another Clerk instance. Nothing was replaced.',
      );
    const identities = await directory.find(args.email);
    if (identities.length > 1)
      throw new Error('Ambiguous Clerk identity. Nothing was linked.');
    let identity = identities[0];
    let created = false;
    if (!identity) {
      if (prior || !args.createIfMissing || !owner.password_hash)
        throw new Error(
          'No matching Clerk identity. Explicit creation is required.',
        );
      identity = await directory.create(
        args.email,
        ownerClerkDigest(owner.password_hash),
      );
      created = true;
    }
    const verified = z
      .object({
        id: z.string().regex(/^user_[A-Za-z0-9]+$/),
        banned: z.literal(false),
        locked: z.literal(false),
        verifiedEmails: z.array(z.string().email()),
      })
      .parse(identity);
    if (
      !verified.verifiedEmails.some(email => email.toLowerCase() === args.email)
    )
      throw new Error(
        'Clerk must verify the exact owner email before linking.',
      );
    if (prior) {
      if (prior.subject !== verified.id)
        throw new Error(
          'Owner has a different Clerk identity. Nothing was replaced.',
        );
      return {changed: false, created: false};
    }
    const claimed = await one(
      tx,
      'SELECT user_id FROM clerk_identities WHERE issuer=$1 AND subject=$2',
      [args.issuer, verified.id],
    );
    if (claimed)
      throw new Error('Clerk identity already belongs to another account.');
    await tx.query(
      'INSERT INTO clerk_identities (agency_id,issuer,subject,user_id) VALUES ($1,$2,$3,$4)',
      [agencyId, args.issuer, verified.id, owner.id],
    );
    await tx.query(
      "INSERT INTO account_notices (id,agency_id,user_id,kind,message) VALUES ($1,$2,$3,'identity_linked',$4)",
      [
        randomUUID(),
        agencyId,
        owner.id,
        'Your Clerk sign-in was linked by an explicit software-owner recovery. Your platform password, roles and MFA were preserved.',
      ],
    );
    const notify = await audit.appendIn(tx, {
      actorId: owner.id,
      action: 'auth.clerk.link',
      resourceType: 'user',
      resourceId: owner.id,
      outcome: 'success',
      detail: {
        via: 'trusted_owner_recovery',
        providerUserCreated: created,
        credentialsPreserved: true,
        applicationMfaPreserved: true,
      },
    });
    return {changed: true, created, notify};
  });
  if ('notify' in result) result.notify?.();
  return {changed: result.changed, created: result.created};
}
