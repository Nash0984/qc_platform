// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Creates the first system administrator of one agency, on purpose and only once: it refuses if that agency already has a user. Other agencies in the same database do not count, because the migration login it runs as can see every agency's rows. It prints a one-time password, which the administrator must change at first sign-in, and the sign-in then asks them to enrol a second factor.
 * @module scripts/create_admin
 * @see docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: the administrator's name and email address; a generated one-time password, shown once on the screen and stored only as a hash.
 * Access: run by whoever deploys the system, with the same DATABASE_URL (or QCP_DB_DIR) and data key as the server; it creates a system_admin, so it is not exposed over the network.
 */
import {randomBytes} from 'node:crypto';
import {loadStateConfig} from '../server/config.js';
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
      'usage: npm run admin:create -- --email <address> --name "<full name>"',
    );
    process.exit(2);
  }
  const cfg = loadStateConfig();
  const db = await openDbFromEnv();
  try {
    // The first administrator may be made with the migration login on a new database; the server itself must use the app login afterwards.
    await bindAgency(db, cfg.agencyId, {allowMigrationLogin: true});
    const n = await usersInAgency(db, cfg.agencyId);
    if (n > 0) {
      console.error(
        `Refusing: agency ${cfg.agencyId} already has ${n} users. Its first administrator can only be created when it has none; use the administrator screens after that.`,
      );
      process.exitCode = 1;
    } else {
      const password = randomBytes(18).toString('base64url');
      const auth = new AuthService(
        db,
        cfg,
        new Audit(db, cfg.agencyId),
        loadDataKey(),
      );
      await auth.createUser({
        email,
        name,
        password,
        roles: ['system_admin'],
        mustChange: true,
      });
      console.log(
        `Created system administrator ${email}.\nOne-time password (shown once, change it at first sign-in): ${password}`,
      );
    }
  } catch (e) {
    console.error((e as Error).message);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
