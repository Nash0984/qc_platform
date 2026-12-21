// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that QA reviews stay apart from the QC sample, counts and Federal export (X-2.1), that a case in the QC sample list in any month is never uploaded or drawn even when it was sampled after the upload, and that the per-worker QA count sets the next draw (X-2.2).
 * @module qa_sampling.verify.test
 * @see X-2.1; X-2.2
 * @remarks
 * Data handled: isolated test accounts and fabricated case numbers and households only.
 * Access: the tests run as supervisor, reviewer and director through the services under test.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { workCase } from "./case_work_fixture.js";
import { startQaReview } from "./qa_review_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { installEligibilityExample } from "./case_eligibility_fixture.js";
import { QaSamplingService, pick } from "../server/domain/qa_sampling.js";
import { QaReviewService } from "../server/domain/qa_reviews.js";
import { q } from "../server/db/client.js";
import type { Principal } from "../server/policy/permissions.js";

const KEY = "55".repeat(32);
const MONTH = "2026-08";

async function world() {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, {
    caseCount: 12,
    localAgencyCode: "001",
    includeStaffReferences: true,
  });
  const P = (role: "supervisor" | "director" | "reviewerOne") =>
    e.auth.principalOf(scenario.ids[role], 2, new Date());
  const qa = new QaSamplingService(e.db, e.cfg, e.audit, () => KEY);
  const reviews = new QaReviewService(e.db, e.cfg, e.audit, e.svc, () => KEY);
  return {
    ...e,
    scenario,
    P,
    qa,
    reviews,
    reviewerId: scenario.ids.reviewerOne,
  };
}
type W = Awaited<ReturnType<typeof world>>;
const rows = (workerRef: string, ...nums: string[]) =>
  nums.map((caseNumber) => ({ caseNumber, workerRef, office: "North" }));

/** One case number in the QC sample list for a month. */
async function seedQcSample(w: W, month: string, caseNumber: string) {
  await w.db.query(
    "INSERT INTO sample_list (agency_id, sample_month, case_type, review_no, case_number, loaded_by) VALUES ($1,$2,'Active',$3,$4,$5)",
    [
      w.cfg.agencyId,
      month,
      `R-${caseNumber}`,
      caseNumber,
      w.scenario.ids.supervisor,
    ],
  );
}
/** The reviewer records the allotment the State authorized, which a QA case needs before it can be cleared. */
async function recordAuthorized(w: W, rev: Principal, caseId: string) {
  const g = await w.svc.get(rev, caseId);
  await w.svc.update(
    rev,
    caseId,
    { authorized: { cents: 30000, restoredCents: 0, source: "reviewer" } },
    g.summary.version,
  );
}

test("X-2.1: QA cases stay out of QC totals, the sample list and the Federal transmittal", async () => {
  const w = await world();
  const { svc, db } = w;
  const sup = await w.P("supervisor");
  const dir = await w.P("director");
  const rev1 = await w.P("reviewerOne");
  await seedQcSample(w, MONTH, "QC7001");

  await w.qa.setCount(sup, 1);
  await w.qa.loadPool(sup, {
    period: MONTH,
    rows: rows("W1", "QA9001"),
  });
  const d = await w.qa.draw(sup, { period: MONTH, source: "upload" });
  assert.equal(d.drawn, 1);
  const qaStart = await startQaReview(w, MONTH, "QA9001");

  // The QA case is of kind qa and nothing was added to the QC sample list.
  const kinds = await q<{ kind: string; n: number }>(
    db,
    "SELECT kind, count(*)::int AS n FROM cases GROUP BY kind ORDER BY kind",
  );
  assert.deepEqual(kinds, [
    { kind: "qa", n: 1 },
    { kind: "qc", n: 12 },
  ]);
  assert.equal(
    (
      await q<{ n: number }>(db, "SELECT count(*)::int AS n FROM sample_list")
    )[0].n,
    1,
  );

  // One QC case and the QA case both reach supervisory review and are cleared.
  const mine = (await svc.list(rev1)).filter((c) => c.reviewerId === rev1.id);
  await installEligibilityExample(w.db, [{ id: mine[1].id }]);
  const qc = await workCase(svc, rev1, mine[1].id);
  await svc.clearance(sup, qc.summary.id, { decision: "cleared" });
  await recordAuthorized(w, rev1, qaStart.caseId);
  const qaCase = await workCase(svc, rev1, qaStart.caseId);
  await svc.clearance(sup, qaCase.summary.id, { decision: "cleared" });
  assert.equal(
    (await svc.get(sup, qaStart.caseId)).summary.stageName,
    "Cleared",
  );

  // QC counts read one case, not two.
  assert.equal((await svc.analytics(sup)).cases, 1);
  // The Federal transmittal holds the QC case only.
  const t = await svc.draftTransmittal(dir, 2027);
  assert.equal(t.count, 1);
  const tx = await svc.getTransmittal(dir, t.id);
  assert.deepEqual(JSON.parse(tx.case_ids), [qc.summary.id]);
  assert.equal(tx.file_text.includes("QA9001"), false);
});

test("X-2.1: a QA case cannot go past supervisory review or be sent to the Federal office, and a QC-sample case number cannot be a QA case", async () => {
  const w = await world();
  const { svc, db } = w;
  const sup = await w.P("supervisor");
  const dir = await w.P("director");
  const rev1 = await w.P("reviewerOne");
  await w.qa.setCount(sup, 1);
  await w.qa.loadPool(sup, { period: MONTH, rows: rows("W1", "QA9002") });
  await w.qa.draw(sup, { period: MONTH, source: "upload" });
  const { caseId } = await startQaReview(w, MONTH, "QA9002");
  await recordAuthorized(w, rev1, caseId);
  const done = await workCase(svc, rev1, caseId);
  await svc.clearance(sup, done.summary.id, { decision: "cleared" });

  // No path moves a cleared QA case on.
  const g = await svc.get(sup, caseId);
  await assert.rejects(
    () => svc.advance(dir, caseId, g.summary.version),
    (e: { status?: number }) => e.status === 403,
  );
  assert.equal(
    (await svc.get(sup, caseId)).summary.stageName,
    "Cleared",
    "stage is unchanged",
  );
  // The database refuses a Federal transmission stamp on a QA case.
  await assert.rejects(
    () =>
      db.query("UPDATE cases SET transmitted_at = now() WHERE id=$1", [caseId]),
    /cannot be sent to the Federal office/,
  );

  // A case number already in the QC sample for that month is refused, not dropped.
  await seedQcSample(w, MONTH, "QC7002");
  await assert.rejects(
    () =>
      w.qa.loadPool(sup, {
        period: MONTH,
        rows: rows("W1", "QC7002", "QA9003"),
      }),
    (e: { status?: number; code?: string; message?: string }) =>
      e.code === "in_qc_sample" && e.status === 409,
  );
});

test("QA reviews accept program names up to 80 characters", async () => {
  const w = await world();
  const sup = await w.P("supervisor");
  const program = "P".repeat(80);
  assert.equal(program.length, 80);
  await w.qa.setCount(sup, 1);
  await w.qa.loadPool(sup, { period: MONTH, rows: rows("W1", "QA9045") });
  await w.qa.draw(sup, { period: MONTH, source: "upload" });

  await assert.rejects(
    () => startQaReview(w, MONTH, "QA9045", "North", "P".repeat(81)),
    (error: { issues?: { path: PropertyKey[]; code: string }[] }) =>
      error.issues?.some(
        (issue) =>
          issue.path.join(".") === "program" && issue.code === "too_big",
      ) === true,
    "an 81-character program name fails the normal field validation",
  );
  const { caseId } = await startQaReview(w, MONTH, "QA9045", "North", program);
  const [created] = await q<{ data: string }>(
    w.db,
    "SELECT data FROM cases WHERE id=$1",
    [caseId],
  );
  assert.equal(
    (JSON.parse(created.data) as { face: { program: string } }).face.program,
    program,
  );
});

test("X-2.2: the per-worker count sets how many reviews each worker gets, and a changed count changes the next draw only", async () => {
  const w = await world();
  const sup = await w.P("supervisor");
  const rev1 = await w.P("reviewerOne");
  const pool = (period: string) => ({
    period,
    rows: [
      ...rows("W1", "A1", "A2", "A3", "A4"),
      ...rows("W2", "B1", "B2", "B3", "B4"),
    ],
  });
  // No count set: no draw.
  await w.qa.loadPool(sup, pool("2026-06"));
  await assert.rejects(
    () => w.qa.draw(sup, { period: "2026-06", source: "upload" }),
    (e: { code?: string }) => e.code === "count_not_set",
  );
  // Two per worker over two workers gives four reviews, two each.
  await w.qa.setCount(sup, 2);
  const d1 = await w.qa.draw(sup, { period: "2026-06", source: "upload" });
  assert.equal(d1.drawn, 4);
  assert.equal(d1.workers, 2);
  const r1 = await w.qa.reviews(sup, "2026-06");
  assert.deepEqual(
    r1.workers.map((x) => [x.workerRef, x.target, x.drawn]),
    [
      ["W1", 2, 2],
      ["W2", 2, 2],
    ],
  );
  // Raise it to three: the next month draws six, and June keeps the two it used.
  await w.qa.setCount(sup, 3);
  await w.qa.loadPool(sup, pool("2026-07"));
  const d2 = await w.qa.draw(sup, { period: "2026-07", source: "upload" });
  assert.equal(d2.drawn, 6);
  const draws = await w.qa.draws(sup);
  assert.deepEqual(
    draws.map((x) => [x.period, x.perWorkerCount, x.drawn]),
    [
      ["2026-07", 3, 6],
      ["2026-06", 2, 4],
    ],
  );
  // A count over the limit is refused and the stored count stays 3; a reviewer cannot set it.
  await assert.rejects(() => w.qa.setCount(sup, 51));
  assert.deepEqual(await w.qa.settings(sup), { perWorkerCount: 3 });
  await assert.rejects(
    () => w.qa.setCount(rev1, 1),
    (e: { status?: number }) => e.status === 403,
  );
  assert.deepEqual(await w.qa.settings(sup), { perWorkerCount: 3 });
});

test("X-2.1: a case put in the QC sample after the upload, or sampled in another month, is never drawn or uploaded as a QA case", async () => {
  const w = await world();
  const sup = await w.P("supervisor");
  await w.qa.setCount(sup, 5);
  await w.qa.loadPool(sup, {
    period: MONTH,
    rows: rows("W1", "QA8001", "QA8002", "QA8003"),
  });
  // Loaded after the upload: one in the same month, one in an earlier month.
  await seedQcSample(w, MONTH, "QA8001");
  await seedQcSample(w, "2026-05", "QA8002");
  const d = await w.qa.draw(sup, { period: MONTH, source: "upload" });
  assert.equal(d.drawn, 1, "only QA8003 is left to draw");
  assert.equal(d.excludedQc, 2);
  const drawn = await q<{ case_ref: string }>(
    w.db,
    "SELECT case_ref FROM qa_reviews WHERE agency_id=$1",
    [w.cfg.agencyId],
  );
  assert.deepEqual(
    drawn.map((r) => r.case_ref),
    ["QA8003"],
  );
  // A case sampled in another month is refused at upload too.
  await assert.rejects(
    () => w.qa.loadPool(sup, { period: "2026-09", rows: rows("W1", "QA8002") }),
    (e: { code?: string }) => e.code === "in_qc_sample",
  );
});

test("a draw gives the same cases for one seed whatever order the list arrives in", () => {
  const cases = Array.from({ length: 20 }, (_, i) => ({ ref: `case-${i}` }));
  const reversed = [...cases].reverse();
  const key = (c: { ref: string }) => c.ref;
  assert.deepEqual(
    pick(reversed, 5, "seed-1", key),
    pick(cases, 5, "seed-1", key),
  );
});

test("QA reviews record the program actually under review and reject names over 80 characters", async () => {
  const w = await world();
  const sup = await w.P("supervisor");
  await w.qa.setCount(sup, 3);
  await w.qa.loadPool(sup, {
    period: MONTH,
    rows: rows("W1", "QA9101", "QA9102", "QA9103"),
  });
  await w.qa.draw(sup, { period: MONTH, source: "upload" });

  const medicaid = await startQaReview(w, MONTH, "QA9101", "North", "Medicaid");
  const chip = await startQaReview(w, MONTH, "QA9102", "South", "CHIP");

  const [medicaidRow] = await q<{ data: string }>(
    w.db,
    "SELECT data FROM cases WHERE id=$1",
    [medicaid.caseId],
  );
  const [chipRow] = await q<{ data: string }>(
    w.db,
    "SELECT data FROM cases WHERE id=$1",
    [chip.caseId],
  );
  assert.equal(
    (JSON.parse(medicaidRow.data) as { face: { program: string } }).face
      .program,
    "Medicaid",
  );
  assert.equal(
    (JSON.parse(chipRow.data) as { face: { program: string } }).face.program,
    "CHIP",
  );

  await assert.rejects(() =>
    startQaReview(w, MONTH, "QA9103", "East", "P".repeat(81)),
  );
});
