// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests for the Recheck flagged cases list's production health figure (the share of flagged cases with a QC error in their final result, for the exact list digest, never taken from the caller while a list is live), the supervisor's reviewer list, the case history that only screen readers may see, and names on proposals and evidence.
 * @module second_look_gaps.test
 * @see docs/SECOND_LOOK_DESIGN.md (slices 7 and 8)
 * @remarks
 * Data handled: demo-agency cases and test users; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apiEnv } from "./support.js";
import {
  SecondLookService,
  MODEL_ID,
  type SecondLookModel,
} from "../server/domain/second_look_service.js";
import {
  loadRuleList,
  runningCodeSha256,
} from "../server/domain/second_look_rules.js";
import { SecondLookSettingsService } from "../server/domain/second_look_settings.js";
import { productionHealth } from "../server/domain/second_look_evidence.js";
import { insertEvidence } from "./second_look_evidence_fixture.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";

const HEAD =
  "rank,role,rule,hh,pool,precision_train,precision_train_lcb,dollars_per_flag_train,n_flagged_state";
const text =
  [
    HEAD,
    ...(["1", "2-3", "4+"] as const).map(
      (s, i) => `${i + 1},core,"HH_size_n >= 1",${s},national,0.6,0.5,100,10`,
    ),
  ].join("\n") + "\n";
const dir = mkdtempSync(join(tmpdir(), "sg-"));
mkdirSync(join(dir, "lists"));
const f = join(dir, "lists", "x_budget05.csv");
writeFileSync(f, text);
writeFileSync(
  join(dir, "MANIFEST.json"),
  JSON.stringify({
    source: "Isolated production-health test",
    codeSha256: runningCodeSha256(),
    sha256: {
      "x_budget05.csv": createHash("sha256").update(text).digest("hex"),
    },
  }),
);
const model = (): SecondLookModel => ({
  id: MODEL_ID,
  version: "test",
  listFile: "x_budget05.csv",
  budget: "05",
  roles: ["core"],
  list: loadRuleList(f, createHash("sha256").update(text).digest("hex")),
});
const MONTH = "2026-09";

async function world() {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, {
    caseCount: 12,
    sampleMonth: MONTH,
  });
  const agency = e.cfg.agencyId;
  const sup = await e.auth.principalOf(scenario.ids.supervisor, 2, new Date());
  const rev = await e.auth.principalOf(scenario.ids.reviewerOne, 2, new Date());
  return {
    e,
    agency,
    svc: new SecondLookService(e.db, e.cfg, e.audit, e.qc),
    sup,
    rev,
    scenario,
  };
}

test("production health is the share of flagged cases whose final QC result is an error, for this exact list file only; nothing judged is null not zero", async () => {
  const { e, agency, svc, sup } = await world();
  const sha = createHash("sha256").update(text).digest("hex");
  assert.deepEqual(await productionHealth(e.db, e.cfg, "x_budget05.csv", sha), {
    labelled: 0,
    rollingPrecision: null,
  });
  const admin = await createTestActor(e, {
    name: "Test Model Administrator",
    roles: ["system_admin"],
  });
  const director = await createTestActor(e, {
    name: "Test Model Director",
    roles: ["qc_director"],
  });
  const evidenceId = await insertEvidence(
    e.db,
    agency,
    "x_budget05.csv",
    "core",
    sup.id,
    { dir },
  );
  const settings = new SecondLookSettingsService(e.db, e.cfg, e.audit, dir);
  const proposal = await settings.propose(admin.principal, {
    enabled: true,
    listFile: "x_budget05.csv",
    roles: "core",
    reason: "Approve the isolated production-health test list",
    evidenceId,
  });
  await settings.decide(director.principal, proposal.id, {
    approve: true,
    note: "Approved before scoring the test cases",
  });
  const run = await svc.scoreFile(MONTH, model(), "job:second_look");
  const flagged = (
    await e.db.query<{ case_id: string }>(
      "SELECT case_id FROM second_look_worklist WHERE run_id=$1 AND arm='flagged' ORDER BY position",
      [run.id],
    )
  ).rows.map((r) => r.case_id);
  assert.ok(flagged.length >= 4);
  // Three flagged cases are closed: one ineligible (an error), two correct. The fourth stays open, so it has no final result.
  const results: [string, number][] = [
    [flagged[0], 4],
    [flagged[1], 1],
    [flagged[2], 1],
  ];
  for (const [id, item8] of results) {
    await e.db.query(
      "UPDATE cases SET stage=stage_mark('cleared') WHERE id=$1",
      [id],
    );
    await e.db.query(
      "INSERT INTO case_results (case_id,round,agency_id,item8,allotment_cents,error_amount_cents,below_tier,input_hash,rule_trace,rule_set_hash,frozen_by) VALUES ($1,1,$2,$3,30000,$4,false,$5,'[]',$5,'test')",
      [id, agency, item8, item8 === 4 ? 30000 : 0, "a".repeat(64)],
    );
  }
  // A supervisor's recheck decision does not change the measure.
  const pid = (
    await e.db.query<{ prediction_id: string }>(
      "SELECT prediction_id FROM second_look_worklist WHERE run_id=$1 AND case_id=$2",
      [run.id, flagged[1]],
    )
  ).rows[0].prediction_id;
  await e.db.query(
    "INSERT INTO second_look_dispositions (id,agency_id,run_id,prediction_id,disposition,decided_by) VALUES ($1,$2,$3,$4,'reviewed_corrected',$5)",
    [randomUUID(), agency, run.id, pid, sup.id],
  );
  const h = await productionHealth(e.db, e.cfg, "x_budget05.csv", sha);
  assert.equal(h.labelled, 3, "the open case is not counted");
  assert.equal(h.rollingPrecision, 1 / 3);
  assert.deepEqual(
    await productionHealth(e.db, e.cfg, "x_budget05.csv", "c".repeat(64)),
    { labelled: 0, rollingPrecision: null },
    "a list published again under the same name starts a new record",
  );
  assert.deepEqual(
    await productionHealth(e.db, e.cfg, "other_budget05.csv", sha),
    { labelled: 0, rollingPrecision: null },
  );
});

test("the supervisor sees only their own reviewers; others are refused", async () => {
  const { svc, sup, rev, scenario } = await world();
  assert.deepEqual(await svc.myReviewers(sup), [
    { id: scenario.ids.reviewerOne, name: "Test Reviewer One" },
    { id: scenario.ids.reviewerTwo, name: "Test Reviewer Two" },
  ]);
  await assert.rejects(
    () => svc.myReviewers(rev),
    (x: { status?: number }) => x.status === 403,
  );
});

test("case history is for screen readers who can read the case; the work-list reviewer never gets it", async () => {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 1 });
  const director = await createTestActor(e, {
    name: "Test Case Director",
    roles: ["qc_director"],
  });
  const dir = await director.signIn();
  const rev = await e.signin(scenario.emails.reviewerOne, scenario.password);
  const id = (await e.db.query<{ id: string }>("SELECT id FROM cases LIMIT 1"))
    .rows[0].id;
  assert.equal(
    (await e.call(rev, "GET", `/api/second-look/cases/${id}`)).status,
    403,
  );
  const r = await e.call(dir, "GET", `/api/second-look/cases/${id}`);
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.json));
  assert.equal(
    (await e.call(dir, "GET", "/api/second-look/reviewers")).status,
    403,
  );
});

test("while a list is live its health is computed on the server and a supplied figure is ignored; proposals and evidence carry names", async () => {
  const { e, agency, sup } = await world();
  const adminActor = await createTestActor(e, {
    email: "admin@example.test",
    name: "Sam Admin",
    roles: ["system_admin"],
  });
  const admin = adminActor.principal;
  const { SecondLookSettingsService } =
    await import("../server/domain/second_look_settings.js");
  const { syntheticCases } = await import("./second_look_evidence_fixture.js");
  const settings = new SecondLookSettingsService(e.db, e.cfg, e.audit);
  const FILE = "blended_delivery_Delaware_2022_2024_budget05.csv";
  const ev = await insertEvidence(e.db, agency, FILE, "core", sup.id);
  const p = await settings.propose(admin, {
    enabled: true,
    listFile: FILE,
    roles: "core",
    reason: "Turn the screen on for the pilot",
    evidenceId: ev,
  });
  const directorActor = await createTestActor(e, {
    name: "Dee Director",
    roles: ["qc_director"],
  });
  await settings.decide(directorActor.principal, p.id, {
    approve: true,
    note: "Approved for the pilot",
  });
  const r = await settings.evidence.prepare(admin, {
    listFile: FILE,
    roles: "core",
    cases: syntheticCases({ perGroup: 10 }),
    groupName: "g",
    attestRandomSample: true,
    health: { labelled: 999, rollingPrecision: 0.99 },
  });
  const stored = (
    await e.db.query<{ health: unknown }>(
      "SELECT health FROM second_look_evidence WHERE id=$1",
      [r.id],
    )
  ).rows[0].health;
  const h = typeof stored === "string" ? JSON.parse(stored) : stored;
  assert.deepEqual(
    h,
    { labelled: 0, rollingPrecision: null },
    "nothing reviewed yet under this list, whatever the caller said",
  );
  const list = await settings.list(admin);
  assert.equal(list.changes[0].proposedByName, "Sam Admin");
  assert.equal(
    (await settings.evidence.list(admin)).find((x) => x.id === r.id)!
      .preparedByName,
    "Sam Admin",
  );
});
