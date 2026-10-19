// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves X-16.40 and X-16.49: training labels come from closed reviews of the random QC sample only, and features read certified figures and refuse any other input.
 * @module labelled_cases.verify.test
 * @see X-16.40; X-16.49
 * @remarks
 * Data handled: synthetic test data only (invented household figures).
 * Access: none - tests call the label and feature code directly.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bootWorld, qcFor, testParams, calc} from './support.js';
import {seedDemo} from '../tools/demo/seed.js';
import {loadLabelledCases} from '../src/domain/labelled_cases.js';
import {stageMarks} from '../src/domain/stages.js';
import {secondLookFeatures} from '../src/domain/second_look_features.js';

test('X-16.40: training labels come from the random QC sample only: a QA review and a negative case are left out', async () => {
  const {cfg, db, auth, svc} = await bootWorld();
  await seedDemo(db, cfg, auth, svc, 6);
  const ids = (
    (await db.query('SELECT id FROM cases ORDER BY id')) as any
  ).rows.map((r: any) => r.id as string);
  assert.equal(ids.length, 6);
  for (const [i, id] of ids.entries()) {
    const row = (
      (await db.query('SELECT data FROM cases WHERE id=$1', [id])) as any
    ).rows[0];
    const d = JSON.parse(row.data);
    d.face.program = 'SNAP';
    d.authorized = {cents: 30000, restoredCents: 0, source: 'intake'};
    await db.query('UPDATE cases SET data=$2 WHERE id=$1', [
      id,
      JSON.stringify(d),
    ]);
    await db.query(
      "INSERT INTO case_results (case_id,round,agency_id,item8,allotment_cents,error_amount_cents,below_tier,input_hash,rule_trace,rule_set_hash,frozen_by) VALUES ($1,1,$2,$3,30000,$4,false,$5,'[]',$5,'test')",
      [id, cfg.agencyId, i === 0 ? 4 : 1, i === 0 ? 30000 : 0, 'a'.repeat(64)],
    );
  }
  const cleared = stageMarks(cfg).cleared;
  await db.query('UPDATE cases SET stage=$1', [cleared]);
  const qa = ids[1];
  const neg = ids[2];
  await db.query("UPDATE cases SET kind='qa' WHERE id=$1", [qa]);
  await db.query("UPDATE cases SET case_type='Negative' WHERE id=$1", [neg]);
  const set = await loadLabelledCases(
    db,
    cfg.agencyId,
    await qcFor(db),
    cleared,
  );
  const kept = set.cases.map(c => c.key).sort();
  assert.deepEqual(
    kept,
    ids.filter((i: string) => i !== qa && i !== neg).sort(),
  );
  assert.ok(!kept.includes(qa), 'the QA-selected case is excluded');
  assert.ok(!kept.includes(neg), 'the negative case is excluded');
  assert.equal(
    set.cases.filter(c => c.error).length,
    1,
    'only the ineligible review is an error',
  );
  assert.equal(set.cases.find(c => c.key === ids[0])?.errorDollars, 300);
});

test('X-16.49: only closed reviews give labels: a returned case and a case with an open dispute wait, a decided dispute counts', async () => {
  const {cfg, db, auth, svc} = await bootWorld();
  await seedDemo(db, cfg, auth, svc, 4);
  const ids = (
    (await db.query('SELECT id FROM cases ORDER BY id')) as any
  ).rows.map((r: any) => r.id as string);
  const cleared = stageMarks(cfg).cleared;
  const user = (
    (await db.query('SELECT id FROM users ORDER BY id LIMIT 1')) as any
  ).rows[0].id as string;
  for (const id of ids) {
    const row = (
      (await db.query('SELECT data FROM cases WHERE id=$1', [id])) as any
    ).rows[0];
    const d = JSON.parse(row.data);
    d.face.program = 'SNAP';
    d.authorized = {cents: 30000, restoredCents: 0, source: 'intake'};
    await db.query('UPDATE cases SET data=$2, stage=$3 WHERE id=$1', [
      id,
      JSON.stringify(d),
      cleared,
    ]);
    await db.query(
      "INSERT INTO case_results (case_id,round,agency_id,item8,allotment_cents,error_amount_cents,below_tier,input_hash,rule_trace,rule_set_hash,frozen_by) VALUES ($1,1,$2,1,30000,0,false,$3,'[]',$3,'test')",
      [id, cfg.agencyId, 'a'.repeat(64)],
    );
  }
  const [returned, arbitration, decided] = ids;
  // A Regional Office return reopens the case the way RegionalService does: inside a transaction that marks it as a return.
  await db.transaction(async tx => {
    await tx.query("SELECT set_config('qcp.regional_return', $1, true)", [
      returned,
    ]);
    await tx.query('UPDATE cases SET stage=$2 WHERE id=$1', [
      returned,
      cleared - 1,
    ]);
  });
  const dispute = (id: string, caseId: string, status: string) =>
    db.query(
      "INSERT INTO disputes (id,agency_id,case_id,status,letter_received,finding,disposed_on,last_day,created_by) VALUES ($1,$2,$3,$4,'2026-10-01','test finding','2026-09-30','2026-10-31',$5)",
      [id, cfg.agencyId, caseId, status, user],
    );
  await dispute('d-arb', arbitration, 'Arbitration requested');
  await dispute('d-dec', decided, 'Decided');
  const set = await loadLabelledCases(
    db,
    cfg.agencyId,
    await qcFor(db),
    cleared,
  );
  const kept = set.cases.map(c => c.key);
  assert.ok(
    !kept.includes(returned),
    'a returned case waits until cleared again',
  );
  assert.ok(!kept.includes(arbitration), 'a case under arbitration waits');
  assert.ok(
    kept.includes(decided),
    'a case whose dispute is decided gives its label',
  );
  assert.equal(kept.length, ids.length - 2);
});

const ew = {
  hh: 2,
  ed: false,
  cat: false,
  earned: 120000,
  unearned: 30000,
  medical: 0,
  depcare: 0,
  child: 0,
  rent: 90000,
  util: 30000,
  homeless: false,
};
const P = testParams('2026-10');

test('X-16.40: a QC-verified value handed in as a feature input is refused', () => {
  const sq = {...ew, earned: 400000};
  assert.throws(
    () =>
      secondLookFeatures({
        ew,
        result: calc(ew, P),
        cert: {},
        sq,
      } as any),
    /certified figures only\. Remove: sq\./,
  );
  assert.throws(
    () =>
      secondLookFeatures({
        ew,
        result: calc(ew, P),
        cert: {},
        verified: sq,
        reviewer: {},
      } as any),
    /Remove: verified, reviewer\./,
  );
});
