import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

export type Db = PGlite;
const MIGRATIONS = ['001_init.sql', '002_rules.sql', '003_rule_changes.sql', '004_governing_sources.sql', '005_policy_documents.sql', '006_audit_hardening.sql', '007_case_results.sql', '008_released_findings.sql', '009_reviewer_supervisor.sql', '010_governing_required.sql', '011_notifications.sql', '012_alerts.sql', '013_letters.sql', '014_callcenter.sql', '015_grades.sql', '016_stage_marks.sql', '017_training.sql', '018_operations.sql', '019_case_events.sql', '020_regional_outcomes.sql', '021_break_glass.sql', '022_read_online_governing.sql'];

/** Opens an embedded Postgres (PGlite). Pass a directory for persistence, nothing for in-memory. */
export async function openDb(dataDir?: string): Promise<Db> {
  const db = new PGlite(dataDir);
  await db.waitReady;
  for (const f of MIGRATIONS) await db.exec(readFileSync(new URL(`./${f}`, import.meta.url), 'utf8'));
  return db;
}

export async function q<T = Record<string, any>>(db: Pick<Db, 'query'>, sql: string, params: any[] = []): Promise<T[]> {
  const r = await db.query<T>(sql, params);
  return r.rows;
}
export async function one<T = Record<string, any>>(db: Pick<Db, 'query'>, sql: string, params: any[] = []): Promise<T | undefined> {
  return (await q<T>(db, sql, params))[0];
}
