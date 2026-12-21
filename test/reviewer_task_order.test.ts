// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks task-first prioritization and links using synthetic summaries.
 * @module reviewer_task_order.test
 * @remarks
 * Data handled: fabricated records only.
 * Access: no database or authentication changes.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  groupReviewerTasks,
  prioritizeReviewerTasks,
  reviewerTaskAction,
  type ReviewerTask,
} from "../portal/lib/reviewer_tasks.js";

const task = (overrides: Partial<ReviewerTask>): ReviewerTask => ({
  key: "a:task:interview",
  caseId: "a",
  reviewNo: "100",
  head: "Synthetic household",
  kind: "review_task",
  label: "Interview",
  status: "Open",
  due: "2026-11-20",
  caseDue: "2026-11-30",
  dueFrom: "task",
  ...overrides,
});

test("an earlier task outranks a different case with an earlier case deadline", () => {
  const later = task({
    key: "b:doc:income",
    caseId: "b",
    reviewNo: "101",
    kind: "document",
    due: "2026-11-15",
    caseDue: "2026-11-15",
    dueFrom: "case",
  });
  const urgent = task({ due: "2026-11-10" });
  const input = [later, task({ key: "a:task:other" }), urgent];
  const original = [...input];
  assert.equal(prioritizeReviewerTasks(input)[0], urgent);
  const groups = groupReviewerTasks(input);
  assert.deepEqual(
    groups.map((g) => g.first.caseId),
    ["a", "b"],
  );
  assert.equal(groups[0].caseDue, "2026-11-30");
  assert.equal(groups[0].nextDue, "2026-11-10");
  assert.equal(groups[0].ts.length, 2);
  assert.deepEqual(input, original, "ordering never mutates API state");
  assert.deepEqual(groupReviewerTasks([]), []);
});

test("task links open the existing section with safe URL encoding", () => {
  assert.equal(reviewerTaskAction(task({})).to, "/case/a?tab=field");
  assert.equal(
    reviewerTaskAction(task({ kind: "document" })).to,
    "/case/a?tab=field",
  );
  assert.equal(
    reviewerTaskAction(task({ kind: "decision" })).to,
    "/case/a?tab=overview",
  );
  assert.equal(
    reviewerTaskAction(task({ caseId: "a/b?tab=docs" })).to,
    "/case/a%2Fb%3Ftab%3Ddocs?tab=field",
  );
});
