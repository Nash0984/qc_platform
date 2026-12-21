// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies explicit software ownership, full human capabilities, safe bootstrap, MFA, solo approvals and tenant isolation using isolated test accounts.
 * @module software_owner.test
 * @remarks
 * Data handled: test accounts only, in isolated test storage.
 * Access: exercises trusted owner setup and rejects ownership from ordinary account or provider provisioning.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { apiEnv } from "./support.js";
import { createTestActor, createTestActors } from "./actor_fixture.js";
import { LanguageAccessService } from "../server/domain/language_access.js";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import { Policy, type Principal } from "../server/policy/permissions.js";
import { loadStateConfig } from "../server/config.js";
import { checkLegalFloor } from "../server/policy/fixed_permission_limits.js";
import { PAGES, pagesFor } from "../server/domain/page_registry.js";
interface Me {
  authenticated: boolean;
  permissions?: string[];
  softwareOwner?: { enabled: boolean; soloApproval: boolean };
}

test("software ownership grants every human capability without bypassing MFA or default independent approval", () => {
  const cfg = loadStateConfig();
  cfg.softwareOwnership.soloApproval = false;
  const policy = new Policy(cfg);
  const owner: Principal = {
    id: "test-owner",
    kind: "human",
    roles: ["software_owner"],
    aal: 2,
    mfaAt: new Date(),
  };
  const human = new Set(
    Object.values(cfg.roles)
      .filter((role) => role.kind === "human")
      .flatMap((role) => role.permissions),
  );
  assert.deepEqual(policy.permissionsOf(owner), human);
  assert.deepEqual(
    pagesFor([...human], { callCenter: true }).map((page) => page.key),
    PAGES.map((page) => page.key),
    "every registered screen is available when its integration switch is enabled",
  );
  assert.equal(policy.readsEveryCase(owner), true);
  assert.equal(policy.analyticsScope(owner), "state");
  assert.equal(
    policy.canDecide(owner, "HG-7", { proposedBy: owner.id }).allow,
    false,
  );
  cfg.softwareOwnership.soloApproval = true;
  cfg.environment = "production";
  assert.equal(
    policy.canDecide(owner, "HG-7", { proposedBy: owner.id }).allow,
    true,
  );
  for (const gate of cfg.humanGates) {
    assert.equal(policy.canDecide(owner, gate.id).allow, true, gate.id);
    assert.equal(
      policy.canDecide({ ...owner, aal: 1 }, gate.id).allow,
      false,
      gate.id,
    );
    if (gate.stepUp)
      assert.equal(
        policy.canDecide({ ...owner, mfaAt: new Date(0) }, gate.id).needsStepUp,
        true,
        gate.id,
      );
  }
  assert.equal(policy.soloOwner({ ...owner, roles: ["system_admin"] }), false);
  assert.equal(policy.isSoftwareOwner({ ...owner, kind: "service" }), false);
  assert.equal(
    policy.permissionsOf({ ...owner, kind: "service" }).has("user:admin"),
    false,
  );
  assert.equal(
    checkLegalFloor(cfg, cfg.roles, [
      { role: "software_owner", add: ["config:read"], remove: [] },
    ]).ok,
    false,
  );
  assert.equal(
    checkLegalFloor(cfg, cfg.roles, [
      { role: "county_staff", add: ["software:own"], remove: [] },
    ]).ok,
    false,
  );
});

test("an owner-only account can review privileged-role requests without solo approval authority", async () => {
  const e = await apiEnv((cfg) => {
    cfg.softwareOwnership.soloApproval = false;
    cfg.softwareOwnership.localSignIn = true;
  });
  try {
    const actors = await createTestActors(e, {
      owner: { name: "Test owner candidate", roles: ["system_admin"] },
      policy: { name: "Test policy staff", roles: ["policy_staff"] },
    });
    await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, actors.owner.email);
    const ownerId = actors.owner.id;
    await e.db.query(
      "DELETE FROM user_roles WHERE user_id=$1 AND role_id<>$2",
      [ownerId, "software_owner"],
    );
    const owner = await actors.owner.signIn();
    const targetId = actors.policy.id;
    const requestId = "00000000-0000-4000-8000-000000000099";
    await e.db.query(
      "INSERT INTO role_grant_requests (id, agency_id, user_id, roles, roles_at_request, requested_by) VALUES ($1,$2,$3,$4,$5,$6)",
      [
        requestId,
        e.cfg.agencyId,
        targetId,
        JSON.stringify(["policy_staff", "security_manager"]),
        JSON.stringify(["policy_staff"]),
        ownerId,
      ],
    );

    assert.equal(
      (await e.call(owner, "GET", "/api/admin/role-grants")).status,
      200,
      "the owner can read the queue shown on the owner screens",
    );
    const decision = await e.call(
      owner,
      "POST",
      `/api/admin/role-grants/${requestId}/decide`,
      {
        decision: "refuse",
        reason: "Independent review is required",
      },
    );
    assert.equal(
      decision.status,
      403,
      "reading the queue does not grant a solo decision",
    );
    const denied = await e.db.query<{ detail: string }>(
      "SELECT detail FROM audit_log WHERE actor_id=$1 AND action='role_grant.decide' AND outcome='deny' ORDER BY seq DESC LIMIT 1",
      [ownerId],
    );
    assert.equal(
      (JSON.parse(denied.rows[0].detail) as { reason: string }).reason,
      "holds user:admin",
      "the server records the actual denial reason",
    );
    assert.equal(
      (
        await e.db.query<{ status: string }>(
          "SELECT status FROM role_grant_requests WHERE id=$1",
          [requestId],
        )
      ).rows[0].status,
      "pending",
      "a denied owner decision leaves the request untouched",
    );
  } finally {
    await e.app.close();
    await e.db.close();
  }
});

test("explicit solo owner role-grant approval records one actor and the exception", async () => {
  const e = await apiEnv((cfg) => {
    cfg.softwareOwnership.soloApproval = true;
    cfg.softwareOwnership.localSignIn = true;
  });
  try {
    const actors = await createTestActors(e, {
      owner: { name: "Test owner candidate", roles: ["system_admin"] },
      policy: { name: "Test policy staff", roles: ["policy_staff"] },
    });
    await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, actors.owner.email);
    const ownerId = actors.owner.id;
    await e.db.query(
      "DELETE FROM user_roles WHERE user_id=$1 AND role_id<>$2",
      [ownerId, "software_owner"],
    );
    const owner = await actors.owner.signIn();
    const targetId = actors.policy.id;
    const requestId = "00000000-0000-4000-8000-000000000101";
    await e.db.query(
      "INSERT INTO role_grant_requests (id, agency_id, user_id, roles, roles_at_request, requested_by) VALUES ($1,$2,$3,$4,$5,$6)",
      [
        requestId,
        e.cfg.agencyId,
        targetId,
        JSON.stringify(["policy_staff", "security_manager"]),
        JSON.stringify(["policy_staff"]),
        ownerId,
      ],
    );

    const result = await e.call(
      owner,
      "POST",
      `/api/admin/role-grants/${requestId}/decide`,
      {
        decision: "approve",
        reason: "Test owner approval with the explicit solo exception",
      },
    );
    assert.equal(result.status, 200, JSON.stringify(result.json));
    const stored = await e.db.query<{
      status: string;
      requested_by: string;
      decided_by: string;
      solo_owner_approval: boolean;
    }>(
      "SELECT status, requested_by, decided_by, solo_owner_approval FROM role_grant_requests WHERE id=$1",
      [requestId],
    );
    assert.deepEqual(stored.rows[0], {
      status: "approved",
      requested_by: ownerId,
      decided_by: ownerId,
      solo_owner_approval: true,
    });
    const audit = await e.db.query<{ detail: string }>(
      "SELECT detail FROM audit_log WHERE actor_id=$1 AND action='role_grant.decide' AND resource_id=$2 AND outcome='success' ORDER BY seq DESC LIMIT 1",
      [ownerId, targetId],
    );
    assert.ok(audit.rows[0], "the decision has an audit record");
    assert.deepEqual(JSON.parse(audit.rows[0].detail), {
      request: requestId,
      decision: "approve",
      reason: "Test owner approval with the explicit solo exception",
      roles: ["policy_staff", "security_manager"],
      gate: "HG-14",
      soloApprovalEnabled: true,
      ownerException: "SOFTWARE-OWNER-SOLO",
      softwareOwnership: { soloApprovalEnabled: true },
    });
    await assert.rejects(
      e.db.query("UPDATE role_grant_requests SET decided_by=$2 WHERE id=$1", [
        requestId,
        targetId,
      ]),
      /solo role-grant approval requires the active agency software owner/i,
      "the database refuses to substitute the target account for the owner",
    );
  } finally {
    await e.app.close();
    await e.db.close();
  }
});

test("owner decisions distinguish independent approvals, refusals and protected self-role changes", async () => {
  const e = await apiEnv((cfg) => {
    cfg.softwareOwnership.soloApproval = true;
    cfg.softwareOwnership.localSignIn = true;
  });
  try {
    const actors = await createTestActors(e, {
      owner: { name: "Test owner candidate", roles: ["system_admin"] },
      policy: { name: "Test policy staff", roles: ["policy_staff"] },
    });
    await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, actors.owner.email);
    const ownerId = actors.owner.id;
    await e.db.query(
      "DELETE FROM user_roles WHERE user_id=$1 AND role_id<>$2",
      [ownerId, "software_owner"],
    );
    const owner = await actors.owner.signIn();
    const requester = await createTestActor(e, {
      name: "Independent test administrator",
      roles: ["system_admin"],
    });
    const target = actors.policy.id;
    const request = async (
      id: string,
      userId: string,
      requestedBy: string,
      roles: string[],
      before: string[],
    ) =>
      e.db.query(
        "INSERT INTO role_grant_requests (id, agency_id, user_id, roles, roles_at_request, requested_by) VALUES ($1,$2,$3,$4,$5,$6)",
        [
          id,
          e.cfg.agencyId,
          userId,
          JSON.stringify(roles),
          JSON.stringify(before.sort()),
          requestedBy,
        ],
      );
    const independent = "00000000-0000-4000-8000-000000000102";
    await request(
      independent,
      target,
      requester.id,
      ["policy_staff", "security_manager"],
      ["policy_staff"],
    );
    const approved = await e.call(
      owner,
      "POST",
      `/api/admin/role-grants/${independent}/decide`,
      {
        decision: "approve",
        reason:
          "Test owner independently reviews another administrator request",
      },
    );
    assert.equal(approved.status, 200, JSON.stringify(approved.json));
    const refused = "00000000-0000-4000-8000-000000000103";
    await request(
      refused,
      target,
      ownerId,
      ["policy_staff"],
      ["policy_staff", "security_manager"],
    );
    assert.equal(
      (
        await e.call(
          owner,
          "POST",
          `/api/admin/role-grants/${refused}/decide`,
          {
            decision: "refuse",
            reason: "Test owner declines this requested role change",
          },
        )
      ).status,
      200,
    );
    for (const id of [independent, refused]) {
      const row = (
        await e.db.query<{ solo_owner_approval: boolean }>(
          "SELECT solo_owner_approval FROM role_grant_requests WHERE id=$1",
          [id],
        )
      ).rows[0];
      assert.equal(row.solo_owner_approval, false);
      const events = await e.db.query<{ detail: string }>(
        "SELECT detail FROM audit_log WHERE action='role_grant.decide' AND outcome='success' AND detail::jsonb->>'request'=$1",
        [id],
      );
      assert.equal(events.rows.length, 1);
      assert.equal(
        (JSON.parse(events.rows[0].detail) as { ownerException?: string })
          .ownerException,
        undefined,
      );
    }
    // Ownership already supplies every human capability. Ordinary role grants
    // must not mutate the owner's own roles or replace trusted ownership setup.
    const self = "00000000-0000-4000-8000-000000000104";
    await request(
      self,
      ownerId,
      requester.id,
      ["software_owner", "security_manager"],
      ["software_owner"],
    );
    const selfDecision = await e.call(
      owner,
      "POST",
      `/api/admin/role-grants/${self}/decide`,
      {
        decision: "approve",
        reason: "Test attempt to change the owner own roles",
      },
    );
    assert.equal(selfDecision.status, 403);
    assert.match(
      JSON.stringify(selfDecision.json),
      /self_role_change|Another administrator/,
    );
    assert.deepEqual(
      (
        await e.db.query<{ role_id: string }>(
          "SELECT role_id FROM user_roles WHERE user_id=$1 ORDER BY role_id",
          [ownerId],
        )
      ).rows.map((r) => r.role_id),
      ["software_owner"],
    );
    assert.equal(
      (
        await e.db.query<{ status: string }>(
          "SELECT status FROM role_grant_requests WHERE id=$1",
          [self],
        )
      ).rows[0].status,
      "pending",
    );
  } finally {
    await e.app.close();
    await e.db.close();
  }
});

test("trusted owner claim preserves credentials, is idempotent and agency-bound, and enables real solo approval routes", async () => {
  const e = await apiEnv((cfg) => {
    cfg.softwareOwnership.soloApproval = true;
    cfg.softwareOwnership.localSignIn = true;
  });
  try {
    const actors = await createTestActors(e, {
      owner: { name: "Test owner candidate", roles: ["system_admin"] },
      reviewer: { name: "Test QC reviewer", roles: ["qc_reviewer"] },
    });
    const ownerAccount = actors.owner;
    const email = ownerAccount.email;
    const user = (
      await e.db.query<{ id: string; password_hash: string }>(
        "SELECT id, password_hash FROM users WHERE agency_id=$1 AND email=$2",
        [e.cfg.agencyId, email],
      )
    ).rows[0];
    assert.ok(user, "the owner candidate account must exist");
    const earlier = await ownerAccount.signIn();
    const [, claimed] = await Promise.all([
      e.auth.setRoles(user.id, ["system_admin"], user.id, true),
      claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, email),
    ]);
    assert.deepEqual(claimed, { changed: true });
    assert.equal(
      ((await e.call(earlier, "GET", "/api/auth/me")).json as Me).authenticated,
      false,
    );
    assert.deepEqual(
      await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, email),
      { changed: false },
    );
    assert.equal(
      (
        await e.db.query<{ password_hash: string }>(
          "SELECT password_hash FROM users WHERE id=$1",
          [user.id],
        )
      ).rows[0].password_hash,
      user.password_hash,
    );
    await assert.rejects(
      () =>
        claimSoftwareOwner(
          e.db,
          e.audit,
          e.cfg.agencyId,
          actors.reviewer.email,
        ),
      /already has a software owner/,
    );
    await assert.rejects(
      () => claimSoftwareOwner(e.db, e.audit, "another-agency", email),
      /existing active human/,
    );
    for (const viaIdp of [false, true]) {
      await assert.rejects(
        () =>
          e.auth.createUser({
            email: `rogue-${viaIdp}@fixture.example`,
            name: "Test rejected owner",
            roles: ["software_owner"],
            viaIdp,
          }),
        /trusted operator/,
      );
      await assert.rejects(
        () =>
          e.auth.setRoles(
            actors.reviewer.id,
            ["software_owner"],
            user.id,
            viaIdp,
          ),
        /trusted operator/,
      );
    }
    await assert.rejects(() =>
      e.auth.setRoles(user.id, ["qc_reviewer"], user.id),
    );
    await e.auth.setRoles(user.id, ["system_admin"], user.id, true);
    assert.ok(
      (
        await e.db.query(
          "SELECT 1 FROM user_roles WHERE user_id=$1 AND role_id=$2",
          [user.id, "software_owner"],
        )
      ).rows.length,
    );
    const jar = await ownerAccount.signIn();
    const principal: Principal = {
      id: user.id,
      kind: "human",
      roles: ["software_owner"],
      aal: 2,
      mfaAt: new Date(),
    };
    await e.watch.reviews(new Date());
    const review = (await e.watch.reviewList(principal)).find(
      (item) => item.scope === "privileged",
    );
    assert.ok(review);
    await assert.rejects(
      e.db.query(
        "UPDATE access_review_items SET decision='keep', decided_by=user_id, solo_owner_approval=true WHERE review_id IN (SELECT id FROM access_reviews WHERE scope='standard')",
      ),
      /requires the agency software owner/,
    );
    await e.watch.decide(
      principal,
      review.id,
      user.id,
      "keep",
      "Test owner access review",
    );
    const legalText = new LanguageAccessService(e.db, e.cfg, e.audit);
    await legalText.setLanguage(principal, "en", {
      label: "English",
      tagline: "Test language assistance text.",
      enabled: true,
    });
    const template = await e.call(jar, "POST", "/api/letter-templates", {
      kind: "verification_request",
      language: "en",
      title: "Test owner notice",
      summary: "Test review notice",
      body: "Test notice for review {{review_no}}.",
    });
    assert.equal(template.status, 200, JSON.stringify(template.json));
    await legalText.setSection(principal, "en", "fair_hearing", {
      title: "Test hearing rights",
      content: "Test hearing text, not legal guidance.",
      source: "Test fixture",
      sortOrder: 1,
      enabled: true,
    });
    const letterApproval = await e.call(
      jar,
      "POST",
      `/api/letter-templates/${(template.json as { id: string }).id}/approve`,
    );
    assert.equal(
      letterApproval.status,
      200,
      JSON.stringify(letterApproval.json),
    );
    e.cfg.breakGlass = {
      email: "emergency-owner@fixture.example",
      maxHours: 1,
    };
    await e.bg.provision(
      principal,
      `${randomBytes(24).toString("base64url")}Aa9!`,
    );
    const emergency = await e.bg.request(
      principal,
      "Test owner emergency authorization",
    );
    assert.equal(
      (
        await e.bg.approve(
          principal,
          emergency.id,
          "Test explicit solo owner approval",
        )
      ).enabled,
      true,
    );
    const me = (await e.call(jar, "GET", "/api/auth/me")).json as Me;
    assert.deepEqual(me.softwareOwner, {
      enabled: true,
      soloApproval: true,
    });
    assert.equal((await e.call(jar, "GET", "/api/findings/mine")).status, 200);
    assert.ok(me.permissions);
    for (const permission of [
      "user:admin",
      "case:read:all",
      "case:clear",
      "param:propose",
      "access:approve",
      "policy:concur",
      "analytics:read:state",
    ])
      assert.ok(me.permissions.includes(permission), permission);
    const proposal = await e.call(jar, "POST", "/api/access/changes", {
      changes: [{ role: "county_staff", add: ["config:read"], remove: [] }],
      reason: "Test owner validates the complete solo workflow",
      basisKind: "operational",
      basisText: "Test local office settings access",
    });
    assert.equal(proposal.status, 200, JSON.stringify(proposal.json));
    const path = `/api/access/changes/${(proposal.json as { id: string }).id}`;
    for (const action of ["approve", "concur"]) {
      const decision = await e.call(jar, "POST", `${path}/${action}`, {
        note: "Test owner review with explicit authorization",
      });
      assert.equal(decision.status, 200, JSON.stringify(decision.json));
    }
    assert.ok(
      (
        await e.db.query(
          "SELECT 1 FROM audit_log WHERE actor_id=$1 AND detail LIKE '%soloApprovalEnabled%'",
          [user.id],
        )
      ).rows.length,
    );
    e.cfg.auth.localSignIn = "off";
    const ownerPassword = ownerAccount.password;
    assert.ok(ownerPassword, "the local test owner needs a password");
    const invalidCredential = `${ownerPassword}-invalid`;
    const login = await e.call({}, "POST", "/api/auth/login", {
      email,
      password: invalidCredential,
    });
    assert.equal(
      login.status,
      401,
      "owner local fallback still verifies passwords",
    );
    const normal = await e.call({}, "POST", "/api/auth/login", {
      email: actors.reviewer.email,
      password: invalidCredential,
    });
    assert.equal(
      normal.status,
      401,
      "the fallback does not open password sign-in for normal accounts",
    );
    e.cfg.auth.mfa.appCodeRoles = ["software_owner", "system_admin"];
    assert.equal(
      await e.auth.keyOnly(user.id),
      true,
      "owner sign-in cannot be downgraded to app-code MFA by a role setting",
    );
    const ownerAgain = await ownerAccount.signIn();
    assert.equal(
      ((await e.call(ownerAgain, "GET", "/api/auth/me")).json as Me)
        .authenticated,
      true,
      "owner local sign-in remains usable when normal local sign-in is off",
    );
    await e.db.query("UPDATE users SET status='disabled' WHERE id=$1", [
      user.id,
    ]);
    await assert.rejects(
      () =>
        claimSoftwareOwner(
          e.db,
          e.audit,
          e.cfg.agencyId,
          actors.reviewer.email,
          { transferFrom: "wrong@fixture.example" },
        ),
      /already has/,
    );
    assert.deepEqual(
      await claimSoftwareOwner(
        e.db,
        e.audit,
        e.cfg.agencyId,
        actors.reviewer.email,
        { transferFrom: email },
      ),
      { changed: true },
      "trusted recovery can transfer even a disabled owner without changing credentials",
    );
    assert.equal(
      (
        await e.db.query(
          "SELECT 1 FROM user_roles WHERE user_id=$1 AND role_id=$2",
          [user.id, "software_owner"],
        )
      ).rows.length,
      0,
    );
  } finally {
    await e.app.close();
    await e.db.close();
  }
});
