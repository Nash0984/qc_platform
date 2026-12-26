// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the review workflow end to end: reviewer completes, supervisor clears it in supervisory review, director transmits; visibility for statewide and county roles; service adapter limits; transmittal drafting rules; the release check that recomputes each case's frozen input hash (REP-18), which covers the findings and still checks a result frozen before it did; reopening a cleared case before release (a new frozen round, SOD-8, a withdrawn draft upload file); fixed review tasks; the FNS-380-1 item 7 disposition, from the reviewer's entry to the upload file, and code 2 asked for when the agency issued nothing once restored benefits are left out; a negative case coded 2 or 4 cleared with no FNS-245 findings; the FNS-245 item N disposition of a negative case, including the Determination check that asks for it; a variance exclusion recorded on a finding, checked at Determination and again at clearing (7 CFR 275.12(d)(2)); the Federal source exclusion coded cause 8 and kept in Section 2; the computation sheet accepted again when the excluded variances change after Comparison II (Handbook 310 s.622); an excluded variance frozen with its test and left out of Section 2 and the error counts; two supervisory decisions on one case taking turns, a version change before the row lock refusing clearance, and a role without case:amend:unit refused amendments; the SAVE exclusion on a negative case and its frozen facts (7 CFR 275.13(c)(2)); and the two reasons a negative review may be not complete (7 CFR 275.13(e)(1)).
 * @module workflow.test
 * @see HG-2; HG-3; SOD-8; REP-18; Handbook 310 section 1240; 7 CFR 275.12(d)(2), 275.12(g); FNS-380-1 items 7 and 14; 7 CFR 275.13(c)(2), 275.13(e); FNS-245 item N
 * @remarks
 * Data handled: synthetic test data only (demo users, fabricated households); nothing real.
 * Access: enforced by the services under test; the tests run as reviewer, supervisor, director and adapter.
 */
import { test } from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { bootWorld, testParams, variance } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { createTestActor } from "./actor_fixture.js";
import {
  workCase as workCaseFor,
  workCaseToDetermination,
} from "./case_work_fixture.js";
import {
  DISP,
  DISP_CODES,
  DISP_COMPLETE,
  DISP_INCOMPLETE,
  DISP_NOT_SUBJECT,
  DISP_WORDS,
  NEGATIVE_DISP,
  NEGATIVE_DISP_WORDS,
} from "../server/domain/codes.js";
import type { Principal } from "../server/policy/permissions.js";
import { roleName, rolesFor } from "../server/config.js";
import { CaseService } from "../server/domain/cases.js";
import type { Queryable } from "../server/db/client.js";
import type { NegativeReview } from "../server/domain/negative_review.js";
import { completeFns245, fns245Identification } from "./fns245_fixture.js";

async function world(authorizedCents = 19_800) {
  const w = await bootWorld();
  const { cfg, db, audit, auth, svc } = w;
  const scenario = await createCaseEligibilityScenario(w, {
    caseCount: 12,
    includeStaffReferences: true,
    sampleMonth: "2025-10",
    localAgencyCode: "047",
    authorizedCents,
  });
  const policy = await createTestActor(w, {
    email: "policy-staff@example.test",
    name: "Test Policy Staff",
    roles: ["policy_staff"],
  });
  const county = await createTestActor(w, {
    email: "county-staff@example.test",
    name: "Test County Staff",
    roles: ["county_staff"],
  });
  const admin = await createTestActor(w, {
    email: "system-admin@example.test",
    name: "Test System Administrator",
    roles: ["system_admin"],
  });
  const ids = {
    "reviewer1@demo.example": scenario.ids.reviewerOne,
    "reviewer2@demo.example": scenario.ids.reviewerTwo,
    "supervisor@demo.example": scenario.ids.supervisor,
    "director@demo.example": scenario.ids.director,
    "policy@demo.example": policy.id,
    "county@demo.example": county.id,
    "admin@demo.example": admin.id,
  };
  const P = async (
    email: keyof typeof ids,
    aal = 2,
    fresh = true,
  ): Promise<Principal> =>
    auth.principalOf(
      ids[email],
      aal,
      fresh ? new Date() : new Date(Date.now() - 3600_000),
    );
  return { cfg, db, audit, auth, svc, scenario, ids, P };
}

async function workCase(
  w: Awaited<ReturnType<typeof world>>,
  rev: Principal,
  caseId: string,
) {
  return workCaseFor(w.svc, rev, caseId);
}

test("full review: reviewer completes, supervisor clears in supervisory review, director transmits; SoD and step-up enforced", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    rev2 = await w.P("reviewer2@demo.example");
  const sup = await w.P("supervisor@demo.example"),
    dir = await w.P("director@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  assert.ok(mine.length > 3);
  assert.equal(
    (await svc.list(rev1)).every((c) => c.reviewerId === rev1.id),
    true,
    "reviewer sees only assigned cases",
  );

  // cannot work somebody else's case
  const other = (await svc.list(rev2))[0];
  await assert.rejects(
    () => svc.update(rev1, other.id, { narrE: "x" }, other.version),
    (e: { status?: number }) => e.status === 403,
  );

  // cannot skip: advancing with open items is refused
  await svc.advance(rev1, mine[0].id, mine[0].version);
  await assert.rejects(
    async () => {
      const g = await svc.get(rev1, mine[0].id);
      await svc.advance(rev1, mine[0].id, g.summary.version);
    },
    (e: { code?: string }) => e.code === "gate_open",
  );

  // work two cases through to supervisory review (one reviewer1, one reviewer1)
  const a = await (async () => {
    const c = mine[1];
    return workCase(w, rev1, c.id);
  })();
  assert.equal(a.summary.stageName, "Supervisory review");
  // the reviewer cannot clear their own case, nor can a reviewer role clear at all
  await assert.rejects(
    () => svc.clearance(rev1, a.summary.id, { decision: "cleared" }),
    (e: { status?: number }) => e.status === 403,
  );
  // supervisor without fresh step-up is refused
  const staleSup = await w.P("supervisor@demo.example", 2, false);
  await assert.rejects(
    () => svc.clearance(staleSup, a.summary.id, { decision: "cleared" }),
    (e: { code?: string }) => e.code === "step_up_required",
  );
  // AAL1 session is refused
  const aal1 = await w.P("supervisor@demo.example", 1, true);
  await assert.rejects(
    () => svc.clearance(aal1, a.summary.id, { decision: "cleared" }),
    (e: { status?: number }) => e.status === 403,
  );
  // return needs a comment, then reviewer reworks
  await assert.rejects(
    () => svc.clearance(sup, a.summary.id, { decision: "returned" }),
    (e: { code?: string }) => e.code === "comment_required",
  );
  await svc.clearance(sup, a.summary.id, {
    decision: "returned",
    comment: "Please verify the shelter amount again",
  });
  let g = await svc.get(rev1, a.summary.id);
  assert.equal(g.summary.stageName, "Determination");
  assert.match(g.data.returnComment!, /shelter/);
  // reviewer reworks and resubmits
  g = await svc.get(rev1, a.summary.id);
  while (g.summary.stage < 4) {
    await svc.advance(rev1, a.summary.id, g.summary.version);
    g = await svc.get(rev1, a.summary.id);
  }
  g = await svc.get(rev1, a.summary.id);
  assert.equal(g.summary.stageName, "Supervisory review");
  // reviewers cannot edit once submitted
  await assert.rejects(
    () =>
      svc.update(rev1, a.summary.id, { narrE: "late edit" }, g.summary.version),
    (e: { status?: number }) => e.status === 403,
  );
  // amendments need a reason
  await assert.rejects(
    () =>
      svc.clearance(sup, a.summary.id, {
        decision: "cleared",
        amendments: [{ field: "narrE", from: "a", to: "b", reason: "" }],
      }),
    (e: { code?: string }) => e.code === "amend_reason",
  );
  await svc.clearance(sup, a.summary.id, {
    decision: "cleared",
    amendments: [
      {
        field: "narrE",
        from: "a",
        to: "b",
        reason: "Clarified wording of the narrative",
      },
    ],
  });
  g = await svc.get(sup, a.summary.id);
  assert.equal(g.summary.stageName, "Cleared");
  assert.equal(g.clearances.length, 2);

  // transmittal: only director drafts; supervisor cannot; approval needs step-up
  await assert.rejects(
    () => svc.draftTransmittal(sup, 2026),
    (e: { status?: number }) => e.status === 403,
  );
  const t = await svc.draftTransmittal(dir, 2026);
  assert.equal(t.count, 1);
  const staleDir = await w.P("director@demo.example", 2, false);
  await assert.rejects(
    () => svc.approveTransmittal(staleDir, t.id),
    (e: { code?: string }) => e.code === "step_up_required",
  );
  const file = (await svc.getTransmittal(dir, t.id)).file_text;
  assert.match(file, /^\$Active\n\d{6}\n/);
  assert.match(file, /\$TRAIL\$2026\$99\$Demonstration State\$1\n$/);
  assert.match(
    file,
    /\{380\.A\.Supervisor\}Dana Whitfield|\{380\.A\.Supervisor\}/,
  );
  await svc.approveTransmittal(dir, t.id);
  assert.equal((await svc.getTransmittal(dir, t.id)).status, "approved");
  assert.equal((await svc.get(dir, a.summary.id)).summary.stageName, "Cleared");
  await svc.recordTransmittalSent(dir, t.id);
  g = await svc.get(dir, a.summary.id);
  assert.equal(g.summary.stageName, "Transmitted");
  assert.equal((await w.audit.verify()).ok, true);
});

test("supervisory review and cleared list what happens next as a note, not as a task, and earlier steps list no notes", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  const early = await svc.get(rev1, mine[0].id);
  assert.ok(early.gate.items.length > 0);
  assert.ok(
    early.gate.items.every((i) => !("note" in i)),
    "a step before supervisory review has no notes",
  );
  const done = await workCase(w, rev1, mine[1].id);
  const before = await svc.get(sup, done.summary.id);
  assert.equal(before.summary.stageName, "Supervisory review");
  assert.deepEqual(
    before.gate.items,
    [
      {
        ok: true,
        note: true,
        text: "Waiting for a supervisor to clear it (supervisory review).",
      },
    ],
    "supervisory review lists what happens next as a note, not a task",
  );
  assert.equal(before.gate.ok, false);
  assert.equal(
    before.gate.items.filter((i) => !i.ok && !i.note).length,
    0,
    "no open task at supervisory review",
  );
  await svc.clearance(sup, done.summary.id, { decision: "cleared" });
  const after = await svc.get(sup, done.summary.id);
  assert.equal(after.summary.stageName, "Cleared");
  assert.deepEqual(after.gate.items, [
    {
      ok: true,
      note: true,
      text: "Cleared. Next, the State QC director approves the Federal upload file for a batch of cases.",
    },
  ]);
  assert.equal(
    after.gate.items.filter((i) => !i.ok).length,
    0,
    "the note is not an open task",
  );
  assert.equal(
    after.gate.ok,
    false,
    "a cleared case still has nothing to move on",
  );
});

test("statewide roles see nothing before transmission and only results after; county is office-scoped; they never read case files", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example"),
    dir = await w.P("director@demo.example");
  const pol = await w.P("policy@demo.example"),
    county = await w.P("county@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  const done = await workCase(w, rev1, mine[1].id);
  await svc.clearance(sup, done.summary.id, { decision: "cleared" });
  assert.equal(
    (await svc.analytics(pol)).cases,
    0,
    "nothing visible before transmission",
  );
  await assert.rejects(
    () =>
      svc
        .list(pol)
        .then((l) => {
          if (l.length) throw new Error("leak");
          return l;
        })
        .then(() => svc.get(pol, done.summary.id)),
    (e: { status?: number }) => e.status === 403,
  );
  const t = await svc.draftTransmittal(dir, 2026);
  await svc.approveTransmittal(dir, t.id);
  assert.equal(
    (await svc.analytics(pol)).cases,
    0,
    "approval is not submission",
  );
  await svc.recordTransmittalSent(dir, t.id);
  assert.equal((await svc.analytics(pol)).cases, 1);
  const c = await svc.analytics(county);
  assert.ok(c.cases <= 1 && c.scope === "office");
  await assert.rejects(
    () => svc.get(county, done.summary.id),
    (e: { status?: number }) => e.status === 403,
  );
});

test("service adapter can deliver cases but can never decide; system admin has no case access", async () => {
  const w = await world();
  const { svc, auth } = w;
  const adapter = await auth.principalOf(w.scenario.adapterId, 1, null);
  const list = await svc.list(adapter);
  assert.equal(list.length, 0, "adapter cannot read cases");
  await assert.rejects(
    () =>
      svc.assign(
        adapter,
        w.scenario.caseIds[0],
        w.ids["reviewer1@demo.example"],
      ),
    (e: { status?: number }) => e.status === 403,
  );
  const admin = await w.P("admin@demo.example");
  assert.equal((await svc.list(admin)).length, 0);
  await assert.rejects(
    () => svc.decideSuggestion(adapter, "x", true, "because"),
    () => true,
  );
  // Nothing creates HG-2 tasks any more, so insert one: the gate must still refuse a service account.
  await w.db.query(
    "INSERT INTO hitl_tasks (id, agency_id, gate_id, kind, case_id, required_role, payload) VALUES ('t-hg2', $1, 'HG-2', 'suggestion', $2, 'qc_reviewer', '{}')",
    [w.cfg.agencyId, w.scenario.caseIds[0]],
  );
  const openSug = { id: "t-hg2" };
  await assert.rejects(
    () =>
      svc.decideSuggestion(
        adapter,
        openSug.id,
        true,
        "machine accepted itself",
      ),
    (e: { status?: number }) => e.status === 403,
  );
  await assert.rejects(
    () =>
      auth.setRoles(
        w.ids["admin@demo.example"],
        ["system_admin", "qc_supervisor"],
        w.ids["admin@demo.example"],
      ),
    (e: { code?: string }) => e.code === "role_conflict",
  );
});

test("nobody changes their own roles by hand: 403 self_role_change with a deny audit row, and a role conflict is reported first (SEC-101)", async () => {
  const w = await world();
  const admin = w.ids["admin@demo.example"];
  await assert.rejects(
    () => w.auth.setRoles(admin, ["system_admin"], admin),
    (e: { code?: string; status?: number }) =>
      e.code === "self_role_change" && e.status === 403,
  );
  const deny = await w.db.query<{ detail: string }>(
    "SELECT detail FROM audit_log WHERE action='user.roles' AND outcome='deny' AND actor_id=$1 AND resource_id=$1",
    [admin],
  );
  assert.equal(deny.rows.length, 1);
  assert.equal(
    (JSON.parse(deny.rows[0].detail) as { reason?: string }).reason,
    "self_grant",
  );
  await assert.rejects(
    () => w.auth.setRoles(admin, ["system_admin", "qc_supervisor"], admin),
    (e: { code?: string }) => e.code === "role_conflict",
  );
  const other = w.ids["reviewer1@demo.example"];
  await w.auth.setRoles(other, ["qc_reviewer"], admin);
  assert.equal((await w.audit.verify()).ok, true);
});

test("a person's role on a service account is refused with a deny audit row, and a service key never carries one (F1, CWE-266)", async () => {
  const w = await world();
  const admin = w.ids["admin@demo.example"];
  const svcId = (
    await w.db.query<{ id: string }>(
      "SELECT id FROM users WHERE kind='service' AND agency_id=$1 LIMIT 1",
      [w.cfg.agencyId],
    )
  ).rows[0].id;
  const human = Object.keys(w.cfg.roles).find(
    (r) =>
      w.cfg.roles[r].kind === "human" &&
      w.cfg.roles[r].permissions.includes("case:read:all"),
  )!;
  await assert.rejects(
    () => w.auth.setRoles(svcId, [human], admin),
    (e: { code?: string; status?: number; message: string }) =>
      e.code === "role_kind" &&
      e.status === 400 &&
      // The role's display name from the agency's vocabulary, never its id (docs/COPY_STANDARD.md).
      e.message.startsWith(`${roleName(w.cfg, human)} is a role for people`) &&
      !e.message.includes(human),
  );
  const deny = await w.db.query<{ detail: string }>(
    "SELECT detail FROM audit_log WHERE action='user.roles' AND outcome='deny' AND resource_id=$1",
    [svcId],
  );
  assert.equal(deny.rows.length, 1);
  assert.equal(
    (JSON.parse(deny.rows[0].detail) as { reason?: string }).reason,
    "role_kind",
  );
  // A role stored before this check existed is dropped when the key is used.
  await w.db.query(
    "INSERT INTO user_roles (user_id, role_id, granted_by) VALUES ($1,$2,$3)",
    [svcId, human, admin],
  );
  const key = await w.auth.createApiKey(svcId, "test", admin);
  const p = (await w.auth.principalFromApiKey(key))!;
  assert.ok(p.roles.length > 0);
  assert.ok(!p.roles.includes(human));
  assert.ok(p.roles.every((r) => w.cfg.roles[r].kind === "service"));
  assert.equal((await w.audit.verify()).ok, true);
});

test("calc matches the workbench and thresholds are respected", async () => {
  await world();
  const P = testParams();
  const base = {
    hh: 2,
    ed: false,
    cat: true,
    earned: 0,
    unearned: 400,
    medical: 0,
    depcare: 0,
    child: 0,
    rent: 700,
    util: 150,
    homeless: false,
  };
  const v = variance(base, { ...base, unearned: 440 }, P);
  assert.equal(v.over, false);
  assert.equal(v.item8, 1);
  const v2 = variance(base, { ...base, unearned: 1200 }, P);
  assert.equal(v2.over, true);
  assert.equal(v2.item8, 2);
});

test("recording the upload as sent releases only its approved cases", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example"),
    dir = await w.P("director@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  const first = await workCase(w, rev1, mine[0].id);
  await svc.clearance(sup, first.summary.id, { decision: "cleared" });
  const t = await svc.draftTransmittal(dir, 2026);
  assert.equal(t.count, 1);
  const second = await workCase(w, rev1, mine[1].id);
  await svc.clearance(sup, second.summary.id, { decision: "cleared" });
  await svc.approveTransmittal(dir, t.id);
  await assert.rejects(
    () => svc.recordTransmittalSent(sup, t.id),
    (e: { code?: string }) => e.code === "forbidden",
  );
  await svc.recordTransmittalSent(dir, t.id);
  assert.equal(
    (await svc.get(dir, first.summary.id)).summary.stageName,
    "Transmitted",
  );
  assert.equal(
    (await svc.get(dir, second.summary.id)).summary.stageName,
    "Cleared",
    "not in the file, so not transmitted",
  );
});

test("case patch rejects wrong types instead of storing them", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example");
  const c = (await svc.list(rev1)).find((x) => x.reviewerId === rev1.id)!;
  let g = await svc.get(rev1, c.id);
  await svc.advance(rev1, c.id, g.summary.version);
  g = await svc.get(rev1, c.id);
  await assert.rejects(
    () => svc.update(rev1, c.id, { tasks: "nope" } as never, g.summary.version),
    (e: { code?: string }) => e.code === "bad_value",
  );
  await assert.rejects(
    () =>
      svc.update(
        rev1,
        c.id,
        { sq: { ...g.data.sq, earned: -5 } },
        g.summary.version,
      ),
    (e: { code?: string }) => e.code === "bad_value",
  );
});

test("draft, approval and recorded submission cannot be skipped or duplicated", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example"),
    dir = await w.P("director@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  const first = await workCase(w, rev1, mine[0].id);
  await svc.clearance(sup, first.summary.id, { decision: "cleared" });
  await assert.rejects(
    () => svc.draftTransmittal(dir, 2031),
    (e: { code?: string }) => e.code === "nothing_to_send",
  );
  const t = await svc.draftTransmittal(dir, 2026);
  assert.equal(t.count, 1);
  await assert.rejects(
    () => svc.recordTransmittalSent(dir, t.id),
    (e: { code?: string }) => e.code === "wrong_state",
  );
  await assert.rejects(
    () => svc.draftTransmittal(dir, 2026),
    (e: { code?: string }) => e.code === "review_already_reserved",
    "the same case is not drafted twice",
  );
  await svc.approveTransmittal(dir, t.id);
  await assert.rejects(
    () => svc.draftTransmittal(dir, 2026),
    (e: { code?: string }) => e.code === "review_already_reserved",
  );
  await assert.rejects(
    () => svc.approveTransmittal(dir, t.id),
    (e: { code?: string }) => e.code === "wrong_state",
    "approval happens once",
  );
  await svc.recordTransmittalSent(dir, t.id);
  await assert.rejects(
    () => svc.recordTransmittalSent(dir, t.id),
    (e: { code?: string }) => e.code === "wrong_state",
  );
});

test("the required review tasks cannot be added, removed or relabelled", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example");
  const c = (await svc.list(rev1)).find((x) => x.reviewerId === rev1.id)!;
  let g = await svc.get(rev1, c.id);
  await svc.advance(rev1, c.id, g.summary.version);
  g = await svc.get(rev1, c.id);
  const tasks = g.data.tasks;
  await assert.rejects(
    () => svc.update(rev1, c.id, { tasks: tasks.slice(1) }, g.summary.version),
    (e: { code?: string }) => e.code === "bad_value",
    "removing a task",
  );
  await assert.rejects(
    () =>
      svc.update(
        rev1,
        c.id,
        { tasks: [...tasks, { ...tasks[0], k: "extra" }] },
        g.summary.version,
      ),
    (e: { code?: string }) => e.code === "bad_value",
    "adding a task",
  );
  await assert.rejects(
    () =>
      svc.update(
        rev1,
        c.id,
        { tasks: tasks.map((t, i) => (i ? t : { ...t, req: false })) },
        g.summary.version,
      ),
    (e: { code?: string }) => e.code === "bad_value",
    "making a task optional",
  );
});

test("household size must be a whole number from 1 to 30", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example");
  const c = (await svc.list(rev1)).find((x) => x.reviewerId === rev1.id)!;
  let g = await svc.get(rev1, c.id);
  await svc.advance(rev1, c.id, g.summary.version);
  g = await svc.get(rev1, c.id);
  for (const hh of [0, 0.4, 31, 1e12, -1])
    await assert.rejects(
      () =>
        svc.update(rev1, c.id, { sq: { ...g.data.sq, hh } }, g.summary.version),
      (e: { code?: string }) => e.code === "bad_value",
      `hh ${hh}`,
    );
});

test("clearing freezes the result; it cannot be changed, and a cleared case with no frozen result is not drafted", async () => {
  const w = await world();
  const { svc, db } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example"),
    dir = await w.P("director@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  const a = await workCase(w, rev1, mine[0].id);
  await svc.clearance(sup, a.summary.id, { decision: "cleared" });
  const fr = (
    await db.query<{
      case_id: string;
      round: number;
      agency_id: string;
      item8: number;
      allotment_cents: unknown;
      error_amount_cents: unknown;
      below_tier: boolean;
      item71: number | null;
      input_hash: string;
      rule_trace: string;
      rule_set_hash: string;
      frozen_by: string;
      frozen_at: Date;
    }>("SELECT * FROM case_results WHERE case_id=$1", [a.summary.id])
  ).rows;
  assert.equal(fr.length, 1);
  assert.match(fr[0].input_hash, /^[0-9a-f]{64}$/);
  assert.ok(
    JSON.parse(fr[0].rule_trace).length > 0,
    "the dated rules behind the result are recorded",
  );
  await assert.rejects(
    () =>
      db.query("UPDATE case_results SET item8=1 WHERE case_id=$1", [
        a.summary.id,
      ]),
    /cannot be changed/,
  );
  await assert.rejects(
    () => db.query("DELETE FROM case_results WHERE case_id=$1", [a.summary.id]),
    /cannot be changed/,
  );
  // A case forced to Cleared without going through supervisory review has nothing frozen, so it cannot enter a transmittal.
  const b = await workCase(w, rev1, mine[1].id);
  await svc.clearance(sup, b.summary.id, { decision: "cleared" });
  await db.query(
    "ALTER TABLE case_results DISABLE TRIGGER case_results_no_change",
  );
  await db.query("DELETE FROM case_results WHERE case_id=$1", [b.summary.id]);
  await db.query(
    "ALTER TABLE case_results ENABLE TRIGGER case_results_no_change",
  );
  await assert.rejects(
    () => svc.draftTransmittal(dir, 2026),
    (e: { code?: string }) => e.code === "no_frozen_result",
  );
});

test("findings of a case released to FNA cannot be changed (Handbook 310 section 1240), and a single cleared case can be transmitted", async () => {
  const w = await world();
  const { svc, db } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example"),
    dir = await w.P("director@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  const a = await workCase(w, rev1, mine[0].id);
  await svc.clearance(sup, a.summary.id, { decision: "cleared" });
  await assert.rejects(
    () =>
      db.query("UPDATE cases SET item8=COALESCE(item8,0)%4+1 WHERE id=$1", [
        a.summary.id,
      ]),
    /can only be sent to the Federal office/,
  );
  const t = await svc.draftTransmittal(dir, 2026);
  assert.equal(t.count, 1, "no minimum batch size: cases are not held");
  await svc.approveTransmittal(dir, t.id);
  await svc.recordTransmittalSent(dir, t.id);
  await assert.rejects(
    () =>
      db.query(
        "UPDATE cases SET error_amount=COALESCE(error_amount,0)+1 WHERE id=$1",
        [a.summary.id],
      ),
    /cannot be changed/,
  );
  await assert.rejects(
    () => db.query("UPDATE cases SET stage=4 WHERE id=$1", [a.summary.id]),
    /cannot be changed/,
  );
});

/** Works a case at Determination as a negative case with complete, valid FNS-245 findings and moves it to supervisory review. */
async function negativeToSupervisoryReview(
  w: Awaited<ReturnType<typeof world>>,
  rev: Principal,
  caseId: string,
) {
  await workCaseToDetermination(w.svc, rev, caseId, null);
  await w.db.query("UPDATE cases SET case_type='Negative' WHERE id=$1", [
    caseId,
  ]);
  let g = await w.svc.get(rev, caseId);
  await w.svc.update(
    rev,
    caseId,
    {
      findings: [],
      disposition: DISP_COMPLETE,
      fns245: completeFns245,
      negativeReview: {
        actionType: "1",
        notice: "1",
        reason: "11",
        reasonValid: "1",
      },
    },
    g.summary.version,
  );
  g = await w.svc.get(rev, caseId);
  await w.svc.advance(rev, caseId, g.summary.version);
  g = await w.svc.get(rev, caseId);
  const words =
    "The reviewer read the case record and the notice, checked the reason the agency gave against the record, and recorded the result on Form FNS-245.";
  await w.svc.update(
    rev,
    caseId,
    {
      narrE: words,
      narrF: words,
      docs: g.data.docs.map((d) => ({ ...d, st: "Requested" as const })),
    },
    g.summary.version,
  );
  g = await w.svc.get(rev, caseId);
  await w.svc.advance(rev, caseId, g.summary.version);
}

test("REP-18: release recomputes each case hash; a case changed after clearing is refused by name, and the upload releases once the cases match their frozen round again", async () => {
  const w = await world();
  const { svc, db } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example"),
    dir = await w.P("director@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  const a = await workCase(w, rev1, mine[0].id);
  await svc.clearance(sup, a.summary.id, { decision: "cleared" });
  await negativeToSupervisoryReview(w, rev1, mine[1].id);
  await svc.clearance(sup, mine[1].id, { decision: "cleared" });
  const n = await svc.get(sup, mine[1].id);
  assert.equal(n.summary.stageName, "Cleared");
  const t = await svc.draftTransmittal(dir, 2026);
  assert.equal(t.count, 1, "the draft holds the active case only");
  const nt = await svc.draftTransmittal(dir, 2026, "Negative");
  assert.equal(nt.count, 1, "the negative draft holds only the negative case");
  const before = (
    await db.query<{ id: string; data: string }>(
      "SELECT id, data FROM cases WHERE id = ANY($1::text[])",
      [[a.summary.id, n.summary.id]],
    )
  ).rows;
  // The cases trigger fixes item8, disposition and error amount of a cleared case, but not its data, so the migration login can still change the inputs.
  await db.query(
    "UPDATE cases SET data = jsonb_set(data::jsonb, '{ew,earned}', to_jsonb((data::jsonb->'ew'->>'earned')::numeric + 10000))::text WHERE id=$1",
    [a.summary.id],
  );
  await db.query(
    "UPDATE cases SET data = jsonb_set(data::jsonb, '{fns245,noticeLanguage}', '\"2\"')::text WHERE id=$1",
    [n.summary.id],
  );
  for (const [id, reviewNo] of [
    [t.id, a.summary.reviewNo],
    [nt.id, n.summary.reviewNo],
  ])
    await assert.rejects(
      () => svc.approveTransmittal(dir, id),
      (e: { code?: string; status?: number; message?: string }) =>
        e.code === "frozen_result_changed" &&
        e.status === 409 &&
        e.message?.includes(`was not approved: ${reviewNo}.`),
    );
  assert.equal((await svc.get(dir, a.summary.id)).summary.stageName, "Cleared");
  assert.equal((await svc.getTransmittal(dir, t.id)).status, "drafted");
  for (const r of before)
    await db.query("UPDATE cases SET data=$2 WHERE id=$1", [r.id, r.data]);
  await svc.approveTransmittal(dir, t.id);
  await svc.recordTransmittalSent(dir, t.id);
  await svc.approveTransmittal(dir, nt.id);
  await svc.recordTransmittalSent(dir, nt.id);
  assert.equal(
    (await svc.get(dir, a.summary.id)).summary.stageName,
    "Transmitted",
  );
  assert.equal(
    (await svc.get(dir, n.summary.id)).summary.stageName,
    "Transmitted",
  );
  assert.equal((await w.audit.verify()).ok, true);
});

test("REP-18: the frozen hash covers the findings, and a result frozen before it did is still checked as it was then", async () => {
  const w = await world();
  const { svc, db } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example"),
    dir = await w.P("director@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  const [a, b] = [mine[0].id, mine[1].id];
  for (const id of [a, b]) {
    await workCase(w, rev1, id);
    await svc.clearance(sup, id, { decision: "cleared" });
  }
  // Case b as clearing stored it before the hash covered the findings: SHA-256 of the sorted JSON of the two budgets, Comparison II, the authorized allotment and the month.
  const sorted = (v: unknown): string =>
    JSON.stringify(v, (_k, x: unknown) =>
      x && typeof x === "object" && !Array.isArray(x)
        ? Object.fromEntries(
            Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1)),
          )
        : x,
    );
  const row = (
    await db.query<{ data: string; sample_month: string }>(
      "SELECT data, sample_month FROM cases WHERE id=$1",
      [b],
    )
  ).rows[0];
  const d = JSON.parse(row.data) as Record<string, unknown>;
  const legacy = createHash("sha256")
    .update(
      sorted({
        ew: d.ew,
        sq: d.sq,
        cmp2: d.cmp2 ?? null,
        authorized: d.authorized ?? null,
        month: row.sample_month,
      }),
    )
    .digest("hex");
  await db.query(
    "INSERT INTO case_results (case_id, round, agency_id, item8, allotment_cents, error_amount_cents, below_tier, item71, input_hash, rule_trace, rule_set_hash, frozen_by) SELECT case_id, round + 1, agency_id, item8, allotment_cents, error_amount_cents, below_tier, item71, $2, rule_trace, rule_set_hash, frozen_by FROM case_results WHERE case_id=$1",
    [b, legacy],
  );
  const t = await svc.draftTransmittal(dir, 2026);
  assert.equal(t.count, 2);
  // A finding changed after clearing: the hash of case a no longer matches, so release refuses it by name. Case b, frozen the old way, is not named.
  const before = (
    await db.query<{ data: string }>("SELECT data FROM cases WHERE id=$1", [a])
  ).rows[0].data;
  const changed = JSON.parse(before) as {
    findings: { note?: string }[];
    ew: { earned: number };
  };
  changed.findings = [
    {
      ...(changed.findings[0] ?? {
        elem: 311,
        nature: 38,
        cause: 1,
        finding: 2,
        amount: 100,
        discovery: 4,
        verified: 4,
        occurrence: 2,
      }),
      note: "Changed after clearing",
    },
  ];
  await db.query("UPDATE cases SET data=$2 WHERE id=$1", [
    a,
    JSON.stringify(changed),
  ]);
  const reviewNo = (await svc.get(dir, a)).summary.reviewNo;
  await assert.rejects(
    () => svc.approveTransmittal(dir, t.id),
    (e: { code?: string; message?: string }) =>
      e.code === "frozen_result_changed" &&
      (e.message ?? "").includes(`: ${reviewNo}. Reopen`),
  );
  await db.query("UPDATE cases SET data=$2 WHERE id=$1", [a, before]);
  await svc.approveTransmittal(dir, t.id);
  await svc.recordTransmittalSent(dir, t.id);
  for (const id of [a, b])
    assert.equal((await svc.get(dir, id)).summary.stageName, "Transmitted");
});

test("FNS-380-1 Item 14: the Federal source exclusion is coded cause 8, and Section 2 keeps it", async () => {
  const w = await world(29_800);
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  let id = "";
  for (const c of mine) {
    await workCaseToDetermination(svc, rev1, c.id);
    if ((await svc.get(rev1, c.id)).variance?.over === false) {
      id = c.id;
      break;
    }
  }
  assert.ok(id);
  const finding = {
    elem: 311,
    nature: 38,
    cause: 1,
    finding: 2 as const,
    amount: 4000,
    discovery: 4,
    verified: 4,
    occurrence: 2,
    exclusion: {
      rule: "qc.variance_excl.federal_source_info",
      facts: {
        "v.info_from_appropriate_federal_source": true,
        "v.correctly_processed_timely": true,
      },
    },
  };
  let g = await svc.get(rev1, id);
  await svc.update(rev1, id, { findings: [finding] }, g.summary.version);
  g = await svc.get(rev1, id);
  assert.deepEqual(
    g.gate.items.filter((i) => !i.ok).map((i) => i.text),
    [
      "Finding 1: a variance left out under the Federal source exclusion is coded cause 8 (Form FNS-380-1 item 14). Choose cause 8, or remove the exclusion",
    ],
  );
  // Section 2 still records it, whatever cause it carries.
  assert.deepEqual(
    (await svc.recordPreview(rev1, id)).record.findings.map(
      (f) => f.item14_cause,
    ),
    [1],
  );
  await svc.update(
    rev1,
    id,
    { findings: [{ ...finding, cause: 8 }] },
    g.summary.version,
  );
  g = await svc.get(rev1, id);
  assert.deepEqual(
    g.gate.items.filter((i) => !i.ok),
    [],
  );
});

test("FNS-380-1 item 7: a reviewer records each disposition code on an active case, and an unknown code is refused in plain words", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example");
  const c = (await svc.list(rev1)).find((x) => x.reviewerId === rev1.id)!;
  for (const code of DISP_CODES) {
    const g = await svc.get(rev1, c.id);
    await svc.update(rev1, c.id, { disposition: code }, g.summary.version);
    const after = await svc.get(rev1, c.id);
    assert.equal(after.summary.disposition, code);
    assert.equal(after.data.history.at(-1)!.text, "Updated disposition");
  }
  const g = await svc.get(rev1, c.id);
  for (const bad of ["5", "", null, 1])
    await assert.rejects(
      () =>
        svc.update(
          rev1,
          c.id,
          { disposition: bad } as never,
          g.summary.version,
        ),
      (e: { code?: string; status?: number; message?: string }) =>
        e.code === "bad_disposition" &&
        e.status === 400 &&
        e.message ===
          `Choose a disposition from Form FNS-380-1 item 7: ${DISP_WORDS}.`,
      `refuses ${String(bad)}`,
    );
  assert.equal(
    (await svc.get(rev1, c.id)).summary.disposition,
    DISP_CODES.at(-1),
    "a refused code changes nothing",
  );
  const logged = (
    await w.db.query<{ detail: string }>(
      "SELECT detail FROM audit_log WHERE action='case.update' AND resource_id=$1 ORDER BY seq",
      [c.id],
    )
  ).rows.map((r) => JSON.parse(r.detail) as { disposition?: { to: string } });
  assert.deepEqual(
    logged.map((d) => d.disposition?.to),
    DISP_CODES,
    "each change is audited with its code",
  );
  // The database refuses a code outside item 7 even when the service is bypassed.
  await assert.rejects(
    () => w.db.query("UPDATE cases SET disposition='9' WHERE id=$1", [c.id]),
    /check/,
  );
});

test("FNS-245 item N: a negative case records its disposition from the Form FNS-245 codes, and a code outside them is refused", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example");
  const c = (await svc.list(rev1)).find((x) => x.reviewerId === rev1.id)!;
  await w.db.query("UPDATE cases SET case_type='Negative' WHERE id=$1", [c.id]);
  for (const code of Object.keys(NEGATIVE_DISP)) {
    const g = await svc.get(rev1, c.id);
    await svc.update(rev1, c.id, { disposition: code }, g.summary.version);
    assert.equal((await svc.get(rev1, c.id)).summary.disposition, code);
  }
  const g = await svc.get(rev1, c.id);
  await assert.rejects(
    () => svc.update(rev1, c.id, { disposition: "5" }, g.summary.version),
    (e: { code?: string; message?: string }) =>
      e.code === "bad_disposition" &&
      e.message ===
        `Choose a disposition from Form FNS-245 item N: ${NEGATIVE_DISP_WORDS}.`,
  );
});

test("FNS-245 item N: a negative case at Determination is asked for its disposition and shows the recorded code", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example");
  const c = (await svc.list(rev1)).find((x) => x.reviewerId === rev1.id)!;
  // The shared fixture works an active case; the case becomes negative once it is at Determination.
  await workCaseToDetermination(svc, rev1, c.id, null);
  await w.db.query("UPDATE cases SET case_type='Negative' WHERE id=$1", [c.id]);
  let g = await svc.get(rev1, c.id);
  const ask = `Record the disposition of the review (Form FNS-245 item N): ${NEGATIVE_DISP_WORDS}`;
  assert.ok(g.gate.items.some((i) => !i.ok && i.text === ask));
  await assert.rejects(
    () => svc.advance(rev1, c.id, g.summary.version),
    (e: { code?: string; extra?: { text: string }[] }) =>
      e.code === "gate_open" && (e.extra ?? []).some((i) => i.text === ask),
  );
  await svc.update(
    rev1,
    c.id,
    { disposition: DISP_COMPLETE },
    g.summary.version,
  );
  g = await svc.get(rev1, c.id);
  assert.ok(
    g.gate.items.some(
      (i) =>
        i.ok &&
        i.text ===
          `Disposition recorded (Form FNS-245 item N): ${DISP_COMPLETE} ${NEGATIVE_DISP[DISP_COMPLETE]}`,
    ),
  );
  assert.ok(!g.gate.items.some((i) => i.text === ask));
  assert.ok(
    !g.gate.items.some((i) => i.text.startsWith("Computation sheet")),
    "a negative case has no computation sheet to accept",
  );
});

test("FNS-245: a negative case with its findings moves through supervisory review, and clearing freezes the findings with the valid or invalid result", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example");
  const c = (await svc.list(rev1)).find((x) => x.reviewerId === rev1.id)!;
  await workCaseToDetermination(svc, rev1, c.id, null);
  await w.db.query("UPDATE cases SET case_type='Negative' WHERE id=$1", [c.id]);
  let g = await svc.get(rev1, c.id);
  await svc.update(
    rev1,
    c.id,
    {
      findings: [],
      disposition: DISP_COMPLETE,
      fns245: fns245Identification,
    },
    g.summary.version,
  );
  g = await svc.get(rev1, c.id);
  assert.ok(
    g.gate.items.some(
      (i) =>
        !i.ok && i.text === "Record FNS-245 12(a). Reason in the case record.",
    ),
    "a completed review asks for each FNS-245 item it lacks",
  );
  await assert.rejects(
    () =>
      svc.update(
        rev1,
        c.id,
        { fns245: { ...fns245Identification, recordedReason: "35" } },
        g.summary.version,
      ),
    /Choose a code for 12\(a\). Reason in the case record/,
  );
  await svc.update(
    rev1,
    c.id,
    {
      fns245: {
        ...completeFns245,
        finding: "2",
        noticeClarity: "2",
        variances: [{ element: "540", nature: "091" }],
      },
    },
    g.summary.version,
  );
  g = await svc.get(rev1, c.id);
  assert.ok(
    g.gate.items.some(
      (i) => i.ok && i.text === "Current FNS-245 reporting answers recorded",
    ),
    "a notice that broke the rules makes the action invalid (Handbook 310 s.1350.2)",
  );
  assert.deepEqual(
    g.gate.items.filter((i) => !i.ok),
    [],
  );
  await svc.advance(rev1, c.id, g.summary.version);
  g = await svc.get(rev1, c.id);
  const words =
    "The reviewer read the case record and the notice, checked the reason the agency gave against the record, and recorded the result on Form FNS-245.";
  await svc.update(
    rev1,
    c.id,
    {
      narrE: words,
      narrF: words,
      docs: g.data.docs.map((d) => ({ ...d, st: "Requested" as const })),
    },
    g.summary.version,
  );
  g = await svc.get(rev1, c.id);
  await svc.advance(rev1, c.id, g.summary.version);
  g = await svc.get(rev1, c.id);
  assert.equal(g.summary.stageName, "Supervisory review");
  await svc.clearance(sup, c.id, { decision: "cleared" });
  const frozen = (
    await w.db.query<{
      disposition: string;
      finding: string;
      fns245_report: {
        report: { noticeClarity: string; recordedReason: string };
      };
      round: number;
    }>(
      "SELECT disposition, finding, fns245_report, round FROM negative_case_results WHERE case_id=$1",
      [c.id],
    )
  ).rows;
  assert.equal(frozen.length, 1);
  assert.equal(frozen[0].disposition, DISP_COMPLETE);
  assert.equal(frozen[0].finding, "invalid");
  assert.equal(frozen[0].fns245_report.report.noticeClarity, "2");
  assert.equal(frozen[0].fns245_report.report.recordedReason, "11");
  assert.equal(frozen[0].round, 1);
  await assert.rejects(
    () =>
      w.db.query(
        "UPDATE negative_case_results SET finding='valid' WHERE case_id=$1",
        [c.id],
      ),
    /cannot be changed/,
  );
});

test("FNS-380-1 item 7: an active case cannot leave Determination without a disposition, and a cleared one cannot change it", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  await workCaseToDetermination(svc, rev1, mine[0].id, null);
  let g = await svc.get(rev1, mine[0].id);
  assert.ok(
    g.gate.items.some(
      (i) =>
        !i.ok &&
        i.text ===
          `Record the disposition of the review (Form FNS-380-1 item 7): ${DISP_WORDS}`,
    ),
  );
  await assert.rejects(
    () => svc.advance(rev1, mine[0].id, g.summary.version),
    (e: { code?: string }) => e.code === "gate_open",
  );
  await svc.update(
    rev1,
    mine[0].id,
    { disposition: DISP_COMPLETE },
    g.summary.version,
  );
  g = await svc.get(rev1, mine[0].id);
  assert.ok(
    g.gate.items.some(
      (i) =>
        i.ok &&
        i.text ===
          `Disposition recorded (Form FNS-380-1 item 7): ${DISP_COMPLETE} ${DISP[DISP_COMPLETE]}`,
    ),
  );
  const done = await workCase(w, rev1, mine[1].id);
  await svc.clearance(sup, done.summary.id, { decision: "cleared" });
  await assert.rejects(
    () =>
      w.db.query("UPDATE cases SET disposition=$2 WHERE id=$1", [
        done.summary.id,
        DISP_INCOMPLETE,
      ]),
    /can only be sent to the Federal office/,
  );
});

/** The field lines of one case in a SNAP-QCS upload file: from its review number to the next case or the trailer. */
function caseBlock(file: string, reviewNo: string): string[] {
  const lines = file.split("\n");
  const at = lines.indexOf(reviewNo);
  const end = lines.findIndex(
    (l, i) => i > at && (/^\d{6}$/.test(l) || l.startsWith("$TRAIL")),
  );
  return lines.slice(at + 1, end);
}

/** FNS-380-1 item 7: a case coded incomplete carries item 9 but no finding (item 8) or error amount (item 10). */
function assertNotComplete(b: string[]) {
  assert.ok(b.includes(`{380.D.Disposition}${DISP_INCOMPLETE}`));
  assert.ok(
    !b.some(
      (l) =>
        l.startsWith("{380.D.Finding}") || l.startsWith("{380.D.ErrorAmount}"),
    ),
    "a review that is not complete carries no finding or error amount (item 7)",
  );
  assert.ok(
    b.some((l) => l.startsWith("{380.D.Allotment}")),
    "item 9 stays",
  );
}

test("FNS-380-1 item 7: the upload file carries each case's stored disposition, and a case with none stops the file", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example"),
    dir = await w.P("director@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  const complete = await workCaseFor(w.svc, rev1, mine[0].id);
  const incomplete = await workCaseFor(
    w.svc,
    rev1,
    mine[1].id,
    true,
    DISP_INCOMPLETE,
  );
  const missing = await workCase(w, rev1, mine[2].id);
  for (const c of [complete, incomplete, missing])
    assert.equal(c.summary.stageName, "Supervisory review");
  for (const c of [complete, incomplete, missing])
    await svc.clearance(sup, c.summary.id, { decision: "cleared" });
  // Not possible through the service: the disposition is lost after clearance, as an old record might be. Clearing refuses a case with none,
  // and the cleared-case lock refuses the change, so the test lifts the lock for this one write.
  await w.db.query("ALTER TABLE cases DISABLE TRIGGER cases_protect_findings");
  await w.db.query("UPDATE cases SET disposition=NULL WHERE id=$1", [
    missing.summary.id,
  ]);
  await w.db.query("ALTER TABLE cases ENABLE TRIGGER cases_protect_findings");
  await assert.rejects(
    () => svc.draftTransmittal(dir, 2026),
    (e: { code?: string; status?: number; message?: string }) =>
      e.code === "no_disposition" &&
      e.status === 409 &&
      e.message ===
        `These cases have no disposition recorded: ${missing.summary.reviewNo}. Record the disposition (Form FNS-380-1 item 7) on each case, then make the upload file again.`,
  );
  // Take the case with no disposition out of the run, as a director would by fixing it first.
  await w.db.query("UPDATE cases SET sample_month='2030-01' WHERE id=$1", [
    missing.summary.id,
  ]);
  const t = await svc.draftTransmittal(dir, 2026);
  assert.equal(t.count, 2);
  const file = (await svc.getTransmittal(dir, t.id)).file_text;
  const a = caseBlock(file, complete.summary.reviewNo);
  assert.ok(a.includes(`{380.D.Disposition}${DISP_COMPLETE}`));
  assert.ok(a.some((l) => l.startsWith("{380.D.Finding}")));
  assertNotComplete(caseBlock(file, incomplete.summary.reviewNo));
});

/** The audit rows for case.reopen on one case, oldest first. */
async function reopenAudit(w: Awaited<ReturnType<typeof world>>, id: string) {
  return (
    await w.db.query<{ outcome: string; actor_id: string; detail: string }>(
      "SELECT outcome, actor_id, detail FROM audit_log WHERE action='case.reopen' AND resource_id=$1 ORDER BY seq",
      [id],
    )
  ).rows.map((r) => ({
    ...r,
    detail: JSON.parse(r.detail) as {
      refused?: string;
      reason?: string;
      rule?: string;
    },
  }));
}
/** The frozen rounds of an active case, lowest first. */
async function frozenRounds(w: Awaited<ReturnType<typeof world>>, id: string) {
  return (
    await w.db.query<{ round: number }>(
      "SELECT round FROM case_results WHERE case_id=$1 ORDER BY round",
      [id],
    )
  ).rows.map((x) => Number(x.round));
}
const WHY = "The shelter cost needs another look";

test("reopen: a supervisor reopens a cleared case with a reason, it goes back to supervisory review, and the next clearing freezes round 2; no reason and a role without case:reopen are refused and audited", async () => {
  const w = await world();
  const { svc, db } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example"),
    dir = await w.P("director@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  const a = await workCase(w, rev1, mine[0].id);
  const id = a.summary.id;
  await svc.clearance(sup, id, { decision: "cleared" });
  for (const reason of [undefined, "  ", "abc"])
    await assert.rejects(
      () => svc.reopen(sup, id, reason),
      (e: { code?: string; status?: number }) =>
        e.code === "reason_required" && e.status === 400,
    );
  // The reviewer and the director hold no case:reopen.
  for (const who of [rev1, dir])
    await assert.rejects(
      () => svc.reopen(who, id, WHY),
      (e: { status?: number }) => e.status === 403,
    );
  // The second step is needed, as for clearing (HG-3).
  const staleSup = await w.P("supervisor@demo.example", 2, false);
  await assert.rejects(
    () => svc.reopen(staleSup, id, WHY),
    (e: { code?: string }) => e.code === "step_up_required",
  );
  assert.equal((await svc.get(sup, id)).summary.stageName, "Cleared");
  const refused = await reopenAudit(w, id);
  assert.equal(refused.length, 6);
  assert.ok(refused.every((r) => r.outcome === "deny" && r.detail.refused));
  assert.deepEqual(
    refused.slice(3, 5).map((r) => r.actor_id),
    [rev1.id, dir.id],
  );
  const r = await svc.reopen(sup, id, WHY);
  assert.deepEqual(r, { stage: "Supervisory review", withdrawn: [] });
  assert.equal(
    (await svc.get(sup, id)).summary.stageName,
    "Supervisory review",
  );
  const last = (await svc.events(sup, id)).at(-1)!;
  assert.deepEqual(
    [last.kind, last.from, last.to, last.how, last.reason, last.by],
    ["stage", "Cleared", "Supervisory review", "reopen", WHY, sup.id],
  );
  const ok = (await reopenAudit(w, id)).at(-1)!;
  assert.equal(ok.outcome, "success");
  assert.equal(ok.detail.reason, WHY);
  // A reopened case is cleared again in supervisory review; the freeze writes round 2 and keeps round 1.
  await svc.clearance(sup, id, { decision: "cleared" });
  assert.deepEqual(await frozenRounds(w, id), [1, 2]);
  assert.equal((await svc.get(sup, id)).summary.stageName, "Cleared");
  // The cleared-case lock still holds outside the reopen: the session value is set for one case inside one transaction.
  await assert.rejects(
    () =>
      db.query("UPDATE cases SET stage=$2 WHERE id=$1", [id, a.summary.stage]),
    /can only be sent to the Federal office/,
  );
  assert.equal((await w.audit.verify()).ok, true);
});

test("REP-18 with reopen: a case changed after clearing is refused at release, reopened, cleared again as round 2, and a new upload file releases", async () => {
  const w = await world();
  const { svc, db } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example"),
    dir = await w.P("director@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  const a = await workCase(w, rev1, mine[0].id);
  const id = a.summary.id;
  await svc.clearance(sup, id, { decision: "cleared" });
  const t = await svc.draftTransmittal(dir, 2026);
  // The migration login changes the inputs of the cleared case: the trigger fixes its findings, not its data.
  await db.query(
    "UPDATE cases SET data = jsonb_set(data::jsonb, '{ew,earned}', to_jsonb((data::jsonb->'ew'->>'earned')::numeric + 10000))::text WHERE id=$1",
    [id],
  );
  await assert.rejects(
    () => svc.approveTransmittal(dir, t.id),
    (e: { code?: string; message?: string }) =>
      e.code === "frozen_result_changed" &&
      e.message ===
        `These cases changed after they were cleared, so this upload was not approved: ${a.summary.reviewNo}. Reopen each case, clear it again in supervisory review, then make a new Federal upload file.`,
  );
  const r = await svc.reopen(
    sup,
    id,
    "Earned income changed after clearing; check it again",
  );
  assert.deepEqual(r.withdrawn, [t.id]);
  assert.equal((await svc.getTransmittal(dir, t.id)).status, "withdrawn");
  await assert.rejects(
    () => svc.approveTransmittal(dir, t.id),
    (e: { code?: string }) => e.code === "wrong_state",
  );
  await svc.clearance(sup, id, { decision: "cleared" });
  assert.deepEqual(await frozenRounds(w, id), [1, 2]);
  const t2 = await svc.draftTransmittal(dir, 2026);
  assert.equal(t2.count, 1);
  await svc.approveTransmittal(dir, t2.id);
  await svc.recordTransmittalSent(dir, t2.id);
  assert.equal((await svc.get(dir, id)).summary.stageName, "Transmitted");
  assert.equal((await w.audit.verify()).ok, true);
});

test("reopen is refused for a case released to FNA and for the supervisor who reviewed the case (SOD-8), and both refusals are audited", async () => {
  const w = await world();
  const { svc, scenario, cfg } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example"),
    dir = await w.P("director@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  const a = await workCase(w, rev1, mine[0].id);
  await svc.clearance(sup, a.summary.id, { decision: "cleared" });
  const t = await svc.draftTransmittal(dir, 2026);
  await svc.approveTransmittal(dir, t.id);
  await svc.recordTransmittalSent(dir, t.id);
  await assert.rejects(
    () => svc.reopen(sup, a.summary.id, WHY),
    (e: { code?: string; status?: number; message?: string }) =>
      e.code === "already_released" &&
      e.status === 409 &&
      e.message ===
        "This case was sent to the Federal office, so it cannot be reopened. Record the Regional Office return instead.",
  );
  assert.equal(
    (await svc.get(dir, a.summary.id)).summary.stageName,
    "Transmitted",
  );
  // One person holds the reviewer and the supervisor roles and reviews a case. Another supervisor clears it. The person who reviewed it cannot reopen it.
  const both = await createTestActor(w, {
    email: "reviewer-supervisor@example.test",
    name: "Reviewer And Supervisor",
    roles: [rolesFor(cfg, "reviewer")[0], rolesFor(cfg, "supervisor")[0]],
    office: "State QC Unit",
    supervisorId: scenario.ids.supervisor,
  });
  const bothP = both.principal;
  const b = mine[1].id;
  await svc.assign(sup, b, both.id, "Give the case to the second reviewer");
  await workCase(w, bothP, b);
  await svc.clearance(sup, b, { decision: "cleared" });
  const sod8 = cfg.separationOfDuties.find((x) => x.action === "case:reopen")!;
  await assert.rejects(
    () => svc.reopen(bothP, b, WHY),
    (e: { status?: number; message?: string }) =>
      e.status === 403 && e.message === sod8.text,
  );
  assert.equal((await svc.get(sup, b)).summary.stageName, "Cleared");
  assert.equal((await reopenAudit(w, a.summary.id)).at(-1)!.outcome, "deny");
  const own = (await reopenAudit(w, b)).at(-1)!;
  assert.equal(own.outcome, "deny");
  assert.equal(own.detail.rule, sod8.id);
});

test("recording submission and reopening serialize so a sent file cannot include a reopened case", async () => {
  const w = await world();
  const { svc, db } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example"),
    dir = await w.P("director@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  const a = await workCase(w, rev1, mine[0].id);
  const id = a.summary.id;
  await svc.clearance(sup, id, { decision: "cleared" });
  const t = await svc.draftTransmittal(dir, 2026);
  await svc.approveTransmittal(dir, t.id);
  // Start the reopen immediately after the recording transaction marks the file released.
  let reopening: Promise<unknown> | undefined;
  const RELEASE = "SET status='released'";
  const watch =
    (run: Queryable["query"], inTx: boolean): Queryable["query"] =>
    async (sql, params) => {
      const out = await run(sql, params);
      if (sql.includes(RELEASE) && !reopening) {
        reopening = svc.reopen(sup, id, WHY).catch((e: unknown) => e);
        // Outside a transaction nothing stops the reopen, so it runs to the end before recording moves on.
        if (!inTx) await reopening;
      }
      return out as never;
    };
  const watched = new Proxy(db, {
    get(target, key) {
      if (key === "query") return watch(target.query.bind(target), false);
      if (key === "transaction")
        return <T>(fn: (tx: Queryable) => Promise<T>) =>
          target.transaction((tx) =>
            fn({ query: watch(tx.query.bind(tx), true) }),
          );
      const value: unknown = Reflect.get(target, key);
      return typeof value === "function"
        ? (value as (...args: unknown[]) => unknown).bind(target)
        : value;
    },
  });
  const approver = new CaseService(watched, w.cfg, w.audit, svc.qc);
  await approver.recordTransmittalSent(dir, t.id);
  assert.ok(reopening, "recording submission marked the upload file released");
  const refusal = (await reopening) as { code?: string; status?: number };
  assert.equal(refusal.status, 409);
  // PGlite reads after the transaction; Postgres can read first, then wait on the row lock and find the case moved.
  assert.ok(
    ["already_released", "conflict"].includes(String(refusal.code)),
    String(refusal.code),
  );
  assert.equal((await svc.getTransmittal(dir, t.id)).status, "released");
  assert.equal((await svc.get(dir, id)).summary.stageName, "Transmitted");
  const audited = await reopenAudit(w, id);
  assert.equal(audited.length, 1);
  assert.equal(audited[0].outcome, "deny");
  assert.equal((await w.audit.verify()).ok, true);
});

test("reopen: a change between the checks and the move is refused as a conflict, rolled back and audited, and a failed audit write rolls the move back", async () => {
  const w = await world();
  const { svc, db } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  const a = await workCase(w, rev1, mine[0].id);
  const id = a.summary.id;
  await svc.clearance(sup, id, { decision: "cleared" });
  // The move's UPDATE finds no cleared row, as when another person changed the case after the checks.
  const MOVE = "UPDATE cases SET stage=$2, data=$3, cleared_by=NULL";
  const racing = new Proxy(db, {
    get(target, key) {
      if (key === "transaction")
        return <T>(fn: (tx: Queryable) => Promise<T>) =>
          target.transaction((tx) =>
            fn({
              query: (sql: string, params?: unknown[]) =>
                tx.query(
                  sql.startsWith(MOVE)
                    ? sql.replace(" RETURNING id", " AND false RETURNING id")
                    : sql,
                  params,
                ) as never,
            }),
          );
      const value: unknown = Reflect.get(target, key);
      return typeof value === "function"
        ? (value as (...args: unknown[]) => unknown).bind(target)
        : value;
    },
  });
  const raced = new CaseService(racing, w.cfg, w.audit, svc.qc);
  await assert.rejects(
    () => raced.reopen(sup, id, WHY),
    (e: { code?: string; status?: number }) =>
      e.code === "conflict" && e.status === 409,
  );
  assert.equal((await svc.get(sup, id)).summary.stageName, "Cleared");
  const refused = (await reopenAudit(w, id)).at(-1)!;
  assert.equal(refused.outcome, "deny");
  assert.equal(
    refused.detail.refused,
    "This case was changed by someone else. Reload and try again.",
  );
  // A failure after the move (here the audit write) rolls the move back with it.
  const failingAudit = new Proxy(db, {
    get(target, key) {
      if (key === "transaction")
        return <T>(fn: (tx: Queryable) => Promise<T>) =>
          target.transaction((tx) =>
            fn({
              query: (sql: string, params?: unknown[]) =>
                sql.startsWith("INSERT INTO audit_log")
                  ? Promise.reject(new Error("audit store unavailable"))
                  : (tx.query(sql, params) as never),
            }),
          );
      const value: unknown = Reflect.get(target, key);
      return typeof value === "function"
        ? (value as (...args: unknown[]) => unknown).bind(target)
        : value;
    },
  });
  const unaudited = new CaseService(failingAudit, w.cfg, w.audit, svc.qc);
  await assert.rejects(
    () => unaudited.reopen(sup, id, WHY),
    /audit store unavailable/,
  );
  assert.equal((await svc.get(sup, id)).summary.stageName, "Cleared");
  assert.equal((await w.audit.verify()).ok, true);
});

test("REV-05: an active case the agency issued nothing for, once restored benefits are left out, cannot be coded complete and is pointed to code 2 not subject to review", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example");
  const c = (await svc.list(rev1)).find((x) => x.reviewerId === rev1.id)!;
  await workCaseToDetermination(svc, rev1, c.id);
  let g = await svc.get(rev1, c.id);
  // Handbook 310 s.332: households "that received restored benefits but were otherwise not participating" are listed in error.
  await svc.update(
    rev1,
    c.id,
    {
      authorized: { cents: 12_000, restoredCents: 12_000, source: "reviewer" },
    },
    g.summary.version,
  );
  g = await svc.get(rev1, c.id);
  const ask = `The agency issued no benefits for the sample month once restored or back benefits are left out, so the household did not take part. Code the review ${DISP_NOT_SUBJECT} ${DISP[DISP_NOT_SUBJECT]} (Form FNS-380-1 item 7, Handbook 310 s.332)`;
  assert.equal(g.variance!.authorizedCents, 0);
  assert.ok(g.gate.items.some((i) => !i.ok && i.text === ask));
  await assert.rejects(
    () => svc.advance(rev1, c.id, g.summary.version),
    (e: { code?: string; extra?: { text: string }[] }) =>
      e.code === "gate_open" && (e.extra ?? []).some((i) => i.text === ask),
  );
  await svc.update(
    rev1,
    c.id,
    { disposition: DISP_NOT_SUBJECT },
    g.summary.version,
  );
  g = await svc.get(rev1, c.id);
  assert.ok(!g.gate.items.some((i) => i.text === ask));
  // Any amount issued for the month keeps the case under review.
  await svc.update(
    rev1,
    c.id,
    {
      disposition: DISP_COMPLETE,
      authorized: { cents: 12_000, restoredCents: 11_900, source: "reviewer" },
    },
    g.summary.version,
  );
  g = await svc.get(rev1, c.id);
  assert.ok(!g.gate.items.some((i) => i.text === ask));
});

test("FNS-245 item 10(a) codes 2 and 4 clear without findings; code 2 requires a reason", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  // 7 CFR 275.13(e)(2): "(i) A household which was dropped as a result of a correction for oversampling; (ii) A household which was listed incorrectly in the negative frame."
  // Current FNS-245: codes 2 and 4 require no findings; code 2 needs item 10(b).
  const codes = [DISP_NOT_SUBJECT, "4"];
  for (const [i, code] of codes.entries()) {
    const id = mine[i].id;
    await workCaseToDetermination(svc, rev1, id, null);
    await w.db.query("UPDATE cases SET case_type='Negative' WHERE id=$1", [id]);
    let g = await svc.get(rev1, id);
    await svc.update(
      rev1,
      id,
      { findings: [], disposition: code, fns245: fns245Identification },
      g.summary.version,
    );
    g = await svc.get(rev1, id);
    if (code === "2") {
      assert.ok(g.gate.items.some((x) => !x.ok && x.text.includes("10(b)")));
      await svc.update(
        rev1,
        id,
        { fns245: { ...fns245Identification, nstrReason: "08" } },
        g.summary.version,
      );
      g = await svc.get(rev1, id);
    }
    assert.deepEqual(
      g.gate.items.filter((x) => !x.ok),
      [],
      `code ${code} needs no analysis fields after its applicable answers are recorded`,
    );
    assert.ok(!g.gate.items.some((x) => x.text.startsWith("FNS-245 findings")));
    await svc.advance(rev1, id, g.summary.version);
    g = await svc.get(rev1, id);
    const words =
      "The reviewer found that this action was not subject to review and recorded the reason on Form FNS-245 item N.";
    await svc.update(
      rev1,
      id,
      {
        narrE: words,
        narrF: words,
        docs: g.data.docs.map((d) => ({ ...d, st: "Requested" as const })),
      },
      g.summary.version,
    );
    g = await svc.get(rev1, id);
    await svc.advance(rev1, id, g.summary.version);
    await svc.clearance(sup, id, { decision: "cleared" });
    const frozen = (
      await w.db.query<{ disposition: string; finding: string | null }>(
        "SELECT disposition, finding FROM negative_case_results WHERE case_id=$1",
        [id],
      )
    ).rows;
    assert.deepEqual(frozen, [{ disposition: code, finding: null }]);
  }
});

test("REV-12 to REV-21: a finding that records a variance exclusion is checked against its test record; one that fails stops the case at Determination and at clearing", async () => {
  const w = await world(29_800);
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  let id = "";
  for (const c of mine) {
    await workCaseToDetermination(svc, rev1, c.id);
    if ((await svc.get(rev1, c.id)).variance?.over === false) {
      id = c.id;
      break;
    }
  }
  assert.ok(id, "a case with no error above the threshold");
  // FNS-380-1 Item 14 cause 8: "This variance is excluded from the error determination but must be recorded."
  const federal = {
    elem: 311,
    nature: 38,
    cause: 8,
    finding: 2 as const,
    amount: 4000,
    discovery: 4,
    verified: 4,
    occurrence: 2,
  };
  const facts = {
    "v.info_from_appropriate_federal_source": true,
    "v.correctly_processed_timely": false,
  };
  let g = await svc.get(rev1, id);
  await svc.update(rev1, id, { findings: [federal] }, g.summary.version);
  g = await svc.get(rev1, id);
  assert.deepEqual(
    g.gate.items.filter((i) => !i.ok).map((i) => i.text),
    [
      "Findings recorded but the computed variance is below the threshold",
      "Finding 1: cause 8 is left out of the error. Record the Federal source exclusion with its facts (7 CFR 275.12(d)(2)(v)), or choose another cause",
    ],
  );
  await svc.update(
    rev1,
    id,
    {
      findings: [
        {
          ...federal,
          exclusion: { rule: "qc.variance_excl.federal_source_info", facts },
        },
      ],
    },
    g.summary.version,
  );
  g = await svc.get(rev1, id);
  assert.deepEqual(
    g.gate.items.filter((i) => !i.ok).map((i) => i.text),
    [
      "Finding 1: the facts do not meet the exclusion in 7 CFR 275.12(d)(2)(v). Fix the facts if they are wrong, or remove the exclusion so the variance counts in the error",
    ],
  );
  await assert.rejects(
    () => svc.advance(rev1, id, g.summary.version),
    (e: { code?: string }) => e.code === "gate_open",
  );
  const met = {
    ...federal,
    exclusion: {
      rule: "qc.variance_excl.federal_source_info",
      facts: { ...facts, "v.correctly_processed_timely": true },
    },
  };
  await svc.update(rev1, id, { findings: [met] }, g.summary.version);
  g = await svc.get(rev1, id);
  assert.deepEqual(
    g.gate.items.filter((i) => !i.ok),
    [],
    "an excluded variance is recorded and does not count toward the threshold",
  );
  await svc.advance(rev1, id, g.summary.version);
  g = await svc.get(rev1, id);
  const words =
    "The reviewer recorded the Federal source variance and left it out of the error because the agency acted correctly on current Federal match facts.";
  await svc.update(
    rev1,
    id,
    {
      narrE: words,
      narrF: words,
      docs: g.data.docs.map((d) => ({ ...d, st: "Requested" as const })),
    },
    g.summary.version,
  );
  g = await svc.get(rev1, id);
  await svc.advance(rev1, id, g.summary.version);
  assert.equal(
    (await svc.get(rev1, id)).summary.stageName,
    "Supervisory review",
  );
  // The facts change after Determination (here written straight to the row): clearing checks the exclusion again and refuses.
  const row = (
    await w.db.query<{ data: string }>("SELECT data FROM cases WHERE id=$1", [
      id,
    ])
  ).rows[0];
  const data = JSON.parse(row.data) as {
    findings: { exclusion: { facts: Record<string, boolean> } }[];
  };
  data.findings[0].exclusion.facts["v.correctly_processed_timely"] = false;
  await w.db.query("UPDATE cases SET data=$2 WHERE id=$1", [
    id,
    JSON.stringify(data),
  ]);
  await assert.rejects(
    () => svc.clearance(sup, id, { decision: "cleared" }),
    (e: { code?: string; status?: number; message?: string }) =>
      e.code === "exclusion_not_met" &&
      e.status === 409 &&
      e.message ===
        "Return the case to the reviewer: a recorded exclusion does not meet its test",
  );
  assert.equal(
    (await w.db.query("SELECT 1 FROM case_results WHERE case_id=$1", [id])).rows
      .length,
    0,
    "nothing is frozen",
  );
  // Nothing else is written either: no clearance row, the HG-3 task still open, the case still in supervisory review, and the refusal audited.
  assert.equal(
    (await w.db.query("SELECT 1 FROM clearances WHERE case_id=$1", [id])).rows
      .length,
    0,
  );
  assert.deepEqual(
    (
      await w.db.query<{ status: string }>(
        "SELECT status FROM hitl_tasks WHERE case_id=$1 AND gate_id='HG-3'",
        [id],
      )
    ).rows,
    [{ status: "open" }],
  );
  assert.equal(
    (await svc.get(rev1, id)).summary.stageName,
    "Supervisory review",
  );
  const denied = (
    await w.db.query<{ detail: string }>(
      "SELECT detail FROM audit_log WHERE action='case.clearance' AND resource_id=$1 AND outcome='deny'",
      [id],
    )
  ).rows;
  assert.equal(denied.length, 1);
  assert.deepEqual(JSON.parse(denied[0].detail), {
    reason: "exclusion_not_met",
    items: [
      "Finding 1: the facts do not meet the exclusion in 7 CFR 275.12(d)(2)(v). Fix the facts if they are wrong, or remove the exclusion so the variance counts in the error",
    ],
  });
});

test("Handbook 310 s.622: over the threshold, changing which variances are excluded asks the reviewer to accept the computation sheet again, so Comparison II is rebuilt", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example");
  const id = (await svc.list(rev1)).find((c) => c.reviewerId === rev1.id)!.id;
  await workCaseToDetermination(svc, rev1, id);
  let g = await svc.get(rev1, id);
  // The agency authorized $100 more than the reviewer's figures: Comparison I is over the threshold, so Comparison II is entered.
  await svc.update(
    rev1,
    id,
    {
      authorized: {
        cents: g.variance!.b.allot + 10_000,
        restoredCents: 0,
        source: "reviewer",
      },
      cmp2: g.data.sq,
    },
    g.summary.version,
  );
  g = await svc.get(rev1, id);
  const V = g.variance!;
  assert.equal(V.over, true);
  await svc.update(
    rev1,
    id,
    {
      findings: [
        {
          elem: 311,
          nature: 38,
          cause: 1,
          finding: V.item8 as 2 | 3 | 4,
          amount: V.amt,
          discovery: 4,
          verified: 4,
          occurrence: 2,
        },
      ],
      compReviewed: true,
    },
    g.summary.version,
  );
  g = await svc.get(rev1, id);
  assert.equal(g.variance!.comparisonII, "done");
  assert.deepEqual(
    g.gate.items.filter((i) => !i.ok),
    [],
  );
  const counted = g.data.findings[0];
  // A second variance the reviewer leaves out (7 CFR 275.12(d)(2)(iii)): Comparison II leaves it out too, so the error stays on the first finding.
  const excluded = {
    ...counted,
    cause: 1,
    amount: 5000,
    exclusion: {
      rule: "qc.variance_excl.unreported_not_required",
      facts: {
        "v.change_after_certification": true,
        "v.was_reported": false,
        "v.required_to_be_reported_by_review_date": false,
      },
    },
  };
  await svc.update(
    rev1,
    id,
    { findings: [counted, excluded] },
    g.summary.version,
  );
  g = await svc.get(rev1, id);
  const sheet = "Computation sheet reviewed and accepted by the reviewer";
  assert.deepEqual(
    g.gate.items.filter((i) => !i.ok).map((i) => i.text),
    [sheet],
    "adding an exclusion after Comparison II asks for the sheet again",
  );
  assert.equal(g.data.compReviewed, false);
  await svc.update(rev1, id, { compReviewed: true }, g.summary.version);
  g = await svc.get(rev1, id);
  assert.deepEqual(
    g.gate.items.filter((i) => !i.ok),
    [],
  );
  // The reviewer removes the exclusion. The variance now counts, but Comparison II still leaves it out, so the case would clear short. The sheet must be accepted again.
  const { exclusion: _dropped, ...nowCounted } = excluded;
  await svc.update(
    rev1,
    id,
    { findings: [counted, nowCounted] },
    g.summary.version,
  );
  g = await svc.get(rev1, id);
  assert.deepEqual(
    g.gate.items.filter((i) => !i.ok).map((i) => i.text),
    [sheet],
  );
  await assert.rejects(
    () => svc.advance(rev1, id, g.summary.version),
    (e: { code?: string; extra?: { text: string }[] }) =>
      e.code === "gate_open" && (e.extra ?? []).some((i) => i.text === sheet),
  );
  assert.ok(
    g.data.history.some(
      (h: { text: string }) =>
        h.text ===
        "The excluded variances changed, so the computation sheet must be accepted again. Check that Comparison II leaves out only the excluded variances (Handbook 310 s.622)",
    ),
  );
  // A change that keeps the same variances excluded keeps the acceptance.
  await svc.update(rev1, id, { compReviewed: true }, g.summary.version);
  g = await svc.get(rev1, id);
  await svc.update(
    rev1,
    id,
    { findings: [{ ...counted, note: "Checked again" }, nowCounted] },
    g.summary.version,
  );
  assert.equal((await svc.get(rev1, id)).data.compReviewed, true);
});

test("an excluded variance is frozen with its test and left out of the error: the audit entry holds its result, the trace its rules, and Section 2 and the error counts only the counted variance", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example");
  const id = (await svc.list(rev1)).find((c) => c.reviewerId === rev1.id)!.id;
  await workCaseToDetermination(svc, rev1, id);
  let g = await svc.get(rev1, id);
  await svc.update(
    rev1,
    id,
    {
      authorized: {
        cents: g.variance!.b.allot + 10_000,
        restoredCents: 0,
        source: "reviewer",
      },
      cmp2: g.data.sq,
    },
    g.summary.version,
  );
  g = await svc.get(rev1, id);
  const V = g.variance!;
  assert.equal(V.over, true);
  const counted = {
    elem: 311,
    nature: 38,
    cause: 1,
    finding: V.item8 as 2 | 3 | 4,
    amount: V.amt,
    discovery: 4,
    verified: 4,
    occurrence: 2,
  };
  const rule = "qc.variance_excl.unreported_not_required";
  await svc.update(
    rev1,
    id,
    {
      findings: [
        counted,
        {
          ...counted,
          elem: 363,
          nature: 52,
          amount: 5000,
          exclusion: {
            rule,
            facts: {
              "v.change_after_certification": true,
              "v.was_reported": false,
              "v.required_to_be_reported_by_review_date": false,
            },
          },
        },
      ],
      compReviewed: true,
    },
    g.summary.version,
  );
  g = await svc.get(rev1, id);
  assert.deepEqual(
    g.gate.items.filter((i) => !i.ok),
    [],
  );
  // FNS-380-1 Section 2 holds only the variance that counts (Handbook 310 s.181.2).
  const preview = await svc.recordPreview(rev1, id);
  assert.deepEqual(
    preview.record.findings.map((f) => f.item12_element),
    [311],
  );
  await svc.advance(rev1, id, g.summary.version);
  g = await svc.get(rev1, id);
  const words =
    "The reviewer recorded the shelter variance and left it out of the error because the household did not have to report the change.";
  await svc.update(
    rev1,
    id,
    {
      narrE: words,
      narrF: words,
      docs: g.data.docs.map((d) => ({ ...d, st: "Requested" as const })),
    },
    g.summary.version,
  );
  g = await svc.get(rev1, id);
  const before = (await svc.analytics(sup)) as {
    byElem: Record<string, { n: number }>;
  };
  await svc.advance(rev1, id, g.summary.version);
  await svc.clearance(sup, id, { decision: "cleared" });
  const after = (await svc.analytics(sup)) as {
    byElem: Record<string, { n: number }>;
  };
  assert.equal(
    after.byElem["363"]?.n ?? 0,
    before.byElem["363"]?.n ?? 0,
    "the excluded shelter variance is not an error",
  );
  assert.equal(after.byElem["311"].n, (before.byElem["311"]?.n ?? 0) + 1);
  const audit = (
    await w.db.query<{ detail: string }>(
      "SELECT detail FROM audit_log WHERE action='case.clearance' AND resource_id=$1 AND outcome='success'",
      [id],
    )
  ).rows;
  assert.deepEqual(
    (JSON.parse(audit[0].detail) as { frozen: { exclusions: unknown } }).frozen
      .exclusions,
    [
      {
        finding: 2,
        rule,
        citation: svc.qc
          .exclusionList(`${g.summary.sampleMonth}-01`, [])
          .find((x) => x.rule === rule)!.citation,
        met: true,
      },
    ],
  );
  const fr = (
    await w.db.query<{ rule_trace: string }>(
      "SELECT rule_trace FROM case_results WHERE case_id=$1",
      [id],
    )
  ).rows[0];
  assert.ok(
    (JSON.parse(fr.rule_trace) as { id: string; value: unknown }[]).some(
      (t) => t.id === rule && t.value === true,
    ),
  );
});

test("two supervisory decisions on one case take turns: the second is refused as a conflict and writes nothing, whichever order they start in", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example");
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  const decide = {
    cleared: (id: string) => svc.clearance(sup, id, { decision: "cleared" }),
    returned: (id: string) =>
      svc.clearance(sup, id, {
        decision: "returned",
        comment: "Check the shelter figures again",
      }),
  };
  const orders: (keyof typeof decide)[][] = [
    ["cleared", "cleared"],
    ["returned", "cleared"],
    ["cleared", "returned"],
  ];
  for (const [i, order] of orders.entries()) {
    const id = mine[i].id;
    await workCase(w, rev1, id);
    assert.equal(
      (await svc.get(rev1, id)).summary.stageName,
      "Supervisory review",
    );
    const out = await Promise.allSettled(order.map((d) => decide[d](id)));
    const won = out.findIndex((o) => o.status === "fulfilled");
    assert.equal(
      out.filter((o) => o.status === "fulfilled").length,
      1,
      order.join(" then "),
    );
    const lost = out.find(
      (o): o is PromiseRejectedResult => o.status === "rejected",
    )!;
    assert.equal((lost.reason as { code?: string }).code, "conflict");
    const rows = async (sql: string) =>
      (await w.db.query(sql, [id])).rows.length;
    assert.equal(
      await rows("SELECT 1 FROM clearances WHERE case_id=$1"),
      1,
      "one clearance row",
    );
    const cleared = order[won] === "cleared";
    assert.equal(
      await rows("SELECT 1 FROM case_results WHERE case_id=$1"),
      cleared ? 1 : 0,
    );
    assert.equal(
      (await svc.get(rev1, id)).summary.stageName,
      cleared ? "Cleared" : "Determination",
    );
  }
});

/** Takes a seeded case to Determination as a negative case coded with `disposition`. */
async function negativeAt(
  w: Awaited<ReturnType<typeof world>>,
  rev: Principal,
  id: string,
  disposition: string,
  negativeReview?: NegativeReview,
) {
  await workCaseToDetermination(w.svc, rev, id, null);
  await w.db.query("UPDATE cases SET case_type='Negative' WHERE id=$1", [id]);
  const g = await w.svc.get(rev, id);
  await w.svc.update(
    rev,
    id,
    {
      findings: [],
      disposition,
      fns245: disposition === "1" ? completeFns245 : fns245Identification,
      ...(negativeReview ? { negativeReview } : {}),
    },
    g.summary.version,
  );
  return w.svc.get(rev, id);
}
async function clearNegative(
  w: Awaited<ReturnType<typeof world>>,
  rev: Principal,
  sup: Principal,
  id: string,
) {
  let g = await w.svc.get(rev, id);
  await w.svc.advance(rev, id, g.summary.version);
  g = await w.svc.get(rev, id);
  const words =
    "The reviewer read the negative case record and recorded the result on Form FNS-245 with the facts the regulation asks for.";
  await w.svc.update(
    rev,
    id,
    {
      narrE: words,
      narrF: words,
      docs: g.data.docs.map((d) => ({ ...d, st: "Requested" as const })),
    },
    g.summary.version,
  );
  g = await w.svc.get(rev, id);
  await w.svc.advance(rev, id, g.summary.version);
  await w.svc.clearance(sup, id, { decision: "cleared" });
}

test("REV-27: clearing a negative case still requires all five SAVE exclusion facts", async () => {
  const w = await world();
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example");
  const mine = (await w.svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  const facts = {
    "v.neg_action_based_on_erroneous_save": true,
    "v.save_properly_used": true,
    "v.alien_name_provided": true,
    "v.alien_status_provided": true,
    "v.asvi_or_g845_provided": false,
  };
  const invalid = {
    actionType: "1",
    notice: "1",
    reason: "11",
    reasonValid: "2",
    expanded: "3",
    otherReason: "00",
    variances: [{ element: "111", nature: "1" }],
  };
  let g = await negativeAt(w, rev1, mine[0].id, DISP_COMPLETE, {
    ...invalid,
    saveExclusion: facts,
  });
  assert.deepEqual(
    g.gate.items.filter((i) => !i.ok).map((i) => i.text),
    [
      "The SAVE facts do not meet 7 CFR 275.13(c)(2). Answer yes to all of them only when the case record shows each one. Or remove the SAVE exclusion, so the action is judged on items L and M",
    ],
  );
  const all = { ...facts, "v.asvi_or_g845_provided": true };
  await w.svc.update(
    rev1,
    mine[0].id,
    { negativeReview: { ...invalid, saveExclusion: all } },
    g.summary.version,
  );
  g = await w.svc.get(rev1, mine[0].id);
  assert.deepEqual(
    g.gate.items.filter((i) => !i.ok),
    [],
  );
  assert.ok(
    g.gate.items.some(
      (i) => i.ok && i.text === "Current FNS-245 reporting answers recorded",
    ),
  );
  await clearNegative(w, rev1, sup, mine[0].id);
  const frozen = (
    await w.db.query<{ finding: string; save_exclusion: string }>(
      "SELECT finding, save_exclusion FROM negative_case_results WHERE case_id=$1",
      [mine[0].id],
    )
  ).rows;
  assert.equal(frozen.length, 1);
  assert.equal(frozen[0].finding, "valid");
  assert.deepEqual(JSON.parse(frozen[0].save_exclusion), {
    facts: all,
    met: true,
  });
});

test("FNS-245 items 17 and 18: an invalid finding needs variances, which clearance freezes", async () => {
  const w = await world();
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example");
  const mine = (await w.svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  const invalid = {
    actionType: "1",
    notice: "1",
    reason: "11",
    reasonValid: "2",
  };
  let g = await negativeAt(w, rev1, mine[0].id, DISP_COMPLETE, invalid);
  const invalidReport = {
    ...completeFns245,
    finding: "2",
    recordedReasonAccuracy: "2",
  };
  await w.svc.update(
    rev1,
    mine[0].id,
    { fns245: invalidReport },
    g.summary.version,
  );
  g = await w.svc.get(rev1, mine[0].id);
  assert.ok(
    g.gate.items.some(
      (i) =>
        !i.ok && i.text.startsWith("Record at least one element and nature"),
    ),
    "the variances are asked for before the case can leave",
  );
  const variances = [
    { element: "111", nature: "001" },
    { element: "540", nature: "091" },
  ];
  await w.svc.update(
    rev1,
    mine[0].id,
    { fns245: { ...invalidReport, variances } },
    g.summary.version,
  );
  g = await w.svc.get(rev1, mine[0].id);
  assert.deepEqual(
    g.gate.items.filter((i) => !i.ok),
    [],
  );
  await clearNegative(w, rev1, sup, mine[0].id);
  const frozen = (
    await w.db.query<{
      fns245_report: { report: { variances: unknown } };
      finding: string;
    }>(
      "SELECT fns245_report, finding FROM negative_case_results WHERE case_id=$1",
      [mine[0].id],
    )
  ).rows;
  assert.equal(frozen.length, 1);
  assert.equal(frozen[0].finding, "invalid");
  assert.deepEqual(frozen[0].fns245_report.report.variances, variances);
});

test('REV-28: a negative case coded not complete needs one of the two reasons in 7 CFR 275.13(e)(1); "unable to process" is refused with what to do', async () => {
  const w = await world();
  const rev1 = await w.P("reviewer1@demo.example"),
    sup = await w.P("supervisor@demo.example");
  const mine = (await w.svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  const id = mine[0].id;
  let g = await negativeAt(w, rev1, id, DISP_INCOMPLETE);
  assert.deepEqual(
    g.gate.items.filter((i) => !i.ok).map((i) => i.text),
    [
      "Record why the review is not complete (7 CFR 275.13(e)(1)). One reason is that the case record could not be found after all reasonable efforts. The other is that the review is late and the Food and Nutrition Administration (FNA, formerly FNS) approved that before",
    ],
  );
  await assert.rejects(
    () =>
      w.svc.update(
        rev1,
        id,
        {
          negativeReview: {
            notCompleteReason: "unable_to_process",
          } as unknown as NegativeReview,
        },
        g.summary.version,
      ),
    (e: { status?: number; message?: string }) =>
      e.status === 400 &&
      e.message ===
        "A negative case is reported not complete for only two reasons (7 CFR 275.13(e)(1)). One is that the case record cannot be found after all reasonable efforts. The other is that the review is late and the Food and Nutrition Administration (FNA, formerly FNS) approved that before. If the agency could not process the review, finish the review and code it complete.",
  );
  await w.svc.update(
    rev1,
    id,
    { negativeReview: { notCompleteReason: "record_not_found" } },
    g.summary.version,
  );
  g = await w.svc.get(rev1, id);
  assert.deepEqual(
    g.gate.items.filter((i) => !i.ok),
    [],
  );
  // When the rules in force refuse the reason, the message says what to do in plain words and names no rule id.
  const allowed = w.svc.qc.notCompleteAllowed.bind(w.svc.qc);
  w.svc.qc.notCompleteAllowed = () => false;
  try {
    const refused = (await w.svc.get(rev1, id)).gate.items
      .filter((i) => !i.ok)
      .map((i) => i.text);
    assert.deepEqual(refused, [
      "The rules in force do not allow this reason for a review that is not complete (7 CFR 275.13(e)(1)). Ask the agency administrator to check the rule for negative cases that are not complete",
    ]);
    assert.ok(!/qc\.|_/.test(refused[0]), "no rule id in the message");
  } finally {
    w.svc.qc.notCompleteAllowed = allowed;
  }
  // A reason belongs only to code 3.
  await w.svc.update(
    rev1,
    id,
    { disposition: DISP_COMPLETE },
    g.summary.version,
  );
  g = await w.svc.get(rev1, id);
  assert.ok(
    g.gate.items.some(
      (i) =>
        !i.ok &&
        i.text ===
          "Remove the reason the review is not complete, or code the review 3 not complete (Form FNS-245 item N)",
    ),
  );
  await w.svc.update(
    rev1,
    id,
    {
      disposition: DISP_INCOMPLETE,
      negativeReview: { notCompleteReason: "late_with_fna_approval" },
    },
    g.summary.version,
  );
  await clearNegative(w, rev1, sup, id);
  assert.deepEqual(
    (
      await w.db.query(
        "SELECT disposition, finding, save_exclusion FROM negative_case_results WHERE case_id=$1",
        [id],
      )
    ).rows,
    [{ disposition: DISP_INCOMPLETE, finding: null, save_exclusion: null }],
  );
});

test("gate: Determination blocks an unresolved Comparison II, an amount that is not the variance and an error with only excluded findings", async () => {
  const w = await world();
  const rev = await w.P("reviewer1@demo.example");
  const id = w.scenario.caseIds[0];
  await workCaseToDetermination(w.svc, rev, id);
  const row = (
    await w.db.query<{ data: string }>("SELECT * FROM cases WHERE id=$1", [id])
  ).rows[0];
  const data = JSON.parse(row.data) as object;
  const V = {
    ...(await w.svc.get(rev, id)).variance!,
    over: true,
    amt: 9000,
    item8: 2 as const,
  };
  const finding = {
    elem: 311,
    nature: 38,
    cause: 1,
    finding: 2,
    amount: 9000,
    discovery: 4,
    verified: 4,
    occurrence: 2,
  };
  const open = (findings: object[], v = V) =>
    w.svc
      .gate({ ...row, data: { ...data, findings } } as never, v)
      .items.filter((i) => !i.ok)
      .map((i) => i.text)
      .join("|");
  assert.equal(open([finding]), "");
  assert.match(open([{ ...finding, amount: 8900 }]), /full error amount/);
  assert.match(
    open([
      {
        ...finding,
        exclusion: { rule: "qc.variance_excl.unverifiable_income", facts: {} },
      },
    ]),
    /at least one finding is required/,
  );
  assert.match(
    open([finding], { ...V, comparisonII: "ineligible_unresolved" }),
    /show the household ineligible/,
  );
});

test("amend: supervisory review amends only the two narratives", async () => {
  const w = await world();
  const rev = await w.P("reviewer1@demo.example");
  const id = w.scenario.caseIds[0];
  await workCase(w, rev, id);
  await assert.rejects(
    w.svc.clearance(await w.P("supervisor@demo.example"), id, {
      decision: "cleared",
      amendments: [{ field: "findings", from: null, to: "x", reason: "Fix" }],
    }),
    { code: "amend_field" },
  );
});

test("amend: a role cleared for supervisory review without case:amend:unit cannot amend", async () => {
  const bw = await bootWorld((cfg) => {
    cfg.roles.qc_supervisor.permissions =
      cfg.roles.qc_supervisor.permissions.filter(
        (perm) => perm !== "case:amend:unit",
      );
  });
  const scenario = await createCaseEligibilityScenario(bw, {
    caseCount: 2,
    includeStaffReferences: true,
    sampleMonth: "2025-10",
    localAgencyCode: "047",
    authorizedCents: 19_800,
  });
  const rev = await bw.auth.principalOf(
    scenario.ids.reviewerOne,
    2,
    new Date(),
  );
  const sup = await bw.auth.principalOf(scenario.ids.supervisor, 2, new Date());
  const id = scenario.caseIds[0];
  await workCaseFor(bw.svc, rev, id);
  await assert.rejects(
    bw.svc.clearance(sup, id, {
      decision: "cleared",
      amendments: [
        { field: "narrE", from: "", to: "Amended", reason: "Fix wording" },
      ],
    }),
    { code: "forbidden", status: 403 },
  );
  const denied = (
    await bw.db.query<{
      action: string;
      outcome: string;
      detail: { reason?: string } | string;
    }>(
      "SELECT action, outcome, detail FROM audit_log WHERE action='case.amend' AND resource_id=$1",
      [id],
    )
  ).rows;
  assert.equal(denied.length, 1);
  assert.equal(denied[0].outcome, "deny");
  const detail =
    typeof denied[0].detail === "string"
      ? (JSON.parse(denied[0].detail) as { reason?: string })
      : denied[0].detail;
  assert.equal(detail.reason, "role cannot amend");
});

test("clearance: refuses when the case version changes before the FOR UPDATE row lock", async () => {
  const w = await world();
  const rev = await w.P("reviewer1@demo.example");
  const sup = await w.P("supervisor@demo.example");
  const id = w.scenario.caseIds[0];
  await workCase(w, rev, id);
  const queries: string[] = [];
  let bumped = false;
  const racing = new Proxy(w.db, {
    get(target, key) {
      if (key === "transaction")
        return async <T>(fn: (tx: Queryable) => Promise<T>) => {
          if (!bumped) {
            bumped = true;
            await target.query(
              "UPDATE cases SET version = version + 1 WHERE id = $1",
              [id],
            );
          }
          return target.transaction((tx) =>
            fn({
              query: (sql: string, params?: unknown[]) => {
                queries.push(sql);
                return tx.query(sql, params);
              },
            }),
          );
        };
      const value: unknown = Reflect.get(target, key);
      return typeof value === "function"
        ? (value as (...args: unknown[]) => unknown).bind(target)
        : value;
    },
  });
  const raced = new CaseService(racing, w.cfg, w.audit, w.svc.qc);
  await assert.rejects(
    raced.clearance(sup, id, { decision: "cleared" }),
    (e: { code?: string; status?: number; message?: string }) =>
      e.code === "conflict" &&
      e.status === 409 &&
      (e.message ?? "").includes(
        "This case was changed by someone else. Reload and try again.",
      ),
  );
  assert.equal(bumped, true);
  assert.equal(
    queries.some((sql) => sql.startsWith("INSERT INTO clearances")),
    false,
    "clearance must stop at the version check before inserting a clearance row",
  );
});
