// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Forwards security events, including privileged role requests and break-glass use, to the agency's logging collector as JSON lines over HTTPS, retrying failed batches up to a cap. The collector must be on the deployment's outboundHosts list (X-21.1).
 * @module audit/siem
 * @see DE-6.6 (named in this file); X-21.1
 * @remarks
 * Data handled: Sends actor, roles, action, resource type and id, outcome and time; never the detail field, which can hold case content. Protection: HTTPS only, optional bearer token.
 * Access: none - started by the server; no user calls it.
 */
import type {Audit} from './chain.js';
import {checkOutbound} from '../outbound.js';

/** Audit actions that are security events: sign-in, accounts, privileged role requests (role_grant.*), the break-glass account (breakglass.*), settings, the audit log, sessions, rules, consent and the call center. */
const SECURITY =
  /^(auth\.|user\.|role_grant\.|breakglass\.|config\.|audit\.|session\.|rule\.|notify\.consent|call\.)/;

/**
 * DE-6.6: forward security events to the agency's logging system as JSON lines over HTTPS.
 * Sends who, what, when and the outcome. Never the detail field, which can hold case content.
 * Failed batches are kept (up to a cap) and retried, so a collector outage does not lose events.
 */
export function startSecurityExport(
  audit: Audit,
  opts: {
    url: string;
    token?: string;
    intervalMs?: number;
    maxBuffer?: number;
    fetchFn?: typeof fetch;
    /** X-21.1: the deployment's outboundHosts; the collector must be on it. */
    outboundHosts: readonly string[];
  },
): () => void {
  if (!opts.url.startsWith('https://'))
    throw new Error(
      'The security event collector address must start with https://',
    );
  checkOutbound(opts.url, opts.outboundHosts);
  const buf: object[] = [];
  const cap = opts.maxBuffer ?? 10_000;
  audit.subscribe(r => {
    if (!(
      r.outcome === 'deny' ||
      r.outcome === 'failure' ||
      SECURITY.test(r.action)
    ))
      return;
    if (buf.length >= cap) buf.shift();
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
  const flush = async () => {
    if (!buf.length) return;
    const batch = buf.splice(0, 200);
    try {
      checkOutbound(opts.url, opts.outboundHosts);
      const res = await f(opts.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-ndjson',
          ...(opts.token ? {authorization: `Bearer ${opts.token}`} : {}),
        },
        body: batch.map(e => JSON.stringify(e)).join('\n'),
      });
      if (!res.ok) throw new Error(`collector answered ${res.status}`);
    } catch {
      buf.unshift(...batch);
    }
  };
  const t = setInterval(() => {
    void flush();
  }, opts.intervalMs ?? 10_000);
  return () => {
    clearInterval(t);
  };
}
