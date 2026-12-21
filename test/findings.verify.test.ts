// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that a model suggestion never changes a finding, that each frozen result stores a rule-set hash that changes with a rule for later cases only, and that a rule lookup returns text, source passage, dates and verification level.
 * @module findings.verify.test
 * @remarks
 * Data handled: isolated test cases and explicitly created staff accounts.
 * Access: service permissions are exercised with the role-specific test actors.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { installEligibilityExample } from "./case_eligibility_fixture.js";
import { createTestActor } from "./actor_fixture.js";
import { readRuleFiles } from "../server/rules/store.js";
import { installRuleFixture } from "./rule_fixture.js";
import { workCase } from "./case_work_fixture.js";
import { everyoneModel, FullFacts } from "./second_look_flagged_fixture.js";
import type { Principal } from "../server/policy/permissions.js";

async function world() {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 12 });
  const P = (
    role: "reviewerOne" | "reviewerTwo" | "supervisor",
  ): Promise<Principal> =>
    e.auth.principalOf(scenario.ids[role], 2, new Date());
  return { ...e, P };
}
type W = Awaited<ReturnType<typeof world>>;
const caseRow = async (w: W, id: string) =>
  (
    await w.db.query<{
      data: string;
      item8: number | null;
      error_amount: number | null;
      stage: number;
      version: number;
    }>(
      "SELECT data, item8, error_amount, stage, version FROM cases WHERE id=$1",
      [id],
    )
  ).rows[0];

test("X-10.2: a model suggestion changes no finding and no case data, blocks moving on until a person decides, and a person's accept still writes no finding", async () => {
  const w = await world();
  const rev1 = await w.P("reviewerOne"),
    rev2 = await w.P("reviewerTwo");
  const mine = (await w.svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  await installEligibilityExample(w.db, [{ id: mine[0].id }]);
  const worked = await workCase(w.svc, rev1, mine[0].id, false);
  const id = worked.summary.id;
  const before = await caseRow(w, id);

  const sl = new FullFacts(w.db, w.cfg, w.audit, w.qc);
  const scored = await sl.scoreSampledCase(
    id,
    everyoneModel(),
    "job:second_look",
  );
  assert.equal(scored.result, "flagged");
  const tasks = (
    await w.db.query<{
      id: string;
      status: string;
      decision: string | null;
      assignee_id: string | null;
    }>(
      "SELECT id, status, decision, assignee_id FROM hitl_tasks WHERE case_id=$1 AND gate_id='HG-2' AND kind='second-look'",
      [id],
    )
  ).rows;
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].status, "open");
  assert.equal(tasks[0].assignee_id, rev1.id);
  assert.deepEqual(
    await caseRow(w, id),
    before,
    "scoring leaves the case row exactly as it was: findings, Item 8, Item 10, stage and version",
  );

  await assert.rejects(
    () => w.svc.advance(rev1, id, before.version),
    (e: { status?: number; code?: string; message?: string }) =>
      e.code === "suggestions_open" && e.status === 409,
  );
  assert.deepEqual(
    await caseRow(w, id),
    before,
    "the refused move changed nothing",
  );

  await assert.rejects(
    () => w.svc.decideSuggestion(rev2, tasks[0].id, true, "Not my case"),
    (e: { code?: string }) => e.code === "forbidden",
  );
  await assert.rejects(
    () => w.svc.decideSuggestion(rev1, tasks[0].id, true, "   "),
    (e: { code?: string }) => e.code === "reason_required",
  );

  await w.svc.decideSuggestion(
    rev1,
    tasks[0].id,
    true,
    "Checked the file, agree",
  );
  const t = (
    await w.db.query<{ status: string; decision: string | null }>(
      "SELECT status, decision FROM hitl_tasks WHERE id=$1",
      [tasks[0].id],
    )
  ).rows[0];
  assert.deepEqual([t.status, t.decision], ["decided", "accepted"]);
  const after = await caseRow(w, id);
  const findingsOf = (data: string) =>
    (JSON.parse(data) as { findings: unknown }).findings;
  assert.deepEqual(findingsOf(after.data), findingsOf(before.data));
  assert.equal(after.item8, before.item8);
  assert.equal(after.error_amount, before.error_amount);
  assert.equal(after.stage, before.stage);
  await assert.rejects(
    () => w.svc.decideSuggestion(rev1, tasks[0].id, false, "Again"),
    (e: { code?: string }) => e.code === "already_decided",
  );
});

test("X-10.4: each case result stores a rule-set hash, and a rule change alters it for later cases only", async () => {
  const w = await world();
  const rev1 = await w.P("reviewerOne"),
    sup = await w.P("supervisor");
  const mine = (await w.svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  await installEligibilityExample(
    w.db,
    mine.slice(0, 2).map((c) => ({ id: c.id })),
  );
  const a = await workCase(w.svc, rev1, mine[0].id);
  const b = await workCase(w.svc, rev1, mine[1].id);
  await w.svc.clearance(sup, a.summary.id, { decision: "cleared" });
  const frozen = async (id: string) =>
    (
      await w.db.query<{ rule_set_hash: string; rule_trace: string }>(
        "SELECT rule_set_hash, rule_trace FROM case_results WHERE case_id=$1",
        [id],
      )
    ).rows[0];
  const fa = await frozen(a.summary.id);
  assert.match(fa.rule_set_hash, /^[0-9a-f]{64}$/);
  const trace = JSON.parse(fa.rule_trace) as {
    id: string;
    effectiveFrom: string;
    value?: unknown;
  }[];
  const hit = trace.find((t) => typeof t.value === "number") as
    { id: string; effectiveFrom: string; value: number } | undefined;
  assert.ok(hit, "the trace holds a numeric rule to change");

  // The same rules give the same hash on a second case from the same month.
  assert.equal(
    (a.summary.sampleMonth ?? "") === (b.summary.sampleMonth ?? ""),
    true,
  );

  await w.db.query(
    "UPDATE rule_records SET record = jsonb_set(record, '{value}', to_jsonb($3::numeric)) WHERE id=$1 AND effective_from=$2",
    [hit.id, hit.effectiveFrom, hit.value + 1],
  );
  await w.qc.reload(w.db);
  await w.svc.clearance(sup, b.summary.id, { decision: "cleared" });
  const fb = await frozen(b.summary.id);
  assert.match(fb.rule_set_hash, /^[0-9a-f]{64}$/);
  assert.notEqual(
    fb.rule_set_hash,
    fa.rule_set_hash,
    "the changed rule changes the hash",
  );
  assert.equal(
    (JSON.parse(fb.rule_trace) as { id: string; value: number }[]).find(
      (t) => t.id === hit.id,
    )!.value,
    hit.value + 1,
  );
  assert.equal(
    (await frozen(a.summary.id)).rule_set_hash,
    fa.rule_set_hash,
    "the earlier case keeps the hash it was cleared with",
  );
  await assert.rejects(
    () =>
      w.db.query("UPDATE case_results SET rule_set_hash=$2 WHERE case_id=$1", [
        a.summary.id,
        "0".repeat(64),
      ]),
    /cannot be changed/,
  );
  await assert.rejects(() =>
    w.db.query("UPDATE case_results SET rule_set_hash='xyz' WHERE case_id=$1", [
      b.summary.id,
    ]),
  );
});

test("X-9.1: a rule lookup returns its text, source passage, effective dates and level of verification", async () => {
  const e = await apiEnv();
  await installRuleFixture(
    e,
    readRuleFiles().map(({ rule }) => rule),
  );
  const reviewer = await createTestActor(e, {
    name: "Test reviewer",
    roles: ["qc_reviewer"],
  });
  const jar = await reviewer.signIn();
  // A fixed date inside fiscal year 2027, so the in-force answer does not depend on the day the test runs.
  const r = await e.call(
    jar,
    "GET",
    "/api/rules/snap.admin.federal_share_pct?rulesInForceOn=2027-03-15",
  );
  assert.equal(r.status, 200, JSON.stringify(r.json).slice(0, 300));
  assert.equal(r.json.id, "snap.admin.federal_share_pct");
  assert.equal(r.json.versions.length, 1);
  const v = r.json.versions[0];
  assert.equal(v.title, "Federal share of State SNAP administrative costs");
  assert.equal(v.value, 25);
  assert.match(
    v.notes,
    /^State share is the remainder \(75 percent\) from fiscal year 2027/,
  );
  assert.equal(
    v.source.snippet,
    "for fiscal year 2027 and each fiscal year thereafter, 25 percent, of all administrative costs involved in each State agency",
  );
  assert.equal(
    v.source.citation,
    "7 USC 2025(a) as amended by P.L. 119-21 section 10106 (Cornell LII, https://www.law.cornell.edu/uscode/text/7/2025)",
  );
  assert.equal(v.effective.from, "2026-10-01");
  assert.equal(v.effective.to, undefined);
  assert.equal(v.source.tier, 0, "checked against the primary source");
  assert.equal(v.source.verifiedAt, "2026-10-12");
  assert.equal(v.inForce, true);
  assert.equal(v.hash, "ok", "the stored text still matches its hash");
  assert.deepEqual(v.problems, []);
  // The day before the effective date, the same version is not in force.
  const before = await e.call(
    jar,
    "GET",
    "/api/rules/snap.admin.federal_share_pct?rulesInForceOn=2026-09-30",
  );
  assert.equal(before.json.versions[0].inForce, false);
  assert.equal(
    (
      await e.call(
        jar,
        "GET",
        "/api/rules/snap.admin.federal_share_pct?rulesInForceOn=soon",
      )
    ).status,
    400,
  );
});
