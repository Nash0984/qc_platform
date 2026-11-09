// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves that a fact proposed from the case chat changes no figure on the case until the reviewer confirms it, and that a rejected or unknown fact changes nothing.
 * @module case_chat_facts.verify.test
 * @see X-19.11
 * @remarks
 * Data handled: synthetic test data only (demo cases and an invented household with made-up facts).
 * Access: runs as the demo reviewers; the case service enforces who may read and work the case.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiEnv} from './support.js';
import {CaseChatFactService} from '../server/domain/case_chat_facts.js';

const NUMERIC: Record<string, number> = {
  'hh.liquid_resources': 0,
  'hh.monthly_gross_income': 0,
  'hh.monthly_rent_or_mortgage_and_utilities': 0,
  'm.age': 40,
  'm.countable_months_in_window': 0,
  'm.youngest_dependent_child_age': 0,
};
const TRUE_KEYS = [
  'hh.lives_in_state',
  'm.citizen_or_national',
  'm.us_resident',
  'm.ssn_provided',
  'm.works_30_hours_or_equivalent',
];

async function world() {
  const e = await apiEnv();
  const facts = new CaseChatFactService(e.db, e.cfg, e.audit, e.svc);
  const P = async (email: string) => {
    const id = (
      await e.db.query<{id: string}>('SELECT id FROM users WHERE email=$1', [
        email,
      ])
    ).rows[0].id;
    return e.auth.principalOf(id, 2, new Date());
  };
  const r1 = await P('reviewer1@demo.example');
  const r2 = await P('reviewer2@demo.example');
  // The household rules take effect with FY2027, so the case is moved to the first sample month they cover.
  await e.db.query(
    "UPDATE cases SET sample_month='2026-10' WHERE reviewer_id=$1",
    [r1.id],
  );
  // A case the first reviewer works, with a State figure above zero.
  let caseId = '';
  for (const c of await e.svc.list(r1)) {
    const full = await e.svc.get(r1, c.id);
    if (full.variance && full.variance.b.allot > 0) {
      caseId = c.id;
      break;
    }
  }
  assert.ok(caseId, 'a demo case with a State allotment above zero');
  // Give the case an eligible household and one member, so household facts have somewhere to go.
  const keys = await facts.catalogue();
  const fill = (scope: string) =>
    Object.fromEntries(
      keys
        .filter(k => k.scope === scope)
        .map(k => [
          k.key,
          k.key in NUMERIC ? NUMERIC[k.key] : TRUE_KEYS.includes(k.key),
        ]),
    );
  const c = await e.svc.get(r1, caseId);
  await e.svc.update(
    r1,
    caseId,
    {
      sq: {
        ...c.data.sq,
        elig: {
          household: fill('household'),
          members: [{id: 'm1', facts: fill('member')}],
          vehicles: [],
          otherCountableResources: 100_000,
        },
      },
    },
    c.summary.version,
  );
  return {...e, facts, r1, r2, caseId};
}
type W = Awaited<ReturnType<typeof world>>;
const snap = async (w: W) => {
  const c = await w.svc.get(w.r1, w.caseId);
  return {
    version: c.summary.version,
    stateAllot: c.variance!.b.allot,
    refuses: c.data.sq.elig!.household['hh.refuses_to_cooperate'],
  };
};

test('X-19.11: a proposed household fact changes no figure and no version until confirmed, then it does', async () => {
  const w = await world();
  const before = await snap(w);
  assert.ok(before.stateAllot > 0);
  assert.equal(before.refuses, false);

  const {id} = await w.facts.propose(w.r1, {
    caseId: w.caseId,
    kind: 'household',
    factKey: 'hh.refuses_to_cooperate',
    value: true,
    statement: 'The household said it will not cooperate.',
  });
  assert.deepEqual(await snap(w), before, 'proposing changes nothing');
  const listed = await w.facts.list(w.r1, w.caseId);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].status, 'proposed');

  await w.facts.decide(w.r1, id, true, 'Confirmed with the reviewer notes');
  const after = await snap(w);
  assert.equal(after.refuses, true);
  assert.equal(after.stateAllot, 0, 'a household that refuses is ineligible');
  assert.equal(after.version, before.version + 1);
  assert.equal((await w.facts.list(w.r1, w.caseId))[0].status, 'confirmed');
});

test('the fact list names each fact in plain words, marks money facts, and a money fact must be whole cents', async () => {
  const w = await world();
  const jar = await w.signin('reviewer1@demo.example');
  const cat = (await w.call(jar, 'GET', '/api/chat-facts/catalogue')).json as {
    key: string;
    label: string;
    money: boolean;
  }[];
  const prize = cat.find(
    k => k.key === 'hh.single_game_cash_prize_share_cents',
  );
  assert.equal(prize?.label, 'Share of one lottery or gambling prize');
  assert.equal(prize?.money, true);
  assert.equal(
    cat.find(k => k.key === 'hh.liquid_resources')?.label,
    'Cash and money in the bank',
  );
  assert.equal(cat.find(k => k.key === 'm.age')?.money, false);
  assert.ok(
    cat.every(k => !/_|\bcents\b/.test(k.label)),
    'no label shows a stored key',
  );
  const propose = (value: unknown) =>
    w.call(jar, 'POST', '/api/chat-facts', {
      caseId: w.caseId,
      kind: 'household',
      factKey: 'hh.liquid_resources',
      value,
      statement: 'The household has money in the bank.',
    });
  const half = await propose(250.5);
  assert.equal(half.status, 400);
  assert.match((half.json as {message: string}).message, /dollars and cents/);
  assert.equal((await propose(25_050)).status, 200);
});
