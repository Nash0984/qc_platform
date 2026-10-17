// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves the database keeps agencies apart by itself: an app login sees, changes and adds only its own agency's rows, new rows take the login's agency, a reporting login can only read, an audit-read login reads only the audit log, nobody changes the audit log, and a login cannot switch agency. Also proves the start-up check refuses a login from another agency and the owner login in production.
 * @module agencySeparation.test
 * @see S-22
 * @see docs/DATABASE.md
 * @remarks
 * Data handled: synthetic users and settings rows for two invented agencies; no real data.
 * Access: none - switches database logins directly, as a database owner would, to test the row rules.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { openLocalDb } from "../src/db/client.js";
import { bindAgency, AgencyLoginError } from "../src/db/agency.js";

let db: PGlite;
let owner = "";
/** Runs statements as a given login. SET SESSION AUTHORIZATION changes session_user, as logging in would. PGlite does not honour RESET here, so the owner is named. */
async function as<T>(login: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`SET SESSION AUTHORIZATION ${login}`);
  try {
    return await fn();
  } finally {
    await db.exec(`RESET ROLE; SET SESSION AUTHORIZATION ${owner}`);
  }
}
const rows = async (sql: string) =>
  (await db.query<Record<string, unknown>>(sql)).rows;

before(async () => {
  db = await openLocalDb();
  owner = (await db.query<{ u: string }>("SELECT session_user AS u")).rows[0]!
    .u;
  await db.exec(`
    CREATE ROLE app_a; CREATE ROLE app_b; CREATE ROLE report_a; CREATE ROLE auditor_a; CREATE ROLE stray; CREATE ROLE skipper BYPASSRLS;
    GRANT qcp_app TO app_a, app_b; GRANT qcp_reporting TO report_a; GRANT qcp_audit_read TO auditor_a; GRANT qcp_app TO stray, skipper;
    INSERT INTO db_login_agency (role_name, agency_id, purpose) VALUES
      ('app_a','agency-a','app'), ('app_b','agency-b','app'), ('report_a','agency-a','reporting'), ('auditor_a','agency-a','audit_read'), ('skipper','agency-a','app');
    INSERT INTO users (id, agency_id, email, display_name) VALUES ('ua','agency-a','a@a.example','A'), ('ub','agency-b','b@b.example','B');
    INSERT INTO job_state (agency_id, name, value) VALUES ('agency-a','k','1'), ('agency-b','k','2');
    INSERT INTO audit_log (agency_id, action, outcome, prev_hash, hash) VALUES ('agency-a','x','ok','0','h1'), ('agency-b','x','ok','h1','h2');
  `);
});
after(async () => {
  await db.close();
});

test("an app login sees only its own agency, in every table it reads", async () => {
  assert.deepEqual(
    await as("app_a", () => rows("SELECT id FROM users ORDER BY id")),
    [{ id: "ua" }],
  );
  assert.deepEqual(
    await as("app_b", () => rows("SELECT value FROM job_state")),
    [{ value: "2" }],
  );
  assert.deepEqual(
    await as("app_a", () => rows("SELECT hash FROM audit_log")),
    [{ hash: "h1" }],
  );
});

test("an app login cannot change or delete another agency's rows, and cannot write a row for another agency", async () => {
  await as("app_a", async () => {
    assert.equal(
      (
        await db.query(
          `UPDATE job_state SET value='x' WHERE agency_id='agency-b'`,
        )
      ).affectedRows,
      0,
    );
    assert.equal(
      (await db.query(`DELETE FROM users WHERE id='ub'`)).affectedRows,
      0,
    );
    await assert.rejects(
      db.query(
        `INSERT INTO job_state (agency_id, name, value) VALUES ('agency-b','y','1')`,
      ),
      /row-level security/,
    );
    await assert.rejects(
      db.query(`UPDATE job_state SET agency_id='agency-b' WHERE name='k'`),
      /row-level security/,
    );
  });
  assert.deepEqual(
    await rows(`SELECT value FROM job_state WHERE agency_id='agency-b'`),
    [{ value: "2" }],
  );
});

test("a new row in a table the app does not label takes the login's agency", async () => {
  await as("app_a", () =>
    db.query(
      `INSERT INTO user_roles (user_id, role_id) VALUES ('ua','qc_reviewer')`,
    ),
  );
  assert.deepEqual(
    await rows(`SELECT agency_id FROM user_roles WHERE user_id='ua'`),
    [{ agency_id: "agency-a" }],
  );
});

test("a reporting login reads its own agency and cannot write", async () => {
  assert.deepEqual(await as("report_a", () => rows("SELECT id FROM users")), [
    { id: "ua" },
  ]);
  await as("report_a", () =>
    assert.rejects(
      db.query(`UPDATE users SET display_name='z'`),
      /permission denied/,
    ),
  );
});

test("an audit-read login reads only its own audit records and nothing else", async () => {
  assert.deepEqual(
    await as("auditor_a", () => rows("SELECT hash FROM audit_log")),
    [{ hash: "h1" }],
  );
  await as("auditor_a", () =>
    assert.rejects(db.query("SELECT id FROM users"), /permission denied/),
  );
});

test("no app login can change the audit log or the login map", async () => {
  await as("app_a", async () => {
    await assert.rejects(
      db.query(`UPDATE audit_log SET outcome='changed'`),
      /permission denied/,
    );
    await assert.rejects(
      db.query(`DELETE FROM audit_log`),
      /permission denied/,
    );
    await assert.rejects(
      db.query(
        `UPDATE db_login_agency SET agency_id='agency-b' WHERE role_name='app_a'`,
      ),
      /permission denied/,
    );
  });
});

test("a login with no agency sees nothing, and switching role does not change the agency", async () => {
  assert.deepEqual(await as("stray", () => rows("SELECT id FROM users")), []);
  // A login cannot become another agency's login. SET ROLE to its own group changes current_user only; the agency follows the login (session_user).
  await as("app_a", () =>
    assert.rejects(db.exec("SET ROLE app_b"), /permission denied/),
  );
  assert.deepEqual(
    await as("app_a", async () => {
      await db.exec("SET ROLE qcp_app");
      return rows("SELECT id FROM users");
    }),
    [{ id: "ua" }],
  );
});

test("a login cannot fake its agency with a temporary table, and reporting cannot read sign-in secrets", async () => {
  await as("app_a", () =>
    assert.rejects(
      db.exec(
        "CREATE TEMP TABLE db_login_agency (role_name text, agency_id text)",
      ),
      /permission denied/,
    ),
  );
  await as("report_a", async () => {
    await assert.rejects(
      db.query("SELECT password_hash FROM users"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("SELECT * FROM sessions"),
      /permission denied/,
    );
    assert.deepEqual((await db.query("SELECT email FROM users")).rows, [
      { email: "a@a.example" },
    ]);
  });
});

test("the start-up check refuses a login that skips row rules, as Neon console logins do", async () => {
  await as("skipper", () =>
    assert.rejects(
      bindAgency(db, "agency-a", { allowOwner: false }),
      /not subject to row rules/,
    ),
  );
});

test("the start-up check accepts the right login and refuses a wrong one, a stray one, and the owner in production", async () => {
  assert.equal(
    await as("app_a", () => bindAgency(db, "agency-a", { allowOwner: false })),
    "bound",
  );
  await as("app_a", () =>
    assert.rejects(
      bindAgency(db, "agency-b", { allowOwner: false }),
      (e) =>
        e instanceof AgencyLoginError &&
        /belongs to agency agency-a/.test(e.message),
    ),
  );
  await as("stray", () =>
    assert.rejects(
      bindAgency(db, "agency-a", { allowOwner: false }),
      /has no agency/,
    ),
  );
  await assert.rejects(
    bindAgency(db, "agency-a", { allowOwner: false }),
    /owner login/,
  );
  assert.equal(
    await bindAgency(db, "agency-a", { allowOwner: true }),
    "owner-mapped",
  );
});
