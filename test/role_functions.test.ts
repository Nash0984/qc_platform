// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that a agency can name its own reviewer role in roleFunctions and the product follows it: account creation, case assignment and the supervisor's reviewer list.
 * @module role_functions.test
 * @see S-21
 * @remarks
 * Data handled: synthetic test data only (demo users, fabricated households); nothing real.
 * Access: enforced by the services under test; the tests run as the demo supervisor.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bootWorld} from './support.js';
import {seedDemo} from '../tools/demo/seed.js';
import {rolesFor} from '../server/config.js';
import {ReviewerReportService} from '../server/domain/reviewer_reports.js';
import {q} from '../server/db/client.js';

/** A agency whose reviewers hold "case_examiner" and not "qc_reviewer". */
async function world() {
  const w = await bootWorld(c => {
    c.roles.case_examiner = structuredClone(c.roles.qc_reviewer);
    c.vocabulary.case_examiner = 'Case Examiner';
  });
  const seeded = await seedDemo(w.db, w.cfg, w.auth, w.svc, 4); // the demo seed still uses the default reviewer id
  w.cfg.roleFunctions.reviewer = ['case_examiner']; // from here the agency's reviewers are examiners
  return {...w, seeded};
}

test('the reviewer job follows agency roles while preserving the software owner’s full workflow access', async () => {
  const {cfg} = await world();
  assert.deepEqual(rolesFor(cfg, 'reviewer'), [
    'case_examiner',
    'software_owner',
  ]);
});

test('only a role named for the reviewer job may report to a supervisor', async () => {
  const {auth, seeded} = await world();
  const sup = seeded.ids['supervisor@demo.example'];
  const id = await auth.createUser({
    email: 'examiner@demo.example',
    name: 'Eli Examiner',
    password: 'Demo-pass-1234!',
    roles: ['case_examiner'],
    supervisorId: sup,
  });
  assert.ok(id);
  await assert.rejects(
    auth.createUser({
      email: 'old@demo.example',
      name: 'Old Title',
      password: 'Demo-pass-1234!',
      roles: ['qc_reviewer'],
      supervisorId: sup,
    }),
    (e: {code?: string}) => e.code === 'bad_supervisor',
    'the default reviewer id is not a reviewer in this agency',
  );
});

test('the supervisor sees the examiner in the reviewer list and can assign a case to them', async () => {
  const {cfg, db, audit, auth, svc, seeded} = await world();
  const sup = seeded.ids['supervisor@demo.example'];
  const examiner = await auth.createUser({
    email: 'examiner@demo.example',
    name: 'Eli Examiner',
    password: 'Demo-pass-1234!',
    roles: ['case_examiner'],
    supervisorId: sup,
  });
  const P = await auth.principalOf(sup, 2, new Date());
  const reports = new ReviewerReportService(db, cfg, audit, () => '2026-06-30');
  const act = await reports.activity(P, '2026-01-01', '2026-12-31');
  assert.ok(
    act.reviewers.some(r => r.reviewerId === examiner),
    'the examiner appears in the reviewer report',
  );
  const [c] = await q<{id: string}>(
    db,
    "SELECT id FROM cases WHERE agency_id=$1 AND kind='qc' LIMIT 1",
    [cfg.agencyId],
  );
  await svc.assign(P, c.id, examiner, 'role function test');
  const [row] = await q<Record<string, unknown>>(
    db,
    'SELECT reviewer_id FROM cases WHERE id=$1',
    [c.id],
  );
  assert.equal(row.reviewer_id, examiner);
});
