// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the scripts check: the real repo passes, an unlisted script file fails, a script that names a missing file fails, a file imported by a listed script passes, and a check script the merge gate does not run fails unless the exclusion list names it, with a stale exclusion reported.
 * @module check_scripts.test
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: none; it reads package.json, scripts/verify.sh and file names only.
 * Access: run by the test suite; needs read access to the repository and no credentials.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  check,
  checkGate,
  namedPaths,
  npmRuns,
  scriptFiles,
} from "../scripts/check_scripts.js";

test("every script file in the repo is listed in package.json", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
    scripts: Record<string, string>;
  };
  assert.deepEqual(check(pkg.scripts, scriptFiles()), []);
});

test("a script file that no package.json script runs is reported", () => {
  const problems = check(
    { a: "tsx scripts/db_check.ts" },
    ["scripts/db_check.ts", "scripts/stray.py"],
    () => "",
  );
  assert.deepEqual(
    problems.map((p) => p.file),
    ["scripts/stray.py"],
  );
});

test("type declaration files are not classified as runnable scripts", () => {
  assert.ok(!scriptFiles().some((file) => /\.d\.(?:ts|mts|cts)$/.test(file)));
});

test("a package.json script that names a missing file is reported", () => {
  const problems = check({ gone: "tsx scripts/no-such-file.ts" }, [], () => "");
  assert.equal(problems.length, 1);
  assert.match(problems[0].message, /does not exist/);
});

test("a file imported by a listed script counts as listed", () => {
  const read = (f: string) =>
    f === "scripts/check_headers.ts"
      ? "import { x } from './check_scripts.ts';"
      : "";
  assert.deepEqual(
    check(
      { h: "tsx scripts/check_headers.ts" },
      ["scripts/check_headers.ts", "scripts/check_scripts.ts"],
      read,
    ),
    [],
  );
});

test("script paths are read from bash, tsx and python commands", () => {
  const named = namedPaths({
    a: "bash scripts/verify.sh",
    b: "QCP_X=1 tsx scripts/api_spec.ts data/x",
    c: "python3 -I ml_pipeline/build_public_qc.py",
  });
  assert.deepEqual([...named].sort(), [
    "ml_pipeline/build_public_qc.py",
    "scripts/api_spec.ts",
    "scripts/verify.sh",
  ]);
});

test("a data file named like a script file is not read as one", () => {
  const named = namedPaths({
    sbom: "npm sbom > sbom/qc-platform.cdx.json",
    json: "tsx scripts/api_spec.ts out/spec.json",
  });
  assert.deepEqual([...named].sort(), ["scripts/api_spec.ts"]);
});

test("the real merge gate runs every check script or the exclusion list names it", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
    scripts: Record<string, string>;
  };
  const [gate] = namedPaths({ verify: pkg.scripts.verify });
  assert.deepEqual(
    checkGate(pkg.scripts, gate, readFileSync(gate, "utf8")),
    [],
  );
});

test("a check script the gate does not run and no exclusion names is reported", () => {
  const problems = checkGate(
    { "check:a": "tsx a.ts", "check:b": "tsx b.ts", "lint:c": "c" },
    "scripts/verify.sh",
    'step "a" 60 npm run --silent check:a\n',
    {},
  );
  assert.deepEqual(
    problems.map((p) => p.message.split(" ")[0]),
    ["check:b"],
  );
});

test("an excluded check script passes, and a stale exclusion is reported", () => {
  const scripts = { "check:a": "tsx a.ts", "check:b": "tsx b.ts" };
  assert.deepEqual(
    checkGate(scripts, "scripts/verify.sh", "npm run check:a", {
      "check:b": "runs in npm test",
    }),
    [],
  );
  const stale = checkGate(scripts, "scripts/verify.sh", "npm run check:a", {
    "check:a": "runs elsewhere",
    "check:b": "runs in npm test",
    "check:gone": "removed",
  });
  assert.deepEqual(
    stale.map((p) => p.file),
    ["scripts/check_scripts.ts", "scripts/check_scripts.ts"],
  );
  assert.match(stale[0].message, /already runs/);
  assert.match(stale[1].message, /no script/);
});

test("npm run names are read with and without flags", () => {
  assert.deepEqual(
    [
      ...npmRuns(
        "npm run --silent check:links\nnpm run lint:py && npm run -s x",
      ),
    ],
    ["check:links", "lint:py", "x"],
  );
});
