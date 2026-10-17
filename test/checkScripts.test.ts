// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the scripts check: the real repo passes, an unlisted script file fails, a script that names a missing file fails, and a file imported by a listed script passes.
 * @module checkScripts.test
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: none; it reads package.json and file names only.
 * Access: run by the test suite; needs read access to the repository and no credentials.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { check, namedPaths, scriptFiles } from "../scripts/check-scripts.js";

test("every script file in the repo is listed in package.json", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
    scripts: Record<string, string>;
  };
  assert.deepEqual(check(pkg.scripts, scriptFiles()), []);
});

test("a script file that no package.json script runs is reported", () => {
  const problems = check(
    { a: "tsx scripts/db-check.ts" },
    ["scripts/db-check.ts", "scripts/stray.py"],
    () => "",
  );
  assert.deepEqual(
    problems.map((p) => p.file),
    ["scripts/stray.py"],
  );
});

test("a package.json script that names a missing file is reported", () => {
  const problems = check({ gone: "tsx scripts/no-such-file.ts" }, [], () => "");
  assert.equal(problems.length, 1);
  assert.match(problems[0].message, /does not exist/);
});

test("a file imported by a listed script counts as listed", () => {
  const read = (f: string) =>
    f === "scripts/check-headers.ts"
      ? "import { x } from './check-scripts.ts';"
      : "";
  assert.deepEqual(
    check(
      { h: "tsx scripts/check-headers.ts" },
      ["scripts/check-headers.ts", "scripts/check-scripts.ts"],
      read,
    ),
    [],
  );
});

test("script paths are read from bash, tsx and python commands", () => {
  const named = namedPaths({
    a: "bash scripts/verify.sh",
    b: "QCP_X=1 tsx tools/demo/seed.ts data/x",
    c: "python3 -I ml_pipeline/build_public_qc.py",
  });
  assert.deepEqual([...named].sort(), [
    "ml_pipeline/build_public_qc.py",
    "scripts/verify.sh",
    "tools/demo/seed.ts",
  ]);
});
