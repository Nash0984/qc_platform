// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the manager start page helpers: the unit's open cases in three groups (unassigned, assigned, returned), earliest due date first, cleared and review-stage cases left out, the short list with its "more cases not shown" line, and the next step for cases with no reviewer.
 * @module manager_start.test
 * @remarks Data handled: invented case ids, dates and comments only.
 * Access: pure computation test; no database or user records.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  UNIT_GROUP_LIMIT,
  groupUnitWork,
  type UnitCase,
  type UnitMarks,
} from "../portal/lib/manager_start.js";
import {
  caseLine,
  earliestFirst,
  firstCases,
  moreNotShown,
} from "../portal/lib/reviewer_start.js";
import {
  nextStep,
  type NextStepCase,
  type NextStepEnv,
} from "../portal/lib/next_step.js";

// Stage numbers that differ from the portal's fallback (4 and 5), so a hard-coded number fails.
const MARKS: UnitMarks = { supervisory_review: 3, cleared: 6 };
const make = (
  id: string,
  due: string,
  extra: Partial<UnitCase> = {},
): UnitCase => ({ id, stage: 1, due, reviewerId: "rev", ...extra });
const ids = (list: readonly { id: string }[]) => list.map((c) => c.id);

test("cases fall into unassigned, assigned and returned, earliest due date first", () => {
  const work = groupUnitWork(
    [
      make("assigned-late", "2026-03-10"),
      make("assigned-soon", "2026-02-01"),
      make("free-late", "2026-03-05", { reviewerId: undefined }),
      make("free-soon", "2026-01-05", { reviewerId: null }),
      make("back-late", "2026-04-01", { returnComment: "Add the wage stub." }),
      make("back-soon", "2026-02-20", { returnComment: "Fix shelter costs." }),
    ],
    MARKS,
  );
  assert.deepEqual(ids(work.unassigned), ["free-soon", "free-late"]);
  assert.deepEqual(ids(work.assigned), ["assigned-soon", "assigned-late"]);
  assert.deepEqual(ids(work.returned), ["back-soon", "back-late"]);
  assert.equal(work.open.length, 6);
});

test("a case is in one group only; a case with no reviewer is unassigned even with a comment", () => {
  const work = groupUnitWork(
    [
      make("free-with-comment", "2026-01-01", {
        reviewerId: undefined,
        returnComment: "Redo the income.",
      }),
      make("blank-comment", "2026-01-02", { returnComment: "   " }),
    ],
    MARKS,
  );
  assert.deepEqual(ids(work.unassigned), ["free-with-comment"]);
  assert.deepEqual(ids(work.assigned), ["blank-comment"]);
  assert.deepEqual(work.returned, []);
});

test("cleared cases are left out and review-stage cases are open but in no group", () => {
  const work = groupUnitWork(
    [
      make("working", "2026-05-01", { stage: MARKS.supervisory_review - 1 }),
      make("waiting", "2026-01-01", { stage: MARKS.supervisory_review }),
      make("later-open", "2026-01-02", { stage: MARKS.cleared - 1 }),
      make("cleared", "2026-01-03", { stage: MARKS.cleared }),
      make("released", "2026-01-04", { stage: MARKS.cleared + 1 }),
    ],
    MARKS,
  );
  assert.deepEqual(ids(work.assigned), ["working"]);
  assert.deepEqual(ids(work.open), ["waiting", "later-open", "working"]);
  assert.deepEqual(work.unassigned, []);
  assert.deepEqual(work.returned, []);
});

test("equal due dates keep the server order and the input list is not changed", () => {
  const input = [
    make("b", "2026-02-02"),
    make("a", "2026-01-01"),
    make("c", "2026-02-02"),
  ];
  const work = groupUnitWork(input, MARKS);
  assert.deepEqual(ids(work.assigned), ["a", "b", "c"]);
  assert.deepEqual(ids(input), ["b", "a", "c"]);
});

test("no cases gives empty groups", () => {
  assert.deepEqual(groupUnitWork([], MARKS), {
    unassigned: [],
    assigned: [],
    returned: [],
    open: [],
    atReview: [],
  });
});

test("the open count is the three groups plus the cases at review", () => {
  const work = groupUnitWork(
    [
      make("free", "2026-01-01", { reviewerId: null }),
      make("mine", "2026-01-02"),
      make("back", "2026-01-03", { returnComment: "Fix it." }),
      make("review-1", "2026-01-04", { stage: MARKS.supervisory_review }),
      make("review-2", "2026-01-05", { stage: MARKS.cleared - 1 }),
      make("cleared", "2026-01-06", { stage: MARKS.cleared }),
    ],
    MARKS,
  );
  assert.deepEqual(ids(work.atReview), ["review-1", "review-2"]);
  assert.equal(
    work.unassigned.length +
      work.assigned.length +
      work.returned.length +
      work.atReview.length,
    work.open.length,
  );
  assert.equal(work.open.length, 5);
});

test("the case line leaves the stage out when no reviewer has the case", () => {
  const c = { reviewNo: "990001", stageName: "Assigned", due: "2026-03-01" };
  assert.equal(
    caseLine({ ...c, reviewerId: "rev" }, (iso) => iso),
    "990001 · Assigned · due 2026-03-01",
  );
  for (const reviewerId of [undefined, null, ""])
    assert.equal(
      caseLine({ ...c, reviewerId }, (iso) => iso),
      "990001 · due 2026-03-01",
    );
});

test("a group lists the first five and counts the rest", () => {
  const seven = Array.from({ length: 7 }, (_, i) =>
    make(`c${i}`, "2026-01-01"),
  );
  const { shown, more } = firstCases(seven, UNIT_GROUP_LIMIT);
  assert.equal(UNIT_GROUP_LIMIT, 5);
  assert.equal(shown.length, 5);
  assert.equal(more, 2);
  assert.equal(moreNotShown(more), "2 more cases not shown");
  assert.equal(moreNotShown(1), "1 more case not shown");
  assert.deepEqual(firstCases(seven.slice(0, 5), UNIT_GROUP_LIMIT).more, 0);
});

test("review tasks sort earliest due date first and a task with no date goes last", () => {
  const rows = [
    { id: "none" },
    { id: "late", due: "2026-03-01" },
    { id: "soon", due: "2026-01-15" },
    { id: "tie", due: "2026-03-01" },
  ];
  assert.deepEqual(ids(earliestFirst(rows)), ["soon", "late", "tie", "none"]);
  assert.deepEqual(ids(rows), ["none", "late", "soon", "tie"]);
});

const daysUntil = (due: string, today: string): number =>
  Math.round(
    (+new Date(`${due}T00:00:00Z`) - +new Date(`${today}T00:00:00Z`)) / 864e5,
  );
const env = (permissions: string[]): NextStepEnv => ({
  userId: "boss",
  clearedStage: MARKS.cleared,
  has: (p) => permissions.includes(p),
  fmtD: (iso) => iso,
  daysLeft: (iso) => daysUntil(iso, "2026-11-30"),
  dueSoonDays: 14,
  dispositionDays: 115,
  soloApproval: false,
  isQaLead: false,
  reviewStage: "supervisory review",
  uploadFile: "Federal upload file",
  plural: (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`,
});
const unitCase = (id: string, due: string) =>
  ({
    id,
    head: `Head ${id}`,
    reviewNo: `R-${id}`,
    stage: 1,
    stageName: "Field investigation",
    due,
    reviewerId: "rev",
  }) as NextStepCase;
const base = {
  work: [],
  roleRequests: 0,
  isOwner: false,
  waiting: 0,
  canRules: false,
  canCases: true,
  ruleChanges: 0,
};

test("next step asks a supervisor to assign cases with no reviewer", () => {
  const manager = env(["case:assign", "case:clear"]);
  const step = nextStep(
    { ...base, open: [unitCase("a", "2099-01-01")], unassigned: 3 },
    manager,
  );
  assert.equal(step?.text, "3 cases have no reviewer");
  assert.equal(step?.to, "/cases");
  assert.equal(
    nextStep({ ...base, open: [], unassigned: 1 }, manager)?.text,
    "1 case has no reviewer",
  );
});

test("next step puts supervisory review first and late cases after unassigned cases", () => {
  const manager = env(["case:assign", "case:clear"]);
  const open = [unitCase("late", "2020-01-01")];
  assert.equal(
    nextStep({ ...base, open, unassigned: 2, waiting: 4 }, manager)?.to,
    "/review",
  );
  assert.equal(
    nextStep({ ...base, open, unassigned: 2 }, manager)?.to,
    "/cases",
  );
  assert.equal(
    nextStep({ ...base, open, unassigned: 0 }, manager)?.to,
    "/timeliness",
  );
});

test("next step ignores unassigned cases without case:assign or when the page does not pass them", () => {
  const open = [unitCase("late", "2020-01-01")];
  assert.equal(
    nextStep({ ...base, open, unassigned: 2 }, env([]))?.to,
    "/timeliness",
  );
  assert.equal(
    nextStep({ ...base, open }, env(["case:assign"]))?.to,
    "/timeliness",
  );
});
