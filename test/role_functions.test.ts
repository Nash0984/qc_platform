// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that a agency can name its own reviewer role in roleFunctions and the product follows it: account creation, case assignment and the supervisor's reviewer list.
 * @module role_functions.test
 * @see S-21
 * @remarks
 * Data handled: isolated test accounts and fabricated households only.
 * Access: enforced by the services under test; the tests run as the demo supervisor.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiEnv} from './support.js';
import {createTestActor} from './actor_fixture.js';
import {createCaseEligibilityScenario} from './case_eligibility_scenario.js';
import {rolesFor} from '../server/config.js';
import {ReviewerReportService} from '../server/domain/reviewer_reports.js';
import {q} from '../server/db/client.js';

/** A agency whose reviewers hold "case_examiner" and not "qc_reviewer". */
async function world() {
  const w = await apiEnv(c => {
    c.roles.case_examiner = structuredClone(c.roles.qc_reviewer);
    c.vocabulary.case_examiner = 'Case Examiner';
  });
  w.cfg.roleFunctions.reviewer = ['case_examiner']; // from here the agency's reviewers are examiners
  return w;
}

test('the reviewer job follows agency roles while preserving the software owner’s full workflow access', async () => {
  const {cfg} = await world();
  assert.deepEqual(rolesFor(cfg, 'reviewer'), [
    'case_examiner',
    'software_owner',
  ]);
});

test('only a role named for the reviewer job may report to a supervisor', async () => {
  const w = await world();
  const scenario = await createCaseEligibilityScenario(w, {
    reviewerRole: 'case_examiner',
  });
  const examiner = await createTestActor(w, {
    email: 'examiner@example.test',
    name: 'Test case examiner',
    roles: ['case_examiner'],
    supervisorId: scenario.ids.supervisor,
  });
  assert.ok(examiner.id);
  await assert.rejects(
    w.auth.createUser({
      email: 'old-title@example.test',
      name: 'Test old title',
      password: scenario.password,
      roles: ['qc_reviewer'],
      supervisorId: scenario.ids.supervisor,
    }),
    (e: {code?: string}) => e.code === 'bad_supervisor',
    'the default reviewer id is not a reviewer in this agency',
  );
});

test('the supervisor sees the examiner in the reviewer list and can assign a case to them', async () => {
  const w = await world();
  const scenario = await createCaseEligibilityScenario(w, {
    reviewerRole: 'case_examiner',
  });
  const examiner = await createTestActor(w, {
    email: 'examiner@example.test',
    name: 'Test case examiner',
    roles: ['case_examiner'],
    supervisorId: scenario.ids.supervisor,
  });
  const P = await w.auth.principalOf(scenario.ids.supervisor, 2, new Date());
  const reports = new ReviewerReportService(
    w.db,
    w.cfg,
    w.audit,
    () => '2026-06-30',
  );
  const act = await reports.activity(P, '2026-01-01', '2026-12-31');
  assert.ok(
    act.reviewers.some(r => r.reviewerId === examiner.id),
    'the examiner appears in the reviewer report',
  );
  const caseId = scenario.caseIds[0];
  await w.svc.assign(P, caseId, examiner.id, 'role function test');
  const [row] = await q<Record<string, unknown>>(
    w.db,
    'SELECT reviewer_id FROM cases WHERE id=$1',
    [caseId],
  );
  assert.equal(row.reviewer_id, examiner.id);
});
