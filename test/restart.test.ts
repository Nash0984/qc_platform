// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that the app starts again on a database that already holds data (as every real deployment restarts), including shipped rules with read-online sources.
 * @module restart.test
 * @remarks
 * Data handled: none (rules only).
 * Access: none - test code.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openLocalDb} from '../server/db/client.js';
import {seedRules} from '../server/rules/store.js';
import {bindAgency} from '../server/db/agency.js';
import {syncWorkflowMarks} from '../server/domain/stages.js';
import {loadStateConfig} from '../server/config.js';

test('restart: a database with the shipped rules (including read-online sources) opens again and still refuses bad rule sources', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qcp-'));
  try {
    await checkRestart(dir);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

async function checkRestart(dir: string) {
  const cfg = loadStateConfig();
  let db = await openLocalDb(dir);
  await bindAgency(db, cfg.agencyId, {allowMigrationLogin: true});
  await seedRules(db);
  await syncWorkflowMarks(db, cfg);
  const n = (
    await db.query<{n: number}>('SELECT count(*)::int n FROM rule_records')
  ).rows[0].n;
  assert.ok(n > 100);
  await db.close();
  db = await openLocalDb(dir);
  assert.equal(
    (await db.query<{n: number}>('SELECT count(*)::int n FROM rule_records'))
      .rows[0].n,
    n,
  );
  await assert.rejects(
    db.query(
      "UPDATE rule_records SET record = jsonb_set(record,'{source,governing}','[]'::jsonb) WHERE id=(SELECT id FROM rule_records WHERE tier=0 LIMIT 1)",
    ),
    /governing_check/,
  );
  await db.close();
}
