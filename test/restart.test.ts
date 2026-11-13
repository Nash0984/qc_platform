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
import {readRuleFiles, seedRules} from '../server/rules/store.js';
import {bindAgency} from '../server/db/agency.js';
import {syncWorkflowMarks} from '../server/domain/stages.js';
import {loadStateConfig} from '../server/config.js';

test('restart: repeated starts keep seeded rules stable and preserve unrelated rules', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qcp-'));
  try {
    await checkRestart(dir);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

async function checkRestart(dir: string) {
  const cfg = loadStateConfig();
  const expectedSeededCount = readRuleFiles().length;
  let unrelatedBefore: unknown;

  for (let start = 0; start < 3; start += 1) {
    const db = await openLocalDb(dir);
    try {
      await bindAgency(db, cfg.agencyId, {allowMigrationLogin: true});
      assert.equal(
        await seedRules(db),
        start === 0 ? expectedSeededCount : 0,
        'only the first start inserts shipped rules',
      );
      await syncWorkflowMarks(db, cfg);

      const counts = (
        await db.query<{seeded: number; total: number}>(
          `SELECT count(*) FILTER (WHERE seeded_from IS NOT NULL)::int AS seeded,
                  count(*)::int AS total
           FROM rule_records`,
        )
      ).rows[0];
      assert.equal(counts.seeded, expectedSeededCount);
      assert.equal(
        counts.total,
        expectedSeededCount + (start === 0 ? 0 : 1),
      );

      if (start === 0) {
        // Add an application-owned rule that is not part of the shipped seed.
        await db.query(
          `INSERT INTO rule_records
             (rule_key,id,jurisdiction,program,kind,status,tier,effective_from,effective_to,record)
           SELECT 'test.startup.unrelated|' || jurisdiction || '|' || effective_from,
                  'test.startup.unrelated', jurisdiction, program, kind, status, tier,
                  effective_from, effective_to,
                  jsonb_set(record, '{id}', '"test.startup.unrelated"'::jsonb)
           FROM rule_records
           WHERE tier > 1
           ORDER BY rule_key
           LIMIT 1`,
        );
        unrelatedBefore = (
          await db.query(
            "SELECT to_jsonb(r) AS row FROM rule_records r WHERE id='test.startup.unrelated'",
          )
        ).rows;
      } else {
        const unrelatedAfter = (
          await db.query(
            "SELECT to_jsonb(r) AS row FROM rule_records r WHERE id='test.startup.unrelated'",
          )
        ).rows;
        assert.deepEqual(
          unrelatedAfter,
          unrelatedBefore,
          're-seeding leaves an application-owned rule unchanged',
        );
      }

      if (start === 2) {
        await assert.rejects(
          db.query(
            "UPDATE rule_records SET record = jsonb_set(record,'{source,governing}','[]'::jsonb) WHERE id=(SELECT id FROM rule_records WHERE tier=0 LIMIT 1)",
          ),
          /governing_check/,
        );
      }
    } finally {
      await db.close();
    }
  }
}
