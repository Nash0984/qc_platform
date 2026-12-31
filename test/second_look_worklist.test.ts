// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the whole-file Recheck flagged cases list: scoring a month, the supervisor's work list with its blind random comparison group, recorded decisions (only a reviewed one unblinds, and it is final), work refused after an emergency off, the run report, and proof that none of it touches QC sample selection.
 * @module second_look_worklist.test
 * @see docs/SECOND_LOOK_DESIGN.md
 * @remarks
 * Data handled: test-created cases only; no real household data.
 * Access: none - runs in an in-memory test database with test principals standing in for supervisor, director and reviewer.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import * as ts from "typescript";
import {
  mkdtempSync,
  writeFileSync,
  copyFileSync,
  mkdirSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apiEnv, foreignKeysFrom } from "./support.js";
import {
  SecondLookService,
  MODEL_ID,
  SECOND_LOOK_DIR,
  seededShuffle,
  type SecondLookModel,
} from "../server/domain/second_look_service.js";
import {
  loadRuleList,
  loadDeliveredList,
  indexRules,
  secondLookIndexed,
  secondLookCase,
} from "../server/domain/second_look_rules.js";
import type { Principal } from "../server/policy/permissions.js";
import { SecondLookSettingsService } from "../server/domain/second_look_settings.js";
import type { Db } from "../server/db/client.js";
import type { FeatureSet } from "../server/domain/second_look_features.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";

const HEAD =
  "rank,role,rule,hh,pool,precision_train,precision_train_lcb,dollars_per_flag_train,n_flagged_state";
function modelFromRules(
  rules: Record<"1" | "2-3" | "4+", string>,
): SecondLookModel {
  const text =
    [
      HEAD,
      ...(["1", "2-3", "4+"] as const).map(
        (s, i) => `${i + 1},core,"${rules[s]}",${s},national,0.6,0.5,100,10`,
      ),
    ].join("\n") + "\n";
  const f = join(mkdtempSync(join(tmpdir(), "wl-")), "l.csv");
  writeFileSync(f, text);
  return {
    id: MODEL_ID,
    version: "test",
    listFile: "x_budget05.csv",
    budget: "05",
    roles: ["core"],
    list: loadRuleList(f, createHash("sha256").update(text).digest("hex")),
  };
}
/** Flags only households of 5 or more. */
const bigOnly = () =>
  modelFromRules({
    "1": "HH_size_n >= 99",
    "2-3": "HH_size_n >= 99",
    "4+": "HH_size_n >= 5",
  });
const everyone = () =>
  modelFromRules({
    "1": "HH_size_n >= 1",
    "2-3": "HH_size_n >= 1",
    "4+": "HH_size_n >= 1",
  });
const MONTH = "2026-09";
const human = (id: string, ...roles: string[]): Principal => ({
  id,
  kind: "human",
  roles,
  aal: 2,
  office: null,
});

async function world(n = 50, negatives = 2) {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, {
    caseCount: 1,
    sampleMonth: "2026-08",
  });
  const svc = new SecondLookService(e.db, e.cfg, e.audit, e.qc);
  const t = (
    await e.db.query<{
      id: string;
      agency_id: string;
      review_no: string;
      case_number: string;
      household_id: string | null;
      client_id: string | null;
      case_type: string;
      sample_month: string;
      office: string;
      stage: number;
      reviewer_id: string | null;
      ew_ref: string | null;
      assigned_date: unknown;
      due_date: unknown;
      data: string;
      item8: number | null;
      error_amount: number | null;
      cleared_by: string | null;
      cleared_at: Date | null;
      transmitted_at: Date | null;
      version: number;
      created_at: Date;
      stage_entered_at: Date;
      kind: string;
    }>("SELECT * FROM cases WHERE id=$1", [scenario.caseIds[0]])
  ).rows[0];
  const base = JSON.parse(t.data);
  for (let i = 0; i < n + negatives; i++) {
    const data = { ...base, ew: { ...base.ew, hh: 1 + (i % 5) } };
    await e.db.query(
      "INSERT INTO cases (id, agency_id, review_no, case_number, case_type, sample_month, office, stage, reviewer_id, due_date, data) VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8,$9,$10)",
      [
        randomUUID(),
        t.agency_id,
        `WL-${i}`,
        `WL${1000 + i}`,
        i >= n ? "Negative" : "Active",
        MONTH,
        t.office,
        t.reviewer_id,
        t.due_date,
        JSON.stringify(data),
      ],
    );
  }
  return {
    e,
    svc,
    supervisor: human("sup-1", "qc_supervisor"),
    director: human("dir-1", "qc_director"),
    reviewer: human("rev-1", "qc_reviewer"),
  };
}
const snapshot = async (e: { db: Db }) => {
  const out: Record<string, string> = {};
  for (const t of ["sample_frames", "sample_plans", "sample_list"])
    out[t] = createHash("sha256")
      .update(
        JSON.stringify(
          (await e.db.query(`SELECT * FROM ${t} ORDER BY 1,2,3`)).rows,
        ),
      )
      .digest("hex");
  out.cases = createHash("sha256")
    .update(
      JSON.stringify(
        (
          await e.db.query(
            "SELECT id, case_type, sample_month, stage, reviewer_id FROM cases ORDER BY id",
          )
        ).rows,
      ),
    )
    .digest("hex");
  return out;
};

test("scoring a month records one prediction per case, and unavailable cases never reach the list", async () => {
  const { e, svc } = await world();
  const run = await svc.scoreFile(MONTH, bigOnly(), "job:second_look");
  assert.equal(run.nCases, 52);
  assert.equal(run.nFlagged, 10, "households of five");
  assert.equal(run.nNotFlagged, 40);
  assert.equal(run.nUnavailable, 2, "the two negative cases are not modelled");
  assert.equal(run.nFlagged + run.nNotFlagged + run.nUnavailable, run.nCases);
  const preds = (
    await e.db.query<{ result: string; run_kind: string; provenance: string }>(
      "SELECT result, run_kind, provenance FROM second_look_predictions WHERE sample_month=$1",
      [MONTH],
    )
  ).rows;
  assert.equal(preds.length, 52);
  assert.ok(
    preds.every(
      (p) => p.run_kind === "file_run" && p.provenance === "unvalidated_prior",
    ),
  );
  const listed = (
    await e.db.query<{ result: string; arm: string }>(
      "SELECT pr.result, w.arm FROM second_look_worklist w JOIN second_look_predictions pr ON pr.id=w.prediction_id WHERE w.run_id=$1",
      [run.id],
    )
  ).rows;
  assert.ok(
    listed.every((x) => x.result !== "unavailable"),
    "an unavailable case is not a flag and is not sent for review",
  );
  assert.equal(
    (
      await e.db.query<{ n: number }>(
        "SELECT count(*)::int n FROM hitl_tasks WHERE kind='second-look'",
      )
    ).rows[0].n,
    0,
    "a file run opens no per-case HG-2 tasks",
  );
});

test("the list is every flagged case plus an equal number of random unflagged cases, in an order that says nothing about risk", async () => {
  const { e, svc } = await world();
  const run = await svc.scoreFile(MONTH, bigOnly(), "job:second_look");
  const rows = (
    await e.db.query<{ position: number; arm: string; result: string }>(
      "SELECT w.position, w.arm, pr.result FROM second_look_worklist w JOIN second_look_predictions pr ON pr.id=w.prediction_id WHERE w.run_id=$1 ORDER BY w.position",
      [run.id],
    )
  ).rows;
  assert.equal(rows.length, 20);
  assert.deepEqual(
    rows.map((r) => r.position),
    Array.from({ length: 20 }, (_, i) => i + 1),
  );
  assert.equal(rows.filter((r) => r.arm === "flagged").length, 10);
  assert.equal(rows.filter((r) => r.arm === "comparison").length, 10);
  assert.equal(run.nComparison, 10);
  assert.ok(
    rows
      .filter((r) => r.arm === "flagged")
      .every((r) => r.result === "flagged"),
  );
  assert.ok(
    rows
      .filter((r) => r.arm === "comparison")
      .every((r) => r.result === "not_flagged"),
  );
  const firstHalf = rows.slice(0, 10).filter((r) => r.arm === "flagged").length;
  assert.notEqual(firstHalf, 10, "flagged cases are not simply listed first");
});

test("when fewer cases are unflagged than flagged, the comparison group is whatever there is, and the shortfall is visible in the counts", async () => {
  const { svc } = await world(10, 0);
  const run = await svc.scoreFile(MONTH, everyone(), "job:second_look");
  assert.equal(run.nFlagged, 10);
  assert.equal(run.nNotFlagged, 0);
  assert.equal(run.nComparison, 0);
});

test("the comparison draw is reproducible from the stored seed, and a different seed gives a different draw", async () => {
  const { e, svc } = await world();
  const run = await svc.scoreFile(MONTH, bigOnly(), "job:second_look");
  const notFlagged = (
    await e.db.query<{ case_id: string | null }>(
      "SELECT case_id FROM second_look_predictions WHERE sample_month=$1 AND result='not_flagged' ORDER BY case_id",
      [MONTH],
    )
  ).rows.map((r) => r.case_id);
  const stored = new Set(
    (
      await e.db.query<{ case_id: string }>(
        "SELECT case_id FROM second_look_worklist WHERE run_id=$1 AND arm='comparison'",
        [run.id],
      )
    ).rows.map((r) => r.case_id),
  );
  assert.deepEqual(
    new Set(
      seededShuffle(notFlagged, `${run.comparisonSeed}:draw`).slice(0, 10),
    ),
    stored,
  );
  assert.notDeepEqual(
    seededShuffle(notFlagged, "a"),
    seededShuffle(notFlagged, "b"),
  );
  assert.deepEqual(
    seededShuffle(notFlagged, "a"),
    seededShuffle(notFlagged, "a"),
  );
  assert.equal(seededShuffle([], "a").length, 0);
});

test("the person working the list cannot see why a case is listed until they record a decision; state analytics see it at once", async () => {
  const { svc, supervisor, director } = await world();
  const run = await svc.scoreFile(MONTH, bigOnly(), "job:second_look");
  const blind = await svc.workList(supervisor, run.id);
  assert.equal(blind.length, 20);
  assert.ok(
    blind.every(
      (x) =>
        x.arm === undefined &&
        x.firedRanks === undefined &&
        x.disposition === null,
    ),
    "no arm, no rule numbers, nothing decided",
  );
  const open = await svc.workList(director, run.id);
  assert.equal(open.filter((x) => x.arm === "flagged").length, 10);
  assert.ok(
    open
      .filter((x) => x.arm === "flagged")
      .every((x) => x.firedRanks!.length === 1),
  );
  const target = blind[0];
  const after = await svc.recordDisposition(
    supervisor,
    run.id,
    target.predictionId,
    "reviewed_no_issue",
  );
  assert.ok(after.arm, "after deciding, the supervisor is shown why");
  assert.equal(after.disposition, "reviewed_no_issue");
  const again = await svc.workList(supervisor, run.id);
  assert.equal(
    again.filter((x) => x.arm !== undefined).length,
    1,
    "only the decided case is revealed",
  );
});

test("decisions: a case not reviewed needs a reason, a reviewer cannot decide, the newest decision counts, and none can be edited or deleted", async () => {
  const { e, svc, supervisor, reviewer } = await world();
  const run = await svc.scoreFile(MONTH, bigOnly(), "job:second_look");
  const item = (await svc.workList(supervisor, run.id))[0];
  await assert.rejects(
    () =>
      svc.recordDisposition(
        supervisor,
        run.id,
        item.predictionId,
        "not_reviewed",
      ),
    /Say why/i,
  );
  await assert.rejects(
    () =>
      svc.recordDisposition(
        supervisor,
        run.id,
        item.predictionId,
        "not_reviewed",
        "too short",
      ),
    /Say why/i,
  );
  await assert.rejects(
    () =>
      svc.recordDisposition(
        reviewer,
        run.id,
        item.predictionId,
        "reviewed_no_issue",
      ),
    (x: { status?: number }) => x.status === 403,
  );
  await assert.rejects(
    () =>
      svc.recordDisposition(
        supervisor,
        run.id,
        item.predictionId,
        "bogus" as never,
      ),
    /Choose/,
  );
  await assert.rejects(
    () =>
      svc.recordDisposition(
        supervisor,
        run.id,
        randomUUID(),
        "reviewed_no_issue",
      ),
    (x: { status?: number }) => x.status === 404,
  );
  await svc.recordDisposition(
    supervisor,
    run.id,
    item.predictionId,
    "not_reviewed",
    "Case closed before the file arrived",
  );
  const last = await svc.recordDisposition(
    supervisor,
    run.id,
    item.predictionId,
    "reviewed_corrected",
  );
  assert.equal(
    last.disposition,
    "reviewed_corrected",
    "a later decision replaces the earlier one in the list",
  );
  assert.equal(
    (
      await e.db.query<{ n: number }>(
        "SELECT count(*)::int n FROM second_look_dispositions WHERE prediction_id=$1",
        [item.predictionId],
      )
    ).rows[0].n,
    2,
    "but the earlier one is kept",
  );
  for (const sql of [
    "UPDATE second_look_dispositions SET reason=$1",
    "DELETE FROM second_look_dispositions WHERE $1::text IS NOT NULL",
    "UPDATE second_look_worklist SET position=position WHERE $1::text IS NOT NULL",
    "DELETE FROM second_look_runs WHERE $1::text IS NOT NULL",
    "TRUNCATE second_look_worklist",
  ])
    await assert.rejects(
      () => e.db.query(sql, sql.includes("$1") ? ["x"] : []),
      /append-only|cannot truncate/,
    );
  const denied = (
    await e.db.query<{ n: number }>(
      "SELECT count(*)::int n FROM audit_log WHERE action='second_look.disposition' AND outcome='deny'",
    )
  ).rows[0].n;
  assert.equal(denied, 1, "the refusal is on the audit trail");
  await assert.rejects(
    () =>
      e.db.query(
        "INSERT INTO second_look_dispositions (id, agency_id, run_id, prediction_id, disposition, reason, decided_by) VALUES ('d1', 't', $1, $2, 'not_reviewed', NULL, 'x')",
        [run.id, item.predictionId],
      ),
    /check|violates/i,
  );
});

test("the run report compares how many cases in each group were found to need correction, and only state analytics may read it", async () => {
  const { svc, supervisor, director } = await world();
  const run = await svc.scoreFile(MONTH, bigOnly(), "job:second_look");
  const items = await svc.workList(director, run.id);
  const flagged = items.filter((x) => x.arm === "flagged"),
    comp = items.filter((x) => x.arm === "comparison");
  for (const f of flagged.slice(0, 4))
    await svc.recordDisposition(
      supervisor,
      run.id,
      f.predictionId,
      "reviewed_corrected",
    );
  await svc.recordDisposition(
    supervisor,
    run.id,
    flagged[4].predictionId,
    "reviewed_no_issue",
  );
  await svc.recordDisposition(
    supervisor,
    run.id,
    flagged[5].predictionId,
    "not_reviewed",
    "Reviewer on leave this week",
  );
  for (const c of comp.slice(0, 5))
    await svc.recordDisposition(
      supervisor,
      run.id,
      c.predictionId,
      "reviewed_no_issue",
    );
  await svc.recordDisposition(
    supervisor,
    run.id,
    comp[5].predictionId,
    "reviewed_corrected",
  );
  const r = await svc.runReport(director, run.id);
  assert.deepEqual(r.flagged, {
    onList: 10,
    decided: 6,
    notReviewed: 1,
    reviewed: 5,
    corrected: 4,
  });
  assert.deepEqual(r.comparison, {
    onList: 10,
    decided: 6,
    notReviewed: 0,
    reviewed: 6,
    corrected: 1,
  });
  assert.equal(r.provenance, "unvalidated_prior");
  assert.equal(r.nCases, 52);
  await assert.rejects(
    () => svc.runReport(supervisor, run.id),
    (x: { status?: number }) => x.status === 403,
  );
  await assert.rejects(
    () => svc.workList(human("x", "county_staff"), run.id),
    (x: { status?: number }) => x.status === 403,
  );
  assert.deepEqual(
    await svc.workList(human("x", "qc_reviewer"), run.id),
    [],
    "a reviewer sees only what was given to them, which is nothing yet",
  );
});

async function withReviewers(w: Awaited<ReturnType<typeof world>>) {
  const { e } = w;
  const t = e.cfg.agencyId;
  const mkUser = async (
    id: string,
    supervisor: string | null,
    role = "qc_reviewer",
  ) => {
    await e.db.query(
      "INSERT INTO users (id, agency_id, email, display_name, kind, status, supervisor_id) VALUES ($1,$2,$3,$4,'human','active',$5)",
      [id, t, `${id}@example.test`, id, supervisor],
    );
    await e.db.query(
      "INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2)",
      [id, role],
    );
  };
  await mkUser("sup-1", null, "qc_supervisor");
  await mkUser("sup-2", null, "qc_supervisor");
  await mkUser("rev-a", "sup-1");
  await mkUser("rev-b", "sup-1");
  await mkUser("rev-c", "sup-2");
  return {
    revA: human("rev-a", "qc_reviewer"),
    revB: human("rev-b", "qc_reviewer"),
  };
}

test("delegation: a supervisor gives a case to their own reviewer, who then sees and decides only that case; the arm stays hidden until they decide", async () => {
  const w = await world();
  const { e, svc, supervisor } = w;
  const { revA, revB } = await withReviewers(w);
  const run = await svc.scoreFile(MONTH, bigOnly(), "job:second_look");
  const [first, second] = await svc.workList(supervisor, run.id);
  const given = await svc.assign(
    supervisor,
    run.id,
    first.predictionId,
    "rev-a",
  );
  assert.equal(given.assignedTo, "rev-a");
  const mine = await svc.workList(revA, run.id);
  assert.deepEqual(
    mine.map((x) => x.predictionId),
    [first.predictionId],
  );
  assert.equal(
    mine[0].arm,
    undefined,
    "a reviewer is not told why the case is on the list",
  );
  assert.deepEqual(
    await svc.workList(revB, run.id),
    [],
    "another reviewer sees nothing",
  );
  await assert.rejects(
    () =>
      svc.recordDisposition(
        revB,
        run.id,
        first.predictionId,
        "reviewed_no_issue",
      ),
    (x: { status?: number }) => x.status === 403,
  );
  await assert.rejects(
    () =>
      svc.recordDisposition(
        revA,
        run.id,
        second.predictionId,
        "reviewed_no_issue",
      ),
    (x: { status?: number }) => x.status === 403,
    "an unassigned case cannot be decided",
  );
  const done = await svc.recordDisposition(
    revA,
    run.id,
    first.predictionId,
    "reviewed_corrected",
  );
  assert.ok(done.arm, "after deciding, the reviewer is shown why");
  assert.equal(done.disposition, "reviewed_corrected");
  await svc.assign(supervisor, run.id, first.predictionId, "rev-b");
  assert.deepEqual(
    await svc.workList(revA, run.id),
    [],
    "a later assignment replaces the earlier one",
  );
  assert.equal(
    (
      await e.db.query<{ n: number }>(
        "SELECT count(*)::int n FROM second_look_assignments WHERE prediction_id=$1",
        [first.predictionId],
      )
    ).rows[0].n,
    2,
    "both assignments are kept",
  );
  await assert.rejects(
    () =>
      e.db.query("UPDATE second_look_assignments SET assigned_to=$1", [
        "rev-a",
      ]),
    /append-only/,
  );
});

test("delegation: only a supervisor assigns, only to an active reviewer who reports to them, and the screen reader roles cannot assign or decide", async () => {
  const w = await world();
  const { svc, supervisor, director } = w;
  const { revA } = await withReviewers(w);
  const run = await svc.scoreFile(MONTH, bigOnly(), "job:second_look");
  const item = (await svc.workList(supervisor, run.id))[0];
  await assert.rejects(
    () => svc.assign(revA, run.id, item.predictionId, "rev-a"),
    (x: { status?: number }) => x.status === 403,
  );
  await assert.rejects(
    () => svc.assign(director, run.id, item.predictionId, "rev-a"),
    (x: { status?: number }) => x.status === 403,
  );
  await assert.rejects(
    () =>
      svc.recordDisposition(
        director,
        run.id,
        item.predictionId,
        "reviewed_no_issue",
      ),
    (x: { status?: number }) => x.status === 403,
  );
  await assert.rejects(
    () => svc.assign(supervisor, run.id, item.predictionId, "rev-c"),
    (x: { status?: number }) => x.status === 400,
    "rev-c reports to another supervisor",
  );
  await assert.rejects(
    () => svc.assign(supervisor, run.id, item.predictionId, "sup-2"),
    (x: { status?: number }) => x.status === 400,
    "the assignee must be a reviewer",
  );
  await assert.rejects(
    () => svc.assign(supervisor, run.id, randomUUID(), "rev-a"),
    (x: { status?: number }) => x.status === 404,
  );
});

test("an empty month is a 404 and a malformed month a 400, and nothing is written", async () => {
  const { e, svc } = await world(5, 0);
  await assert.rejects(
    () => svc.scoreFile("2030-01", everyone(), "job:second_look"),
    (x: { status?: number }) => x.status === 404,
  );
  await assert.rejects(
    () => svc.scoreFile("2026-13", everyone(), "job:second_look"),
    (x: { status?: number }) => x.status === 400,
  );
  await assert.rejects(
    () =>
      svc.scoreFile(
        "2026-09'; DROP TABLE cases;--",
        everyone(),
        "job:second_look",
      ),
    (x: { status?: number }) => x.status === 400,
  );
  assert.equal(
    (
      await e.db.query<{ n: number }>(
        "SELECT count(*)::int n FROM second_look_runs",
      )
    ).rows[0].n,
    0,
  );
});

test("the file run is audited with counts and the list digest but no case figures", async () => {
  const { e, svc } = await world();
  const model = bigOnly();
  const run = await svc.scoreFile(MONTH, model, "job:second_look");
  const a = (
    await e.db.query<{ detail: string; actor_id: string | null }>(
      "SELECT detail, actor_id FROM audit_log WHERE action='second_look.file_run' AND resource_id=$1",
      [run.id],
    )
  ).rows[0];
  const d = typeof a.detail === "string" ? JSON.parse(a.detail) : a.detail;
  assert.equal(a.actor_id, "job:second_look");
  assert.equal(d.cases, 52);
  assert.equal(d.sha256, model.list.fileSha256);
  assert.doesNotMatch(JSON.stringify(d), /income|rent|wage|earned/i);
});

test("indexing the rules once gives exactly the answer of screening case by case, on the real Delaware list", async () => {
  const { loadSecondLookModel } =
    await import("../server/domain/second_look_service.js");
  const model = loadSecondLookModel(
    "blended_delivery_Delaware_2022_2024_budget05.csv",
    SECOND_LOOK_DIR,
    ["core", "buffer"],
  );
  const idx = indexRules(model.list, ["core", "buffer"]);
  const f = new Proxy(
    {},
    {
      get: (_t, k) =>
        k === "HH_size_n" ? { ok: true, value: 3 } : { ok: true, value: 0 },
    },
  ) as FeatureSet;
  assert.deepEqual(
    secondLookIndexed(idx, f),
    secondLookCase(model.list, f, { roles: ["core", "buffer"] }),
  );
  assert.throws(() => indexRules(model.list, []), /no rule roles/);
});

test("a list already loaded is reused only while its file and manifest are unchanged; any change is checked against the digest again", () => {
  const dir = mkdtempSync(join(tmpdir(), "cache-"));
  mkdirSync(join(dir, "lists"));
  const file = "blended_delivery_Delaware_2022_2024_budget05.csv";
  copyFileSync(join(SECOND_LOOK_DIR, "lists", file), join(dir, "lists", file));
  copyFileSync(
    join(SECOND_LOOK_DIR, "MANIFEST.json"),
    join(dir, "MANIFEST.json"),
  );
  const a = loadDeliveredList(dir, file),
    b = loadDeliveredList(dir, file);
  assert.equal(
    a,
    b,
    "the second load is the same checked object, not a second read",
  );
  writeFileSync(
    join(dir, "lists", file),
    readFileSync(join(dir, "lists", file), "utf8") +
      '\n999,core,"HH_size_n >= 1",1,national,0.5,0.4,1,1\n',
  );
  assert.throws(
    () => loadDeliveredList(dir, file),
    /manifest digest/,
    "a changed file is refused, never served from the cache",
  );
});

test("file-run services do not call sampler APIs or name QC sample tables", async () => {
  for (const f of [
    "server/domain/second_look_service.ts",
    "server/domain/second_look_rules.ts",
  ]) {
    const src = readFileSync(f, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*(\/\/|--).*$/gm, "");
    assert.doesNotMatch(src, /sample_frames|sample_plans|sample_list/i, f);
    const source = ts.createSourceFile(
      f,
      src,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS,
    );
    const forbidden = new Set(["sampleService", "SampleService", "sampling"]);
    const foundApis = new Set<string>();
    const visit = (node: ts.Node) => {
      if (ts.isIdentifier(node) && forbidden.has(node.text))
        foundApis.add(node.text);
      if (
        ts.isStringLiteralLike(node) &&
        /sampleService|SampleService|sampling/i.test(node.text)
      ) {
        const parent = node.parent;
        const imported =
          (ts.isImportDeclaration(parent) && parent.moduleSpecifier === node) ||
          (ts.isCallExpression(parent) &&
            parent.arguments.includes(node) &&
            (parent.expression.kind === ts.SyntaxKind.ImportKeyword ||
              (ts.isIdentifier(parent.expression) &&
                parent.expression.text === "require"))) ||
          (ts.isElementAccessExpression(parent) &&
            parent.argumentExpression === node);
        if (imported) foundApis.add(node.text);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    assert.deepEqual([...foundApis], [], f);
  }
  assert.deepEqual(
    (await foreignKeysFrom(["second_look_"])).filter((x) =>
      x.includes("-> sample_"),
    ),
    [],
    "second-look tables must not point at the sample tables",
  );
});

test("PROOF 2 (by running it): scoring a whole month and working its list leaves the sample frames, plans, drawn list and the cases exactly as they were", async () => {
  const { e, svc, supervisor } = await world();
  const before = await snapshot(e);
  const run = await svc.scoreFile(MONTH, bigOnly(), "job:second_look");
  for (const x of (await svc.workList(supervisor, run.id)).slice(0, 5))
    await svc.recordDisposition(
      supervisor,
      run.id,
      x.predictionId,
      "reviewed_corrected",
    );
  await svc.scoreFile(MONTH, everyone(), "job:second_look");
  assert.deepEqual(await snapshot(e), before);
});

test('blinding: "not reviewed" reveals nothing, and a reviewed decision is final, so the arm cannot be seen and then answered around', async () => {
  const { svc, supervisor } = await world();
  const run = await svc.scoreFile(MONTH, bigOnly(), "job:second_look");
  const [a, b] = await svc.workList(supervisor, run.id);
  const skipped = await svc.recordDisposition(
    supervisor,
    run.id,
    a.predictionId,
    "not_reviewed",
    "Reviewer on leave this week",
  );
  assert.equal(skipped.arm, undefined, "not reviewed shows no arm");
  assert.equal(skipped.firedRanks, undefined, "and no rule numbers");
  const looked = await svc.recordDisposition(
    supervisor,
    run.id,
    a.predictionId,
    "reviewed_no_issue",
  );
  assert.ok(looked.arm, "a reviewed decision shows why the case is listed");
  for (const d of ["not_reviewed", "reviewed_corrected"] as const)
    await assert.rejects(
      () =>
        svc.recordDisposition(
          supervisor,
          run.id,
          a.predictionId,
          d,
          "Changed my mind after seeing it",
        ),
      (x: { status?: number; code?: string }) =>
        x.status === 409 && x.code === "already_reviewed",
    );
  const other = (await svc.workList(supervisor, run.id)).find(
    (x) => x.predictionId === b.predictionId,
  )!;
  assert.equal(other.arm, undefined, "other cases stay hidden");
});

test("after an emergency off, the people working a list made under the settings are refused; analytics readers still see it", async () => {
  const w = await world();
  const { e, svc, supervisor, director } = w;
  await withReviewers(w);
  const agency = e.cfg.agencyId;
  await e.db.query(
    "INSERT INTO users (id, agency_id, email, display_name, kind, status) VALUES ('dir-1',$1,'dir-1@example.test','dir-1','human','active')",
    [agency],
  );
  await e.db.query(
    "INSERT INTO user_roles (user_id, role_id) VALUES ('dir-1','qc_director')",
  );
  await e.db.query(
    "INSERT INTO second_look_settings (id, agency_id, version, base_version, enabled, list_file, roles, reason, status, proposed_by, decided_by, decided_at, decision_note) VALUES ($1,$2,1,0,true,'x_budget05.csv','core','Turn the screen on for the pilot','active','sup-2','dir-1',now(),'Approved for the pilot')",
    [randomUUID(), agency],
  );
  const run = await svc.scoreFile(MONTH, bigOnly(), "job:second_look", 1);
  const [first] = await svc.workList(supervisor, run.id);
  await new SecondLookSettingsService(e.db, e.cfg, e.audit).emergencyOff(
    { ...director, mfaAt: new Date() },
    "Fault found in the extract; stop now",
  );
  const off = (x: { status?: number; code?: string }) =>
    x.status === 409 && x.code === "second_look_off";
  await assert.rejects(() => svc.workList(supervisor, run.id), off);
  await assert.rejects(
    () =>
      svc.recordDisposition(
        supervisor,
        run.id,
        first.predictionId,
        "reviewed_no_issue",
      ),
    off,
  );
  await assert.rejects(
    () => svc.assign(supervisor, run.id, first.predictionId, "rev-a"),
    off,
  );
  assert.equal(
    (await svc.workList(director, run.id)).length,
    20,
    "analytics readers can still read the list",
  );
});
