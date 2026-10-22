// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests of retention for filed policy chat exchanges (X-19.14, S-11): each exchange carries the State's retention date; a held exchange survives the sweep; an expired one is removed and the removal is logged; an open case keeps it; the database refuses any other change or removal; the period is the State's setting with no default.
 * @module policy_chat_retention.test
 * @see X-19.14; S-11
 * @remarks
 * Data handled: synthetic test data only (demo users, made-up questions, demo cases).
 * Access: runs as the demo reviewer and the demo QC director.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiEnv} from './support.js';
import {AgencyConfigSchema, loadStateConfig} from '../server/config.js';
import {PolicyChatService} from '../server/domain/policy_chat/service.js';
import {ChatRecordKeepingService} from '../server/domain/policy_chat/retention.js';

const DAYS = 1100;

async function world(days: number | null = DAYS) {
  const e = await apiEnv(c => {
    c.policyChat = {
      ...c.policyChat!,
      keepDays: days ?? undefined,
    };
  });
  const P = async (email: string) =>
    e.auth.principalOf(
      (
        await e.db.query<{id: string}>('SELECT id FROM users WHERE email=$1', [
          email,
        ])
      ).rows[0].id,
      2,
      new Date(),
    );
  const chat = new PolicyChatService(
    e.db,
    e.cfg,
    e.audit,
    e.svc,
    () => '2026-10-15',
  );
  const keep = new ChatRecordKeepingService(
    e.db,
    e.cfg,
    e.audit,
    () => '2026-10-15',
  );
  const reviewer = await P('reviewer1@demo.example');
  const director = await P('director@demo.example');
  const ask = async (question: string) =>
    (await chat.ask(reviewer, {question})).id;
  /** Moves an exchange's retention date into the past: the one field, with the hold fields, the trigger lets change. */
  const expire = (id: string) =>
    e.db.query(
      "UPDATE policy_chat_exchanges SET keep_until = DATE '2020-01-01' WHERE id=$1",
      [id],
    );
  const exists = async (id: string) =>
    (await e.db.query('SELECT 1 FROM policy_chat_exchanges WHERE id=$1', [id]))
      .rows.length === 1;
  return {e, chat, keep, reviewer, director, ask, expire, exists};
}

test("X-19.14: a filed exchange carries the State's retention date and no hold", async () => {
  const w = await world();
  const id = await w.ask('What is the standard deduction for a household?');
  const row = (
    await w.e.db.query<{until: unknown; hold: boolean}>(
      "SELECT to_char(keep_until,'YYYY-MM-DD') AS until, hold FROM policy_chat_exchanges WHERE id=$1",
      [id],
    )
  ).rows[0];
  const want = new Date(Date.parse('2026-10-15T00:00:00Z') + DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10);
  assert.equal(row.until, want);
  assert.equal(row.hold, false);
});

test('X-19.14: a held exchange survives the retention sweep; an expired one is removed and the removal is logged', async () => {
  const w = await world();
  const held = await w.ask('What is the standard deduction for a household?');
  const gone = await w.ask('How does the excess shelter deduction work?');
  await w.expire(held);
  await w.expire(gone);
  await w.chat.decide(w.reviewer, gone, 'used');
  await w.keep.placeHold(w.director, held, 'Records request from counsel');
  const r = await w.keep.sweep(w.director);
  assert.deepEqual(r.removed, [gone]);
  assert.equal(r.keptOnHold, 1);
  assert.ok(await w.exists(held), 'the held exchange is kept');
  assert.ok(!(await w.exists(gone)), 'the expired exchange is removed');
  const log = (
    await w.e.db.query<{detail: string}>(
      "SELECT detail FROM audit_log WHERE action='policy_chat.retention.sweep' ORDER BY seq DESC LIMIT 1",
    )
  ).rows[0];
  const detail = JSON.parse(log.detail);
  assert.deepEqual(
    detail.removed.map((x: {id: string; keepUntil: string}) => [
      x.id,
      x.keepUntil,
    ]),
    [[gone, '2020-01-01']],
  );
  assert.equal(detail.keptOnHold, 1);
  assert.ok((await w.e.audit.verify()).ok, 'the audit chain still verifies');
  // After the hold is released, the next sweep removes it.
  await w.keep.releaseHold(w.director, held, 'Records request closed');
  assert.deepEqual((await w.keep.sweep(w.director)).removed, [held]);
});

test('S-11: an expired exchange about a case still open is kept', async () => {
  const w = await world();
  const open = (
    await w.e.db.query<{id: string; reviewer_id: string}>(
      "SELECT c.id FROM cases c JOIN users u ON u.id=c.reviewer_id WHERE c.transmitted_at IS NULL AND u.email='reviewer1@demo.example' LIMIT 1",
    )
  ).rows[0];
  assert.ok(open, 'the demo has an open case assigned to the reviewer');
  const id = (
    await w.chat.ask(w.reviewer, {
      question: 'What is the standard deduction for a household?',
      caseId: open.id,
    })
  ).id;
  await w.expire(id);
  const r = await w.keep.sweep(w.director);
  assert.equal(r.removed.includes(id), false);
  assert.equal(r.keptOpen, 1);
  assert.ok(await w.exists(id));
});

test('X-19.14: the database refuses any change but the retention and hold fields, and any removal outside the sweep', async () => {
  const w = await world();
  const id = await w.ask('What is the standard deduction for a household?');
  await assert.rejects(
    w.e.db.query(
      "UPDATE policy_chat_exchanges SET question='changed' WHERE id=$1",
      [id],
    ),
    /cannot be changed/,
  );
  await w.expire(id);
  await assert.rejects(
    w.e.db.query('DELETE FROM policy_chat_exchanges WHERE id=$1', [id]),
    /cannot be changed or removed/,
  );
  await w.keep.placeHold(w.director, id, 'Audit hold for review');
  await assert.rejects(
    w.e.db.transaction(async tx => {
      await tx.query("SELECT set_config('qc.chat_retention_sweep','on',true)");
      await tx.query('DELETE FROM policy_chat_exchanges WHERE id=$1', [id]);
    }),
    /a policy chat exchange on hold cannot be removed/,
  );
});

test('X-19.14: only a records approver sweeps and only a legal-hold holder places a hold', async () => {
  const w = await world();
  const id = await w.ask('What is the standard deduction for a household?');
  await assert.rejects(w.keep.sweep(w.reviewer), /permission/);
  await assert.rejects(
    w.keep.placeHold(w.reviewer, id, 'No right to do this'),
    /permission/,
  );
});

test("X-19.14: the retention period is the State's: no default, a State value is used, a value under 3 years is refused", async () => {
  assert.equal(
    loadStateConfig('training').policyChat?.keepDays,
    undefined,
    'the training State sets no period, so no chat record is ever removed there',
  );
  const w = await world(null);
  const id = await w.ask('What is the standard deduction for a household?');
  const row = (
    await w.e.db.query<{keep_until: unknown}>(
      'SELECT keep_until FROM policy_chat_exchanges WHERE id=$1',
      [id],
    )
  ).rows[0];
  assert.equal(row.keep_until, null);
  assert.deepEqual((await w.keep.sweep(w.director)).removed, []);
  const base = loadStateConfig('demo');
  const ok = AgencyConfigSchema.safeParse({
    ...base,
    policyChat: {...base.policyChat, keepDays: 2555},
  });
  assert.equal(ok.success && ok.data.policyChat?.keepDays, 2555);
  assert.equal(
    AgencyConfigSchema.safeParse({
      ...base,
      policyChat: {...base.policyChat, keepDays: 365},
    }).success,
    false,
  );
});
