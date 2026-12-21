// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that docs/rules-layout.md names every rule file in settings/rules/, so the list cannot fall behind the folder again.
 * @module rules_layout_doc.test
 * @remarks
 * Data handled: none - reads file names and one repository document.
 * Access: none - read-only.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

const root = resolve(import.meta.dirname, "..");

test("docs/rules-layout.md names every file in settings/rules", () => {
  const doc = readFileSync(resolve(root, "docs/rules-layout.md"), "utf8");
  const files = readdirSync(resolve(root, "settings/rules")).filter((name) =>
    name.endsWith(".json"),
  );
  assert.ok(files.length > 0);
  const missing = files.filter((name) => {
    // Per-jurisdiction files are listed once as `snap-state-regs-<code>.json`.
    if (/^snap-state-regs-[a-z]{2}\.json$/.test(name))
      return !doc.includes("snap-state-regs-<code>.json");
    return !doc.includes(`\`${name}\``);
  });
  assert.deepEqual(missing, []);
});
