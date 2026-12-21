// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the SCIM 2.0 server and the shared account model against Okta's documented requests (create, match by userName, deactivate by PATCH and by PUT, group push) and RFC 7644 rules (paging, filters, errors, uniqueness), plus role rules, separation of duties, agency isolation and how a provisioned account meets its first sign-in.
 * @module scim.test
 * @see DE-7.2; DE-7.4; RFC 7644; Okta SCIM 2.0 reference; NIST SP 800-63C-4 sec. 3.8 and 4.6
 * @remarks
 * Data handled: invented test accounts only; no real data.
 * Access: none - runs in an in-memory test database; requests carry a test bearer token.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { loadStateConfig, validateInvariants } from "../server/config.js";
import { Provisioning } from "../server/auth/provisioning.js";
import type { AgencyConfig } from "../server/config.js";

const TOKEN = "t".repeat(48);
const ISSUER = "https://state.okta.example";
const ENT = "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User";
const PATCH = "urn:ietf:params:scim:api:messages:2.0:PatchOp";

test("provider groups cannot produce the reserved owner role, even if settings are changed after validation", async () => {
  const { e } = await world();
  e.cfg.auth.idpRoleMapping.map.owner = ["software_owner"];
  const result = new Provisioning(e.db, e.cfg, e.audit, e.auth).rolesFor(
    ["owner"],
    null,
  );
  assert.deepEqual(result.roles, []);
  assert.deepEqual(result.withheld, [
    {
      role: "software_owner",
      why: "reserved for an explicit trusted-operator ownership claim",
    },
  ]);
});

async function world(over: (c: AgencyConfig) => void = () => {}) {
  process.env.TEST_SCIM_TOKEN = TOKEN;
  const e = await apiEnv((c: AgencyConfig) => {
    c.auth.oidc.providers = [
      {
        id: "okta",
        label: "State sign-in",
        issuer: ISSUER,
        clientId: "x",
        clientSecret: "y",
        accountResolution: "subject",
      },
    ];
    c.auth.scim = { provider: "okta", tokenEnv: "TEST_SCIM_TOKEN" };
    c.auth.idpRoleMapping.map = {
      "qcp-qc_reviewer": ["qc_reviewer"],
      "qcp-iee_worker": ["iee_worker"],
      "qcp-qc_supervisor": ["qc_supervisor"],
    };
    c.breakGlass = { email: "breakglass@demo.example", maxHours: 4 };
    over(c);
  });
  const call = async (
    method: string,
    url: string,
    body?: unknown,
    token = TOKEN,
  ) => {
    const r = await e.app.inject({
      method: method as "GET",
      url,
      payload: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined
          ? {}
          : { "content-type": "application/scim+json" }),
      },
    });
    let json = null;
    try {
      json = r.json();
    } catch {
      /* empty body */
    }
    return { status: r.statusCode, json, headers: r.headers };
  };
  const prov = new Provisioning(e.db, e.cfg, e.audit, e.auth);
  const user = async (id: string) =>
    (
      await e.db.query<{
        id: string;
        agency_id: string;
        email: string;
        display_name: string;
        kind: string;
        password_hash: string | null;
        status: string;
        failed_attempts: number;
        locked_until: Date | null;
        must_change_password: boolean;
        idp_issuer: string | null;
        idp_subject: string | null;
        office: string | null;
        staff_ref: string | null;
        staff_manager_ref: string | null;
        supervisor_id: string | null;
        grade: string | null;
        given_name: string | null;
        family_name: string | null;
        provisioned_by: string;
        scim_external_id: string | null;
        last_active_at: Date | null;
        updated_at: Date;
        created_at: Date;
      }>("SELECT * FROM users WHERE id=$1", [id])
    ).rows[0];
  const roles = async (id: string) =>
    (
      await e.db.query<{ role_id: string }>(
        "SELECT role_id FROM user_roles WHERE user_id=$1 ORDER BY role_id",
        [id],
      )
    ).rows.map((r) => r.role_id);
  return { e, call, prov, user, roles };
}
/** The create request exactly as Okta's SCIM 2.0 reference shows it, placeholder password included. */
const oktaUser = (
  userName: string,
  externalId: string,
  extra: Record<string, unknown> = {},
) => ({
  schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"],
  userName,
  name: { givenName: "Test", familyName: "User" },
  emails: [{ primary: true, value: userName, type: "work" }],
  displayName: "Test User",
  locale: "en-US",
  externalId,
  groups: [],
  password: "1mz050nq",
  active: true,
  ...extra,
});

test("closed unless the agency sets up SCIM, and a wrong token is refused with a SCIM error body", async () => {
  const { call } = await world((c) => {
    delete c.auth.scim;
  });
  assert.equal((await call("GET", "/scim/v2/Users")).status, 404);
  const w = await world();
  const r = await w.call(
    "GET",
    "/scim/v2/Users",
    undefined,
    "wrong".repeat(10),
  );
  assert.equal(r.status, 401);
  assert.deepEqual(r.json.schemas, [
    "urn:ietf:params:scim:api:messages:2.0:Error",
  ]);
  assert.equal(r.json.status, "401");
  assert.match(String(r.headers["content-type"]), /application\/scim\+json/);
});

test("Okta create: the two set-up reads, the userName check, then POST; 201 with Location; no password kept; bound to the provider identity; a second create is 409 uniqueness", async () => {
  const { e, call, user, roles } = await world();
  const u1 = await call("GET", "/scim/v2/Users?startIndex=1&count=2");
  assert.equal(u1.status, 200);
  assert.equal(typeof u1.json.totalResults, "number");
  assert.equal(typeof u1.json.itemsPerPage, "number");
  assert.equal(u1.json.startIndex, 1);
  assert.ok(u1.json.Resources.length <= 2);
  assert.equal(
    (await call("GET", "/scim/v2/Groups?startIndex=1&count=100")).status,
    200,
  );
  const miss = await call(
    "GET",
    `/scim/v2/Users?filter=${encodeURIComponent('userName eq "test.user@okta.local"')}&startIndex=1&count=100`,
  );
  assert.deepEqual(
    [miss.status, miss.json.totalResults, miss.json.Resources.length],
    [200, 0, 0],
  );
  const c = await call(
    "POST",
    "/scim/v2/Users",
    oktaUser("test.user@okta.local", "00ujl29u0le5T6Aj10h7"),
  );
  assert.equal(c.status, 201);
  assert.equal(c.headers.location, c.json.meta.location);
  assert.equal(c.json.userName, "test.user@okta.local");
  assert.equal(c.json.active, true);
  assert.deepEqual(c.json.name, { givenName: "Test", familyName: "User" });
  assert.equal(c.json.externalId, "00ujl29u0le5T6Aj10h7");
  const row = await user(c.json.id);
  assert.equal(
    row.password_hash,
    null,
    "the placeholder password is never kept",
  );
  assert.equal(row.provisioned_by, "scim");
  assert.deepEqual(
    [row.idp_issuer, row.idp_subject],
    [ISSUER, "00ujl29u0le5T6Aj10h7"],
  );
  assert.deepEqual(
    await roles(c.json.id),
    [],
    "roles come with group membership",
  );
  const dup = await call(
    "POST",
    "/scim/v2/Users",
    oktaUser("TEST.USER@okta.local", "00uother"),
  );
  assert.equal(dup.status, 409);
  assert.equal(dup.json.scimType, "uniqueness");
  const hit = await call(
    "GET",
    `/scim/v2/Users?filter=${encodeURIComponent('userName eq "Test.User@okta.local"')}`,
  );
  assert.equal(
    hit.json.Resources[0].id,
    c.json.id,
    "userName matching ignores case (RFC 7643 caseExact false)",
  );
  const audit = (
    await e.db.query<{ detail: string }>(
      "SELECT detail FROM audit_log WHERE action='user.provision'",
    )
  ).rows;
  assert.equal(audit.length, 1);
  assert.ok(
    !JSON.stringify(audit[0].detail).includes("okta.local"),
    "the audit entry holds ids, not emails",
  );
});

test("Okta group push gives roles through the same map as sign-in; rename and removal take them away; GET returns members", async () => {
  const { call, roles } = await world();
  const u = (
    await call("POST", "/scim/v2/Users", oktaUser("rev@okta.local", "00urev"))
  ).json;
  const g = await call("POST", "/scim/v2/Groups", {
    schemas: ["urn:ietf:params:scim:schemas:core:2.0:Group"],
    displayName: "qcp-qc_reviewer",
    members: [],
  });
  assert.equal(g.status, 201);
  assert.ok(g.headers.location);
  const add = await call("PATCH", `/scim/v2/Groups/${g.json.id}`, {
    schemas: [PATCH],
    Operations: [
      {
        op: "add",
        path: "members",
        value: [{ value: u.id, display: "rev@okta.local" }],
      },
    ],
  });
  assert.equal(add.status, 200);
  assert.deepEqual(await roles(u.id), ["qc_reviewer"]);
  const got = await call("GET", `/scim/v2/Groups/${g.json.id}`);
  assert.deepEqual(
    got.json.members.map((m: { value: string }) => m.value),
    [u.id],
  );
  assert.equal(
    (await call("GET", `/scim/v2/Users/${u.id}`)).json.groups[0].display,
    "qcp-qc_reviewer",
  );
  const found = await call(
    "GET",
    `/scim/v2/Groups?filter=${encodeURIComponent('displayName eq "qcp-qc_reviewer"')}&startIndex=1&count=100`,
  );
  assert.equal(found.json.totalResults, 1);
  await call("PATCH", `/scim/v2/Groups/${g.json.id}`, {
    schemas: [PATCH],
    Operations: [
      { op: "replace", value: { id: g.json.id, displayName: "Unmapped name" } },
    ],
  });
  assert.deepEqual(
    await roles(u.id),
    [],
    "a group name the map does not list gives no role",
  );
  await call("PATCH", `/scim/v2/Groups/${g.json.id}`, {
    schemas: [PATCH],
    Operations: [{ op: "replace", value: { displayName: "qcp-qc_reviewer" } }],
  });
  assert.deepEqual(await roles(u.id), ["qc_reviewer"]);
  await call("PATCH", `/scim/v2/Groups/${g.json.id}`, {
    schemas: [PATCH],
    Operations: [{ op: "remove", path: `members[value eq "${u.id}"]` }],
  });
  assert.deepEqual(await roles(u.id), []);
  await call("PUT", `/scim/v2/Groups/${g.json.id}`, {
    schemas: ["urn:ietf:params:scim:schemas:core:2.0:Group"],
    displayName: "qcp-qc_reviewer",
    members: [{ value: u.id }],
  });
  assert.deepEqual(
    await roles(u.id),
    ["qc_reviewer"],
    "PUT with the full member list (Okta custom apps)",
  );
  assert.equal(
    (await call("DELETE", `/scim/v2/Groups/${g.json.id}`)).status,
    204,
  );
  assert.deepEqual(await roles(u.id), []);
  assert.equal((await call("GET", `/scim/v2/Groups/${g.json.id}`)).status, 404);
});

test("deactivation by PATCH (Okta OIN apps) and by PUT (Okta custom apps): disabled, sessions ended, sign-in link removed, person told; reactivation links it again", async () => {
  const { e, call, user } = await world();
  for (const how of ["PATCH", "PUT"]) {
    const u = (
      await call(
        "POST",
        "/scim/v2/Users",
        oktaUser(`${how}@okta.local`, `00u${how}`),
      )
    ).json;
    await e.auth.newSession(u.id, "full", {});
    const off =
      how === "PATCH"
        ? await call("PATCH", `/scim/v2/Users/${u.id}`, {
            schemas: [PATCH],
            Operations: [{ op: "replace", value: { active: false } }],
          })
        : await call("PUT", `/scim/v2/Users/${u.id}`, {
            ...(await call("GET", `/scim/v2/Users/${u.id}`)).json,
            active: false,
          });
    assert.equal(off.status, 200);
    assert.equal(off.json.active, false);
    const row = await user(u.id);
    assert.deepEqual([row.status, row.idp_subject], ["disabled", null]);
    assert.equal(
      (
        await e.db.query<{ 1: unknown }>(
          "SELECT 1 FROM sessions WHERE user_id=$1 AND revoked_at IS NULL",
          [u.id],
        )
      ).rows.length,
      0,
    );
    assert.equal(
      (
        await e.db.query<{ kind: string }>(
          "SELECT kind FROM account_notices WHERE user_id=$1",
          [u.id],
        )
      ).rows[0].kind,
      "identity_removed",
    );
    await call("PATCH", `/scim/v2/Users/${u.id}`, {
      schemas: [PATCH],
      Operations: [{ op: "replace", path: "active", value: true }],
    });
    const back = await user(u.id);
    assert.deepEqual(
      [back.status, back.idp_issuer, back.idp_subject],
      ["active", ISSUER, `00u${how}`],
    );
  }
  const acts = (
    await e.db.query<{ action: string }>(
      "SELECT action FROM audit_log WHERE action IN ('user.disable','user.enable')",
    )
  ).rows.map((r) => r.action);
  assert.deepEqual(acts.sort(), [
    "user.disable",
    "user.disable",
    "user.enable",
    "user.enable",
  ]);
});

test("eligibility staff roles wait for the staff id; the same group gives the role once employeeNumber arrives", async () => {
  const { call, roles } = await world();
  const u = (
    await call("POST", "/scim/v2/Users", oktaUser("worker@okta.local", "00uw"))
  ).json;
  const g = (
    await call("POST", "/scim/v2/Groups", {
      schemas: ["urn:ietf:params:scim:schemas:core:2.0:Group"],
      displayName: "qcp-iee_worker",
      members: [{ value: u.id }],
    })
  ).json;
  assert.ok(g.id);
  assert.deepEqual(await roles(u.id), [], "withheld: no staff id yet");
  const r = await call("PATCH", `/scim/v2/Users/${u.id}`, {
    schemas: [PATCH],
    Operations: [{ op: "add", path: `${ENT}:employeeNumber`, value: "W77" }],
  });
  assert.equal(r.json[ENT].employeeNumber, "W77");
  assert.deepEqual(await roles(u.id), ["iee_worker"]);
});

test("a group change that would give a person two roles the agency keeps apart is refused whole, and logged", async () => {
  const { e, call, roles } = await world();
  const u = (
    await call(
      "POST",
      "/scim/v2/Users",
      oktaUser("both@okta.local", "00ub", { [ENT]: { employeeNumber: "W1" } }),
    )
  ).json;
  await call("POST", "/scim/v2/Groups", {
    schemas: ["urn:ietf:params:scim:schemas:core:2.0:Group"],
    displayName: "qcp-qc_reviewer",
    members: [{ value: u.id }],
  });
  const g2 = (
    await call("POST", "/scim/v2/Groups", {
      schemas: ["urn:ietf:params:scim:schemas:core:2.0:Group"],
      displayName: "qcp-iee_worker",
      members: [],
    })
  ).json;
  const r = await call("PATCH", `/scim/v2/Groups/${g2.id}`, {
    schemas: [PATCH],
    Operations: [{ op: "add", path: "members", value: [{ value: u.id }] }],
  });
  assert.equal(r.status, 400);
  assert.equal(r.json.scimType, "invalidValue");
  assert.deepEqual(await roles(u.id), ["qc_reviewer"]);
  assert.deepEqual(
    (await call("GET", `/scim/v2/Groups/${g2.id}`)).json.members,
    [],
    "membership unchanged",
  );
  assert.ok(
    (
      await e.db.query<{ 1: unknown }>(
        "SELECT 1 FROM audit_log WHERE action='group.update' AND outcome='deny'",
      )
    ).rows.length,
  );
});

test("the break-glass administrator, service accounts and other agencies' people are invisible", async () => {
  const { e, call } = await world();
  await createTestActor(e, {
    email: "breakglass@demo.example",
    name: "Break-glass",
    roles: ["system_admin"],
    twoPersonControl: true,
  });
  const bg = await call(
    "GET",
    `/scim/v2/Users?filter=${encodeURIComponent('userName eq "breakglass@demo.example"')}`,
  );
  assert.equal(bg.json.totalResults, 0);
  const serviceAccount = await createTestActor(e, {
    email: "scim-hidden-service@example.test",
    name: "Test service account",
    kind: "service",
    roles: ["service_adapter"],
  });
  const svcId = serviceAccount.id;
  assert.equal((await call("GET", `/scim/v2/Users/${svcId}`)).status, 404);
  const other = randomUUID();
  await e.db.query(
    "INSERT INTO users (id, agency_id, email, display_name) VALUES ($1,'another-state','x@other.example','Other')",
    [other],
  );
  assert.equal((await call("GET", `/scim/v2/Users/${other}`)).status, 404);
  assert.equal(
    (
      await call(
        "GET",
        `/scim/v2/Users?filter=${encodeURIComponent('userName eq "x@other.example"')}`,
      )
    ).json.totalResults,
    0,
  );
  const all = (
    await call("GET", "/scim/v2/Users?startIndex=1&count=200")
  ).json.Resources.map((r: { userName: string }) => r.userName);
  assert.ok(
    !all.includes("breakglass@demo.example") &&
      !all.includes("x@other.example"),
  );
});

test("paging is 1-based, stable and integer-valued; unsupported filters, deleting users and bad bodies get SCIM errors", async () => {
  const { e, call } = await world();
  await createTestActor(e, {
    email: "scim-page-one@example.test",
    name: "Test SCIM page one",
    roles: ["qc_reviewer"],
  });
  await createTestActor(e, {
    email: "scim-page-two@example.test",
    name: "Test SCIM page two",
    roles: ["qc_reviewer"],
  });
  const full = (await call("GET", "/scim/v2/Users?startIndex=1&count=200"))
    .json;
  const p2 = (await call("GET", "/scim/v2/Users?startIndex=2&count=1")).json;
  assert.equal(p2.itemsPerPage, 1);
  assert.equal(p2.startIndex, 2);
  assert.equal(p2.totalResults, full.totalResults);
  assert.equal(p2.Resources[0].id, full.Resources[1].id);
  assert.equal(
    (await call("GET", "/scim/v2/Users?startIndex=0&count=1")).json.startIndex,
    1,
    "below 1 means 1",
  );
  const f = await call(
    "GET",
    `/scim/v2/Users?filter=${encodeURIComponent('userName sw "a"')}`,
  );
  assert.deepEqual([f.status, f.json.scimType], [400, "invalidFilter"]);
  const anyUser = full.Resources[0].id;
  const d = await call("DELETE", `/scim/v2/Users/${anyUser}`);
  assert.equal(d.status, 501);
  assert.match(d.json.detail, /active to false/);
  assert.equal(
    (await call("POST", "/scim/v2/Users", { userName: "no-schema@okta.local" }))
      .status,
    400,
  );
  assert.equal(
    (await call("POST", "/scim/v2/Users", oktaUser("not-an-email", "00ux")))
      .status,
    400,
  );
  assert.equal(
    (
      await call("PATCH", `/scim/v2/Users/${anyUser}`, {
        schemas: [PATCH],
        Operations: [{ op: "replace", path: "groups", value: [] }],
      })
    ).json.scimType,
    "mutability",
  );
  assert.equal(
    (await call("GET", "/scim/v2/Users/does-not-exist")).status,
    404,
  );
});

test("discovery documents describe what is supported", async () => {
  const { call } = await world();
  const spc = (await call("GET", "/scim/v2/ServiceProviderConfig")).json;
  assert.deepEqual(
    [
      spc.patch.supported,
      spc.bulk.supported,
      spc.filter.supported,
      spc.etag.supported,
    ],
    [true, false, true, false],
  );
  assert.deepEqual(
    (await call("GET", "/scim/v2/ResourceTypes")).json.Resources.map(
      (r: { id: string }) => r.id,
    ),
    ["User", "Group"],
  );
  assert.equal((await call("GET", "/scim/v2/Schemas")).json.totalResults, 3);
});

test("an existing account matched by userName is taken over at the first SCIM write: from then on roles come from SCIM groups, and an administrator cannot hand-edit them", async () => {
  const { e, call, roles, user } = await world();
  await createTestActor(e, {
    email: "reviewer1@demo.example",
    name: "Test provisionable reviewer",
    roles: ["qc_reviewer"],
  });
  const m = (
    await call(
      "GET",
      `/scim/v2/Users?filter=${encodeURIComponent('userName eq "reviewer1@demo.example"')}`,
    )
  ).json.Resources[0];
  assert.ok(m, "Okta finds the existing account by userName");
  await call("PUT", `/scim/v2/Users/${m.id}`, {
    ...m,
    externalId: "00ureviewer1",
  });
  const row = await user(m.id);
  assert.equal(row.provisioned_by, "scim");
  assert.deepEqual(
    await roles(m.id),
    [],
    "roles now follow the provider's groups, and there are none yet",
  );
  await assert.rejects(
    () => e.auth.setRoles(m.id, ["qc_reviewer"], "admin-1"),
    (x: { code?: string }) => x.code === "role_from_idp",
  );
});

test("first sign-in: 'subject' finds the account bound at provisioning; an unknown identity, a disabled account or no role is refused", async () => {
  const { call, prov } = await world();
  const okta = { id: "okta", kind: "oidc" as const, issuer: ISSUER };
  const u = (
    await call("POST", "/scim/v2/Users", oktaUser("s@okta.local", "00us"))
  ).json;
  await assert.rejects(
    () => prov.resolveAtSignIn(okta, { sub: "00us", emailVerified: true }),
    (x: { code?: string }) => x.code === "no_role",
  );
  await call("POST", "/scim/v2/Groups", {
    schemas: ["urn:ietf:params:scim:schemas:core:2.0:Group"],
    displayName: "qcp-qc_reviewer",
    members: [{ value: u.id }],
  });
  assert.equal(
    (
      await prov.resolveAtSignIn(okta, {
        sub: "00us",
        emailVerified: true,
        groups: ["ignored"],
      })
    ).id,
    u.id,
  );
  await assert.rejects(
    () =>
      prov.resolveAtSignIn(okta, {
        sub: "00unknown",
        email: "s@okta.local",
        emailVerified: true,
      }),
    (x: { code?: string }) => x.code === "no_account",
    "email alone never finds an account in subject mode",
  );
  await call("PATCH", `/scim/v2/Users/${u.id}`, {
    schemas: [PATCH],
    Operations: [{ op: "replace", value: { active: false } }],
  });
  await assert.rejects(
    () => prov.resolveAtSignIn(okta, { sub: "00us", emailVerified: true }),
    (x: { code?: string }) => x.code === "no_account",
    "the link was removed at deactivation",
  );
});

test("first sign-in: 'verified_email' links a SCIM account once by a verified email and tells the person; an unverified email links nothing", async () => {
  const { e, call, prov } = await world((c) => {
    c.auth.oidc.providers[0].accountResolution = "verified_email";
  });
  const okta = {
    id: "okta",
    kind: "oidc" as const,
    issuer: ISSUER,
    accountResolution: "verified_email" as const,
  };
  const u = (
    await call("POST", "/scim/v2/Users", oktaUser("v@okta.local", "00uv"))
  ).json;
  await call("POST", "/scim/v2/Groups", {
    schemas: ["urn:ietf:params:scim:schemas:core:2.0:Group"],
    displayName: "qcp-qc_reviewer",
    members: [{ value: u.id }],
  });
  await assert.rejects(
    () =>
      prov.resolveAtSignIn(okta, {
        sub: "sub-v",
        email: "v@okta.local",
        emailVerified: false,
      }),
    (x: { code?: string }) => x.code === "no_account",
  );
  assert.equal(
    (
      await prov.resolveAtSignIn(okta, {
        sub: "sub-v",
        email: "V@okta.local",
        emailVerified: true,
      })
    ).id,
    u.id,
  );
  const n = (
    await e.db.query<{ kind: string }>(
      "SELECT kind FROM account_notices WHERE user_id=$1",
      [u.id],
    )
  ).rows;
  assert.deepEqual(
    n.map((x) => x.kind),
    ["identity_linked"],
  );
  await assert.rejects(
    () =>
      prov.resolveAtSignIn(okta, {
        sub: "sub-other",
        email: "v@okta.local",
        emailVerified: true,
      }),
    (x: { code?: string }) => x.code === "no_account",
    "a bound account is never linked to a second identity by email",
  );
});

test("first sign-in without SCIM: created from the group claim, roles follow the claim each time, an email already in use is refused, no mapped group is refused", async () => {
  const { e, prov } = await world((c) => {
    delete c.auth.scim;
    c.auth.oidc.providers[0].jitProvision = true;
  });
  await createTestActor(e, {
    email: "reviewer1@demo.example",
    name: "Existing unlinked reviewer",
    roles: ["qc_reviewer"],
  });
  const okta = {
    id: "okta",
    kind: "oidc" as const,
    issuer: ISSUER,
    jitProvision: true,
  };
  const a = await prov.resolveAtSignIn(okta, {
    sub: "j1",
    email: "j1@state.example",
    emailVerified: true,
    name: "J One",
    groups: ["qcp-qc_reviewer"],
  });
  assert.equal(a.provisioned_by, "sign_in");
  assert.equal(a.password_hash, null);
  await prov.resolveAtSignIn(okta, {
    sub: "j1",
    email: "j1@state.example",
    emailVerified: true,
    groups: ["qcp-qc_supervisor"],
  });
  assert.deepEqual(
    (
      await e.db.query<{ role_id: string }>(
        "SELECT role_id FROM user_roles WHERE user_id=$1",
        [a.id],
      )
    ).rows.map((r) => r.role_id),
    ["qc_supervisor"],
  );
  await assert.rejects(
    () =>
      prov.resolveAtSignIn(okta, {
        sub: "j2",
        email: "reviewer1@demo.example",
        emailVerified: true,
        groups: ["qcp-qc_reviewer"],
      }),
    (x: { code?: string }) => x.code === "no_account",
    "an existing account is never taken by email (OpenID Connect Core sec. 5.7)",
  );
  await assert.rejects(
    () =>
      prov.resolveAtSignIn(okta, {
        sub: "j3",
        email: "j3@state.example",
        emailVerified: true,
        groups: ["nothing"],
      }),
    (x: { code?: string }) => x.code === "no_account",
  );
  await assert.rejects(
    () =>
      prov.resolveAtSignIn(okta, {
        sub: "j1",
        email: "j1@state.example",
        emailVerified: true,
        groups: [],
      }),
    (x: { code?: string }) => x.code === "no_role",
    "DE-7.2: no mapped group, no entry",
  );
});

test("configuration: the SCIM provider must exist and cannot also create accounts at sign-in", () => {
  const c = loadStateConfig("demo");
  c.auth.oidc.providers = [
    {
      id: "okta",
      label: "Okta",
      issuer: ISSUER,
      clientId: "test-client",
      jitProvision: true,
    },
  ];
  c.auth.scim = { provider: "nope", tokenEnv: "SCIM_TOKEN" };
  assert.ok(
    validateInvariants(c).some((m) =>
      m.includes("not one of the agency's sign-in providers"),
    ),
  );
  c.auth.scim.provider = "okta";
  assert.ok(
    validateInvariants(c).some((m) => m.includes("jitProvision must be off")),
  );
  c.auth.oidc.providers[0].jitProvision = false;
  assert.ok(
    !validateInvariants(c).some(
      (m) => m.includes("scim") || m.includes("jitProvision"),
    ),
  );
});

test("without SCIM, 'verified_email' lets an account an administrator made meet its first sign-in, once, with a notice; the break-glass administrator is never linked", async () => {
  const { e, prov } = await world((c) => {
    delete c.auth.scim;
    c.breakGlass = { email: "breakglass@demo.example", maxHours: 4 };
  });
  const p = {
    id: "okta",
    kind: "oidc" as const,
    issuer: ISSUER,
    accountResolution: "verified_email" as const,
  };
  const existingAccount = await createTestActor(e, {
    email: "reviewer1@demo.example",
    name: "Test provisioned reviewer",
    roles: ["qc_reviewer"],
  });
  const id = existingAccount.id;
  assert.equal(
    (
      await prov.resolveAtSignIn(p, {
        sub: "r1",
        email: "reviewer1@demo.example",
        emailVerified: true,
      })
    ).id,
    id,
  );
  assert.equal(
    (
      await e.db.query<{ kind: string }>(
        "SELECT kind FROM account_notices WHERE user_id=$1",
        [id],
      )
    ).rows[0].kind,
    "identity_linked",
  );
  await createTestActor(e, {
    email: "breakglass@demo.example",
    name: "Break-glass",
    roles: ["system_admin"],
    // Only the break-glass service makes this account (AuthService.refuseBreakGlassEmail).
    twoPersonControl: true,
  });
  await assert.rejects(
    () =>
      prov.resolveAtSignIn(p, {
        sub: "bg",
        email: "breakglass@demo.example",
        emailVerified: true,
      }),
    (x: { code?: string }) => x.code === "no_account",
  );
  await assert.rejects(
    () =>
      prov.resolveAtSignIn(
        { ...p, accountResolution: "subject" },
        { sub: "r2", email: "reviewer2@demo.example", emailVerified: true },
      ),
    (x: { code?: string }) => x.code === "no_account",
    "'subject' never links by email",
  );
});

test("two identical creates at the same moment: one 201, one 409 uniqueness", async () => {
  const { call } = await world();
  const [a, b] = await Promise.all([
    call("POST", "/scim/v2/Users", oktaUser("race@okta.local", "00urace1")),
    call("POST", "/scim/v2/Users", oktaUser("race@okta.local", "00urace2")),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [201, 409]);
  assert.equal((a.status === 409 ? a : b).json.scimType, "uniqueness");
});

test("a body that is not JSON gets a SCIM 400 invalidSyntax answer, under either content type", async () => {
  const { e } = await world();
  for (const ct of ["application/scim+json", "application/json"]) {
    const r = await e.app.inject({
      method: "POST",
      url: "/scim/v2/Users",
      payload: "{not json",
      headers: { authorization: `Bearer ${TOKEN}`, "content-type": ct },
    });
    assert.equal(r.statusCode, 400, ct);
    assert.match(String(r.headers["content-type"]), /^application\/scim\+json/);
    const j = r.json();
    assert.deepEqual(j.schemas, [
      "urn:ietf:params:scim:api:messages:2.0:Error",
    ]);
    assert.equal(j.status, "400");
    assert.equal(j.scimType, "invalidSyntax");
  }
});

test("a provider group that maps to a privileged role gives it at once, with no role request: the agency's provider decides who is in the group (SEC-101(c))", async () => {
  const { e, call, roles } = await world((c) => {
    c.auth.idpRoleMapping.map["qcp-system_admin"] = ["system_admin"];
  });
  const u = (
    await call("POST", "/scim/v2/Users", oktaUser("adm@okta.local", "00uadm"))
  ).json as { id: string };
  const g = (
    await call("POST", "/scim/v2/Groups", {
      schemas: ["urn:ietf:params:scim:schemas:core:2.0:Group"],
      displayName: "qcp-system_admin",
      members: [{ value: u.id, display: "adm@okta.local" }],
    })
  ).status;
  assert.equal(g, 201);
  assert.deepEqual(await roles(u.id), ["system_admin"]);
  assert.equal(
    (
      await e.db.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM role_grant_requests",
      )
    ).rows[0].n,
    0,
  );
});

test("the provider turns off the agency's last active holder of gate HG-14's role like anyone else, and the audit row says lastDecider; with another holder active it does not (NIST 800-53 AC-2(3))", async () => {
  const decider = loadStateConfig().humanGates.find(
    (g) => g.id === "HG-14",
  )!.requiredRole;
  const group = `qcp-${decider}`;
  const { e, call, roles } = await world((c) => {
    Object.assign(c.auth.idpRoleMapping.map, { [group]: [decider] });
  });
  const make = async (email: string, sub: string) =>
    (await call("POST", "/scim/v2/Users", oktaUser(email, sub))).json as {
      id: string;
    };
  const a = await make("sm-a@okta.local", "00usma");
  const b = await make("sm-b@okta.local", "00usmb");
  assert.equal(
    (
      await call("POST", "/scim/v2/Groups", {
        schemas: ["urn:ietf:params:scim:schemas:core:2.0:Group"],
        displayName: group,
        members: [
          { value: a.id, display: "sm-a@okta.local" },
          { value: b.id, display: "sm-b@okta.local" },
        ],
      })
    ).status,
    201,
  );
  assert.deepEqual(await roles(a.id), [decider]);
  // The demo's own holders are off, so these two are the only active ones.
  await e.db.query(
    "UPDATE users SET status='disabled' WHERE provisioned_by<>'scim' AND id IN (SELECT user_id FROM user_roles WHERE role_id=$1)",
    [decider],
  );
  const off = (id: string) =>
    call("PATCH", `/scim/v2/Users/${id}`, {
      schemas: [PATCH],
      Operations: [{ op: "replace", value: { active: false } }],
    });
  const marker = async (id: string) =>
    (
      await e.db.query<{ detail: string }>(
        "SELECT detail FROM audit_log WHERE action='user.disable' AND outcome='success' AND resource_id=$1",
        [id],
      )
    ).rows.map(
      (r) => (JSON.parse(r.detail) as { lastDecider?: boolean }).lastDecider,
    );
  assert.equal((await off(a.id)).status, 200);
  assert.deepEqual(await marker(a.id), [undefined], "another holder is active");
  assert.equal((await off(b.id)).status, 200);
  assert.deepEqual(await marker(b.id), [true], "the last holder");
});
