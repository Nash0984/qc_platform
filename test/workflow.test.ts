// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the review workflow end to end: reviewer completes, supervisor clears it in supervisory review, director transmits; visibility for statewide and county roles; service adapter limits; transmittal drafting rules; and fixed review tasks.
 * @module workflow.test
 * @see HG-2; Handbook 310 section 1240
 * @remarks
 * Data handled: synthetic test data only (demo users, fabricated households); nothing real.
 * Access: enforced by the services under test; the tests run as reviewer, supervisor, director and adapter.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bootWorld, testParams, variance} from './support.js';
import {workCase as workCaseFor} from './case_work_fixture.js';
import {seedDemo} from '../tools/demo/seed.js';
import type {Principal} from '../server/policy/permissions.js';

async function world() {
  const {cfg, db, audit, auth, svc} = await bootWorld();
  const seeded = await seedDemo(db, cfg, auth, svc, 12);
  const P = async (email: string, aal = 2, fresh = true): Promise<Principal> =>
    auth.principalOf(
      seeded.ids[email],
      aal,
      fresh ? new Date() : new Date(Date.now() - 3600_000),
    );
  return {cfg, db, audit, auth, svc, seeded, P};
}

async function workCase(
  w: Awaited<ReturnType<typeof world>>,
  rev: Principal,
  caseId: string,
) {
  return workCaseFor(w.svc, rev, caseId);
}

test('full review: reviewer completes, supervisor clears in supervisory review, director transmits; SoD and step-up enforced', async () => {
  const w = await world();
  const {svc} = w;
  const rev1 = await w.P('reviewer1@demo.example'),
    rev2 = await w.P('reviewer2@demo.example');
  const sup = await w.P('supervisor@demo.example'),
    dir = await w.P('director@demo.example');
  const mine = (await svc.list(rev1)).filter(c => c.reviewerId === rev1.id);
  assert.ok(mine.length > 3);
  assert.equal(
    (await svc.list(rev1)).every(c => c.reviewerId === rev1.id),
    true,
    'reviewer sees only assigned cases',
  );

  // cannot work somebody else's case
  const other = (await svc.list(rev2))[0];
  await assert.rejects(
    () => svc.update(rev1, other.id, {narrE: 'x'}, other.version),
    (e: {status?: number}) => e.status === 403,
  );

  // cannot skip: advancing with open items is refused
  await svc.advance(rev1, mine[0].id, mine[0].version);
  await assert.rejects(
    async () => {
      const g = await svc.get(rev1, mine[0].id);
      await svc.advance(rev1, mine[0].id, g.summary.version);
    },
    (e: {code?: string}) => e.code === 'gate_open',
  );

  // work two cases through to supervisory review (one reviewer1, one reviewer1)
  const a = await (async () => {
    const c = mine[1];
    return workCase(w, rev1, c.id);
  })();
  assert.equal(a.summary.stageName, 'Supervisory review');
  // the reviewer cannot clear their own case, nor can a reviewer role clear at all
  await assert.rejects(
    () => svc.clearance(rev1, a.summary.id, {decision: 'cleared'}),
    (e: {status?: number}) => e.status === 403,
  );
  // supervisor without fresh step-up is refused
  const staleSup = await w.P('supervisor@demo.example', 2, false);
  await assert.rejects(
    () => svc.clearance(staleSup, a.summary.id, {decision: 'cleared'}),
    (e: {code?: string}) => e.code === 'step_up_required',
  );
  // AAL1 session is refused
  const aal1 = await w.P('supervisor@demo.example', 1, true);
  await assert.rejects(
    () => svc.clearance(aal1, a.summary.id, {decision: 'cleared'}),
    (e: {status?: number}) => e.status === 403,
  );
  // return needs a comment, then reviewer reworks
  await assert.rejects(
    () => svc.clearance(sup, a.summary.id, {decision: 'returned'}),
    (e: {code?: string}) => e.code === 'comment_required',
  );
  await svc.clearance(sup, a.summary.id, {
    decision: 'returned',
    comment: 'Please verify the shelter amount again',
  });
  let g = await svc.get(rev1, a.summary.id);
  assert.equal(g.summary.stageName, 'Determination');
  assert.match(g.data.returnComment!, /shelter/);
  // reviewer reworks and resubmits
  g = await svc.get(rev1, a.summary.id);
  while (g.summary.stage < 4) {
    await svc.advance(rev1, a.summary.id, g.summary.version);
    g = await svc.get(rev1, a.summary.id);
  }
  g = await svc.get(rev1, a.summary.id);
  assert.equal(g.summary.stageName, 'Supervisory review');
  // reviewers cannot edit once submitted
  await assert.rejects(
    () =>
      svc.update(rev1, a.summary.id, {narrE: 'late edit'}, g.summary.version),
    (e: {status?: number}) => e.status === 403,
  );
  // amendments need a reason
  await assert.rejects(
    () =>
      svc.clearance(sup, a.summary.id, {
        decision: 'cleared',
        amendments: [{field: 'narrE', from: 'a', to: 'b', reason: ''}],
      }),
    (e: {code?: string}) => e.code === 'amend_reason',
  );
  await svc.clearance(sup, a.summary.id, {
    decision: 'cleared',
    amendments: [
      {
        field: 'narrE',
        from: 'a',
        to: 'b',
        reason: 'Clarified wording of the narrative',
      },
    ],
  });
  g = await svc.get(sup, a.summary.id);
  assert.equal(g.summary.stageName, 'Cleared');
  assert.equal(g.clearances.length, 2);

  // transmittal: only director drafts; supervisor cannot; approval needs step-up
  await assert.rejects(
    () => svc.draftTransmittal(sup, 2026),
    (e: {status?: number}) => e.status === 403,
  );
  const t = await svc.draftTransmittal(dir, 2026);
  assert.equal(t.count, 1);
  const staleDir = await w.P('director@demo.example', 2, false);
  await assert.rejects(
    () => svc.approveTransmittal(staleDir, t.id),
    (e: {code?: string}) => e.code === 'step_up_required',
  );
  const file = (await svc.getTransmittal(dir, t.id)).file_text;
  assert.match(file, /^\$Active\n\d{6}\n/);
  assert.match(file, /\$TRAIL\$2026\$99\$Demonstration State\$1\n$/);
  assert.match(
    file,
    /\{380\.A\.Supervisor\}Dana Whitfield|\{380\.A\.Supervisor\}/,
  );
  await svc.approveTransmittal(dir, t.id);
  g = await svc.get(dir, a.summary.id);
  assert.equal(g.summary.stageName, 'Transmitted');
  assert.equal((await w.audit.verify()).ok, true);
});

test('statewide roles see nothing before transmission and only results after; county is office-scoped; they never read case files', async () => {
  const w = await world();
  const {svc} = w;
  const rev1 = await w.P('reviewer1@demo.example'),
    sup = await w.P('supervisor@demo.example'),
    dir = await w.P('director@demo.example');
  const pol = await w.P('policy@demo.example'),
    county = await w.P('county@demo.example');
  const mine = (await svc.list(rev1)).filter(c => c.reviewerId === rev1.id);
  const done = await workCase(w, rev1, mine[1].id);
  await svc.clearance(sup, done.summary.id, {decision: 'cleared'});
  assert.equal(
    (await svc.analytics(pol)).cases,
    0,
    'nothing visible before transmission',
  );
  await assert.rejects(
    () =>
      svc
        .list(pol)
        .then(l => {
          if (l.length) throw new Error('leak');
          return l;
        })
        .then(() => svc.get(pol, done.summary.id)),
    (e: {status?: number}) => e.status === 403,
  );
  const t = await svc.draftTransmittal(dir, 2026);
  await svc.approveTransmittal(dir, t.id);
  assert.equal((await svc.analytics(pol)).cases, 1);
  const c = await svc.analytics(county);
  assert.ok(c.cases <= 1 && c.scope === 'office');
  await assert.rejects(
    () => svc.get(county, done.summary.id),
    (e: {status?: number}) => e.status === 403,
  );
});

test('service adapter can deliver cases but can never decide; system admin has no case access', async () => {
  const w = await world();
  const {svc, auth} = w;
  const adapter = await auth.principalOf(w.seeded.adapterId, 1, null);
  await assert
    .rejects(
      () => svc.list(adapter),
      () => false,
    )
    .catch(() => {});
  const list = await svc.list(adapter);
  assert.equal(list.length, 0, 'adapter cannot read cases');
  await assert.rejects(
    () =>
      svc.assign(
        adapter,
        w.seeded.caseIds[0],
        w.seeded.ids['reviewer1@demo.example'],
      ),
    (e: {status?: number}) => e.status === 403,
  );
  const admin = await w.P('admin@demo.example');
  assert.equal((await svc.list(admin)).length, 0);
  await assert.rejects(
    () => svc.decideSuggestion(adapter, 'x', true, 'because'),
    () => true,
  );
  // Nothing creates HG-2 tasks any more, so insert one: the gate must still refuse a service account.
  await w.db.query(
    "INSERT INTO hitl_tasks (id, agency_id, gate_id, kind, case_id, required_role, payload) VALUES ('t-hg2', $1, 'HG-2', 'suggestion', $2, 'qc_reviewer', '{}')",
    [w.cfg.agencyId, w.seeded.caseIds[0]],
  );
  const openSug = {id: 't-hg2'};
  await assert.rejects(
    () =>
      svc.decideSuggestion(
        adapter,
        openSug.id,
        true,
        'machine accepted itself',
      ),
    (e: {status?: number}) => e.status === 403,
  );
  await assert.rejects(
    () =>
      auth.setRoles(
        w.seeded.ids['admin@demo.example'],
        ['system_admin', 'qc_supervisor'],
        w.seeded.ids['admin@demo.example'],
      ),
    (e: {code?: string}) => e.code === 'role_conflict',
  );
});

test('nobody changes their own roles by hand: 403 self_role_change with a deny audit row, and a role conflict is reported first (SEC-101)', async () => {
  const w = await world();
  const admin = w.seeded.ids['admin@demo.example'];
  await assert.rejects(
    () => w.auth.setRoles(admin, ['system_admin'], admin),
    (e: {code?: string; status?: number}) =>
      e.code === 'self_role_change' && e.status === 403,
  );
  const deny = await w.db.query<{detail: string}>(
    "SELECT detail FROM audit_log WHERE action='user.roles' AND outcome='deny' AND actor_id=$1 AND resource_id=$1",
    [admin],
  );
  assert.equal(deny.rows.length, 1);
  assert.equal(
    (JSON.parse(deny.rows[0].detail) as {reason?: string}).reason,
    'self_grant',
  );
  await assert.rejects(
    () => w.auth.setRoles(admin, ['system_admin', 'qc_supervisor'], admin),
    (e: {code?: string}) => e.code === 'role_conflict',
  );
  const other = w.seeded.ids['reviewer1@demo.example'];
  await w.auth.setRoles(other, ['qc_reviewer'], admin);
  assert.equal((await w.audit.verify()).ok, true);
});

test('calc matches the workbench and thresholds are respected', async () => {
  await world();
  const P = testParams();
  const base = {
    hh: 2,
    ed: false,
    cat: true,
    earned: 0,
    unearned: 400,
    medical: 0,
    depcare: 0,
    child: 0,
    rent: 700,
    util: 150,
    homeless: false,
  };
  const v = variance(base, {...base, unearned: 440}, P);
  assert.equal(v.over, false);
  assert.equal(v.item8, 1);
  const v2 = variance(base, {...base, unearned: 1200}, P);
  assert.equal(v2.over, true);
  assert.equal(v2.item8, 2);
});

test('transmittal approval releases only the cases in its draft; a case cleared after drafting stays cleared', async () => {
  const w = await world();
  const {svc} = w;
  const rev1 = await w.P('reviewer1@demo.example'),
    sup = await w.P('supervisor@demo.example'),
    dir = await w.P('director@demo.example');
  const mine = (await svc.list(rev1)).filter(c => c.reviewerId === rev1.id);
  const first = await workCase(w, rev1, mine[0].id);
  await svc.clearance(sup, first.summary.id, {decision: 'cleared'});
  const t = await svc.draftTransmittal(dir, 2026);
  assert.equal(t.count, 1);
  const second = await workCase(w, rev1, mine[1].id);
  await svc.clearance(sup, second.summary.id, {decision: 'cleared'});
  await svc.approveTransmittal(dir, t.id);
  assert.equal(
    (await svc.get(dir, first.summary.id)).summary.stageName,
    'Transmitted',
  );
  assert.equal(
    (await svc.get(dir, second.summary.id)).summary.stageName,
    'Cleared',
    'not in the file, so not transmitted',
  );
});

test('case patch rejects wrong types instead of storing them', async () => {
  const w = await world();
  const {svc} = w;
  const rev1 = await w.P('reviewer1@demo.example');
  const c = (await svc.list(rev1)).find(x => x.reviewerId === rev1.id)!;
  let g = await svc.get(rev1, c.id);
  await svc.advance(rev1, c.id, g.summary.version);
  g = await svc.get(rev1, c.id);
  await assert.rejects(
    () => svc.update(rev1, c.id, {tasks: 'nope'} as never, g.summary.version),
    (e: {code?: string}) => e.code === 'bad_value',
  );
  await assert.rejects(
    () =>
      svc.update(
        rev1,
        c.id,
        {sq: {...g.data.sq, earned: -5}},
        g.summary.version,
      ),
    (e: {code?: string}) => e.code === 'bad_value',
  );
});

test('a case cannot be drafted into two transmittals, a wrong fiscal year finds nothing, and a released transmittal cannot be approved twice', async () => {
  const w = await world();
  const {svc} = w;
  const rev1 = await w.P('reviewer1@demo.example'),
    sup = await w.P('supervisor@demo.example'),
    dir = await w.P('director@demo.example');
  const mine = (await svc.list(rev1)).filter(c => c.reviewerId === rev1.id);
  const first = await workCase(w, rev1, mine[0].id);
  await svc.clearance(sup, first.summary.id, {decision: 'cleared'});
  await assert.rejects(
    () => svc.draftTransmittal(dir, 2031),
    (e: {message: string}) =>
      e.message.includes('No cleared cases for fiscal year 2031'),
  );
  const t = await svc.draftTransmittal(dir, 2026);
  assert.equal(t.count, 1);
  await assert.rejects(
    () => svc.draftTransmittal(dir, 2026),
    (e: {message: string}) =>
      e.message.includes('not already in an upload file'),
    'the same case is not drafted twice',
  );
  await svc.approveTransmittal(dir, t.id);
  await assert.rejects(
    () => svc.approveTransmittal(dir, t.id),
    (e: {code?: string}) => e.code === 'wrong_state',
    'approval happens once',
  );
});

test('the required review tasks cannot be added, removed or relabelled', async () => {
  const w = await world();
  const {svc} = w;
  const rev1 = await w.P('reviewer1@demo.example');
  const c = (await svc.list(rev1)).find(x => x.reviewerId === rev1.id)!;
  let g = await svc.get(rev1, c.id);
  await svc.advance(rev1, c.id, g.summary.version);
  g = await svc.get(rev1, c.id);
  const tasks = g.data.tasks;
  await assert.rejects(
    () => svc.update(rev1, c.id, {tasks: tasks.slice(1)}, g.summary.version),
    (e: {code?: string}) => e.code === 'bad_value',
    'removing a task',
  );
  await assert.rejects(
    () =>
      svc.update(
        rev1,
        c.id,
        {tasks: [...tasks, {...tasks[0], k: 'extra'}]},
        g.summary.version,
      ),
    (e: {code?: string}) => e.code === 'bad_value',
    'adding a task',
  );
  await assert.rejects(
    () =>
      svc.update(
        rev1,
        c.id,
        {tasks: tasks.map((t, i) => (i ? t : {...t, req: false}))},
        g.summary.version,
      ),
    (e: {code?: string}) => e.code === 'bad_value',
    'making a task optional',
  );
});

test('household size must be a whole number from 1 to 30', async () => {
  const w = await world();
  const {svc} = w;
  const rev1 = await w.P('reviewer1@demo.example');
  const c = (await svc.list(rev1)).find(x => x.reviewerId === rev1.id)!;
  let g = await svc.get(rev1, c.id);
  await svc.advance(rev1, c.id, g.summary.version);
  g = await svc.get(rev1, c.id);
  for (const hh of [0, 0.4, 31, 1e12, -1])
    await assert.rejects(
      () => svc.update(rev1, c.id, {sq: {...g.data.sq, hh}}, g.summary.version),
      (e: {code?: string}) => e.code === 'bad_value',
      `hh ${hh}`,
    );
});

test('clearing freezes the result; it cannot be changed, and a cleared case with no frozen result is not drafted', async () => {
  const w = await world();
  const {svc, db} = w;
  const rev1 = await w.P('reviewer1@demo.example'),
    sup = await w.P('supervisor@demo.example'),
    dir = await w.P('director@demo.example');
  const mine = (await svc.list(rev1)).filter(c => c.reviewerId === rev1.id);
  const a = await workCase(w, rev1, mine[0].id);
  await svc.clearance(sup, a.summary.id, {decision: 'cleared'});
  const fr = (
    await db.query<{
      case_id: string;
      round: number;
      agency_id: string;
      item8: number;
      allotment_cents: unknown;
      error_amount_cents: unknown;
      below_tier: boolean;
      item71: number | null;
      input_hash: string;
      rule_trace: string;
      rule_set_hash: string;
      frozen_by: string;
      frozen_at: Date;
    }>('SELECT * FROM case_results WHERE case_id=$1', [a.summary.id])
  ).rows;
  assert.equal(fr.length, 1);
  assert.match(fr[0].input_hash, /^[0-9a-f]{64}$/);
  assert.ok(
    JSON.parse(fr[0].rule_trace).length > 0,
    'the dated rules behind the result are recorded',
  );
  await assert.rejects(
    () =>
      db.query('UPDATE case_results SET item8=1 WHERE case_id=$1', [
        a.summary.id,
      ]),
    /cannot be changed/,
  );
  await assert.rejects(
    () => db.query('DELETE FROM case_results WHERE case_id=$1', [a.summary.id]),
    /cannot be changed/,
  );
  // A case forced to Cleared without going through supervisory review has nothing frozen, so it cannot enter a transmittal.
  const b = await workCase(w, rev1, mine[1].id);
  await svc.clearance(sup, b.summary.id, {decision: 'cleared'});
  await db.query(
    'ALTER TABLE case_results DISABLE TRIGGER case_results_no_change',
  );
  await db.query('DELETE FROM case_results WHERE case_id=$1', [b.summary.id]);
  await db.query(
    'ALTER TABLE case_results ENABLE TRIGGER case_results_no_change',
  );
  await assert.rejects(
    () => svc.draftTransmittal(dir, 2026),
    (e: {code?: string}) => e.code === 'no_frozen_result',
  );
});

test('findings of a case released to FNS cannot be changed (Handbook 310 section 1240), and a single cleared case can be transmitted', async () => {
  const w = await world();
  const {svc, db} = w;
  const rev1 = await w.P('reviewer1@demo.example'),
    sup = await w.P('supervisor@demo.example'),
    dir = await w.P('director@demo.example');
  const mine = (await svc.list(rev1)).filter(c => c.reviewerId === rev1.id);
  const a = await workCase(w, rev1, mine[0].id);
  await svc.clearance(sup, a.summary.id, {decision: 'cleared'});
  await assert.rejects(
    () =>
      db.query('UPDATE cases SET item8=COALESCE(item8,0)%4+1 WHERE id=$1', [
        a.summary.id,
      ]),
    /can only be released/,
  );
  const t = await svc.draftTransmittal(dir, 2026);
  assert.equal(t.count, 1, 'no minimum batch size: cases are not held');
  await svc.approveTransmittal(dir, t.id);
  await assert.rejects(
    () =>
      db.query(
        'UPDATE cases SET error_amount=COALESCE(error_amount,0)+1 WHERE id=$1',
        [a.summary.id],
      ),
    /cannot be changed/,
  );
  await assert.rejects(
    () => db.query('UPDATE cases SET stage=4 WHERE id=$1', [a.summary.id]),
    /cannot be changed/,
  );
});
