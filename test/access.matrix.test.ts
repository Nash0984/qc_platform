// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Signs in as each role over HTTP and checks who may see and change which cases, against what the specification and design documents say, not against what the code happens to do. Two supervisors with their own reviewers and an unassigned case make the unit boundaries real.
 * @module access.matrix.test
 * @see DE-1.3, DE-8.1, DQ-1, DQ-5, DO-4.2 (spec baseline); docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: synthetic demo cases and users only; the test also checks that a refused request does not echo the case number back.
 * Access: none - this test exercises the access rules; it signs in as each demo role.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor, type TestActor } from "./actor_fixture.js";
import { installRuleFixture } from "./rule_fixture.js";
import { readRuleFiles } from "../server/rules/store.js";
import { q } from "../server/db/client.js";
import { workCase } from "./case_work_fixture.js";

type Jar = Awaited<ReturnType<Awaited<ReturnType<typeof apiEnv>>["signin"]>>;

async function world() {
  const env = await apiEnv();
  await installRuleFixture(
    env,
    readRuleFiles().map(({ rule }) => rule),
  );
  const actors = new Map<string, TestActor>();
  const createActor = async (
    email: string,
    name: string,
    roles: string[],
    extra: Record<string, unknown> = {},
  ) => {
    const actor = await createTestActor(env, {
      email,
      name,
      roles,
      office: "Test QC Unit",
      ...extra,
    });
    actors.set(email, actor);
    return actor;
  };
  const supervisor = await createActor(
    "supervisor@demo.example",
    "Test Supervisor One",
    ["qc_supervisor"],
  );
  const supervisor2 = await createActor(
    "supervisor2@demo.example",
    "Test Supervisor Two",
    ["qc_supervisor"],
  );
  const reviewer1 = await createActor(
    "reviewer1@demo.example",
    "Test Reviewer One",
    ["qc_reviewer"],
    { supervisorId: supervisor.id },
  );
  const reviewer2 = await createActor(
    "reviewer2@demo.example",
    "Test Reviewer Two",
    ["qc_reviewer"],
    { supervisorId: supervisor.id },
  );
  const reviewer3 = await createActor(
    "reviewer3@demo.example",
    "Test Reviewer Three",
    ["qc_reviewer"],
    { supervisorId: supervisor2.id },
  );
  await createActor("director@demo.example", "Test Director", ["qc_director"]);
  await createActor("fns@demo.example", "Test FNA Reviewer", ["fna_reviewer"]);
  await createActor("admin@demo.example", "Test Administrator", [
    "system_admin",
  ]);
  await createActor("auditor@demo.example", "Test Security Auditor", [
    "security_auditor",
  ]);
  const adapterActor = await createTestActor(env, {
    email: "ies-extract@demo.example",
    name: "Test Case Intake Adapter",
    kind: "service",
    roles: ["service_adapter"],
  });
  const caseInput = (index: number) => ({
    reviewNo: String(600000 + index),
    caseNumber: `TST-ACCESS-${index}`,
    type: "Active" as const,
    sampleMonth: "2026-10",
    office: "Test QC Unit",
    face: {
      head: `Test household ${index}`,
      program: "SNAP",
      hh: 1,
      participation: "Participating",
      address: `${100 + index} Test Avenue, Test City`,
    },
    ew: {
      hh: 1,
      ed: false,
      cat: false,
      earned: 0,
      unearned: 0,
      medical: 0,
      depcare: 0,
      child: 0,
      rent: 0,
      util: 0,
      homeless: false,
    },
    authorized: { cents: 19_800 },
  });
  const caseA = await env.svc.intake(adapterActor.principal, caseInput(1));
  const caseB = await env.svc.intake(adapterActor.principal, caseInput(2));
  const caseC = await env.svc.intake(adapterActor.principal, caseInput(3));
  const caseU = await env.svc.intake(adapterActor.principal, caseInput(4));
  await env.svc.assign(supervisor.principal, caseA, reviewer1.id);
  await env.svc.assign(supervisor.principal, caseB, reviewer2.id);
  await env.svc.assign(supervisor2.principal, caseC, reviewer3.id);
  const P = (email: string) => Promise.resolve(actors.get(email)!.principal);
  const rows = await q<{
    id: string;
    case_number: string;
    email: string | null;
  }>(
    env.db,
    "SELECT c.id, c.case_number, u.email FROM cases c LEFT JOIN users u ON u.id=c.reviewer_id",
  );
  const by = (email: string | null) =>
    rows.filter((r) => r.email === email).map((r) => r.id);
  const num = new Map(rows.map((r) => [r.id, r.case_number]));
  const all = rows.map((r) => r.id);
  const own = {
    r1: by("reviewer1@demo.example"),
    r2: by("reviewer2@demo.example"),
    r3: [caseC],
    pool: [caseU],
  };
  assert.ok(
    own.r1.length && own.r2.length,
    "the test explicitly assigns a case to each reviewer",
  );

  /** Who may read which cases, taken from the documents. DE-1.3: only the assigned reviewer, their supervisor and permitted roles. DE-8.1: the federal reviewer reads, statewide management reads. Auth design: the agency administrator cannot read cases. */
  const sees: Record<string, string[]> = {
    "reviewer1@demo.example": own.r1,
    "reviewer2@demo.example": own.r2,
    "reviewer3@demo.example": own.r3,
    "supervisor@demo.example": [...own.r1, ...own.r2, ...own.pool], // their reviewers' cases and the unassigned pool they assign from
    "supervisor2@demo.example": [...own.r3, ...own.pool],
    "director@demo.example": all,
    "fns@demo.example": all,
    "admin@demo.example": [],
  };
  const jars = new Map<string, Jar>();
  for (const email of Object.keys(sees).concat("auditor@demo.example"))
    jars.set(email, await actors.get(email)!.signIn());
  return { ...env, P, sees, jars, all, own, num, actors };
}

test("DE-1.3 and DE-8.1: each role opens exactly the cases the specification gives it, and a refusal is logged and does not reveal the case", async () => {
  const w = await world();
  for (const [email, visible] of Object.entries(w.sees)) {
    for (const id of w.all) {
      const before = (
        await q<{ n: number }>(
          w.db,
          "SELECT count(*)::int n FROM audit_log WHERE outcome='deny'",
        )
      )[0].n;
      const r = await w.call(w.jars.get(email)!, "GET", `/api/cases/${id}`);
      const after = (
        await q<{ n: number }>(
          w.db,
          "SELECT count(*)::int n FROM audit_log WHERE outcome='deny'",
        )
      )[0].n;
      if (visible.includes(id))
        assert.equal(r.status, 200, `${email} should open ${w.num.get(id)}`);
      else {
        assert.equal(r.status, 403, `${email} must not open ${w.num.get(id)}`);
        assert.ok(
          !JSON.stringify(r.json).includes(w.num.get(id)!),
          "the refusal must not echo the case number",
        );
        assert.ok(
          after > before,
          `${email}'s refused request for ${w.num.get(id)} must be in the audit log`,
        );
      }
    }
  }
});
test("DE-1.3: the case list holds exactly the cases each role may open", async () => {
  const w = await world();
  for (const [email, visible] of Object.entries(w.sees)) {
    const r = await w.call(w.jars.get(email)!, "GET", "/api/cases");
    const ids =
      r.status === 200 ? (r.json as { id: string }[]).map((c) => c.id) : [];
    assert.deepEqual([...ids].sort(), [...visible].sort(), `${email}'s list`);
  }
});

test("supervisors see and decide only the submitted reviews in their own unit", async () => {
  const w = await world();
  const first = w.own.r1[0];
  const second = w.own.r3[0];
  const email = "supervisor@demo.example";
  const otherEmail = "supervisor2@demo.example";
  const sup = w.jars.get(email)!;
  const other = w.jars.get(otherEmail)!;
  await workCase(w.svc, await w.P("reviewer1@demo.example"), first);
  await workCase(w.svc, await w.P("reviewer3@demo.example"), second);
  const pending = async (jar: Jar) => {
    const r = await w.call(jar, "GET", "/api/hitl");
    assert.equal(r.status, 200);
    return (
      r.json as {
        gate: string;
        caseId: string;
        reviewerName: string;
        due: string;
      }[]
    ).filter((t) => t.gate === "HG-3");
  };
  const inUnit = await pending(sup);
  assert.deepEqual(
    inUnit.map((t) => t.caseId),
    [first],
  );
  assert.equal(inUnit[0].reviewerName, "Test Reviewer One");
  assert.match(inUnit[0].due, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(
    (await pending(other)).map((t) => t.caseId),
    [second],
  );
  assert.deepEqual(await pending(w.jars.get("admin@demo.example")!), []);
  assert.deepEqual(await pending(w.jars.get("director@demo.example")!), []);
  assert.equal(await w.stepUp(email, sup), 200);
  const clearance = (id: string) =>
    w.call(sup, "POST", `/api/cases/${id}/clearance`, {
      decision: "returned",
      comment: "Confirm the evidence with the household.",
    });
  assert.equal((await clearance(second)).status, 403);
  assert.equal((await clearance(first)).status, 200);
  assert.deepEqual(await pending(sup), []);
  assert.deepEqual(
    (await pending(other)).map((t) => t.caseId),
    [second],
  );
  assert.equal((await w.call(sup, "GET", "/api/transmittals")).status, 403);
});
test("every other way into a case is closed to a role that cannot open the case", async () => {
  const w = await world();
  const paths = [
    "events",
    "record",
    "documents",
    "document-checklist",
    "members",
    "regional-outcomes",
    "utility-check",
  ];
  for (const [email, visible] of Object.entries(w.sees)) {
    for (const id of w.all.filter((x) => !visible.includes(x))) {
      for (const p of paths) {
        const r = await w.call(
          w.jars.get(email)!,
          "GET",
          `/api/cases/${id}/${p}`,
        );
        assert.ok(
          r.status === 403 || r.status === 404,
          `${email} got ${r.status} from /cases/${w.num.get(id)}/${p}`,
        );
        assert.ok(
          !JSON.stringify(r.json).includes(w.num.get(id)!),
          `${email}: /${p} must not echo the case number`,
        );
      }
    }
  }
});
test("DE-1.3: only the assigned reviewer edits a case; the read-only federal reviewer, the auditor and the administrator change nothing", async () => {
  const w = await world();
  const id = w.own.r1[0],
    body = { version: 1, patch: {} };
  for (const email of [
    "reviewer2@demo.example",
    "reviewer3@demo.example",
    "fns@demo.example",
    "auditor@demo.example",
    "admin@demo.example",
  ])
    assert.equal(
      (await w.call(w.jars.get(email)!, "PATCH", `/api/cases/${id}`, body))
        .status,
      403,
      `${email} must not edit another reviewer's case`,
    );
});
test("DE-8.1 and the auth design: the federal reviewer is read-only and the auditor cannot change anything", async () => {
  const w = await world();
  const id = w.own.r1[0],
    rev = (
      await q<{ id: string }>(
        w.db,
        "SELECT id FROM users WHERE email='reviewer2@demo.example'",
      )
    )[0].id;
  const writes: [string, string, unknown][] = [
    [
      "POST",
      `/api/cases/${id}/assign`,
      { reviewerId: rev, reason: "test reassignment" },
    ],
    [
      "POST",
      `/api/cases/${id}/move-stage`,
      { toStage: 3, reason: "test move", version: 1 },
    ],
    ["POST", `/api/cases/${id}/advance`, { version: 1 }],
    ["POST", `/api/cases/${id}/contacts`, { kind: "phone", outcome: "test" }],
    ["POST", `/api/cases/${id}/members`, { members: [] }],
  ];
  for (const email of [
    "fns@demo.example",
    "auditor@demo.example",
    "admin@demo.example",
  ])
    for (const [m, u, b] of writes) {
      const r = await w.call(w.jars.get(email)!, m, u, b);
      assert.equal(r.status, 403, `${email} ${m} ${u} answered ${r.status}`);
    }
});
test("DE-1.3: a supervisor cannot assign or reassign a case that belongs to another supervisor, or one they cannot see", async () => {
  const w = await world();
  const rev1 = (
    await q<{ id: string }>(
      w.db,
      "SELECT id FROM users WHERE email='reviewer1@demo.example'",
    )
  )[0].id;
  assert.equal(
    (
      await w.call(
        w.jars.get("supervisor2@demo.example")!,
        "POST",
        `/api/cases/${w.own.r1[0]}/assign`,
        { reviewerId: rev1, reason: "not my unit" },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await w.call(
        w.jars.get("supervisor@demo.example")!,
        "POST",
        `/api/cases/${w.own.r3[0]}/assign`,
        { reviewerId: rev1, reason: "not my unit" },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await w.call(
        w.jars.get("reviewer1@demo.example")!,
        "POST",
        `/api/cases/${w.own.r1[0]}/assign`,
        { reviewerId: rev1, reason: "reviewers do not assign" },
      )
    ).status,
    403,
  );
});
test("DQ-5: reviewer error metrics and performance reports are closed to a Level I reviewer", async () => {
  const w = await world();
  for (const url of [
    "/api/reports/reviewers?from=2026-01-01&to=2026-12-31",
    "/api/reports/error-types?from=2026-01-01&to=2026-12-31",
    "/api/coaching",
    "/api/training/error-trends?endMonth=2026-09&months=3",
  ])
    assert.equal(
      (await w.call(w.jars.get("reviewer1@demo.example")!, "GET", url)).status,
      403,
      `a reviewer opened ${url}`,
    );
});
test("DQ-1: Level II reviewers and supervisors see all of a Level I reviewer's work", async () => {
  const w = await world();
  const ids = await q<{ id: string; email: string }>(
    w.db,
    "SELECT id, email FROM users",
  );
  const uid = (email: string) => ids.find((u) => u.email === email)!.id;
  const admin = w.jars.get("admin@demo.example")!;
  const grade = (email: string, g: string | null) =>
    w.call(admin, "PUT", `/api/users/${uid(email)}/grade`, { grade: g });
  // Delaware's grades: PCS I is Level I, PCS II is Level II. reviewer1 and reviewer2 share a supervisor; reviewer3 has another.
  for (const [email, g] of [
    ["reviewer1@demo.example", "PCS I"],
    ["reviewer2@demo.example", "PCS II"],
    ["reviewer3@demo.example", "PCS I"],
  ] as const) {
    const r = await grade(email, g);
    assert.equal(r.status, 200, `grade ${email} ${JSON.stringify(r.json)}`);
  }
  const level2 = w.jars.get("reviewer2@demo.example")!;
  const level1 = w.jars.get("reviewer1@demo.example")!;

  // The Level II reviewer opens every case of the Level I reviewer, with its history, documents and household.
  for (const id of w.own.r1) {
    for (const path of ["", "/events", "/documents", "/members", "/record"])
      assert.equal(
        (await w.call(level2, "GET", `/api/cases/${id}${path}`)).status,
        200,
        `Level II should open ${w.num.get(id)}${path}`,
      );
  }
  const list = (await w.call(level2, "GET", "/api/cases")).json as {
    id: string;
  }[];
  assert.deepEqual(
    list.map((c) => c.id).sort(),
    [...w.own.r1, ...w.own.r2].sort(),
    "the Level II list holds their own cases and the Level I reviewer's cases",
  );
  // The supervisor sees every case of the same Level I reviewer.
  const sup = w.jars.get("supervisor@demo.example")!;
  for (const id of w.own.r1)
    assert.equal(
      (await w.call(sup, "GET", `/api/cases/${id}`)).status,
      200,
      `the supervisor should open ${w.num.get(id)}`,
    );

  // Seeing is not working: the Level II reviewer changes nothing on the Level I case, sends no letter and cannot clear it.
  const target = w.own.r1[0];
  for (const [m, u, b] of [
    ["PATCH", `/api/cases/${target}`, { version: 1, patch: {} }],
    [
      "POST",
      `/api/cases/${target}/contacts`,
      { kind: "phone", outcome: "test" },
    ],
    ["POST", `/api/cases/${target}/members`, { members: [] }],
    ["POST", `/api/cases/${target}/advance`, { version: 1 }],
    [
      "POST",
      "/api/letters/preview",
      { caseId: target, kind: "interview_request" },
    ],
  ] as const)
    assert.equal(
      (await w.call(level2, m, u, b)).status,
      403,
      `Level II must not ${m} ${u.replace(target, w.num.get(target)!)}`,
    );
  const p2 = await w.P("reviewer2@demo.example");
  const pol = w.svc.policy;
  const ref = {
    id: target,
    reviewer_id: uid("reviewer1@demo.example"),
    office: "x",
    stage: 0,
  };
  assert.equal(pol.canWorkCase(p2, ref).allow, false);
  assert.equal(pol.canDecide(p2, "HG-3", { case: ref }).allow, false);

  // The grade reads down only, inside one unit, never the unassigned pool.
  for (const id of [...w.own.r3, ...w.own.pool])
    assert.equal(
      (await w.call(level2, "GET", `/api/cases/${id}`)).status,
      403,
      `Level II must not open ${w.num.get(id)}`,
    );
  for (const id of w.own.r2)
    assert.equal(
      (await w.call(level1, "GET", `/api/cases/${id}`)).status,
      403,
      `Level I must not open the Level II reviewer's ${w.num.get(id)}`,
    );
  // Peers do not read each other: with both at Level II, reviewer2 loses reviewer1's cases.
  assert.equal((await grade("reviewer1@demo.example", "PCS II")).status, 200);
  assert.equal(
    (await w.call(level2, "GET", `/api/cases/${w.own.r1[0]}`)).status,
    403,
    "two reviewers of the same grade do not see each other's cases",
  );
  // Nobody sets their own grade, since a grade widens what a reviewer can open.
  assert.equal(
    (
      await w.call(
        sup,
        "PUT",
        `/api/users/${uid("supervisor@demo.example")}/grade`,
        { grade: "PCS II" },
      )
    ).status,
    403,
  );
});
