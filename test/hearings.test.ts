// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file API tests for the fair hearing compliance clock: a new agency starts at 10 days, approving a reversed or remanded decision sets the due date that many days after the decision, an upheld decision sets none, and an agency that saves more days gets its own number.
 * @module hearings.test
 * @see 7 CFR 273.15(c)(1)
 * @remarks
 * Data handled: synthetic test data only (demo cases, notices and hearing decision text).
 * Access: enforced by the application under test; the tests sign in as the demo supervisor and director.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiEnv} from './support.js';

type Env = Awaited<ReturnType<typeof apiEnv>>;
type Jar = Awaited<ReturnType<Env['signin']>>;

/** Signs in the two people a decision needs. Each signs in once, because a second sign-in asks for the authenticator code. */
async function people(env: Env) {
  return {
    sup: await env.signin('supervisor@demo.example'),
    dir: await env.signin('director@demo.example'),
  };
}

const OK = 200;
/** 7 CFR 273.15(c)(1): an increase reaches the household's EBT account within 10 days of the hearing decision. */
const FEDERAL_COMPLIANCE_DAYS = 10;
/** The table default for continuances; an agency choice, since 7 CFR 273.15 sets no federal limit. */
const DEFAULT_CONTINUANCES = 3;
/** A longer count an agency may save to match its normal issuance cycle. */
const AGENCY_COMPLIANCE_DAYS = 14;
/** The monthly benefit before the change, so the request freezes aid paid pending. */
const PRIOR_BENEFIT = 300;

/** Takes one demo case from a notice to an approved decision through the API. The supervisor writes the decision and the director approves it, because one person cannot do both. */
async function decide(
  env: Env,
  sup: Jar,
  dir: Jar,
  outcome: 'upheld' | 'reversed' | 'remanded',
  decidedOn: string,
) {
  const {rows} = await env.db.query<{id: string}>(
    'SELECT id FROM cases WHERE agency_id = $1 ORDER BY id LIMIT 1',
    [env.cfg.agencyId],
  );
  const caseId = rows[0]!.id;
  const notice = await env.call(sup, 'POST', '/api/notices', {
    caseId,
    kind: `reduction-${outcome}`,
    noticeDate: '2026-10-01',
    priorBenefit: PRIOR_BENEFIT,
  });
  assert.equal(notice.status, OK, JSON.stringify(notice.json));
  const hearing = await env.call(sup, 'POST', '/api/hearings', {
    anchorId: notice.json.id,
    requestedOn: '2026-10-05',
  });
  assert.equal(hearing.status, OK, JSON.stringify(hearing.json));
  const id = hearing.json.id as string;
  const steps: Array<[string, unknown]> = [
    [
      `/api/hearings/${id}/schedule`,
      {date: '2026-10-20', officer: 'Test Officer'},
    ],
    [`/api/hearings/${id}/held`, {recordRef: 'Recording 2026-10-20'}],
    [
      `/api/hearings/${id}/decision`,
      {
        outcome,
        findings: 'Test findings of fact for this hearing.',
        conclusions: 'Test conclusions of law for this hearing.',
        order: 'Test order.',
      },
    ],
  ];
  // Each step needs the one before it, so they run one after another.
  await steps.reduce(async (before, [url, body]) => {
    await before;
    const r = await env.call(sup, 'POST', url, body);
    assert.equal(r.status, OK, `${url}: ${JSON.stringify(r.json)}`);
  }, Promise.resolve());
  const approved = await env.call(
    dir,
    'POST',
    `/api/hearings/${id}/decision/approve`,
    {decidedOn},
  );
  assert.equal(approved.status, OK, JSON.stringify(approved.json));
  return {approved: approved.json as {complianceDue: string | null}};
}

test('hearings: a new agency starts with 10 days to carry out a decision and 3 continuances', async () => {
  const env = await apiEnv();
  const sup = await env.signin('supervisor@demo.example');
  const r = await env.call(sup, 'GET', '/api/notice-settings');
  assert.equal(r.status, OK);
  assert.equal(r.json.complianceDays, FEDERAL_COMPLIANCE_DAYS);
  assert.equal(r.json.maxContinuances, DEFAULT_CONTINUANCES);
});

test('hearings: approving a reversed or remanded decision sets the due date 10 days later; an upheld decision sets none', async () => {
  const env = await apiEnv();
  const p = await people(env);
  assert.equal(
    (await decide(env, p.sup, p.dir, 'reversed', '2026-11-02')).approved
      .complianceDue,
    '2026-11-12',
  );
  assert.equal(
    (await decide(env, p.sup, p.dir, 'remanded', '2026-11-25')).approved
      .complianceDue,
    '2026-12-05',
    'the count runs across a month end',
  );
  assert.equal(
    (await decide(env, p.sup, p.dir, 'upheld', '2026-11-02')).approved
      .complianceDue,
    null,
  );
});

test('hearings: an agency that saves more days gets its own number on the next decision', async () => {
  const env = await apiEnv();
  const p = await people(env);
  const sup = p.sup;
  const now = (await env.call(sup, 'GET', '/api/notice-settings')).json;
  const saved = await env.call(sup, 'PUT', '/api/notice-settings', {
    ...now,
    complianceDays: AGENCY_COMPLIANCE_DAYS,
  });
  assert.equal(saved.status, OK, JSON.stringify(saved.json));
  assert.equal(
    (await decide(env, p.sup, p.dir, 'reversed', '2026-11-02')).approved
      .complianceDue,
    '2026-11-16',
  );
});

test('hearings: the benefit-cut guard answers only people who may see hearings (7 CFR 273.15(k)(2))', async () => {
  const env = await apiEnv();
  const sup = await env.signin('supervisor@demo.example');
  const rev = await env.signin('reviewer1@demo.example');
  const {rows} = await env.db.query<{id: string}>(
    'SELECT id FROM cases WHERE agency_id = $1 ORDER BY id LIMIT 1',
    [env.cfg.agencyId],
  );
  const caseId = rows[0]!.id;
  const notice = await env.call(sup, 'POST', '/api/notices', {
    caseId,
    kind: 'reduction-guard',
    noticeDate: '2026-10-01',
    priorBenefit: PRIOR_BENEFIT,
  });
  assert.equal(notice.status, OK, JSON.stringify(notice.json));
  const hearing = await env.call(sup, 'POST', '/api/hearings', {
    anchorId: notice.json.id,
    requestedOn: '2026-10-05',
  });
  assert.equal(hearing.status, OK, JSON.stringify(hearing.json));
  const seen = await env.call(sup, 'GET', `/api/hearings/guard/${caseId}`);
  assert.equal(seen.status, OK, JSON.stringify(seen.json));
  assert.equal(seen.json.blocked, true);
  assert.equal(seen.json.frozenBenefit, PRIOR_BENEFIT);
  // A benefit held at the earlier amount always has that amount (7 CFR 273.15(k)(1)).
  await assert.rejects(
    env.db.query(
      "UPDATE hearings SET frozen_benefit = NULL WHERE case_id=$1 AND aid_pending='active'",
      [caseId],
    ),
    /hearings_frozen_benefit_when_held/,
  );
  const refused = await env.call(rev, 'GET', `/api/hearings/guard/${caseId}`);
  assert.equal(refused.status, 403, JSON.stringify(refused.json));
  assert.equal(refused.json.frozenBenefit, undefined);
  const logged = await env.db.query<{n: number}>(
    "SELECT count(*)::int AS n FROM audit_log WHERE action='hearing.guard' AND outcome='deny' AND resource_id=$1",
    [caseId],
  );
  assert.equal(logged.rows[0].n, 1, 'the refusal is logged with the case');
  const unknown = await env.call(
    sup,
    'GET',
    '/api/hearings/guard/00000000-0000-0000-0000-000000000000',
  );
  assert.equal(unknown.status, 404, JSON.stringify(unknown.json));
});
