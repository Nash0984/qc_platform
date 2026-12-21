// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the worker flags on a case: a dormant EBT account only when the State has set a limit and the last-use date is known, and a frozen decision with its note.
 * @module case_flags.test
 * @see X-14.4
 * @remarks
 * Data handled: invented dates; no real data.
 * Access: none - pure function tests.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { workerFlags } from "../server/domain/case_flags.js";

const TODAY = "2026-10-15";

test("a dormant account is flagged only past the State limit", () => {
  assert.deepEqual(
    workerFlags({ ebtLastUsed: "2026-06-01" }, 90, TODAY).map((f) => f.code),
    ["dormant_ebt"],
  );
  assert.deepEqual(
    workerFlags({ ebtLastUsed: "2026-07-17" }, 90, TODAY),
    [],
    "exactly 90 days is not past the limit",
  );
  assert.match(
    workerFlags({ ebtLastUsed: "2026-06-01" }, 90, TODAY)[0].text,
    /136 days.*limit is 90/,
  );
});

test("no limit set, no last-use date, or an unreadable date raises no dormant flag", () => {
  assert.deepEqual(
    workerFlags({ ebtLastUsed: "2020-01-01" }, undefined, TODAY),
    [],
  );
  assert.deepEqual(workerFlags({}, 90, TODAY), []);
  assert.deepEqual(workerFlags({ ebtLastUsed: "last spring" }, 90, TODAY), []);
});

test("a frozen decision is flagged with its note", () => {
  assert.deepEqual(
    workerFlags(
      { decisionFrozen: true, frozenNote: "pending fair hearing" },
      undefined,
      TODAY,
    ).map((f) => f.text),
    ["The decision on this case is frozen: pending fair hearing"],
  );
  assert.deepEqual(
    workerFlags({ decisionFrozen: false }, undefined, TODAY),
    [],
  );
});
