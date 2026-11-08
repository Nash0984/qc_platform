// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests sampling and the payment error rate: the sample-size formulas from stored rules, the alternative design with its FNA approval, the drawn-case list intake checks (no substitution, a reselected case reviewed each time), fiscal-year months, and the weighted rate beside the figures FNS and FNA published.
 * @module sampling.test
 * @see 7 CFR 275.11(b), 275.11(b)(4), 275.11(c)(1)
 * @remarks
 * Data handled: synthetic test data only (demo users, fabricated households); nothing real.
 * Access: enforced by the services under test; the tests use the seeded roles.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {q} from '../server/db/client.js';
import {apiEnv, bootWorld} from './support.js';
import {seedDemo, synthCase} from '../tools/demo/seed.js';
import {QcRules} from '../server/domain/qc_rules.js';
import {RuleSet} from '../server/rules/ruleset.js';
import {seedRuleSet} from '../server/rules/load.js';
import {SampleService} from '../server/domain/sample_service.js';
import {OfficialRates} from '../server/domain/official_rates.js';
import {
  checkBands,
  fiscalYearOf,
  monthsOfFiscalYear,
  requiredSample,
  weightedRate,
} from '../server/domain/sampling.js';
import type {Principal} from '../server/policy/permissions.js';

async function world(mut?: (c: AgencyConfig) => void) {
  const {cfg, db, audit, auth, svc} = await bootWorld(c => {
    c.brand.jurisdictionId = 'DE';
    mut?.(c);
  });
  const seeded = await seedDemo(db, cfg, auth, svc, 6);
  const P = (email: string): Promise<Principal> =>
    auth.principalOf(seeded.ids[email], 2, new Date());
  const sample = new SampleService(
    db,
    cfg,
    audit,
    svc,
    svc.qc,
    new OfficialRates(),
  );
  return {
    cfg,
    db,
    audit,
    svc,
    sample,
    P,
    adapter: await auth.principalOf(seeded.adapterId),
  };
}
const intakeFrom = async (
  w: Awaited<ReturnType<typeof world>>,
  over: Record<string, unknown> = {},
) => {
  const row = (
    await q<{data: string; office: string}>(
      w.db,
      'SELECT data, office FROM cases LIMIT 1',
    )
  )[0];
  const d = JSON.parse(row.data);
  return {
    reviewNo: '900001',
    caseNumber: 'DE-900001',
    type: 'Active' as const,
    sampleMonth: '2026-01',
    office: row.office,
    face: d.face,
    ew: d.ew,
    ...over,
  };
};

test('sample size: the four 275.11(b) formulas give the values worked by hand, exactly', () => {
  const bands = (id: string) =>
    JSON.parse(require_('settings/rules/snap-qc-sampling.json')).rules.find(
      (r: {id: string}) => r.id === id,
    ).value.bands;
  const std = bands('qc.sample.active.standard'),
    red = bands('qc.sample.active.reduced'),
    neg = bands('qc.sample.negative.standard'),
    negR = bands('qc.sample.negative.reduced');
  assert.deepEqual(
    [0, 9999, 10000].map(n => requiredSample(std, n)),
    [300, 300, 300],
  );
  assert.equal(
    requiredSample(std, 35000),
    1350,
    '300 + 0.042 × 25,000 must be exactly 1,350, not 1,351 from floating point',
  );
  assert.equal(requiredSample(std, 59999), 300 + Math.ceil(0.042 * 49999));
  assert.equal(requiredSample(std, 60000), 2400);
  assert.equal(requiredSample(red, 12941), 300);
  assert.equal(requiredSample(red, 12942), 301);
  assert.equal(requiredSample(red, 35000), 638);
  assert.equal(requiredSample(red, 60000), 1020);
  assert.deepEqual(
    [499, 500, 3000, 5000].map(n => requiredSample(neg, n)),
    [150, 150, 150 + 0.144 * 2500, 800],
  );
  assert.deepEqual(
    [683, 684, 5000].map(n => requiredSample(negR, n)),
    [150, 151, 680],
  );
  assert.throws(() => requiredSample(std, -1), RangeError);
  assert.throws(() => requiredSample(std, 1.5), RangeError);
});
test('sample size: a band table with a gap, an overlap or a closed end is refused rather than guessed at', () => {
  assert.throws(
    () =>
      checkBands([
        {from: 0, to: 9, fixed: 1},
        {from: 11, fixed: 2},
      ]),
    /no gap or overlap/,
  );
  assert.throws(
    () =>
      checkBands([
        {from: 0, to: 10, fixed: 1},
        {from: 10, fixed: 2},
      ]),
    /no gap or overlap/,
  );
  assert.throws(() => checkBands([{from: 0, to: 9, fixed: 1}]), /open-ended/);
  assert.throws(() => checkBands([{from: 5, fixed: 1}]), /start at 0/);
  assert.throws(
    () => checkBands([{from: 0, fixed: 1, slope: 1, base: 1, offset: 0}]),
    /either/,
  );
});
test('weighted rate: worked by hand, with over and under apart, and no rate when a month has no frame', () => {
  // Month A: universe 1,000 and 2 reviews, one with $20.00 over. Month B: universe 3,000 and 1 review with $30.00 under. Weights 500 and 3,000.
  const cases = [
    {sampleMonth: '2026-01', allot: 10000, over: 2000, under: 0},
    {sampleMonth: '2026-01', allot: 10000, over: 0, under: 0},
    {sampleMonth: '2026-02', allot: 30000, over: 0, under: 3000},
  ];
  const r = weightedRate(cases, {'2026-01': 1000, '2026-02': 3000});
  assert.deepEqual([r.overRate, r.underRate, r.rate], [0.01, 0.09, 0.1]);
  assert.deepEqual(
    r.months.map(m => m.weight),
    [500, 3000],
  );
  const none = weightedRate(cases, {'2026-01': 1000});
  assert.deepEqual([none.rate, none.missingFrames], [null, ['2026-02']]);
  assert.equal(weightedRate([], {}).rate, null);
  assert.throws(
    () =>
      weightedRate([{sampleMonth: '2026-01', allot: 1.5, over: 0, under: 0}], {
        '2026-01': 5,
      }),
    RangeError,
  );
});
test('fiscal year: October starts the next federal year, and its months run October to September', () => {
  assert.equal(fiscalYearOf('2026-09'), 2026);
  assert.equal(fiscalYearOf('2026-10'), 2027);
  assert.deepEqual(monthsOfFiscalYear(2027), [
    '2026-10',
    '2026-11',
    '2026-12',
    '2027-01',
    '2027-02',
    '2027-03',
    '2027-04',
    '2027-05',
    '2027-06',
    '2027-07',
    '2027-08',
    '2027-09',
  ]);
});

test('plan: the annual sample size comes from the stored rule and the caseload, the reduced formula needs its statement, and growth over 20 percent is flagged', async () => {
  const w = await world();
  const dir = await w.P('director@demo.example'),
    r1 = await w.P('reviewer1@demo.example'),
    pol = await w.P('policy@demo.example');
  await assert.rejects(
    w.sample.setPlan(r1, {
      fiscalYear: 2027,
      caseType: 'Active',
      avgMonthlyCaseload: 35000,
    }),
    /requires sample:manage/,
  );
  const a = await w.sample.setPlan(dir, {
    fiscalYear: 2027,
    caseType: 'Active',
    avgMonthlyCaseload: 35000,
  });
  assert.deepEqual(
    [a.requiredAnnual, a.monthlyTarget, a.ruleId, a.ruleTier],
    [1350, 113, 'qc.sample.active.standard', 2],
    'the rule is tier 2 until a person signs it off, and the plan says so',
  );
  await assert.rejects(
    w.sample.setPlan(dir, {
      fiscalYear: 2027,
      caseType: 'Active',
      avgMonthlyCaseload: 35000,
      formula: 'reduced',
    }),
    /statement/,
  );
  assert.equal(
    (
      await w.sample.setPlan(dir, {
        fiscalYear: 2027,
        caseType: 'Active',
        avgMonthlyCaseload: 35000,
        formula: 'reduced',
        reliabilityStatement: true,
      })
    ).requiredAnnual,
    638,
  );
  assert.equal(
    (
      await w.sample.setPlan(dir, {
        fiscalYear: 2027,
        caseType: 'Negative',
        avgMonthlyCaseload: 3000,
      })
    ).requiredAnnual,
    510,
  );
  await w.sample.setPlan(dir, {
    fiscalYear: 2027,
    caseType: 'Active',
    avgMonthlyCaseload: 35000,
  });

  for (const m of ['2026-10', '2026-11'])
    await w.sample.setFrame(dir, {
      sampleMonth: m,
      caseType: 'Active',
      universeSize: 43000,
    });
  const p = await w.sample.plan(pol, 2027);
  assert.equal(p.growth!.actualAvg, 43000);
  assert.equal(
    p.growth!.largerSampleRequired,
    true,
    '43,000 is 22.9% over 35,000',
  );
  assert.equal(
    p.growth!.requiredAtActual,
    requiredSample(
      JSON.parse(
        JSON.stringify(
          w.svc.qc.sampleRule('Active', 'standard', '2026-10-01').bands,
        ),
      ),
      43000,
    ),
  );
  await w.sample.setFrame(dir, {
    sampleMonth: '2026-10',
    caseType: 'Active',
    universeSize: 38000,
  });
  await w.sample.setFrame(dir, {
    sampleMonth: '2026-11',
    caseType: 'Active',
    universeSize: 38000,
  });
  assert.equal(
    (await w.sample.plan(pol, 2027)).growth!.largerSampleRequired,
    false,
    '38,000 is 8.6% over, inside the 20% allowance',
  );
  assert.ok(
    (await w.audit.recent(200)).some(x => x.action === 'sample.plan.set'),
  );
  assert.equal((await w.audit.verify()).ok, true);
});

test('sample list: loaded once, intake takes only listed records, each once; an unlisted or repeated record is refused', async () => {
  const w = await world();
  const dir = await w.P('director@demo.example');
  const recs = [
    {reviewNo: '900001', caseNumber: 'DE-900001'},
    {reviewNo: '900002', caseNumber: 'DE-900002'},
  ];
  await assert.rejects(
    w.sample.loadList(dir, {
      sampleMonth: '2026-01',
      caseType: 'Active',
      records: [recs[0], recs[0]],
    }),
    /appears twice/,
  );
  assert.deepEqual(
    await w.sample.loadList(dir, {
      sampleMonth: '2026-01',
      caseType: 'Active',
      records: recs,
    }),
    {added: 2, skipped: 0},
  );
  assert.deepEqual(
    await w.sample.loadList(dir, {
      sampleMonth: '2026-01',
      caseType: 'Active',
      records: recs,
    }),
    {added: 0, skipped: 2},
    'loading the same file again adds nothing',
  );
  await assert.rejects(
    w.sample.loadList(dir, {
      sampleMonth: '2026-02',
      caseType: 'Active',
      records: [recs[0]],
    }),
    /already on the list/,
  );
  await assert.rejects(
    w.db.query('DELETE FROM sample_list'),
    /cannot be deleted/,
  );
  await assert.rejects(
    w.db.query("UPDATE sample_list SET case_number='X'"),
    /cannot be edited/,
  );

  await assert.rejects(
    w.svc.intake(
      w.adapter,
      await intakeFrom(w, {reviewNo: '900009', caseNumber: 'DE-900009'}),
    ),
    (e: {code?: string}) => e.code === 'not_on_sample_list',
  );
  await assert.rejects(
    w.svc.intake(w.adapter, await intakeFrom(w, {caseNumber: 'WRONG'})),
    (e: {code?: string}) => e.code === 'not_on_sample_list',
    'the case number must match too',
  );
  const id = await w.svc.intake(w.adapter, await intakeFrom(w));
  assert.equal(
    (
      await q<{case_id: string | null}>(
        w.db,
        "SELECT case_id FROM sample_list WHERE review_no='900001'",
      )
    )[0].case_id,
    id,
  );
  await assert.rejects(
    w.svc.intake(w.adapter, await intakeFrom(w)),
    (e: {code?: string}) => e.code === 'duplicate',
  );
  // A month with no list loaded is unaffected unless the State requires one.
  assert.ok(
    await w.svc.intake(
      w.adapter,
      await intakeFrom(w, {
        reviewNo: '900050',
        caseNumber: 'Z',
        sampleMonth: '2026-05',
      }),
    ),
  );
});
test('sample list: a jurisdiction that requires one refuses cases for a month with none loaded', async () => {
  const w = await world();
  w.cfg.sampling = {requireSampleList: true};
  await assert.rejects(
    w.svc.intake(w.adapter, await intakeFrom(w)),
    (e: {code?: string}) => e.code === 'no_sample_list',
  );
});

test('payment error rate: weighted by the frame, beside the published jurisdiction and national rates, with no rate when a frame is missing', async () => {
  const w = await world();
  const dir = await w.P('director@demo.example'),
    rev = await w.P('reviewer1@demo.example');
  const rows = await q<Record<string, unknown>>(
    w.db,
    'SELECT id FROM cases ORDER BY review_no LIMIT 5',
  );
  // Four completed Active reviews in two FY2026 months (tolerance is published for them) and one still open.
  const set = [
    [0, '2026-01', 20000],
    [1, '2026-01', 0],
    [2, '2026-02', 9000],
    [3, '2026-02', 0],
  ] as const;
  for (const [i, month, amt] of set)
    await w.db.query(
      'UPDATE cases SET stage=4, sample_month=$2, item8=$3, error_amount=$4 WHERE id=$1',
      [rows[i].id, month, amt > 0 ? 2 : 1, amt],
    );
  await assert.rejects(
    w.sample.paymentErrorRate(rev, 2026),
    /statewide access/,
  );

  const none = await w.sample.paymentErrorRate(dir, 2026);
  assert.equal(none.computed.rate, null);
  assert.deepEqual(none.computed.missingFrames, ['2026-01', '2026-02']);
  await w.sample.setFrame(dir, {
    sampleMonth: '2026-01',
    caseType: 'Active',
    universeSize: 1000,
  });
  assert.equal(
    (await w.sample.paymentErrorRate(dir, 2026)).computed.rate,
    null,
    'one month still has no frame',
  );
  await w.sample.setFrame(dir, {
    sampleMonth: '2026-02',
    caseType: 'Active',
    universeSize: 3000,
  });

  const facts = await w.svc.paymentErrorFacts(dir);
  assert.equal(facts.length, 4);
  assert.ok(facts.every(f => f.rated && f.under === 0));
  const weight = {'2026-01': 1000 / 2, '2026-02': 3000 / 2} as Record<
    string,
    number
  >;
  const wAllot = facts.reduce((t, f) => t + weight[f.sampleMonth] * f.allot, 0),
    wOver = facts.reduce((t, f) => t + weight[f.sampleMonth] * f.over, 0);
  const r = await w.sample.paymentErrorRate(dir, 2026);
  assert.equal(r.computed.rate, wOver / wAllot);
  assert.equal(r.computed.underRate, 0);
  assert.equal(r.computed.completed, 4);
  assert.equal(r.method, 'state_weighted_before_federal_regression');
  assert.equal(
    r.published.state,
    null,
    'no published Delaware rate exists for fiscal year 2026 yet, so none is shown',
  );
  assert.ok(r.published.national === null || r.published.national.pct > 0);
  assert.equal(
    r.costShare.computed!.inForce,
    false,
    'cost-share tiers apply from fiscal year 2028, and the answer says so rather than inventing a tier',
  );
  // Another year: the open case and other months do not leak in.
  assert.equal(
    (await w.sample.paymentErrorRate(dir, 2025)).computed.completed,
    0,
  );
  assert.equal((await w.audit.verify()).ok, true);
});
test('published rates: Delaware FY2025 and the national rate come from the stored FNS and FNA tables, carry the FNA citation for FY2025, and a bad file fails loudly', () => {
  const o = new OfficialRates();
  assert.equal(o.forState('DE', 2025)!.pct, 16.0);
  assert.equal(o.forState('DE', 2022)!.overPct, 18.61);
  assert.equal(o.forNation(2025)!.pct, 10.62);
  assert.equal(o.forNation(2025)!.overPct, 9.28);
  assert.equal(o.forNation(2025)!.underPct, 1.33);
  assert.equal(o.forNation(2024)!.pct, 10.93);
  assert.equal(o.forNation(2024)!.overPct, 9.26);
  assert.equal(o.forNation(2024)!.underPct, 1.67);
  assert.match(
    o.forNation(2025)!.citation,
    /FNA SNAP Payment Error Rates FY2025/,
  );
  assert.match(
    o.forState('PA', 2025)!.citation,
    /FNA SNAP Payment Error Rates FY2025/,
  );
  assert.equal(
    o.forNation(2021),
    null,
    'FNS did not publish a national rate for FY2021',
  );
  assert.equal(o.forState('ZZ', 2025), null);
  assert.throws(
    () =>
      new OfficialRates({
        state: {
          rows: [
            {
              fiscalYear: 'FY2025',
              jurisdiction: 'DE',
              overpaymentPct: 120,
              underpaymentPct: 0,
              paymentErrorRatePct: 120,
            },
          ],
          source: {citation: 'x', tier: 1},
        },
        national: {rows: []},
      }),
  );
});

import {readFileSync} from 'node:fs';
import type {AgencyConfig} from '../server/config.js';
function require_(rel: string): string {
  return readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
}

test('sample routes: each reply passes the reply schema in the contract, and a signed-out caller gets 401 before any check of the request', async () => {
  const e = await apiEnv(c => {
    c.brand.jurisdictionId = 'DE';
  });
  for (const [method, url, body] of [
    ['PUT', '/api/sample/frames', {}],
    ['POST', '/api/sample/list', {}],
    ['PUT', '/api/sample/plan', {}],
    ['GET', '/api/sample/plan', undefined],
    ['GET', '/api/payment-error-rate', undefined],
  ] as const)
    assert.equal((await e.call({}, method, url, body)).status, 401, url);

  const jar = await e.signin('director@demo.example');
  const frame = await e.call(jar, 'PUT', '/api/sample/frames', {
    sampleMonth: '2026-01',
    caseType: 'Active',
    universeSize: 40000,
  });
  assert.equal(frame.status, 200);
  assert.deepEqual(frame.json, {ok: true});
  const plan = await e.call(jar, 'PUT', '/api/sample/plan', {
    fiscalYear: 2026,
    caseType: 'Active',
    avgMonthlyCaseload: 40000,
  });
  assert.equal(plan.status, 200);
  assert.equal(typeof plan.json.requiredAnnual, 'number');
  const list = await e.call(jar, 'POST', '/api/sample/list', {
    sampleMonth: '2026-01',
    caseType: 'Active',
    records: [{reviewNo: '810001', caseNumber: 'DE-810001'}],
  });
  assert.equal(list.status, 200);
  assert.deepEqual(list.json, {added: 1, skipped: 0});
  const read = await e.call(jar, 'GET', '/api/sample/plan?fy=2026');
  assert.equal(read.status, 200);
  assert.equal(read.json.plan.requiredAnnual, plan.json.requiredAnnual);
  assert.equal(read.json.months.length, 12);
  const rate = await e.call(jar, 'GET', '/api/payment-error-rate?fy=2026');
  assert.equal(rate.status, 200);
  assert.equal(rate.json.fiscalYear, 2026);
  assert.equal(
    (await e.call(jar, 'GET', '/api/sample/plan?fy=1999')).status,
    400,
    'a year outside 2000 to 2100 is refused',
  );
  assert.equal(
    (await e.call(jar, 'GET', '/api/payment-error-rate?fy=1999')).status,
    400,
    'the rate route refuses a year outside 2000 to 2100 as well',
  );
});

/** Reply bodies the new tests read, typed from the route schemas in server/routes/sample.ts. */
interface ErrorBody {
  error: string;
  message: string;
}
interface PlanBody {
  plan: {
    formula: string;
    requiredAnnual: number;
    fnaApprovalRef: string | null;
  } | null;
  growth: {
    largerSampleRequired: boolean;
    requiredAtActual: number | null;
  } | null;
}
const body = <T>(r: {json: unknown}): T => r.json as T;

/** The intake body for one drawn record, as the eligibility-system adapter sends it. */
const drawn = (
  i: number,
  over: {reviewNo: string; caseNumber: string; sampleMonth: string},
  type: 'Active' | 'Negative' = 'Active',
) => {
  const c = synthCase(i, 7, over.sampleMonth);
  return {...c, ...over, type};
};

test('no substitution (7 CFR 275.11(c)(1)): a reload that puts another case behind a review number gets 409 with the cite, and nothing in the file is loaded', async () => {
  const e = await apiEnv(c => {
    c.brand.jurisdictionId = 'DE';
  });
  const jar = await e.signin('director@demo.example');
  const first = await e.call(jar, 'POST', '/api/sample/list', {
    sampleMonth: '2026-01',
    caseType: 'Active',
    records: [{reviewNo: '820001', caseNumber: 'DE-820001'}],
  });
  assert.deepEqual(first.json, {added: 1, skipped: 0});
  const swap = await e.call(jar, 'POST', '/api/sample/list', {
    sampleMonth: '2026-01',
    caseType: 'Active',
    records: [
      {reviewNo: '820002', caseNumber: 'DE-820002'},
      {reviewNo: '820001', caseNumber: 'DE-SWAPPED'},
    ],
  });
  assert.equal(swap.status, 409);
  assert.equal(body<ErrorBody>(swap).error, 'conflict');
  assert.match(body<ErrorBody>(swap).message, /7 CFR 275\.11\(c\)\(1\)/);
  assert.match(
    body<ErrorBody>(swap).message,
    /substitutions are not acceptable/,
  );
  assert.match(
    body<ErrorBody>(swap).message,
    /Nothing in this file was loaded/,
  );
  assert.deepEqual(
    await q<{review_no: string; case_number: string}>(
      e.db,
      'SELECT review_no, case_number FROM sample_list WHERE agency_id=$1 ORDER BY review_no',
      [e.cfg.agencyId],
    ),
    [{review_no: '820001', case_number: 'DE-820001'}],
    'the drawn case stays behind its review number, and the new row in the same file was not added',
  );
  const otherMonth = await e.call(jar, 'POST', '/api/sample/list', {
    sampleMonth: '2026-02',
    caseType: 'Active',
    records: [{reviewNo: '820001', caseNumber: 'DE-820001'}],
  });
  assert.equal(otherMonth.status, 409, 'a review number cannot move month');
  const loads = (await e.audit.recent(50)).filter(
    x => x.action === 'sample.list.load',
  );
  assert.ok(
    loads.some(
      x =>
        (JSON.parse(x.detail) as {ruleId?: string}).ruleId ===
        'qc.sample.substitution_allowed',
    ),
    'the load names the rule it applied',
  );
});

test('no substitution (7 CFR 275.11(c)(1)): the database refuses an UPDATE or DELETE of a sample list row', async () => {
  const w = await world();
  const dir = await w.P('director@demo.example');
  await w.sample.loadList(dir, {
    sampleMonth: '2026-01',
    caseType: 'Active',
    records: [{reviewNo: '830001', caseNumber: 'DE-830001'}],
  });
  for (const sql of [
    "UPDATE sample_list SET case_number='DE-OTHER' WHERE review_no='830001'",
    "UPDATE sample_list SET household_id='H-OTHER' WHERE review_no='830001'",
    "UPDATE sample_list SET sample_month='2026-02' WHERE review_no='830001'",
  ])
    await assert.rejects(w.db.query(sql), /cannot be edited/, sql);
  await assert.rejects(
    w.db.query("DELETE FROM sample_list WHERE review_no='830001'"),
    /cannot be deleted/,
  );
  assert.deepEqual(
    await q(
      w.db,
      "SELECT case_number, sample_month, household_id FROM sample_list WHERE review_no='830001'",
    ),
    [{case_number: 'DE-830001', sample_month: '2026-01', household_id: null}],
  );
});

test('reselected case (7 CFR 275.11(c)(1)): one case number drawn in two months, and twice in one month for negative actions, becomes one review per review number', async () => {
  const e = await apiEnv(c => {
    c.brand.jurisdictionId = 'DE';
  });
  const jar = await e.signin('director@demo.example');
  const key = await e.auth.createApiKey(
    e.seeded.adapterId,
    'test',
    e.seeded.ids['admin@demo.example'],
  );
  const bearer = {authorization: `Bearer ${key}`};
  const load = (
    sampleMonth: string,
    caseType: 'Active' | 'Negative',
    records: {reviewNo: string; caseNumber: string}[],
  ) =>
    e.call(jar, 'POST', '/api/sample/list', {sampleMonth, caseType, records});
  assert.equal(
    (
      await load('2026-01', 'Active', [
        {reviewNo: '840001', caseNumber: 'DE-SAME'},
      ])
    ).status,
    200,
  );
  assert.equal(
    (
      await load('2026-04', 'Active', [
        {reviewNo: '840002', caseNumber: 'DE-SAME'},
      ])
    ).status,
    200,
  );
  assert.equal(
    (
      await load('2026-02', 'Negative', [
        {reviewNo: '840101', caseNumber: 'DE-NEG'},
        {reviewNo: '840102', caseNumber: 'DE-NEG'},
      ])
    ).status,
    200,
    'two separate negative actions on one case in one month are two rows',
  );
  const ids: string[] = [];
  for (const [i, record] of [
    drawn(1, {
      reviewNo: '840001',
      caseNumber: 'DE-SAME',
      sampleMonth: '2026-01',
    }),
    drawn(2, {
      reviewNo: '840002',
      caseNumber: 'DE-SAME',
      sampleMonth: '2026-04',
    }),
    drawn(
      3,
      {reviewNo: '840101', caseNumber: 'DE-NEG', sampleMonth: '2026-02'},
      'Negative',
    ),
    drawn(
      4,
      {reviewNo: '840102', caseNumber: 'DE-NEG', sampleMonth: '2026-02'},
      'Negative',
    ),
  ].entries()) {
    const r = await e.call({}, 'POST', '/api/intake', record, bearer);
    assert.equal(r.status, 200, `intake ${i}: ${JSON.stringify(r.json)}`);
    ids.push(body<{id: string}>(r).id);
  }
  assert.equal(new Set(ids).size, 4, 'four selections, four reviews');
  assert.deepEqual(
    await q<{review_no: string; case_number: string; case_type: string}>(
      e.db,
      "SELECT review_no, case_number, case_type FROM cases WHERE agency_id=$1 AND case_number IN ('DE-SAME','DE-NEG') ORDER BY review_no",
      [e.cfg.agencyId],
    ),
    [
      {review_no: '840001', case_number: 'DE-SAME', case_type: 'Active'},
      {review_no: '840002', case_number: 'DE-SAME', case_type: 'Active'},
      {review_no: '840101', case_number: 'DE-NEG', case_type: 'Negative'},
      {review_no: '840102', case_number: 'DE-NEG', case_type: 'Negative'},
    ],
  );
  assert.equal(
    (
      await q<{n: number}>(
        e.db,
        "SELECT count(*)::int AS n FROM sample_list WHERE agency_id=$1 AND case_number IN ('DE-SAME','DE-NEG') AND case_id IS NOT NULL",
        [e.cfg.agencyId],
      )
    )[0].n,
    4,
    'each list row is linked to its own review',
  );
  const intakes = (await e.audit.recent(50)).filter(
    x => x.action === 'case.intake' && x.outcome === 'success',
  );
  assert.ok(
    intakes.every(
      x =>
        (JSON.parse(x.detail) as {ruleId?: string}).ruleId ===
        'qc.sample.reselected_case_reviewed_each_time',
    ),
  );
});

test('alternative design (7 CFR 275.11(b)(4)): refused without the FNA approval reference or the approved size; saved and read back with both', async () => {
  const e = await apiEnv(c => {
    c.brand.jurisdictionId = 'DE';
  });
  const jar = await e.signin('director@demo.example');
  const base = {
    fiscalYear: 2027,
    caseType: 'Active',
    avgMonthlyCaseload: 40000,
  };
  const put = (body: Record<string, unknown>) =>
    e.call(jar, 'PUT', '/api/sample/plan', {...base, ...body});
  const noRef = await put({formula: 'alternative', requiredAnnual: 900});
  assert.equal(noRef.status, 422);
  assert.match(body<ErrorBody>(noRef).message, /7 CFR 275\.11\(b\)\(4\)/);
  assert.match(
    body<ErrorBody>(noRef).message,
    /Enter the reference of the FNA approval/,
  );
  const blankRef = await put({
    formula: 'alternative',
    requiredAnnual: 900,
    fnaApprovalRef: '   ',
  });
  assert.equal(blankRef.status, 400, 'a blank reference is not a reference');
  const longRef = await put({
    formula: 'alternative',
    requiredAnnual: 900,
    fnaApprovalRef: 'x'.repeat(201),
  });
  assert.equal(longRef.status, 400, 'the reference is at most 200 characters');
  const noSize = await put({
    formula: 'alternative',
    fnaApprovalRef: 'FNA-MARO-2026-14',
  });
  assert.equal(noSize.status, 422);
  assert.match(
    body<ErrorBody>(noSize).message,
    /annual sample size FNA approved/,
  );
  const sizeOnStandard = await put({requiredAnnual: 900});
  assert.equal(
    sizeOnStandard.status,
    422,
    'the standard formula sets its own size',
  );
  assert.equal(
    body<PlanBody>(await e.call(jar, 'GET', '/api/sample/plan?fy=2027')).plan,
    null,
    'nothing refused was saved',
  );
  const ok = await put({
    formula: 'alternative',
    requiredAnnual: 900,
    fnaApprovalRef: ' FNA-MARO-2026-14 ',
  });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.json, {
    requiredAnnual: 900,
    monthlyTarget: 75,
    ruleId: 'qc.sample.alternative_design_requires_fns_approval',
    ruleTier: 2,
  });
  const read = await e.call(jar, 'GET', '/api/sample/plan?fy=2027');
  assert.equal(read.status, 200);
  assert.equal(body<PlanBody>(read).plan?.formula, 'alternative');
  assert.equal(body<PlanBody>(read).plan?.requiredAnnual, 900);
  assert.equal(body<PlanBody>(read).plan?.fnaApprovalRef, 'FNA-MARO-2026-14');
  // Growth over 20 percent has no formula to resize an approved design.
  await e.call(jar, 'PUT', '/api/sample/frames', {
    sampleMonth: '2026-10',
    caseType: 'Active',
    universeSize: 50000,
  });
  const grown = body<PlanBody>(
    await e.call(jar, 'GET', '/api/sample/plan?fy=2027'),
  );
  assert.equal(grown.growth?.largerSampleRequired, true);
  assert.equal(grown.growth?.requiredAtActual, null);
  // Back to the standard formula: the reference is cleared.
  assert.equal((await put({})).status, 200);
  assert.equal(
    body<PlanBody>(await e.call(jar, 'GET', '/api/sample/plan?fy=2027')).plan
      ?.fnaApprovalRef,
    null,
  );
});

test('sampling rule records: a record that allows substitution or skips a reselected case is refused with what to fix; an alternative design record that needs no approval is read as such', () => {
  const edited = (id: string, value: boolean) =>
    new QcRules(
      new RuleSet(
        seedRuleSet()
          .all()
          .map(r => (r.id === id ? {...r, value} : r)),
      ),
    );
  assert.throws(
    () =>
      edited('qc.sample.substitution_allowed', true).substitutionRule(
        '2026-01',
      ),
    (err: {code?: string; message?: string}) =>
      err.code === 'bad_value' &&
      (err.message ?? '').includes('7 CFR 275.11(c)(1)') &&
      (err.message ?? '').includes('Set the record back to false'),
  );
  assert.throws(
    () =>
      edited(
        'qc.sample.reselected_case_reviewed_each_time',
        false,
      ).reselectionRule('2026-01'),
    (err: {code?: string; message?: string}) =>
      err.code === 'bad_value' && (err.message ?? '').includes('back to true'),
  );
  const fed = new QcRules(seedRuleSet());
  assert.equal(fed.alternativeDesignRule('2026-10-01').requiresApproval, true);
  assert.equal(
    edited(
      'qc.sample.alternative_design_requires_fns_approval',
      false,
    ).alternativeDesignRule('2026-10-01').requiresApproval,
    false,
  );
});
