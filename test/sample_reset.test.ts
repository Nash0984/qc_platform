// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the scheduled reset of sample data on the embedded database: the setting is off by default, can be set, and is refused in production; the loader records only its own users, roles and SYN- cases, and a recording refuses when another user exists, when a sample account holds an extra role, and never copies another agency's rows; after visitors change a case, move a stage, change a demo password, sign in with a passkey, add a letter and add a user the loader did not create, a reset puts the sample rows back, removes the visitors' sessions, passkeys and letters, keeps the added user and an owner-role account, and leaves the audit chain valid with one entry that names the setting; a case a visitor really cleared stays locked with its clearance; a column added after the recording keeps its value; a letter with a saved PDF stays; a second reset changes nothing; two resets at once do one; the reset refuses in production, in another environment, and when the setting is off; the startup check and the timer run a due reset; the reset hour follows daylight saving changes.
 * @module sample_reset.test
 * @see docs/TRAINING_ENVIRONMENT.md
 * @remarks
 * Data handled: invented households and sign-ins in a disposable database. The public demo password is the one the loader documents.
 * Access: enforced by the application under test; the tests sign in as the public demo accounts and as one added user.
 */
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiEnv} from './support.js';
import {createTestActor, randomPassword} from './actor_fixture.js';
import {workCase} from './case_work_fixture.js';
import {
  SAMPLE_IDENTITY,
  loadSampleCases,
} from '../scripts/load_sample_cases.js';
import {
  AgencyConfigSchema,
  loadStateConfig,
  validateInvariants,
} from '../server/config.js';
import {
  SampleResetRefused,
  SampleResetService,
  latestHourStart,
  recordSampleRows,
  resetDue,
  startSampleResetTimer,
} from '../server/domain/sample_reset.js';
import {
  DEMO_PASSWORD,
  DEMO_SIGN_INS,
} from '../server/domain/sample_sign_ins.js';
import {stageMarks} from '../server/domain/stages.js';
import {assertRefusals, recordedMismatches} from './sample_reset_support.js';

const TODAY = '2026-11-30';
/** The training agency with the passkey skip off, so the sample sign-ins get a full session with a second factor and can change their password, as the reset must undo. */
const training = () =>
  apiEnv(
    c => {
      c.auth.sampleSignInsSkipSecondFactor = false;
    },
    undefined,
    undefined,
    'training',
  );
type Env = Awaited<ReturnType<typeof training>>;
/** The reset as the training settings turn it on. Each test passes it in its own copy of the settings, so a test does not depend on the shipped file. */
const ON = {enabled: true, intervalHours: 24, atHour: 3};
const serviceOf = (e: Env, cfg: Env['cfg'] = {...e.cfg, sampleReset: ON}) =>
  new SampleResetService(e.db, cfg, e.audit);
const count = async (e: Env, sql: string, p: unknown[] = []) =>
  (await e.db.query<{n: number}>(sql, p)).rows[0].n;

/** The recorded rows that differ from the row now in the table, for every table the reset restores. */
const mismatches = (e: Env) =>
  recordedMismatches(
    (sql, params) => e.db.query(sql, params),
    stageMarks(e.cfg).cleared,
  );

test('the setting is off by default, on for the training agency, can be set, and is refused in production', () => {
  assert.deepEqual(AgencyConfigSchema.shape.sampleReset.parse(undefined), {
    enabled: false,
    intervalHours: 24,
  });
  for (const state of ['demo', 'dev-keycloak', 'de'])
    assert.equal(loadStateConfig(state).sampleReset.enabled, false, state);
  // The public sandbox runs the training agency, and the Applied Policy Systems site tells visitors its data resets each day.
  assert.deepEqual(loadStateConfig('training').sampleReset, ON);
  assert.deepEqual(
    AgencyConfigSchema.shape.sampleReset.parse({
      enabled: true,
      intervalHours: 6,
      atHour: 3,
    }),
    {enabled: true, intervalHours: 6, atHour: 3},
  );
  assert.throws(() =>
    AgencyConfigSchema.shape.sampleReset.parse({enabled: true, atHour: 24}),
  );
  const base = loadStateConfig('training');
  const mentions = (c: typeof base) =>
    validateInvariants(c).filter(m => m.includes('sampleReset'));
  assert.deepEqual(mentions({...base, sampleReset: ON}), []);
  assert.equal(
    mentions({...base, environment: 'production', sampleReset: ON}).length,
    1,
  );
});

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
  // The recording holds only the loader's accounts.
  assert.equal(
    await count(
      e,
      "SELECT count(*)::int AS n FROM sample_reset_rows WHERE table_name='users'",
    ),
    SAMPLE_IDENTITY.emails.length,
  );

  // A user the loader did not create, and an owner-role account, appear after the load.
  const extra = await createTestActor(e, {
    email: 'kept.user@example.invalid',
    name: 'Kept user',
    roles: ['policy_staff'],
  });
  const extraJar = await e.signin(extra.email, extra.password!);
  assert.ok(extraJar.cookie);
  const ownerId = randomUUID();
  await e.db.query(
    "INSERT INTO users (id, agency_id, email, display_name, password_hash) VALUES ($1,$2,'owner.stand.in@example.invalid','Owner','owner-hash')",
    [ownerId, e.cfg.agencyId],
  );
  await e.db.query(
    "INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'software_owner')",
    [ownerId],
  );

  // Visitors work as the public supervisor and reviewer.
  const supervisorJar = await e.signin(DEMO_SIGN_INS[0].email, DEMO_PASSWORD);
  const supervisorRow = (
    await e.db.query<{id: string}>('SELECT id FROM users WHERE email=$1', [
      DEMO_SIGN_INS[0].email,
    ])
  ).rows[0];
  const supervisor = await e.auth.principalOf(supervisorRow.id, 2, new Date());
  const [assignOnly, moved] = (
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
  for (const id of [assignOnly, moved])
    await e.svc.assign(supervisor, id, reviewerId);
  await workCase(
    e.svc,
    await e.auth.principalOf(reviewerId, 2, new Date()),
    moved,
  );
  const pw = await e.call(supervisorJar, 'POST', '/api/auth/password', {
    currentPassword: DEMO_PASSWORD,
    newPassword: randomPassword(DEMO_SIGN_INS[0].email),
  });
  assert.equal(pw.status, 200);
  await e.db.query(
    "UPDATE cases SET data = jsonb_set(data::jsonb, '{face,head}', '\"Vandalized\"')::text WHERE id=$1",
    [moved],
  );
  // Visitors also change recorded child rows: a clearance, a review task and a plan event.
  await e.db.query("UPDATE clearances SET comment='vandal'");
  await e.db.query("UPDATE hitl_tasks SET status='withdrawn'");
  await e.db.query("UPDATE corrective_action_events SET note='vandal'");
  // A visitor adds one letter without a PDF and one with a saved PDF.
  const template = randomUUID();
  await e.db.query(
    `INSERT INTO letter_templates (id, agency_id, kind, language, version, title, body, authored_by)
     VALUES ($1,$2,'reminder','en',1,'t','b','x')`,
    [template, e.cfg.agencyId],
  );
  const letterIds = [randomUUID(), randomUUID()];
  for (const id of letterIds)
    await e.db.query(
      `INSERT INTO letters (id, agency_id, case_id, template_id, kind, template_version, rendered, sent_on, response_due, created_by)
       VALUES ($1,$2,$3,$4,'reminder',1,'text','2026-11-30','2026-12-10','x')`,
      [id, e.cfg.agencyId, moved, template],
    );
  await e.db.query(
    "INSERT INTO letter_pdfs (letter_id, agency_id, pdf, sha256) VALUES ($1,$2,'\\x00',$3)",
    [letterIds[1], e.cfg.agencyId, `sha256:${'a'.repeat(64)}`],
  );
  const changed = await mismatches(e);
  for (const table of [
    'clearances',
    'hitl_tasks',
    'corrective_action_events',
    'users',
    'cases',
  ])
    assert.ok(
      changed.some(c => c.startsWith(`${table} `)),
      `visitors changed ${table}: ${changed.join()}`,
    );
  assert.ok(
    await count(e, 'SELECT count(*)::int AS n FROM sessions WHERE user_id=$1', [
      supervisorRow.id,
    ]),
    'the supervisor holds a session',
  );
  assert.ok(
    await count(
      e,
      'SELECT count(*)::int AS n FROM webauthn_credentials WHERE user_id=$1',
      [supervisorRow.id],
    ),
    'the supervisor holds a passkey',
  );
  const old = await e.call({}, 'POST', '/api/auth/login', {
    email: DEMO_SIGN_INS[0].email,
    password: DEMO_PASSWORD,
  });
  assert.notEqual(old.status, 200, 'the old public password no longer works');

  const out = await svc.reset({force: true});
  assert.equal(out.ran, true);
  assert.equal(out.lockedCases, 0);
  const again = await svc.reset({force: true});
  assert.equal(again.restored, 0, 'a second reset changes nothing');
  assert.equal(again.removed, 0);
  assert.deepEqual(await mismatches(e), [], 'every recorded row is back');
  assert.equal(
    await count(
      e,
      "SELECT count(*)::int AS n FROM clearances WHERE comment='vandal'",
    ),
    0,
  );
  assert.equal(
    await count(
      e,
      "SELECT count(*)::int AS n FROM hitl_tasks WHERE status='withdrawn'",
    ),
    0,
  );
  assert.equal(
    await count(e, 'SELECT count(*)::int AS n FROM sessions WHERE user_id=$1', [
      supervisorRow.id,
    ]),
    0,
    'the supervisor session is gone',
  );
  assert.equal(
    await count(
      e,
      'SELECT count(*)::int AS n FROM webauthn_credentials WHERE user_id=$1',
      [supervisorRow.id],
    ),
    0,
    'the passkey is gone',
  );
  const lettersLeft = (
    await e.db.query<{id: string}>('SELECT id FROM letters WHERE case_id=$1', [
      moved,
    ])
  ).rows.map(r => r.id);
  assert.deepEqual(
    lettersLeft,
    [letterIds[1]],
    'only the letter with a PDF stays',
  );
  // The public password works again.
  await e.signin(DEMO_SIGN_INS[0].email, DEMO_PASSWORD);
  // The added user, the owner-role account, their sessions and the audit chain survive.
  assert.equal(
    await count(e, 'SELECT count(*)::int AS n FROM users WHERE email=$1', [
      extra.email,
    ]),
    1,
  );
  const me = await e.call(extraJar, 'GET', '/api/auth/me');
  assert.equal((me.json as {authenticated: boolean}).authenticated, true);
  const owner = (
    await e.db.query<{password_hash: string}>(
      'SELECT password_hash FROM users WHERE id=$1',
      [ownerId],
    )
  ).rows[0];
  assert.equal(owner.password_hash, 'owner-hash');
  assert.equal(
    await count(
      e,
      "SELECT count(*)::int AS n FROM user_roles WHERE user_id=$1 AND role_id='software_owner'",
      [ownerId],
    ),
    1,
  );
  assert.equal(
    await count(
      e,
      "SELECT count(*)::int AS n FROM sample_reset_rows WHERE row_data::text LIKE '%owner-hash%' OR row_data::text LIKE '%kept.user%'",
    ),
    0,
    'no other user is in the recording',
  );
  const v = await e.audit.verify();
  assert.equal(v.ok, true, JSON.stringify(v));
  const entry = (
    await e.db.query<{detail: string}>(
      "SELECT detail FROM audit_log WHERE action='sample_data.reset' ORDER BY seq LIMIT 1",
    )
  ).rows[0];
  assert.deepEqual(
    (JSON.parse(entry.detail) as {setting: unknown}).setting,
    ON,
  );
  assert.equal(
    await count(
      e,
      "SELECT count(*)::int AS n FROM audit_log WHERE action='sample_data.reset'",
    ),
    2,
  );
  const after = (await svc.status())!;
  assert.equal(after.resets, 2);
  assert.ok(after.lastResetAt.getTime() > before.lastResetAt.getTime());
});

test('a case a visitor really cleared stays locked with its recorded clearance and review task, and the reset counts it', async () => {
  const e = await training();
  await loadSampleCases(e, {today: TODAY});
  const marks = stageMarks(e.cfg);
  const supervisor = await e.auth.principalOf(
    (
      await e.db.query<{id: string}>('SELECT id FROM users WHERE email=$1', [
        DEMO_SIGN_INS[0].email,
      ])
    ).rows[0].id,
    2,
    new Date(),
  );
  // A returned sample case has a recorded clearance and a recorded review task.
  const target = (
    await e.db.query<{id: string; reviewer_id: string}>(
      `SELECT c.id, c.reviewer_id FROM cases c
        WHERE EXISTS (SELECT 1 FROM clearances x WHERE x.case_id = c.id)
          AND EXISTS (SELECT 1 FROM hitl_tasks h WHERE h.case_id = c.id) AND c.stage < $1
        ORDER BY c.id LIMIT 1`,
      [marks.cleared],
    )
  ).rows[0];
  const id = target.id;
  const reviewer = await e.auth.principalOf(target.reviewer_id, 2, new Date());
  // The reviewer sends the returned case back for review, and the supervisor clears it.
  for (let stage = 2; stage < marks.supervisory_review; stage++)
    await e.svc.advance(
      reviewer,
      id,
      (await e.svc.get(reviewer, id)).summary.version,
    );
  await e.svc.clearance(supervisor, id, {decision: 'cleared'});
  assert.ok(
    (await count(e, 'SELECT stage AS n FROM cases WHERE id=$1', [id])) >=
      marks.cleared,
  );
  // The visitor's own changes to the locked case's child rows must not be written back.
  await e.db.query(
    "UPDATE clearances SET comment='kept by visitor' WHERE case_id=$1",
    [id],
  );
  await e.db.query(
    "UPDATE hitl_tasks SET status='withdrawn' WHERE case_id=$1",
    [id],
  );
  const out = await serviceOf(e).reset({force: true});
  assert.equal(out.lockedCases, 1);
  // Only the recorded rows count: clearing the case also made new rows.
  const recordedIn = (table: string, status: string, col: string) =>
    count(
      e,
      `SELECT count(*)::int AS n FROM ${table} t JOIN sample_reset_rows r
         ON r.table_name = '${table}' AND r.row_key = jsonb_build_array(t.id)::text
        WHERE t.case_id = $1 AND t.${col} = $2`,
      [id, status],
    );
  const recordedRows = (table: string) =>
    count(
      e,
      `SELECT count(*)::int AS n FROM sample_reset_rows r WHERE r.table_name = '${table}' AND r.row_data->>'case_id' = $1`,
      [id],
    );
  assert.ok((await recordedRows('clearances')) >= 1);
  assert.ok((await recordedRows('hitl_tasks')) >= 1);
  assert.equal(
    await recordedIn('clearances', 'kept by visitor', 'comment'),
    await recordedRows('clearances'),
    'the recorded clearances of a locked case are not written back',
  );
  assert.equal(
    await recordedIn('hitl_tasks', 'withdrawn', 'status'),
    await recordedRows('hitl_tasks'),
    'the recorded review tasks of a locked case are not written back',
  );
  assert.deepEqual(await mismatches(e), []);
});

test('a forged recorded row stops the whole reset and changes nothing', async () => {
  const e = await training();
  await loadSampleCases(e, {today: TODAY});
  const svc = serviceOf(e);
  const ownerId = randomUUID();
  await e.db.query(
    "INSERT INTO users (id, agency_id, email, display_name, password_hash) VALUES ($1,$2,'real.owner@example.invalid','Owner','owner-hash')",
    [ownerId, e.cfg.agencyId],
  );
  await e.db.query("UPDATE users SET display_name='Vandal' WHERE email=$1", [
    DEMO_SIGN_INS[0].email,
  ]);
  const before = await count(e, 'SELECT count(*)::int AS n FROM audit_log');
  const forge = (table: string, key: string, data: string) =>
    e.db.query(
      'INSERT INTO sample_reset_rows (agency_id, table_name, row_key, row_data) VALUES ($1,$2,$3,$4::jsonb)',
      [e.cfg.agencyId, table, key, data],
    );
  // The app login has no INSERT right on the recording, so a forged row needs a stronger login. The reset must still refuse it.
  const sampleUser = (
    await e.db.query<{id: string}>('SELECT id FROM users WHERE email=$1', [
      DEMO_SIGN_INS[2].email,
    ])
  ).rows[0].id;
  const forgeries: [string, string, string, RegExp][] = [
    [
      'users',
      JSON.stringify([ownerId]),
      JSON.stringify({
        id: ownerId,
        agency_id: e.cfg.agencyId,
        email: 'real.owner@example.invalid',
        provisioned_by: 'admin',
        password_hash: 'forged',
      }),
      /not a sample account/,
    ],
    [
      'user_roles',
      JSON.stringify([sampleUser, 'software_owner']),
      JSON.stringify({user_id: sampleUser, role_id: 'software_owner'}),
      /not a role of a sample account/,
    ],
  ];
  for (const [table, key, data, message] of forgeries) {
    await forge(table, key, data);
    await assert.rejects(svc.reset({force: true}), message);
    assert.equal(
      (
        await e.db.query<{password_hash: string}>(
          'SELECT password_hash FROM users WHERE id=$1',
          [ownerId],
        )
      ).rows[0].password_hash,
      'owner-hash',
    );
    assert.equal(
      await count(
        e,
        "SELECT count(*)::int AS n FROM user_roles WHERE role_id='software_owner'",
      ),
      0,
    );
    assert.equal(
      await count(
        e,
        "SELECT count(*)::int AS n FROM users WHERE display_name='Vandal'",
      ),
      1,
      'nothing was restored',
    );
    assert.equal((await svc.status())!.resets, 0);
    assert.equal(
      await count(e, 'SELECT count(*)::int AS n FROM audit_log'),
      before,
    );
    await e.db.query(
      'DELETE FROM sample_reset_rows WHERE row_key=$1 AND table_name=$2',
      [key, table],
    );
  }
  // With the forged rows gone the reset runs.
  assert.equal((await svc.reset({force: true})).ran, true);
});

test('a column added after the recording keeps its value', async () => {
  const e = await training();
  await loadSampleCases(e, {today: TODAY});
  await e.db.query(
    "ALTER TABLE users ADD COLUMN sample_extra text DEFAULT 'new'",
  );
  await e.db.query(
    "UPDATE users SET sample_extra='visitor', display_name='Changed' WHERE email=$1",
    [DEMO_SIGN_INS[1].email],
  );
  await serviceOf(e).reset({force: true});
  const row = (
    await e.db.query<{sample_extra: string; display_name: string}>(
      'SELECT sample_extra, display_name FROM users WHERE email=$1',
      [DEMO_SIGN_INS[1].email],
    )
  ).rows[0];
  assert.equal(row.display_name, DEMO_SIGN_INS[1].name);
  assert.equal(
    row.sample_extra,
    'visitor',
    'a column the recording lacks is left alone',
  );
});

test('a recording holds only the loader accounts and refuses anything else', async () => {
  const e = await training();
  const agency = e.cfg.agencyId;
  const id = {
    emails: ['a.sample@example.invalid', 'b.sample@example.invalid'],
    roles: ['qc_reviewer'],
  };
  const add = async (agencyId: string, email: string, role: string) => {
    const uid = randomUUID();
    await e.db.query(
      'INSERT INTO users (id, agency_id, email, display_name) VALUES ($1,$2,$3,$3)',
      [uid, agencyId, email],
    );
    await e.db.query(
      'INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2)',
      [uid, role],
    );
    return uid;
  };
  // Another agency has a user with the same email. A sample user holding a privileged role is refused.
  const other = await add('other-agency', id.emails[0], 'qc_reviewer');
  await add('other-agency', 'owner@example.invalid', 'software_owner');
  const a = await add(agency, id.emails[0], 'qc_reviewer');
  const b = await add(agency, id.emails[1], 'software_owner');
  await assert.rejects(
    recordSampleRows(e.db, agency, id),
    /holds a role the loader does not give: software_owner/,
  );
  await e.db.query(
    "UPDATE user_roles SET role_id='qc_reviewer' WHERE user_id=$1",
    [b],
  );
  // An extra user, such as the owner account, stops the recording.
  const owner = await add(
    agency,
    'real.owner@example.invalid',
    'software_owner',
  );
  await assert.rejects(recordSampleRows(e.db, agency, id), /did not make/);
  await e.db.query('DELETE FROM user_roles WHERE user_id=$1', [owner]);
  await e.db.query('DELETE FROM users WHERE id=$1', [owner]);
  // A sample account from SCIM is refused.
  await e.db.query("UPDATE users SET provisioned_by='scim' WHERE id=$1", [b]);
  await assert.rejects(recordSampleRows(e.db, agency, id), /SCIM/);
  await e.db.query("UPDATE users SET provisioned_by='admin' WHERE id=$1", [b]);
  const r = await recordSampleRows(e.db, agency, id);
  assert.equal(r.rows, 4, 'two users and their two roles');
  const keys = (
    await e.db.query<{row_key: string}>(
      "SELECT row_key FROM sample_reset_rows WHERE table_name IN ('users','user_roles')",
    )
  ).rows.map(x => x.row_key);
  assert.ok(
    keys.every(k => !k.includes(other)),
    'no other agency row',
  );
  assert.ok(keys.some(k => k.includes(a)));
  await assert.rejects(recordSampleRows(e.db, agency, id), /already recorded/);
  await assert.rejects(
    recordSampleRows(e.db, 'x', {...id, emails: ['real@agency.gov']}),
    SampleResetRefused,
  );
});

test('the recording function refuses empty list entries and unsafe lists, and the finish function bounds the time', async () => {
  const e = await training();
  await loadSampleCases(e, {today: TODAY});
  const agency = e.cfg.agencyId;
  // The owner account exists after the load, as on a live sandbox. A list with an empty entry must not slip past the "other users" check.
  await e.db.query(
    "INSERT INTO users (id, agency_id, email, display_name) VALUES ($1,$2,'real.owner@example.invalid','Owner')",
    [randomUUID(), agency],
  );
  await e.db.query('DELETE FROM sample_reset_state');
  const record = (emails: string, roles: string) =>
    e.db.query(`SELECT sample_reset_record($1, ${emails}, ${roles})`, [agency]);
  const roles = "ARRAY['qc_reviewer']";
  await assert.rejects(
    record("ARRAY['qc_reviewer@example.invalid', NULL]", roles),
    /no empty entry/,
  );
  await assert.rejects(
    record(
      "ARRAY['qc_reviewer@example.invalid']",
      "ARRAY['qc_reviewer', NULL]",
    ),
    /no empty entry/,
  );
  await assert.rejects(record('NULL', roles), /no empty entry/);
  // The same list with no empty entry is refused for the owner account, which proves the NULL check was what stopped the first call.
  await assert.rejects(
    record("ARRAY['qc_reviewer@example.invalid']", roles),
    /did not make/,
  );
  await assert.rejects(
    record("ARRAY['x@example.invalid']", "ARRAY['software_owner']"),
    /owner, administrator or security role/,
  );
  await assert.rejects(
    record("ARRAY['Admin@Example.invalid']", roles),
    /plain address/,
  );
  await assert.rejects(
    record("ARRAY['a@evil.example.invalid.com']", roles),
    /plain address/,
  );
});

test('the finish function stores the database clock, caps the count instead of failing, and refuses a missing or large result', async () => {
  const e = await training();
  await loadSampleCases(e, {today: TODAY});
  const agency = e.cfg.agencyId;
  const finish = (result: string | null = '{}') =>
    e.db.query('SELECT sample_reset_finish($1, $2::jsonb)', [agency, result]);
  await e.db.query(
    "UPDATE sample_reset_state SET last_reset_at = now() - interval '5 days'",
  );
  await finish();
  const st = (await serviceOf(e).status())!;
  assert.equal(st.resets, 1);
  assert.ok(Math.abs(st.lastResetAt.getTime() - Date.now()) < 60_000);
  assert.ok(
    st.lastResetAt.getTime() <= Date.now() + 1_000,
    'not in the future',
  );
  // The caller cannot name a time: the old three-argument call is gone.
  await assert.rejects(
    e.db.query(
      "SELECT sample_reset_finish($1, 'infinity'::timestamptz, '{}')",
      [agency],
    ),
    /does not exist/,
  );
  // At the cap the count stops and nothing fails, so a reset still works.
  await e.db.query('UPDATE sample_reset_state SET resets = 999999');
  await finish();
  await finish();
  assert.equal((await serviceOf(e).status())!.resets, 1_000_000);
  assert.equal((await serviceOf(e).reset({force: true})).ran, true);
  assert.equal((await serviceOf(e).status())!.resets, 1_000_000);
  await assert.rejects(finish(null), /missing or too large/);
  await assert.rejects(
    finish(JSON.stringify({x: 'y'.repeat(100_001)})),
    /missing or too large/,
  );
});

test('the roles the recording function refuses cover every owner, user-management and privileged role in the policy', () => {
  const cfg = loadStateConfig('training');
  const sql = readFileSync(
    new URL('../server/db/025_sample_data_reset.sql', import.meta.url),
    'utf8',
  );
  const list = /r IN \(([^)]*)\)/.exec(sql)![1];
  const refused = [...list.matchAll(/'([a-z_]+)'/g)].map(m => m[1]);
  const sampleRoles = new Set(SAMPLE_IDENTITY.roles);
  const owners = Object.entries(cfg.roles)
    .filter(([, role]) =>
      role.permissions.some(
        p => p.startsWith('software:') || p.startsWith('user:'),
      ),
    )
    .map(([id]) => id);
  const expected = [
    ...new Set([...cfg.accountManagement.privilegedRoles, ...owners]),
  ].filter(r => !sampleRoles.has(r));
  assert.ok(expected.includes('software_owner'));
  assert.ok(expected.includes('system_admin'));
  assert.deepEqual(
    expected.filter(r => !refused.includes(r)),
    [],
    'add the role to the list in server/db/025_sample_data_reset.sql',
  );
  for (const r of SAMPLE_IDENTITY.roles)
    assert.ok(!refused.includes(r), `${r} is a sample role`);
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
  await e.db.query(
    "UPDATE sample_reset_state SET last_reset_at = now() - interval '25 hours'",
  );
  const results = await Promise.all([a.runIfDue(), b.runIfDue()]);
  assert.equal(results.filter(r => r.ran).length, 1);
  assert.equal((await a.status())!.resets, 2);
});

test('the reset refuses in production, outside training and test, and when the setting is off', async () => {
  const e = await training();
  await loadSampleCases(e, {today: TODAY});
  assertRefusals(e.db, e.audit, e.cfg, ON);
  await assert.rejects(
    serviceOf(e, {...e.cfg, sampleReset: {...ON, enabled: false}}).runIfDue(),
    /is off for this agency/,
  );
  assert.throws(
    () =>
      serviceOf(e, {...e.cfg, sampleReset: {...ON, enabled: false}}).reset({
        force: true,
      }),
    /is off for this agency/,
  );
  assert.equal((await serviceOf(e).status())!.resets, 0, 'nothing ran');
});

test('the startup check and the timer run a due reset', async () => {
  const e = await training();
  await loadSampleCases(e, {today: TODAY});
  const svc = serviceOf(e);
  const old = () =>
    e.db.query(
      "UPDATE sample_reset_state SET last_reset_at = now() - interval '3 days'",
    );
  const waitFor = async (n: number) => {
    for (let i = 0; i < 400; i++) {
      if ((await svc.status())!.resets >= n) return;
      await sleep(50);
    }
    assert.fail(`no reset ${n}`);
  };
  const safe = (_label: string, f: () => Promise<unknown>) => () => {
    f().catch(() => undefined);
  };
  await old();
  const timer = startSampleResetTimer(svc, safe, 100);
  try {
    await waitFor(1); // the check at start
    await old();
    await waitFor(2); // a timer tick
  } finally {
    clearInterval(timer);
  }
  assert.equal((await svc.status())!.resets >= 2, true);
});

test('a reset is due after the interval or after the reset hour, also across daylight saving changes', () => {
  const s = {enabled: true, intervalHours: 24, atHour: 3};
  const tz = 'America/New_York';
  const at = (iso: string) => new Date(iso);
  const last = at('2026-11-30T10:00:00Z'); // 05:00 in New York
  assert.equal(resetDue(last, at('2026-11-30T20:00:00Z'), s, tz), false);
  assert.equal(resetDue(last, at('2026-12-01T08:15:00Z'), s, tz), true);
  const noHour = {...s, atHour: undefined};
  assert.equal(resetDue(last, at('2026-12-01T08:15:00Z'), noHour, tz), false);
  assert.equal(resetDue(last, at('2026-12-01T10:00:00Z'), noHour, tz), true);
  assert.equal(
    latestHourStart(at('2026-12-01T08:15:00Z'), tz, 3)?.toISOString(),
    '2026-12-01T08:00:00.000Z',
  );
  assert.equal(
    latestHourStart(
      at('2026-12-01T06:00:00Z'),
      'Asia/Kolkata',
      12,
    )?.toISOString(),
    '2026-11-30T06:30:00.000Z',
  );
  // Fall back, 1 November 2026: 01:00 happens twice (05:00Z and 06:00Z). The reset runs on the first pass only.
  const fall = {...s, atHour: 1};
  assert.equal(
    latestHourStart(at('2026-11-01T07:30:00Z'), tz, 1)?.toISOString(),
    '2026-11-01T05:00:00.000Z',
  );
  assert.equal(
    resetDue(at('2026-11-01T05:10:00Z'), at('2026-11-01T07:30:00Z'), fall, tz),
    false,
  );
  assert.equal(
    resetDue(at('2026-10-31T10:00:00Z'), at('2026-11-01T05:10:00Z'), fall, tz),
    true,
  );
  // Spring forward, 8 March 2026: 02:00 does not exist. The reset runs at 03:00 (07:00Z).
  const spring = {...s, atHour: 2};
  assert.equal(
    latestHourStart(at('2026-03-08T07:10:00Z'), tz, 2)?.toISOString(),
    '2026-03-08T07:00:00.000Z',
  );
  assert.equal(
    resetDue(
      at('2026-03-07T10:00:00Z'),
      at('2026-03-08T06:50:00Z'),
      spring,
      tz,
    ),
    false,
  );
  assert.equal(
    resetDue(
      at('2026-03-07T10:00:00Z'),
      at('2026-03-08T07:10:00Z'),
      spring,
      tz,
    ),
    true,
  );
  assert.equal(
    resetDue(
      at('2026-03-08T07:05:00Z'),
      at('2026-03-08T07:10:00Z'),
      spring,
      tz,
    ),
    false,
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

test('a database loaded before the reset existed is recorded on the next start, unless another user is there or the reset is off', async () => {
  const e = await training();
  await loadSampleCases(e, {today: TODAY});
  const recorded = () =>
    count(e, 'SELECT count(*)::int AS n FROM sample_reset_state');
  const again = (sampleReset: typeof ON) =>
    loadSampleCases({...e, cfg: {...e.cfg, sampleReset}}, {today: TODAY});
  // A database from before the reset: the loader's rows are there and nothing is recorded.
  const clear = async () => {
    await e.db.query('DELETE FROM sample_reset_rows');
    await e.db.query('DELETE FROM sample_reset_state');
  };
  await clear();
  const off = await again({...ON, enabled: false});
  assert.equal(off.alreadyLoaded, true);
  assert.equal(await recorded(), 0, 'the reset is off, so nothing is recorded');
  const on = await again(ON);
  assert.match(on.secondLook, /Recorded \d+ sample rows/);
  assert.equal(await recorded(), 1);
  const twice = await again(ON);
  assert.doesNotMatch(twice.secondLook, /Recorded/, 'recorded once only');
  // The owner account stops the recording; the start goes on and says why.
  await clear();
  await e.db.query(
    "INSERT INTO users (id, agency_id, email, display_name) VALUES ($1,$2,'real.owner@example.invalid','Owner')",
    [randomUUID(), e.cfg.agencyId],
  );
  const refused = await again(ON);
  assert.match(refused.secondLook, /nothing to restore: .*did not make/);
  assert.equal(await recorded(), 0);
});
