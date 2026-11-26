// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verification tests that the reviewer reports match a hand-built case history: closed counts, hours in each stage, cycle time, returns, overdue work and Regional Office outcomes; error types grouped by element and cause; and the monthly trend with its CSV export.
 * @module reviewer_reports.verify.test
 * @see DO-4.1; DO-4.3; DO-4.4
 * @remarks
 * Data handled: synthetic test data only (demo users, fabricated cases and findings); nothing real.
 * Access: enforced by the services under test; the tests run as reviewer, supervisor and director roles.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {apiEnv, bootWorld} from './support.js';
import {workCase} from './case_work_fixture.js';
import {createCaseEligibilityScenario} from './case_eligibility_scenario.js';
import {createTestActor} from './actor_fixture.js';
import {ReviewerReportService} from '../server/domain/reviewer_reports.js';
import {todayYmd} from '../server/domain/deadlines.js';
import type {Db} from '../server/db/client.js';
import type {AgencyConfig} from '../server/config.js';
import type {CaseService} from '../server/domain/cases.js';
import type {AuthService} from '../server/auth/service.js';

const S = [
  'Assigned',
  'Field investigation',
  'Determination',
  'Reporting of review findings',
  'Supervisory review',
  'Cleared',
  'Transmitted',
];
type Step = [string | null, string, 'normal' | 'return', string];

/**
 * Six cases with a known history. Times are chosen so every expected figure is a whole number of hours or days.
 * reviewer1: A (submitted 11 May, returned 12 May, resubmitted 14 May, cleared 15 May, approved by the Regional Office),
 *            B (open in Determination, due 10 May), C (submitted late 10 May, cleared 12 May, returned by the Regional Office).
 * reviewer2: D (submitted 5 May), E (submitted 10 April), H (submitted 3 June, returned 4 June, resubmitted 10 June).
 */
async function fixture(
  db: Db,
  cfg: AgencyConfig,
  auth: AuthService,
  svc: CaseService,
  actors: {
    reviewerOne: string;
    reviewerTwo: string;
    supervisor: string;
  },
  adapterId: string,
) {
  const sup = await auth.principalOf(actors.supervisor, 2, new Date());
  const adapter = await auth.principalOf(adapterId);
  const r1 = actors.reviewerOne,
    r2 = actors.reviewerTwo;
  const make = async (
    n: number,
    reviewer: string,
    created: string,
    due: string,
    stage: number,
    steps: Step[],
    findings: unknown[] = [],
  ) => {
    const id = await svc.intake(adapter, {
      reviewNo: String(420000 + n),
      caseNumber: `TST-REPORT-${n}`,
      type: 'Active',
      sampleMonth: '2026-05',
      office: 'Test County',
      face: {
        head: `Test report household ${n}`,
        hh: 1,
        program: 'SNAP',
        participation: 'Participating',
        address: `${200 + n} Test Avenue, Test City`,
      },
      ew: {
        hh: 1,
        ed: false,
        cat: false,
        earned: 0,
        unearned: 0,
        medical: 0,
        depcare: 0,
        child: 0,
        rent: 0,
        util: 0,
        homeless: false,
      },
      authorized: {cents: 19_800},
    });
    await svc.assign(sup, id, reviewer);
    await db.query(
      'UPDATE cases SET created_at=$2, assigned_date=$3, due_date=$4, stage=$5, data=$6 WHERE id=$1',
      [
        id,
        `${created}T12:00:00Z`,
        created,
        due,
        stage,
        JSON.stringify({
          ...JSON.parse(
            (
              await db.query<{data: string}>(
                'SELECT data FROM cases WHERE id=$1',
                [id],
              )
            ).rows[0].data,
          ),
          findings,
        }),
      ],
    );
    for (const [from, to, how, at] of steps)
      await db.query(
        "INSERT INTO case_events (agency_id,case_id,kind,from_value,to_value,how,by_user,at) VALUES ($1,$2,'stage',$3,$4,$5,$6,$7)",
        [cfg.agencyId, id, from, to, how, reviewer, at],
      );
    return id;
  };
  const [as, fw, de, fa, cl, cd] = S;
  const A = await make(
    1,
    r1,
    '2026-05-01',
    '2026-05-20',
    5,
    [
      [as, fw, 'normal', '2026-05-03T12:00:00Z'],
      [fw, de, 'normal', '2026-05-06T12:00:00Z'],
      [de, fa, 'normal', '2026-05-08T12:00:00Z'],
      [fa, cl, 'normal', '2026-05-11T12:00:00Z'],
      [cl, fw, 'return', '2026-05-12T12:00:00Z'],
      [fw, cl, 'normal', '2026-05-14T12:00:00Z'],
      [cl, cd, 'normal', '2026-05-15T12:00:00Z'],
    ],
    [
      {elem: 311, cause: 1, amount: 100},
      {elem: 311, cause: 2, amount: 50},
      {elem: 363, cause: 1, amount: 25},
    ],
  );
  await make(
    2,
    r1,
    '2026-05-01',
    '2026-05-10',
    2,
    [
      [as, fw, 'normal', '2026-05-02T12:00:00Z'],
      [fw, de, 'normal', '2026-05-04T12:00:00Z'],
    ],
    [{elem: 520, cause: 9, amount: 999}], // never submitted: must not appear in the error report
  );
  const C = await make(
    3,
    r1,
    '2026-05-01',
    '2026-05-09',
    5,
    [
      [as, fw, 'normal', '2026-05-04T12:00:00Z'],
      [fw, cl, 'normal', '2026-05-10T12:00:00Z'],
      [cl, cd, 'normal', '2026-05-12T12:00:00Z'],
    ],
    [{elem: 311, cause: 1, amount: 30}],
  );
  await make(
    4,
    r2,
    '2026-05-01',
    '2026-05-20',
    4,
    [[as, cl, 'normal', '2026-05-05T12:00:00Z']],
    [{elem: 363, cause: 3, amount: 10}],
  );
  await make(
    5,
    r2,
    '2026-04-01',
    '2026-04-20',
    4,
    [[as, cl, 'normal', '2026-04-10T12:00:00Z']],
    [{elem: 311, cause: 4, amount: 77}], // submitted in April: outside the May error report
  );
  await make(6, r2, '2026-06-01', '2026-06-20', 4, [
    [as, cl, 'normal', '2026-06-03T12:00:00Z'],
    [cl, fw, 'return', '2026-06-04T12:00:00Z'],
    [fw, cl, 'normal', '2026-06-10T12:00:00Z'],
  ]);
  for (const [id, outcome, at] of [
    [A, 'approved', '2026-05-20T12:00:00Z'],
    [C, 'returned', '2026-05-25T12:00:00Z'],
  ])
    await db.query(
      "INSERT INTO regional_outcomes (id,agency_id,case_id,outcome,letter_date,note,elements,recorded_by,at) VALUES ($1,$2,$3,$4,'2026-05-19','Regional letter on file',$5,$6,$7)",
      [
        randomUUID(),
        cfg.agencyId,
        id,
        outcome,
        outcome === 'approved' ? '[]' : '[311]',
        sup.id,
        at,
      ],
    );
  return {r1, r2};
}

async function world() {
  const w = await bootWorld();
  const scenario = await createCaseEligibilityScenario(w, {
    caseCount: 0,
    sampleMonth: '2026-05',
    authorizedCents: 19_800,
  });
  const ids = await fixture(
    w.db,
    w.cfg,
    w.auth,
    w.svc,
    {
      reviewerOne: scenario.ids.reviewerOne,
      reviewerTwo: scenario.ids.reviewerTwo,
      supervisor: scenario.ids.supervisor,
    },
    scenario.adapterId,
  );
  const reports = new ReviewerReportService(
    w.db,
    w.cfg,
    w.audit,
    () => '2026-06-30',
  );
  const P = (role: keyof typeof scenario.ids) =>
    w.auth.principalOf(scenario.ids[role], 2, new Date());
  return {...w, scenario, reports, P, ...ids};
}

test('DO-4.1: the activity report for a reviewer matches the case history, figure by figure', async () => {
  const w = await world();
  const sup = await w.P('supervisor');
  const rep = await w.reports.activity(sup, '2026-05-01', '2026-05-31');
  const me = rep.reviewers.find(x => x.reviewerId === w.r1)!;
  assert.deepEqual(
    {
      assigned: me.assigned,
      open: me.open,
      submitted: me.submitted,
      cleared: me.cleared,
      returnedForRework: me.returnedForRework,
      submittedLate: me.submittedLate,
      overdueOpen: me.overdueOpen,
      avgCycleDays: me.avgCycleDays,
      avgHoursInStage: me.avgHoursInStage,
      regionalOutcomes: me.regionalOutcomes,
    },
    {
      assigned: 3,
      open: 1, // B
      submitted: 2, // A on 11 May, C on 10 May
      cleared: 2, // A on 15 May, C on 12 May
      returnedForRework: 1, // A on 12 May
      submittedLate: 1, // C: 10 May is after its 9 May due date
      overdueOpen: 1, // B: due 10 May, still in Determination on 30 June
      avgCycleDays: 9.5, // (10 + 9) / 2
      avgHoursInStage: {
        Assigned: 48, // A 48, B 24, C 72
        'Field investigation': 78, // A 72 and 48, B 48, C 144
        Determination: 48,
        'Reporting of review findings': 72,
        'Supervisory review': 36, // A 24, C 48
      },
      regionalOutcomes: {approved: 1, returned: 1},
    },
  );
  // The other reviewer's figures come from the other reviewer's cases only.
  const you = rep.reviewers.find(x => x.reviewerId === w.r2)!;
  assert.deepEqual(
    [
      you.assigned,
      you.submitted,
      you.cleared,
      you.returnedForRework,
      you.submittedLate,
      you.regionalOutcomes,
    ],
    [3, 1, 0, 0, 0, {}],
  );
  // A period with no events reports zeros, not the other months' figures.
  const quiet = await w.reports.activity(sup, '2026-07-01', '2026-07-31');
  const q1 = quiet.reviewers.find(x => x.reviewerId === w.r1)!;
  assert.deepEqual(
    [
      q1.submitted,
      q1.cleared,
      q1.returnedForRework,
      q1.avgCycleDays,
      q1.avgHoursInStage,
      q1.regionalOutcomes,
    ],
    [0, 0, 0, null, {}, {}],
  );
});

test('DO-4.1: a Regional Office outcome counts in the period it was recorded; a reviewer cannot read the report', async () => {
  const w = await world();
  const sup = await w.P('supervisor');
  const june = await w.reports.activity(sup, '2026-06-01', '2026-06-30');
  assert.deepEqual(
    june.reviewers.find(x => x.reviewerId === w.r1)!.regionalOutcomes,
    {},
  );
  const e = await w.reports.activity(
    await w.P('director'),
    '2026-05-20',
    '2026-05-20',
  );
  assert.deepEqual(
    e.reviewers.find(x => x.reviewerId === w.r1)!.regionalOutcomes,
    {approved: 1},
  );
  await assert.rejects(
    w.reports.activity(
      await w.P('reviewerOne'),
      '2026-05-01',
      '2026-05-31',
    ),
    (x: {status?: number}) => x.status === 403,
  );
});

test('DO-4.1: a case worked through the real stages shows as submitted and cleared in the report for its day', async () => {
  const w = await bootWorld();
  const scenario = await createCaseEligibilityScenario(w, {
    caseCount: 2,
    sampleMonth: '2026-05',
    authorizedCents: 19_800,
  });
  const rev = await w.auth.principalOf(
    scenario.ids.reviewerOne,
    2,
    new Date(),
  );
  const sup = await w.auth.principalOf(
    scenario.ids.supervisor,
    2,
    new Date(),
  );
  const mine = (await w.svc.list(rev))[0];
  await workCase(w.svc, rev, mine.id);
  await w.svc.clearance(sup, mine.id, {decision: 'cleared'});
  const day = todayYmd(w.cfg.accountManagement.workHours.timeZone);
  const rep = await new ReviewerReportService(w.db, w.cfg, w.audit).activity(
    sup,
    day,
    day,
  );
  const me = rep.reviewers.find(x => x.reviewerId === rev.id)!;
  assert.deepEqual([me.submitted, me.cleared, me.returnedForRework], [1, 1, 0]);
  for (const k of [
    'Assigned',
    'Field investigation',
    'Determination',
    'Reporting of review findings',
    'Supervisory review',
  ])
    assert.equal(typeof me.avgHoursInStage[k], 'number', k);
});

test('DO-4.3: error types are grouped by element and by cause for each reviewer, for cases submitted in the period only', async () => {
  const w = await world();
  const rep = await w.reports.errorTypes(
    await w.P('supervisor'),
    '2026-05-01',
    '2026-05-31',
  );
  const a = rep.reviewers.find(x => x.reviewerId === w.r1)!,
    b = rep.reviewers.find(x => x.reviewerId === w.r2)!;
  // A (3 findings) and C (1 finding) were submitted in May; B has findings but was never submitted.
  assert.equal(a.reviews, 2);
  assert.deepEqual(a.byElement, {
    '311': {n: 3, dollars: 180},
    '363': {n: 1, dollars: 25},
  });
  assert.deepEqual(a.byCause, {'1': 3, '2': 1});
  // D alone is in May for the second reviewer; E (April) is left out.
  assert.equal(b.reviews, 1);
  assert.deepEqual(b.byElement, {'363': {n: 1, dollars: 10}});
  assert.deepEqual(b.byCause, {'3': 1});
  assert.match(rep.notice, /Not for ranking/);
  // April picks up E and nothing of May.
  const apr = await w.reports.errorTypes(
    await w.P('supervisor'),
    '2026-04-01',
    '2026-04-30',
  );
  const b4 = apr.reviewers.find(x => x.reviewerId === w.r2)!;
  assert.deepEqual(
    [b4.reviews, b4.byElement, b4.byCause],
    [1, {'311': {n: 1, dollars: 77}}, {'4': 1}],
  );
  assert.deepEqual(
    apr.reviewers.find(x => x.reviewerId === w.r1)!.byElement,
    {},
  );
});

test("DO-4.3: only the reviewer's own supervisor reads the report; another supervisor's reviewers are not listed", async () => {
  const w = await world();
  await assert.rejects(
    w.reports.errorTypes(
      await w.P('director'),
      '2026-05-01',
      '2026-05-31',
    ),
    (x: {status?: number}) => x.status === 403,
  );
  await assert.rejects(
    w.reports.errorTypes(
      await w.P('reviewerOne'),
      '2026-05-01',
      '2026-05-31',
    ),
    (x: {status?: number}) => x.status === 403,
  );
  // A second supervisor with no reviewers of their own sees an empty list.
  const other = await createTestActor(w, {
    email: 'supervisor-two@example.test',
    name: 'Test Second Supervisor',
    roles: ['qc_supervisor'],
    office: 'Test QC Unit',
  });
  const rep = await w.reports.errorTypes(
    other.principal,
    '2026-05-01',
    '2026-05-31',
  );
  assert.deepEqual(rep.reviewers, []);
});

test('DO-4.4: the monthly trend gives submitted, returned, average review days and returned rate for each month', async () => {
  const w = await world();
  const m = await w.reports.monthly(
    await w.P('director'),
    '2026-04-01',
    '2026-06-30',
  );
  assert.deepEqual(m.months, [
    {
      month: '2026-04',
      submitted: 1,
      returned: 0,
      avgReviewDays: 9,
      returnedRate: 0,
    },
    // A 11 May (10 days) and 14 May (13), C 10 May (9), D 5 May (4); A returned once.
    {
      month: '2026-05',
      submitted: 4,
      returned: 1,
      avgReviewDays: 9,
      returnedRate: 0.25,
    },
    // H 3 June (2 days) and 10 June (9); H returned once.
    {
      month: '2026-06',
      submitted: 2,
      returned: 1,
      avgReviewDays: 5.5,
      returnedRate: 0.5,
    },
  ]);
  // A one-month period holds only that month.
  const may = await w.reports.monthly(
    await w.P('director'),
    '2026-05-01',
    '2026-05-31',
  );
  assert.deepEqual(
    may.months.map(x => x.month),
    ['2026-05'],
  );
  // A reviewer cannot read it.
  await assert.rejects(
    w.reports.monthly(
      await w.P('reviewerOne'),
      '2026-04-01',
      '2026-06-30',
    ),
    (x: {status?: number}) => x.status === 403,
  );
});

test('DO-4.4: the monthly trend exports as a CSV file with the same figures', async () => {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, {
    caseCount: 0,
    sampleMonth: '2026-05',
    authorizedCents: 19_800,
  });
  await fixture(e.db, e.cfg, e.auth, e.svc, {
    reviewerOne: scenario.ids.reviewerOne,
    reviewerTwo: scenario.ids.reviewerTwo,
    supervisor: scenario.ids.supervisor,
  }, scenario.adapterId);
  const dir = await e.signin(
    scenario.emails.director,
    scenario.password,
  );
  const res = await e.app.inject({
    method: 'GET',
    url: '/api/reports/monthly?from=2026-04-01&to=2026-06-30&format=csv',
    headers: {cookie: dir.cookie!},
  });
  assert.equal(res.statusCode, 200);
  assert.match(String(res.headers['content-type']), /^text\/csv/);
  assert.match(
    String(res.headers['content-disposition']),
    /monthly-review-report\.csv/,
  );
  assert.equal(
    res.body,
    'month,submitted,returned,avg_review_days,returned_rate\n2026-04,1,0,9,0\n2026-05,4,1,9,0.25\n2026-06,2,1,5.5,0.5\n',
  );
  // A signed-out request gets nothing.
  const anon = await e.app.inject({
    method: 'GET',
    url: '/api/reports/monthly?from=2026-04-01&to=2026-06-30&format=csv',
  });
  assert.equal(anon.statusCode, 401);
});
