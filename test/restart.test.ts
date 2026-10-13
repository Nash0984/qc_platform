// The app must start again on a database that already holds data (every real deployment restarts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db/client.js';
import { seedRules } from '../src/rules/store.js';
import { syncWorkflowMarks } from '../src/domain/stages.js';
import { loadTenantConfig } from '../src/config.js';

test('restart: a database with the shipped rules (including read-online sources) opens again and still refuses bad rule sources', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qcp-'));
  const cfg = loadTenantConfig();
  let db = await openDb(dir); await seedRules(db); await syncWorkflowMarks(db, cfg);
  const n = (await db.query<any>('SELECT count(*)::int n FROM rule_records')).rows[0].n; assert.ok(n > 100);
  await db.close();
  db = await openDb(dir);
  assert.equal((await db.query<any>('SELECT count(*)::int n FROM rule_records')).rows[0].n, n);
  await assert.rejects(db.query(`UPDATE rule_records SET record = jsonb_set(record,'{source,governing}','[]'::jsonb) WHERE id=(SELECT id FROM rule_records WHERE tier=0 LIMIT 1)`), /governing_check/);
  await db.close();
});
