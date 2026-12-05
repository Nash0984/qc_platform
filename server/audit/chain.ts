// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Append-only audit log in which every row commits to the previous one by SHA-256, with a verifier that recomputes the chain. A failed audit write reaches the caller as a rejection; a failed export listener never stops the write, but is counted and reported through an optional callback.
 * @module audit/chain
 * @see DE-6.2 (docs/TEST_MAP.md)
 * @remarks
 * Data handled: Who did what, when and with what outcome, plus a detail field that can hold case content. Protection: tamper-evident by hash chain; a database trigger blocks update and delete.
 * Access: none for appending; reading and verifying are enforced by the caller (audit:read, audit:verify).
 */
import {createHash} from 'node:crypto';
import type {Db, Queryable} from '../db/client.js';
import {q, one} from '../db/client.js';

export interface AuditEntry {
  actorId?: string | null;
  actorRoles?: string[];
  action: string;
  resourceType?: string;
  resourceId?: string;
  outcome: 'allow' | 'deny' | 'success' | 'failure';
  detail?: Record<string, unknown>;
}

const GENESIS = '0'.repeat(64);

/**
 * Canonical JSON for hashing and storage: keys sorted, no spaces. Like JSON.stringify, a key whose value is undefined is left out and undefined inside an array becomes null, so the stored detail is always valid JSON.
 */
function canonical(v: unknown): string {
  if (v === undefined) return 'null';
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  const o = v as Record<string, unknown>;
  return (
    '{' +
    Object.keys(o)
      .filter(k => o[k] !== undefined)
      .sort()
      .map(k => JSON.stringify(k) + ':' + canonical(o[k]))
      .join(',') +
    '}'
  );
}

export function hashRecord(
  prev: string,
  r: {
    agency: string;
    ts: string;
    actor: string;
    roles: string;
    action: string;
    rtype: string;
    rid: string;
    outcome: string;
    detail: string;
  },
): string {
  return createHash('sha256')
    .update(prev + '|' + canonical(r))
    .digest('hex');
}

/** Append-only, hash-chained audit log. Each row commits to the previous row (SHA-256). A database trigger blocks UPDATE/DELETE. */
export class Audit {
  private chain: Promise<unknown> = Promise.resolve();
  private listeners: ((r: {
    ts: string;
    actor: string;
    roles: string;
    action: string;
    rtype: string;
    rid: string;
    outcome: string;
  }) => void)[] = [];
  private listenerFailureCount = 0;
  /**
   * @param onListenerError Called with the thrown value and the entry's action and outcome when an export listener throws after the entry is written. The server logs it. It never receives the actor or the detail.
   */
  constructor(
    private db: Db,
    private agencyId: string,
    private soloOwnerMode = false,
    private onListenerError?: (
      err: unknown,
      entry: {action: string; outcome: string},
    ) => void,
  ) {}
  /** How many times an export listener has thrown since this instance started. A non-zero value means a SIEM or alert feed missed an entry that the log itself holds. */
  get listenerFailures(): number {
    return this.listenerFailureCount;
  }
  /** Called after each entry is safely written. A listener that throws never affects the audit write; the failure is counted (`listenerFailures`) and reported to `onListenerError`. */
  subscribe(
    fn: (r: {
      ts: string;
      actor: string;
      roles: string;
      action: string;
      rtype: string;
      rid: string;
      outcome: string;
    }) => void,
  ): void {
    this.listeners.push(fn);
  }

  /** Writes one entry inside a transaction the caller already holds, so a change and its audit entry commit together or not at all.
   *  Returns a function to call after the commit that tells listeners (SIEM export, alerts). */
  async appendInWithHash(
    tx: Queryable,
    e: AuditEntry,
  ): Promise<{hash: string; prevHash: string; notify: () => void}> {
    // In explicit solo-owner mode, identify owner activity even when a caller omitted actorRoles.
    const owner =
      this.soloOwnerMode && e.actorId
        ? !!(await one(
            tx,
            'SELECT 1 FROM user_roles ur JOIN users u ON u.id=ur.user_id WHERE ur.user_id=$1 AND u.agency_id=$2 AND ur.role_id=$3',
            [e.actorId, this.agencyId, 'software_owner'],
          ))
        : false;
    // The lock is held to the end of the transaction, so writers in any process take turns and the chain cannot fork.
    // (The unique index in 006 stays as the database's own backstop.)
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `audit:${this.agencyId}`,
    ]);
    const last = await one<{hash: string}>(
      tx,
      'SELECT hash FROM audit_log WHERE agency_id=$1 ORDER BY seq DESC LIMIT 1',
      [this.agencyId],
    );
    const prev = last?.hash ?? GENESIS;
    const rec = {
      agency: this.agencyId,
      ts: new Date().toISOString(),
      actor: e.actorId ?? '',
      roles: (e.actorRoles ?? []).join(','),
      action: e.action,
      rtype: e.resourceType ?? '',
      rid: e.resourceId ?? '',
      outcome: e.outcome,
      detail: canonical({
        ...e.detail,
        ...(owner ? {softwareOwnership: {soloApprovalEnabled: true}} : {}),
      }),
    };
    const hash = hashRecord(prev, rec);
    await tx.query(
      'INSERT INTO audit_log (agency_id, ts, actor_id, actor_roles, action, resource_type, resource_id, outcome, detail, prev_hash, hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
      [
        rec.agency,
        rec.ts,
        rec.actor || null,
        rec.roles,
        rec.action,
        rec.rtype || null,
        rec.rid || null,
        rec.outcome,
        rec.detail,
        prev,
        hash,
      ],
    );
    return {
      hash,
      prevHash: prev,
      notify: () => {
        for (const l of this.listeners) {
          try {
            l(rec);
          } catch (err) {
            // Exporting must never break auditing, but a missed export is counted and reported.
            this.listenerFailureCount++;
            try {
              this.onListenerError?.(err, {
                action: rec.action,
                outcome: rec.outcome,
              });
            } catch {
              // The report itself failed; the count above still records the miss.
            }
          }
        }
      },
    };
  }

  async appendIn(tx: Queryable, e: AuditEntry): Promise<() => void> {
    return (await this.appendInWithHash(tx, e)).notify;
  }

  append(e: AuditEntry): Promise<void> {
    const run = async () => {
      const notify = await this.db.transaction(tx => this.appendIn(tx, e));
      notify();
    };
    // Appends from this process queue up, so a burst holds one connection at a time instead of many waiting on the lock.
    const next: Promise<void> = this.chain.then(run, run);
    // Only the queue ignores a failed write, so the next append still runs. The caller gets `next` itself and sees the rejection (test/audit.chain.test.ts).
    this.chain = next.catch(() => undefined);
    return next;
  }

  async verify(): Promise<{
    ok: boolean;
    checked: number;
    brokenAtSeq?: number;
    reason?: string;
  }> {
    const rows = await q<{
      seq: number;
      agency_id: string;
      ts: Date;
      actor_id: string | null;
      actor_roles: string | null;
      action: string;
      resource_type: string | null;
      resource_id: string | null;
      outcome: string;
      detail: string;
      prev_hash: string;
      hash: string;
    }>(this.db, 'SELECT * FROM audit_log WHERE agency_id=$1 ORDER BY seq ASC', [
      this.agencyId,
    ]);
    let prev = GENESIS;
    for (const r of rows) {
      if (r.prev_hash !== prev)
        return {
          ok: false,
          checked: rows.indexOf(r),
          brokenAtSeq: Number(r.seq),
          reason: 'prev_hash does not match previous row',
        };
      const ts = r.ts instanceof Date ? r.ts.toISOString() : String(r.ts);
      const h = hashRecord(prev, {
        agency: r.agency_id,
        ts,
        actor: r.actor_id ?? '',
        roles: r.actor_roles ?? '',
        action: r.action,
        rtype: r.resource_type ?? '',
        rid: r.resource_id ?? '',
        outcome: r.outcome,
        detail: r.detail,
      });
      if (h !== r.hash)
        return {
          ok: false,
          checked: rows.indexOf(r),
          brokenAtSeq: Number(r.seq),
          reason: 'row content does not match its hash',
        };
      prev = r.hash;
    }
    return {ok: true, checked: rows.length};
  }

  /** The newest entry's number and hash, or null when the log is empty. A copy of this held outside the database shows a later rewrite of the log: a rewrite changes every hash after the first row it touches. */
  async head(): Promise<{seq: number; hash: string} | null> {
    const r = await one<{seq: string | number; hash: string}>(
      this.db,
      'SELECT seq, hash FROM audit_log WHERE agency_id=$1 ORDER BY seq DESC LIMIT 1',
      [this.agencyId],
    );
    return r ? {seq: Number(r.seq), hash: r.hash} : null;
  }

  async recent(limit = 200) {
    return q<{
      seq: number;
      ts: Date;
      actor_id: string | null;
      actor_roles: string | null;
      action: string;
      resource_type: string | null;
      resource_id: string | null;
      outcome: string;
      detail: string;
      hash: string;
    }>(
      this.db,
      'SELECT seq, ts, actor_id, actor_roles, action, resource_type, resource_id, outcome, detail, hash FROM audit_log WHERE agency_id=$1 ORDER BY seq DESC LIMIT $2',
      [this.agencyId, limit],
    );
  }
}
