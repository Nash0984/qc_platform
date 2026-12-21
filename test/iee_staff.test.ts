// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the eligibility-system staff roles (iee_worker, iee_supervisor) and the trainer: scoping to own or team cases, nothing before transmission, no hand-granted staff roles, SCIM provisioning through the shared account model (roles from pushed groups, held back until the staff id arrives), and the trainer's limits.
 * @module iee_staff.test
 * @see QC Policy Memo 16-02
 * @remarks
 * Data handled: isolated test accounts and invented staff ids and case numbers.
 * Access: enforced by the services under test.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";

const GROUPS = {
  "iee-workers": ["iee_worker"],
  "iee-supervisors": ["iee_supervisor"],
  admins: ["qc_admin"],
};
type World = Awaited<ReturnType<typeof world>>;
async function world() {
  const w = await apiEnv((c) => {
    c.brand.jurisdictionId = "DE";
    c.auth.idpRoleMapping.map = GROUPS;
  });
  const scenario = await createCaseEligibilityScenario(w, { caseCount: 4 });
  const mk = async (
    email: string,
    roles: string[],
    staffRef?: string,
    manager?: string,
  ) => {
    const id = await w.auth.createUser({
      email,
      name: email,
      roles,
      staffRef,
      viaIdp: true,
      password: randomBytes(32).toString("base64url"),
    });
    if (manager)
      await w.db.query("UPDATE users SET staff_manager_ref=$2 WHERE id=$1", [
        id,
        manager,
      ]);
    return w.auth.principalOf(id, 2, new Date());
  };
  const sup = await mk("sup@iee.example", ["iee_supervisor"], "S1");
  const qcSupervisor = await w.auth.principalOf(
    scenario.ids.supervisor,
    2,
    new Date(),
  );
  const a = await mk("a@iee.example", ["iee_worker"], "W1", "S1");
  const b = await mk("b@iee.example", ["iee_worker"], "W2", "S1");
  const other = await mk("c@iee.example", ["iee_worker"], "W3", "S9");
  const [c0, c1, c2, c3] = scenario.caseIds;
  const finding = { elem: 311, nature: 41, cause: 2, finding: 2, amount: 100 };
  const put = async (
    id: string,
    ew: string | null,
    sent: boolean,
    withFinding: boolean,
  ) => {
    const row = (await w.db.query("SELECT data FROM cases WHERE id=$1", [id]))
      .rows[0] as { data: string };
    const data = JSON.parse(row.data);
    data.findings = withFinding ? [finding] : [];
    await w.db.query(
      `UPDATE cases SET ew_ref=$2, data=$3, transmitted_at=${sent ? "now()" : "NULL"} WHERE id=$1`,
      [id, ew, JSON.stringify(data)],
    );
  };
  await put(c0, "W1", true, true);
  await put(c1, "W2", true, false);
  await put(c2, "W3", true, true);
  await put(c3, "W1", false, true);
  return {
    ...w,
    scenario,
    sup,
    qcSupervisor,
    a,
    b,
    other,
    ids: { c0, c1, c2, c3 },
    mk,
  };
}

test("an eligibility worker sees only their own cases that have been sent to FNA, with findings", async () => {
  const w = await world();
  const r = await w.svc.staffFindings(w.a);
  assert.equal(r.scope, "self");
  assert.deepEqual(
    r.cases.map((c) => c.id),
    [w.ids.c0],
  );
  assert.equal(r.cases[0].findings.length, 1);
  assert.equal(
    r.cases[0].workerRef,
    undefined,
    "a worker view carries no worker column",
  );
});

test("nothing is shown before the case is sent to FNA (QC Policy Memo 16-02)", async () => {
  const w = await world();
  const r = await w.svc.staffFindings(w.a);
  assert.ok(!r.cases.some((c) => c.id === w.ids.c3));
});

test("a supervisor sees cases handled by the people the eligibility system names them manager of, and no one else", async () => {
  const w = await world();
  const r = await w.svc.staffFindings(w.sup);
  assert.equal(r.scope, "team");
  assert.deepEqual(
    r.cases.map((c) => c.id).sort(),
    [w.ids.c0, w.ids.c1].sort(),
  );
  assert.ok(
    !r.cases.some((c) => c.id === w.ids.c2),
    "another supervisor's worker is outside the team",
  );
  const keys = JSON.stringify(r);
  for (const banned of ["rate", "score", "rank", "reviewer"])
    assert.ok(
      !keys.toLowerCase().includes(banned),
      `no ${banned} in the response`,
    );
});

test("a worker with no staff id gets a plain 409, not an empty list", async () => {
  const w = await world();
  const p = await w.mk("nostaff@iee.example", ["iee_worker"]);
  await assert.rejects(
    () => w.svc.staffFindings(p),
    (e: { status?: number; code?: string; message?: string }) =>
      e.status === 409 && e.code === "no_staff_ref",
  );
});

test("other roles cannot read staff findings", async () => {
  const w = await world();
  await assert.rejects(() => w.svc.staffFindings(w.qcSupervisor));
});

test("an administrator cannot hand out the eligibility staff roles", async () => {
  const w = await world();
  await assert.rejects(
    () =>
      createTestActor(w, {
        email: "x@demo.example",
        name: "Test ineligible role assignment",
        roles: ["iee_worker"],
      }),
    (e: { code?: string }) => e.code === "iee_role_from_idp",
  );
  await assert.rejects(
    () => w.auth.setRoles(w.sup.id, ["iee_supervisor"], "admin"),
    (e: { code?: string }) => e.code === "iee_role_from_idp",
  );
});

test("the trainer writes lessons but cannot verify, assign, or touch corrective actions", async () => {
  const w = await world();
  const t = await w.mk("t@demo.example", ["trainer"]);
  assert.ok(w.auth.policy.has(t, "training:author"));
  assert.ok(
    !w.auth.policy.has(t, "training:verify"),
    "someone else must check each lesson",
  );
  assert.ok(!w.auth.policy.has(t, "ca:write"));
  assert.ok(!w.auth.policy.has(t, "case:read"));
});

/** SCIM is set up for this State: the eligibility system's identity provider pushes its staff and groups (RFC 7644; docs/PROVISIONING.md). */
function scimOn(w: World) {
  process.env.IEE_SCIM_TOKEN = "x".repeat(40);
  w.cfg.auth.oidc.providers = [
    {
      id: "iee",
      label: "Eligibility system sign-in",
      issuer: "https://iee.example",
      clientId: "x",
      clientSecret: "y",
      accountResolution: "subject",
    },
  ];
  w.cfg.auth.scim = { provider: "iee", tokenEnv: "IEE_SCIM_TOKEN" };
}
async function scim(
  w: World,
  method: string,
  url: string,
  body?: unknown,
  token = "x".repeat(40),
) {
  return w.app.inject({
    method: method as "GET",
    url,
    payload: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/scim+json",
    },
  });
}
const ENT = "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User";
const GROUP = "urn:ietf:params:scim:schemas:core:2.0:Group";
const user = (over: Record<string, unknown> = {}) => ({
  schemas: ["urn:ietf:params:scim:schemas:core:2.0:User", ENT],
  userName: "new@iee.example",
  displayName: "New Worker",
  externalId: "ext-new",
  [ENT]: {
    employeeNumber: "W77",
    department: "Dover",
    manager: { value: "S1" },
  },
  ...over,
});
const rolesOf = async (w: World, email: string) =>
  (
    await w.db.query(
      "SELECT ur.role_id FROM user_roles ur JOIN users u ON u.id=ur.user_id WHERE lower(u.email)=$1",
      [email],
    )
  ).rows.map((r) => r.role_id);

test("SCIM creates an eligibility worker with staff id, office and manager and no password; the group push gives the role", async () => {
  const w = await world();
  scimOn(w);
  const r = await scim(w, "POST", "/scim/v2/Users", user());
  assert.equal(r.statusCode, 201);
  const row = (
    await w.db.query(
      "SELECT staff_ref, staff_manager_ref, office, password_hash FROM users WHERE lower(email)='new@iee.example'",
    )
  ).rows[0];
  assert.deepEqual(
    [row.staff_ref, row.staff_manager_ref, row.office, row.password_hash],
    ["W77", "S1", "Dover", null],
  );
  assert.deepEqual(await rolesOf(w, "new@iee.example"), []);
  assert.equal(
    (
      await scim(w, "POST", "/scim/v2/Groups", {
        schemas: [GROUP],
        displayName: "iee-workers",
        members: [{ value: r.json().id }],
      })
    ).statusCode,
    201,
  );
  assert.deepEqual(await rolesOf(w, "new@iee.example"), ["iee_worker"]);
});

test("SCIM: no staff id means the eligibility role waits; a wrong token, a duplicate, and a group mapped to a role that does not exist give nothing", async () => {
  const w = await world();
  scimOn(w);
  const noStaff = await scim(
    w,
    "POST",
    "/scim/v2/Users",
    user({
      userName: "nostaff@iee.example",
      externalId: "ext-ns",
      [ENT]: { department: "Dover" },
    }),
  );
  assert.equal(noStaff.statusCode, 201);
  await scim(w, "POST", "/scim/v2/Groups", {
    schemas: [GROUP],
    displayName: "iee-workers",
    members: [{ value: noStaff.json().id }],
  });
  assert.deepEqual(
    await rolesOf(w, "nostaff@iee.example"),
    [],
    "withheld until the staff id arrives",
  );
  assert.equal(
    (await scim(w, "POST", "/scim/v2/Users", user(), "y".repeat(40)))
      .statusCode,
    401,
  );
  assert.equal(
    (await scim(w, "POST", "/scim/v2/Users", user())).statusCode,
    201,
  );
  assert.equal(
    (await scim(w, "POST", "/scim/v2/Users", user({ externalId: "ext-2" })))
      .statusCode,
    409,
  );
  const adm = await scim(
    w,
    "POST",
    "/scim/v2/Users",
    user({ userName: "adm@iee.example", externalId: "ext-adm" }),
  );
  await scim(w, "POST", "/scim/v2/Groups", {
    schemas: [GROUP],
    displayName: "admins",
    members: [{ value: adm.json().id }],
  });
  assert.deepEqual(
    await rolesOf(w, "adm@iee.example"),
    [],
    "qc_admin is not a role here, so the group gives nothing",
  );
});
