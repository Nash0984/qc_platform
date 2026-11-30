// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shared checks for the sample data reset tests on the embedded database and on the throwaway Postgres server: which recorded rows differ from the rows now in the tables, for every table the reset restores, and the refusals every environment must show.
 * @module sample_reset_support
 * @see docs/TRAINING_ENVIRONMENT.md
 * @remarks
 * Data handled: invented sample rows in a disposable database; reads only.
 * Access: test code only.
 */
import assert from 'node:assert/strict';
import type {Audit} from '../server/audit/chain.js';
import type {AgencyConfig} from '../server/config.js';
import type {Db} from '../server/db/client.js';
import {
  SAMPLE_TABLES,
  SampleResetRefused,
  SampleResetService,
} from '../server/domain/sample_reset.js';

/** Runs one statement and returns its rows. A pg client, a pool or the embedded database can supply it. */
export type Run = (
  sql: string,
  params: unknown[],
) => Promise<{rows: Record<string, unknown>[]}>;

/** How each restored table builds the key the recording uses. */
const KEYS: Record<(typeof SAMPLE_TABLES)[number], string> = {
  users: 't.id',
  user_roles: 't.user_id, t.role_id',
  cases: 't.id',
  clearances: 't.id',
  hitl_tasks: 't.id',
  corrective_actions: 't.id',
  corrective_action_events: 't.id',
};

/**
 * The recorded rows that differ from the row now in its table, as "table key" lines, for every restored table.
 * Cases a visitor cleared are left out, with the rows that point at them, because the database fixes those.
 */
export async function recordedMismatches(
  run: Run,
  cleared: number,
): Promise<string[]> {
  const locked = (
    await run(
      `SELECT c.id FROM cases c JOIN sample_reset_rows r
         ON r.table_name = 'cases' AND r.row_key = jsonb_build_array(c.id)::text
        WHERE (r.row_data->>'stage')::int < $1 AND c.stage >= $1`,
      [cleared],
    )
  ).rows.map(r => String(r.id));
  const out: string[] = [];
  for (const table of SAMPLE_TABLES) {
    const r = await run(
      `SELECT r.row_key FROM sample_reset_rows r
        WHERE r.table_name = '${table}'
          AND r.row_data IS DISTINCT FROM
            (SELECT to_jsonb(t.*) FROM ${table} t WHERE jsonb_build_array(${KEYS[table]})::text = r.row_key)
          AND NOT (coalesce(r.row_data->>'case_id', '') = ANY($1::text[]))
          AND NOT ('${table}' = 'cases' AND (r.row_data->>'id') = ANY($1::text[]))`,
      [locked],
    );
    out.push(...r.rows.map(x => `${table} ${String(x.row_key)}`));
  }
  return out;
}

/** The refusals the reset must show in any database: production, a deployment outside training and test, and the setting off. */
export function assertRefusals(
  db: Db,
  audit: Audit,
  cfg: AgencyConfig,
  on: AgencyConfig['sampleReset'],
): void {
  const make = (patch: Partial<AgencyConfig>) =>
    new SampleResetService(db, {...cfg, sampleReset: on, ...patch}, audit);
  assert.throws(
    () => make({environment: 'production'}).assertAllowed(),
    SampleResetRefused,
  );
  assert.throws(
    () => make({}).assertAllowed({NODE_ENV: 'production'}),
    /not run in production/,
  );
  assert.throws(
    () => make({sampleReset: {...on, enabled: false}}).reset({force: true}),
    /is off for this agency/,
  );
  assert.throws(
    () => make({sampleReset: {...on, enabled: false}}).assertAllowed(),
    /is off for this agency/,
  );
  make({environment: 'test'}).assertAllowed();
}
