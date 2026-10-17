// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the facts-text parser used by the rules page: typed values, comments, blank lines, and bad-line reporting.
 * @module rules.facts.test
 * @remarks
 * Data handled: none.
 * Access: none - pure computation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFacts } from "../web/src/pages/rules/parseFacts.js";

test("facts text: typed values, comments, blank lines, and bad lines reported", () => {
  const r = parseFacts(
    "# note\n\nearned=120000\nhomeless = true\nflag=false\nnothing=null\noffice=Philly West\nneg=-50\nempty=\n",
  );
  assert.deepEqual(r.facts, {
    earned: 120000,
    homeless: true,
    flag: false,
    nothing: null,
    office: "Philly West",
    neg: -50,
    empty: "",
  });
  assert.deepEqual(r.errors, []);
  const bad = parseFacts("earned 100\n=5");
  assert.equal(bad.errors.length, 2);
  assert.deepEqual(bad.facts, {});
});
