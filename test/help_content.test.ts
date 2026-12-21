// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests help contacts: each role sees its own contacts and topics, a reviewer sees their own supervisor, a change is proposed by one person and approved by a different State QC Director with a reason, bad content and stale approvals are refused, and only the proposer can withdraw.
 * @module help_content.test
 * @see HG-12; SOD-7
 * @remarks
 * Data handled: invented contacts and test users only; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import {
  HelpContentService,
  defaultHelp,
} from "../server/domain/help_content.js";
import type { Principal } from "../server/policy/permissions.js";

async function world() {
  const e = await apiEnv();
  const agency = e.cfg.agencyId;
  const mk = async (
    id: string,
    role: string,
    supervisor?: string,
  ): Promise<Principal> => {
    await e.db.query(
      "INSERT INTO users (id, agency_id, email, display_name, kind, status, supervisor_id) VALUES ($1,$2,$3,$4,'human','active',$5)",
      [id, agency, `${id}@example.test`, `Name ${id}`, supervisor ?? null],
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
  const sup = await mk("sup-1", "qc_supervisor");
  const rev = await mk("rev-1", "qc_reviewer", "sup-1");
  const admin = await mk("adm-1", "system_admin"),
    dir = await mk("dir-1", "qc_director"),
    auditor = await mk("aud-1", "security_auditor");
  return {
    e,
    cfg: e.cfg,
    svc: new HelpContentService(e.db, e.cfg, e.audit),
    sup,
    rev,
    admin,
    dir,
    auditor,
  };
}

test("with nothing approved each role sees the default contacts for that role, and a reviewer sees their own supervisor", async () => {
  const { svc, rev, auditor } = await world();
  const r = await svc.forUser(rev);
  assert.equal(r.source, "default");
  assert.equal(r.contacts[0].name, "Name sup-1 (your supervisor)");
  assert.ok(r.contacts.some((c) => c.name === "State QC office"));
  assert.equal(r.policyChat, true);
  const a = await svc.forUser(auditor);
  assert.deepEqual(
    a.contacts.map((c) => c.name),
    ["State CISO office", "System support"],
    "the auditor is not sent to the security manager it audits",
  );
  assert.equal(a.policyChat, false);
});

test("a change is proposed by one person and approved by a different director with a reason; then it is what users see", async () => {
  const { cfg, svc, rev, admin, dir } = await world();
  const body = structuredClone(defaultHelp(cfg));
  body.contacts.find((c) => c.id === "state_qc_office")!.phone = "555-0199";
  await assert.rejects(
    () => svc.propose(rev, { body, reason: "Adding the QC office number" }),
    (x: { status?: number }) => x.status === 403,
  );
  const { id } = await svc.propose(admin, {
    body,
    reason: "Adding the QC office number",
  });
  assert.equal(
    (await svc.forUser(rev)).source,
    "default",
    "a proposal changes nothing",
  );
  await assert.rejects(
    () =>
      svc.decide(admin, id, { approve: true, note: "Approving my own change" }),
    (x: { status?: number }) => x.status === 403,
  );
  await assert.rejects(
    () => svc.decide(dir, id, { approve: true, note: "ok" }),
    (x: { status?: number }) => x.status === 400,
  );
  assert.deepEqual(
    await svc.decide(dir, id, {
      approve: true,
      note: "Number checked with the QC office",
    }),
    { status: "active", version: 1 },
  );
  const r = await svc.forUser(rev);
  assert.equal(r.source, "approved");
  assert.equal(
    r.contacts.find((c) => c.name === "State QC office")?.phone,
    "555-0199",
  );
});

test("a director cannot approve their own proposal, and only the proposer can withdraw", async () => {
  const { cfg, svc, admin, dir } = await world();
  const body = defaultHelp(cfg);
  const { id } = await svc.propose(dir, {
    body,
    reason: "Director proposing a change",
  });
  await assert.rejects(
    () =>
      svc.decide(dir, id, { approve: true, note: "Approving my own change" }),
    (x: { status?: number }) => x.status === 403,
  );
  await assert.rejects(
    () => svc.withdraw(admin, id),
    (x: { status?: number }) => x.status === 403,
  );
  await svc.withdraw(dir, id);
  await assert.rejects(
    () => svc.withdraw(dir, id),
    (x: { status?: number }) => x.status === 409,
  );
});

test("unknown roles, unlisted contacts and bad emails are refused; a stale proposal cannot be approved", async () => {
  const { cfg, svc, admin, dir } = await world();
  const base = defaultHelp(cfg);
  await assert.rejects(
    () =>
      svc.propose(admin, {
        body: {
          ...base,
          roles: {
            ...base.roles,
            nobody: { contacts: [], policyChat: false, topics: [] },
          },
        },
        reason: "Adding a role that does not exist",
      }),
    (x: { status?: number }) => x.status === 400,
  );
  // An inherited name is not a role either.
  for (const name of ["constructor", "toString"])
    await assert.rejects(
      () =>
        svc.propose(admin, {
          body: {
            ...base,
            roles: {
              ...base.roles,
              [name]: { contacts: [], policyChat: false, topics: [] },
            },
          },
          reason: "Adding a role named after an inherited name",
        }),
      (x: { status?: number; message?: string }) =>
        x.status === 400 && x.message === `There is no role called ${name}`,
    );
  await assert.rejects(
    () =>
      svc.propose(admin, {
        body: {
          ...base,
          roles: {
            ...base.roles,
            qc_reviewer: {
              contacts: ["missing"],
              policyChat: true,
              topics: [],
            },
          },
        },
        reason: "Naming a contact that is not listed",
      }),
    (x: { status?: number }) => x.status === 400,
  );
  await assert.rejects(
    () =>
      svc.propose(admin, {
        body: {
          ...base,
          contacts: [{ id: "x_1", name: "Someone", email: "not-an-email" }],
        },
        reason: "A contact with a bad email address",
      }),
    (x: { status?: number }) => x.status === 400,
  );
  const a = await svc.propose(admin, {
    body: base,
    reason: "First change to the help",
  });
  const b = await svc.propose(admin, {
    body: base,
    reason: "Second change to the help",
  });
  await svc.decide(dir, a.id, { approve: true, note: "First change approved" });
  await assert.rejects(
    () =>
      svc.decide(dir, b.id, { approve: true, note: "Second change approved" }),
    (x: { status?: number; code?: string; message?: string }) =>
      x.status === 409 && x.code === "stale",
  );
});

test("the help routes return the signed-in user their own help", async () => {
  const e = await apiEnv();
  const supervisor = await createTestActor(e, {
    name: "Test QC supervisor",
    roles: ["qc_supervisor"],
  });
  const reviewer = await createTestActor(e, {
    name: "Test QC reviewer",
    roles: ["qc_reviewer"],
    supervisorId: supervisor.id,
  });
  const jar = await reviewer.signIn();
  const r = await e.call(jar, "GET", "/api/help/me");
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.json.contacts) && r.json.topics.length > 0);
  assert.equal((await e.call(jar, "GET", "/api/help/changes")).status, 403);
});
