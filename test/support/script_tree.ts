// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Test helpers for the guard scripts that read a source tree: it builds a temporary folder holding the given files and removes every folder it made when the test file ends, and it runs a TypeScript script in a child process from the repository root.
 * @module support/script_tree
 * @remarks
 * Data handled: test files written to the system temporary folder and deleted afterwards. No personal data.
 * Access: none - tests; no sign-in, no network.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after } from "node:test";

/** Makes `tree` and `run` for one test file. `prefix` names the temporary folders and `script` is the script path run by `run`. */
export function scriptTree(prefix: string, script: string) {
  const temps: string[] = [];
  after(() => {
    for (const dir of temps) rmSync(dir, { recursive: true, force: true });
  });
  return {
    /** A temporary root holding the given files (path to text). */
    tree: (files: Record<string, string>): string => {
      const root = mkdtempSync(join(tmpdir(), prefix));
      temps.push(root);
      for (const [path, text] of Object.entries(files)) {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), text);
      }
      return root;
    },
    /** Runs the script with the given arguments and returns the finished child process. */
    run: (...args: string[]) => {
      const result = spawnSync(
        process.execPath,
        ["--import", "tsx", script, ...args],
        { cwd: process.cwd(), encoding: "utf8" },
      );
      assert.ifError(result.error);
      return result;
    },
  };
}
