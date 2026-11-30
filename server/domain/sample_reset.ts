// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Resets the sample data of a training or test deployment. The sample case loader records only the rows it made: its sample users, their roles, the SYN- cases, and the clearances, review tasks and corrective action plans of those. A reset writes each recorded row back, removes what visitors added to those users and cases (sessions, second-factor records, API keys, clearances, review tasks, plan events and letters without a saved PDF), and records the time and result. It never deletes a sample case or user, because case history and the sample list point at them. A case a visitor cleared or sent to the Federal office is locked by the database, so the reset leaves that case and the rows that point at it, and counts it.
 * @module domain/sample_reset
 * @see docs/TRAINING_ENVIRONMENT.md; PostgreSQL 16 documentation, "pg_try_advisory_xact_lock", "UPDATE" and "jsonb_populate_recordset"
 * @remarks
 * Data handled: copies of the invented sample users (with password hashes and second-factor state), sample cases and their clearances, review tasks and corrective action plans, kept in sample_reset_rows, plus the time, setting values and counts of each reset. Users and cases the loader did not make are never copied. A reset removes visitors' sessions, passkeys, authenticator secrets and API keys for sample users, and rows visitors added to sample cases. Nothing leaves the database.
 * Access: runs as the system from the server's timer or `npm run sandbox:reset`, with the app login; the recording and the reset time are written only by the database functions sample_reset_record and sample_reset_finish, and every recorded row is checked against the recorded sample emails and roles before a reset changes anything. It refuses unless the deployment is training or test and the agency setting sampleReset.enabled is on. Users and cases the loader did not make, the owner account, the audit log, rule records, agency settings and migrations are not touched. Each run adds one audit entry, sample_data.reset, with the setting values and counts only. The 503 notice covers this server only.
 */
import type {FastifyInstance} from 'fastify';
import type {Audit} from '../audit/chain.js';
import type {AgencyConfig} from '../config.js';
import {one, q, type Db, type Queryable} from '../db/client.js';
import {stageMarks} from './stages.js';

/** The tables the reset restores, parents first. */
export const SAMPLE_TABLES = [
  'users',
  'user_roles',
  'cases',
  'clearances',
  'hitl_tasks',
  'corrective_actions',
  'corrective_action_events',
] as const;

/** Who the loader makes: the only accounts a recording may hold. */
export interface SampleIdentity {
  /** Every sample sign-in and service account email. All end in @example.invalid. */
  emails: readonly string[];
  /** The only roles the sample accounts may hold. */
  roles: readonly string[];
}

/** Raised when a reset or a recording is asked for where it must not run. */
export class SampleResetRefused extends Error {}

/** What one call to the reset did. */
export interface ResetOutcome {
  ran: boolean;
  /** Why nothing ran. These are normal; a refusal throws instead. */
  reason?: 'not_due' | 'busy' | 'nothing_recorded';
  restored?: number;
  removed?: number;
  /** Cases a visitor cleared or sent to the Federal office. The database keeps those fixed. */
  lockedCases?: number;
  /** Deletes the database refused, such as letters that other records point at. Rows stay. */
  kept?: {table: string; error: string}[];
  at?: string;
}

const NOTICE =
  'The sample data is being reset. This takes under a minute. Try again in a minute.';
/** The advisory lock name prefix. The lock is held for the agency id after it. */
export const LOCK_PREFIX = 'sample_reset:';
const FIFTEEN_MIN = 15 * 60_000;
const HEALTH = '/api/health';

/**
 * The first moment of the latest day, up to now, when the clock in `timeZone` reached `hour`:00.
 * On a day that skips the hour (spring forward) that is the first moment after the gap. On a day that repeats it (fall back) it is the first pass.
 * It reads the zone through Intl in 15-minute steps, which fits every zone's offset.
 */
export function latestHourStart(
  now: Date,
  timeZone: string,
  hour: number,
): Date | undefined {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const end = Math.floor(now.getTime() / FIFTEEN_MIN) * FIFTEEN_MIN;
  const first = new Map<string, number>();
  for (let t = end - 50 * 3_600_000; t <= end; t += FIFTEEN_MIN) {
    const p = Object.fromEntries(
      f.formatToParts(new Date(t)).map(x => [x.type, x.value]),
    );
    const day = `${p.year}-${p.month}-${p.day}`;
    if (!first.has(day) && Number(p.hour) * 60 + Number(p.minute) >= hour * 60)
      first.set(day, t);
  }
  const latest = Math.max(...first.values());
  return Number.isFinite(latest) ? new Date(latest) : undefined;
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
}

/** Primary key and column names of a public table, read from the catalog each time, so a column added by a later migration is seen. */
async function tableMeta(tx: Queryable, table: string): Promise<Meta> {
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
  if (!pk.length)
    throw new Error(`Table ${table} has no primary key to record rows by.`);
  return {pk: pk.map(r => r.a), cols: cols.map(r => r.c)};
}
const keyExpr = (m: Meta, alias = 't') =>
  `jsonb_build_array(${m.pk.map(c => `${alias}.${ident(c)}`).join(', ')})::text`;
const firstId = (rowKey: string) => (JSON.parse(rowKey) as string[])[0];

/**
 * Records the sample rows the loader just made, as the state a reset restores.
 * The database function sample_reset_record does the work as the table owner, so the app login cannot write a recorded row itself.
 * It records only the loader's accounts, the SYN- cases and their child rows, so it never copies another user's password hash.
 * It refuses when the agency holds any other user (the owner account, for one), when a sample account holds a role outside `id.roles`, when a sample account came from SCIM or an identity provider, when no sample user exists, or when a state is already recorded. A recorded state is never replaced.
 */
export async function recordSampleRows(
  db: Db,
  agencyId: string,
  id: SampleIdentity,
): Promise<{rows: number}> {
  if (id.emails.some(e => !e.endsWith('@example.invalid')))
    throw new SampleResetRefused(
      'Every sample email must end in @example.invalid.',
    );
  try {
    const r = await one<{n: number}>(
      db,
      'SELECT sample_reset_record($1, $2::text[], $3::text[]) AS n',
      [agencyId, [...id.emails], [...id.roles]],
    );
    return {rows: r!.n};
  } catch (e) {
    // The function raises its refusals with the default error code.
    if ((e as {code?: string}).code === 'P0001')
      throw new SampleResetRefused((e as Error).message);
    throw e;
  }
}

/** The recorded rows a reset trusts: a row that does not belong to the sample accounts and cases stops the whole reset before it changes anything. */
function checkRecorded(
  rows: {
    table_name: string;
    row_key: string;
    row_data: Record<string, unknown>;
  }[],
  agencyId: string,
  state: {sample_emails: string[]; sample_roles: string[]},
): void {
  const bad = (r: {table_name: string; row_key: string}, why: string) => {
    throw new SampleResetRefused(
      `The recording is not trusted: ${r.table_name} row ${r.row_key} ${why}. Nothing was reset. Purge the recording and record again.`,
    );
  };
  const ids = (table: string) =>
    new Set(
      rows.filter(r => r.table_name === table).map(r => firstId(r.row_key)),
    );
  const users = ids('users');
  const cases = ids('cases');
  const actions = ids('corrective_actions');
  for (const r of rows) {
    const d = r.row_data;
    // Postgres writes a key as ["a", "b"]; compare it as parsed JSON.
    const own = JSON.stringify(JSON.parse(r.row_key));
    const key = (...parts: unknown[]) => JSON.stringify(parts);
    switch (r.table_name) {
      case 'users':
        if (
          own !== key(d.id) ||
          d.agency_id !== agencyId ||
          typeof d.email !== 'string' ||
          !d.email.endsWith('@example.invalid') ||
          !state.sample_emails.includes(d.email) ||
          !['admin', 'seed'].includes(String(d.provisioned_by))
        )
          bad(r, 'is not a sample account');
        break;
      case 'user_roles':
        if (
          own !== key(d.user_id, d.role_id) ||
          !users.has(String(d.user_id)) ||
          !state.sample_roles.includes(String(d.role_id))
        )
          bad(r, 'is not a role of a sample account');
        break;
      case 'cases':
        if (
          own !== key(d.id) ||
          d.agency_id !== agencyId ||
          !String(d.case_number).startsWith('SYN-')
        )
          bad(r, 'is not a sample case');
        break;
      case 'clearances':
      case 'hitl_tasks':
        if (
          own !== key(d.id) ||
          d.agency_id !== agencyId ||
          !cases.has(String(d.case_id))
        )
          bad(r, 'does not belong to a sample case');
        break;
      case 'corrective_actions':
        if (
          own !== key(d.id) ||
          d.agency_id !== agencyId ||
          d.case_id !== null ||
          !users.has(String(d.created_by))
        )
          bad(r, 'is not a sample plan');
        break;
      case 'corrective_action_events':
        if (
          own !== key(d.id) ||
          d.agency_id !== agencyId ||
          !actions.has(String(d.action_id))
        )
          bad(r, 'does not belong to a sample plan');
        break;
      default:
        bad(r, 'is in a table the reset does not restore');
    }
  }
}

/** Runs one statement under a savepoint, so a refusal by the database undoes only that statement. */
async function attempt<T>(
  tx: Queryable,
  fn: () => Promise<T>,
): Promise<{ok: true; value: T} | {ok: false; message: string}> {
  await tx.query('SAVEPOINT sample_reset_step');
  try {
    const value = await fn();
    await tx.query('RELEASE SAVEPOINT sample_reset_step');
    return {ok: true, value};
  } catch (e) {
    await tx.query('ROLLBACK TO SAVEPOINT sample_reset_step');
    await tx.query('RELEASE SAVEPOINT sample_reset_step');
    return {ok: false, message: (e as Error).message};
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
        `The sample data reset runs only in a training or test deployment. This one is "${String(this.cfg.environment)}".`,
      );
    if (!this.cfg.sampleReset.enabled)
      throw new SampleResetRefused(
        'The sample data reset is off for this agency. To turn it on, set sampleReset.enabled to true in its deployment settings.',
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

  /**
   * Answers a visitor's API request with a plain message while this server resets, instead of an error page. Web pages, files and /api/health still load.
   * The notice covers this server only. Another server on the same database keeps serving, and its writes wait on row locks until the reset commits.
   */
  registerNotice(app: FastifyInstance): void {
    app.addHook('onRequest', async (req, reply) => {
      if (
        !this.active ||
        !req.url.startsWith('/api/') ||
        req.url === HEALTH ||
        req.url.startsWith(`${HEALTH}?`)
      )
        return;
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
          'SELECT last_reset_at FROM sample_reset_state WHERE agency_id=$1',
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
        await tx.query('SELECT sample_reset_finish($1, $2::jsonb)', [
          agencyId,
          JSON.stringify(result),
        ]);
        notify = await this.audit.appendIn(tx, {
          actorId: null,
          action: 'sample_data.reset',
          resourceType: 'sample_data',
          resourceId: agencyId,
          outcome: 'success',
          detail: {
            setting: this.cfg.sampleReset,
            forced: force,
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
    const recordedRows = await q<{
      table_name: string;
      row_key: string;
      row_data: Record<string, unknown>;
    }>(
      tx,
      'SELECT table_name, row_key, row_data FROM sample_reset_rows WHERE agency_id=$1 ORDER BY table_name, row_key',
      [agencyId],
    );
    const state = await one<{sample_emails: string[]; sample_roles: string[]}>(
      tx,
      'SELECT sample_emails, sample_roles FROM sample_reset_state WHERE agency_id=$1',
      [agencyId],
    );
    // Check every recorded row before anything changes. A bad row stops the whole reset.
    checkRecorded(recordedRows, agencyId, state!);
    const by = new Map<string, typeof recordedRows>();
    for (const r of recordedRows) {
      const list = by.get(r.table_name) ?? [];
      list.push(r);
      by.set(r.table_name, list);
    }
    const idsOf = (table: string) =>
      (by.get(table) ?? []).map(r => firstId(r.row_key));
    const keysOf = (table: string) => (by.get(table) ?? []).map(r => r.row_key);
    const userIds = idsOf('users');
    const caseIds = idsOf('cases');
    const actionIds = idsOf('corrective_actions');
    const cleared = stageMarks(this.cfg).cleared;

    // Cases a visitor cleared or released: the database fixes them, so nothing that points at them is touched.
    const locked = new Set(
      (
        await q<{id: string}>(
          tx,
          `SELECT t.id FROM cases t JOIN sample_reset_rows r
              ON r.agency_id = $1 AND r.table_name = 'cases' AND r.row_key = jsonb_build_array(t.id)::text
            WHERE (r.row_data->>'stage')::int < $2 AND t.stage >= $2`,
          [agencyId, cleared],
        )
      ).map(r => r.id),
    );
    const openCaseIds = caseIds.filter(id => !locked.has(id));

    // 1. Remove what visitors added to sample users and to sample cases that are not locked. Nothing else is deleted.
    let removed = 0;
    const errors = new Map<string, string>();
    const del = async (table: string, where: string, params: unknown[]) => {
      const r = await attempt(tx, () =>
        tx.query(`DELETE FROM ${ident(table)} t WHERE ${where}`, params),
      );
      if (r.ok) removed += r.value.affectedRows ?? 0;
      else errors.set(table, r.message);
    };
    for (const table of [
      'sessions',
      'totp_secrets',
      'webauthn_credentials',
      'api_keys',
    ])
      await del(table, 't.user_id = ANY($1::text[])', [userIds]);
    const notRecorded = async (
      table: string,
      column: string,
      ids: string[],
    ) => {
      const m = await tableMeta(tx, table);
      await del(
        table,
        `t.${ident(column)} = ANY($1::text[]) AND ${keyExpr(m)} <> ALL($2::text[])`,
        [ids, keysOf(table)],
      );
    };
    await notRecorded('clearances', 'case_id', openCaseIds);
    await notRecorded('hitl_tasks', 'case_id', openCaseIds);
    await notRecorded('user_roles', 'user_id', userIds);
    await notRecorded('corrective_action_events', 'action_id', actionIds);
    // A letter with a saved PDF stays: letter_pdfs is append-only and points at it.
    await del(
      'letters',
      't.case_id = ANY($1::text[]) AND NOT EXISTS (SELECT 1 FROM letter_pdfs p WHERE p.letter_id = t.id)',
      [openCaseIds],
    );

    // 2. Write every recorded row back, in two statements a table. Only recorded columns are written, so a column added later keeps its value.
    let restored = 0;
    for (const table of SAMPLE_TABLES) {
      // A locked case and every row that points at it stay as the visitor left them.
      const rows = (by.get(table) ?? []).filter(r => {
        if (table === 'cases') return !locked.has(firstId(r.row_key));
        const caseId = r.row_data.case_id;
        return !(typeof caseId === 'string' && locked.has(caseId));
      });
      if (!rows.length) continue;
      const m = await tableMeta(tx, table);
      const recordedKeys = new Set(Object.keys(rows[0].row_data));
      const cols = m.cols.filter(c => recordedKeys.has(c));
      const rest = cols.filter(c => !m.pk.includes(c));
      const json = JSON.stringify(rows.map(r => r.row_data));
      const from = `jsonb_populate_recordset(NULL::${ident(table)}, $1::jsonb) d`;
      const ins = await tx.query(
        `INSERT INTO ${ident(table)} (${cols.map(ident).join(', ')})
         SELECT ${cols.map(c => `d.${ident(c)}`).join(', ')} FROM ${from}
          WHERE NOT EXISTS (SELECT 1 FROM ${ident(table)} x WHERE ${m.pk.map(c => `x.${ident(c)} = d.${ident(c)}`).join(' AND ')})`,
        [json],
      );
      restored += ins.affectedRows ?? 0;
      if (!rest.length) continue;
      const upd = await tx.query(
        `UPDATE ${ident(table)} t SET ${rest.map(c => `${ident(c)} = d.${ident(c)}`).join(', ')}
           FROM ${from}
          WHERE ${m.pk.map(c => `t.${ident(c)} = d.${ident(c)}`).join(' AND ')}
            AND (${rest.map(c => `t.${ident(c)}::text`).join(', ')}) IS DISTINCT FROM (${rest.map(c => `d.${ident(c)}::text`).join(', ')})`,
        [json],
      );
      restored += upd.affectedRows ?? 0;
      // A stage change makes the database set stage_entered_at to now. A second statement, with the stage already right, puts the recorded time back.
      if (table === 'cases' && rest.includes('stage_entered_at'))
        await tx.query(
          `UPDATE cases t SET stage_entered_at = d.stage_entered_at FROM ${from}
            WHERE t.id = d.id AND t.stage_entered_at IS DISTINCT FROM d.stage_entered_at`,
          [json],
        );
    }
    return {
      ran: true,
      restored,
      removed,
      lockedCases: locked.size,
      kept: [...errors].map(([table, error]) => ({table, error})),
      at: now.toISOString(),
    };
  }
}

/** Starts the catch-up timer: one check now, so a host that wakes after the due hour resets before visitors arrive, then one every five minutes. `safe` skips a tick while the last one runs. Returns the timer. */
export function startSampleResetTimer(
  svc: SampleResetService,
  safe: (label: string, f: () => Promise<unknown>) => () => void,
  everyMs = 5 * 60_000,
): NodeJS.Timeout {
  const tick = safe('sample data reset', () => svc.runIfDue());
  tick();
  return setInterval(tick, everyMs);
}
