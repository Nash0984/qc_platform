// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves agency-bound database logins isolate shared-database rows, restrict reporting and audit access, protect the audit log and login map, and reject attempts to switch agencies. It also checks initial-account setup, login creation, and database grant validation.
 * @module agency_separation.test
 * @see S-22
 * @see docs/DATABASE.md
 * @remarks
 * Data handled: fabricated users and audit rows for two invented agency names; no real data.
 * Access: none - switches database logins directly, as the migration login would, to test the grants.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openLocalDb } from "../server/db/client.js";
import {
  bindAgency,
  configureMigrationAgency,
  AgencyLoginError,
} from "../server/db/agency.js";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { makeLogin, scramVerifier } from "../scripts/db_login.js";
import { createFirstAccount, usersInAgency } from "../scripts/create_admin.js";
import { bootWorld } from "./support.js";
import { loadStateConfig } from "../server/config.js";
import { configureAgencyDatabase } from "../server/configure_agency.js";
import { fingerprint } from "../scripts/db_check.js";

let db: PGlite;
let migrationLogin = "";
/** Runs statements as a given login. SET SESSION AUTHORIZATION changes session_user, as logging in would. PGlite does not honour RESET here, so the migration login is named. */
async function as<T>(login: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`SET SESSION AUTHORIZATION ${login}`);
  try {
    return await fn();
  } finally {
    await db.exec(`RESET ROLE; SET SESSION AUTHORIZATION ${migrationLogin}`);
  }
}
const rows = async (sql: string) =>
  (await db.query<Record<string, unknown>>(sql)).rows;

before(async () => {
  db = await openLocalDb();
  migrationLogin = (await db.query<{ u: string }>("SELECT session_user AS u"))
    .rows[0].u;
  await configureMigrationAgency(db, "agency-a");
  await db.exec(`
    CREATE ROLE app_a; CREATE ROLE app_b; CREATE ROLE report_a; CREATE ROLE auditor_a; CREATE ROLE stray;
    GRANT qcp_app TO app_a, app_b; GRANT qcp_reporting TO report_a; GRANT qcp_audit_read TO auditor_a; GRANT qcp_app TO stray;
    INSERT INTO db_login_agency (role_name, agency_id, purpose) VALUES
      ('app_a','agency-a','app'), ('app_b','agency-b','app'), ('report_a','agency-a','reporting'), ('auditor_a','agency-a','audit_read');
    INSERT INTO users (id, agency_id, email, display_name) VALUES
      ('ua','agency-a','a@a.example','A'),
      ('ua2','agency-a','a2@a.example','A2'),
      ('ub','agency-b','b@b.example','B');
    INSERT INTO audit_log (agency_id, action, outcome, prev_hash, hash) VALUES ('agency-a','x','ok','0','h1');
    INSERT INTO agency_design_system (agency_id, design_system_id) VALUES
      ('agency-a','qc-standard'), ('agency-b','harbor');
    INSERT INTO agency_branding_overrides (agency_id, agency_name, product_name, updated_by) VALUES
      ('agency-a','Agency A','A Benefits','ua'), ('agency-b','Agency B','B Benefits','ub');
    INSERT INTO agency_module_settings (agency_id, module_id, enabled, updated_by) VALUES
      ('agency-a','policy-chat',true,'ua'), ('agency-b','policy-chat',false,'ub');
  `);
});
after(async () => {
  await db.close();
});

test("every table with agency-owned rows has a database-enforced tenant policy", async () => {
  const unprotected = await rows(`
    SELECT c.relname AS table_name
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_attribute a ON a.attrelid = c.oid
      LEFT JOIN pg_policies p
        ON p.schemaname = n.nspname
       AND p.tablename = c.relname
       AND p.policyname = 'qcp_tenant_isolation'
     WHERE n.nspname = 'public'
       AND c.relkind IN ('r', 'p')
       AND a.attname = 'agency_id'
       AND a.attnum > 0
       AND NOT a.attisdropped
       AND c.relname <> 'db_login_agency'
       AND p.policyname IS NULL
     ORDER BY c.relname
  `);
  assert.deepEqual(unprotected, []);
});

test("two agency logins sharing one database cannot see or write each other’s rows", async () => {
  const agencyA = await as("app_a", async () => ({
    users: await rows("SELECT id FROM users ORDER BY id"),
    design: await rows(
      "SELECT agency_id FROM agency_design_system ORDER BY agency_id",
    ),
    branding: await rows(
      "SELECT agency_id,agency_name FROM agency_branding_overrides ORDER BY agency_id",
    ),
    modules: await rows(
      "SELECT agency_id,enabled FROM agency_module_settings ORDER BY agency_id",
    ),
  }));
  assert.deepEqual(agencyA.users, [{ id: "ua" }, { id: "ua2" }]);
  assert.deepEqual(agencyA.design, [{ agency_id: "agency-a" }]);
  assert.deepEqual(agencyA.branding, [
    { agency_id: "agency-a", agency_name: "Agency A" },
  ]);
  assert.deepEqual(agencyA.modules, [{ agency_id: "agency-a", enabled: true }]);

  const agencyB = await as("app_b", async () => ({
    users: await rows("SELECT id FROM users ORDER BY id"),
    design: await rows(
      "SELECT agency_id FROM agency_design_system ORDER BY agency_id",
    ),
    branding: await rows(
      "SELECT agency_id,agency_name FROM agency_branding_overrides ORDER BY agency_id",
    ),
    modules: await rows(
      "SELECT agency_id,enabled FROM agency_module_settings ORDER BY agency_id",
    ),
  }));
  assert.deepEqual(agencyB.users, [{ id: "ub" }]);
  assert.deepEqual(agencyB.design, [{ agency_id: "agency-b" }]);
  assert.deepEqual(agencyB.branding, [
    { agency_id: "agency-b", agency_name: "Agency B" },
  ]);
  assert.deepEqual(agencyB.modules, [
    { agency_id: "agency-b", enabled: false },
  ]);

  await as("app_a", async () => {
    assert.deepEqual(
      (
        await db.query(
          "UPDATE agency_design_system SET design_system_id='qc-standard' WHERE agency_id='agency-b' RETURNING agency_id",
        )
      ).rows,
      [],
    );
    assert.deepEqual(
      (
        await db.query(
          "UPDATE agency_branding_overrides SET agency_name='Changed' WHERE agency_id='agency-b' RETURNING agency_id",
        )
      ).rows,
      [],
    );
    assert.deepEqual(
      (
        await db.query(
          "UPDATE agency_module_settings SET enabled=true WHERE agency_id='agency-b' RETURNING agency_id",
        )
      ).rows,
      [],
    );
    await assert.rejects(
      db.query(
        "INSERT INTO agency_design_system (agency_id, design_system_id) VALUES ('agency-b','qc-standard')",
      ),
      /row-level security/,
    );
    await assert.rejects(
      db.query(
        "INSERT INTO agency_branding_overrides (agency_id,agency_name,updated_by) VALUES ('agency-b','Cross-tenant','ua')",
      ),
      /row-level security/,
    );
  });
});

test("a new row in a table the app does not label takes the login's agency", async () => {
  await as("app_a", () =>
    db.query(
      "INSERT INTO user_roles (user_id, role_id) VALUES ('ua','qc_reviewer')",
    ),
  );
  assert.deepEqual(
    await rows("SELECT agency_id FROM user_roles WHERE user_id='ua'"),
    [{ agency_id: "agency-a" }],
  );
});

test("a reporting login reads and cannot write", async () => {
  assert.deepEqual(
    await as("report_a", () => rows("SELECT id FROM users ORDER BY id")),
    [{ id: "ua" }, { id: "ua2" }],
  );
  await as("report_a", () =>
    assert.rejects(
      db.query("UPDATE users SET display_name='z'"),
      /permission denied/,
    ),
  );
});

test("an audit-read login reads the audit log and nothing else", async () => {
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
      db.query("UPDATE audit_log SET outcome='changed'"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("DELETE FROM audit_log"),
      /permission denied/,
    );
    await assert.rejects(
      db.query(
        "UPDATE db_login_agency SET agency_id='agency-b' WHERE role_name='app_a'",
      ),
      /permission denied/,
    );
  });
});

test("switching role does not change the agency of a new row", async () => {
  // A login cannot become another agency's login. SET ROLE to its own group changes current_user only; the agency follows the login (session_user).
  await as("app_a", () =>
    assert.rejects(db.exec("SET ROLE app_b"), /permission denied/),
  );
  await as("app_a", async () => {
    await db.exec("SET ROLE qcp_app");
    await db.query(
      "INSERT INTO user_roles (user_id, role_id) VALUES ('ua2','qc_reviewer')",
    );
  });
  assert.deepEqual(
    await rows("SELECT agency_id FROM user_roles WHERE user_id='ua2'"),
    [{ agency_id: "agency-a" }],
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
    assert.deepEqual(
      (await db.query("SELECT email FROM users ORDER BY email")).rows,
      [{ email: "a2@a.example" }, { email: "a@a.example" }],
    );
  });
});

test("the start-up check accepts the right login and refuses a wrong one, a stray one, and the migration login in production", async () => {
  assert.equal(
    await as("app_a", () =>
      bindAgency(db, "agency-a", { allowMigrationLogin: false }),
    ),
    "bound",
  );
  await as("app_a", () =>
    assert.rejects(
      bindAgency(db, "agency-b", { allowMigrationLogin: false }),
      (e) =>
        e instanceof AgencyLoginError &&
        e.message.includes("belongs to agency agency-a"),
    ),
  );
  await as("stray", () =>
    assert.rejects(
      bindAgency(db, "agency-a", { allowMigrationLogin: false }),
      /has no agency/,
    ),
  );
  await assert.rejects(
    bindAgency(db, "agency-a", { allowMigrationLogin: false }),
    /migration login/,
  );
  assert.equal(
    await bindAgency(db, "agency-a", { allowMigrationLogin: true }),
    "migration-mapped",
  );
});

test("db_login makes the SCRAM-SHA-256 verifier of RFC 7677, so the server can check the RFC client proof", () => {
  // RFC 7677 section 3: user "user", password "pencil", salt and 4096 iterations from the server-first message.
  const v = scramVerifier(
    "pencil",
    Buffer.from("W22ZaJ0SNY7soEsUEjb6gQ==", "base64"),
    4096,
  );
  assert.ok(v.startsWith("SCRAM-SHA-256$4096:W22ZaJ0SNY7soEsUEjb6gQ==$"));
  const [stored, server] = v.slice(v.lastIndexOf("$") + 1).split(":");
  const auth =
    "n=user,r=rOprNGfwEbeRWgbNEkqO," +
    "r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096," +
    "c=biws,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0";
  const hmac = (key: Buffer, text: string) =>
    createHmac("sha256", key).update(text).digest();
  assert.equal(
    hmac(Buffer.from(server, "base64"), auth).toString("base64"),
    "6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=",
    "server signature from the RFC",
  );
  const proof = Buffer.from(
    "dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ=",
    "base64",
  );
  const signature = hmac(Buffer.from(stored, "base64"), auth);
  const clientKey = Buffer.from(proof.map((b, i) => b ^ signature[i]));
  assert.equal(
    createHash("sha256").update(clientKey).digest("base64"),
    stored,
    "the RFC client proof checks out against the stored key",
  );
  assert.throws(
    () => scramVerifier("pässwort-with-non-ascii-letters"),
    /ASCII/,
  );
});

test("db_login makes a role with no superuser rights, stores only a verifier, and does nothing when the password is too short", async () => {
  const password = randomBytes(24).toString("base64url");
  assert.equal(
    await makeLogin(db, {
      login: "app_c",
      agency: "agency-c",
      purpose: "app",
      password,
    }),
    "created",
  );
  const [role] = await rows(
    "SELECT rolpassword, rolsuper, pg_has_role('app_c','qcp_app','MEMBER') AS member FROM pg_authid WHERE rolname='app_c'",
  );
  assert.match(String(role.rolpassword), /^SCRAM-SHA-256\$4096:/);
  assert.ok(!String(role.rolpassword).includes(password));
  assert.deepEqual([role.rolsuper, role.member], [false, true]);
  assert.deepEqual(
    await rows(
      "SELECT agency_id, purpose FROM db_login_agency WHERE role_name='app_c'",
    ),
    [{ agency_id: "agency-c", purpose: "app" }],
  );
  assert.equal(
    await makeLogin(db, {
      login: "app_c",
      agency: "agency-c",
      purpose: "reporting",
    }),
    "updated",
  );
  await assert.rejects(
    makeLogin(db, {
      login: "app_short",
      agency: "agency-c",
      purpose: "app",
      password: "short",
    }),
    /24 characters/,
  );
  assert.deepEqual(
    await rows("SELECT 1 FROM pg_roles WHERE rolname='app_short'"),
    [],
  );
  await db.exec("CREATE ROLE superlogin SUPERUSER");
  await assert.rejects(
    makeLogin(db, { login: "superlogin", agency: "agency-a", purpose: "app" }),
    /superuser rights/,
  );
});

test("db_login with plaintextPassword sends the password and no verifier, and the database hashes it", async () => {
  const password = randomBytes(24).toString("base64url") + "'\\x";
  assert.equal(
    await makeLogin(db, {
      login: "app_plain",
      agency: "agency-c",
      purpose: "app",
      password,
      plaintextPassword: true,
    }),
    "created",
  );
  const [role] = await rows(
    "SELECT rolpassword FROM pg_authid WHERE rolname='app_plain'",
  );
  assert.match(String(role.rolpassword), /^SCRAM-SHA-256\$/);
  assert.ok(!String(role.rolpassword).includes(password));
});

test("a login that may not take qcp_owner is told the one-time grant, and writes nothing", async () => {
  const cfg = loadStateConfig("training");
  await as("stray", async () => {
    await assert.rejects(
      configureAgencyDatabase(db, cfg),
      /may not take the qcp_owner role.*GRANT qcp_owner TO stray WITH INHERIT FALSE, SET TRUE/,
    );
    await assert.rejects(
      makeLogin(db, {
        login: "app_nope",
        agency: "agency-c",
        purpose: "app",
        password: randomBytes(24).toString("base64url"),
      }),
      /may not take the qcp_owner role|permission denied/,
    );
  });
  assert.deepEqual(
    await rows("SELECT 1 FROM db_login_agency WHERE role_name = 'app_nope'"),
    [],
  );
});

test("create_admin counts only its own agency's users, so a second agency can still make its first administrator", async () => {
  assert.equal(await usersInAgency(db, "agency-a"), 2);
  assert.equal(await usersInAgency(db, "agency-new"), 0);
});

test("db_check fingerprints the group grants, and a revoked grant shows as a difference", async () => {
  const before = await fingerprint(db);
  for (const kind of ["row security", "grants", "function grants"])
    assert.ok((before[kind]?.n ?? 0) > 0, `${kind} are fingerprinted`);
  const copy = await db.clone();
  try {
    await copy.exec("REVOKE SELECT ON access_changes FROM qcp_reporting");
    const after = await fingerprint(copy);
    assert.notEqual(after.grants?.hash, before.grants?.hash);
    assert.equal(after.columns?.hash, before.columns?.hash);
  } finally {
    await copy.close();
  }
});

test("create_admin makes an administrator and a security manager in either order, each only while nobody active holds the role, with a one-time password and a create_admin audit row (gate HG-14 needs someone to decide)", async () => {
  for (const smFirst of [true, false]) {
    const w = await bootWorld();
    assert.equal(await usersInAgency(w.db, w.cfg.agencyId), 0);
    const make = (securityManager: boolean, email: string) =>
      createFirstAccount(w.cfg, w.auth, {
        email,
        name: email,
        securityManager,
      });
    const order = smFirst ? [true, false] : [false, true];
    const made = [];
    for (const sm of order) {
      const r = await make(
        sm,
        `${sm ? "first-sm" : "first-admin"}@agency.example`,
      );
      assert.ok("password" in r, JSON.stringify(r));
      made.push(r);
      // A second run for the same role is refused while the first holder is active.
      const again = await make(
        sm,
        `${sm ? "second-sm" : "second-admin"}@agency.example`,
      );
      assert.ok("refused" in again);
      assert.match(again.refused, /already has 1 active/);
    }
    const sm = made[order.indexOf(true)] as { role: string };
    const admin = made[order.indexOf(false)] as { role: string };
    assert.equal(sm.role, w.auth.policy.gate("HG-14").requiredRole);
    assert.ok(
      w.cfg.roles[admin.role].permissions.includes("user:admin"),
      "the administrator role comes from the settings",
    );
    const rows = (
      await w.db.query<{ email: string; must: boolean; roles: string }>(
        `SELECT u.email, u.must_change_password AS must, string_agg(ur.role_id, ',') AS roles
           FROM users u JOIN user_roles ur ON ur.user_id = u.id WHERE u.agency_id = $1 GROUP BY u.id ORDER BY u.email`,
        [w.cfg.agencyId],
      )
    ).rows;
    assert.deepEqual(
      rows.map((r) => [r.email, r.must, r.roles]),
      [
        ["first-admin@agency.example", true, admin.role],
        ["first-sm@agency.example", true, sm.role],
      ],
    );
    const via = (
      await w.db.query<{ detail: string }>(
        "SELECT detail FROM audit_log WHERE action='user.create' AND outcome='success' ORDER BY seq",
      )
    ).rows.map((r) => (JSON.parse(r.detail) as { via: string }).via);
    assert.deepEqual(via, ["create_admin", "create_admin"]);
  }
});

test("create_admin recovers an agency whose administrators and security managers were all turned off; two runs at once make one (gate HG-14)", async () => {
  const w = await bootWorld();
  const make = (securityManager: boolean, email: string) =>
    createFirstAccount(w.cfg, w.auth, { email, name: email, securityManager });
  assert.ok("password" in (await make(false, "first-admin@agency.example")));
  assert.ok("password" in (await make(true, "first-sm@agency.example")));
  // The inactivity sweep, or people leaving, turned every holder off.
  await w.db.query("UPDATE users SET status='disabled' WHERE agency_id=$1", [
    w.cfg.agencyId,
  ]);
  assert.ok("password" in (await make(false, "new-admin@agency.example")));
  // Two runs at the same moment: the advisory lock lets one count and create before the other counts.
  const both = await Promise.all([
    make(true, "second-sm@agency.example"),
    make(true, "third-sm@agency.example"),
  ]);
  assert.deepEqual(
    both.map((r) => ("password" in r ? "made" : "refused")).sort(),
    ["made", "refused"],
  );
});

test("the first owner-equivalent account can sign in, must change its password and enroll a key, and has administration without casework or security approval powers", async () => {
  const w = await bootWorld();
  const email = "owner@setup.example";
  const r = await createFirstAccount(w.cfg, w.auth, {
    email,
    name: "Synthetic Owner",
    securityManager: false,
  });
  assert.ok("password" in r);
  assert.equal(await usersInAgency(w.db, w.cfg.agencyId), 1);
  const permissions = w.cfg.roles[r.role].permissions;
  assert.ok(permissions.includes("user:admin"));
  assert.ok(permissions.includes("config:admin"));
  assert.equal(w.cfg.roles[r.role].casework, false);
  assert.notEqual(r.role, w.auth.policy.gate("HG-14").requiredRole);
  const login = await w.auth.login(email, r.password, {});
  assert.equal(login.mustChangePassword, true);
  assert.equal(login.stage, "enroll");
  assert.equal(login.keyOnly, true);
  const session = (await w.auth.getSession(login.token))!;
  assert.equal(session.principal.aal, 1);
  await w.auth.changePassword(
    session,
    r.password,
    "Fictional-Changed-Passphrase-2026!",
  );
  const next = await w.auth.login(
    email,
    "Fictional-Changed-Passphrase-2026!",
    {},
  );
  assert.equal(next.mustChangePassword, false);
  assert.equal(next.stage, "enroll", "changing a password does not bypass MFA");
  await assert.rejects(() => w.auth.login(email, r.password, {}));
});

test("first account setup rejects malformed identity input without writing an account", async () => {
  const w = await bootWorld();
  for (const input of [
    { email: "not-an-email", name: "Synthetic Owner" },
    { email: "owner@setup.example", name: "   " },
    { email: "owner@setup.example", name: "X".repeat(121) },
  ]) {
    await assert.rejects(() =>
      createFirstAccount(w.cfg, w.auth, { ...input, securityManager: false }),
    );
  }
  assert.equal(await usersInAgency(w.db, w.cfg.agencyId), 0);
});

test("a securely supplied initial password is subject to policy and still requires a first-sign-in change and passkey enrollment", async () => {
  const w = await bootWorld();
  const input = {
    email: "bootstrap@setup.example",
    name: "Synthetic Bootstrap",
    securityManager: false,
  };
  await assert.rejects(
    () => createFirstAccount(w.cfg, w.auth, input, "short"),
    (e: { code?: string }) => e.code === "weak_password",
  );
  assert.equal(await usersInAgency(w.db, w.cfg.agencyId), 0);
  const fixturePassword = "Fictional-Initial-Passphrase-2026!";
  const created = await createFirstAccount(
    w.cfg,
    w.auth,
    input,
    fixturePassword,
  );
  assert.ok("role" in created && !("password" in created));
  const login = await w.auth.login(input.email, fixturePassword, {});
  assert.equal(login.mustChangePassword, true);
  assert.equal(login.stage, "enroll");
  assert.equal(login.keyOnly, true);
  const duplicate = await createFirstAccount(
    w.cfg,
    w.auth,
    { ...input, email: "another@setup.example" },
    fixturePassword,
  );
  assert.ok("refused" in duplicate);
  assert.equal(await usersInAgency(w.db, w.cfg.agencyId), 1);
});

test("the schema refuses a group role made earlier with more rights than it needs, such as BYPASSRLS (AC-6)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "qcp-role-"));
  try {
    const pre = new PGlite(dir);
    await pre.exec("CREATE ROLE qcp_app NOLOGIN BYPASSRLS");
    await pre.close();
    await assert.rejects(
      openLocalDb(dir),
      /Role qcp_app has more rights than it needs/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
