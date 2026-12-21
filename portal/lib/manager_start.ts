// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Sorts the QC supervisor's unit cases for the start page: cases still in the reviewer's hands in three groups (unassigned, assigned, returned), earliest due date first, a short list per group, and the "more cases not shown" line.
 * @module lib/manager_start
 * @remarks
 * Data handled: case ids, review numbers, stage numbers, due dates, reviewer ids and a supervisor's return comment, as already sent to the signed-in supervisor. Nothing is stored.
 * Access: none - pure computation. The server already limits GET /api/cases to the supervisor's unit and the pool of cases with no reviewer, which all supervisors share (server/policy/permissions.ts, unitOrOwnRead); this code only groups and sorts that list. The case summary has no unit field, so this code cannot and does not filter by unit.
 */
import { earliestFirst, isReturned } from "./reviewer_start.js";

/** The case fields the manager start page reads. The portal's `Case` fits this. */
export interface UnitCase {
  id: string;
  stage: number;
  due: string;
  reviewerId?: string | null;
  returnComment?: string | null;
}

/** The stage numbers that split a case's life, from the server's named milestones. */
export interface UnitMarks {
  /** First stage of supervisory review. A case here waits for the supervisor. */
  supervisory_review: number;
  /** First stage that counts as cleared. */
  cleared: number;
}

/** How many cases each group lists before it says how many more there are. */
export const UNIT_GROUP_LIMIT = 5;

export interface UnitWork<T> {
  /** Cases in the unit's pool with no reviewer yet. */
  unassigned: T[];
  /** Cases a reviewer is working, not returned. */
  assigned: T[];
  /** Cases a supervisor returned and the reviewer has not sent back. */
  returned: T[];
  /** Every case not yet cleared: the three groups plus `atReview`. */
  open: T[];
  /** Open cases at supervisory review or later. They are in no group; the review queue lists them. */
  atReview: T[];
}

/**
 * Groups the unit's cases. A case with no reviewer is unassigned, whatever its comment says, because it needs a reviewer first.
 * A case with a reviewer and a return comment is returned. Any other case before supervisory review is assigned.
 * A case at supervisory review or later is in `open` (until it is cleared) and in no group: the review queue shows it.
 * Each list is earliest due date first; equal dates keep the server order. The input is not changed.
 */
export function groupUnitWork<T extends UnitCase>(
  cases: readonly T[],
  marks: UnitMarks,
): UnitWork<T> {
  const open = earliestFirst(cases.filter((c) => c.stage < marks.cleared));
  const work = open.filter((c) => c.stage < marks.supervisory_review);
  return {
    unassigned: work.filter((c) => !c.reviewerId),
    assigned: work.filter((c) => !!c.reviewerId && !isReturned(c)),
    returned: work.filter((c) => !!c.reviewerId && isReturned(c)),
    open,
    atReview: open.filter((c) => c.stage >= marks.supervisory_review),
  };
}
