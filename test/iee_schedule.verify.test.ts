// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that a scheduled extract load runs once a day after its set time, is logged, and can also be run on request (X-4.4).
 * @module iee_schedule.verify.test
 * @see X-4.4
 * @remarks
 * Data handled: test-generated household records; nothing real.
 * Access: the tests run as an agency administrator who writes the schedule and a director who turns it on and runs it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apiEnv } from "./support.js";
import { generate } from "./iee/composite.js";
import { MappingRegistry } from "../server/iee/field_mapping_approvals.js";
import { IeeExtractStore } from "../server/iee/saved_extracts.js";
import { IeeScheduleService } from "../server/iee/schedule.js";
import type { Principal } from "../server/policy/permissions.js";

const base = JSON.parse(
  readFileSync(
    new URL("../settings/iee/composite-test.json", import.meta.url),
    "utf8",
  ),
);

test("X-4.4: an enabled schedule loads its files once a day after its time, logs it, and runs again on request", async () => {
  const e = await apiEnv();
  const agency = e.cfg.agencyId;
  const mk = async (id: string, role: string): Promise<Principal> => {
    await e.db.query(
      "INSERT INTO users (id, agency_id, email, display_name, kind, status) VALUES ($1,$2,$3,$4,'human','active')",
      [id, agency, `${id}@example.test`, id],
    );
    await e.db.query(
      "INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2)",
      [id, role],
    );
    return {
      id,
      kind: "human",
      roles: [role],
      aal: 2,
      office: null,
      mfaAt: new Date(),
    };
  };
  const admin = await mk("s-adm", "system_admin"),
    dir = await mk("s-dir", "qc_director");
  const reg = new MappingRegistry(e.db, e.cfg, e.audit),
    store = new IeeExtractStore(e.db, e.cfg, e.audit);
  const { id: mid } = await reg.propose(admin, {
    stateCode: "DE",
    mapping: { ...base, id: "de-x", version: 1, state: "DE", testOnly: false },
    reason: "Mapping for the State extract layout",
  });
  await reg.decide(dir, mid, {
    approve: true,
    note: "Checked against the layout",
  });

  const root = mkdtempSync(join(tmpdir(), "sched-"));
  const g = generate("sched", 5);
  writeFileSync(join(root, "cases.txt"), g.cases);
  writeFileSync(join(root, "members.txt"), g.members);
  const svc = new IeeScheduleService(
    e.db,
    e.cfg,
    e.audit,
    reg,
    store,
    () => "77".repeat(32),
    () => ({ root, hosts: [], headers: {} }),
    () => {
      throw new Error("no network in tests");
    },
  );
  const { id } = await svc.create(admin, {
    stateCode: "DE",
    label: "Nightly DE load",
    kind: "path",
    casesSource: "cases.txt",
    membersSource: "members.txt",
    runAt: "06:30",
  });
  await svc.setEnabled(dir, id, true);
  const extracts = async () =>
    (
      await e.db.query<{ n: number }>(
        "SELECT count(*)::int n FROM iee_extracts",
      )
    ).rows[0].n;

  // Before its time: nothing runs.
  assert.deepEqual(await svc.runDue(new Date("2026-10-17T06:00:00Z")), {
    ran: 0,
    failed: 0,
  });
  assert.equal(await extracts(), 0);
  // After its time: it runs, loads 5 cases and logs the result.
  assert.deepEqual(await svc.runDue(new Date("2026-10-17T06:31:00Z")), {
    ran: 1,
    failed: 0,
  });
  assert.equal(await extracts(), 1);
  const [s] = await svc.list(dir);
  assert.equal(s.lastStatus, "ok");
  assert.equal(s.lastMessage, "Loaded 5 case(s); 0 row(s) rejected.");
  const logged = (
    await e.db.query<{ outcome: string }>(
      "SELECT outcome FROM audit_log WHERE action='iee.schedule.run' AND resource_id=$1",
      [id],
    )
  ).rows;
  assert.deepEqual(
    logged.map((r) => r.outcome),
    ["success"],
  );
  // Same day again: it does not run twice.
  assert.deepEqual(await svc.runDue(new Date("2026-10-17T18:00:00Z")), {
    ran: 0,
    failed: 0,
  });
  // On request: it runs now; the files are unchanged, so no second extract is stored.
  const r = await svc.runNow(dir, id);
  assert.equal(r.status, "unchanged");
  assert.equal(await extracts(), 1);
  // Next day it runs on schedule again.
  assert.deepEqual(await svc.runDue(new Date("2026-10-18T06:31:00Z")), {
    ran: 1,
    failed: 0,
  }); // Two timer ticks at the same moment start the load once.
  const tick = new Date("2026-10-19T06:31:00Z");
  const both = await Promise.all([svc.runDue(tick), svc.runDue(tick)]);
  assert.equal(both[0].ran + both[1].ran, 1);
});
