// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Creates the first agency administrator (a role holding user:admin, from the settings), only while no active account in the agency holds such a role. With --security-manager it instead creates the agency's first security manager (the role that decides gate HG-14, read from the settings), only while no active account in the agency holds that role, so a role request has someone to approve it. Either can run first, and the same runs recover an agency whose holders were all turned off. The count and the new account share one transaction under a per-agency advisory lock. Other agencies in the same database do not count, because the migration login it runs as can see every agency's rows. It prints a one-time password, which the person must change at first sign-in, and the sign-in then asks them to enrol a second factor. The account's creation is written to the audit log.
 * @module scripts/create_admin
 * @see HG-14; docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: the administrator's or security manager's name and email address; an initial password stored only as a hash. Generated passwords print once in interactive setup; --password-from-env reads QCP_OWNER_INITIAL_PASSWORD and never prints it.
 * Access: run by whoever deploys the system, with the same DATABASE_URL (or QCP_DB_DIR) and data key as the server; it creates the first administrator or the agency's first security manager, so it is not exposed over the network.
 */
import {randomBytes} from 'node:crypto';
import {
  loadStateConfig,
  roleName,
  type AgencyConfig,
} from '../server/config.js';
import {openDbFromEnv, type Queryable} from '../server/db/client.js';
import {bindAgency} from '../server/db/agency.js';
import {loadDataKey} from '../server/auth/crypto.js';
import {Audit} from '../server/audit/chain.js';
import {AuthService} from '../server/auth/service.js';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';

/** Operator-supplied values are validated before any database work or account write. */
const firstAccountInput = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  name: z.string().trim().min(1).max(120),
  securityManager: z.boolean(),
});

/** How many users one agency has. Filtered by agency, because the migration login sees every agency's rows. */
export async function usersInAgency(
  db: Queryable,
  agencyId: string,
): Promise<number> {
  const r = (
    await db.query<{n: number}>(
      'SELECT COUNT(*)::int AS n FROM users WHERE agency_id = $1',
      [agencyId],
    )
  ).rows[0];
  return Number(r?.n ?? 0);
}

/** How many active accounts in one agency hold any of these roles. Filtered by agency, as usersInAgency is. A turned-off holder cannot decide anything, so it does not count. */
export async function activeHoldersInAgency(
  db: Queryable,
  agencyId: string,
  roles: string[],
): Promise<number> {
  const r = (
    await db.query<{n: number}>(
      "SELECT COUNT(DISTINCT u.id)::int AS n FROM users u JOIN user_roles ur ON ur.user_id = u.id WHERE u.agency_id = $1 AND u.status = 'active' AND ur.role_id = ANY($2)",
      [agencyId, roles],
    )
  ).rows[0];
  return Number(r?.n ?? 0);
}

/** A refusal raised inside the account's transaction, so the count and the new account never disagree. */
class Refused extends Error {}

/**
 * Creates the agency's first administrator (a role holding user:admin, from the settings) while no active account holds such a role, or, with `securityManager`, its first security manager (the role that decides gate HG-14, from the settings) while no active account holds that role.
 * Either can run first. The same runs recover an agency whose administrators or security managers were all turned off.
 * The lock, the count and the new account share one transaction (a per-agency advisory lock), so two runs at once cannot both pass. Generated passwords are returned once for private interactive setup. A supplied password is never returned; refusal returns its reason.
 */
interface CreateAccountRefusal {
  refused: string;
}
interface CreatedAccountWithGeneratedPassword {
  password: string;
  role: string;
}
interface CreatedAccountWithSuppliedPassword {
  role: string;
}

export function createFirstAccount(
  cfg: AgencyConfig,
  auth: AuthService,
  a: {email: string; name: string; securityManager: boolean},
  initialPassword: string,
): Promise<CreatedAccountWithSuppliedPassword | CreateAccountRefusal>;
export function createFirstAccount(
  cfg: AgencyConfig,
  auth: AuthService,
  a: {email: string; name: string; securityManager: boolean},
  initialPassword?: undefined,
): Promise<CreatedAccountWithGeneratedPassword | CreateAccountRefusal>;
export async function createFirstAccount(
  cfg: AgencyConfig,
  auth: AuthService,
  a: {email: string; name: string; securityManager: boolean},
  initialPassword?: string,
): Promise<
  | CreatedAccountWithGeneratedPassword
  | CreatedAccountWithSuppliedPassword
  | CreateAccountRefusal
> {
  a = firstAccountInput.parse(a);
  const adminRoles = Object.entries(cfg.roles)
    .filter(([, def]) => def.permissions.includes('user:admin'))
    .map(([id]) => id);
  const role = a.securityManager
    ? auth.policy.gate('HG-14').requiredRole
    : adminRoles[0];
  const guard = async (tx: Queryable) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `create_admin:${cfg.agencyId}`,
    ]);
    // Each role is made only while nobody active holds it, so the script also recovers an agency whose holders were all turned off.
    const n = await activeHoldersInAgency(
      tx,
      cfg.agencyId,
      a.securityManager ? [role] : adminRoles,
    );
    if (n > 0)
      throw new Refused(
        a.securityManager
          ? `Refusing: agency ${cfg.agencyId} already has ${n} active ${roleName(cfg, role)} accounts. Give the role to more people on the Accounts page, where a second person approves it.`
          : `Refusing: agency ${cfg.agencyId} already has ${n} active ${roleName(cfg, role)} accounts. Make more administrators on the Accounts page, where a second person approves the role.`,
      );
  };
  const password = initialPassword ?? randomBytes(18).toString('base64url');
  try {
    await auth.createUser({
      email: a.email,
      name: a.name,
      password,
      roles: [role],
      mustChange: true,
      guard,
      auditVia: 'create_admin',
    });
  } catch (e) {
    if (e instanceof Refused) return {refused: e.message};
    throw e;
  }
  // A caller supplying a secret gets only the non-sensitive result. In
  // particular, the environment-backed CLI cannot accidentally log it.
  return initialPassword !== undefined ? {role} : {password, role};
}

// Run only when started as a script, not when a test imports it. fileURLToPath decodes spaces and other escaped characters in the path.
if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? '')) {
  const arg = (name: string) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const email = arg('email'),
    name = arg('name');
  if (!email || !name) {
    console.error(
      'usage: npm run admin:create -- --email <address> --name "<full name>" [--security-manager]',
    );
    process.exit(2);
  }
  const fromEnv = process.argv.includes('--password-from-env');
  const initialPassword = fromEnv
    ? process.env.QCP_OWNER_INITIAL_PASSWORD
    : undefined;
  if (fromEnv && !initialPassword) {
    console.error(
      'The initial password secret is missing. No account was created.',
    );
    process.exit(2);
  }
  // Do not even open/migrate the destination for malformed operator input.
  const input = firstAccountInput.parse({
    email,
    name,
    securityManager: process.argv.includes('--security-manager'),
  });
  const cfg = loadStateConfig();
  const db = await openDbFromEnv();
  try {
    // The first administrator may be made with the migration login on a new database; the server itself must use the app login afterwards.
    await bindAgency(db, cfg.agencyId, {allowMigrationLogin: true});
    const auth = new AuthService(
      db,
      cfg,
      new Audit(db, cfg.agencyId),
      loadDataKey(cfg.environment),
    );
    const r = fromEnv
      ? await createFirstAccount(cfg, auth, input, initialPassword!)
      : await createFirstAccount(cfg, auth, input);
    if ('refused' in r) {
      console.error(r.refused);
      process.exitCode = 1;
    } else if ('password' in r && typeof r.password === 'string')
      // This generated credential is printed only by the private interactive
      // admin:create path; the environment-backed setup returns no password.
      console.log(
        `Created ${email} with the role ${roleName(cfg, r.role)}.\nOne-time password (shown once, change it at first sign-in): ${r.password}`,
      );
    else
      console.log(
        `Created the account with the role ${roleName(cfg, r.role)}. The initial password was supplied securely and was not printed. Change it and enroll a passkey at first sign-in.`,
      );
  } catch (e) {
    console.error((e as Error).message);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
