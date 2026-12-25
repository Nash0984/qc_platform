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

export type CaseTabKey =
  "overview" | "field" | "comp" | "findings" | "narr" | "docs" | "record";

export interface GateDestination {
  tab: CaseTabKey;
  label: string;
}

/** Maps an open step-list item to the Case tab where the reviewer resolves it. */
export function gateItemDestination(i: GateItem): GateDestination | null {
  if (!isOpenTask(i)) return null;
  const t = i.text.toLowerCase();
  // These name Computation tab fields and can also hold words the later checks look for: SAVE steps say
  // "exclusion", and the list of unconfirmed QC figures can name household members. SAVE is the
  // immigration status check, matched in capitals so "save" as a verb does not count.
  if (i.text.includes("SAVE facts") || t.includes("qc figure"))
    return { tab: "comp", label: "Open Computation" };
  if (
    t.includes("certification") ||
    t.includes("interview") ||
    t.includes("contact log") ||
    t.includes("field investigation")
  )
    return { tab: "field", label: "Open Field investigation" };
  if (
    t.includes("narrative") ||
    t.includes("worksheet narrative") ||
    t.includes("case narrative")
  )
    return { tab: "narr", label: "Open Narrative" };
  if (
    t.includes("finding") ||
    t.includes("exclusion") ||
    t.includes("schedule") ||
    t.includes("item 11") ||
    t.includes("household member")
  )
    return { tab: "findings", label: "Open Findings" };
  if (
    t.includes("computation") ||
    t.includes("allotment") ||
    t.includes("comparison ii") ||
    t.includes("initial month") ||
    t.includes("application day") ||
    t.includes("disposition") ||
    t.includes("fns-245") ||
    t.includes("not complete")
  )
    return { tab: "comp", label: "Open Computation" };
  if (
    t.includes("document") ||
    t.includes("verification item") ||
    t.includes("income")
  )
    return { tab: "docs", label: "Open Documents" };
  return null;
}
