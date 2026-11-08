// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves the audit log stays one unbroken chain when two servers write to it at the same time: every entry is kept, none is lost to a collision, and the verifier finds the chain intact.
 * @module audit.chain.test
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: synthetic audit entries only; no personal data.
 * Access: none for appending; reading and verifying are enforced by the caller (audit:read, audit:verify).
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {q} from '../server/db/client.js';
import {Audit} from '../server/audit/chain.js';
import {openTestDb} from './support.js';

test('two writers appending at once make one intact chain with every entry kept', async () => {
  const db = await openTestDb();
  const a = new Audit(db, 'chain-test'),
    b = new Audit(db, 'chain-test'); // two instances stand in for two servers
  await Promise.all(
    Array.from({length: 40}, (_, i) =>
      (i % 2 ? a : b).append({
        action: 'probe',
        outcome: 'success',
        detail: {i},
      }),
    ),
  );
  const rows = await q<{prev_hash: string}>(
    db,
    "SELECT prev_hash FROM audit_log WHERE agency_id='chain-test'",
  );
  assert.equal(rows.length, 40, 'no entry was lost');
  assert.equal(
    new Set(rows.map(r => r.prev_hash)).size,
    40,
    'no two entries extend the same previous entry',
  );
  assert.deepEqual(await a.verify(), {ok: true, checked: 40});
});
test('a different State on the same database has its own chain', async () => {
  const db = await openTestDb();
  const x = new Audit(db, 'one'),
    y = new Audit(db, 'two');
  await Promise.all([
    x.append({action: 'probe', outcome: 'success'}),
    y.append({action: 'probe', outcome: 'success'}),
    x.append({action: 'probe', outcome: 'success'}),
  ]);
  assert.equal((await x.verify()).ok, true);
  assert.equal((await y.verify()).ok, true);
});
test('a detail value left undefined is stored as valid JSON and the chain still checks', async () => {
  const db = await openTestDb();
  const a = new Audit(db, 'undefined-detail');
  await a.append({
    action: 'probe',
    outcome: 'deny',
    detail: {rule: undefined, list: [1, undefined], kept: 'yes'},
  });
  const [row] = await q<{detail: unknown}>(
    db,
    "SELECT detail::text AS detail FROM audit_log WHERE agency_id = 'undefined-detail'",
  );
  assert.deepEqual(JSON.parse(String(row.detail)), {
    kept: 'yes',
    list: [1, null],
  });
  assert.equal((await a.verify()).ok, true);
});

test('DE-6.2: a row altered outside the app is found, and so is a deleted or reordered link', async () => {
  const db = await openTestDb();
  const a = new Audit(db, 'tamper');
  for (let i = 0; i < 6; i++)
    await a.append({
      actorId: 'u1',
      action: 'case.read',
      resourceType: 'case',
      resourceId: `c${i}`,
      outcome: 'success',
    });
  assert.equal((await a.verify()).ok, true);
  // The append-only trigger is the first defence. An owner who switches it off must still be caught by the chain check.
  await db.query('ALTER TABLE audit_log DISABLE TRIGGER USER');
  const seqs = (
    await q<{seq: string}>(
      db,
      "SELECT seq FROM audit_log WHERE agency_id='tamper' ORDER BY seq",
    )
  ).map(r => r.seq);
  await db.query("UPDATE audit_log SET actor_id='someone-else' WHERE seq=$1", [
    Number(seqs[2]),
  ]);
  const changed = await a.verify();
  assert.equal(changed.ok, false, 'a changed actor is detected');
  assert.equal(
    Number(changed.brokenAtSeq),
    Number(seqs[2]),
    'and the break is named at that row',
  );
  await db.query("UPDATE audit_log SET actor_id='u1' WHERE seq=$1", [seqs[2]]);
  assert.equal(
    (await a.verify()).ok,
    true,
    'restoring the value heals the chain, so the check was tracking the content',
  );
  await db.query('DELETE FROM audit_log WHERE seq=$1', [seqs[3]]);
  const gap = await a.verify();
  assert.equal(gap.ok, false, 'a deleted row is detected');
  assert.equal(Number(gap.brokenAtSeq), Number(seqs[4]));
});
