// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves the security event export never loses an event without a trace: a full buffer counts each dropped event, a refused batch is counted with its reason and kept for the next try, and a failing report callback does not stop the export.
 * @module audit.siem.test
 * @see DE-6.6 (named in this file)
 * @remarks
 * Data handled: synthetic security events only; no personal data.
 * Access: none - drives the export with a stand-in audit log and a stand-in collector.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import type { Audit } from "../server/audit/chain.js";
import { startSecurityExport } from "../server/audit/siem.js";

type Row = Parameters<Parameters<Audit["subscribe"]>[0]>[0];
const row = (n: number): Row => ({
  ts: new Date(2026, 10, 30, 0, 0, n).toISOString(),
  actor: "u1",
  roles: "qc_reviewer",
  action: "auth.login",
  rtype: "user",
  rid: `r${n}`,
  outcome: "failure",
});
/** An audit log that only hands the export its listener, so the test sends events itself. */
function stubAudit() {
  let listener: ((r: Row) => void) | undefined;
  const audit = {
    subscribe: (fn: (r: Row) => void) => {
      listener = fn;
    },
  } as unknown as Audit;
  return { audit, emit: (n: number) => listener!(row(n)) };
}
async function until(done: () => boolean) {
  for (let i = 0; i < 200 && !done(); i++) await sleep(10);
  assert.ok(done(), "timed out waiting");
}
const HOSTS = ["collector.example"];
const URL_ = "https://collector.example/in";

test("DE-6.6: a full buffer drops the oldest event, counts it and reports it", async () => {
  const { audit, emit } = stubAudit();
  const problems: { kind: string; message: string }[] = [];
  const sent: string[] = [];
  const stop = startSecurityExport(audit, {
    url: URL_,
    intervalMs: 30,
    maxBuffer: 3,
    outboundHosts: HOSTS,
    fetchFn: ((_u: string, init?: RequestInit) => {
      sent.push(init!.body as string);
      return Promise.resolve({ ok: true, status: 200 });
    }) as unknown as typeof fetch,
    onProblem: (p) => problems.push(p),
  });
  for (let n = 0; n < 5; n++) emit(n); // all five before the first tick
  assert.equal(stop.stats().dropped, 2);
  await until(() => problems.length > 0 && sent.length > 0);
  stop();
  assert.equal(problems[0].kind, "dropped");
  assert.match(problems[0].message, /^2 security events were dropped/);
  const resources = sent.join("\n").match(/"resourceId":"r\d"/g);
  assert.deepEqual(
    resources,
    ['"resourceId":"r2"', '"resourceId":"r3"', '"resourceId":"r4"'],
    "the two oldest are the ones lost",
  );
  assert.equal(
    problems.length,
    1,
    "one report per interval, not one per event",
  );
});

test("DE-6.6: a refused batch is counted with its reason, kept, and sent when the collector is back", async () => {
  const { audit, emit } = stubAudit();
  const problems: { kind: string; message: string; failed: number }[] = [];
  let up = false;
  const sent: string[] = [];
  const stop = startSecurityExport(audit, {
    url: URL_,
    intervalMs: 20,
    outboundHosts: HOSTS,
    fetchFn: ((_u: string, init?: RequestInit) => {
      if (!up) return Promise.resolve({ ok: false, status: 503 });
      sent.push(init!.body as string);
      return Promise.resolve({ ok: true, status: 200 });
    }) as unknown as typeof fetch,
    onProblem: (p) =>
      problems.push({
        kind: p.kind,
        message: p.message,
        failed: p.stats.failedFlushes,
      }),
  });
  emit(1);
  await until(() => problems.length >= 2);
  assert.equal(problems[0].kind, "flush_failed");
  assert.equal(problems[0].message, "collector answered 503");
  assert.equal(problems[0].failed, 1);
  assert.ok(stop.stats().failedFlushes >= 2, "each failed batch is counted");
  assert.equal(stop.stats().lastError, "collector answered 503");
  assert.match(String(stop.stats().lastErrorAt), /^2026-|^20\d\d-/);
  assert.equal(stop.stats().dropped, 0, "a refused batch is kept, not dropped");
  up = true;
  await until(() => sent.length > 0);
  stop();
  assert.match(sent[0], /"resourceId":"r1"/, "the kept event arrived");
});

test("DE-6.6: a report callback that throws does not stop the export", async () => {
  const { audit, emit } = stubAudit();
  let up = false;
  const sent: string[] = [];
  const stop = startSecurityExport(audit, {
    url: URL_,
    intervalMs: 20,
    outboundHosts: HOSTS,
    fetchFn: (() => {
      if (!up) return Promise.reject(new Error("connection refused"));
      sent.push("ok");
      return Promise.resolve({ ok: true, status: 200 });
    }) as unknown as typeof fetch,
    onProblem: () => {
      throw new Error("logger broke");
    },
  });
  emit(1);
  await until(() => stop.stats().failedFlushes >= 1);
  assert.equal(stop.stats().lastError, "connection refused");
  up = true;
  await until(() => sent.length > 0);
  stop();
});

test("a collector that never answers is cut off after the timeout and never gets two sends at once", async () => {
  const { audit, emit } = stubAudit();
  let open = 0;
  let mostOpen = 0;
  const stop = startSecurityExport(audit, {
    url: URL_,
    intervalMs: 10,
    timeoutMs: 40,
    outboundHosts: HOSTS,
    fetchFn: ((_u: string, init?: RequestInit) => {
      open++;
      mostOpen = Math.max(mostOpen, open);
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          open--;
          reject(new Error("the collector did not answer in time"));
        });
      });
    }) as unknown as typeof fetch,
  });
  emit(1);
  await until(() => stop.stats().failedFlushes >= 2);
  stop();
  assert.equal(mostOpen, 1);
  assert.match(stop.stats().lastError ?? "", /did not answer/);
});

test("S6: a checkpoint of the newest entry goes to the collector once per new entry, so a rewritten log no longer matches the copy held outside the database", async () => {
  const sent: string[] = [];
  let head: { seq: number; hash: string } | null = null;
  const audit = {
    subscribe: () => undefined,
    head: () => Promise.resolve(head),
  } as unknown as Audit;
  const stop = startSecurityExport(audit, {
    url: URL_,
    intervalMs: 20,
    checkpointMs: 20,
    outboundHosts: HOSTS,
    fetchFn: ((_u: string, init?: RequestInit) => {
      sent.push(init!.body as string);
      return Promise.resolve({ ok: true, status: 200 });
    }) as unknown as typeof fetch,
  });
  const checkpoints = () =>
    sent
      .join("\n")
      .split("\n")
      .filter((l) => l.includes("audit.chain_checkpoint"))
      .map((l) => JSON.parse(l) as { resourceId: string; headHash: string });
  await sleep(100);
  assert.deepEqual(checkpoints(), [], "an empty log sends nothing");
  head = { seq: 7, hash: "a".repeat(64) };
  await until(() => checkpoints().length === 1);
  await sleep(100);
  assert.equal(checkpoints().length, 1, "no new entry, no new checkpoint");
  head = { seq: 9, hash: "b".repeat(64) };
  await until(() => checkpoints().length === 2);
  stop();
  assert.deepEqual(
    checkpoints().map((c) => [c.resourceId, c.headHash]),
    [
      ["7", "a".repeat(64)],
      ["9", "b".repeat(64)],
    ],
  );
});
