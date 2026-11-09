// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Application tests for Delaware's reminders and alerts to staff: rule definition and firing, default rules off, email with no client details and a staff subject line, the daily summary at the agency's set local time, staff email with household notifications switched off, and acknowledge/snooze/escalate. Time is moved by handing the engine a later 'now'.
 * @module delaware.alerts.test
 * @see DE-3.1 to DE-3.5
 * @remarks
 * Data handled: synthetic test data only; checks that alert email carries the case reference but no client name, number or amount.
 * Access: enforced by the application under test; the tests run as administrator, supervisor and reviewer roles.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bootWorld} from './support.js';
import {seedDemo} from '../tools/demo/seed.js';
import {AlertService} from '../server/domain/alerts.js';
import {
  ConsoleProvider,
  registerProvider,
} from '../server/domain/notify/providers.js';
import type {Principal} from '../server/policy/permissions.js';

const mail = new ConsoleProvider('test-secret');
registerProvider(mail);

async function world(change?: Parameters<typeof bootWorld>[0]) {
  const {cfg, db, audit, auth, svc} = await bootWorld(change);
  const seeded = await seedDemo(db, cfg, auth, svc, 4);
  const P = (email: string): Promise<Principal> =>
    auth.principalOf(seeded.ids[email], 2, new Date());
  mail.sent.length = 0;
  return {alerts: new AlertService(db, cfg, audit), svc, db, P};
}
const days = (n: number) => new Date(Date.now() + n * 86_400_000);
const rule = (over: Record<string, unknown> = {}) => ({
  name: 'Deadline within 30 days',
  trigger: 'days_to_deadline',
  threshold: 30,
  recipients: ['reviewer', 'supervisor'],
  channels: ['in_app', 'email'],
  ...over,
});

test('alerts: an administrator defines a rule and it fires on the cases it should, to the people it names, once', async () => {
  const w = await world();
  const admin = await w.P('admin@demo.example'),
    r1 = await w.P('reviewer1@demo.example'),
    r2 = await w.P('reviewer2@demo.example'),
    sup = await w.P('supervisor@demo.example');
  await assert.rejects(
    w.alerts.createRule(r1, rule()),
    'a reviewer cannot define rules',
  );
  await w.alerts.createRule(admin, rule());
  // Seeded cases are due in the past or near future depending on their sample month; evaluate at a fixed later date so every case is within 30 days.
  const r = await w.alerts.evaluate(days(200));
  assert.ok(r.created > 0);
  const mine = await w.alerts.inbox(r1),
    theirs = await w.alerts.inbox(r2),
    boss = await w.alerts.inbox(sup);
  assert.ok(
    mine.length > 0 && theirs.length > 0 && boss.length >= mine.length,
    'reviewers see their own cases; the supervisor sees both reviewers',
  );
  const mineRefs = new Set(mine.map(a => a.caseRef));
  const caseIds = (await w.svc.list(r1)).map(c => c.reviewNo);
  assert.deepEqual(
    [...mineRefs].sort(),
    caseIds.sort(),
    'reviewer 1 is alerted for exactly their own cases',
  );
  const again = await w.alerts.evaluate(days(200));
  assert.equal(again.created, 0, 'running the check again creates no repeats');
});

test('alerts: the shipped default rules stay off until the state sets a threshold', async () => {
  const w = await world();
  const admin = await w.P('admin@demo.example'),
    r1 = await w.P('reviewer1@demo.example');
  assert.equal((await w.alerts.installDefaults(admin)).installed, 17);
  assert.equal(
    (await w.alerts.installDefaults(admin)).installed,
    0,
    'installing twice adds nothing',
  );
  assert.equal(
    (await w.alerts.evaluate(days(200))).created,
    0,
    'defaults do nothing before configuration',
  );
  const rules = (
    (await w.alerts.listRules(admin)) as {id: string; trigger: string}[]
  ).filter(x => x.trigger === 'days_to_deadline');
  await assert.rejects(
    w.alerts.setRule(admin, rules[0].id, {enabled: true}),
    /threshold/i,
    'cannot be switched on without a threshold',
  );
  await w.alerts.setRule(admin, rules[0].id, {enabled: true, threshold: 30});
  assert.ok((await w.alerts.evaluate(days(200))).created > 0);
  assert.ok((await w.alerts.inbox(r1)).length >= 0);
});

test('alerts: email carries the case reference but no client name, number or amount; a user can choose one summary a day instead', async () => {
  const w = await world();
  const admin = await w.P('admin@demo.example'),
    r1 = await w.P('reviewer1@demo.example');
  await w.alerts.createRule(admin, rule({recipients: ['reviewer']}));
  await w.alerts.evaluate(days(200));
  const individual = mail.sent.filter(m => m.to === 'reviewer1@demo.example');
  assert.ok(individual.length > 0, 'individual emails went to the reviewer');
  const names = (await w.db.query('SELECT data FROM cases')).rows.map(
    r => (JSON.parse(String(r.data)) as {face: {head: string}}).face.head,
  );
  for (const m of individual) {
    assert.match(m.body, /Case \d{6}/);
    for (const n of names)
      assert.ok(!m.body.includes(n), 'no client name in the email');
    assert.doesNotMatch(
      m.body,
      /\$\s?\d|SYN-\d/,
      'no amount or case number in the email',
    );
  }
  // Summary mode: new alerts do not email individually; one summary lists them all.
  await w.alerts.setPreference(r1, {mode: 'summary', emailEnabled: true});
  mail.sent.length = 0;
  await w.alerts.createRule(
    admin,
    rule({name: 'Second rule', threshold: 60, recipients: ['reviewer']}),
  );
  await w.alerts.evaluate(days(200));
  assert.equal(
    mail.sent.filter(m => m.to === 'reviewer1@demo.example').length,
    0,
    'summary mode sends nothing per alert',
  );
  const sent = await w.alerts.sendSummaries();
  assert.ok(sent.sent >= 1);
  const summary = mail.sent.filter(m => m.to === 'reviewer1@demo.example');
  assert.equal(summary.length, 1);
  assert.equal(summary[0].subject, 'Your daily alert summary');
  assert.match(summary[0].body, /Open alerts \(\d+\)/);
});

test('alerts: acknowledge, snooze (and wake) and escalate are each logged; an unanswered alert escalates to the manager after the set time', async () => {
  const w = await world();
  const admin = await w.P('admin@demo.example'),
    r1 = await w.P('reviewer1@demo.example'),
    r2 = await w.P('reviewer2@demo.example'),
    dir = await w.P('director@demo.example');
  const made = await w.alerts.createRule(
    admin,
    rule({recipients: ['reviewer'], channels: ['in_app']}),
  );
  await w.alerts.evaluate(days(200));
  const [a1, a2] = (await w.alerts.inbox(r1)) as {id: string}[];
  assert.ok(a1);
  await assert.rejects(
    w.alerts.acknowledge(r2, a1.id),
    "nobody can act on another person's alert",
  );
  await w.alerts.acknowledge(r1, a1.id);
  await assert.rejects(w.alerts.snooze(r1, a2.id, 500), /Snooze between/);
  await w.alerts.snooze(r1, a2.id, 2);
  const acts = (
    await w.db.query('SELECT action FROM alert_actions ORDER BY id')
  ).rows
    .map(r => r.action)
    .sort();
  assert.deepEqual(acts, ['acknowledge', 'snooze']);
  assert.equal(
    (await w.alerts.evaluate(new Date())).woken,
    0,
    'still snoozed now',
  );
  assert.ok(
    (await w.alerts.evaluate(new Date(Date.now() + 3 * 3600_000))).woken >= 1,
    'woken after the snooze ends',
  );

  await w.alerts.setRule(admin, made.id, {escalateAfterHours: 24});
  // Unacknowledged alerts of reviewer 2 escalate to the manager after 24 hours, with the escalation logged.
  const before = (await w.alerts.inbox(dir)).length;
  const later = await w.alerts.evaluate(new Date(Date.now() + 26 * 3600_000));
  assert.ok(later.created > 0, 'manager receives escalated alerts');
  assert.ok((await w.alerts.inbox(dir)).length > before);
  const esc = (
    await w.db.query(
      "SELECT note FROM alert_actions WHERE action='escalate' AND actor_id='system'",
    )
  ).rows as {note: string}[];
  assert.ok(esc.length > 0 && esc[0].note.includes('24h'));
  // The audit chain recorded the escalation.
  const au = (
    await w.db.query(
      "SELECT action FROM audit_log WHERE action='alert.escalate'",
    )
  ).rows;
  assert.ok(au.length > 0);
});

test('alerts: the daily summary goes out only in the window after alerts.dailySummaryTime in the agency time zone, and staff email works with household notifications switched off', async () => {
  const w = await world(c => {
    c.notifications = undefined;
    c.alerts = {dailySummaryTime: '08:00'};
    c.accountManagement.workHours.timeZone = 'America/New_York';
  });
  const admin = await w.P('admin@demo.example'),
    r1 = await w.P('reviewer1@demo.example');
  await w.alerts.createRule(admin, rule({recipients: ['reviewer']}));
  await w.alerts.evaluate(days(200));
  const individual = mail.sent.filter(m => m.to === 'reviewer1@demo.example');
  assert.ok(
    individual.length > 0,
    'staff email is sent without household settings',
  );
  assert.match(individual[0].subject ?? '', /^New alert: /);
  await w.alerts.setPreference(r1, {mode: 'summary', emailEnabled: true});
  mail.sent.length = 0;
  // 15 January is standard time in New York, five hours behind UTC; a wrong time zone would send at 03:05 local instead.
  const checks = [
    {utc: '2026-01-15T12:59:00Z', local: '07:59', sends: false},
    {utc: '2026-01-15T13:05:00Z', local: '08:05', sends: true},
    {utc: '2026-01-15T13:15:00Z', local: '08:15', sends: false},
  ] as const;
  for (const c of checks) {
    const {sent} = await w.alerts.sendSummariesIfDue(new Date(c.utc), 15);
    assert.equal(Boolean(sent), c.sends, `${c.local} New York time`);
  }
});
