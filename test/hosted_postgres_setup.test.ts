// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Runs the hosted-Postgres setup commands (db:migrate, agency:configure, db:login, sandbox:load) as the logins a hosted provider gives, on a throwaway Postgres server: a migration login with CREATEROLE and CREATEDB but no superuser rights, then the agency's app, reporting and audit logins. It proves each command works without superuser rights, that db:login can send a plaintext password to a host that refuses SCRAM verifiers (Neon), and that the sample loader writes its data as the app login.
 * @module hosted_postgres_setup.test
 * @see docs/DATABASE.md; docs/TRAINING_ENVIRONMENT.md
 * @remarks
 * Data handled: invented sample households and random passwords in a throwaway server that the test deletes; no real data and no hosted database.
 * Access: none - starts its own Postgres server on 127.0.0.1 (needs the Postgres programs: QCP_PG_BIN, or pg_config on the path); skipped when they are missing.
 */
import {execFile} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {after, before, test} from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {plannedCaseCount} from '../scripts/load_sample_cases.js';
import {loadStateConfig} from '../server/config.js';
import {
  NEON_PLAINTEXT_ONLY,
  plaintextOnlyProxy,
  startCluster,
  type HostedCluster,
  type PlaintextOnlyProxy,
} from './hosted_cluster.js';

const cluster: HostedCluster | undefined = await startCluster();
const skip = cluster
  ? false
  : 'the Postgres programs are not installed (set QCP_PG_BIN)';

const DB = 'qcp_hosted';
const MIGRATOR = 'qcp_migrator';
const agency = loadStateConfig('training').agencyId;
const secret = () => randomBytes(18).toString('hex');
const passwords = {migrator: secret(), app: secret(), reporting: secret()};
const AUDIT = {login: 'qcp_audit_hosted', password: secret()};
let proxy: PlaintextOnlyProxy | undefined;

/** A connection address for the throwaway cluster, built with the URL class so no password is typed into a string. */
const url = (user: string, password: string, port = cluster?.port): string => {
  const u = new URL('postgres://127.0.0.1');
  u.username = user;
  u.password = password;
  u.port = String(port);
  u.pathname = `/${DB}`;
  return u.toString();
};
const migrationUrl = () => url(MIGRATOR, passwords.migrator);

/** Runs a script the way `npm run` does, with only the database settings the case names. */
function script(
  file: string,
  args: string[],
  env: Record<string, string>,
): Promise<{code: number; out: string}> {
  const clean = Object.fromEntries(
    Object.entries(process.env).filter(
      ([k]) => !/^(DATABASE_|TEST_DATABASE_|DB_LOGIN|QCP_|NODE_ENV)/.test(k),
    ),
  ) as Record<string, string>;
  return new Promise(resolve => {
    execFile(
      process.execPath,
      ['--import', 'tsx', file, ...args],
      {env: {...clean, ...env}, encoding: 'utf8', maxBuffer: 20_000_000},
      (err, stdout, stderr) =>
        resolve({
          code: err ? ((err as {code?: number}).code ?? 1) : 0,
          out: `${stdout}${stderr}`,
        }),
    );
  });
}
const asAdmin = async <T>(
  fn: (c: pg.Client) => Promise<T>,
  database = DB,
): Promise<T> => {
  const c = new pg.Client({
    host: cluster!.host,
    port: cluster!.port,
    user: cluster!.adminUser,
    password: cluster!.adminPassword,
    database,
  });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
};
const asLogin = async <T>(
  u: string,
  fn: (c: pg.Client) => Promise<T>,
): Promise<T> => {
  const c = new pg.Client({connectionString: u});
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
};

before(async () => {
  if (!cluster) return;
  proxy = await plaintextOnlyProxy(cluster);
  await asAdmin(async c => {
    // What a hosted provider gives its operator: a login that makes roles and databases and owns the database, and no superuser rights.
    await c.query(
      `CREATE ROLE ${MIGRATOR} LOGIN CREATEROLE CREATEDB NOSUPERUSER NOBYPASSRLS PASSWORD '${passwords.migrator}'`,
    );
    await c.query(`CREATE DATABASE ${DB} OWNER ${MIGRATOR}`);
  }, 'postgres');
  // The provider has pgvector ready (a superuser adds it; the migration login may not).
  await asAdmin(c => c.query('CREATE EXTENSION vector'));
});
after(async () => {
  await proxy?.close();
  cluster?.stop();
});

test(
  'the migration login is not a superuser and holds no qcp_owner rights before the first migration',
  {skip},
  async () => {
    const r = await asLogin(migrationUrl(), c =>
      c.query<{su: boolean; owner: boolean}>(
        "SELECT rolsuper AS su, EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qcp_owner') AS owner FROM pg_roles WHERE rolname = current_user",
      ),
    );
    assert.deepEqual(r.rows, [{su: false, owner: false}]);
  },
);

test(
  'db:migrate makes the roles and the schema as the migration login',
  {skip},
  async () => {
    const r = await script('scripts/db_migrate.ts', [], {
      DATABASE_URL_DIRECT: migrationUrl(),
    });
    assert.equal(r.code, 0, r.out);
    const t = await asLogin(migrationUrl(), c =>
      c.query<{owner: string}>(
        "SELECT tableowner AS owner FROM pg_tables WHERE tablename = 'cases'",
      ),
    );
    assert.deepEqual(t.rows, [{owner: 'qcp_owner'}]);
  },
);

test(
  'agency:configure maps the migration login and writes the deployment marker and stage positions',
  {skip},
  async () => {
    const r = await script('scripts/configure_agency.ts', [], {
      QCP_STATE: 'training',
      DATABASE_URL_DIRECT: migrationUrl(),
    });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Configured database metadata for/);
    const rows = await asAdmin(async c => ({
      map: (
        await c.query(
          'SELECT role_name, agency_id, purpose FROM db_login_agency',
        )
      ).rows,
      marker: (await c.query('SELECT agency_id FROM deployment_marker')).rows,
      marks: (
        await c.query<{n: number}>(
          'SELECT count(*)::int AS n FROM workflow_marks',
        )
      ).rows[0].n,
    }));
    assert.deepEqual(rows.map, [
      {role_name: MIGRATOR, agency_id: agency, purpose: 'migration'},
    ]);
    assert.deepEqual(rows.marker, [{agency_id: agency}]);
    assert.ok(rows.marks > 0);
    // It is safe to run again.
    const again = await script('scripts/configure_agency.ts', [], {
      QCP_STATE: 'training',
      DATABASE_URL_DIRECT: migrationUrl(),
    });
    assert.equal(again.code, 0, again.out);
  },
);

const loginArgs = (login: string, purpose: string) => [
  'scripts/db_login.ts',
  ['--login', login, '--agency', agency, '--purpose', purpose],
];
const makeLoginRun = (
  login: string,
  purpose: string,
  password: string,
  extra: string[] = [],
  port = cluster?.port,
) => {
  const [file, args] = loginArgs(login, purpose) as [string, string[]];
  return script(file, [...args, ...extra], {
    DATABASE_URL: url(MIGRATOR, passwords.migrator, port),
    DB_LOGIN_PASSWORD: password,
  });
};

test(
  'db:login sends a SCRAM verifier by default, and a host that refuses verifiers (Neon) stops it',
  {skip},
  async () => {
    const r = await makeLoginRun(
      'qcp_app_hosted',
      'app',
      passwords.app,
      [],
      proxy!.port,
    );
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out, new RegExp(NEON_PLAINTEXT_ONLY));
    assert.equal(proxy!.refused.length, 1);
    assert.match(proxy!.refused[0], /PASSWORD 'SCRAM-SHA-256\$/);
    const made = await asAdmin(c =>
      c.query("SELECT 1 FROM pg_roles WHERE rolname = 'qcp_app_hosted'"),
    );
    assert.equal(made.rows.length, 0, 'the failed run left no login behind');
  },
);

test(
  'db:login --plaintext-password makes the app login on a host that refuses verifiers, and sends no verifier',
  {skip},
  async () => {
    proxy!.refused.length = 0;
    const r = await makeLoginRun(
      'qcp_app_hosted',
      'app',
      passwords.app,
      ['--plaintext-password'],
      proxy!.port,
    );
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(proxy!.refused, []);
    assert.doesNotMatch(r.out, new RegExp(passwords.app));
    // The database hashed the plaintext, so the login signs in with the password.
    const me = await asLogin(url('qcp_app_hosted', passwords.app), c =>
      c.query<{agency: string}>('SELECT qcp_current_agency() AS agency'),
    );
    assert.deepEqual(me.rows, [{agency}]);
    const stored = await asAdmin(c =>
      c.query<{p: string}>(
        "SELECT rolpassword AS p FROM pg_authid WHERE rolname = 'qcp_app_hosted'",
      ),
    );
    assert.match(stored.rows[0].p, /^SCRAM-SHA-256\$/);
  },
);

test(
  'db:login makes the reporting and audit-read logins as the migration login, and each login has only its purpose',
  {skip},
  async () => {
    const rep = await makeLoginRun(
      'qcp_report_hosted',
      'reporting',
      passwords.reporting,
    );
    assert.equal(rep.code, 0, rep.out);
    const aud = await makeLoginRun(
      'qcp_audit_hosted',
      'audit_read',
      AUDIT.password,
    );
    assert.equal(aud.code, 0, aud.out);
    // Run again: an existing login is updated, not made twice.
    const again = await makeLoginRun(
      'qcp_report_hosted',
      'reporting',
      passwords.reporting,
    );
    assert.equal(again.code, 0, again.out);
    const map = await asAdmin(c =>
      c.query(
        'SELECT role_name, purpose FROM db_login_agency ORDER BY role_name',
      ),
    );
    assert.deepEqual(map.rows, [
      {role_name: 'qcp_app_hosted', purpose: 'app'},
      {role_name: 'qcp_audit_hosted', purpose: 'audit_read'},
      {role_name: MIGRATOR, purpose: 'migration'},
      {role_name: 'qcp_report_hosted', purpose: 'reporting'},
    ]);
    await asLogin(url('qcp_report_hosted', passwords.reporting), async c => {
      assert.equal((await c.query('SELECT 1 FROM cases')).rows.length, 0);
      await assert.rejects(c.query('DELETE FROM cases'), /permission denied/);
    });
    await asLogin(url('qcp_audit_hosted', AUDIT.password), async c => {
      await c.query('SELECT 1 FROM audit_log');
      await assert.rejects(c.query('SELECT 1 FROM cases'), /permission denied/);
    });
  },
);

test(
  'sandbox:load sets up as the migration login and loads the cases as the app login',
  {skip},
  async () => {
    const r = await script('scripts/load_sample_cases.ts', [], {
      QCP_STATE: 'training',
      QCP_ALLOW_DEV_KEY: '1',
      DATABASE_URL: url('qcp_app_hosted', passwords.app),
      DATABASE_URL_DIRECT: migrationUrl(),
    });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Loaded \d+ finished months/);
    const n = await asAdmin(async c => ({
      cases: (
        await c.query<{n: number}>('SELECT count(*)::int AS n FROM cases')
      ).rows[0].n,
      agencies: (await c.query('SELECT DISTINCT agency_id FROM cases')).rows,
    }));
    assert.equal(n.cases, plannedCaseCount());
    assert.deepEqual(n.agencies, [{agency_id: agency}]);
    const again = await script('scripts/load_sample_cases.ts', [], {
      QCP_STATE: 'training',
      QCP_ALLOW_DEV_KEY: '1',
      DATABASE_URL: url('qcp_app_hosted', passwords.app),
      DATABASE_URL_DIRECT: migrationUrl(),
    });
    assert.equal(again.code, 0, again.out);
    assert.match(again.out, /already loaded/);
  },
);
