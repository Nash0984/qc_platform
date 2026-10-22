// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves X-14.2 and X-14.3: the post-QA audit draw, auditor assignment, recorded score and escalation, and the reviewer feedback report.
 * @module qa_audits.verify.test
 * @see X-14.2; X-14.3
 * @remarks
 * Data handled: synthetic test data only (demo reviewer names, scores and review numbers).
 * Access: enforced by the application under test; the tests run as QA lead (supervisor) and reviewer roles.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bootWorld} from './support.js';
import {seedDemo} from '../tools/demo/seed.js';
import {QaAuditService} from '../server/domain/qa_audits.js';
import {stageMarks} from '../server/domain/stages.js';
import type {Db} from '../server/db/client.js';
import type {Principal} from '../server/policy/permissions.js';

async function world() {
  const {cfg, db, audit, auth, svc} = await bootWorld();
  const seeded = await seedDemo(db, cfg, auth, svc, 6);
  const P = (email: string): Promise<Principal> =>
    auth.principalOf(seeded.ids[email], 2, new Date());
  const audits = new QaAuditService(db, cfg, audit);
  const lead = await P('supervisor@demo.example');
  const r1 = await P('reviewer1@demo.example');
  const r2 = await P('reviewer2@demo.example');
  const all = (
    await db.query(
      "SELECT id, reviewer_id FROM cases WHERE kind='qc' ORDER BY id",
    )
  ).rows as {id: string; reviewer_id: string}[];
  // Four reviews finished in September 2026; the rest are still open.
  const done = all.slice(0, 4);
  for (const c of done)
    await db.query(
      "UPDATE cases SET stage=$2, cleared_at='2026-09-15T10:00:00Z' WHERE id=$1",
      [c.id, stageMarks(cfg).cleared],
    );
  const open = all.slice(4);
  for (const c of open)
    await db.query('UPDATE cases SET stage=1, cleared_at=NULL WHERE id=$1', [
      c.id,
    ]);
  return {
    db,
    audits,
    lead,
    r1,
    r2,
    P,
    done,
    open,
    ids: seeded.ids as Record<string, string>,
  };
}
const rows = async (w: {db: Db}, sql: string, args: unknown[] = []) =>
  (await w.db.query(sql, args)).rows;

test("X-14.2: an audited review shows the auditor's score and escalation", async () => {
  const w = await world();
  await w.audits.setPercent(w.lead, 'peer', 100);
  await w.audits.draw(w.lead, '2026-09');
  const list = await w.audits.list(w.lead, '2026-09');
  assert.equal(list.length, 4);
  const mine = (await rows(
    w,
    'SELECT a.id, c.reviewer_id FROM qa_audits a JOIN cases c ON c.id=a.case_id ORDER BY a.id',
  )) as {id: string; reviewer_id: string}[];
  const other = mine.find(a => a.reviewer_id !== w.r1.id)!;
  const own = mine.find(a => a.reviewer_id === w.r1.id);
  await w.audits.assign(w.lead, other.id, {userId: w.r1.id});
  if (own)
    await assert.rejects(
      w.audits.assign(w.lead, own.id, {userId: w.r1.id}),
      (e: {code?: string}) => e.code === 'own_review',
      'nobody audits a review they did',
    );
  // The assigned peer records the result.
  await assert.rejects(
    w.audits.record(w.r1, other.id, {
      score: 40,
      result: 'Income was not verified',
      escalate: true,
    }),
    (e: {code?: string}) => e.code === 'invalid',
    'an escalation needs a reason',
  );
  await assert.rejects(
    w.audits.record(w.r2, other.id, {score: 90, result: 'Looks fine'}),
    (e: {code?: string}) => e.code === 'forbidden',
    'only the assigned auditor or a lead records',
  );
  await w.audits.record(w.r1, other.id, {
    score: 40,
    result: 'Income was not verified',
    escalate: true,
    escalationNote: 'Needs a supervisor look',
  });
  const after = (await w.audits.list(w.lead, '2026-09')).find(
    a => a.id === other.id,
  )!;
  assert.equal(after.status, 'done');
  assert.equal(after.score, 40);
  assert.equal(after.result, 'Income was not verified');
  assert.equal(after.escalate, true);
  assert.equal(after.escalationNote, 'Needs a supervisor look');
  assert.equal(after.auditorType, 'peer');
  const others = (await w.audits.list(w.lead, '2026-09')).filter(
    a => a.id !== other.id,
  );
  for (const a of others) {
    assert.equal(a.status, 'drawn');
    assert.equal(a.score, null);
    assert.equal(a.escalate, false);
  }
  await assert.rejects(
    w.audits.record(w.lead, other.id, {score: 90, result: 'Changed my mind'}),
    (e: {code?: string}) => e.code === 'already_done',
    'a recorded result is not overwritten',
  );
  const trail = await rows(
    w,
    "SELECT detail FROM audit_log WHERE action='qa.audit.record' AND outcome='success'",
  );
  assert.equal(trail.length, 1, 'the result is in the audit trail');
});

test("X-14.3: a reviewer's report matches the feedback rows by reviewer and month", async () => {
  const w = await world();
  await w.audits.addFeedback(w.lead, {reviewerId: w.r1.id, score: 90});
  await w.audits.addFeedback(w.lead, {
    reviewerId: w.r1.id,
    score: 70,
    escalate: true,
    note: 'Missed a rent change',
  });
  await w.audits.addFeedback(w.lead, {reviewerId: w.r2.id, score: 50});
  const month = new Date().toISOString().slice(0, 7);
  const rep = await w.audits.feedbackReport(w.lead, {});
  const g1 = rep.groups.find(g => g.reviewerId === w.r1.id);
  const g2 = rep.groups.find(g => g.reviewerId === w.r2.id);
  assert.deepEqual(
    {...g1},
    {
      reviewerId: w.r1.id,
      reviewer: 'Rosa Alvarez',
      month,
      count: 2,
      averageScore: 80,
      escalated: 1,
    },
  );
  assert.deepEqual(
    {...g2},
    {
      reviewerId: w.r2.id,
      reviewer: 'Tom Brennan',
      month,
      count: 1,
      averageScore: 50,
      escalated: 0,
    },
  );
  assert.equal(rep.groups.length, 2);
  assert.equal(
    rep.rows.length,
    3,
    'every group total can be checked against its rows',
  );
  assert.deepEqual(
    rep.rows.map(r => r.score).sort((a: number, b: number) => a - b),
    [50, 70, 90],
  );
  assert.equal(
    rep.rows.find(r => r.score === 70)?.note,
    'Missed a rent change',
  );
  const later = await w.audits.feedbackReport(w.lead, {from: '2999-01'});
  assert.deepEqual(later.groups, []);
  assert.deepEqual(later.rows, []);
});
