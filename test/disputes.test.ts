// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the dispute and arbitration flow: the 20-day window from the day after receipt, late-disposition reductions, one open dispute per case, director-only arbitration requests with step-up, and the arbitrator decision.
 * @module disputes.test
 * @see Handbook 310 s.1421, 1422, 1423
 * @remarks
 * Data handled: synthetic test data only (demo users, fabricated households); nothing real.
 * Access: enforced by the services under test; arbitration request and closing need the director with a fresh multi-factor check.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {q} from '../server/db/client.js';
import {bootWorld, agencyDay} from './support.js';
import {seedDemo} from '../tools/demo/seed.js';
import type {Principal} from '../server/policy/permissions.js';

async function world() {
  const {cfg, db, auth, svc, disputes: ds} = await bootWorld();
  const seeded = await seedDemo(db, cfg, auth, svc, 6);
  const P = async (email: string, fresh = true): Promise<Principal> =>
    auth.principalOf(
      seeded.ids[email],
      2,
      fresh ? new Date() : new Date(Date.now() - 3600_000),
    );
  // one transmitted case, sample month 2025-04, cleared on time (deadline 2025-08-23)
  const [c] = await q<Record<string, unknown>>(
    db,
    'SELECT id FROM cases ORDER BY review_no LIMIT 1',
  );
  await db.query(
    "UPDATE cases SET stage=6, sample_month='2025-04', cleared_at='2025-08-01T12:00:00Z' WHERE id=$1",
    [c.id],
  );
  return {db, ds, P, caseId: c.id as string};
}
const past = (n: number) => agencyDay(-n);

test('opening a dispute computes the 20-day window from the day after receipt', async () => {
  const w = await world();
  const sup = await w.P('supervisor@demo.example');
  const id = await w.ds.open(sup, w.caseId, {
    letterReceived: '2025-10-06',
    finding: 'Region disagrees on wages (element 311)',
  });
  const d = await w.ds.get(sup, id, '2025-10-10');
  assert.equal(d.daysLateDisposition, 0);
  assert.equal(
    d.lastDay,
    '2025-10-27',
    'Oct 26, 2025 is a Sunday, so it runs to Monday',
  );
  assert.equal(d.extendedFrom, '2025-10-26');
  assert.equal(d.daysRemaining, 17);
  assert.equal(d.overdue, false);
  assert.equal((await w.ds.get(sup, id, '2025-10-28')).overdue, true);
});

test('late disposition removes days from the arbitration window', async () => {
  const w = await world();
  const sup = await w.P('supervisor@demo.example');
  const id = await w.ds.open(sup, w.caseId, {
    letterReceived: '2025-10-06',
    finding: 'Region disagrees on shelter',
    disposedOn: '2025-08-25',
  });
  const d = await w.ds.get(sup, id, '2025-10-10');
  assert.equal(d.daysLateDisposition, 2);
  assert.equal(d.lastDay, '2025-10-24');
});

test('informal resolution does not stop the clock; a revised letter starts a new period', async () => {
  const w = await world();
  const sup = await w.P('supervisor@demo.example');
  const id = await w.ds.open(sup, w.caseId, {
    letterReceived: '2025-10-06',
    finding: 'Region disagrees on wages',
  });
  assert.equal((await w.ds.get(sup, id, '2025-10-26')).canStillRequest, true);
  assert.equal(
    (await w.ds.get(sup, id, '2025-10-28')).canStillRequest,
    false,
    'talking to the region did not extend the period',
  );
  await assert.rejects(
    () =>
      w.ds.reviseLetter(sup, id, {
        letterReceived: '2025-10-01',
        finding: 'Older than the one on file',
      }),
    (e: {code?: string}) => e.code === 'not_newer',
  );
  await w.ds.reviseLetter(sup, id, {
    letterReceived: '2025-10-20',
    finding: 'Region revised the amount',
  });
  const d = await w.ds.get(sup, id, '2025-10-28');
  assert.equal(d.lastDay, '2025-11-10', 'Nov 9, 2025 is a Sunday');
  assert.equal(d.canStillRequest, true);
  assert.equal(d.letters.length, 2);
});

test('only an open case that was cleared can be disputed; one open dispute per case; no future letter dates', async () => {
  const w = await world();
  const sup = await w.P('supervisor@demo.example');
  const [other] = await q<{id: string}>(
    w.db,
    'SELECT id FROM cases WHERE stage<5 LIMIT 1',
  );
  await assert.rejects(
    () =>
      w.ds.open(sup, other.id, {
        letterReceived: '2025-10-06',
        finding: 'Region disagrees',
      }),
    (e: {code?: string}) => e.code === 'not_disposed',
  );
  await w.ds.open(sup, w.caseId, {
    letterReceived: '2025-10-06',
    finding: 'Region disagrees',
  });
  await assert.rejects(
    () =>
      w.ds.open(sup, w.caseId, {
        letterReceived: '2025-10-07',
        finding: 'Again',
      }),
    (e: {code?: string}) => e.code === 'already_open',
  );
  const w2 = await world();
  const sup2 = await w2.P('supervisor@demo.example');
  await assert.rejects(
    () =>
      w2.ds.open(sup2, w2.caseId, {
        letterReceived: '2099-01-01',
        finding: 'Future',
      }),
    (e: {code?: string}) => e.code === 'future_date',
  );
});

test('requesting arbitration needs the director, a fresh multi-factor check, a reason, and a timely date', async () => {
  const w = await world();
  const sup = await w.P('supervisor@demo.example');
  const dir = await w.P('director@demo.example');
  const stale = await w.P('director@demo.example', false);
  const received = past(5);
  const id = await w.ds.open(sup, w.caseId, {
    letterReceived: received,
    finding: 'Region disagrees on wages',
    disposedOn: '2025-08-01',
  });
  const body = {
    requestDate: past(1),
    basis: 'email received' as const,
    regionCopiedOn: past(1),
    reason: 'Policy was applied correctly',
  };
  await assert.rejects(
    () => w.ds.requestArbitration(sup, id, body),
    (e: {status?: number}) => e.status === 403,
    'supervisor cannot request',
  );
  await assert.rejects(
    () => w.ds.requestArbitration(stale, id, body),
    (e: {code?: string}) => e.code === 'step_up_required',
  );
  await assert.rejects(
    () => w.ds.requestArbitration(dir, id, {...body, reason: ''}),
    (e: {code?: string}) => e.code === 'text_required',
  );
  await assert.rejects(
    () => w.ds.requestArbitration(dir, id, {...body, requestDate: received}),
    (e: {code?: string}) => e.code === 'late_request',
    'the day of receipt is not in the period',
  );
  await w.ds.requestArbitration(dir, id, body);
  assert.equal((await w.ds.get(dir, id)).status, 'Arbitration requested');
  await assert.rejects(
    () => w.ds.requestArbitration(dir, id, body),
    (e: {code?: string}) => e.code === 'wrong_state',
    'only once',
  );
});

test('a request after the last day is refused', async () => {
  const w = await world();
  const sup = await w.P('supervisor@demo.example');
  const dir = await w.P('director@demo.example');
  const id = await w.ds.open(sup, w.caseId, {
    letterReceived: past(30),
    finding: 'Region disagrees on wages',
    disposedOn: '2025-08-01',
  });
  await assert.rejects(
    () =>
      w.ds.requestArbitration(dir, id, {
        requestDate: past(1),
        basis: 'postmark',
        regionCopiedOn: past(1),
        reason: 'Disagree with finding',
      }),
    (e: {code?: string}) => e.code === 'late_request',
  );
});

test('the arbitrator decision is recorded once, after the request, and the dispute then closes out', async () => {
  const w = await world();
  const sup = await w.P('supervisor@demo.example');
  const dir = await w.P('director@demo.example');
  const id = await w.ds.open(sup, w.caseId, {
    letterReceived: past(5),
    finding: 'Region disagrees',
    disposedOn: '2025-08-01',
  });
  await assert.rejects(
    () =>
      w.ds.recordDecision(dir, id, {
        decision: 'State finding upheld',
        decisionDate: past(0),
        note: 'Too early',
      }),
    (e: {code?: string}) => e.code === 'wrong_state',
  );
  await w.ds.requestArbitration(dir, id, {
    requestDate: past(2),
    basis: 'postmark',
    regionCopiedOn: past(2),
    reason: 'Disagree with finding',
  });
  await assert.rejects(
    () =>
      w.ds.recordDecision(dir, id, {
        decision: 'State finding upheld',
        decisionDate: past(3),
        note: 'Before the request',
      }),
    (e: {code?: string}) => e.code === 'bad_date',
  );
  await assert.rejects(
    () =>
      w.ds.recordDecision(dir, id, {
        decision: 'Coin flip',
        decisionDate: past(0),
        note: 'Not a decision',
      }),
    (e: {code?: string}) => e.code === 'bad_decision',
  );
  await w.ds.recordDecision(dir, id, {
    decision: 'Regional finding upheld',
    decisionDate: past(0),
    note: 'Arbitrator agreed with the region on wages',
  });
  const d = await w.ds.get(dir, id);
  assert.equal(d.status, 'Decided');
  assert.equal(d.decision, 'Regional finding upheld');
  await assert.rejects(
    () =>
      w.ds.recordDecision(dir, id, {
        decision: 'State finding upheld',
        decisionDate: past(0),
        note: 'Change of mind',
      }),
    (e: {code?: string}) => e.code === 'wrong_state',
    'the decision is final',
  );
});

test('closing without arbitration needs the director and a reason; reviewers cannot see disputes', async () => {
  const w = await world();
  const sup = await w.P('supervisor@demo.example');
  const dir = await w.P('director@demo.example');
  const rev = await w.P('reviewer1@demo.example');
  const id = await w.ds.open(sup, w.caseId, {
    letterReceived: past(5),
    finding: 'Region disagrees',
  });
  await assert.rejects(
    () => w.ds.close(sup, id, 'State accepts the finding'),
    (e: {status?: number}) => e.status === 403,
  );
  await assert.rejects(
    () => w.ds.list(rev),
    (e: {status?: number}) => e.status === 403,
  );
  await w.ds.close(dir, id, 'State accepts the regional finding');
  assert.equal((await w.ds.get(dir, id)).status, 'Closed');
  // a closed dispute allows a new one (a later letter)
  await w.ds.open(sup, w.caseId, {
    letterReceived: past(1),
    finding: 'Region issued a new letter',
  });
});

test('the packet checklist follows Handbook s.1421', async () => {
  const w = await world();
  const sup = await w.P('supervisor@demo.example');
  const id = await w.ds.open(sup, w.caseId, {
    letterReceived: past(5),
    finding: 'Region disagrees',
  });
  await w.ds.setPacket(sup, id, {
    '0': true,
    '1': true,
    '8': true,
    '99': true,
  });
  const d = await w.ds.get(sup, id);
  assert.equal(d.packetItems.length, 9);
  assert.equal(
    Object.values(d.packet).filter(Boolean).length,
    3,
    'unknown items are ignored',
  );
});

test('a decision with no choice is refused with the choices, and the supervisor is told which role requests arbitration', async () => {
  const w = await world();
  const sup = await w.P('supervisor@demo.example');
  const dir = await w.P('director@demo.example');
  const id = await w.ds.open(sup, w.caseId, {
    letterReceived: past(5),
    finding: 'Region disagrees',
    disposedOn: '2025-08-01',
  });
  const seen = await w.ds.get(sup, id);
  assert.equal(
    seen.whoRequests,
    w.ds.policy.roleNamesHolding('arbitration:request'),
  );
  assert.ok(seen.whoRequests, 'a demo role holds arbitration:request');
  await w.ds.requestArbitration(dir, id, {
    requestDate: past(2),
    basis: 'postmark',
    regionCopiedOn: past(2),
    reason: 'Disagree with finding',
  });
  await assert.rejects(
    () =>
      w.ds.recordDecision(dir, id, {
        decision: '',
        decisionDate: past(0),
        note: 'No choice made',
      }),
    (e: {code?: string; message: string}) =>
      e.code === 'bad_decision' &&
      e.message.startsWith("Choose the arbitrator's decision"),
  );
});
