// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies source rule files stay separate from agency database records.
 * @module rules.store.test
 * @remarks
 * Data handled: policy source files and an empty disposable database.
 * Access: none - test code.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {q} from '../server/db/client.js';
import {openTestDb} from './support.js';
import {
  loadJurisdictionTree,
  loadRuleSet,
  readRuleFiles,
} from '../server/rules/store.js';
import {readJurisdictionFile} from '../server/rules/jurisdictions.js';
import {ruleSetFromSourceFiles} from '../server/rules/load.js';

test('source rules are readable without writing agency database records', async () => {
  const db = await openTestDb();
  const files = readRuleFiles();
  const sourceRules = ruleSetFromSourceFiles();
  assert.ok(files.length > 0);
  assert.deepEqual(
    sourceRules
      .all()
      .map(r => r.id)
      .sort(),
    files.map(f => f.rule.id).sort(),
  );
  const sourceJurisdictions = readJurisdictionFile();
  assert.ok(sourceJurisdictions.length > 0);
  assert.deepEqual((await loadRuleSet(db)).ids(), []);
  assert.deepEqual((await loadJurisdictionTree(db)).all(), []);
  assert.equal(
    (
      await q<{n: number}>(
        db,
        'SELECT COUNT(*)::int AS n FROM rule_records',
      )
    )[0].n,
    0,
  );
  assert.equal(
    (
      await q<{n: number}>(
        db,
        'SELECT COUNT(*)::int AS n FROM jurisdictions',
      )
    )[0].n,
    0,
  );
});
