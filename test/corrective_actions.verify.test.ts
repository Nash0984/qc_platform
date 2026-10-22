// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves corrective action plan rules: an owner before submitting, the allowed status moves, the due-date alerts, and the training gate on closing.
 * @module corrective_actions.verify.test
 * @see X-2.7; X-18.1; X-18.2; X-18.4
 * @remarks
 * Data handled: synthetic test data only (made-up plan titles and users).
 * Access: runs as a policy staff user (ca:write), a second policy staff user for approval, and a QC reviewer owner.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bootWorld} from './support.js';
import {DEMO_PASSWORD} from '../tools/demo/seed.js';
import {CorrectiveActionService} from '../server/domain/corrective_actions.js';
import {AlertService} from '../server/domain/alerts.js';

async function world() {
  const {cfg, db, audit, auth} = await bootWorld();
  const mk = (
    email: string,
    roles: string[],
    supervisorId?: string,
  ): Promise<string> =>
    auth.createUser({
      email,
      name: email,
      password: DEMO_PASSWORD,
      roles,
      office: 'Test Office',
      supervisorId,
      provisionedBy: 'seed',
    });
  const supId = await mk('sup@t.example', ['qc_supervisor']);
  const ownerId = await mk('owner@t.example', ['qc_reviewer'], supId);
  const authorId = await mk('author@t.example', ['policy_staff']);
  const approverId = await mk('approver@t.example', ['policy_staff']);
  const adminId = await mk('admin@t.example', ['system_admin']);
  const P = (id: string) => auth.principalOf(id, 2, new Date());
  return {
    cfg,
    db,
    ca: new CorrectiveActionService(db, cfg, audit),
    alerts: new AlertService(db, cfg, audit),
    supId,
    ownerId,
    author: await P(authorId),
    approver: await P(approverId),
    sup: await P(supId),
    owner: await P(ownerId),
    admin: await P(adminId),
  };
}
const days = (n: number) => new Date(Date.now() + n * 86_400_000);
const ymd = (n: number) => days(n).toISOString().slice(0, 10);

test('X-18.1: a draft plan cannot jump to closed, approved or in progress', async () => {
  const w = await world();
  const {id} = await w.ca.create(w.author, {title: 'Fix income checks'});
  for (const to of ['closed', 'approved', 'in_progress'] as const)
    await assert.rejects(
      w.ca.move(w.author, id, to),
      (e: {status?: number; code?: string; message?: string}) =>
        e.code === 'wrong_state' && e.status === 409,
      `draft -> ${to} must be refused`,
    );
  const row = await w.db.query<{status: string}>(
    'SELECT status FROM corrective_actions WHERE id=$1',
    [id],
  );
  assert.equal(row.rows[0].status, 'draft');
});

test('X-18.1: a plan walks draft, submitted, approved, in progress, closed with an event row per move', async () => {
  const w = await world();
  const {id} = await w.ca.create(w.author, {
    title: 'Fix shelter costs',
    ownerUserId: w.owner.id,
  });
  assert.deepEqual(
    await w.ca.move(w.author, id, 'submitted', undefined, ymd(30)),
    {status: 'submitted'},
  );
  assert.deepEqual(await w.ca.move(w.approver, id, 'approved'), {
    status: 'approved',
  });
  assert.deepEqual(await w.ca.move(w.approver, id, 'in_progress'), {
    status: 'in_progress',
  });
  assert.deepEqual(await w.ca.move(w.approver, id, 'closed'), {
    status: 'closed',
  });
  const h = await w.ca.history(w.author, id);
  assert.deepEqual(
    h.map(e => `${e.from ?? '-'}>${e.to}`),
    [
      '->draft',
      'draft>submitted',
      'submitted>approved',
      'approved>in_progress',
      'in_progress>closed',
    ],
  );
  // A closed plan is final: no way back.
  for (const to of ['draft', 'in_progress', 'withdrawn'] as const)
    await assert.rejects(
      w.ca.move(w.approver, id, to, 'long enough note'),
      (e: {code?: string}) => e.code === 'wrong_state',
    );
});

test('X-18.2: due-soon and overdue alerts reach the owner and supervisor; far-off and closed plans raise none', async () => {
  const w = await world();
  await w.alerts.createRule(w.admin, {
    name: 'Plan due soon',
    trigger: 'plan_due_soon',
    threshold: 7,
    recipients: ['owner', 'supervisor'],
    channels: ['in_app'],
  });
  await w.alerts.createRule(w.admin, {
    name: 'Plan overdue',
    trigger: 'plan_overdue',
    threshold: null,
    recipients: ['owner', 'supervisor'],
    channels: ['in_app'],
  });
  const mkPlan = async (title: string, due: string) => {
    const {id} = await w.ca.create(w.author, {
      title,
      ownerUserId: w.owner.id,
      due,
    });
    return id;
  };
  await mkPlan('Plan near', ymd(5));
  await mkPlan('Plan late', ymd(-3));
  await mkPlan('Plan far', ymd(60));
  const closed = await mkPlan('Plan closed late', ymd(-10));
  await w.db.query(
    "UPDATE corrective_actions SET status='closed' WHERE id=$1",
    [closed],
  );

  const r = await w.alerts.evaluate(new Date());
  assert.equal(r.created, 4, '2 plans x (owner + supervisor)');
  for (const who of [w.owner, w.sup]) {
    const msgs = (await w.alerts.inbox(who)).map(a => a.message).sort();
    assert.deepEqual(msgs, [
      'Corrective action plan "Plan late" is 3 day(s) past its due date.',
      'Corrective action plan "Plan near" is due in 5 day(s).',
    ]);
  }
  assert.equal(
    (
      await w.db.query(
        'SELECT 1 FROM alerts WHERE recipient_id <> $1 AND recipient_id <> $2',
        [w.ownerId, w.supId],
      )
    ).rows.length,
    0,
    'a user who is not the owner or supervisor gets nothing',
  );
  assert.equal(
    (await w.alerts.evaluate(new Date())).created,
    0,
    'a second run adds no repeats',
  );
});

test('X-2.7: a plan cannot be submitted until it names an owner', async () => {
  const w = await world();
  const {id} = await w.ca.create(w.author, {title: 'Fix wage checks'});
  await assert.rejects(
    w.ca.move(w.author, id, 'submitted', undefined, ymd(30)),
    (e: {status?: number; code?: string; message?: string}) =>
      e.code === 'owner_required' && e.status === 400,
  );
  const draft = await w.db.query<{status: string}>(
    'SELECT status FROM corrective_actions WHERE id=$1',
    [id],
  );
  assert.equal(draft.rows[0].status, 'draft');
  // Naming the owner with the move lets the plan go to approval.
  assert.deepEqual(
    await w.ca.move(w.author, id, 'submitted', undefined, ymd(30), 'Dana Ruiz'),
    {status: 'submitted'},
  );
  const plan = (
    (await w.ca.list(w.author)) as {id: string; owner: string}[]
  ).find(p => p.id === id)!;
  assert.equal(plan.owner, 'Dana Ruiz');
});

async function module_(w: Awaited<ReturnType<typeof world>>, code: string) {
  const id = `mod-${code}`;
  await w.db.query(
    "INSERT INTO training_modules (id,agency_id,code,title,created_by,status) VALUES ($1,$2,$3,$4,$5,'published')",
    [id, w.cfg.agencyId, code, 'Income basics', w.supId],
  );
  return id;
}
async function inProgress(
  w: Awaited<ReturnType<typeof world>>,
  trainingModuleId: string,
) {
  const {id} = await w.ca.create(w.author, {
    title: 'Retrain on income',
    ownerUserId: w.owner.id,
    trainingModuleId,
  });
  await w.ca.move(w.author, id, 'submitted', undefined, ymd(30));
  await w.ca.move(w.approver, id, 'approved');
  await w.ca.move(w.approver, id, 'in_progress');
  return id;
}

test('X-18.4: a plan stays open until its owner has passed the module, then closes', async () => {
  const w = await world();
  const mod = await module_(w, 'INC1');
  const id = await inProgress(w, mod);
  const stays = (e: {status?: number; code?: string; message?: string}) =>
    e.code === 'training_required' && e.status === 409;
  await assert.rejects(
    w.ca.move(w.approver, id, 'closed'),
    stays,
    'no completion',
  );
  for (const status of ['in_progress', 'failed'])
    await w.db
      .query(
        'INSERT INTO training_completions (id,agency_id,module_id,user_id,status) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (module_id,user_id) DO UPDATE SET status=$5',
        [`c-${status}`, w.cfg.agencyId, mod, w.ownerId, status],
      )
      .then(() =>
        assert.rejects(w.ca.move(w.approver, id, 'closed'), stays, status),
      );
  assert.equal(
    (
      await w.db.query<{status: string}>(
        'SELECT status FROM corrective_actions WHERE id=$1',
        [id],
      )
    ).rows[0].status,
    'in_progress',
  );
  await w.db.query("UPDATE training_completions SET status='passed'");
  assert.deepEqual(await w.ca.move(w.approver, id, 'closed'), {
    status: 'closed',
  });
});
