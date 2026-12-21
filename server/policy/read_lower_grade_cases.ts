// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file DQ-1: a reviewer of one grade reads the cases of reviewers of a lower grade in the same supervisor's unit, read only.
 * @module policy/read_lower_grade_cases
 * @see DQ-1 (Delaware Q&A); docs/ROLE_MODEL.md
 * @remarks
 * Data handled: user ids, grades and supervisor ids only; no client data.
 * Access: none - a pure check that `Policy.canReadCase` calls for `case:read:grade`.
 */
import type { AgencyConfig } from "../config.js";

/** The permission that turns grade reads on for a reviewer role. */
export const GRADE_READ = "case:read:grade";

/** The reader's side of a grade read. */
export interface GradeReader {
  id: string;
  grade?: string | null;
  supervisorId?: string | null;
}
/** The case's side: who reviews it, their grade and their supervisor. */
export interface GradeCase {
  reviewer_id: string | null;
  reviewer_grade?: string | null;
  reviewer_supervisor_id?: string | null;
}

/**
 * True when the reader's grade reads the case reviewer's grade (`gradeReads`) and both report to the same supervisor.
 * An unassigned case, the reader's own case, and a reader or reviewer with no grade or no supervisor never match.
 */
export function readsByGrade(
  cfg: Pick<AgencyConfig, "gradeReads">,
  p: GradeReader,
  c: GradeCase,
): boolean {
  if (!p.grade || !p.supervisorId) return false;
  if (!c.reviewer_id || c.reviewer_id === p.id || !c.reviewer_grade)
    return false;
  if (c.reviewer_supervisor_id !== p.supervisorId) return false;
  return (cfg.gradeReads[p.grade] ?? []).includes(c.reviewer_grade);
}
