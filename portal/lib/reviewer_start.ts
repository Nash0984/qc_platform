// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Picks and orders the QC reviewer's own open cases for the start page: assigned to this person, not yet cleared, earliest due date first, a returned flag, and the first ten. Also the helpers both start pages share: the earliest-due sort, the "more cases not shown" line and the case line.
 * @module lib/reviewer_start
 * @remarks
 * Data handled: case ids, review numbers, stage numbers, due dates, reviewer ids and a supervisor's return comment, as already sent to the signed-in reviewer. Nothing is stored.
 * Access: none - pure computation. The server already limits GET /api/cases to cases the person may read; this code only narrows and sorts that list.
 */

/** The case fields the reviewer start page reads. */
export interface StartCase {
  id: string;
  stage: number;
  due: string;
  reviewerId?: string;
  returnComment?: string | null;
}

/** How many cases the start page lists before it links to the full list. */
export const START_CASE_LIMIT = 10;

/** True when a supervisor returned the case and the comment is still set. */
export function isReturned(c: Pick<StartCase, "returnComment">): boolean {
  return !!c.returnComment?.trim();
}

/** The person's own open cases, earliest due date first. Ties keep the server order. */
export function myOpenCases<T extends StartCase>(
  cases: readonly T[],
  reviewerId: string | undefined,
  clearedStage: number,
): T[] {
  if (!reviewerId) return [];
  return cases
    .filter((c) => c.reviewerId === reviewerId && c.stage < clearedStage)
    .sort(byDue);
}

const byDue = (a: { due?: string }, b: { due?: string }): number =>
  a.due === b.due ? 0 : !a.due ? 1 : !b.due ? -1 : a.due.localeCompare(b.due);

/** A copy of the list with the earliest due date first. A row with no due date goes last. Equal dates keep the server order. */
export function earliestFirst<T extends { due?: string }>(
  rows: readonly T[],
): T[] {
  return [...rows].sort(byDue);
}

/** "3 more cases not shown", or "1 more case not shown". */
export function moreNotShown(more: number): string {
  return `${more} more ${more === 1 ? "case" : "cases"} not shown`;
}

/**
 * The small line under a case's head name: review number, stage and due date.
 * A case with no reviewer leaves the stage out, because its stage name ("Assigned" in some agencies) reads as if someone had it.
 */
export function caseLine(
  c: {
    reviewNo: string;
    stageName: string;
    due: string;
    reviewerId?: string | null;
  },
  fmtD: (iso: string) => string,
): string {
  return [c.reviewNo, c.reviewerId ? c.stageName : null, `due ${fmtD(c.due)}`]
    .filter(Boolean)
    .join(" · ");
}

/** The first `limit` cases and how many more there are. */
export function firstCases<T>(
  cases: readonly T[],
  limit = START_CASE_LIMIT,
): { shown: T[]; more: number } {
  return {
    shown: cases.slice(0, limit),
    more: Math.max(0, cases.length - limit),
  };
}
