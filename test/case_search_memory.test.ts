// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks case-search text isolation and explicit memory cleanup.
 * @module case_search_memory.test
 * @remarks Uses fabricated search strings; no browser storage or real case data.
 * Data handled: fabricated case-search strings and account identifiers.
 * Access: isolated unit checks; no authentication or external services.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  caseSearchFor,
  clearCaseSearchMemory,
  rememberCaseSearch,
} from "../portal/lib/case_search_memory.js";

test("case search remains isolated per signed-in person and clears on session end", () => {
  clearCaseSearchMemory();
  rememberCaseSearch("staff-a", "test review");
  assert.equal(caseSearchFor("staff-a"), "test review");
  assert.equal(caseSearchFor("staff-b"), "");
  assert.equal(caseSearchFor(undefined), "");
  rememberCaseSearch("staff-b", "another review");
  rememberCaseSearch("staff-a", "");
  assert.equal(caseSearchFor("staff-a"), "");
  assert.equal(caseSearchFor("staff-b"), "another review");
  clearCaseSearchMemory();
  assert.equal(caseSearchFor("staff-b"), "");
});
