// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves the hosted-Postgres adapter behaves like the embedded one: migrations run once under a lock, the schema installs as an operator with no superuser rights (as on managed Postgres such as Neon or RDS) once the host administrator has added pgvector, and start-up stops with that instruction before then, transactions commit and roll back, row counts are reported, and numbers and dates come back as the same JavaScript values. Runs only when TEST_DATABASE_URL is set (a throwaway database, such as a Neon test branch); otherwise it is skipped.
 * @module pg.contract.test
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: synthetic rows in a scratch table that the test creates and drops; no personal data.
 * Access: none - pure computation; needs a database URL with permission to create tables (TEST_DATABASE_URL, and TEST_DATABASE_URL_DIRECT for migrations on a pooled host).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { openPgDb } from "../server/db/client.js";

const url = process.env.TEST_DATABASE_URL,
  direct = process.env.TEST_DATABASE_URL_DIRECT ?? url;
const skip = url
  ? false
  : "set TEST_DATABASE_URL to a throwaway database to run";

test(
  "two servers starting together both migrate cleanly (the migration lock holds)",
  { skip },
  async () => {
    const [a, b] = await Promise.all([
      openPgDb({ url: url!, migrationUrl: direct, max: 2 }),
      openPgDb({ url: url!, migrationUrl: direct, max: 2 }),
    ]);
    await a.close();
    await b.close();
  },
);
test(
  "values match the embedded database: bigint is a number, a date is UTC midnight",
  { skip },
  async () => {
    const db = await openPgDb({ url: url!, migrationUrl: direct, max: 2 });
    try {
      const {
        rows: [r],
      } = await db.query<{ big: number; d: Date; n: string; ts: Date }>(
        "SELECT 5::bigint AS big, DATE '2026-10-13' AS d, 1.50::numeric AS n, now() AS ts",
      );
      assert.equal(r.big, 5);
      assert.equal(typeof r.big, "number");
      assert.equal(r.d.toISOString(), "2026-10-13T00:00:00.000Z");
      assert.equal(r.n, "1.50");
      assert.ok(r.ts instanceof Date);
    } finally {
      await db.close();
    }
  },
);
test(
  "a transaction commits on success and rolls back on error, and counts affected rows",
  { skip },
  async () => {
    const db = await openPgDb({ url: url!, migrationUrl: direct, max: 2 });
    const t = `contract_probe_${Date.now()}`;
    try {
      await db.exec(`CREATE TABLE ${t} (id int PRIMARY KEY, v text)`);
      await db.transaction(async (tx) => {
        await tx.query(`INSERT INTO ${t} VALUES (1,'a'),(2,'b')`);
      });
      await assert.rejects(
        db.transaction(async (tx) => {
          await tx.query(`INSERT INTO ${t} VALUES (3,'c')`);
          throw new Error("stop");
        }),
        /stop/,
      );
      assert.equal(
        (await db.query(`SELECT 1 FROM ${t}`)).rows.length,
        2,
        "the failed transaction left nothing behind",
      );
      assert.equal((await db.query(`UPDATE ${t} SET v='z'`)).affectedRows, 2);
      assert.equal(
        (await db.query(`UPDATE ${t} SET v='z' WHERE id=99`)).affectedRows,
        0,
      );
    } finally {
      await db.exec(`DROP TABLE IF EXISTS ${t}`).catch(() => {});
      await db.close();
    }
  },
);

test(
  "the schema installs as an operator login with CREATEROLE and CREATEDB but no superuser rights, as managed Postgres gives, and the tables belong to qcp_owner, which the login holds only by SET ROLE",
  { skip },
  async () => {
    // Managed Postgres (Neon, RDS) gives the operator no SUPERUSER, so a schema that needs one would fail only in production.
    const tag = randomBytes(4).toString("hex"),
      op = `qcp_op_${tag}`,
      dbName = `qcp_install_${tag}`,
      password = randomBytes(18).toString("hex");
    const admin = new pg.Client({ connectionString: direct });
    await admin.connect();
    try {
      await admin.query(
        `CREATE ROLE ${op} LOGIN CREATEROLE CREATEDB NOSUPERUSER NOBYPASSRLS PASSWORD '${password}'`,
      );
      await admin.query(`CREATE DATABASE ${dbName} OWNER ${op}`);
      // qcp_owner may already exist, made by the superuser in an earlier test; its holder grants it, as an agency's database administrator would.
      await admin.query(
        "DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qcp_owner') THEN CREATE ROLE qcp_owner NOLOGIN; END IF; END $$",
      );
      await admin.query(
        `GRANT qcp_owner TO ${op} WITH INHERIT FALSE, SET TRUE`,
      );
      const target = new URL(direct!);
      target.username = op;
      target.password = password;
      target.pathname = `/${dbName}`;
      // pgvector is not a trusted extension (vector.control has no "trusted = true"), so a login without superuser
      // cannot add it. Start-up stops and names the command; the host administrator runs it once, as on Neon or RDS.
      await assert.rejects(
        openPgDb({ url: target.toString(), max: 1 }),
        /Ask the host administrator to run CREATE EXTENSION vector; in this database once, then start again\./,
      );
      const inDb = new URL(direct!);
      inDb.pathname = `/${dbName}`;
      const host = new pg.Client({ connectionString: inDb.toString() });
      await host.connect();
      try {
        await host.query("CREATE EXTENSION IF NOT EXISTS vector");
      } finally {
        await host.end();
      }
      const db = await openPgDb({ url: target.toString(), max: 1 });
      try {
        const { rows } = await db.query<{ who: string; superuser: boolean }>(
          "SELECT current_user AS who, rolsuper AS superuser FROM pg_roles WHERE rolname = current_user",
        );
        assert.deepEqual(rows, [{ who: op, superuser: false }]);
        const groups = await db.query<{ rolname: string }>(
          "SELECT rolname FROM pg_roles WHERE rolname IN ('qcp_app','qcp_reporting','qcp_audit_read') AND NOT rolbypassrls AND NOT rolsuper ORDER BY rolname",
        );
        assert.equal(
          groups.rows.length,
          3,
          "the three group roles exist with no extra rights",
        );
        // qcp_owner owns the tables; the login holds it WITH INHERIT FALSE, so it has no table rights until SET ROLE (NIST AC-6).
        const own = await db.query<{ owner: string; can: boolean }>(
          "SELECT tableowner AS owner, has_table_privilege(current_user, 'public.cases', 'SELECT') AS can FROM pg_tables WHERE schemaname = 'public' AND tablename = 'cases'",
        );
        assert.deepEqual(own.rows, [{ owner: "qcp_owner", can: false }]);
      } finally {
        await db.close();
      }
    } finally {
      await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
      await admin.query(`DROP OWNED BY ${op}`).catch(() => undefined);
      await admin.query(`DROP ROLE IF EXISTS ${op}`).catch(() => undefined);
      await admin.end();
    }
  },
);
