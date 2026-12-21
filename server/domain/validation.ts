// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks a free-text reason or decision note: trims it, keeps the first 2,000 characters, and rejects it with a reason_required error when it is shorter than the minimum.
 * @module domain/validation
 * @remarks
 * Data handled: the reason or note a staff member types for a settings or field mapping decision; it is returned, not stored here.
 * Access: none - pure function; the callers check permissions.
 */
import { DomainError } from "./errors.js";

export const validateText = (s: unknown, min: number, msg: string) => {
  const t = String(s ?? "")
    .trim()
    .slice(0, 2000);
  if (t.length < min) throw new DomainError("reason_required", msg, 400);
  return t;
};
