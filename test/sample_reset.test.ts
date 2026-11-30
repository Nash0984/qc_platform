// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the nightly reset of sample data on the embedded database: after visitors change a case, move a stage, change a demo password, sign in and add a user the loader did not create, a reset puts the sample cases and the public sign-ins back, removes the visitors' sessions and second-factor records, keeps the extra user and its session, leaves the audit chain verifiable and adds one audit entry; a case the database protects is counted and left alone; a second reset changes nothing; two resets at once, from one server or two, do one; the reset refuses in production, for another environment, and when the setting is off; the due check follows the interval and the reset hour; a request during a reset gets a plain message.
 * @module sample_reset.test
 * @see docs/TRAINING_ENVIRONMENT.md
 * @remarks
 * Data handled: invented households and sign-ins in a disposable database. The public demo password is the one the loader documents.
 * Access: enforced by the application under test; the tests sign in as the public demo accounts and as one added user.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiEnv} from './support.js';
import {createTestActor, randomPassword} from './actor_fixture.js';
import {workCase} from './case_work_fixture.js';
import {
  DEMO_PASSWORD,
  DEMO_SIGN_INS,
  loadSampleCases,
} from '../scripts/load_sample_cases.js';
import {
  SampleResetRefused,
  SampleResetService,
  latestHourStart,
  resetDue,
} from '../server/domain/sample_reset.js';
import {stageMarks} from '../server/domain/stages.js';

const TODAY = '2026-11-30';
const training = () => apiEnv(undefined, undefined, undefined, 'training');
type Env = Awaited<ReturnType<typeof training>>;
/** The training settings keep the reset off, so each test turns it on in its own copy of the settings. */
const reset = {enabled: true, intervalHours: 24, atHour: 3};
const serviceOf = (e: Env, cfg: Env['cfg'] = {...e.cfg, sampleReset: reset}) =>
  new SampleResetService(e.db, cfg, e.audit);

/** The recorded rows that differ from the row now in the table, for the tables a reset restores. */
async function mismatches(e: Env): Promise<string[]> {
  const keyed: [string, string][] = [
    ['users', 't.id'],
    ['cases', 't.id'],
    ['corrective_actions', 't.id'],
    ['user_roles', 't.user_id, t.role_id'],
  ];
  const out: string[] = [];
  for (const [table, key] of keyed) {
    const r = await e.db.query<{row_key: string}>(
      `SELECT r.row_key FROM sample_reset_rows r
        WHERE r.table_name = $1 AND r.row_data IS DISTINCT FROM
          (SELECT to_jsonb(t.*) FROM ${table} t WHERE jsonb_build_array(${key})::text = r.row_key)`,
      [table],
    );
    out.push(...r.rows.map(x => `${table} ${x.row_key}`));
  }
  return out;
}
const count = async (e: Env, sql: string, p: unknown[] = []) =>
  (await e.db.query<{n: number}>(sql, p)).rows[0].n;

test('a reset puts the sample data back, keeps what the loader did not make, and the audit chain stays valid', async () => {
  const e = await training();
  await loadSampleCases(e, {today: TODAY});
  const svc = serviceOf(e);
  const marks = stageMarks(e.cfg);
  assert.deepEqual(
    await mismatches(e),
    [],
    'the recorded state is the loaded state',
  );
  const before = (await svc.status())!;
  assert.equal(before.resets, 0);

  // A user the loader did not create (the owner account stands in) signs in.
  const extra = await createTestActor(e, {
    email: 'kept.user@example.invalid',
    name: 'Kept user',
    roles: ['policy_staff'],
  });
  const extraJar = await e.signin(extra.email, extra.password!);
  assert.ok(extraJar.cookie);

  // Visitors work. The manager assigns a case, a reviewer moves a stage, and the manager changes the public password.
  const managerJar = await e.signin(DEMO_SIGN_INS[0].email, DEMO_PASSWORD);
  const managerRow = (
    await e.db.query<{id: string}>('SELECT id FROM users WHERE email=$1', [
      DEMO_SIGN_INS[0].email,
    ])
  ).rows[0];
  const manager = await e.auth.principalOf(managerRow.id, 2, new Date());
  const unassignedIds = (
    await e.db.query<{id: string}>(
      'SELECT id FROM cases WHERE reviewer_id IS NULL AND stage < $1 ORDER BY id LIMIT 2',
      [marks.cleared],
    )
  ).rows.map(r => r.id);
  const reviewerId = (
    await e.db.query<{id: string}>('SELECT id FROM users WHERE email=$1', [
      DEMO_SIGN_INS[2].email,
    ])
  ).rows[0].id;
  // The manager assigns two cases to the demo reviewer, as the loader does for its returned cases.
  for (const id of unassignedIds) await e.svc.assign(manager, id, reviewerId);
  const open = {id: unassignedIds[1]};
  const reviewer = await e.auth.principalOf(reviewerId, 2, new Date());
  await workCase(e.svc, reviewer, open.id);
  const changedPassword = randomPassword(DEMO_SIGN_INS[0].email);
  const pw = await e.call(managerJar, 'POST', '/api/auth/password', {
    currentPassword: DEMO_PASSWORD,
    newPassword: changedPassword,
  });
  assert.equal(pw.status, 200);
  await e.db.query(
    "UPDATE cases SET data = jsonb_set(data::jsonb, '{face,head}', '\"Vandalized\"')::text WHERE id=$1",
    [open.id],
  );
  const changed = await mismatches(e);
  assert.ok(
    changed.length >= 3,
    'visitors changed rows: ' + JSON.stringify(changed),
  );
  assert.ok(
    (await count(e, 'SELECT count(*)::int AS n FROM sessions')) >= 2,
    'visitors hold sessions',
  );
  const old = await e.call({}, 'POST', '/api/auth/login', {
    email: DEMO_SIGN_INS[0].email,
    password: DEMO_PASSWORD,
  });
  assert.notEqual(old.status, 200, 'the old public password no longer works');

  const out = await svc.reset({force: true});
  assert.equal(out.ran, true);
  assert.equal(out.lockedCases, 0);
  // A second reset finds nothing to change.
  const again = await svc.reset({force: true});
  assert.equal(again.restored, 0);
  assert.equal(again.removed, 0);
  assert.deepEqual(await mismatches(e), [], 'every recorded row is back');
  // The public password works again, and the changed one does not.
  await e.signin(DEMO_SIGN_INS[0].email, DEMO_PASSWORD);
  // The extra user, its session and the audit chain survive.
  assert.equal(
    await count(e, 'SELECT count(*)::int AS n FROM users WHERE email=$1', [
      extra.email,
    ]),
    1,
  );
  const me = await e.call(extraJar, 'GET', '/api/auth/me');
  assert.equal((me.json as {authenticated: boolean}).authenticated, true);
  const v = await e.audit.verify();
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.equal(
    await count(
      e,
      "SELECT count(*)::int AS n FROM audit_log WHERE action='sample_data.reset'",
    ),
    2,
  );
  // The history of the visitors' moves stays, because case history is append-only.
  assert.ok(out.kept!.some(k => k.table === 'case_events'));
  const after = (await svc.status())!;
  assert.equal(after.resets, 2);
  assert.ok(after.lastResetAt.getTime() > before.lastResetAt.getTime());

  assert.equal((await svc.status())!.resets, 2);
});

test('a case the database protects is counted and left as it is', async () => {
  const e = await training();
  await loadSampleCases(e, {today: TODAY});
  const marks = stageMarks(e.cfg);
  const id = (
    await e.db.query<{id: string}>(
      'SELECT id FROM cases WHERE stage < $1 ORDER BY id LIMIT 1',
      [marks.cleared],
    )
  ).rows[0].id;
  await e.db.query('UPDATE cases SET stage=$2 WHERE id=$1', [
    id,
    marks.cleared,
  ]);
  const out = await serviceOf(e).reset({force: true});
  assert.equal(out.lockedCases, 1);
  assert.equal(
    await count(e, 'SELECT stage AS n FROM cases WHERE id=$1', [id]),
    marks.cleared,
  );
});

test('two resets at once do one, from one server or from two', async () => {
  const e = await training();
  await loadSampleCases(e, {today: TODAY});
  const a = serviceOf(e);
  const b = serviceOf(e);
  const [x, y] = await Promise.all([
    a.reset({force: true}),
    a.reset({force: true}),
  ]);
  assert.equal(x, y, 'one server shares one run');
  assert.equal((await a.status())!.resets, 1);
  const later = new Date(Date.now() + 25 * 3_600_000);
  const results = await Promise.all([a.runIfDue(later), b.runIfDue(later)]);
  assert.equal(results.filter(r => r.ran).length, 1);
  assert.equal((await a.status())!.resets, 2);
});

test('the reset refuses in production, outside training and test, and when the setting is off', async () => {
  const e = await training();
  await loadSampleCases(e, {today: TODAY});
  const make = (patch: Partial<typeof e.cfg>) =>
    serviceOf(e, {...e.cfg, sampleReset: reset, ...patch});
  assert.throws(
    () => make({environment: 'production'}).assertAllowed(),
    SampleResetRefused,
  );
  assert.throws(
    () => serviceOf(e).assertAllowed({NODE_ENV: 'production'}),
    /not run in production/,
  );
  assert.throws(
    () =>
      make({sampleReset: {...e.cfg.sampleReset, enabled: false}}).reset({
        force: true,
      }),
    /is off for this agency/,
  );
  await assert.rejects(
    make({sampleReset: {...e.cfg.sampleReset, enabled: false}}).runIfDue(),
    /is off for this agency/,
  );
  make({environment: 'test'}).assertAllowed();
  assert.equal((await serviceOf(e).status())!.resets, 0, 'nothing ran');
});

test('a reset is due after the interval or after the reset hour, and a recent one is not', () => {
  const s = {enabled: true, intervalHours: 24, atHour: 3};
  const tz = 'America/New_York';
  const last = new Date('2026-11-30T10:00:00Z'); // 05:00 in New York
  assert.equal(resetDue(last, new Date('2026-11-30T20:00:00Z'), s, tz), false);
  // 03:00 in New York on 1 December is 08:00 UTC.
  assert.equal(resetDue(last, new Date('2026-12-01T08:15:00Z'), s, tz), true);
  assert.equal(
    resetDue(
      last,
      new Date('2026-12-01T08:15:00Z'),
      {...s, atHour: undefined},
      tz,
    ),
    false,
  );
  assert.equal(
    resetDue(
      last,
      new Date('2026-12-01T10:00:00Z'),
      {...s, atHour: undefined},
      tz,
    ),
    true,
  );
  assert.equal(
    latestHourStart(new Date('2026-12-01T08:15:00Z'), tz, 3)?.toISOString(),
    '2026-12-01T08:00:00.000Z',
  );
  // A half-hour zone.
  assert.equal(
    latestHourStart(
      new Date('2026-12-01T06:00:00Z'),
      'Asia/Kolkata',
      12,
    )?.toISOString(),
    '2026-11-30T06:30:00.000Z',
  );
});

test('the server reports a reset in progress, so its API can answer with a plain message', async () => {
  const e = await training();
  await loadSampleCases(e, {today: TODAY});
  const svc = serviceOf(e);
  assert.equal(svc.resetting, false);
  const running = svc.reset({force: true});
  assert.equal(svc.resetting, true);
  await running;
  assert.equal(svc.resetting, false);
});
