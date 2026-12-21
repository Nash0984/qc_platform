// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verification tests for the incident response record (notice clock and drill evidence) and for the training environment, which holds synthetic data only and cannot share a database with production.
 * @module ops.verify.test
 * @see DE-6.8; DE-10.7
 * @remarks
 * Data handled: synthetic test data only (demo users, fabricated households and incidents); the SSN-shaped value in one case is a fabricated pattern used to prove the scan finds it.
 * Access: enforced by the services under test; the tests run as administrator and reviewer roles.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { bootWorld, openTestDb, agencyDay } from "./support.js";
import { workCase } from "./case_work_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { createTestActor } from "./actor_fixture.js";
import {
  OpsService,
  assertDeployment,
  scanForProductionIdentifiers,
} from "../server/domain/ops.js";
import { loadStateConfig } from "../server/config.js";

const H = 3_600_000;
const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
const today = () => agencyDay();

async function world() {
  const w = await bootWorld();
  const admin = await createTestActor(w, {
    email: "ops-admin@example.test",
    name: "Test Operations Administrator",
    roles: ["system_admin"],
  });
  const reviewer = await createTestActor(w, {
    email: "ops-reviewer@example.test",
    name: "Test Reviewer",
    roles: ["qc_reviewer"],
  });
  const ops = new OpsService(w.db, w.cfg, w.audit);
  const P = (role: "admin" | "reviewer") =>
    role === "admin" ? admin.principal : reviewer.principal;
  return { ...w, ops, P };
}
const incident = (over: Record<string, unknown> = {}) => ({
  detectedAt: iso(2 * H),
  severity: "high",
  involvesClientData: true,
  summary: "Tabletop exercise: a lost laptop holds a case export.",
  ...over,
});

test("DE-6.8: an incident is recorded with the time the State must be told, 24 hours after detection by default", async () => {
  const w = await world();
  const admin = w.P("admin");
  const detected = iso(2 * H);
  const { id } = await w.ops.openIncident(
    admin,
    incident({ detectedAt: detected }),
  );
  const [row] = await w.ops.incidents(admin);
  assert.equal(row.id, id);
  assert.equal(row.severity, "high");
  assert.equal(row.involvesClientData, true);
  assert.equal(
    new Date(row.noticeDueAt).getTime() - new Date(detected).getTime(),
    24 * H,
  );
  assert.equal(row.notice, "Notice due");
  assert.equal(row.closed, false);
  // Left unreported past the deadline, it shows as overdue and counts in the status.
  await w.ops.openIncident(
    admin,
    incident({
      detectedAt: iso(30 * H),
      summary: "Tabletop exercise: a mailing went to the wrong address.",
    }),
  );
  const rows = await w.ops.incidents(admin);
  assert.deepEqual(rows.map((r) => r.notice).sort(), [
    "Notice due",
    "Notice overdue",
  ]);
  assert.equal((await w.ops.status(admin)).incidents.overdue, 1);
});

test("DE-6.8: telling the State in time, or late, is recorded once; a closed incident takes no more updates", async () => {
  const w = await world();
  const admin = w.P("admin");
  const a = await w.ops.openIncident(
    admin,
    incident({ detectedAt: iso(30 * H) }),
  );
  const b = await w.ops.openIncident(
    admin,
    incident({ detectedAt: iso(30 * H) }),
  );
  await w.ops.updateIncident(admin, a.id, {
    kind: "state_notified",
    at: iso(20 * H),
    note: "Told by phone and email to the State contact.",
  });
  await w.ops.updateIncident(admin, b.id, {
    kind: "state_notified",
    at: iso(2 * H),
    note: "Told by phone and email to the State contact.",
  });
  const by = Object.fromEntries(
    (await w.ops.incidents(admin)).map((r) => [r.id, r.notice]),
  );
  assert.deepEqual(by, {
    [a.id]: "State told in time",
    [b.id]: "State told late",
  });
  assert.equal((await w.ops.status(admin)).incidents.overdue, 0);
  await assert.rejects(
    w.ops.updateIncident(admin, a.id, {
      kind: "state_notified",
      at: iso(1 * H),
      note: "Told them again by letter.",
    }),
    (e: { code?: string }) => e.code === "already_notified",
  );
  await w.ops.updateIncident(admin, a.id, {
    kind: "closed",
    at: iso(1 * H),
    note: "Cause fixed and reviewed.",
  });
  await assert.rejects(
    w.ops.updateIncident(admin, a.id, {
      kind: "note",
      at: iso(1 * H),
      note: "A late note after close.",
    }),
    (e: { code?: string }) => e.code === "closed",
  );
  assert.equal(
    (await w.ops.incidents(admin)).find((r) => r.id === a.id)!.closed,
    true,
  );
});

test("DE-6.8: the notice period is a setting; a State that agrees 4 hours gets a 4 hour clock", async () => {
  const w = await world();
  const admin = w.P("admin");
  await w.ops.setTarget(admin, {
    name: "incident_notify_hours",
    value: 4,
    agreementRef: "Agreement section 9.2",
    agreedOn: "2026-09-01",
  });
  const detected = iso(5 * H);
  await w.ops.openIncident(admin, incident({ detectedAt: detected }));
  const [row] = await w.ops.incidents(admin);
  assert.equal(
    new Date(row.noticeDueAt).getTime() - new Date(detected).getTime(),
    4 * H,
  );
  assert.equal(row.notice, "Notice overdue");
});

test("DE-6.8: a tabletop exercise is recorded as evidence and judged against the notice period and the yearly interval", async () => {
  const w = await world();
  const admin = w.P("admin");
  assert.equal(
    (await w.ops.status(admin)).incidentDrill.status,
    "no drill on file",
  );
  const drill = (over: Record<string, unknown> = {}) => ({
    kind: "incident_drill",
    performedOn: today(),
    performedBy: "Security manager",
    result: "pass",
    notifyMinutes: 90,
    reportRef: "Tabletop report 2026-10",
    summary: "Tabletop exercise: lost laptop with a case export.",
    ...over,
  });
  await w.ops.recordEvidence(admin, drill());
  const ok = (await w.ops.status(admin)).incidentDrill as {
    notifyMinutes: number;
    ref: string;
    status: string;
  };
  assert.equal(ok.notifyMinutes, 90);
  assert.equal(ok.ref, "Tabletop report 2026-10");
  assert.equal(ok.status, "meets target (provisional target)");
  // 1500 minutes is over the 24 hour (1440 minute) limit.
  await w.ops.recordEvidence(
    admin,
    drill({ notifyMinutes: 1500, reportRef: "Tabletop report 2026-10b" }),
  );
  assert.equal(
    (await w.ops.status(admin)).incidentDrill.status,
    "does not meet target (provisional target)",
  );
  // A drill older than a year is out of date even if it was fast.
  const old = agencyDay(-400);
  const w2 = await world();
  await w2.ops.recordEvidence(w2.P("admin"), drill({ performedOn: old }));
  assert.equal(
    (await w2.ops.status(w2.P("admin"))).incidentDrill.status,
    "does not meet target (provisional target)",
  );
  // A drill must say how long notice took.
  await assert.rejects(
    w.ops.recordEvidence(admin, drill({ notifyMinutes: undefined })),
    (e: { code?: string }) => e.code === "needs_time",
  );
});

test("DE-6.8: only an operations manager records incidents; times cannot be in the future or before detection", async () => {
  const w = await world();
  const admin = w.P("admin"),
    rev = w.P("reviewer");
  await assert.rejects(
    w.ops.openIncident(rev, incident()),
    (e: { status?: number }) => e.status === 403,
  );
  await assert.rejects(
    w.ops.incidents(rev),
    (e: { status?: number }) => e.status === 403,
  );
  await assert.rejects(
    w.ops.openIncident(
      admin,
      incident({ detectedAt: new Date(Date.now() + 3 * H).toISOString() }),
    ),
    (e: { code?: string }) => e.code === "future",
  );
  const { id } = await w.ops.openIncident(
    admin,
    incident({ detectedAt: iso(5 * H) }),
  );
  await assert.rejects(
    w.ops.updateIncident(admin, id, {
      kind: "state_notified",
      at: iso(6 * H),
      note: "Told before it was found?",
    }),
    (e: { code?: string }) => e.code === "before_detected",
  );
  assert.equal((await w.audit.verify()).ok, true);
});

// ---- DE-10.7 ----

test("DE-10.7: the training environment is isolated and contains only test-marked records", async () => {
  const t = loadStateConfig("training");
  assert.equal(t.environment, "training");
  assert.equal(t.agencyId, "training-state");
  const w = await bootWorld(undefined, "training");
  assert.equal(w.cfg.agencyId, "training-state");
  const scenario = await createCaseEligibilityScenario(w, { caseCount: 6 });
  const policy = await createTestActor(w, {
    email: "policy-staff@example.test",
    name: "Test Policy Staff",
    roles: ["policy_staff"],
  });
  for (const [index, id] of scenario.caseIds.entries())
    await w.db.query("UPDATE cases SET case_number=$2 WHERE id=$1", [
      id,
      `SYN-TRAINING-${index + 1}`,
    ]);
  const scan = await scanForProductionIdentifiers(w.db, w.cfg);
  assert.deepEqual(
    [
      scan.clean,
      scan.casesNotMarkedSynthetic,
      scan.casesWithSsnPattern,
      scan.usersWithRealLookingEmail,
    ],
    [true, 0, 0, 0],
  );
  const cases = (
    await w.db.query<{ n: number }>("SELECT count(*)::int n FROM cases")
  ).rows[0].n;
  assert.equal(cases, 6);
  const emails = (
    await w.db.query<{ email: string }>("SELECT email FROM users")
  ).rows.map((r) => r.email);
  assert.equal(emails.length, 6);
  assert.ok(
    emails.every((e) =>
      /@(demo\.example|example\.invalid|example\.test)$/.test(e),
    ),
    emails.join(","),
  );
  // The scan is not a rubber stamp: a real-looking case number, an SSN-shaped value and a real-looking email each fail it.
  await w.db.query(
    "UPDATE cases SET case_number='12345678' WHERE id=(SELECT id FROM cases LIMIT 1)",
  );
  await w.db.query(
    "UPDATE cases SET data = data || ' 123-45-6789' WHERE id=(SELECT id FROM cases ORDER BY id LIMIT 1)",
  );
  await w.db.query("UPDATE users SET email='someone@gmail.com' WHERE id=$1", [
    policy.id,
  ]);
  const bad = await scanForProductionIdentifiers(w.db, w.cfg);
  assert.equal(bad.clean, false);
  assert.ok(bad.casesNotMarkedSynthetic >= 1);
  assert.ok(bad.casesWithSsnPattern >= 1);
  assert.equal(bad.usersWithRealLookingEmail, 1);
});

test("DE-10.7: a trainee works a case in the training database; no production database is touched and none can be shared", async () => {
  const w = await bootWorld(undefined, "training");
  const scenario = await createCaseEligibilityScenario(w, {
    caseCount: 4,
    sampleMonth: "2026-09",
    authorizedCents: 29_800,
  });
  const trainee = await w.auth.principalOf(
    scenario.ids.reviewerOne,
    2,
    new Date(),
  );
  const mine = (await w.svc.list(trainee))[0];
  const done = await workCase(w.svc, trainee, mine.id);
  assert.equal(done.summary.stageName, "Supervisory review");
  // Every row the work wrote belongs to the training agency.
  for (const t of ["users", "cases", "audit_log", "case_events"]) {
    const other = (
      await w.db.query<{ n: number }>(
        `SELECT count(*)::int n FROM ${t} WHERE agency_id <> 'training-state'`,
      )
    ).rows[0].n;
    assert.equal(other, 0, t);
  }
  assert.ok(
    (
      await w.db.query<{ n: number }>(
        "SELECT count(*)::int n FROM case_events WHERE case_id=$1",
        [mine.id],
      )
    ).rows[0].n >= 4,
  );
  // A separate production-side database saw none of it.
  const prod = await openTestDb({
    ...loadStateConfig(),
    environment: "production",
    agencyId: "de",
  });
  for (const t of ["users", "cases", "audit_log", "case_events"])
    assert.equal(
      (await prod.query<{ n: number }>(`SELECT count(*)::int n FROM ${t}`))
        .rows[0].n,
      0,
      t,
    );
  // The training database is marked, and refuses to start under a production configuration.
  const marker = (
    await w.db.query<{ environment: string; agency_id: string }>(
      "SELECT environment, agency_id FROM deployment_marker",
    )
  ).rows[0];
  assert.deepEqual(
    [marker.environment, marker.agency_id],
    ["training", "training-state"],
  );
  await assert.rejects(
    assertDeployment(w.db, {
      ...w.cfg,
      environment: "production",
      agencyId: "de",
    }),
    /Refusing to start: this database is the training database for "training-state"/,
  );
  await assert.rejects(
    assertDeployment(w.db, { ...w.cfg, environment: "production" }),
    /Refusing to start/,
  );
  // And a production-marked database refuses a training configuration.
  const productionMarker = (
    await prod.query<{ environment: string; agency_id: string }>(
      "SELECT environment, agency_id FROM deployment_marker",
    )
  ).rows[0];
  assert.deepEqual(
    [productionMarker.environment, productionMarker.agency_id],
    ["production", "de"],
  );
  await assert.rejects(
    assertDeployment(prod, w.cfg),
    /this database is the production database for "de"/,
  );
});
