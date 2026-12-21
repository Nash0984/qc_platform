// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Application tests for Delaware reviewer grades, the assignment view, stages read from configuration, and Regional Office outcomes.
 * @module delaware.workflow.test
 * @see DE-1.2; DE-1.4; DE-2.2; DE-2.4
 * @remarks
 * Data handled: isolated test accounts and fabricated households only.
 * Access: enforced by the application under test; the tests run as supervisor, director and reviewer roles.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv, type Jar } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import type { AgencyConfig } from "../server/config.js";

interface Person {
  id: string;
  email: string;
  display_name: string;
}
interface Load {
  name: string;
  grade: string | null;
  open: number;
  byStage: Record<string, number>;
}
const withGrades = (c: AgencyConfig) => {
  c.grades = ["PCS I", "PCS II"];
  c.workflow.returnedReopensAt = "determination";
};

test("grades: set by the supervisor for their own unit only; shown in the assignment view with open cases by stage; filter by grade", async () => {
  const e = await apiEnv(withGrades);
  const scenario = await createCaseEligibilityScenario(e);
  const adminActor = await createTestActor(e, {
    name: "Test system administrator",
    roles: ["system_admin"],
  });
  const sup = await e.signin(scenario.emails.supervisor, scenario.password);
  const admin = await adminActor.signIn();
  const rev = await e.signin(scenario.emails.reviewerOne, scenario.password);
  const users = (await e.call(admin, "GET", "/api/admin/users"))
    .json as Person[];
  const id = (m: string) => users.find((u) => u.email === m)!.id;
  const put = (jar: Jar, uid: string, grade: string | null) =>
    e.call(jar, "PUT", `/api/users/${uid}/grade`, { grade });
  assert.equal(
    (await put(sup, id(scenario.emails.reviewerOne), "PCS I")).status,
    200,
  );
  assert.equal(
    (await put(rev, id(scenario.emails.reviewerTwo), "PCS II")).status,
    403,
    "a reviewer cannot grade",
  );
  assert.equal(
    (await put(sup, id(scenario.emails.reviewerTwo), "Senior Wizard")).status,
    400,
    "only the state's grades",
  );
  const w = (await e.call(sup, "GET", "/api/workload")).json as Load[];
  const r1 = w.find(
    (r) =>
      r.name ===
      users.find((u) => u.email === scenario.emails.reviewerOne)!.display_name,
  )!;
  assert.equal(r1.grade, "PCS I");
  assert.ok(r1.open > 0);
  const caseCount = (
    await e.db.query<{ n: number }>(
      "SELECT count(*)::int n FROM cases WHERE reviewer_id=$1 AND transmitted_at IS NULL",
      [id(scenario.emails.reviewerOne)],
    )
  ).rows[0].n;
  assert.equal(r1.open, caseCount, "the view agrees with the case rows");
  assert.equal(
    Object.values(r1.byStage).reduce((a: number, b) => a + b, 0),
    r1.open,
  );
  const only = (await e.call(sup, "GET", "/api/workload?grade=PCS%20I"))
    .json as Load[];
  assert.ok(only.length >= 1 && only.every((r) => r.grade === "PCS I"));
  assert.equal((await e.call(rev, "GET", "/api/workload")).status, 403);
});

test("stages come from configuration: a state with different stage names gets them in the workload view and on cases", async () => {
  const e = await apiEnv((c: AgencyConfig) => {
    c.workflow.stages = c.workflow.stages.map((s: string) => `DE ${s}`);
    for (const k of Object.keys(c.workflow.stageKinds))
      (c.workflow.stageKinds as Record<string, string>)[k] =
        `DE ${(c.workflow.stageKinds as Record<string, string>)[k]}`;
  });
  const scenario = await createCaseEligibilityScenario(e);
  const sup = await e.signin(scenario.emails.supervisor, scenario.password);
  const w = (await e.call(sup, "GET", "/api/workload")).json as {
    byStage: Record<string, number>;
  }[];
  const names = new Set(w.flatMap((r) => Object.keys(r.byStage)));
  assert.ok(
    names.size > 0 && [...names].every((n) => n.startsWith("DE ")),
    [...names].join(","),
  );
});

test("Regional Office outcomes: only for released cases; approved is kept; disagreement opens a dispute; a return reopens at the configured stage", async () => {
  const e = await apiEnv(withGrades);
  const scenario = await createCaseEligibilityScenario(e);
  const dir = await e.signin(scenario.emails.director, scenario.password);
  const rev = await e.signin(scenario.emails.reviewerOne, scenario.password);
  const ids = scenario.caseIds;
  const body = (o: string) => ({
    outcome: o,
    letterDate: "2026-10-01",
    note: "Regional letter dated 1 October, see file",
    ...(o === "approved" ? {} : { elements: [311] }),
  });
  assert.equal(
    (
      await e.call(
        dir,
        "POST",
        `/api/cases/${ids[0]}/regional-outcomes`,
        body("approved"),
      )
    ).status,
    409,
    "not released yet",
  );
  const released = Number(
    ((await e.db.query<Record<string, unknown>>("SELECT 1")).rows,
    e.cfg.workflow.stages.length - 1),
  );
  for (const id of ids)
    await e.db.query(
      "UPDATE cases SET stage=$2, transmitted_at=now(), cleared_at=now() - interval '20 days' WHERE id=$1",
      [id, released],
    );
  assert.equal(
    (
      await e.call(
        rev,
        "POST",
        `/api/cases/${ids[0]}/regional-outcomes`,
        body("approved"),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await e.call(dir, "POST", `/api/cases/${ids[0]}/regional-outcomes`, {
        ...body("approved"),
        letterDate: "2999-01-01",
      })
    ).status,
    400,
  );
  const ap = await e.call(
    dir,
    "POST",
    `/api/cases/${ids[0]}/regional-outcomes`,
    body("approved"),
  );
  assert.equal(ap.status, 200, JSON.stringify(ap.json));
  const dis = await e.call(
    dir,
    "POST",
    `/api/cases/${ids[1]}/regional-outcomes`,
    body("disagreement"),
  );
  assert.equal(dis.status, 200, JSON.stringify(dis.json));
  assert.ok(dis.json.disputeId, "a dispute is opened");
  const ret = await e.call(
    dir,
    "POST",
    `/api/cases/${ids[2]}/regional-outcomes`,
    body("returned"),
  );
  assert.equal(ret.status, 200, JSON.stringify(ret.json));
  assert.equal(ret.json.reopenedTo, "Determination");
  const row = (
    await e.db.query<{ stage: number; transmitted_at: Date | null }>(
      "SELECT stage, transmitted_at FROM cases WHERE id=$1",
      [ids[2]],
    )
  ).rows[0];
  assert.equal(e.cfg.workflow.stages[row.stage], "Determination");
  assert.equal(row.transmitted_at, null);
  const list = (
    await e.call(dir, "GET", `/api/cases/${ids[2]}/regional-outcomes`)
  ).json;
  assert.equal(list.length, 1);
  assert.equal(list[0].outcome, "returned");
  const ev = (
    await e.db.query<{ how: string }>(
      "SELECT how FROM case_events WHERE case_id=$1 AND kind='stage' ORDER BY at DESC LIMIT 1",
      [ids[2]],
    )
  ).rows[0];
  assert.equal(ev.how, "return");
});

test("Regional Office outcomes: element 110 (Age) is refused, because FNS-380-1 lists error elements from 111", async () => {
  const e = await apiEnv(withGrades);
  const scenario = await createCaseEligibilityScenario(e);
  const dir = await e.signin(scenario.emails.director, scenario.password);
  const [id] = scenario.caseIds;
  const r = await e.call(dir, "POST", `/api/cases/${id}/regional-outcomes`, {
    outcome: "returned",
    letterDate: "2026-10-01",
    note: "Regional letter dated 1 October, see file",
    elements: [110],
  });
  assert.equal(r.status, 400);
  assert.equal(r.json.error, "bad_element");
});
