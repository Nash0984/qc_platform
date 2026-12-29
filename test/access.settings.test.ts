// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests editable access settings: the legal floor refuses changes below it, and a change runs propose (administrator), approve (director), concur (security manager) with the roles in force changing only at the end.
 * @module access.settings.test
 * @see docs/ROLE_MODEL.md (Changing who sees what); QC Policy Memo 16-02; QC Policy Memo 17-01
 * @remarks
 * Data handled: synthetic test data only.
 * Access: enforced by the application under test; the tests act as administrator, director, security manager, auditor and reviewer.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { loadStateConfig } from "../server/config.js";
import {
  applyChanges,
  checkLegalFloor,
  type RoleChange,
} from "../server/policy/fixed_permission_limits.js";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { installRuleFixture } from "./rule_fixture.js";
import { readRuleFiles } from "../server/rules/store.js";

type AccessActorKey =
  | "admin"
  | "director"
  | "securityManager"
  | "auditor"
  | "reviewer"
  | "policy"
  | "county";
const accessActorSpecs = {
  admin: { name: "Test system administrator", roles: ["system_admin"] },
  director: { name: "Test QC director", roles: ["qc_director"] },
  securityManager: {
    name: "Test security manager",
    roles: ["security_manager"],
  },
  auditor: { name: "Test security auditor", roles: ["security_auditor"] },
  reviewer: { name: "Test QC reviewer", roles: ["qc_reviewer"] },
  policy: { name: "Test policy staff", roles: ["policy_staff"] },
  county: {
    name: "Test county staff",
    roles: ["county_staff"],
    office: "Riverside County",
  },
} satisfies Record<AccessActorKey, Parameters<typeof createTestActor>[1]>;

async function createAccessActors<const K extends readonly AccessActorKey[]>(
  env: Awaited<ReturnType<typeof apiEnv>>,
  keys: K,
): Promise<Record<K[number], Awaited<ReturnType<typeof createTestActor>>>> {
  const entries = await Promise.all(
    keys.map(async (key) => [
      key,
      await createTestActor(env, accessActorSpecs[key]),
    ]),
  );
  return Object.fromEntries(entries) as Record<
    K[number],
    Awaited<ReturnType<typeof createTestActor>>
  >;
}

const floor = (changes: RoleChange[], state = "demo") => {
  const c = loadStateConfig(state);
  return checkLegalFloor(c, c.roles, changes);
};
const why = (r: { problems: string[] }) => r.problems.join(" | ");

describe("legal floor", () => {
  test("a harmless change passes", () =>
    assert.equal(
      floor([{ role: "county_staff", add: ["config:read"], remove: [] }]).ok,
      true,
    ));
  test("eligibility staff roles keep their transmitted-only findings reads; no other role may be given them", () => {
    assert.equal(floor([]).ok, true);
    assert.match(
      why(
        floor([
          { role: "policy_staff", add: ["finding:read:own"], remove: [] },
        ]),
      ),
      /after transmission|finding:read/,
    );
    assert.match(
      why(floor([{ role: "trainer", add: ["finding:read:team"], remove: [] }])),
      /trainer/,
    );
    assert.match(
      why(
        floor([
          { role: "iee_worker", add: ["analytics:read:unit"], remove: [] },
        ]),
      ),
      /own results and statewide totals/,
    );
  });
  test("federal reviewers cannot be restricted (Memo 17-01)", () =>
    assert.match(
      why(
        floor([{ role: "fna_reviewer", add: [], remove: ["case:read:all"] }]),
      ),
      /federal reviewer access/,
    ));
  test("the administrator never gets case powers", () =>
    assert.match(
      why(
        floor([{ role: "system_admin", add: ["case:read:state"], remove: [] }]),
      ),
      /system_admin may never work/,
    ));
  test("committee-type roles see nothing before transmission (Memo 16-02)", () => {
    assert.match(
      why(
        floor([{ role: "policy_staff", add: ["case:read:state"], remove: [] }]),
      ),
      /after transmission/,
    );
    assert.match(
      why(
        floor([{ role: "county_staff", add: ["case:read:unit"], remove: [] }]),
      ),
      /after transmission/,
    );
  });
  test("a reviewer can never clear, amend or release their own case", () => {
    for (const p of [
      "case:clear",
      "case:amend:unit",
      "transmit:approve",
      "case:assign",
    ])
      assert.match(
        why(floor([{ role: "qc_reviewer", add: [p], remove: [] }])),
        /separation of duties/,
        p,
      );
  });
  test("the permissions that police the process cannot be edited", () => {
    for (const [role, p] of [
      ["security_auditor", "audit:verify"],
      ["security_manager", "policy:concur"],
      ["qc_director", "access:approve"],
    ] as const)
      assert.match(
        why(floor([{ role, add: [], remove: [p] }])),
        /cannot be changed here/,
        p,
      );
    assert.match(
      why(
        floor([
          { role: "security_auditor", add: ["breakglass:approve"], remove: [] },
        ]),
      ),
      /cannot be changed here/,
    );
  });
  test("unknown roles, unknown permissions and no-ops are reported", () => {
    assert.match(
      why(floor([{ role: "nobody", add: ["config:read"], remove: [] }])),
      /unknown role/,
    );
    assert.match(
      why(floor([{ role: "county_staff", add: ["made:up"], remove: [] }])),
      /not a permission this product defines/,
    );
    assert.match(
      why(floor([{ role: "county_staff", add: [], remove: [] }])),
      /adds and removes nothing/,
    );
  });
  test("every State holds the same floor, checked on its merged policy", () => {
    for (const s of ["demo", "de"])
      assert.match(
        why(
          floor(
            [
              {
                role: "fna_reviewer",
                add: [],
                remove: ["analytics:read:state"],
              },
            ],
            s,
          ),
        ),
        /federal reviewer access/,
        s,
      );
  });
});

const body = (o: Record<string, unknown> = {}) => ({
  changes: [{ role: "county_staff", add: ["config:read"], remove: [] }],
  reason: "County supervisors need to read the published settings",
  basisKind: "operational",
  basisText: "Local office supervisors ask which settings apply",
  ...o,
});
const note = { note: "Reviewed against the role model" };

test("propose, approve, concur: roles change only at the end, and every step is audited", async () => {
  const e = await apiEnv();
  const actors = await createAccessActors(e, [
    "admin",
    "director",
    "securityManager",
    "auditor",
    "reviewer",
  ]);
  const admin = await actors.admin.signIn(),
    dir = await actors.director.signIn(),
    sm = await actors.securityManager.signIn(),
    aud = await actors.auditor.signIn(),
    rev = await actors.reviewer.signIn();
  assert.equal(
    (await e.call(rev, "GET", "/api/access")).status,
    403,
    "a reviewer cannot view access settings",
  );
  const p = await e.call(admin, "POST", "/api/access/changes", body());
  assert.equal(p.status, 200);
  const id = p.json.id;
  assert.equal(
    e.cfg.roles.county_staff.permissions.includes("config:read"),
    false,
    "proposing changes nothing",
  );
  assert.equal(
    (await e.call(admin, "POST", `/api/access/changes/${id}/approve`, note))
      .status,
    403,
    "the administrator cannot approve",
  );
  assert.equal(
    (await e.call(sm, "POST", `/api/access/changes/${id}/concur`, note)).status,
    409,
    "cannot concur before approval",
  );
  assert.equal(
    (await e.call(aud, "POST", `/api/access/changes/${id}/approve`, note))
      .status,
    403,
    "the auditor never approves",
  );
  assert.equal(
    (await e.call(dir, "POST", `/api/access/changes/${id}/approve`, note))
      .status,
    200,
  );
  assert.equal(
    e.cfg.roles.county_staff.permissions.includes("config:read"),
    false,
    "approval alone changes nothing",
  );
  assert.equal(
    (await e.call(dir, "POST", `/api/access/changes/${id}/concur`, note))
      .status,
    403,
    "the director cannot also concur",
  );
  const c = await e.call(sm, "POST", `/api/access/changes/${id}/concur`, note);
  assert.equal(c.status, 200);
  assert.equal(c.json.status, "active");
  assert.equal(c.json.version, 1);
  assert.equal(
    e.cfg.roles.county_staff.permissions.includes("config:read"),
    true,
  );
  const view = await e.call(aud, "GET", "/api/access");
  assert.equal(view.status, 200, "the auditor can read the history");
  assert.equal(view.json.changes[0].status, "active");
  assert.equal(
    view.json.baseline.county_staff.permissions.includes("config:read"),
    false,
    "the State files are unchanged",
  );
  const acts = (
    await e.db.query<{ action: string; outcome: string }>(
      "SELECT action, outcome FROM audit_log WHERE action LIKE 'access.%' ORDER BY seq",
    )
  ).rows.map((r) => `${r.action}:${r.outcome}`);
  assert.ok(
    [
      "access.propose:success",
      "access.approve:success",
      "access.concur:success",
    ].every((a) => acts.includes(a)),
    acts.join(),
  );
  assert.ok(acts.includes("access.approve:deny"), "refusals are audited too");
  // Roll back: the same sign-offs, and the original is marked superseded.
  const rb = await e.call(admin, "POST", `/api/access/changes/${id}/rollback`, {
    reason: "Supervisors no longer need it",
    basisKind: "operational",
    basisText: "Request withdrawn by the county",
  });
  assert.equal(rb.status, 200);
  await e.call(dir, "POST", `/api/access/changes/${rb.json.id}/approve`, note);
  await e.call(sm, "POST", `/api/access/changes/${rb.json.id}/concur`, note);
  assert.equal(
    e.cfg.roles.county_staff.permissions.includes("config:read"),
    false,
  );
  assert.equal(
    (await e.call(aud, "GET", "/api/access")).json.changes.find(
      (x: { id: string }) => x.id === id,
    ).status,
    "superseded",
  );
});

test("a change below the floor is refused at proposal and audited", async () => {
  const e = await apiEnv();
  const actors = await createAccessActors(e, ["admin"]);
  const admin = await actors.admin.signIn();
  const r = await e.call(
    admin,
    "POST",
    "/api/access/changes",
    body({
      changes: [{ role: "fna_reviewer", add: [], remove: ["case:read:all"] }],
    }),
  );
  assert.equal(r.status, 422);
  assert.match(JSON.stringify(r.json), /Memo 17-01/);
  assert.equal(
    (
      await e.db.query(
        "SELECT 1 FROM audit_log WHERE action='access.propose' AND outcome='deny'",
      )
    ).rows.length,
    1,
  );
  assert.equal(
    (await e.db.query("SELECT 1 FROM access_changes")).rows.length,
    0,
  );
});

test("the proposer cannot sign off, and a future-dated change waits for its date", async () => {
  const e = await apiEnv();
  const actors = await createAccessActors(e, [
    "admin",
    "director",
    "securityManager",
  ]);
  const admin = await actors.admin.signIn(),
    dir = await actors.director.signIn(),
    sm = await actors.securityManager.signIn();
  const when = new Date(Date.now() + 86_400_000).toISOString();
  const { json } = await e.call(
    admin,
    "POST",
    "/api/access/changes",
    body({ effectiveAt: when }),
  );
  await e.call(dir, "POST", `/api/access/changes/${json.id}/approve`, note);
  const c = await e.call(
    sm,
    "POST",
    `/api/access/changes/${json.id}/concur`,
    note,
  );
  assert.equal(c.json.status, "scheduled");
  assert.equal(
    e.cfg.roles.county_staff.permissions.includes("config:read"),
    false,
  );
  await e.db.query(
    "UPDATE access_changes SET effective_at = now() - interval '1 minute' WHERE id=$1",
    [json.id],
  );
  assert.equal(await e.access.sweep(), 1);
  assert.equal(
    e.cfg.roles.county_staff.permissions.includes("config:read"),
    true,
  );
});

test("if the audit entry cannot be saved, the change is refused and nothing is recorded", async () => {
  const e = await apiEnv();
  const actors = await createAccessActors(e, ["admin"]);
  const admin = await actors.admin.signIn();
  await e.db.query(
    "ALTER TABLE audit_log ADD CONSTRAINT no_access_audit CHECK (action NOT LIKE 'access.propose%' OR outcome <> 'success')",
  );
  // The gate logs the failed save through the app logger (routes/gate.ts); test/routes.guard.test.ts checks that log line.
  try {
    const r = await e.call(admin, "POST", "/api/access/changes", body());
    assert.ok(r.status >= 400, `status ${r.status}`);
    assert.equal(
      (await e.db.query("SELECT 1 FROM access_changes")).rows.length,
      0,
      "the change was not saved",
    );
  } finally {
    await e.db.query("ALTER TABLE audit_log DROP CONSTRAINT no_access_audit");
  } // the database is reused by the next test
});

describe("read-only access to transmitted cases (off by default, a State turns it on)", () => {
  test("only committee-type roles may hold it, and it is the one case permission they may", () => {
    assert.equal(
      floor([
        { role: "policy_staff", add: ["case:read:transmitted"], remove: [] },
      ]).ok,
      true,
    );
    assert.equal(
      floor([
        { role: "county_staff", add: ["case:read:transmitted"], remove: [] },
      ]).ok,
      true,
    );
    for (const role of [
      "qc_reviewer",
      "system_admin",
      "security_auditor",
      "security_manager",
    ])
      assert.equal(
        floor([{ role, add: ["case:read:transmitted"], remove: [] }]).ok,
        false,
        role,
      );
    assert.match(
      why(
        floor([{ role: "policy_staff", add: ["case:read:state"], remove: [] }]),
      ),
      /after transmission/,
    );
  });
});

test("after sign-off, policy staff read transmitted cases only, county staff only their own office, and neither can change anything", async () => {
  const e = await apiEnv();
  const actors = await createAccessActors(e, [
    "admin",
    "director",
    "securityManager",
    "policy",
    "county",
  ]);
  const admin = await actors.admin.signIn(),
    dir = await actors.director.signIn(),
    sm = await actors.securityManager.signIn(),
    pol = await actors.policy.signIn(),
    cty = await actors.county.signIn();
  await installRuleFixture(
    e,
    readRuleFiles().map(({ rule }) => rule),
  );
  const adapter = await createTestActor(e, {
    name: "Test eligibility extract",
    kind: "service",
    roles: ["service_adapter"],
  });
  const ew = {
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
  };
  await Promise.all(
    [
      {
        reviewNo: "990001",
        caseNumber: "ACCESS-001",
        office: "Riverside County",
      },
      {
        reviewNo: "990002",
        caseNumber: "ACCESS-002",
        office: "Lakeview County",
      },
      {
        reviewNo: "990003",
        caseNumber: "ACCESS-003",
        office: "Riverside County",
      },
    ].map(({ reviewNo, caseNumber, office }, index) =>
      e.svc.intake(adapter.principal, {
        reviewNo,
        caseNumber,
        type: "Active",
        sampleMonth: "2026-10",
        office,
        face: {
          head: `Access test household ${index + 1}`,
          program: "SNAP",
          hh: 1,
          participation: "Participating",
        },
        ew,
        authorized: { cents: 0 },
      }),
    ),
  );
  const cases = (
    await e.db.query<{ id: string; office: string }>(
      "SELECT id, office FROM cases ORDER BY id",
    )
  ).rows;
  const ownOffice = "Riverside County";
  const mine = cases.find((c) => c.office === ownOffice) ?? cases[0],
    other = cases.find((c) => c.office !== mine.office);
  assert.ok(other, "the test created a case in another office");
  await e.db.query(
    "UPDATE cases SET transmitted_at=now() WHERE id = ANY($1::text[])",
    [[mine.id, other.id]],
  );
  const untransmitted = cases.find(
    (c) => c.id !== mine.id && c.id !== other.id,
  )!;
  for (const jar of [pol, cty])
    assert.equal(
      (await e.call(jar, "GET", `/api/cases/${mine.id}`)).status,
      403,
      "off by default",
    );
  const grant = async (role: string) => {
    const p = await e.call(
      admin,
      "POST",
      "/api/access/changes",
      body({
        changes: [{ role, add: ["case:read:transmitted"], remove: [] }],
        reason: "Corrective action planning needs the transmitted case file",
        basisKind: "operational",
        basisText: "The error review committee works from transmitted results",
      }),
    );
    assert.equal(p.status, 200);
    await e.call(dir, "POST", `/api/access/changes/${p.json.id}/approve`, note);
    assert.equal(
      (
        await e.call(
          sm,
          "POST",
          `/api/access/changes/${p.json.id}/concur`,
          note,
        )
      ).status,
      200,
    );
  };
  await grant("policy_staff");
  await grant("county_staff");
  const policyRead = await e.call(pol, "GET", `/api/cases/${mine.id}`);
  assert.equal(policyRead.status, 200, JSON.stringify(policyRead.json));
  assert.equal(
    (await e.call(pol, "GET", `/api/cases/${other.id}`)).status,
    200,
    "policy staff are statewide",
  );
  assert.equal(
    (await e.call(pol, "GET", `/api/cases/${untransmitted.id}`)).status,
    403,
    "nothing before transmission (Memo 16-02)",
  );
  assert.equal((await e.call(cty, "GET", `/api/cases/${mine.id}`)).status, 200);
  assert.equal(
    (await e.call(cty, "GET", `/api/cases/${other.id}`)).status,
    403,
    "county staff see their own office only",
  );
  assert.equal(
    (await e.call(cty, "GET", `/api/cases/${untransmitted.id}`)).status,
    403,
  );
  assert.ok(
    ((await e.call(pol, "GET", "/api/cases")).json as { id: string }[]).every(
      (c) => [mine.id, other.id].includes(c.id),
    ),
    "the list holds transmitted cases only",
  );
  for (const jar of [pol, cty])
    assert.ok(
      [403, 404].includes(
        (
          await e.call(jar, "POST", `/api/cases/${mine.id}/assign`, {
            reviewerId: "x",
          })
        ).status,
      ),
      "read only",
    );
});

test("a refusal and a concurrence sent at the same moment: one wins, the other gets 409, and the refusal is never overwritten (review finding B)", async () => {
  const e = await apiEnv();
  const actors = await createAccessActors(e, [
    "admin",
    "director",
    "securityManager",
  ]);
  const admin = await actors.admin.signIn(),
    dir = await actors.director.signIn(),
    sm = await actors.securityManager.signIn();
  {
    const p = await e.call(admin, "POST", "/api/access/changes", body());
    assert.equal(p.status, 200, JSON.stringify(p.json));
    const id = (p.json as { id: string }).id;
    assert.equal(
      (await e.call(dir, "POST", `/api/access/changes/${id}/approve`, note))
        .status,
      200,
    );
    const [c, r] = await Promise.all([
      e.call(sm, "POST", `/api/access/changes/${id}/concur`, note),
      e.call(sm, "POST", `/api/access/changes/${id}/reject`, note),
    ]);
    assert.deepEqual(
      [c.status, r.status].sort(),
      [200, 409],
      "exactly one decision applies",
    );
    const { status } = (
      await e.db.query<{ status: string }>(
        "SELECT status FROM access_changes WHERE id=$1",
        [id],
      )
    ).rows[0];
    assert.equal(status, r.status === 200 ? "rejected" : "active");
  }
});

test("a concurrence that read the change before a refusal committed gets 409 and leaves the refusal in place (review finding B)", async () => {
  const e = await apiEnv();
  const actors = await createAccessActors(e, [
    "admin",
    "director",
    "securityManager",
  ]);
  const admin = await actors.admin.signIn(),
    dir = await actors.director.signIn(),
    sm = await actors.securityManager.signIn();
  const p = await e.call(admin, "POST", "/api/access/changes", body());
  const id = (p.json as { id: string }).id;
  await e.call(dir, "POST", `/api/access/changes/${id}/approve`, note);
  // The concurrence reads the row while it is still approved, then a refusal commits before its write.
  const svc = e.access as unknown as { row: (id: string) => Promise<unknown> };
  const stale = await svc.row(id);
  assert.equal(
    (await e.call(sm, "POST", `/api/access/changes/${id}/reject`, note)).status,
    200,
  );
  svc.row = () => Promise.resolve(stale);
  await assert.rejects(
    e.access.concur(
      await e.auth.principalOf(actors.securityManager.id, 2, new Date()),
      id,
      note,
    ),
    (x: { status: number }) => x.status === 409,
  );
  const { status } = (
    await e.db.query<{ status: string }>(
      "SELECT status FROM access_changes WHERE id=$1",
      [id],
    )
  ).rows[0];
  assert.equal(status, "rejected");
});

test("applyChanges rejects prototype property names as unknown roles (SEC-123)", () => {
  const cfg = loadStateConfig();
  for (const role of ["constructor", "toString", "__proto__"]) {
    const out = applyChanges(cfg.roles, [
      { role, add: ["case:read:all"], remove: [] },
    ]);
    assert.ok(
      out.problems.includes(`unknown role ${role}`),
      `expected unknown role problem for ${role}, got ${out.problems.join(", ")}`,
    );
  }
});
