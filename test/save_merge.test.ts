// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the three-way save merge a case page uses: changes to different fields both survive, the same field changed two ways is refused, and findings added or removed on one side survive the other side's edit.
 * @module save_merge.test
 * @remarks
 * Data handled: synthetic field values only; no personal data.
 * Access: none - pure computation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { merge3 } from "../portal/lib/save_merge.js";

/** Expected values are worked by hand from base, mine and theirs; they are not copied from merge3's output. */

test("both sides change different fields: each change is kept", () => {
  const base = { narrE: "old", compReviewed: false, sqCopied: [] };
  const mine = { narrE: "new narrative", compReviewed: false, sqCopied: [] };
  const theirs = { narrE: "old", compReviewed: true, sqCopied: [] };
  assert.deepEqual(merge3(base, mine, theirs), {
    value: { narrE: "new narrative", compReviewed: true, sqCopied: [] },
  });
});

test("the same field changed two different ways is refused, so the page does not overwrite the newer save", () => {
  const base = { narrF: "a" };
  assert.equal(merge3(base, { narrF: "b" }, { narrF: "c" }), null);
});

test("the same field changed to the same value on both sides is kept once", () => {
  const base = { narrF: "a" };
  assert.deepEqual(merge3(base, { narrF: "b" }, { narrF: "b" }), {
    value: { narrF: "b" },
  });
});

test("a side that changed nothing takes the other side's record", () => {
  const base = { narrF: "a", compReviewed: false };
  assert.deepEqual(merge3(base, base, { narrF: "a", compReviewed: true }), {
    value: { narrF: "a", compReviewed: true },
  });
  assert.deepEqual(merge3(base, { narrF: "z", compReviewed: false }, base), {
    value: { narrF: "z", compReviewed: false },
  });
});

test("findings added on this side survive a finding added on the other side, when the other side only appended", () => {
  const f1 = { elem: 150, amount: 10 };
  const f2 = { elem: 311, amount: 20 };
  const f3 = { elem: 363, amount: 30 };
  // Mine appends f2; theirs appends f3. Both additions are kept, in the order theirs then mine.
  assert.deepEqual(merge3([f1], [f1, f2], [f1, f3]), { value: [f1, f3, f2] });
});

test("a finding removed on this side is removed from the newer record, and the other side's added finding is kept", () => {
  const f1 = { elem: 150, amount: 10 };
  const f2 = { elem: 311, amount: 20 };
  const f3 = { elem: 363, amount: 30 };
  // Mine removes f2; theirs adds f3. f2 goes, f3 stays.
  assert.deepEqual(merge3([f1, f2], [f1], [f1, f2, f3]), { value: [f1, f3] });
});

test("lists of the same length merge item by item: a field changed on one side in one item is kept", () => {
  const base = [
    { elem: 150, amount: 10, note: "a" },
    { elem: 311, amount: 20, note: "b" },
  ];
  const mine = [
    { elem: 150, amount: 10, note: "a" },
    { elem: 311, amount: 25, note: "b" },
  ];
  const theirs = [
    { elem: 150, amount: 10, note: "changed" },
    { elem: 311, amount: 20, note: "b" },
  ];
  assert.deepEqual(merge3(base, mine, theirs), {
    value: [
      { elem: 150, amount: 10, note: "changed" },
      { elem: 311, amount: 25, note: "b" },
    ],
  });
});

test("the same item changed two ways in a list is refused", () => {
  const base = [{ amount: 10 }];
  assert.equal(merge3(base, [{ amount: 11 }], [{ amount: 12 }]), null);
});

test("a key both sides set to different values is refused; a key only one side added is kept", () => {
  assert.equal(merge3({}, { x: 1 }, { x: 2 }), null);
  assert.deepEqual(merge3({}, { x: 1 }, {}), { value: { x: 1 } });
});
