// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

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
  /** For a document: the date on the latest request letter printed for the case, if any. */
  letterOn?: string | null;
}

/** The cases that miss the same document as `task` and have no request letter yet, most urgent first. Empty when `task` is not such a document. */
export function sameDocument(
  task: ReviewerTask,
  tasks: readonly ReviewerTask[],
): string[] {
  const asks = (t: ReviewerTask) =>
    t.kind === "document" && t.status === "Missing" && !t.letterOn;
  if (!asks(task)) return [];
  return [
    ...new Set(
      prioritizeReviewerTasks(tasks)
        .filter((t) => asks(t) && t.label === task.label)
        .map((t) => t.caseId),
    ),
  ];
}

/** What a case needs next, in a few words: its most urgent task and how many more there are. Null when the case has no task. */
export function caseNeed(
  caseId: string,
  tasks: readonly ReviewerTask[],
): string | null {
  const mine = prioritizeReviewerTasks(tasks).filter(
    (t) => t.caseId === caseId,
  );
  if (!mine.length) return null;
  const [first] = mine;
  const what =
    first.kind !== "document"
      ? first.label
      : first.status === "Missing" && !first.letterOn
        ? `Needs document: ${first.label}`
        : `Waiting for document: ${first.label}`;
  return mine.length > 1 ? `${what}, and ${mine.length - 1} more` : what;
}

/** Never change the caller's list; ties remain deterministic. */
export const prioritizeReviewerTasks = (tasks: readonly ReviewerTask[]) =>
  tasks.toSorted(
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
