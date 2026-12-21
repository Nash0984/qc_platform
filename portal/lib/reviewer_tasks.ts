// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shared reviewer work ordering and case-section links.
 * @module lib/reviewer_tasks
 * @remarks
 * Data handled: assigned-case task summaries in memory only.
 * Access: the server scopes the task list to the signed-in reviewer.
 */
export interface ReviewerTask {
  key: string;
  caseId: string;
  reviewNo: string;
  head: string;
  kind: "review_task" | "document" | "decision";
  label: string;
  status: string;
  due: string;
  caseDue: string;
  dueFrom: "task" | "case";
}

/** Never change the caller's list; ties remain deterministic. */
export const prioritizeReviewerTasks = (tasks: readonly ReviewerTask[]) =>
  [...tasks].sort(
    (a, b) =>
      a.due.localeCompare(b.due) ||
      a.reviewNo.localeCompare(b.reviewNo) ||
      a.key.localeCompare(b.key),
  );

/** Group by case without letting its later deadline hide an earlier task. */
export function groupReviewerTasks(tasks: readonly ReviewerTask[]) {
  const groups = new Map<string, ReviewerTask[]>();
  for (const t of prioritizeReviewerTasks(tasks)) {
    const group = groups.get(t.caseId) ?? [];
    group.push(t);
    groups.set(t.caseId, group);
  }
  return [...groups.values()].map((ts) => ({
    ts,
    first: ts[0],
    caseDue: ts[0].caseDue,
    nextDue: ts[0].due,
  }));
}

/** Existing case tabs, not a second task or decision system. */
export function reviewerTaskAction(task: ReviewerTask) {
  const path = `/case/${encodeURIComponent(task.caseId)}`;
  if (task.kind === "review_task")
    return { to: `${path}?tab=field`, label: "Open field investigation" };
  if (task.kind === "document")
    return { to: `${path}?tab=field`, label: "Open verification checklist" };
  return { to: `${path}?tab=overview`, label: "Review the case suggestion" };
}
