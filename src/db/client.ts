import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

export type Db = PGlite;

/** Opens an embedded Postgres (PGlite). Pass a directory for persistence, nothing for in-memory. */
export async function openDb(dataDir?: string): Promise<Db> {
  const db = new PGlite(dataDir);
  await db.waitReady;
  await db.exec(readFileSync(new URL('./001_init.sql', import.meta.url), 'utf8'));
  return db;
}

export async function q<T = Record<string, any>>(db: Pick<Db, 'query'>, sql: string, params: any[] = []): Promise<T[]> {
  const r = await db.query<T>(sql, params);
  return r.rows;
}
export async function one<T = Record<string, any>>(db: Pick<Db, 'query'>, sql: string, params: any[] = []): Promise<T | undefined> {
  return (await q<T>(db, sql, params))[0];
}
