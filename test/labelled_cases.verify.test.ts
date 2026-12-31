// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves X-16.40 and X-16.49: training labels come from closed reviews of the random QC sample of one agency only, never from a case the Recheck flagged cases list flagged onto a work list, from the latest frozen result, and features read certified figures and refuse any other input.
 * @module labelled_cases.verify.test
 * @see X-16.40; X-16.49
 * @remarks
 * Data handled: isolated test cases with invented household figures.
 * Access: none - tests call the label and feature code directly.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { apiEnv, qcFor, testParams, calc } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { loadLabelledCases } from "../server/domain/labelled_cases.js";
import { stageMarks } from "../server/domain/stages.js";
import { secondLookFeatures } from "../server/domain/second_look_features.js";
import { RegionalService } from "../server/domain/regional.js";
import { q, type Db } from "../server/db/client.js";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  SecondLookService,
  MODEL_ID,
} from "../server/domain/second_look_service.js";
import { loadRuleList } from "../server/domain/second_look_rules.js";

const HASH = "a".repeat(64);

const faceData = z.looseObject({
  face: z.looseObject({}),
  authorized: z.unknown().optional(),
});
const householdData = z.looseObject({
  ew: z.looseObject({}),
  face: z.looseObject({}),
});

/** Freezes a result for a case in the given round, as supervisory review does. */
const freeze = (
  db: Db,
  agencyId: string,
  caseId: string,
  round: number,
  item8: number,
  errorCents: number,
) =>
  db.query(
    "INSERT INTO case_results (case_id,round,agency_id,item8,allotment_cents,error_amount_cents,below_tier,input_hash,rule_trace,rule_set_hash,frozen_by) VALUES ($1,$2,$3,$4,30000,$5,false,$6,'[]',$6,'test')",
    [caseId, round, agencyId, item8, errorCents, HASH],
  );

/** Seeds `count` demo cases as cleared SNAP reviews with an authorized allotment; `freezeRound1` also freezes a correct round-1 result. */
async function clearedWorld(
  count: number,
  freezeRound1 = true,
  mut?: Parameters<typeof apiEnv>[0],
) {
  const w = await apiEnv(mut);
  const scenario = await createCaseEligibilityScenario(w, { caseCount: count });
  const marks = stageMarks(w.cfg);
  const ids = (
    await q<{ id: string }>(w.db, "SELECT id FROM cases ORDER BY id")
  ).map((r) => r.id);
  for (const id of ids) {
    const [row] = await q<{ data: string }>(
      w.db,
      "SELECT data FROM cases WHERE id=$1",
      [id],
    );
    const d = faceData.parse(JSON.parse(row.data));
    d.face.program = "SNAP";
    d.authorized = { cents: 30000, restoredCents: 0, source: "intake" };
    await w.db.query("UPDATE cases SET data=$2, stage=$3 WHERE id=$1", [
      id,
      JSON.stringify(d),
      marks.cleared,
    ]);
    if (freezeRound1) await freeze(w.db, w.cfg.agencyId, id, 1, 1, 0);
  }
  const dispute = (
    id: string,
    caseId: string,
    status: string,
    decision: string | null = null,
  ) =>
    w.db.query(
      "INSERT INTO disputes (id,agency_id,case_id,status,letter_received,finding,disposed_on,last_day,created_by,decision) VALUES ($1,$2,$3,$4,'2026-10-01','test finding','2026-09-30','2026-10-31',$5,$6)",
      [id, w.cfg.agencyId, caseId, status, scenario.ids.director, decision],
    );
  const load = async (agencyId = w.cfg.agencyId) =>
    loadLabelledCases(w.db, agencyId, await qcFor(w.db));
  return { ...w, scenario, marks, ids, dispute, load };
}

test("X-16.40: training labels come from the random QC sample only: a QA review and a negative case are left out", async () => {
  const w = await clearedWorld(6, false);
  assert.equal(w.ids.length, 6);
  for (const [i, id] of w.ids.entries())
    await freeze(
      w.db,
      w.cfg.agencyId,
      id,
      1,
      i === 0 ? 4 : 1,
      i === 0 ? 30000 : 0,
    );
  const qa = w.ids[1];
  const neg = w.ids[2];
  await w.db.query("UPDATE cases SET kind='qa' WHERE id=$1", [qa]);
  await w.db.query("UPDATE cases SET case_type='Negative' WHERE id=$1", [neg]);
  const set = await w.load();
  const kept = set.cases.map((c) => c.key).sort();
  assert.deepEqual(kept, w.ids.filter((i) => i !== qa && i !== neg).sort());
  assert.ok(!kept.includes(qa), "the QA-selected case is excluded");
  assert.ok(!kept.includes(neg), "the negative case is excluded");
  assert.equal(
    set.cases.filter((c) => c.error).length,
    1,
    "only the ineligible review is an error",
  );
  assert.equal(set.cases.find((c) => c.key === w.ids[0])?.errorDollars, 300);
});

test("X-16.49: only closed reviews give labels: a returned case and a case with an open dispute wait, an agency finding upheld by the arbitrator counts", async () => {
  const w = await clearedWorld(4);
  const [returned, arbitration, decided] = w.ids;
  // A Regional Office return reopens the case the way RegionalService does: inside a transaction that marks it as a return.
  await w.db.transaction(async (tx) => {
    await tx.query("SELECT set_config('qcp.regional_return', $1, true)", [
      returned,
    ]);
    await tx.query("UPDATE cases SET stage=$2 WHERE id=$1", [
      returned,
      w.marks.cleared - 1,
    ]);
  });
  await w.dispute("d-arb", arbitration, "Arbitration requested");
  await w.dispute("d-dec", decided, "Decided", "State finding upheld");
  const kept = (await w.load()).cases.map((c) => c.key);
  assert.ok(
    !kept.includes(returned),
    "a returned case waits until cleared again",
  );
  assert.ok(!kept.includes(arbitration), "a case under arbitration waits");
  assert.ok(
    kept.includes(decided),
    "a case whose finding the arbitrator upheld gives its label",
  );
  assert.equal(kept.length, w.ids.length - 2);
});

test("X-16.49: a case released to FNA still gives its label", async () => {
  const w = await clearedWorld(2);
  assert.equal(w.marks.released, w.marks.cleared + 1);
  await w.db.query("UPDATE cases SET stage=$2 WHERE id=$1", [
    w.ids[0],
    w.marks.released,
  ]);
  const kept = (await w.load()).cases.map((c) => c.key).sort();
  assert.deepEqual(kept, [...w.ids].sort());
});

test("X-16.49: a case the Regional Office returned and that was cleared again labels from its round 2 result", async () => {
  const w = await clearedWorld(2, true, (c) => {
    c.workflow.returnedReopensAt = "determination";
  });
  const id = w.ids[0];
  await w.db.query("UPDATE cases SET stage=$2 WHERE id=$1", [
    id,
    w.marks.released,
  ]);
  const director = await w.auth.principalOf(
    w.scenario.ids.director,
    2,
    new Date(),
  );
  const regional = new RegionalService(w.db, w.cfg, w.audit, w.disputes);
  const out = await regional.record(director, id, {
    outcome: "returned",
    letterDate: "2026-10-01",
    note: "Regional letter dated 1 October, see file",
    elements: [311],
  });
  assert.equal(out.reopenedTo, "Determination");
  assert.ok(
    !(await w.load()).cases.some((c) => c.key === id),
    "the reopened case waits",
  );
  // Round 2: the review is redone, an ineligible result is frozen, and the case is cleared again.
  await freeze(w.db, w.cfg.agencyId, id, 2, 4, 25000);
  await w.db.query("UPDATE cases SET stage=$2 WHERE id=$1", [
    id,
    w.marks.cleared,
  ]);
  const label = (await w.load()).cases.find((c) => c.key === id);
  assert.ok(label, "the re-cleared case gives a label");
  assert.equal(label.error, true, "round 2 is ineligible (Item 8 = 4)");
  assert.equal(label.errorDollars, 250, "the round 2 error amount");
});

test("X-16.49: a case with one closed dispute and one arbitration request still open is left out", async () => {
  const w = await clearedWorld(2);
  await w.dispute("d-closed", w.ids[0], "Closed");
  await w.dispute("d-arb", w.ids[0], "Arbitration requested");
  const kept = (await w.load()).cases.map((c) => c.key);
  assert.deepEqual(kept, [w.ids[1]]);
});

test("X-16.49: a dispute in informal resolution keeps the case out, and so does a closed one: the agency accepted the regional finding", async () => {
  const w = await clearedWorld(3);
  const [informal, closed, plain] = w.ids;
  await w.dispute("d-inf", informal, "Informal resolution");
  await w.dispute("d-closed", closed, "Closed");
  const kept = (await w.load()).cases.map((c) => c.key);
  assert.deepEqual(kept, [plain]);
});

test('X-16.49 (D-63): when the regional finding stands, the frozen agency result is not the label; only "State finding upheld" keeps the case', async () => {
  const w = await clearedWorld(3);
  const [upheld, regional, alternate] = w.ids;
  await w.dispute("d-up", upheld, "Decided", "State finding upheld");
  await w.dispute("d-reg", regional, "Decided", "Regional finding upheld");
  await w.dispute("d-alt", alternate, "Decided", "Alternate finding");
  const kept = (await w.load()).cases.map((c) => c.key);
  assert.deepEqual(kept, [upheld]);
});

test("X-16.49: another agency's cleared cases never give labels", async () => {
  const w = await clearedWorld(2);
  const other = `${w.cfg.agencyId}-other`;
  // A copy of a cleared case that belongs to another agency, with its own frozen result.
  await w.db.query(
    `INSERT INTO cases SELECT (jsonb_populate_record(NULL::cases, to_jsonb(c) || jsonb_build_object('id', $2::text, 'agency_id', $3::text))).*
      FROM cases c WHERE c.id=$1`,
    [w.ids[0], "other-case", other],
  );
  await freeze(w.db, other, "other-case", 1, 4, 30000);
  const kept = (await w.load()).cases.map((c) => c.key).sort();
  assert.deepEqual(kept, [...w.ids].sort());
  assert.deepEqual(
    (await w.load(other)).cases.map((c) => c.key),
    ["other-case"],
    "each agency reads only its own cases",
  );
});

test("X-16.49: a cleared case with no frozen result stops the load", async () => {
  const w = await clearedWorld(2, false);
  await freeze(w.db, w.cfg.agencyId, w.ids[0], 1, 1, 0);
  const [{ review_no }] = await q<{ review_no: string }>(
    w.db,
    "SELECT review_no FROM cases WHERE id=$1",
    [w.ids[1]],
  );
  await assert.rejects(
    w.load(),
    (e: { code?: string; message?: string }) =>
      e.code === "no_frozen_result" && e.message!.includes(review_no),
  );
});

const ew = {
  hh: 2,
  ed: false,
  cat: false,
  earned: 120000,
  unearned: 30000,
  medical: 0,
  depcare: 0,
  child: 0,
  rent: 90000,
  util: 30000,
  homeless: false,
};
const P = testParams("2026-10");

test("X-16.40: a QC-verified value handed in as a feature input is refused", () => {
  const sq = { ...ew, earned: 400000 };
  assert.throws(
    () =>
      secondLookFeatures({
        ew,
        result: calc(ew, P),
        cert: {},
        sq,
      } as unknown as Parameters<typeof secondLookFeatures>[0]),
    /certified figures only\. Remove: sq\./,
  );
  assert.throws(
    () =>
      secondLookFeatures({
        ew,
        result: calc(ew, P),
        cert: {},
        verified: sq,
        reviewer: {},
      } as unknown as Parameters<typeof secondLookFeatures>[0]),
    /Remove: verified, reviewer\./,
  );
});

test("X-16.40: a case the Recheck flagged cases list flagged onto a work list never gives a label; a comparison case still does", async () => {
  const w = await clearedWorld(6);
  const months = await q<{ m: string }>(
    w.db,
    "SELECT sample_month m FROM cases WHERE case_type='Active' GROUP BY sample_month ORDER BY count(*) DESC, sample_month LIMIT 1",
  );
  const householdCases = await q<{ id: string; data: string }>(
    w.db,
    "SELECT id,data FROM cases WHERE case_type=$1 ORDER BY review_no LIMIT 3",
    ["Active"],
  );
  for (const c of householdCases) {
    const data = householdData.parse(JSON.parse(c.data));
    data.ew.hh = 3;
    data.face.hh = 3;
    await w.db.query("UPDATE cases SET data=$2 WHERE id=$1", [
      c.id,
      JSON.stringify(data),
    ]);
  }
  // Flags households of 3 or more, so some cases are flagged and the rest can be drawn as the comparison group.
  const text =
    "rank,role,rule,hh,pool,precision_train,precision_train_lcb,dollars_per_flag_train,n_flagged_state\n" +
    (["1", "2-3", "4+"] as const)
      .map(
        (s, i) =>
          `${i + 1},core,"HH_size_n >= ${s === "1" ? 99 : 3}",${s},national,0.6,0.5,100,10`,
      )
      .join("\n") +
    "\n";
  const f = join(mkdtempSync(join(tmpdir(), "lc-")), "l.csv");
  writeFileSync(f, text);
  const svc = new SecondLookService(w.db, w.cfg, w.audit, await qcFor(w.db));
  const run = await svc.scoreFile(
    months[0].m,
    {
      id: MODEL_ID,
      version: "test",
      listFile: "x_budget05.csv",
      budget: "05",
      roles: ["core"],
      list: loadRuleList(f, createHash("sha256").update(text).digest("hex")),
    },
    "job:second_look",
  );
  const arms = await q<{ case_id: string; arm: string }>(
    w.db,
    "SELECT case_id, arm FROM second_look_worklist WHERE run_id=$1",
    [run.id],
  );
  const flagged = arms.filter((a) => a.arm === "flagged").map((a) => a.case_id);
  const comparison = arms
    .filter((a) => a.arm === "comparison")
    .map((a) => a.case_id);
  assert.ok(flagged.length > 0, "the run flagged at least one case");
  const kept = (await w.load()).cases.map((c) => c.key);
  for (const id of flagged)
    assert.ok(!kept.includes(id), "a flagged case gives no label");
  for (const id of comparison)
    assert.ok(kept.includes(id), "a comparison case still gives its label");
  assert.equal(kept.length, w.ids.length - flagged.length);
});
