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
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { q } from '../src/db/client.js';
import { Audit } from '../src/audit/chain.js';
import { openTestDb } from './support.js';

test('two writers appending at once make one intact chain with every entry kept', async () => {
  const db = await openTestDb();
  const a = new Audit(db, 'chain-test'), b = new Audit(db, 'chain-test'); // two instances stand in for two servers
  await Promise.all(Array.from({ length: 40 }, (_, i) => (i % 2 ? a : b).append({ action: 'probe', outcome: 'success', detail: { i } })));
  const rows = await q<{ prev_hash: string }>(db, `SELECT prev_hash FROM audit_log WHERE tenant_id='chain-test'`);
  assert.equal(rows.length, 40, 'no entry was lost');
  assert.equal(new Set(rows.map((r) => r.prev_hash)).size, 40, 'no two entries extend the same previous entry');
  assert.deepEqual(await a.verify(), { ok: true, checked: 40 });
});
test('a different State on the same database has its own chain', async () => {
  const db = await openTestDb();
  const x = new Audit(db, 'one'), y = new Audit(db, 'two');
  await Promise.all([x.append({ action: 'probe', outcome: 'success' }), y.append({ action: 'probe', outcome: 'success' }), x.append({ action: 'probe', outcome: 'success' })]);
  assert.equal((await x.verify()).ok, true); assert.equal((await y.verify()).ok, true);
});
