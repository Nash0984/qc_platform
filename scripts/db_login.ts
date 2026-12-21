// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Makes a database login with SQL (so it does not join neon_superuser and gain more rights than its purpose), maps it to an agency and a purpose (app, reporting or audit read), and grants it that purpose's group role, all in one transaction. The password from DB_LOGIN_PASSWORD is turned into a SCRAM-SHA-256 verifier on this computer, so the plain password never reaches the database or its logs, and it is never printed. A host that refuses verifiers (Neon) needs --plaintext-password, which sends the password itself so the host hashes it.
 * @module scripts/db_login
 * @see S-22
 * @see docs/DATABASE.md
 * @remarks
 * Data handled: none - writes the login-to-agency map (a role name and an agency id) and a login password verifier; the plain password is read from the environment, never printed, and sent only with --plaintext-password; no household data.
 * Access: the migration login only (it takes qcp_owner for the map write, as migrations do); the app, reporting and audit-read logins cannot change the map.
 */
import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { openDbFromEnv, setOwnerRole, type Db } from "../server/db/client.js";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const GROUP = {
  app: "qcp_app",
  reporting: "qcp_reporting",
  audit_read: "qcp_audit_read",
} as const;
export type Purpose = keyof typeof GROUP;

/** Postgres's default SCRAM iteration count (scram_iterations). */
const ITERATIONS = 4096;

/**
 * The SCRAM-SHA-256 verifier Postgres stores for a password (RFC 5802 and RFC 7677, in the format Postgres's libpq PQencryptPasswordConn writes).
 * node-postgres and the Neon driver only speak SCRAM to sign in and offer no way to make a verifier, and no maintained npm package does, so this is written here with node:crypto.
 * Only printable ASCII passwords are accepted, because Postgres runs SASLprep on other text and this code does not.
 */
export function scramVerifier(
  password: string,
  salt: Buffer = randomBytes(16),
  iterations = ITERATIONS,
): string {
  if (!/^[\x20-\x7e]+$/.test(password))
    throw new Error(
      "DB_LOGIN_PASSWORD must use printable ASCII characters only.",
    );
  const salted = pbkdf2Sync(password, salt, iterations, 32, "sha256");
  const hmac = (key: Buffer, text: string) =>
    createHmac("sha256", key).update(text).digest();
  const storedKey = createHash("sha256")
    .update(hmac(salted, "Client Key"))
    .digest();
  const serverKey = hmac(salted, "Server Key");
  return `SCRAM-SHA-256$${iterations}:${salt.toString("base64")}$${storedKey.toString("base64")}:${serverKey.toString("base64")}`;
}

/**
 * Makes or updates one agency login in a single transaction: the role (new roles only), the group grant and the login-to-agency map.
 * Returns "created" for a new role and "updated" for a role that already existed.
 * Refuses a role with superuser rights. A new role needs a password of at least 24 characters.
 * The role and the grant run as the migration login, which made the group roles and so holds the right to grant them. The map write runs as qcp_owner, which owns the table.
 * `plaintextPassword` sends the password itself, for a host that refuses verifiers (Neon: "Neon only supports being given plaintext passwords"); the host hashes it. The default sends a SCRAM verifier, so the plain password never leaves this computer.
 */
export async function makeLogin(
  db: Db,
  a: {
    login: string;
    agency: string;
    purpose: Purpose;
    password?: string;
    plaintextPassword?: boolean;
  },
): Promise<"created" | "updated"> {
  if (!/^[a-z_][a-z0-9_]*$/.test(a.login))
    throw new Error("The login name must be lower case letters, digits and _.");
  if (!Object.hasOwn(GROUP, a.purpose))
    throw new Error("The purpose must be app, reporting or audit_read.");
  return db.transaction(async (tx) => {
    const found = (
      await tx.query<{ superuser: boolean }>(
        "SELECT rolsuper AS superuser FROM pg_roles WHERE rolname = $1",
        [a.login],
      )
    ).rows[0];
    if (found?.superuser)
      throw new Error(
        `${a.login} has superuser rights, which an agency login must not have (it was probably made in Neon's console, which adds it to neon_superuser). Remove it and run this script with a new name.`,
      );
    if (!found) {
      if (!a.password || a.password.length < 24)
        throw new Error(
          "Set DB_LOGIN_PASSWORD (at least 24 characters) for the new login.",
        );
      // CREATE ROLE takes no bound parameters, so the secret is quoted into the statement.
      // A verifier is base64 and $ only. A plaintext password is quoted by the database (quote_literal), which knows its own string rules.
      const secret = a.plaintextPassword
        ? (
            await tx.query<{ lit: string }>(
              "SELECT quote_literal($1::text) AS lit",
              [a.password],
            )
          ).rows[0].lit
        : `'${scramVerifier(a.password)}'`;
      await tx.query(`CREATE ROLE ${a.login} LOGIN PASSWORD ${secret}`);
    }
    await tx.query(`GRANT ${GROUP[a.purpose]} TO ${a.login}`);
    await setOwnerRole(tx);
    await tx.query(
      `INSERT INTO db_login_agency (role_name, agency_id, purpose) VALUES ($1, $2, $3)
                    ON CONFLICT (role_name) DO UPDATE SET agency_id = EXCLUDED.agency_id, purpose = EXCLUDED.purpose`,
      [a.login, a.agency, a.purpose],
    );
    return found ? "updated" : "created";
  });
}

// Run only when started as a script, not when a test imports it. fileURLToPath decodes spaces and other escaped characters in the path.
if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? "")) {
  const arg = (name: string) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const login = arg("login"),
    agency = arg("agency"),
    purpose = arg("purpose");
  if (!login || !agency || !purpose) {
    console.error(
      "usage: npm run db:login -- --login <role name, lower case> --agency <agency id> --purpose app|reporting|audit_read [--plaintext-password]  (the password comes from DB_LOGIN_PASSWORD)",
    );
    process.exit(2);
  }
  const db = await openDbFromEnv();
  try {
    await makeLogin(db, {
      login,
      agency,
      purpose: purpose as Purpose,
      password: process.env.DB_LOGIN_PASSWORD,
      plaintextPassword: process.argv.includes("--plaintext-password"),
    });
    console.log(`${login} is now agency ${agency}'s ${purpose} login.`);
  } catch (e) {
    console.error((e as Error).message);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
