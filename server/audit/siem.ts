// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Forwards security events, including privileged role requests and break-glass use, to the agency's logging collector as JSON lines over HTTPS, retrying failed batches up to a cap, and counting and reporting every dropped event and failed batch. The collector must be on the deployment's outboundHosts list (X-21.1).
 * @module audit/siem
 * @see DE-6.6 (named in this file); X-21.1
 * @remarks
 * Data handled: Sends actor, roles, action, resource type and id, outcome and time; never the detail field, which can hold case content. Protection: HTTPS only, optional bearer token.
 * Access: none - started by the server; no user calls it.
 */
import type { Audit } from "./chain.js";
import { checkOutbound } from "../outbound.js";

/** Audit actions that are security events: sign-in, accounts, privileged role requests (role_grant.*), the break-glass account (breakglass.*), settings, the audit log, sessions, rules, consent and the call center. */
/** The default time one send to the collector may take. */
const SEND_TIMEOUT_MS = 10_000;
const SECURITY =
  /^(auth\.|user\.|role_grant\.|breakglass\.|config\.|audit\.|session\.|rule\.|notify\.consent|call\.)/;

/** What the export has lost or failed to send since it started. A non-zero `dropped` means events the audit log holds never reached the collector. */
export interface SecurityExportStats {
  /** Events removed from the full buffer, oldest first, before they were sent. */
  dropped: number;
  /** Batches the collector refused or that could not be sent. They are kept and retried. */
  failedFlushes: number;
  /** The message of the latest failed batch, or null. It names no event content. */
  lastError: string | null;
  /** When the latest failed batch happened (ISO time), or null. */
  lastErrorAt: string | null;
}

/** A problem the export reports through `onProblem`, with the counters at that moment. */
interface SecurityExportProblem {
  kind: "dropped" | "flush_failed";
  message: string;
  stats: SecurityExportStats;
}

/**
 * DE-6.6: forward security events to the agency's logging system as JSON lines over HTTPS.
 * Sends who, what, when and the outcome. Never the detail field, which can hold case content.
 * Failed batches are kept (up to a cap) and retried, so a collector outage does not lose events.
 * When the buffer is full the oldest event is dropped; the drop and each failed batch are counted and reported through `onProblem` (drops once per interval; a failed batch on every failed attempt, so an outage reports once per interval until the collector answers), and `stats()` on the returned function reads the counters.
 */
export function startSecurityExport(
  audit: Audit,
  opts: {
    url: string;
    token?: string;
    intervalMs?: number;
    /** How long one send may take before it is cancelled and kept for the next try. The default is 10 seconds. */
    timeoutMs?: number;
    maxBuffer?: number;
    /** When set, the export adds a `audit.chain_checkpoint` event this often, while the log has grown: the newest entry number and hash. The collector keeps a copy outside the database, so a rewrite of the log shows. */
    checkpointMs?: number;
    fetchFn?: typeof fetch;
    /** X-21.1: the deployment's outboundHosts; the collector must be on it. */
    outboundHosts: readonly string[];
    /** Called for a failed batch and for events dropped since the last report. The server logs it. A callback that throws does not stop the export. */
    onProblem?: (p: SecurityExportProblem) => void;
  },
): (() => void) & { stats: () => SecurityExportStats } {
  if (!opts.url.startsWith("https://"))
    throw new Error(
      "The security event collector address must start with https://",
    );
  checkOutbound(opts.url, opts.outboundHosts);
  const buf: object[] = [];
  const cap = opts.maxBuffer ?? 10_000;
  const counters: SecurityExportStats = {
    dropped: 0,
    failedFlushes: 0,
    lastError: null,
    lastErrorAt: null,
  };
  let reportedDropped = 0;
  const report = (kind: SecurityExportProblem["kind"], message: string) => {
    try {
      opts.onProblem?.({ kind, message, stats: { ...counters } });
    } catch {
      // A failing report must not stop the export; the counters still hold the facts.
    }
  };
  audit.subscribe((r) => {
    if (!(
      r.outcome === "deny" ||
      r.outcome === "failure" ||
      SECURITY.test(r.action)
    ))
      return;
    if (buf.length >= cap) {
      buf.shift();
      counters.dropped++;
    }
    buf.push({
      ts: r.ts,
      actor: r.actor,
      roles: r.roles,
      action: r.action,
      resourceType: r.rtype,
      resourceId: r.rid,
      outcome: r.outcome,
    });
  });
  const f = opts.fetchFn ?? fetch;
  // One send at a time, so a slow collector cannot stack requests and events keep their order.
  let sending = false;
  const flush = async () => {
    if (sending) return;
    if (counters.dropped > reportedDropped) {
      const n = counters.dropped - reportedDropped;
      reportedDropped = counters.dropped;
      report(
        "dropped",
        `${n} security event${n === 1 ? " was" : "s were"} dropped because the buffer was full (${cap} events).`,
      );
    }
    if (!buf.length) return;
    const batch = buf.splice(0, 200);
    sending = true;
    try {
      checkOutbound(opts.url, opts.outboundHosts);
      const res = await f(opts.url, {
        method: "POST",
        headers: {
          "content-type": "application/x-ndjson",
          ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
        },
        body: batch.map((e) => JSON.stringify(e)).join("\n"),
        signal: AbortSignal.timeout(opts.timeoutMs ?? SEND_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`collector answered ${res.status}`);
    } catch (e) {
      buf.unshift(...batch);
      const message = e instanceof Error ? e.message : String(e);
      counters.failedFlushes++;
      counters.lastError = message;
      counters.lastErrorAt = new Date().toISOString();
      report("flush_failed", message);
    } finally {
      sending = false;
    }
  };
  const t = setInterval(() => {
    void flush();
  }, opts.intervalMs ?? 10_000);
  let lastCheckpoint = 0;
  const checkpoint = async () => {
    const head = await audit.head();
    if (!head || head.seq === lastCheckpoint) return;
    lastCheckpoint = head.seq;
    if (buf.length >= cap) {
      buf.shift();
      counters.dropped++;
    }
    buf.push({
      ts: new Date().toISOString(),
      actor: "system",
      roles: "",
      action: "audit.chain_checkpoint",
      resourceType: "audit_log",
      resourceId: String(head.seq),
      outcome: "success",
      headHash: head.hash,
    });
  };
  const c = opts.checkpointMs
    ? setInterval(() => {
        checkpoint().catch((e: unknown) =>
          report(
            "flush_failed",
            `audit checkpoint failed: ${e instanceof Error ? e.message : String(e)}`,
          ),
        );
      }, opts.checkpointMs)
    : undefined;
  const stop = () => {
    clearInterval(t);
    if (c) clearInterval(c);
  };
  return Object.assign(stop, { stats: () => ({ ...counters }) });
}
