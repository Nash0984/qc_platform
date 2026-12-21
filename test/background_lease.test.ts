// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that one server at a time runs each background job, that the job intervals are settings, and that the model monitoring timer runs its scheduled check.
 * @module background_lease.test
 * @see server/jobs/lease.ts
 * @remarks Data handled: job names and run ids only.
 * Access: test only.
 */
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openLocalDb } from "../server/db/client.js";
import {
  acquireLease,
  leasedTicks,
  releaseLease,
} from "../server/jobs/lease.js";
import { AgencyConfigSchema } from "../server/config.js";
import { loadStateConfig } from "../server/config.js";
import { startBackground } from "../server/background.js";
import type { FastifyInstance } from "fastify";

async function withDb(
  fn: (db: Awaited<ReturnType<typeof openLocalDb>>) => Promise<void>,
) {
  const dir = mkdtempSync(join(tmpdir(), "qcp-lease-"));
  const db = await openLocalDb(dir);
  try {
    await fn(db);
  } finally {
    await db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a job lease goes to one server at a time, frees on release, and frees on expiry", async () =>
  withDb(async (db) => {
    assert.equal(await acquireLease(db, "a1", "alerts", "server-1", 60), true);
    assert.equal(await acquireLease(db, "a1", "alerts", "server-2", 60), false);
    // Another job and another agency have their own lease.
    assert.equal(
      await acquireLease(db, "a1", "training", "server-2", 60),
      true,
    );
    assert.equal(await acquireLease(db, "a2", "alerts", "server-2", 60), true);
    // Only the holder can release.
    await releaseLease(db, "a1", "alerts", "server-2");
    assert.equal(await acquireLease(db, "a1", "alerts", "server-2", 60), false);
    await releaseLease(db, "a1", "alerts", "server-1");
    assert.equal(await acquireLease(db, "a1", "alerts", "server-2", 60), true);
    // A server that stopped mid-run loses the lease when it ends.
    await db.query(
      "UPDATE background_job_leases SET held_until = now() - interval '1 second' WHERE job='alerts' AND agency_id='a1'",
    );
    assert.equal(await acquireLease(db, "a1", "alerts", "server-1", 60), true);
  }));

test("a tick runs the job once across two servers, skips while it runs, and runs again after it ends", async () =>
  withDb(async (db) => {
    const errors: string[] = [];
    const log = (m: string) => errors.push(m);
    const one = leasedTicks(db, "a1", 60, log, "server-1");
    const two = leasedTicks(db, "a1", 60, log, "server-2");
    let runs = 0;
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const slow = one("alerts", async () => {
      runs++;
      await gate;
    });
    const other = two("alerts", () => {
      runs++;
      return Promise.resolve();
    });
    const first = slow();
    await new Promise((r) => setTimeout(r, 200));
    await slow(); // same server, still running
    await other(); // other server, lease held
    assert.equal(runs, 1);
    open();
    await first;
    await other(); // lease released, so the other server may run it now
    assert.equal(runs, 2);
    assert.deepEqual(errors, []);
  }));

test("a failed job is logged, releases its lease, and the next tick runs", async () =>
  withDb(async (db) => {
    const errors: string[] = [];
    const tick = leasedTicks(db, "a1", 60, (m) => errors.push(m), "server-1");
    let fail = true;
    const run = tick("alerts", () =>
      fail ? Promise.reject(new Error("boom")) : Promise.resolve(),
    );
    await run();
    assert.deepEqual(errors, ["alerts failed"]);
    fail = false;
    await run();
    assert.equal(errors.length, 1);
  }));

test("background intervals default to the earlier fixed values, accept an override, and refuse a slow expiry sweep", () => {
  const base = loadStateConfig("hosted-demonstration");
  assert.equal(base.background.intervalSeconds.breakGlassExpiry, 60);
  assert.equal(base.background.intervalSeconds.alerts, 900);
  assert.equal(base.background.intervalSeconds.flaggedCases, 3600);
  assert.equal(base.background.intervalSeconds.modelMonitoring, 86400);
  assert.equal(base.background.leaseSeconds, 900);
  const withBackground = (background: unknown) =>
    AgencyConfigSchema.safeParse({ ...base, background });
  const quick = withBackground({
    intervalSeconds: { alerts: 300 },
    leaseSeconds: 600,
  });
  assert.ok(quick.success);
  assert.equal(quick.data.background.intervalSeconds.alerts, 300);
  assert.equal(quick.data.background.intervalSeconds.accessChanges, 60);
  assert.equal(
    withBackground({ intervalSeconds: { breakGlassExpiry: 3600 } }).success,
    false,
  );
  assert.equal(
    withBackground({ intervalSeconds: { alerts: 1 } }).success,
    false,
  );
  assert.equal(
    withBackground({ intervalSeconds: { modelMonitoring: 60 } }).success,
    false,
    "monitoring judges whole months, so it runs at most hourly",
  );
  assert.equal(
    withBackground({ intervalSeconds: { modelMonitoring: 7200 } }).success,
    true,
  );
  assert.equal(withBackground({ leaseSeconds: 10 }).success, false);
});

test("the model monitoring timer runs the scheduled check through the lease, on its own setting", async () =>
  withDb(async (db) => {
    const cfg = loadStateConfig("hosted-demonstration");
    const calls: string[] = [];
    // Every other service is a stub whose methods do nothing; only the monitor records its call.
    const idle = new Proxy({}, { get: () => () => Promise.resolve(0) });
    const hooks: (() => Promise<void>)[] = [];
    const app = {
      log: { error: () => undefined },
      addHook: (_name: string, fn: () => Promise<void>) => hooks.push(fn),
    } as unknown as FastifyInstance;
    const before = process.env.QCP_SCHEDULER;
    process.env.QCP_SCHEDULER = "1";
    mock.timers.enable({ apis: ["setInterval"] });
    try {
      startBackground(app, {
        db,
        cfg,
        audit: idle,
        bg: idle,
        access: idle,
        notifySvc: idle,
        alertSvc: idle,
        qaFlags: idle,
        modelMonitoring: {
          runScheduled: () => {
            calls.push("runScheduled");
            return Promise.resolve();
          },
        },
      } as unknown as Parameters<typeof startBackground>[1]);
      mock.timers.tick(cfg.background.intervalSeconds.modelMonitoring * 1000);
      for (let i = 0; i < 200 && !calls.length; i++)
        await new Promise((r) => setImmediate(r));
      assert.deepEqual(calls, ["runScheduled"]);
    } finally {
      mock.timers.reset();
      for (const close of hooks) await close();
      if (before === undefined) delete process.env.QCP_SCHEDULER;
      else process.env.QCP_SCHEDULER = before;
    }
  }));
