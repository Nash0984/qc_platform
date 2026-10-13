// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that rules are seeded into the database once, read back from it, and that a database edit survives a re-seed.
 * @module rules.store.test
 * @remarks
 * Data handled: none (rules only).
 * Access: none - test code.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { q } from '../src/db/client.js';
import { openTestDb } from './support.js';
import { loadRuleSet, readRuleFiles, seedRules } from '../src/rules/store.js';
import { seedRuleSet } from '../src/rules/load.js';

test('rules are seeded into the database once and read back from it', async () => {
  const db = await openTestDb();
  const files = readRuleFiles();
  assert.equal(await seedRules(db), files.length);
  assert.equal(await seedRules(db), 0, 'a second seed adds nothing');
  const [{ n }] = await q<{ n: number }>(db, 'SELECT COUNT(*)::int AS n FROM rule_records');
  assert.equal(n, files.length);
  const fromDb = await loadRuleSet(db);
  assert.deepEqual(fromDb.ids(), seedRuleSet().ids());
  assert.deepEqual(fromDb.all().map((r) => r.id).sort(), files.map((f) => f.rule.id).sort());
});

test('an edit in the database survives a re-seed', async () => {
  const db = await openTestDb();
  await seedRules(db);
  await db.query(`UPDATE rule_records SET status='retired', record = jsonb_set(record,'{status}','"retired"') WHERE id='qc.disposition_days'`);
  await seedRules(db);
  const rs = await loadRuleSet(db);
  assert.throws(() => rs.resolve('qc.disposition_days', { asOf: '2026-10-01' }), /No rule/);
});
