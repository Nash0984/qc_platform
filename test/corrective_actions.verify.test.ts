// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves corrective action plan rules: an owner before submitting, the allowed status moves, the due-date alerts, and the training gate on closing. Also proves the 7 CFR 275.16(b) trigger test: thresholds read from the qc.cap.* records, met at and above, unavailable for missing figures, active and negative samples apart, items 3 and 5 left to a person, and a jurisdiction override.
 * @module corrective_actions.verify.test
 * @see X-2.7; X-18.1; X-18.2; X-18.4; 7 CFR 275.16(b)
 * @remarks
 * Data handled: synthetic test data only (made-up plan titles and users).
 * Access: runs as a policy staff user (ca:write), a second policy staff user for approval, and a QC reviewer owner.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bootWorld, agencyDay} from './support.js';
import {DEMO_PASSWORD} from '../tools/demo/seed.js';
import {
  CorrectiveActionService,
  correctiveActionTriggers,
  type TriggerResult,
} from '../server/domain/corrective_actions.js';
import {QcRules} from '../server/domain/qc_rules.js';
import {seedRuleSet} from '../server/rules/load.js';
import {RuleSet} from '../server/rules/ruleset.js';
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
const ymd = (n: number) => agencyDay(n);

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

// ---- 7 CFR 275.16(b) corrective action triggers. Thresholds are read from the qc.cap.* rule records, never typed here. ----
const MONTH = '2026-10';
const RULES = seedRuleSet();
const QC = new QcRules(RULES);
const IDS = {
  pay: 'qc.cap.payment_error_trigger_pct',
  neg: 'qc.cap.negative_error_trigger_pct',
  nc: 'qc.cap.not_complete_trigger_pct',
};
const recordValue = (id: string, rules = RULES, jurisdiction?: string) =>
  rules.resolve(id, {rulesInForceOn: `${MONTH}-01`, jurisdiction}).rule
    .value as number;
const T = {
  pay: recordValue(IDS.pay),
  neg: recordValue(IDS.neg),
  nc: recordValue(IDS.nc),
};
/** A sample of 1,000 cases holding the given whole-number share coded "not complete", plus `extra` cases. */
const SAMPLED = 1000;
const sample = (pct: number, extra = 0) => ({
  sampled: SAMPLED,
  notComplete: (pct * SAMPLED) / 100 + extra,
});
const run = (input: Parameters<typeof correctiveActionTriggers>[2]) =>
  correctiveActionTriggers(QC, MONTH, input);
const byItem = (r: TriggerResult[]) =>
  Object.fromEntries(r.map(x => [x.item, x])) as Record<
    TriggerResult['item'],
    TriggerResult
  >;
const STEP = 0.01;

test('275.16(b)(1),(2): each rate meets its trigger at the threshold and above, and not below', () => {
  for (const [key, item, th] of [
    ['paymentErrorRatePct', '1', T.pay],
    ['negativeErrorRatePct', '2', T.neg],
  ] as const) {
    const at = (v: number) => byItem(run({[key]: v}))[item];
    assert.equal(at(th).status, 'met', `${item} at`);
    assert.equal(at(th + STEP).status, 'met', `${item} above`);
    assert.equal(at(th - STEP).status, 'not_met', `${item} below`);
    const r = at(th);
    assert.equal(r.threshold, th);
    assert.equal(r.value, th);
    assert.equal(r.ruleId, item === '1' ? IDS.pay : IDS.neg);
    assert.match(r.citation, new RegExp(`275\\.16\\(b\\)\\(${item}\\)`));
    assert.equal(r.jurisdiction, 'US');
  }
});

test('275.16(b)(4): the not-complete share meets its trigger at the threshold and above, and not below', () => {
  for (const [extra, want] of [
    [0, 'met'],
    [1, 'met'],
    [-1, 'not_met'],
  ] as const) {
    const r = byItem(
      run({active: sample(T.nc, extra), negative: sample(T.nc, extra)}),
    );
    assert.equal(r['4_active'].status, want, `active ${extra}`);
    assert.equal(r['4_negative'].status, want, `negative ${extra}`);
  }
  const r = byItem(run({active: sample(T.nc)}))['4_active'];
  assert.equal(r.value, T.nc);
  assert.equal(r.threshold, T.nc);
  assert.equal(r.ruleId, IDS.nc);
});

test('275.16(b)(4): the active and negative samples are tested separately', () => {
  const r = byItem(run({active: sample(T.nc), negative: sample(T.nc, -1)}));
  assert.equal(r['4_active'].status, 'met');
  assert.equal(r['4_negative'].status, 'not_met');
  const flip = byItem(run({active: sample(T.nc, -1), negative: sample(T.nc)}));
  assert.equal(flip['4_active'].status, 'not_met');
  assert.equal(flip['4_negative'].status, 'met');
});

test('275.16(b): a missing figure or a zero-case sample gives unavailable, never not met', () => {
  for (const r of run({}).filter(x => x.status !== 'needs_person'))
    assert.equal(r.status, 'unavailable', r.item);
  const r = byItem(
    run({
      paymentErrorRatePct: null,
      negativeErrorRatePct: Number.NaN,
      active: {sampled: 0, notComplete: 0},
      negative: null,
    }),
  );
  for (const item of ['1', '2', '4_active', '4_negative'] as const) {
    assert.equal(r[item].status, 'unavailable', item);
    assert.equal(r[item].value, null, item);
  }
});

test('275.16(b)(3),(5): outside reviews and agency practices always need a person to check', () => {
  for (const input of [
    {},
    {
      paymentErrorRatePct: T.pay,
      negativeErrorRatePct: T.neg,
      active: sample(T.nc),
      negative: sample(T.nc),
    },
  ]) {
    const r = byItem(run(input));
    for (const item of ['3', '5'] as const) {
      assert.equal(r[item].status, 'needs_person', item);
      assert.equal(r[item].ruleId, null);
      assert.equal(r[item].threshold, null);
    }
  }
});

test('275.16(b): a jurisdiction record overrides the federal threshold and the result names it', () => {
  const fed = RULES.resolve(IDS.pay, {rulesInForceOn: `${MONTH}-01`}).rule;
  const rules = new RuleSet(RULES.all());
  rules.add({...fed, jurisdiction: 'MD', value: T.pay - 1});
  const md = new QcRules(rules, 'MD');
  const th = recordValue(IDS.pay, rules, 'MD');
  assert.notEqual(th, T.pay);
  const r = byItem(
    correctiveActionTriggers(md, MONTH, {paymentErrorRatePct: th}),
  );
  assert.equal(r['1'].status, 'met');
  assert.equal(r['1'].threshold, th);
  assert.equal(r['1'].jurisdiction, 'MD');
  assert.equal(
    byItem(correctiveActionTriggers(md, MONTH, {}))['2'].jurisdiction,
    'US',
  );
});
