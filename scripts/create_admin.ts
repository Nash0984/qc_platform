// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Creates the first system administrator of one agency (the role holding user:admin, from the settings), on purpose and only once: it refuses if that agency already has a user. With --security-manager it instead creates the agency's first security manager (the role that decides gate HG-14, read from the settings), only after the agency has an active administrator and only while no active account in the agency holds that role, so the first role request has someone to approve it. The count and the new account share one transaction under a per-agency advisory lock. Other agencies in the same database do not count, because the migration login it runs as can see every agency's rows. It prints a one-time password, which the person must change at first sign-in, and the sign-in then asks them to enrol a second factor. The account's creation is written to the audit log.
 * @module scripts/create_admin
 * @see HG-14; docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: the administrator's or security manager's name and email address; a generated one-time password, shown once on the screen and stored only as a hash.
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
 * Creates the agency's first system administrator (when the agency has no account) or, with `securityManager`, its first security manager (the role that decides gate HG-14, read from the settings).
 * The security manager is made only after the agency has an active administrator (a role holding user:admin, from the settings) and only while no active account holds HG-14's role.
 * The lock, the count and the new account share one transaction (a per-agency advisory lock), so two runs at once cannot both pass. Returns the one-time password, or the reason it refused.
 */
export async function createFirstAccount(
  cfg: AgencyConfig,
  auth: AuthService,
  a: {email: string; name: string; securityManager: boolean},
): Promise<{password: string; role: string} | {refused: string}> {
  const adminRoles = Object.keys(cfg.roles).filter(r =>
    cfg.roles[r].permissions.includes('user:admin'),
  );
  const role = a.securityManager
    ? auth.policy.gate('HG-14').requiredRole
    : adminRoles[0];
  const guard = async (tx: Queryable) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `create_admin:${cfg.agencyId}`,
    ]);
    if (!a.securityManager) {
      const n = await usersInAgency(tx, cfg.agencyId);
      if (n > 0)
        throw new Refused(
          `Refusing: agency ${cfg.agencyId} already has ${n} users. Its first administrator can only be created when it has none; use the administrator screens after that.`,
        );
      return;
    }
    if (!(await activeHoldersInAgency(tx, cfg.agencyId, adminRoles)))
      throw new Refused(
        `Refusing: agency ${cfg.agencyId} has no active ${roleName(cfg, adminRoles[0])} yet. Create the first administrator first, without --security-manager.`,
      );
    const n = await activeHoldersInAgency(tx, cfg.agencyId, [role]);
    if (n > 0)
      throw new Refused(
        `Refusing: agency ${cfg.agencyId} already has ${n} active ${roleName(cfg, role)} accounts. Give the role to more people on the Accounts page, where a second person approves it.`,
      );
  };
  const password = randomBytes(18).toString('base64url');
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
  return {password, role};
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
  const cfg = loadStateConfig();
  const db = await openDbFromEnv();
  try {
    // The first administrator may be made with the migration login on a new database; the server itself must use the app login afterwards.
    await bindAgency(db, cfg.agencyId, {allowMigrationLogin: true});
    const auth = new AuthService(
      db,
      cfg,
      new Audit(db, cfg.agencyId),
      loadDataKey(),
    );
    const r = await createFirstAccount(cfg, auth, {
      email,
      name,
      securityManager: process.argv.includes('--security-manager'),
    });
    if ('refused' in r) {
      console.error(r.refused);
      process.exitCode = 1;
    } else
      console.log(
        `Created ${email} with the role ${roleName(cfg, r.role)}.\nOne-time password (shown once, change it at first sign-in): ${r.password}`,
      );
  } catch (e) {
    console.error((e as Error).message);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
