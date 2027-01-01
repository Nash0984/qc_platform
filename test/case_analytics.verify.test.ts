// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Proves DB-6 (error report by element, cause, office and month matches the case list, including office names such as __proto__ and constructor without mutating Object.prototype), DB-7 (a contact of each source type is stored with its source and date and listed on the case) and DB-9 (a reviewer's task list holds every open item across their own cases and nothing else).
 * @module case_analytics.verify.test
 * @see DB-6; DB-7; DB-9
 * @remarks
 * Data handled: synthetic test data only (demo users, fabricated households, fabricated finding amounts in cents).
 * Access: enforced by the services under test; the tests run as the demo supervisor and reviewers, and as the director for the refusal.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { q } from "../server/db/client.js";
import { bootWorld } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { ReviewerTaskService } from "../server/domain/reviewer_tasks.js";
import { AGENCY_C, CAUSE, CLIENT_C } from "../server/domain/codes.js";
import type { Db } from "../server/db/client.js";
import type { Principal } from "../server/policy/permissions.js";

async function world(n = 8) {
  const env = await bootWorld();
  const scenario = await createCaseEligibilityScenario(env, { caseCount: n });
  const P = (role: keyof typeof scenario.ids): Promise<Principal> =>
    env.auth.principalOf(scenario.ids[role], 2, new Date());
  return { ...env, P, scenario };
}
const caseData = z.record(z.string(), z.unknown());
const taskData = z.object({
  tasks: z.array(z.object({ st: z.string(), k: z.string() })).optional(),
  docs: z.array(z.object({ st: z.string(), elem: z.number() })).optional(),
});
const byReviewNo = (db: Db) =>
  q<{ id: string; review_no: string; data: string }>(
    db,
    "SELECT id, review_no, data FROM cases ORDER BY review_no",
  );

// ---------- C12 ----------
test("C12: dollars issued come from the frozen result of a reviewed case, not from a recomputation", async () => {
  const w = await world();
  const sup = await w.P("supervisor");
  const [first] = await byReviewNo(w.db);
  await w.db.query(
    "UPDATE cases SET disposition=1::text, stage=4, item8=2, error_amount=20000 WHERE id=$1",
    [first.id],
  );
  const before = await w.svc.analytics(sup);
  assert.equal(before.cases, 1);
  const frozenCents = before.issuedDollars + 7777;
  await w.db.query(
    `INSERT INTO case_results (case_id, round, agency_id, item8, allotment_cents, error_amount_cents, below_tier, item71, input_hash, rule_trace, rule_set_hash, frozen_by)
       VALUES ($1, 1, $2, 2, $3, 20000, false, NULL, $4, '[]', $4, 'test')`,
    [first.id, w.cfg.agencyId, frozenCents, "a".repeat(64)],
  );
  const after = await w.svc.analytics(sup);
  assert.equal(after.issuedDollars, frozenCents);
  assert.equal(after.dollarErrorRate, 20000 / frozenCents);
});

// ---------- DB-6 ----------
test("DB-6.1: errors by element, cause, office and month add up to the case list", async () => {
  const w = await world();
  const sup = await w.P("supervisor");
  const agency = AGENCY_C[0],
    client = CLIENT_C[0],
    neither = Number(
      Object.keys(CAUSE).find(
        (k) => !AGENCY_C.includes(Number(k)) && !CLIENT_C.includes(Number(k)),
      ),
    );
  const [A, B] = [311, 363]; // two element codes
  const rows = await byReviewNo(w.db);
  // Dates and offices are assigned explicitly below so the report has clear inputs.
  const fx = (elem: number, cause: number, amount: number) => ({
    elem,
    nature: 1,
    cause,
    finding: 3,
    amount,
    discovery: 1,
    verified: 1,
    occurrence: 1,
  });
  // Completed, with an error over tolerance (amount in cents), and what the reviewer found.
  const set: [number, number, ReturnType<typeof fx>[]][] = [
    [0, 20000, [fx(A, agency, 12000), fx(B, client, 8000)]],
    [1, 9000, [fx(A, agency, 9000)]],
    [2, 15000, [fx(B, neither, 15000)]],
  ];
  for (const [i, amt, findings] of set) {
    const d = caseData.parse(JSON.parse(rows[i].data));
    d.findings = findings;
    await w.db.query(
      "UPDATE cases SET disposition=1::text, stage=4, item8=2, error_amount=$2, data=$3 WHERE id=$1",
      [rows[i].id, amt, JSON.stringify(d)],
    );
  }
  // One completed review with no error, one still open, one completed Negative review: none of these may add error dollars.
  await w.db.query(
    "UPDATE cases SET disposition=1::text, stage=4, item8=1, error_amount=0 WHERE id=$1",
    [rows[3].id],
  );
  await w.db.query(
    "UPDATE cases SET stage=4, item8=2, error_amount=7000, case_type='Negative' WHERE id=$1",
    [rows[4].id],
  );
  for (const [index, month, office] of [
    [0, "2026-05", "Riverside County"],
    [1, "2026-06", "Lakeview County"],
    [2, "2026-07", "Harbor City"],
    [3, "2026-08", "Ridgeway County"],
    [4, "2026-05", "Summit County"],
  ] as const)
    await w.db.query(
      "UPDATE cases SET sample_month=$2, office=$3 WHERE id=$1",
      [rows[index].id, month, office],
    );

  const a = await w.svc.analytics(sup);
  const done = (await w.svc.list(sup)).filter(
    (c) => c.stage >= 4 && c.type === "Active",
  );
  // The report counts the same reviews the case list shows.
  assert.equal(a.cases, 4);
  assert.equal(a.cases, done.length);
  assert.equal(a.errors, 3);
  assert.equal(a.errorDollars, 44000);
  assert.equal(a.overissuedDollars + a.underissuedDollars, 44000);

  // By element: both findings of case 0, one of case 1, one of case 2.
  assert.deepEqual(a.byElem[A], {
    n: 2,
    dollars: 21000,
    agency: 21000,
    client: 0,
  });
  assert.deepEqual(a.byElem[B], {
    n: 2,
    dollars: 23000,
    agency: 0,
    client: 8000,
  });
  assert.equal(Object.keys(a.byElem).length, 2);
  // By cause: each finding is counted under its cause, with the party that owns it.
  assert.deepEqual(a.byCause[agency], {
    n: 2,
    dollars: 21000,
    party: "agency",
  });
  assert.deepEqual(a.byCause[client], { n: 1, dollars: 8000, party: "client" });
  assert.deepEqual(a.byCause[neither], {
    n: 1,
    dollars: 15000,
    party: "other",
  });
  const elemTotal = Object.values(a.byElem).reduce(
    (t: number, e) => t + e.dollars,
    0,
  );
  const causeTotal = Object.values(a.byCause).reduce(
    (t: number, c) => t + c.dollars,
    0,
  );
  assert.equal(
    elemTotal,
    a.errorDollars,
    "element totals equal the error dollars",
  );
  assert.equal(
    causeTotal,
    a.errorDollars,
    "cause totals equal the error dollars",
  );

  // By office and by month, against the case list.
  const sum = (o: Record<string, Record<string, number>>, k: string) =>
    Object.values(o).reduce((t: number, b) => t + b[k], 0);
  for (const key of ["n", "err", "dollars"])
    assert.equal(
      sum(a.byOffice, key),
      sum(a.byMonth, key),
      `office and month agree on ${key}`,
    );
  assert.equal(sum(a.byOffice, "n"), done.length);
  const officesInList = [...new Set(done.map((c) => c.office))].sort();
  assert.deepEqual(Object.keys(a.byOffice).sort(), officesInList);
  for (const c of done) {
    const inList = done.filter((x) => x.office === c.office).length;
    assert.equal(a.byOffice[c.office].n, inList, `${c.office} count`);
    const monthList = done.filter(
      (x) => x.sampleMonth === c.sampleMonth,
    ).length;
    assert.equal(
      a.byMonth[c.sampleMonth].n,
      monthList,
      `${c.sampleMonth} count`,
    );
  }
  assert.equal(a.byOffice["Riverside County"].dollars, 20000);
  assert.equal(a.byOffice["Lakeview County"].dollars, 9000);
  assert.equal(a.byOffice["Harbor City"].dollars, 15000);
  assert.equal(a.byOffice["Ridgeway County"].dollars, 0);
  assert.equal(
    a.byOffice["Ridgeway County"].n,
    1,
    "a clean review counts as reviewed",
  );
  assert.equal(a.byMonth["2026-05"].dollars, 20000);
  assert.equal(a.byMonth["2026-08"].err, 0);
  assert.equal(
    a.byOffice["Summit County"],
    undefined,
    "the Negative review is not in the report",
  );
});

test("DB-6: office names __proto__ and constructor stay own keys without mutating Object.prototype", async () => {
  const w = await world();
  const sup = await w.P("supervisor");
  const rows = await byReviewNo(w.db);
  for (const [index, office, errorAmount] of [
    [0, "__proto__", 20000],
    [1, "constructor", 9000],
  ] as const)
    await w.db.query(
      "UPDATE cases SET disposition=1::text, stage=4, item8=2, error_amount=$2, office=$3 WHERE id=$1",
      [rows[index].id, errorAmount, office],
    );
  const a = await w.svc.analytics(sup);
  assert.equal(Object.hasOwn(Object.prototype, "n"), false);
  assert.equal(Object.hasOwn(Object.prototype, "err"), false);
  assert.equal(Object.getPrototypeOf(a.byOffice), null);
  const expected: [string, number][] = [
    ["__proto__", 20000],
    ["constructor", 9000],
  ];
  for (const [key, dollars] of expected) {
    assert.equal(Object.hasOwn(a.byOffice, key), true);
    assert.equal(a.byOffice[key].n, 1);
    assert.equal(a.byOffice[key].dollars, dollars);
  }
});

// ---------- DB-7 ----------
test("DB-7.1: a state-system record, a household document and a client interview are stored with source and date and listed on the case", async () => {
  const w = await world(4);
  const rev = await w.P("reviewerOne");
  const mine = (await w.svc.list(rev))[0];
  const add = (kind: string, outcome: string, info?: object) =>
    w.svc.addContact(rev, mine.id, kind, outcome, info);
  await add("State system record", "Wage match shows 38 hours a week", {
    source: "State wage database",
    infoDate: "2026-09-30",
  });
  await add("Household document", "Pay stub for the week of 9/12", {
    source: "Paper stub from the household",
    infoDate: "2026-09-12",
  });
  await add("Interview", "Head of household confirmed two children at home", {
    source: "Client interview by phone",
    infoDate: "2026-10-05",
  });
  const got = await w.svc.get(rev, mine.id);
  assert.equal(got.contacts.length, 3);
  const pick = (k: string) => got.contacts.find((c) => c.kind === k)!;
  assert.deepEqual(
    [pick("State system record").source, pick("State system record").infoDate],
    ["State wage database", "2026-09-30"],
  );
  assert.deepEqual(
    [pick("Household document").source, pick("Household document").infoDate],
    ["Paper stub from the household", "2026-09-12"],
  );
  assert.deepEqual(
    [pick("Interview").source, pick("Interview").infoDate],
    ["Client interview by phone", "2026-10-05"],
  );
  for (const c of got.contacts)
    assert.ok(c.at, "each record carries the time it was added");
  assert.equal(
    pick("Interview").outcome,
    "Head of household confirmed two children at home",
  );
  assert.equal(pick("Interview").by, "Test Reviewer One");
});

// ---------- DB-9 ----------
test("a printed request letter shows on the case's documents; an unprinted or returned one does not", async () => {
  const w = await world(4);
  const tasks = new ReviewerTaskService(w.db, w.cfg, w.audit);
  const rev = await w.P("reviewerOne");
  const docs = (await tasks.mine(rev)).filter((t) => t.kind === "document");
  assert.ok(docs.length > 0);
  assert.ok(docs.every((t) => t.letterOn === null));
  const { caseId } = docs[0];
  const templateId = randomUUID();
  await w.db.query(
    "INSERT INTO letter_templates (id,agency_id,kind,language,version,title,body,status,authored_by) VALUES ($1,$2,'verification_request','en',1,'Test request','text','approved',$3)",
    [templateId, w.cfg.agencyId, rev.id],
  );
  await w.db.query(
    "INSERT INTO letters (id,agency_id,case_id,template_id,kind,template_version,rendered,sent_on,response_due,status,created_by) VALUES ($1,$2,$3,$4,'verification_request',1,'text','2026-02-01','2026-02-11','generated',$5)",
    [randomUUID(), w.cfg.agencyId, caseId, templateId, rev.id],
  );
  const seen = async (status: string) => {
    await w.db.query("UPDATE letters SET status=$2 WHERE case_id=$1", [
      caseId,
      status,
    ]);
    return new Set(
      (await tasks.mine(rev))
        .filter((t) => t.caseId === caseId && t.kind === "document")
        .map((t) => t.letterOn),
    );
  };
  assert.deepEqual(await seen("generated"), new Set([null]));
  assert.deepEqual(await seen("batched"), new Set(["2026-02-01"]));
  assert.deepEqual(await seen("returned"), new Set([null]));
});

test("DB-9.1: a reviewer's list shows every open task, missing document and nothing from another reviewer's cases", async () => {
  const w = await world(8);
  const tasks = new ReviewerTaskService(w.db, w.cfg, w.audit);
  const rev = await w.P("reviewerOne"),
    other = await w.P("reviewerTwo");
  const mine = new Set((await w.svc.list(rev)).map((c) => c.id));
  const mineAll = await q<{
    id: string;
    review_no: string;
    data: string;
  }>(
    w.db,
    "SELECT id, review_no, data FROM cases WHERE reviewer_id=$1 ORDER BY review_no",
    [rev.id],
  );
  assert.deepEqual(
    mineAll.map((c) => c.review_no),
    ["990001", "990003", "990005", "990007"],
  );
  const expectedFor = (cases: typeof mineAll) =>
    cases.flatMap((c) => {
      const data = taskData.parse(JSON.parse(c.data));
      return [
        ...(data.tasks ?? [])
          .filter((task: { st: string }) =>
            ["Open", "Scheduled"].includes(task.st),
          )
          .map((task: { k: string }) => `${c.id}:task:${task.k}`),
        ...(data.docs ?? [])
          .filter((doc: { st: string }) =>
            ["Missing", "Requested"].includes(doc.st),
          )
          .map((doc: { elem: number }) => `${c.id}:doc:${doc.elem}`),
      ];
    });
  const list = await tasks.mine(rev);
  assert.deepEqual(
    list.map((t) => t.key).sort(),
    expectedFor(mineAll).sort(),
    "every open task and missing document appears exactly once",
  );
  assert.equal(
    list.filter((t) => t.kind === "review_task").length,
    expectedFor(mineAll).filter((key) => key.includes(":task:")).length,
  );
  assert.equal(
    list.filter((t) => t.kind === "document").length,
    expectedFor(mineAll).filter((key) => key.includes(":doc:")).length,
  );
  assert.deepEqual(
    [...new Set(list.map((t) => t.reviewNo))].sort(),
    ["990001", "990003", "990005", "990007"],
    "every one of the reviewer's cases is on the list",
  );
  assert.ok(list.every((t) => mine.has(t.caseId)));
  assert.ok(
    list.every((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.due)),
    "each item has a due date",
  );
  assert.ok(
    list.every((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.caseDue)),
    "case deadlines remain distinct from task deadlines",
  );
  assert.deepEqual(
    list.map((t) => t.due),
    list
      .map((t) => t.due)
      .slice()
      .sort(),
    "the list runs from the earliest date",
  );
  assert.equal(
    new Set(list.map((t) => t.key)).size,
    expectedFor(mineAll).length,
    "each row has its own key",
  );
  // The other reviewer sees their own records and none of these.
  const theirs = await tasks.mine(other);
  const theirsAll = await q<{ id: string; review_no: string; data: string }>(
    w.db,
    "SELECT id, review_no, data FROM cases WHERE reviewer_id=$1 ORDER BY review_no",
    [other.id],
  );
  assert.deepEqual(
    theirs.map((t) => t.key).sort(),
    expectedFor(theirsAll).sort(),
  );
  assert.equal(theirs.filter((t) => mine.has(t.caseId)).length, 0);
});
