// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The label in front of each line of a case's step list: "Done:" or "To do:" for a task, and none for a note that says what happens next.
 * @module lib/gate_items
 * @remarks
 * Data handled: none - words only.
 * Access: none - display text.
 */

/** One line of the step list the server builds for a case (CaseService.gate). */
export interface GateItem {
  ok: boolean;
  text: string;
  /** True for a line that says what happens next. It is not a task. */
  note?: boolean;
}

/** "Done: " or "To do: " for a task. A note is information, not a task, so it gets no label. */
export function gateItemLabel(i: GateItem): string {
  if (i.note) return "";
  return i.ok ? "Done: " : "To do: ";
}

/** True when a line is a task that is still open. A note is never open. */
export function isOpenTask(i: GateItem): boolean {
  return !i.ok && !i.note;
}
