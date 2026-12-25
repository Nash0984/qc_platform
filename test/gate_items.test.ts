// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the label in front of each line of a case's step list: "Done:" and "To do:" for tasks, no label for a note, and a note is never an open task.
 * @module gate_items.test
 * @remarks
 * Data handled: none - words only.
 * Access: none - pure computation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  gateItemDestination,
  gateItemLabel,
  isOpenTask,
} from "../portal/lib/gate_items.js";

test("a task is labelled Done or To do, and only an unfinished task is open", () => {
  const done = { ok: true, text: "Case is assigned to a reviewer" };
  const todo = { ok: false, text: "Case is assigned to a reviewer" };
  assert.equal(gateItemLabel(done), "Done: ");
  assert.equal(gateItemLabel(todo), "To do: ");
  assert.equal(isOpenTask(done), false);
  assert.equal(isOpenTask(todo), true);
});

test("a note has no label and is never open, whatever its ok value", () => {
  for (const ok of [true, false]) {
    const note = { ok, note: true, text: "Cleared. Next, a director acts." };
    assert.equal(gateItemLabel(note), "");
    assert.equal(isOpenTask(note), false);
  }
});

test("each open step leads to the tab that holds its field", () => {
  const tab = (text: string) => gateItemDestination({ ok: false, text })?.tab;
  // The SAVE facts are fields on the Computation tab, though the step says "exclusion".
  assert.equal(
    tab(
      "The SAVE facts do not meet 7 CFR 275.13(c)(2). Or remove the SAVE exclusion, so the action is judged on items L and M",
    ),
    "comp",
  );
  assert.equal(
    tab(
      "Enter or confirm each QC figure on the Computation tab. Still the agency figure: household members",
    ),
    "comp",
  );
  assert.equal(
    tab(
      "Finding 1: the facts do not meet the exclusion in 7 CFR 275.12(d)(2). Fix the facts if they are wrong, or remove the exclusion",
    ),
    "findings",
  );
  assert.equal(
    tab(
      "Mark each verification item Filed or Requested: 2 still marked Missing",
    ),
    "field",
  );
  assert.equal(gateItemDestination({ ok: true, text: "SAVE facts" }), null);
});
