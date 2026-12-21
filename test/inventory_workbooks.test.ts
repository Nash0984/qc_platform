// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Verifies safe complete-grid extraction and segmented payload reconstruction.
 * @module inventory_workbooks.test
 * @remarks
 * Data handled: generated synthetic workbook only.
 * Access: local temporary fixture; no remote sources or databases.
 */
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";

test("workbook extraction preserves hidden sheets, formulas and segments without execution", () => {
  const output = execFileSync(
    "python3",
    ["-I", "tools/dev/extract_inventory_workbooks.py", "--self-test"],
    {
      encoding: "utf8",
      timeout: 10_000,
    },
  );
  assert.match(output, /segmented-payload and XML safety checks passed/);
});

test("source recovery binds the saved recursive tree to the intended commit", () => {
  const output = execFileSync(
    "python3",
    ["-I", "tools/dev/recover_prior_inventory.py", "--self-test"],
    {
      encoding: "utf8",
      timeout: 10_000,
    },
  );
  assert.match(output, /Git tree identity and tampering checks passed/);
});
