// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the scheduled reset of sample data on a throwaway Postgres 16 server, with the logins a hosted provider gives and the app login that holds only table rights: the sample cases load as the app login, a visitor changes a case, a stage, a demo password and adds a user, and the reset, run as that app login, restores the sample rows and keeps the added user and a valid audit chain; two servers resetting at once do one, and one holding the database lock makes the other answer "busy"; a case the database protects is counted; a request during a reset gets a plain message while the event loop stays free.
 * @module sample_reset_hosted.test
 * @see docs/TRAINING_ENVIRONMENT.md; test/hosted_postgres_setup.test.ts
 * @remarks
 * Data handled: invented sample households and sign-ins in a temporary Postgres server that is deleted when the test ends. It skips when the Postgres programs are not installed (set QCP_PG_BIN).
 * Access: the test builds the scene as the cluster's superuser, runs the setup scripts as the migration login and everything the application does as the app login.
 */
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {randomBytes, randomUUID} from 'node:crypto';
import {after, before, test} from 'node:test';
import Fastify from 'fastify';
import pg from 'pg';
import {buildApp} from '../server/app.js';
import {Audit} from '../server/audit/chain.js';
import {loadDataKey} from '../server/auth/crypto.js';
import {loadStateConfig} from '../server/config.js';
import {openPgDb, type Db} from '../server/db/client.js';
import {
  LOCK_PREFIX,
  SampleResetService,
  type ResetOutcome,
} from '../server/domain/sample_reset.js';
import {stageMarks} from '../server/domain/stages.js';
import {webRootFromEnv} from '../server/routes/web.js';
import {plannedCaseCount} from '../scripts/load_sample_cases.js';
import {DEMO_SIGN_INS} from '../server/domain/sample_sign_ins.js';
import {assertRefusals, recordedMismatches} from './sample_reset_support.js';
import {freePort, startCluster, type HostedCluster} from './hosted_cluster.js';

const cluster: HostedCluster | undefined = await startCluster();
const skip = cluster
  ? false
  : 'the Postgres programs are not installed (set QCP_PG_BIN)';

const DB = 'qcp_reset_hosted';
const MIGRATOR = 'qcp_migrator_reset';
const APP = 'qcp_app_reset';
/** The reset as the training settings turn it on, passed in this test's own copy so it does not depend on the shipped file. */
const cfg = {
  ...loadStateConfig('training'),
  sampleReset: {enabled: true, intervalHours: 24, atHour: 3},
};
const secret = () => randomBytes(18).toString('hex');
const passwords = {migrator: secret(), app: secret()};
/** Makes the last reset 25 hours old, so the next check finds a reset due, whatever order the tests run in. */
const makeDue = () =>
  asAdmin(c =>
    c.query(
      "UPDATE sample_reset_state SET last_reset_at = now() - interval '25 hours'",
    ),
  );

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
    baseUrl: `http://127.0.0.1:${await freePort()}`,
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

/** Recorded rows that differ from the row in the table now, for every restored table, read as the cluster's superuser. */
const mismatches = () =>
  asAdmin(c =>
    recordedMismatches(
      (sql, params) => c.query(sql, params),
      stageMarks(cfg).cleared,
    ),
  );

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
      email: `kept.${secret()}@example.invalid`,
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
        DEMO_SIGN_INS[0].email,
      ])
    ).rows[0].id;
    const principal = await world.auth.principalOf(manager, 2, new Date());
    const reviewer = (
      await dbA.query<{id: string}>('SELECT id FROM users WHERE email=$1', [
        DEMO_SIGN_INS[2].email,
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

    const out = await svc.reset({force: true});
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
    assert.deepEqual(out.kept, [], 'no delete was refused');
    assert.ok(
      (await count('SELECT count(*)::int AS n FROM case_events')) > 0,
      'case history stays',
    );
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
    await makeDue();
    const [x, y] = await Promise.all([a.runIfDue(), b.runIfDue()]);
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
        `${LOCK_PREFIX}${cfg.agencyId}`,
      ]);
      const busy = await a.reset({
        force: true,
      });
      assert.deepEqual(busy, {ran: false, reason: 'busy'});
    } finally {
      await holder.end();
    }
    const resets = (await a.status())!.resets;
    const done = await a.reset({
      force: true,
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
    app.get('/api/health', () => ({ok: true}));
    await app.ready();
    const running = svc.reset({
      force: true,
    });
    const during = await app.inject({method: 'GET', url: '/api/ping'});
    assert.equal(during.statusCode, 503);
    assert.equal(during.headers['retry-after'], '60');
    assert.match(during.json<{message: string}>().message, /being reset/);
    assert.equal(
      (await app.inject({method: 'GET', url: '/page'})).statusCode,
      200,
    );
    assert.equal(
      (await app.inject({method: 'GET', url: '/api/health'})).statusCode,
      200,
      'the health check answers during a reset',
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
    assertRefusals(dbA, new Audit(dbA, cfg.agencyId), cfg, cfg.sampleReset);
    assert.equal((await svcOn(dbA).status())!.resets, resets);
  },
);

test(
  'the app login cannot write the recording; a forged row stops the reset; the owner role can purge the recording',
  {skip},
  async () => {
    const svc = svcOn(dbA);
    // 1. The app login may not insert, change or delete a recorded row, or record a second time.
    await assert.rejects(
      dbA.query(
        "INSERT INTO sample_reset_rows (agency_id, table_name, row_key, row_data) VALUES ($1, 'users', '[\"x\"]', '{}')",
        [cfg.agencyId],
      ),
      /permission denied/,
    );
    await assert.rejects(
      dbA.query('DELETE FROM sample_reset_rows'),
      /permission denied/,
    );
    await assert.rejects(
      dbA.query('SELECT sample_reset_record($1, $2::text[], $3::text[])', [
        cfg.agencyId,
        [DEMO_SIGN_INS[0].email],
        ['qc_supervisor'],
      ]),
      /already recorded/,
    );
    // The app login cannot write the state either, and the finish function bounds what it stores.
    await assert.rejects(
      dbA.query('UPDATE sample_reset_state SET resets = 2147483647'),
      /permission denied/,
    );
    await assert.rejects(
      dbA.query("UPDATE sample_reset_state SET last_reset_at = 'infinity'"),
      /permission denied/,
    );
    await assert.rejects(
      dbA.query(
        "SELECT sample_reset_finish($1, 'infinity'::timestamptz, '{}'::jsonb)",
        [cfg.agencyId],
      ),
      /does not exist/,
    );
    // Calling the function stores the database clock, never a later time, and the count stops at its cap.
    await dbA.query("SELECT sample_reset_finish($1, '{}'::jsonb)", [
      cfg.agencyId,
    ]);
    const stamped = (
      await dbA.query<{ahead: number}>(
        'SELECT extract(epoch FROM (last_reset_at - now()))::float AS ahead FROM sample_reset_state',
      )
    ).rows[0];
    assert.ok(stamped.ahead <= 1, `ahead ${stamped.ahead}`);
    await asAdmin(c =>
      c.query('UPDATE sample_reset_state SET resets = 999999'),
    );
    await dbA.query("SELECT sample_reset_finish($1, '{}'::jsonb)", [
      cfg.agencyId,
    ]);
    await dbA.query("SELECT sample_reset_finish($1, '{}'::jsonb)", [
      cfg.agencyId,
    ]);
    assert.equal((await svc.status())!.resets, 1_000_000);
    // 2. A forged row written by a stronger login stops the whole reset and changes nothing.
    const owner = randomUUID();
    const ownerEmail = `owner.${secret()}@example.invalid`;
    await dbA.query(
      "INSERT INTO users (id, agency_id, email, display_name, password_hash) VALUES ($1,$2,$3,'Owner','owner-hash')",
      [owner, cfg.agencyId, ownerEmail],
    );
    const forged = JSON.stringify({
      id: owner,
      agency_id: cfg.agencyId,
      email: ownerEmail,
      provisioned_by: 'admin',
      password_hash: 'forged',
    });
    await asAdmin(c =>
      c.query(
        "INSERT INTO sample_reset_rows (agency_id, table_name, row_key, row_data) VALUES ($1, 'users', $2, $3::jsonb)",
        [cfg.agencyId, JSON.stringify([owner]), forged],
      ),
    );
    const before = (await svc.status())!.resets;
    try {
      await assert.rejects(svc.reset({force: true}), /not a sample account/);
      assert.equal(
        await count(
          'SELECT count(*)::int AS n FROM users WHERE password_hash=$1',
          ['forged'],
        ),
        0,
      );
      assert.equal((await svc.status())!.resets, before);
    } finally {
      await asAdmin(c =>
        c.query(
          "DELETE FROM sample_reset_rows WHERE table_name='users' AND row_key=$1",
          [JSON.stringify([owner])],
        ),
      );
    }
    // 3. The owner role can purge the recording. The change is rolled back so other tests keep it.
    const purged = await asLogin(migrationUrl(), async c => {
      await c.query('BEGIN');
      try {
        await c.query('SET ROLE qcp_owner');
        const r = await c.query('DELETE FROM sample_reset_rows');
        const st = await c.query('DELETE FROM sample_reset_state');
        return [r.rowCount, st.rowCount];
      } finally {
        await c.query('ROLLBACK');
      }
    });
    assert.ok(purged[0]! > 0 && purged[1] === 1, `purged ${purged.join()}`);
  },
);

test(
  'sandbox:load --record-current refuses a second recording, and another user stops it',
  {skip},
  async () => {
    const env = {
      QCP_STATE: 'training',
      QCP_ALLOW_DEV_KEY: '1',
      DATABASE_URL: appUrl(),
      DATABASE_URL_DIRECT: migrationUrl(),
    };
    const twice = await script('scripts/load_sample_cases.ts', env, [
      '--record-current',
    ]);
    assert.notEqual(twice.code, 0, twice.out);
    assert.match(twice.out, /already recorded/);
    // The owner account is made after the load. It must stop a recording and survive.
    const owner = randomUUID();
    await dbA.query(
      "INSERT INTO users (id, agency_id, email, display_name) VALUES ($1,$2,$3,'Owner')",
      [owner, cfg.agencyId, `owner.${secret()}@example.invalid`],
    );
    const saved = (
      await asAdmin(c => c.query('SELECT * FROM sample_reset_state'))
    ).rows[0] as Record<string, unknown>;
    await asAdmin(c => c.query('DELETE FROM sample_reset_state'));
    try {
      const withOwner = await script('scripts/load_sample_cases.ts', env, [
        '--record-current',
      ]);
      assert.notEqual(withOwner.code, 0, withOwner.out);
      assert.match(withOwner.out, /did not make/);
    } finally {
      // Put the state back, so the other tests do not depend on this one.
      await asAdmin(c =>
        c.query(
          'INSERT INTO sample_reset_state (agency_id, recorded_at, last_reset_at, resets, last_result, sample_emails, sample_roles) VALUES ($1,$2,$3,$4,$5,$6,$7)',
          [
            saved.agency_id,
            saved.recorded_at,
            saved.last_reset_at,
            saved.resets,
            saved.last_result,
            saved.sample_emails,
            saved.sample_roles,
          ],
        ),
      );
    }
    assert.equal(
      await count('SELECT count(*)::int AS n FROM users WHERE id=$1', [owner]),
      1,
    );
  },
);

test(
  'the recording functions read the real tables when the app login has a temporary table of the same name, and fix their search path',
  {skip},
  async () => {
    const proc = await asAdmin(c =>
      c.query<{proname: string; proconfig: string[]}>(
        "SELECT proname, proconfig FROM pg_proc WHERE proname IN ('sample_reset_record', 'sample_reset_finish')",
      ),
    );
    assert.equal(proc.rows.length, 2);
    for (const r of proc.rows)
      assert.deepEqual(
        r.proconfig,
        ['search_path=pg_catalog, public, pg_temp'],
        r.proname,
      );
    // No login may make a temporary table, so the attack needs the right granted first.
    await asLogin(appUrl(), async c => {
      await assert.rejects(
        c.query('CREATE TEMP TABLE users (id text)'),
        /permission denied to create temporary tables/,
      );
    });
    await asAdmin(c => c.query(`GRANT TEMPORARY ON DATABASE ${DB} TO ${APP}`));
    try {
      await asLogin(appUrl(), async c => {
        // An empty temporary state table would hide the real recording from an unqualified check.
        await c.query(
          'CREATE TEMP TABLE sample_reset_state (LIKE public.sample_reset_state)',
        );
        await c.query('CREATE TEMP TABLE users (LIKE public.users)');
        await c.query('CREATE TEMP TABLE cases (LIKE public.cases)');
        await assert.rejects(
          c.query('SELECT sample_reset_record($1, $2::text[], $3::text[])', [
            cfg.agencyId,
            [DEMO_SIGN_INS[0].email],
            ['qc_supervisor'],
          ]),
          /already recorded/,
        );
        // The finish function updates the real state row, not the temporary one.
        await c.query("SELECT sample_reset_finish($1, '{}'::jsonb)", [
          cfg.agencyId,
        ]);
        assert.equal(
          (await c.query('SELECT 1 FROM pg_temp.sample_reset_state')).rows
            .length,
          0,
        );
      });
    } finally {
      await asAdmin(c =>
        c.query(`REVOKE TEMPORARY ON DATABASE ${DB} FROM ${APP}`),
      );
    }
  },
);

test(
  'a login for another agency sees none of the recording and cannot record or finish for this agency',
  {skip},
  async () => {
    const other = loadStateConfig('demo');
    assert.notEqual(other.agencyId, cfg.agencyId);
    const otherLogin = 'qcp_app_other_agency';
    const otherPassword = secret();
    // configure_agency maps the migration login to one agency only, so the other agency gets just its app login.
    const made = await script(
      'scripts/db_login.ts',
      {DATABASE_URL: migrationUrl(), DB_LOGIN_PASSWORD: otherPassword},
      ['--login', otherLogin, '--agency', other.agencyId, '--purpose', 'app'],
    );
    assert.equal(made.code, 0, made.out);
    await asLogin(url(otherLogin, otherPassword), async c => {
      for (const table of [
        'sample_reset_rows',
        'sample_reset_state',
        'users',
        'cases',
      ])
        assert.equal(
          (await c.query(`SELECT 1 FROM ${table}`)).rows.length,
          0,
          `${table} shows nothing of the other agency`,
        );
      await assert.rejects(
        c.query('SELECT sample_reset_record($1, $2::text[], $3::text[])', [
          cfg.agencyId,
          [DEMO_SIGN_INS[0].email],
          ['qc_supervisor'],
        ]),
        /only for the agency this login belongs to/,
      );
      await assert.rejects(
        c.query("SELECT sample_reset_finish($1, '{}'::jsonb)", [cfg.agencyId]),
        /only for the agency this login belongs to/,
      );
      await assert.rejects(
        c.query('SELECT sample_reset_record($1, $2::text[], $3::text[])', [
          other.agencyId,
          [DEMO_SIGN_INS[0].email],
          ['qc_supervisor'],
        ]),
        /No sample users exist/,
      );
    });
    // This agency's recording is untouched.
    assert.ok(
      (await count(
        'SELECT count(*)::int AS n FROM sample_reset_rows WHERE agency_id=$1',
        [cfg.agencyId],
      )) > 0,
    );
  },
);

test(
  'only the app login can run the two functions: the reporting and audit logins and PUBLIC cannot',
  {skip},
  async () => {
    const fns = [
      'sample_reset_record(text, text[], text[])',
      'sample_reset_finish(text, jsonb)',
    ];
    await asAdmin(async c => {
      for (const fn of fns) {
        for (const [role, want] of [
          ['qcp_app', true],
          ['qcp_reporting', false],
          ['qcp_audit_read', false],
        ] as const) {
          const r = await c.query<{ok: boolean}>(
            'SELECT has_function_privilege($1, $2, $3) AS ok',
            [role, fn, 'EXECUTE'],
          );
          assert.equal(r.rows[0].ok, want, `${role} on ${fn}`);
        }
        const pub = await c.query<{n: number}>(
          `SELECT count(*)::int AS n FROM pg_proc p, aclexplode(p.proacl) a
            WHERE p.oid = $1::regprocedure AND a.grantee = 0`,
          [fn],
        );
        assert.equal(pub.rows[0].n, 0, `PUBLIC on ${fn}`);
      }
    });
  },
);
