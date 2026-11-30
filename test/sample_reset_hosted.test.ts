// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the nightly reset of sample data on a throwaway Postgres 16 server, with the logins a hosted provider gives and the app login that holds only table rights: the sample cases load as the app login, a visitor changes a case, a stage, a demo password and adds a user, and the reset, run as that app login, restores the sample rows and keeps the added user and a valid audit chain; two servers resetting at once do one, and one holding the database lock makes the other answer "busy"; a case the database protects is counted; a request during a reset gets a plain message while the event loop stays free.
 * @module sample_reset_hosted.test
 * @see docs/TRAINING_ENVIRONMENT.md; test/hosted_postgres_setup.test.ts
 * @remarks
 * Data handled: invented sample households and sign-ins in a temporary Postgres server that is deleted when the test ends. It skips when the Postgres programs are not installed (set QCP_PG_BIN).
 * Access: the test builds the scene as the cluster's superuser, runs the setup scripts as the migration login and everything the application does as the app login.
 */
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {after, before, test} from 'node:test';
import Fastify from 'fastify';
import pg from 'pg';
import {buildApp} from '../server/app.js';
import {Audit} from '../server/audit/chain.js';
import {loadDataKey} from '../server/auth/crypto.js';
import {loadStateConfig} from '../server/config.js';
import {openPgDb, type Db} from '../server/db/client.js';
import {
  SampleResetService,
  type ResetOutcome,
} from '../server/domain/sample_reset.js';
import {stageMarks} from '../server/domain/stages.js';
import {webRootFromEnv} from '../server/routes/web.js';
import {plannedCaseCount} from '../scripts/load_sample_cases.js';
import {startCluster, type HostedCluster} from './hosted_cluster.js';

const cluster: HostedCluster | undefined = await startCluster();
const skip = cluster
  ? false
  : 'the Postgres programs are not installed (set QCP_PG_BIN)';

const DB = 'qcp_reset_hosted';
const MIGRATOR = 'qcp_migrator_reset';
const APP = 'qcp_app_reset';
/** The training settings keep the reset off, so this test turns it on in its own copy. */
const cfg = {
  ...loadStateConfig('training'),
  sampleReset: {enabled: true, intervalHours: 24, atHour: 3},
};
const secret = () => randomBytes(18).toString('hex');
const passwords = {migrator: secret(), app: secret()};
/** A clock reading this many hours ahead of the real one, so a reset is due or newer than the loader's record. */
const ahead = (hours: number) => new Date(Date.now() + hours * 3_600_000);

const url = (user: string, password: string): string => {
  const u = new URL('postgres://127.0.0.1');
  u.username = user;
  u.password = password;
  u.port = String(cluster?.port);
  u.pathname = `/${DB}`;
  return u.toString();
};
const migrationUrl = () => url(MIGRATOR, passwords.migrator);
const appUrl = () => url(APP, passwords.app);

/** Runs a script the way `npm run` does, with only the settings the case names. */
function script(
  file: string,
  env: Record<string, string>,
  args: string[] = [],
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

let dbA: Db;
let dbB: Db;
let world: Awaited<ReturnType<typeof buildApp>>;
const svcOn = (db: Db) =>
  new SampleResetService(db, cfg, new Audit(db, cfg.agencyId));
const count = async (sql: string, p: unknown[] = []) =>
  (await asAdmin(c => c.query<{n: number}>(sql, p))).rows[0].n;

before(async () => {
  if (!cluster) return;
  process.env.QCP_ALLOW_DEV_KEY ??= '1';
  await asAdmin(async c => {
    await c.query(
      `CREATE ROLE ${MIGRATOR} LOGIN CREATEROLE CREATEDB NOSUPERUSER NOBYPASSRLS PASSWORD '${passwords.migrator}'`,
    );
    await c.query(`CREATE DATABASE ${DB} OWNER ${MIGRATOR}`);
  }, 'postgres');
  await asAdmin(c => c.query('CREATE EXTENSION vector'));
  const steps: [string, Record<string, string>][] = [
    ['scripts/db_migrate.ts', {DATABASE_URL_DIRECT: migrationUrl()}],
    [
      'scripts/configure_agency.ts',
      {QCP_STATE: 'training', DATABASE_URL_DIRECT: migrationUrl()},
    ],
  ];
  for (const [file, env] of steps) {
    const r = await script(file, env);
    assert.equal(r.code, 0, r.out);
  }
  const login = await script(
    'scripts/db_login.ts',
    {
      DATABASE_URL: migrationUrl(),
      DB_LOGIN_PASSWORD: passwords.app,
    },
    ['--login', APP, '--agency', cfg.agencyId, '--purpose', 'app'],
  );
  assert.equal(login.code, 0, login.out);
  const load = await script('scripts/load_sample_cases.ts', {
    QCP_STATE: 'training',
    QCP_ALLOW_DEV_KEY: '1',
    DATABASE_URL: appUrl(),
    DATABASE_URL_DIRECT: migrationUrl(),
  });
  assert.equal(load.code, 0, load.out);
  dbA = await openPgDb({url: appUrl(), production: true, max: 4});
  dbB = await openPgDb({url: appUrl(), production: true, max: 4});
  world = await buildApp({
    db: dbA,
    cfg,
    key: loadDataKey(cfg.environment),
    baseUrl: 'http://localhost:3000',
    webRoot: webRootFromEnv(),
    logger: false,
  });
});
after(async () => {
  await world?.app.close();
  await dbA?.close();
  await dbB?.close();
  cluster?.stop();
});

/** Recorded rows that differ from the row in the table now. */
const mismatches = () =>
  asAdmin(async c => {
    const out: string[] = [];
    for (const [table, key] of [
      ['users', 't.id'],
      ['cases', 't.id'],
      ['user_roles', 't.user_id, t.role_id'],
    ]) {
      const r = await c.query<{row_key: string}>(
        `SELECT r.row_key FROM sample_reset_rows r WHERE r.table_name = $1 AND r.row_data IS DISTINCT FROM
           (SELECT to_jsonb(t.*) FROM ${table} t WHERE jsonb_build_array(${key})::text = r.row_key)`,
        [table],
      );
      out.push(...r.rows.map(x => `${table} ${x.row_key}`));
    }
    return out;
  });

test(
  'the loader recorded the sample rows as the app login',
  {skip},
  async () => {
    assert.equal(
      await count('SELECT count(*)::int AS n FROM cases'),
      plannedCaseCount(),
    );
    assert.equal(
      await count(
        "SELECT count(*)::int AS n FROM sample_reset_rows WHERE table_name='cases'",
      ),
      plannedCaseCount(),
    );
    assert.deepEqual(await mismatches(), []);
  },
);

test(
  'a reset as the app login restores sample rows, keeps an added user and the audit chain, and moves the last-reset time',
  {skip},
  async () => {
    const svc = svcOn(dbA);
    const marks = stageMarks(cfg);
    const before = (await svc.status())!;
    const extra = await world.auth.createUser({
      email: 'kept.owner.standin@example.invalid',
      name: 'Kept account',
      roles: ['policy_staff'],
      password: `${secret()}Aa9!`,
    });
    const caseId = (
      await dbA.query<{id: string}>(
        'SELECT id FROM cases WHERE reviewer_id IS NULL AND stage < $1 ORDER BY id LIMIT 1',
        [marks.cleared],
      )
    ).rows[0].id;
    const manager = (
      await dbA.query<{id: string}>('SELECT id FROM users WHERE email=$1', [
        'qc_supervisor@example.invalid',
      ])
    ).rows[0].id;
    const principal = await world.auth.principalOf(manager, 2, new Date());
    const reviewer = (
      await dbA.query<{id: string}>('SELECT id FROM users WHERE email=$1', [
        'qc_reviewer@example.invalid',
      ])
    ).rows[0].id;
    await world.svc.assign(principal, caseId, reviewer);
    await dbA.query(
      "UPDATE users SET password_hash='visitor-changed', failed_attempts=3 WHERE id=$1",
      [manager],
    );
    await dbA.query(
      "UPDATE cases SET data = jsonb_set(data::jsonb, '{face,head}', '\"Vandalized\"')::text WHERE id=$1",
      [caseId],
    );
    assert.ok((await mismatches()).length >= 2);

    const out = await svc.reset({force: true, now: ahead(1)});
    assert.equal(out.ran, true, JSON.stringify(out));
    assert.deepEqual(await mismatches(), []);
    assert.equal(
      await count('SELECT count(*)::int AS n FROM users WHERE id=$1', [extra]),
      1,
    );
    const verified = await new Audit(dbA, cfg.agencyId).verify();
    assert.equal(verified.ok, true, JSON.stringify(verified));
    const after = (await svc.status())!;
    assert.ok(after.lastResetAt.getTime() > before.lastResetAt.getTime());
    assert.equal(after.resets, before.resets + 1);
    const tables = out.kept!.map(k => k.table);
    assert.ok(tables.includes('case_events'), tables.join());
    // The app login may not change the recorded state itself.
    await assert.rejects(
      dbA.query("UPDATE sample_reset_rows SET row_data='{}'::jsonb"),
      /permission denied/,
    );
  },
);

test(
  'two servers resetting at once do one, and a server that finds the lock taken answers busy',
  {skip},
  async () => {
    const a = svcOn(dbA);
    const b = svcOn(dbB);
    const later = ahead(26);
    const [x, y] = await Promise.all([a.runIfDue(later), b.runIfDue(later)]);
    const ran = [x, y].filter((r: ResetOutcome) => r.ran);
    assert.equal(ran.length, 1, JSON.stringify([x, y]));
    const holder = new pg.Client({
      host: cluster!.host,
      port: cluster!.port,
      user: cluster!.adminUser,
      password: cluster!.adminPassword,
      database: DB,
    });
    await holder.connect();
    try {
      await holder.query('SELECT pg_advisory_lock(hashtext($1))', [
        `sample_reset:${cfg.agencyId}`,
      ]);
      const busy = await a.reset({
        force: true,
        now: ahead(27),
      });
      assert.deepEqual(busy, {ran: false, reason: 'busy'});
    } finally {
      await holder.end();
    }
    const resets = (await a.status())!.resets;
    const done = await a.reset({
      force: true,
      now: ahead(28),
    });
    assert.equal(done.ran, true);
    assert.equal((await a.status())!.resets, resets + 1);
  },
);

test(
  'a case the database protects is counted, and a request during a reset gets a plain message',
  {skip},
  async () => {
    const svc = svcOn(dbA);
    const marks = stageMarks(cfg);
    const id = (
      await dbA.query<{id: string}>(
        'SELECT id FROM cases WHERE stage < $1 ORDER BY id LIMIT 1',
        [marks.cleared],
      )
    ).rows[0].id;
    await dbA.query('UPDATE cases SET stage=$2 WHERE id=$1', [
      id,
      marks.cleared,
    ]);
    const app = Fastify();
    svc.registerNotice(app);
    app.get('/api/ping', () => ({ok: true}));
    app.get('/page', () => 'page');
    await app.ready();
    const running = svc.reset({
      force: true,
      now: ahead(29),
    });
    const during = await app.inject({method: 'GET', url: '/api/ping'});
    assert.equal(during.statusCode, 503);
    assert.equal(during.headers['retry-after'], '60');
    assert.match(during.json<{message: string}>().message, /being reset/);
    assert.equal(
      (await app.inject({method: 'GET', url: '/page'})).statusCode,
      200,
    );
    const out = await running;
    assert.equal(out.lockedCases, 1);
    assert.equal(
      (await app.inject({method: 'GET', url: '/api/ping'})).statusCode,
      200,
    );
    await app.close();
  },
);

test(
  'the reset refuses in production and when the setting is off, and the database is left as it was',
  {skip},
  async () => {
    const resets = (await svcOn(dbA).status())!.resets;
    const audit = new Audit(dbA, cfg.agencyId);
    assert.throws(
      () =>
        new SampleResetService(
          dbA,
          {...cfg, environment: 'production'},
          audit,
        ).reset({force: true}),
      /does not run in production/,
    );
    await assert.rejects(
      new SampleResetService(
        dbA,
        {...cfg, sampleReset: {...cfg.sampleReset, enabled: false}},
        audit,
      ).runIfDue(),
      /is off for this agency/,
    );
    assert.equal((await svcOn(dbA).status())!.resets, resets);
  },
);
