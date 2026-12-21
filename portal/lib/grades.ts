// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows a reviewer grade in full words, for State titles written as initials (Delaware's PCS I and PCS II).
 * @module lib/grades
 * @remarks
 * Data handled: none - grade names only.
 * Access: none - pure computation.
 */

/** "PCS II" becomes "Program Compliance Specialist (PCS) II". Other grades are shown as the State wrote them. */
export const gradeWords = (g: string) =>
  g.replace(/^PCS\b/, "Program Compliance Specialist (PCS)");
