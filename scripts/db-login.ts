// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Makes a database login with SQL (so it does not join neon_superuser and skip row rules), maps it to an agency and a purpose (app, reporting or audit read), and grants it that purpose's group role. Run once per login with the owner login; the password comes from DB_LOGIN_PASSWORD and is never printed.
 * @module scripts/db-login
 * @see S-22
 * @see docs/DATABASE.md
 * @remarks
 * Data handled: none - writes the login-to-agency map (a role name and an agency id) and a login password read from the environment; no household data.
 * Access: the database owner only; the app, reporting and audit-read logins cannot change the map.
 */
import { openDbFromEnv } from "../src/db/client.js";

const GROUP = {
  app: "qcp_app",
  reporting: "qcp_reporting",
  audit_read: "qcp_audit_read",
} as const;
const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const login = arg("login"),
  agency = arg("agency"),
  purpose = arg("purpose") as keyof typeof GROUP | undefined;
if (
  !login ||
  !agency ||
  !purpose ||
  !Object.hasOwn(GROUP, purpose) ||
  !/^[a-z_][a-z0-9_]*$/.test(login)
) {
  console.error(
    "usage: npm run db:login -- --login <role name, lower case> --agency <agency id> --purpose app|reporting|audit_read",
  );
  process.exit(2);
}
const db = await openDbFromEnv();
try {
  const found = (
    await db.query<{ bypass: boolean }>(
      "SELECT rolbypassrls OR rolsuper AS bypass FROM pg_roles WHERE rolname = $1",
      [login],
    )
  ).rows[0];
  if (found?.bypass)
    throw new Error(
      `${login} skips row rules (it was probably made in Neon's console, which adds it to neon_superuser). Remove it and run this script with a new name.`,
    );
  if (!found) {
    const pw = process.env.DB_LOGIN_PASSWORD;
    if (!pw || pw.length < 24)
      throw new Error(
        "Set DB_LOGIN_PASSWORD (at least 24 characters) for the new login.",
      );
    await db.exec(
      `CREATE ROLE ${login} LOGIN NOBYPASSRLS PASSWORD '${pw.replace(/'/g, "''")}'`,
    );
  }
  await db.transaction(async (tx) => {
    await tx.query(`GRANT ${GROUP[purpose]} TO ${login}`);
    await tx.query(
      `INSERT INTO db_login_agency (role_name, agency_id, purpose) VALUES ($1, $2, $3)
                    ON CONFLICT (role_name) DO UPDATE SET agency_id = EXCLUDED.agency_id, purpose = EXCLUDED.purpose`,
      [login, agency, purpose],
    );
  });
  console.log(
    `${login} now reads and writes only agency ${agency} rows, as ${purpose}.`,
  );
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await db.close();
}
