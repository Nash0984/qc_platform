// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Resets the sample data of a training or test deployment: the sample case loader records the rows it made, and the reset puts each recorded row back, removes what visitors added around those rows, and records the time and result. It never deletes a sample case or user, because case history, the sample list and other append-only tables point at them. A case a visitor cleared or sent to the Federal office is protected by the database and stays as it is; the result counts those cases.
 * @module domain/sample_reset
 * @see docs/TRAINING_ENVIRONMENT.md; PostgreSQL 16 documentation, "pg_try_advisory_xact_lock" and "INSERT ... ON CONFLICT"
 * @remarks
 * Data handled: copies of invented sample users (including password hashes and second-factor state), cases and related rows, kept in sample_reset_rows, plus the time and counts of each reset. Nothing leaves the database. A reset removes visitors' sessions, second-factor records, letters and other rows that point at a sample case or user.
 * Access: runs as the system from the server's timer or `npm run sandbox:reset`, with the app login. It refuses unless the deployment is training or test and the agency setting sampleReset.enabled is on. Users and rows the loader did not make, the audit log, rule records, agency settings and migrations are not touched. Each run adds one audit entry, sample_data.reset, with counts only.
 */
import type {FastifyInstance} from 'fastify';
import type {Audit} from '../audit/chain.js';
import type {AgencyConfig} from '../config.js';
import {one, q, type Db, type Queryable} from '../db/client.js';

/** The tables the sample case loader writes rows to that a visitor can change, parents first. The loader also writes the audit log, case history, the sample list and rule records; those are append-only or are kept as they are. */
export const SAMPLE_TABLES = [
  'users',
  'user_roles',
  'cases',
  'clearances',
  'hitl_tasks',
  'corrective_actions',
  'corrective_action_events',
] as const;

/** Raised when a reset is asked for where it must not run. */
export class SampleResetRefused extends Error {}

/** What one call to the reset did. */
export interface ResetOutcome {
  ran: boolean;
  /** Why nothing ran: the setting is off or nothing was recorded are errors; these are normal. */
  reason?: 'not_due' | 'busy' | 'nothing_recorded';
  restored?: number;
  removed?: number;
  /** Cases a visitor cleared or sent to the Federal office. The database keeps those fixed. */
  lockedCases?: number;
  /** Tables the database will not delete from: append-only history such as case_events, and tables the app login has no delete right on. Rows visitors added there stay. */
  kept?: {table: string; error: string}[];
  at?: string;
}

const NOTICE =
  'The sample data is being reset. This takes under a minute. Try again in a minute.';
const LOCK_PREFIX = 'sample_reset:';
const FIFTEEN_MIN = 15 * 60_000;

/** The latest quarter hour at or before `now` that is `hour`:00 in `timeZone`, or undefined when the last two days hold none. */
export function latestHourStart(
  now: Date,
  timeZone: string,
  hour: number,
): Date | undefined {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const base = Math.floor(now.getTime() / FIFTEEN_MIN) * FIFTEEN_MIN;
  for (let k = 0; k < 192; k++) {
    const t = new Date(base - k * FIFTEEN_MIN);
    const p = Object.fromEntries(
      f.formatToParts(t).map(x => [x.type, x.value]),
    );
    if (Number(p.hour) === hour && Number(p.minute) === 0) return t;
  }
  return undefined;
}

/** Whether a reset is due: the last one is `intervalHours` old, or the reset hour has come since it. */
export function resetDue(
  last: Date,
  now: Date,
  s: AgencyConfig['sampleReset'],
  timeZone: string,
): boolean {
  if (now.getTime() - last.getTime() >= s.intervalHours * 3_600_000)
    return true;
  if (s.atHour === undefined) return false;
  const boundary = latestHourStart(now, timeZone, s.atHour);
  return boundary !== undefined && last.getTime() < boundary.getTime();
}

const ident = (n: string) => `"${n.replace(/"/g, '""')}"`;
interface Meta {
  pk: string[];
  cols: string[];
  hasAgency: boolean;
}
const metaCache = new Map<string, Meta>();

/** Primary key and column names of a public table, read from the catalog. */
async function tableMeta(tx: Queryable, table: string): Promise<Meta> {
  const hit = metaCache.get(table);
  if (hit) return hit;
  const pk = await q<{a: string}>(
    tx,
    `SELECT a.attname AS a FROM pg_index i
       JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
      WHERE i.indrelid = ('public.' || quote_ident($1))::regclass AND i.indisprimary
      ORDER BY array_position(i.indkey::int2[], a.attnum)`,
    [table],
  );
  const cols = await q<{c: string}>(
    tx,
    `SELECT column_name AS c FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
    [table],
  );
  const m = {
    pk: pk.map(r => r.a),
    cols: cols.map(r => r.c),
    hasAgency: cols.some(r => r.c === 'agency_id'),
  };
  if (!m.pk.length)
    throw new Error(`Table ${table} has no primary key to record rows by.`);
  metaCache.set(table, m);
  return m;
}
const keyExpr = (m: Meta, alias = 't') =>
  `jsonb_build_array(${m.pk.map(c => `${alias}.${ident(c)}`).join(', ')})::text`;

/**
 * Records the sample rows now in the tables the loader writes to, as the state a reset restores.
 * Run it once, right after the loader finishes on an empty database. It refuses a second time, because a recorded state is never replaced.
 */
export async function recordSampleRows(
  db: Db,
  agencyId: string,
  now = new Date(),
): Promise<{rows: number}> {
  return db.transaction(async tx => {
    if (
      await one(tx, 'SELECT 1 FROM sample_reset_state WHERE agency_id=$1', [
        agencyId,
      ])
    )
      throw new SampleResetRefused(
        'The sample rows are already recorded for this agency. A recorded state is not replaced.',
      );
    let rows = 0;
    for (const table of SAMPLE_TABLES) {
      const m = await tableMeta(tx, table);
      const r = await tx.query(
        `INSERT INTO sample_reset_rows (agency_id, table_name, row_key, row_data)
         SELECT $1, $2, ${keyExpr(m)}, to_jsonb(t.*) FROM ${ident(table)} t
          ${m.hasAgency ? 'WHERE t.agency_id = $1' : ''}`,
        [agencyId, table],
      );
      rows += r.affectedRows ?? 0;
    }
    await tx.query(
      'INSERT INTO sample_reset_state (agency_id, recorded_at, last_reset_at) VALUES ($1, $2, $2)',
      [agencyId, now],
    );
    return {rows};
  });
}

/** Sample tables and keys, as recorded. */
async function recorded(tx: Queryable, agencyId: string) {
  const rows = await q<{
    table_name: string;
    row_key: string;
    row_data: unknown;
  }>(
    tx,
    'SELECT table_name, row_key, row_data FROM sample_reset_rows WHERE agency_id=$1 ORDER BY table_name, row_key',
    [agencyId],
  );
  const by = new Map<string, {key: string; data: unknown}[]>();
  for (const r of rows) {
    const list = by.get(r.table_name) ?? [];
    list.push({key: r.row_key, data: r.row_data});
    by.set(r.table_name, list);
  }
  return by;
}

/** Runs one statement under a savepoint, so a refusal by the database undoes only that statement. */
async function attempt<T>(
  tx: Queryable,
  fn: () => Promise<T>,
): Promise<{ok: true; value: T} | {ok: false; code: string; message: string}> {
  await tx.query('SAVEPOINT sample_reset_step');
  try {
    const value = await fn();
    await tx.query('RELEASE SAVEPOINT sample_reset_step');
    return {ok: true, value};
  } catch (e) {
    await tx.query('ROLLBACK TO SAVEPOINT sample_reset_step');
    await tx.query('RELEASE SAVEPOINT sample_reset_step');
    const err = e as {code?: string; message?: string};
    return {
      ok: false,
      code: err.code ?? '',
      message: err.message ?? String(e),
    };
  }
}

export class SampleResetService {
  private inFlight?: Promise<ResetOutcome>;
  private active = false;

  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
  ) {}

  /** True while this server runs a reset. */
  get resetting(): boolean {
    return this.active;
  }

  /** Refuses unless the deployment is training or test and the agency turned the reset on. */
  assertAllowed(env: NodeJS.ProcessEnv = process.env): void {
    if (this.cfg.environment === 'production' || env.NODE_ENV === 'production')
      throw new SampleResetRefused(
        'The sample data reset does not run in production. It removes visitors’ changes.',
      );
    if (this.cfg.environment !== 'training' && this.cfg.environment !== 'test')
      throw new SampleResetRefused(
        `The sample data reset runs only in a training or test deployment, not "${String(this.cfg.environment)}".`,
      );
    if (!this.cfg.sampleReset.enabled)
      throw new SampleResetRefused(
        'The sample data reset is off for this agency. Set sampleReset.enabled to true in its deployment settings.',
      );
  }

  /** The recorded time and result of the last reset, or undefined before the loader recorded anything. */
  async status() {
    const r = await one<{
      recorded_at: Date;
      last_reset_at: Date;
      resets: number;
      last_result: ResetOutcome;
    }>(this.db, 'SELECT * FROM sample_reset_state WHERE agency_id=$1', [
      this.cfg.agencyId,
    ]);
    return (
      r && {
        recordedAt: r.recorded_at,
        lastResetAt: r.last_reset_at,
        resets: r.resets,
        lastResult: r.last_result,
      }
    );
  }

  /** Answers a visitor’s request with a plain message while this server resets, instead of an error page. Web pages and files still load. */
  registerNotice(app: FastifyInstance): void {
    app.addHook('onRequest', async (req, reply) => {
      if (!this.active || !req.url.startsWith('/api/')) return;
      return reply
        .code(503)
        .header('Retry-After', '60')
        .send({error: 'sample_reset', message: NOTICE});
    });
  }

  /** Resets when the last reset is older than the agency's interval, or its reset hour has come since. Safe to call from every timer tick on every server. */
  async runIfDue(now = new Date()): Promise<ResetOutcome> {
    this.assertAllowed();
    const s = await this.status();
    if (!s) return {ran: false, reason: 'nothing_recorded'};
    if (
      !resetDue(
        s.lastResetAt,
        now,
        this.cfg.sampleReset,
        this.cfg.accountManagement.workHours.timeZone,
      )
    )
      return {ran: false, reason: 'not_due'};
    return this.reset({now});
  }

  /**
   * Restores the recorded sample rows. With `force` it runs even when no reset is due (`npm run sandbox:reset`).
   * Two calls at once do one reset: this server shares one run, and another server takes the database advisory lock first and the loser returns "busy". The due check is repeated under the lock, so a caller that waited finds the reset done.
   */
  reset(o: {now?: Date; force?: boolean} = {}): Promise<ResetOutcome> {
    this.assertAllowed();
    if (this.inFlight) return this.inFlight;
    const run = this.run(o.now ?? new Date(), !!o.force).finally(() => {
      this.inFlight = undefined;
    });
    this.inFlight = run;
    return run;
  }

  private async run(now: Date, force: boolean): Promise<ResetOutcome> {
    const agencyId = this.cfg.agencyId;
    this.active = true;
    let notify: (() => void) | undefined;
    try {
      const out = await this.db.transaction<ResetOutcome>(async tx => {
        const lock = await one<{ok: boolean}>(
          tx,
          'SELECT pg_try_advisory_xact_lock(hashtext($1)) AS ok',
          [`${LOCK_PREFIX}${agencyId}`],
        );
        if (!lock?.ok) return {ran: false, reason: 'busy'};
        const st = await one<{last_reset_at: Date}>(
          tx,
          'SELECT last_reset_at FROM sample_reset_state WHERE agency_id=$1 FOR UPDATE',
          [agencyId],
        );
        if (!st) return {ran: false, reason: 'nothing_recorded'};
        if (
          !force &&
          !resetDue(
            st.last_reset_at,
            now,
            this.cfg.sampleReset,
            this.cfg.accountManagement.workHours.timeZone,
          )
        )
          return {ran: false, reason: 'not_due'};
        const result = await this.restore(tx, now);
        await tx.query(
          'UPDATE sample_reset_state SET last_reset_at=$2, resets=resets+1, last_result=$3::jsonb WHERE agency_id=$1',
          [agencyId, now, JSON.stringify(result)],
        );
        notify = await this.audit.appendIn(tx, {
          actorId: null,
          action: 'sample_data.reset',
          resourceType: 'sample_data',
          resourceId: agencyId,
          outcome: 'success',
          detail: {
            restored: result.restored,
            removed: result.removed,
            lockedCases: result.lockedCases,
            keptTables: result.kept?.map(k => k.table),
          },
        });
        return result;
      });
      notify?.();
      return out;
    } finally {
      this.active = false;
    }
  }

  /** The work of one reset, inside the caller's transaction. */
  private async restore(tx: Queryable, now: Date): Promise<ResetOutcome> {
    const agencyId = this.cfg.agencyId;
    const by = await recorded(tx, agencyId);
    const ids = (table: string) =>
      (by.get(table) ?? []).map(r => (JSON.parse(r.key) as string[])[0]);
    const caseIds = ids('cases');
    const userIds = ids('users');

    // 1. Remove what visitors added around the sample cases and users. A table the database protects keeps its rows and is listed.
    const fks = await q<{tbl: string; col: string; parent: string}>(
      tx,
      `SELECT cl.relname AS tbl, a.attname AS col, pc.relname AS parent
         FROM pg_constraint c
         JOIN pg_class cl ON cl.oid = c.conrelid
         JOIN pg_class pc ON pc.oid = c.confrelid
         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
        WHERE c.contype = 'f' AND array_length(c.conkey, 1) = 1
          AND c.connamespace = 'public'::regnamespace
          AND pc.relname IN ('cases', 'users')
          AND cl.relname NOT IN ('cases', 'users')
        ORDER BY 1, 2`,
    );
    const byTable = new Map<string, {col: string; parent: string}[]>();
    for (const f of fks) {
      const l = byTable.get(f.tbl) ?? [];
      l.push({col: f.col, parent: f.parent});
      byTable.set(f.tbl, l);
    }
    let removed = 0;
    let pending = [...byTable.keys()];
    const errors = new Map<string, string>();
    // A table refused for a foreign key may wait on rows another table removes, so it is tried again while the list shrinks. Any other refusal is final.
    while (pending.length) {
      const retry: string[] = [];
      for (const table of pending) {
        const m = await tableMeta(tx, table);
        const where = byTable
          .get(table)!
          .map(
            f =>
              `t.${ident(f.col)}::text = ANY($${f.parent === 'cases' ? 1 : 2}::text[])`,
          )
          .join(' OR ');
        const own = by.get(table);
        const r = await attempt(tx, () =>
          tx.query(
            `DELETE FROM ${ident(table)} t WHERE (${where}) AND cardinality($1::text[]) >= 0 AND cardinality($2::text[]) >= 0${own ? ` AND ${keyExpr(m)} <> ALL($3::text[])` : ''}`,
            own ? [caseIds, userIds, own.map(x => x.key)] : [caseIds, userIds],
          ),
        );
        if (r.ok) {
          removed += r.value.affectedRows ?? 0;
          errors.delete(table);
        } else {
          errors.set(table, r.message);
          if (r.code === '23503') retry.push(table);
        }
      }
      if (retry.length === pending.length) break;
      pending = retry;
    }
    const kept = [...errors].map(([table, error]) => ({table, error}));

    // 2. Put every recorded row back. A row that already matches is not touched, so protected cases that no visitor changed raise nothing.
    let restored = 0;
    let lockedCases = 0;
    for (const table of SAMPLE_TABLES) {
      const m = await tableMeta(tx, table);
      const rest = m.cols.filter(c => !m.pk.includes(c));
      const set = rest.length
        ? `DO UPDATE SET ${rest.map(c => `${ident(c)} = EXCLUDED.${ident(c)}`).join(', ')} WHERE to_jsonb(${ident(table)}.*) IS DISTINCT FROM $1::jsonb`
        : 'DO NOTHING';
      const sql = `INSERT INTO ${ident(table)} SELECT (jsonb_populate_record(NULL::${ident(table)}, $1::jsonb)).* ON CONFLICT (${m.pk.map(ident).join(', ')}) ${set}`;
      for (const row of by.get(table) ?? []) {
        const data = JSON.stringify(row.data);
        // Twice: a stage change sets stage_entered_at to now, and the second pass puts the recorded time back.
        for (let again = 0; again < 2; again++) {
          const r = await attempt(tx, () => tx.query(sql, [data]));
          if (r.ok) {
            if (!again) restored += r.value.affectedRows ?? 0;
          } else if (table === 'cases' && r.code === '23514') {
            if (!again) lockedCases++;
            break;
          } else throw new Error(`Reset of ${table} failed: ${r.message}`);
        }
      }
    }
    return {
      ran: true,
      restored,
      removed,
      lockedCases,
      kept,
      at: now.toISOString(),
    };
  }
}
