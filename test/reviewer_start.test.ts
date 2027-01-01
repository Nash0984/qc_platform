// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Checks the reviewer start page helpers: own open cases only, earliest due date first, returned flag, days left and the first ten.
 * @module reviewer_start.test
 * @remarks Data handled: invented case ids, dates and comments only.
 * Access: pure computation test; no database or user records.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  START_CASE_LIMIT,
  firstCases,
  isReturned,
  myOpenCases,
  type StartCase,
} from "../portal/lib/reviewer_start.js";
import {
  nextStep,
  type NextStepCase,
  type NextStepEnv,
} from "../portal/lib/next_step.js";
import {
  caseNeed,
  sameDocument,
  type ReviewerTask,
} from "../portal/lib/reviewer_tasks.js";

const CLEARED = 5;
const make = (
  id: string,
  due: string,
  extra: Partial<StartCase> = {},
): StartCase => ({ id, stage: 2, due, reviewerId: "me", ...extra });

test("own open cases only, earliest due date first", () => {
  const list = myOpenCases(
    [
      make("late", "2026-03-10"),
      make("cleared", "2026-01-01", { stage: CLEARED }),
      make("other", "2026-01-02", { reviewerId: "someone" }),
      make("unassigned", "2026-01-03", { reviewerId: undefined }),
      make("soon", "2026-02-01"),
    ],
    "me",
    CLEARED,
  );
  assert.deepEqual(
    list.map((c) => c.id),
    ["soon", "late"],
  );
});

test("no signed-in id gives no cases", () => {
  assert.deepEqual(
    myOpenCases([make("a", "2026-01-01")], undefined, CLEARED),
    [],
  );
});

test("sorting does not change the input list", () => {
  const input = [make("b", "2026-02-02"), make("a", "2026-01-01")];
  myOpenCases(input, "me", CLEARED);
  assert.deepEqual(
    input.map((c) => c.id),
    ["b", "a"],
  );
});

test("a case is returned only with a comment that has text", () => {
  assert.equal(isReturned({ returnComment: "Fix the income line." }), true);
  assert.equal(isReturned({ returnComment: "" }), false);
  assert.equal(isReturned({ returnComment: "   " }), false);
  assert.equal(isReturned({ returnComment: null }), false);
  assert.equal(isReturned({}), false);
});

test("the first ten are shown and the rest are counted", () => {
  const twelve = Array.from({ length: 12 }, (_, i) => i);
  const { shown, more } = firstCases(twelve);
  assert.equal(START_CASE_LIMIT, 10);
  assert.equal(shown.length, 10);
  assert.equal(more, 2);
  assert.deepEqual(firstCases([1, 2, 3]), { shown: [1, 2, 3], more: 0 });
  assert.deepEqual(firstCases([]), { shown: [], more: 0 });
});

const env: NextStepEnv = {
  userId: "me",
  clearedStage: CLEARED,
  has: (p) => ["case:work:assigned", "case:read:assigned"].includes(p),
  fmtD: (iso) => iso,
  daysLeft: (iso) => daysUntil(iso, "2026-11-30"),
  dueSoonDays: 14,
  dispositionDays: 115,
  soloApproval: false,
  isQaLead: false,
  reviewStage: "supervisory review",
  uploadFile: "Federal upload file",
  plural: (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`,
};
const daysUntil = (due: string, today: string): number =>
  Math.round(
    (+new Date(`${due}T00:00:00Z`) - +new Date(`${today}T00:00:00Z`)) / 864e5,
  );
const open = (id: string, due: string, extra: Record<string, unknown> = {}) =>
  ({
    id,
    head: `Head ${id}`,
    reviewNo: `R-${id}`,
    office: "Test",
    stage: 2,
    stageName: "Review",
    due,
    reviewerId: "me",
    ...extra,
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

test("next step ignores a case returned to another reviewer", () => {
  const step = nextStep(
    {
      ...base,
      open: [
        open("theirs", "2099-01-01", {
          reviewerId: "someone",
          returnComment: "Fix the wages.",
        }),
        open("mine", "2099-02-01"),
      ],
    },
    env,
  );
  assert.equal(step?.text, "Continue Head mine");
});

test("next step does not treat a blank return comment as returned", () => {
  const step = nextStep(
    {
      ...base,
      open: [
        open("blank", "2099-01-01", { returnComment: "   " }),
        open("later", "2099-02-01"),
      ],
    },
    env,
  );
  assert.equal(step?.text, "Continue Head blank");
  const returned = nextStep(
    {
      ...base,
      open: [
        open("first", "2099-01-01"),
        open("back", "2099-02-01", { returnComment: "Add the stub." }),
      ],
    },
    env,
  );
  assert.equal(returned?.text, "A supervisor returned Head back to you");
});

test("the quality assurance lead next step follows the agency function, not permission alone", () => {
  const noWork = {
    open: [],
    work: [],
    roleRequests: 0,
    isOwner: false,
    waiting: 0,
    canRules: false,
    canCases: false,
    ruleChanges: 0,
  };
  const qaPermissionOnly = {
    ...env,
    has: (permission: string) =>
      permission === "sample:manage" || env.has(permission),
  };
  assert.equal(nextStep(noWork, qaPermissionOnly), null);
  const assignedLead = nextStep(noWork, {
    ...qaPermissionOnly,
    isQaLead: true,
  });
  assert.equal(assignedLead?.label, "Open QA reviews");
  assert.equal(assignedLead?.to, "/qa-reviews");
});

const docTask = (
  caseId: string,
  extra: Partial<ReviewerTask> = {},
): ReviewerTask => ({
  key: `${caseId}:doc:${extra.label ?? "150"}`,
  caseId,
  reviewNo: `R-${caseId}`,
  head: `Head ${caseId}`,
  kind: "document",
  label: "Household composition",
  status: "Missing",
  due: "2026-03-01",
  caseDue: "2026-03-01",
  dueFrom: "case",
  letterOn: null,
  ...extra,
});

test("cases that miss the same document are found once each; a printed letter, another document or a requested one does not count", () => {
  const first = docTask("a");
  const tasks = [
    first,
    docTask("b"),
    docTask("b", { key: "again" }),
    docTask("c", { letterOn: "2026-02-01" }),
    docTask("d", { label: "Shelter verification" }),
    docTask("e", { status: "Requested" }),
  ];
  assert.deepEqual(sameDocument(first, tasks), ["a", "b"]);
  assert.deepEqual(sameDocument(tasks[3], tasks), []);
  assert.deepEqual(
    sameDocument(docTask("x", { kind: "review_task" }), tasks),
    [],
  );
});

test("the next step offers all the letters together, only to a person who may send letters", () => {
  const data = {
    open: [],
    work: [docTask("a"), docTask("b")],
    roleRequests: 0,
    isOwner: false,
    waiting: 0,
    canRules: false,
    canCases: true,
    ruleChanges: 0,
  };
  const envWith = (...held: string[]): NextStepEnv => ({
    userId: "me",
    clearedStage: CLEARED,
    has: (p) => held.includes(p),
    fmtD: (iso) => iso,
    daysLeft: () => 20,
    dueSoonDays: 14,
    dispositionDays: 115,
    soloApproval: false,
    isQaLead: false,
    reviewStage: "supervisory review",
    uploadFile: "Federal upload file",
    plural: (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`,
  });
  const both = nextStep(data, envWith("case:work:assigned", "letter:send"));
  assert.equal(both?.label, "Write 2 letters");
  assert.equal(both?.to, "/letters?letter=verification_request&cases=a,b");
  assert.equal(
    nextStep(data, envWith("case:work:assigned"))?.label,
    "Open verification checklist",
  );
  assert.equal(
    nextStep(
      { ...data, work: [docTask("a")] },
      envWith("case:work:assigned", "letter:send"),
    )?.label,
    "Open verification checklist",
    "one letter is not a batch",
  );
});

test("a case says what it needs next and how many more tasks it has", () => {
  const tasks = [
    docTask("a"),
    docTask("a", { key: "z", label: "Shelter verification" }),
    docTask("b", { letterOn: "2026-02-01" }),
    docTask("c", { kind: "review_task", label: "Call the household" }),
  ];
  assert.equal(
    caseNeed("a", tasks),
    "Needs document: Household composition, and 1 more",
  );
  assert.equal(
    caseNeed("b", tasks),
    "Waiting for document: Household composition",
  );
  assert.equal(caseNeed("c", tasks), "Call the household");
  assert.equal(caseNeed("none", tasks), null);
});
