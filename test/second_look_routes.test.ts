// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the second-look HTTP routes end to end with signed-in test users: who may read settings, evidence and runs, propose and approve a change with evidence, upload labelled cases, run the screen, and that the run list never carries the comparison seed.
 * @module second_look_routes.test
 * @see docs/SECOND_LOOK_DESIGN.md (slice 8)
 * @remarks
 * Data handled: demo-agency cases and synthetic labelled cases; no real data.
 * Access: none - drives the API as the demo administrator, director and reviewer.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiEnv} from './support.js';
import {createTestActor} from './actor_fixture.js';
import {createCaseEligibilityScenario} from './case_eligibility_scenario.js';
import {
  insertEvidence,
  syntheticCases,
} from './second_look_evidence_fixture.js';

const FILE = 'blended_delivery_Delaware_2022_2024_budget05.csv';

test('settings, evidence and runs over the API: roles, the evidence gate, approval, and a run under the approved settings', async () => {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, {caseCount: 3});
  const adminActor = await createTestActor(e, {
    name: 'Test Administrator',
    roles: ['system_admin'],
  });
  const admin = await adminActor.signIn();
  const dir = await e.signin(
    scenario.emails.director,
    scenario.password,
  );
  const rev = await e.signin(
    scenario.emails.reviewerOne,
    scenario.password,
  );
  assert.equal(
    (await e.call(rev, 'GET', '/api/second-look/settings')).status,
    403,
  );
  assert.equal(
    (await e.call(rev, 'GET', '/api/second-look/evidence')).status,
    403,
  );
  const lists = await e.call(admin, 'GET', '/api/second-look/lists');
  assert.equal(lists.status, 200);
  assert.equal(lists.json.lists.length, 4);
  const s0 = await e.call(admin, 'GET', '/api/second-look/settings');
  assert.equal(s0.status, 200);
  assert.equal(s0.json.current, null);

  const base = {
    enabled: true,
    listFile: FILE,
    roles: 'core',
    reason: 'Turn the screen on for the pilot',
  };
  assert.equal(
    (await e.call(admin, 'POST', '/api/second-look/settings/changes', base))
      .json.error,
    'evidence_required',
  );

  const up = await e.call(admin, 'POST', '/api/second-look/evidence', {
    listFile: FILE,
    roles: 'core',
    cases: syntheticCases({perGroup: 30}),
    groupName: 'g',
    attestRandomSample: true,
  });
  assert.equal(up.status, 200);
  assert.equal(
    up.json.pass,
    false,
    'a small file does not pass the sample gate',
  );
  assert.equal(
    (
      await e.call(admin, 'POST', '/api/second-look/evidence', {
        listFile: FILE,
        roles: 'core',
        cases: [],
        attestRandomSample: true,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await e.call(dir, 'POST', '/api/second-look/evidence', {
        listFile: FILE,
        roles: 'core',
        cases: syntheticCases({perGroup: 30}),
        attestRandomSample: true,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await e.call(admin, 'POST', '/api/second-look/settings/changes', {
        ...base,
        evidenceId: up.json.id,
      })
    ).json.error,
    'evidence_failing',
  );

  const agency = e.cfg.agencyId;
  const good = await insertEvidence(
    e.db,
    agency,
    FILE,
    'core',
    adminActor.id,
  );
  const prop = await e.call(
    admin,
    'POST',
    '/api/second-look/settings/changes',
    {...base, evidenceId: good},
  );
  assert.equal(prop.status, 200);
  assert.equal(
    (
      await e.call(
        admin,
        'POST',
        `/api/second-look/settings/changes/${prop.json.id}/decision`,
        {approve: true, note: 'Approving my own proposal'},
      )
    ).status,
    403,
  );
  const ok = await e.call(
    dir,
    'POST',
    `/api/second-look/settings/changes/${prop.json.id}/decision`,
    {approve: true, note: 'Approved for the pilot'},
  );
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.version, 1);
  const list = await e.call(dir, 'GET', '/api/second-look/settings');
  assert.equal(list.json.current.enabled, true);
  assert.equal(list.json.changes[0].evidenceId, good);

  const month = (
    await e.db.query<Record<string, unknown>>(
      'SELECT sample_month m FROM cases WHERE sample_month IS NOT NULL LIMIT 1',
    )
  ).rows[0].m as string;
  const run = await e.call(dir, 'POST', '/api/second-look/runs', {
    sampleMonth: month,
  });
  assert.equal(run.status, 200, JSON.stringify(run.json));
  const runs = await e.call(dir, 'GET', '/api/second-look/runs');
  assert.equal(runs.json.length, 1);
  assert.equal(
    JSON.stringify(runs.json).includes('comparisonSeed'),
    false,
    'the draw seed is never sent',
  );
  assert.equal(
    (await e.call(dir, 'GET', `/api/second-look/runs/${run.json.id}/report`))
      .json.provenance,
    'unvalidated_prior',
  );
  assert.equal(
    (await e.call(dir, 'GET', `/api/second-look/runs/${run.json.id}/work`))
      .status,
    200,
  );
  assert.equal(
    (
      await e.call(admin, 'POST', '/api/second-look/runs', {
        sampleMonth: month,
      })
    ).status,
    403,
  );
});

test('the training endpoint limits access and rejects malformed date filters', async () => {
  const e = await apiEnv();
  const adminActor = await createTestActor(e, {
    name: 'Test Training Administrator',
    roles: ['system_admin'],
  });
  const directorActor = await createTestActor(e, {
    name: 'Test Training Director',
    roles: ['qc_director'],
  });
  const reviewerActor = await createTestActor(e, {
    name: 'Test Training Reviewer',
    roles: ['qc_reviewer'],
  });
  const admin = await adminActor.signIn();
  const director = await directorActor.signIn();
  const reviewer = await reviewerActor.signIn();
  assert.equal(
    (await e.call(director, 'GET', '/api/second-look/training')).status,
    200,
  );
  assert.equal(
    (await e.call(reviewer, 'GET', '/api/second-look/training')).status,
    403,
  );
  assert.equal(
    (
      await e.call(director, 'POST', '/api/second-look/training', {
        fromMonth: '2026-13',
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await e.call(admin, 'POST', '/api/second-look/training', {
        unexpected: 'ignored fields are not accepted',
      })
    ).status,
    400,
  );
});
