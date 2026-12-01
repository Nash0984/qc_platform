// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the sandbox sample case loader on a disposable training database: the four public sign-ins use @example.invalid emails, sign in with the public password and hold no user, config, audit, access, break-glass, parameter or role permission beyond the director's fixed list; the demo reviewer owns assigned, returned and finished work; policy staff is read only in this agency and cannot propose a parameter change while the shared policy's policy staff can; nine finished months hold 25 to 40 cases each, with errors over and under the tolerance across earned income, shelter costs and household composition; the QC supervisor's unit has open work in three states; the error rate forecast returns a forecast; the identifier scan is clean; nothing is sent or transmitted; the loader refuses production and other agencies and writes nothing twice.
 * @module sample_case_loader.test
 * @see docs/TRAINING_ENVIRONMENT.md; 7 CFR 275.12
 * @remarks
 * Data handled: invented households in a disposable database. The public demo password is the one the loader documents.
 * Access: enforced by the application under test; the tests sign in as the four public demo accounts.
 */
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiEnv} from './support.js';
import {createTestActor} from './actor_fixture.js';
import {
  SandboxRefused,
  assertSandboxAllowed,
  loadSampleCases,
  plannedCaseCount,
} from '../scripts/load_sample_cases.js';
import {
  DEMO_PASSWORD,
  DEMO_SIGN_INS,
} from '../server/domain/sample_sign_ins.js';
import {checkPasswordPolicy} from '../server/auth/crypto.js';
import {
  checkLegalFloor,
  standingProblems,
} from '../server/policy/fixed_permission_limits.js';
import {loadStateConfig} from '../server/config.js';
import {findingProblems, type Finding} from '../server/domain/findings.js';
import {scanForProductionIdentifiers} from '../server/domain/ops.js';
import {stageMarks} from '../server/domain/stages.js';
import {readRuleFiles} from '../server/rules/store.js';

const TODAY = '2026-11-30';
/** Permissions that change settings, users, the audit log or permissions, by prefix. */
const BLOCKED = [
  'user:',
  'config:',
  'access:',
  'role_grant',
  'breakglass:',
  'param:',
  'role:',
  'audit:read',
  'audit:verify',
  'ops:manage',
  'ops:release',
];

const training = () => apiEnv(undefined, undefined, undefined, 'training');
type Env = Awaited<ReturnType<typeof training>>;
const run = (e: Env) => loadSampleCases(e, {today: TODAY});

test('the loader refuses production and every agency but the training one, and writes nothing', async () => {
  const cfg = loadStateConfig('training');
  assert.throws(
    () => assertSandboxAllowed({...cfg, environment: 'production'}),
    SandboxRefused,
  );
  assert.throws(
    () => assertSandboxAllowed(cfg, {NODE_ENV: 'production'}),
    /not run in production/,
  );
  assert.throws(
    () => assertSandboxAllowed({...cfg, agencyId: 'another-agency'}),
    /training agency/,
  );
  const other = await apiEnv(undefined, undefined, undefined, 'demo');
  await assert.rejects(run(other), SandboxRefused);
  const users = await other.db.query<{n: number}>(
    'SELECT count(*)::int AS n FROM users',
  );
  assert.equal(users.rows[0].n, 0);
});

test('a database left half-filled by an earlier run is refused, not added to', async () => {
  const e = await training();
  await createTestActor(e, {
    email: 'leftover@example.invalid',
    name: 'Leftover',
    roles: ['qc_reviewer'],
  });
  await assert.rejects(run(e), /did not finish/);
});

test('the sample cases: roles, months, errors, open work, forecast, scan and a second run', async () => {
  const e = await training();
  const summary = await run(e);
  assert.equal(summary.alreadyLoaded, false);

  // Only the demo roles exist, and none holds a settings, user, audit log or permission right.
  const roles = (
    await e.db.query<{role_id: string}>(
      'SELECT DISTINCT role_id FROM user_roles ORDER BY role_id',
    )
  ).rows.map(r => r.role_id);
  assert.deepEqual(roles, [
    'policy_staff',
    'qc_director',
    'qc_reviewer',
    'qc_supervisor',
    'service_adapter',
  ]);
  // The director holds these configuration and access permissions today. The list is fixed so a change to the role is noticed here.
  const DIRECTOR_EXCEPTIONS = [
    'access:approve',
    'access:read',
    'breakglass:approve',
    'config:read',
    'param:propose',
  ];
  for (const role of roles)
    assert.deepEqual(
      e.cfg.roles[role].permissions
        .filter(p => BLOCKED.some(b => p.startsWith(b)))
        .sort(),
      role === 'qc_director' ? DIRECTOR_EXCEPTIONS : [],
      `${role}: settings, user, audit log or permission rights`,
    );
  for (const role of roles)
    assert.ok(
      !e.cfg.roles[role].permissions.some(p =>
        /^(user:|audit:read|audit:verify|role_grant|config:admin)/.test(p),
      ),
      `${role} cannot manage users or read the audit log`,
    );
  assert.equal(
    (
      await e.db.query<{n: number}>(
        "SELECT count(*)::int AS n FROM users WHERE email NOT LIKE '%@example.invalid'",
      )
    ).rows[0].n,
    0,
  );

  // The docs state the public password and the sign-ins as the loader holds them.
  const docs = readFileSync('docs/TRAINING_ENVIRONMENT.md', 'utf8');
  assert.ok(docs.includes(DEMO_PASSWORD));
  for (const s of DEMO_SIGN_INS) assert.ok(docs.includes(s.email));

  // The four public sign-ins, their emails and their roles.
  assert.deepEqual(
    DEMO_SIGN_INS.map(s => [s.email, s.roles[0]]),
    [
      ['qc_supervisor@example.invalid', 'qc_supervisor'],
      ['qc_director@example.invalid', 'qc_director'],
      ['qc_reviewer@example.invalid', 'qc_reviewer'],
      ['policy_staff@example.invalid', 'policy_staff'],
    ],
  );
  for (const s of DEMO_SIGN_INS)
    assert.ok(s.email.endsWith('@example.invalid'), s.email);
  // The reviewer and the policy staff role add no ops, case-clearing or write power, and policy staff holds only reads.
  for (const role of ['qc_reviewer', 'policy_staff'])
    assert.deepEqual(
      e.cfg.roles[role].permissions.filter(p => p.startsWith('ops:')),
      [],
      `${role} holds no ops permission`,
    );
  assert.deepEqual(
    e.cfg.roles.policy_staff.permissions.filter(p =>
      /(:propose|:write|:manage|:create|:edit|:author|:verify)$|^(config|param):|:(write|edit):/.test(
        p,
      ),
    ),
    [],
    'policy staff in the training agency holds only read permissions',
  );

  // The public password meets the sign-in password rules, and works for the two public sign-ins only.
  for (const s of DEMO_SIGN_INS) {
    assert.deepEqual(
      checkPasswordPolicy(
        DEMO_PASSWORD,
        s.email,
        e.cfg.auth.password.minLength,
        e.cfg.auth.password.denyCommon,
      ),
      [],
    );
    const jar = await e.signin(s.email, DEMO_PASSWORD);
    assert.equal(
      (await e.call(jar, 'GET', '/api/auth/me')).status,
      200,
      `${s.email} signs in`,
    );
  }
  const other = await e.call({}, 'POST', '/api/auth/login', {
    email: 'reviewer_two@example.invalid',
    password: DEMO_PASSWORD,
  });
  assert.equal(
    other.status,
    401,
    'the other reviewers have no public password',
  );

  // The public QC reviewer owns assigned and returned open cases and finished reviews.
  const reviewerId = (
    await e.db.query<{id: string}>('SELECT id FROM users WHERE email=$1', [
      DEMO_SIGN_INS[2].email,
    ])
  ).rows[0].id;
  const mine = (
    await e.db.query<{open: number; returned: number; finished: number}>(
      `SELECT count(*) FILTER (WHERE c.stage < $2)::int AS open,
              count(*) FILTER (WHERE c.stage < $2 AND EXISTS (SELECT 1 FROM clearances cl WHERE cl.case_id=c.id AND cl.decision='returned'))::int AS returned,
              count(*) FILTER (WHERE c.stage >= $2)::int AS finished
       FROM cases c WHERE c.reviewer_id=$1`,
      [reviewerId, stageMarks(e.cfg).cleared],
    )
  ).rows[0];
  assert.ok(mine.open > mine.returned, 'the reviewer has assigned open cases');
  assert.ok(mine.returned > 0, 'the reviewer has returned open cases');
  assert.ok(mine.finished > 0, 'the reviewer has finished reviews');

  // Nine finished months, 25 to 40 cases each, with errors over and under the tolerance.
  const marks = stageMarks(e.cfg);
  const released = (
    await e.db.query<{
      sample_month: string;
      item8: number;
      error_amount: number;
      data: string;
      case_number: string;
    }>(
      'SELECT sample_month, item8, error_amount, data, case_number FROM cases WHERE stage=$1',
      [marks.released],
    )
  ).rows;
  const perMonth = new Map<string, typeof released>();
  for (const r of released)
    perMonth.set(r.sample_month, [...(perMonth.get(r.sample_month) ?? []), r]);
  assert.ok(perMonth.size >= 8, `${perMonth.size} finished months`);
  for (const [month, rows] of perMonth)
    assert.ok(
      rows.length >= 25 && rows.length <= 40,
      `${month} holds ${rows.length} cases`,
    );
  let over = 0;
  let under = 0;
  const rates = new Set<number>();
  for (const [month, rows] of perMonth) {
    const tol = e.qc.toleranceCents(month);
    const errors = rows.filter(r => Number(r.error_amount) > tol);
    over += errors.length;
    under += rows.filter(
      r => Number(r.error_amount) > 0 && Number(r.error_amount) <= tol,
    ).length;
    rates.add(errors.length / rows.length);
    for (const r of errors) {
      const f = (JSON.parse(r.data) as {findings: Finding[]}).findings;
      assert.equal(f.length, 1);
      assert.equal(f[0].amount, Number(r.error_amount));
      assert.deepEqual(
        findingProblems(f, null, e.qc.anyElementNatures(month)),
        [],
      );
    }
  }
  assert.ok(
    over > 0 && under > 0,
    `${over} over, ${under} under the tolerance`,
  );
  assert.ok(rates.size >= 5, 'the error rate changes from month to month');

  // Errors spread over earned income (311), shelter costs (363) and household composition (150).
  const supervisor = await e.auth.principalOf(
    (
      await e.db.query<{id: string}>('SELECT id FROM users WHERE email=$1', [
        DEMO_SIGN_INS[0].email,
      ])
    ).rows[0].id,
    2,
    new Date(),
  );
  const a = await e.svc.analytics(supervisor, {releasedOnly: true});
  for (const element of ['311', '363', '150'])
    assert.ok(a.byElem[element]?.n > 0, `element ${element} has errors`);
  const most = Object.entries(a.byElem).sort((x, y) => y[1].n - x[1].n)[0][0];
  assert.equal(most, '311');
  const plans = (
    await e.db.query<{element: string; status: string}>(
      'SELECT element, status FROM corrective_actions ORDER BY status',
    )
  ).rows;
  assert.deepEqual(plans, [
    {element: most, status: 'draft'},
    {element: most, status: 'submitted'},
  ]);

  // Open work in the supervisor's unit: unassigned, assigned and returned.
  const open = summary.open;
  const total = open.unassigned + open.assigned + open.returned;
  assert.ok(total >= 10 && total <= 15, `${total} open cases`);
  assert.ok(open.unassigned > 0 && open.assigned > 0 && open.returned > 0);
  const visible = await e.svc.list(supervisor);
  assert.ok(
    visible.filter(c => c.stage < marks.cleared).length >= total,
    'the supervisor sees the open cases',
  );

  // The forecast has enough months to return a forecast.
  const jar = await e.signin(DEMO_SIGN_INS[0].email, DEMO_PASSWORD);
  const fc = await e.call(jar, 'GET', '/api/reports/error-rate-forecast');
  assert.equal(fc.status, 200);
  const forecast = fc.json as {
    evidence: string;
    evidenceNote: string;
    rate: number | null;
    method: string | null;
    forMonth: string | null;
  };
  assert.notEqual(forecast.evidence, 'none', forecast.evidenceNote);
  assert.ok(forecast.rate !== null && forecast.rate > 0 && forecast.method);
  assert.equal(forecast.forMonth, '2026-10');

  // Rules: only records from settings/rules, federal, with a citation. No Maryland.
  const known = new Set(readRuleFiles().map(r => r.rule.id));
  const records = (
    await e.db.query<{id: string; jurisdiction: string; record: string}>(
      'SELECT id, jurisdiction, record FROM rule_records',
    )
  ).rows;
  assert.ok(records.length > 0);
  for (const r of records) {
    assert.ok(known.has(r.id));
    assert.equal(r.jurisdiction, 'US');
  }
  const text = JSON.stringify([
    released,
    (await e.db.query('SELECT data FROM cases')).rows,
    (await e.db.query('SELECT email, display_name FROM users')).rows,
  ]);
  assert.doesNotMatch(text, /maryland|"MD"/i);

  // Nothing is sent, no upload file exists and the Extra check list was not faked.
  assert.equal(
    (
      await e.db.query<{n: number}>(
        "SELECT count(*)::int AS n FROM notification_messages WHERE status='sent'",
      )
    ).rows[0].n,
    0,
  );
  for (const table of ['transmittals', 'second_look_predictions'])
    assert.equal(
      (await e.db.query<{n: number}>(`SELECT count(*)::int AS n FROM ${table}`))
        .rows[0].n,
      0,
      table,
    );
  assert.match(summary.secondLook, /left empty/);

  // The identifier scan is clean, through the function and through the route.
  assert.equal((await scanForProductionIdentifiers(e.db, e.cfg)).clean, true);
  assert.equal(summary.identifierScanClean, true);
  const directorJar = await e.signin(DEMO_SIGN_INS[1].email, DEMO_PASSWORD);
  const scan = await e.call(directorJar, 'GET', '/api/ops/identifier-scan');
  assert.equal(scan.status, 200);
  assert.equal((scan.json as {clean: boolean}).clean, true);

  // A second run leaves the same records.
  const count = async () =>
    (
      await e.db.query<{c: number; u: number; r: number}>(
        'SELECT (SELECT count(*) FROM cases)::int AS c, (SELECT count(*) FROM users)::int AS u, (SELECT count(*) FROM rule_records)::int AS r',
      )
    ).rows[0];
  const before = await count();
  assert.equal(before.c, plannedCaseCount());
  const again = await run(e);
  assert.equal(again.alreadyLoaded, true);
  assert.deepEqual(await count(), before);
});

test("policy staff in the training agency cannot propose a parameter change; the shared policy's policy staff can", async () => {
  const base = loadStateConfig('demo').roles.policy_staff.permissions;
  const sandbox = loadStateConfig('training').roles.policy_staff.permissions;
  assert.ok(base.includes('param:propose'), 'the shared policy allows it');
  assert.deepEqual(sandbox, [
    'analytics:read:state',
    'ca:read',
    'second_look:read',
    'iee:read',
  ]);
  // The narrowed role passes the legal floor.
  const trainingCfg = loadStateConfig('training');
  assert.deepEqual(
    checkLegalFloor(trainingCfg, loadStateConfig('demo').roles, [
      {
        role: 'policy_staff',
        add: [],
        remove: base.filter(p => !sandbox.includes(p)),
      },
    ]).problems,
    [],
  );
  assert.deepEqual(standingProblems(trainingCfg, trainingCfg.roles), []);

  // The route refuses the training policy staff before it reads the proposal (403). The same call by the shared policy's policy staff passes the permission gate and fails on the empty record (400).
  const propose = {record: {}, reason: 'Try to change a rule'};
  const sandboxEnv = await training();
  const pTraining = await createTestActor(sandboxEnv, {
    name: 'Training policy staff',
    roles: ['policy_staff'],
  });
  const refused = await sandboxEnv.call(
    await pTraining.signIn(),
    'POST',
    '/api/rule-changes',
    propose,
  );
  assert.equal(refused.status, 403);
  assert.equal(
    (
      await sandboxEnv.call(
        await pTraining.signIn(),
        'GET',
        '/api/rule-changes',
      )
    ).status,
    403,
  );
  const baseEnv = await apiEnv();
  const pBase = await createTestActor(baseEnv, {
    name: 'Shared policy staff',
    roles: ['policy_staff'],
  });
  const allowed = await baseEnv.call(
    await pBase.signIn(),
    'POST',
    '/api/rule-changes',
    propose,
  );
  assert.equal(allowed.status, 400, 'past the permission gate');
});
