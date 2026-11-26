// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Application tests for Delaware's case assignment and stage tracking: active/negative must be stated, supervisor reassignment needs a reason, and stage skips are recorded. Each test runs a supervisor's real job on a fresh database.
 * @module delaware.assignment.test
 * @see DE-1.1, 1.3, 1.5; DE-2.4, 2.5
 * @remarks
 * Data handled: isolated test accounts and fabricated households only.
 * Access: enforced by the application under test; the tests run as supervisor and reviewer roles.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiEnv} from './support.js';
import {createCaseEligibilityScenario} from './case_eligibility_scenario.js';
import type {Principal} from '../server/policy/permissions.js';

async function world() {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e);
  const P = (role: 'supervisor' | 'reviewerOne' | 'reviewerTwo') =>
    e.auth.principalOf(scenario.ids[role], 2, new Date());
  const adapter = await e.auth.principalOf(scenario.adapterId);
  let n = 0;
  const newCase = (
    over: Partial<Parameters<typeof e.svc.intake>[1]> = {},
  ) => {
    const input: Parameters<typeof e.svc.intake>[1] = {
      reviewNo: String(300000 + ++n),
      caseNumber: `TST-${100000 + n}`,
      type: 'Active',
      sampleMonth: '2026-10',
      office: 'Test County',
      face: {
        head: `Test household ${n}`,
        hh: 1,
        program: 'SNAP',
        participation: 'Participating',
        address: `${100 + n} Test Avenue, Test City`,
      },
      ew: {
        hh: 1,
        ed: false,
        cat: false,
        earned: 0,
        unearned: 0,
        medical: 0,
        depcare: 0,
        child: 0,
        rent: 0,
        util: 0,
        homeless: false,
      },
      authorized: {cents: 0},
    };
    Object.assign(input, over);
    return e.svc.intake(adapter, input);
  };
  return {svc: e.svc, P, newCase, db: e.db};
}
const reject = (p: Promise<unknown>, re: RegExp) =>
  assert.rejects(p, (e: {code?: string; message?: string}) =>
    re.test(String(e?.message) + String(e?.code)),
  );

test('a sampled case must say whether it is Active or Negative; neither is guessed', async () => {
  const w = await world();
  await reject(w.newCase({type: undefined}), /type/i);
  const a = await w.newCase({type: 'Active'}),
    n = await w.newCase({type: 'Negative'});
  const sup = await w.P('supervisor');
  const types = (await w.svc.list(sup))
    .filter(c => c.id === a || c.id === n)
    .map(c => c.type);
  assert.deepEqual(types.sort(), ['Active', 'Negative']);
});

test('a supervisor reassigns a case: a reason is required, the old reviewer loses sight of it, and the history keeps both reviewers', async () => {
  const w = await world();
  const sup = await w.P('supervisor'),
    r1 = await w.P('reviewerOne'),
    r2 = await w.P('reviewerTwo');
  const id = await w.newCase({type: 'Active'});
  await w.svc.assign(sup, id, r1.id);
  assert.ok(
    (await w.svc.get(r1, id)).summary,
    'the assigned reviewer sees the case',
  );
  await assert.rejects(w.svc.get(r2, id), 'an unrelated reviewer does not');
  await reject(w.svc.assign(sup, id, r2.id), /why|reason/i);
  await w.svc.assign(sup, id, r2.id, 'Workload: r1 is out until Monday');
  assert.ok((await w.svc.get(r2, id)).summary, 'the new reviewer sees it');
  await assert.rejects(
    w.svc.get(r1, id),
    'the previous reviewer no longer does',
  );
  const ev = (await w.svc.events(sup, id)).filter(e => e.kind === 'assignment');
  assert.equal(ev.length, 2);
  assert.deepEqual(
    ev.map(e => [e.from, e.to]),
    [
      [null, 'Test Reviewer One'],
      ['Test Reviewer One', 'Test Reviewer Two'],
    ],
  );
  assert.match(ev[1].reason!, /out until Monday/);
  assert.equal(ev[1].byName, 'Test Supervisor');
});

test('skipping a stage: reviewers cannot; a supervisor needs a reason; the move is recorded as a skip', async () => {
  const w = await world();
  const sup = await w.P('supervisor'),
    r1 = await w.P('reviewerOne');
  const id = await w.newCase({type: 'Active'});
  await w.svc.assign(sup, id, r1.id);
  let g = await w.svc.get(sup, id);
  await assert.rejects(
    w.svc.moveStage(r1, id, 3, 'I want to skip ahead', g.summary.version),
    'a reviewer cannot move a case between stages',
  );
  await reject(w.svc.moveStage(sup, id, 3, '', g.summary.version), /reason/i);
  await w.svc.moveStage(
    sup,
    id,
    3,
    'Field work done on paper before intake',
    g.summary.version,
  );
  g = await w.svc.get(sup, id);
  assert.equal(g.summary.stage, 3);
  const last = (await w.svc.events(sup, id))
    .filter(e => e.kind === 'stage')
    .pop()!;
  assert.equal(last.how, 'skip');
  assert.match(last.reason!, /paper/);
  await assert.rejects(
    w.svc.moveStage(sup, id, 5, 'Straight to cleared', g.summary.version),
    'supervisory review cannot be skipped',
  );
});
