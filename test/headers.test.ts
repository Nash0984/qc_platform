// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Fails the test run if any source file lacks its top matter, declares the wrong @module, leaves a TODO, has an Access line that no longer names the permissions its code checks, names an @see spec or gate id that does not exist, or touches personal data its "Data handled" line does not name; and tests those checks on small sample files, including a loud failure when the reuse tool is missing and a clean REUSE.toml message when --fix receives Markdown or YAML.
 * @module headers.test
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: none (reads source files only).
 * Access: none - pure computation.
 */
import { spawnSync } from "node:child_process";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  checkHeaders,
  checkFile,
  codeWords,
  expectedModule,
  knownReferences,
  reuseOverlaps,
  sourceFiles,
  specIdExists,
  syntaxOf,
} from "../scripts/check_headers.js";

test("every source file carries current top matter", () => {
  const problems = checkHeaders();
  assert.deepEqual(
    problems.map((p) => `${p.file}: ${p.message}`),
    [],
    "fix the header, or run: npm run headers:fix -- <file>",
  );
});
test("every tracked source file is checked, and REUSE.toml covers none of them", () => {
  const files = sourceFiles();
  assert.ok(
    !files.some((f) => f.startsWith("artifacts/mockup-sandbox/")),
    "the independent mockup artifact is outside QC Platform source checks",
  );
  for (const f of [
    "portal/vite.config.ts",
    "portal/index.html",
    "portal/index.css",
    "design/make.py",
  ])
    assert.ok(files.includes(f), `${f} is checked`);
  assert.ok(
    !files.some((f) => f.startsWith("portal/components/ui/")),
    "third-party shadcn/ui files are skipped",
  );
  assert.deepEqual(
    reuseOverlaps(files).map((p) => `${p.file}: ${p.message}`),
    [],
  );
});
test("no retired CI provider config or local Git commit hook is installed", () => {
  const tracked = spawnSync("git", ["ls-files", "-co", "--exclude-standard"], {
    encoding: "utf8",
  });
  assert.equal(tracked.status, 0, tracked.stderr);
  const files = tracked.stdout.split("\n");
  assert.equal(existsSync(".circleci/config.yml"), false);
  assert.equal(existsSync(".semaphore/semaphore.yml"), false);
  assert.deepEqual(
    files.filter((f) => f.startsWith(".github/workflows/")),
    [".github/workflows/verify.yml"],
  );
  assert.equal(existsSync(".githooks/pre-commit"), false);
  const { scripts } = JSON.parse(readFileSync("package.json", "utf8")) as {
    scripts: Record<string, string>;
  };
  assert.equal(scripts.hooks, undefined);
  assert.equal(scripts["ci:runner-setup"], undefined);
});
test("comment syntax comes from the extension, or from a shebang on a file with none", () => {
  assert.deepEqual(syntaxOf("a.css", ""), { open: "/*", close: "*/" });
  assert.deepEqual(syntaxOf("a.html", ""), { open: "<!--", close: "-->" });
  assert.deepEqual(syntaxOf("hook", "#!/bin/sh\n"), { line: "#" });
  assert.equal(syntaxOf("NOTICE", "plain text\n"), undefined);
});
test("@module is the path below the source root, without extension", () => {
  assert.equal(expectedModule("server/domain/identity.ts"), "domain/identity");
  assert.equal(
    expectedModule("server/domain/documents/ts-heic.d.ts"),
    "domain/documents/ts-heic",
  );
  assert.equal(expectedModule("portal/pages/people.tsx"), "pages/people");
  assert.equal(expectedModule("test/headers.test.ts"), "headers.test");
  assert.equal(
    expectedModule("scripts/scan_secrets.ts"),
    "scripts/scan_secrets",
  );
});

const dir = mkdtempSync(join(tmpdir(), "headers-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const head = (see: string, data: string) =>
  `// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC\n// SPDX-License-Identifier: LicenseRef-Proprietary\n\n/**\n * @file Sample.\n * @module sample\n${see ? ` * @see ${see}\n` : ""} * @remarks\n * Data handled: ${data}\n * Access: none - pure computation.\n */\n`;
const problems = (name: string, text: string) => {
  const f = join(dir, name);
  writeFileSync(f, text);
  return checkFile(f, new Set())
    .map((p) => p.message)
    .filter((m) => !m.startsWith("@module"));
};

test("immutable migration metadata stays hash-bound and automatic fixes never rewrite SQL", () => {
  const file = join(dir, "001_synthetic.sql");
  const text =
    "-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC\n-- SPDX-License-Identifier: LicenseRef-Proprietary\n\nSELECT 'case:read';\n";
  const metadata = {
    schemaVersion: 1,
    sourceSha256: createHash("sha256").update(text).digest("hex"),
    description: "Synthetic migration fixture.",
    module: expectedModule(file),
    dataHandled: "None; synthetic fixture.",
    access: "Developer only; case:read.",
  };
  writeFileSync(file, text);
  writeFileSync(`${file}.metadata.json`, JSON.stringify(metadata));
  assert.deepEqual(checkFile(file, new Set(["case:read"])), []);
  const fixed = spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/check_headers.ts", "--fix", file],
    { encoding: "utf8" },
  );
  assert.notEqual(fixed.status, 0);
  assert.match(fixed.stderr, /migrations are immutable/);
  assert.equal(readFileSync(file, "utf8"), text);
  writeFileSync(
    `${file}.metadata.json`,
    JSON.stringify({ ...metadata, access: "None." }),
  );
  assert.ok(
    checkFile(file, new Set(["case:read"])).some((p) =>
      p.message.includes("case:read"),
    ),
  );
  writeFileSync(
    `${file}.metadata.json`,
    JSON.stringify({ ...metadata, see: ["X-999.1"] }),
  );
  assert.ok(
    checkFile(file, new Set(["case:read"])).some((p) =>
      p.message.includes("X-999.1"),
    ),
  );
  writeFileSync(file, text + "\n");
  assert.ok(
    checkFile(file, new Set()).some((p) => p.message.includes("source digest")),
  );
});

test("@see: a spec row, a spec section and a real gate pass; an invented row or gate fails", () => {
  const refs = knownReferences();
  assert.ok(refs.ids.size > 100 && refs.gates.has("HG-2"));
  assert.ok(specIdExists("X-10", refs.ids), "a section whose rows exist");
  assert.equal(specIdExists("X-999", refs.ids), false);
  assert.deepEqual(
    problems(
      "a.ts",
      head("X-10.9; X-10; HG-2; FNS-380; AC-2", "none.") +
        "export const a = 1;\n",
    ),
    [],
  );
  const bad = problems(
    "b.ts",
    head("X-999.1; HG-99", "none.") + "export const a = 1;\n",
  );
  assert.ok(
    bad.some((m) => m.includes("X-999.1")) &&
      bad.some((m) => m.includes("HG-99")),
  );
});

test("personal data in code must be named; words in comments, JSX text and sentences do not count", () => {
  assert.ok(
    problems(
      "c.ts",
      head("", "none.") +
        "export const f = (c: { ssnLast4: string }) => c.ssnLast4;\n",
    ).some((m) => m.includes("SSN")),
  );
  assert.ok(
    problems(
      "d.ts",
      head("", "none.") + 'export const x = { earned: 1, address: "" };\n',
    ).some((m) => /address, income|income/.test(m)),
  );
  assert.deepEqual(
    problems(
      "e.ts",
      head("", "the last four SSN digits only.") +
        "export const f = (c: { ssnLast4: string }) => c.ssnLast4;\n",
    ),
    [],
  );
  // Prose only: a comment, a sentence string and JSX text mention the words; none is code.
  assert.deepEqual(
    problems(
      "g.tsx",
      head("", "none.") +
        '// the address and wages\nexport const t = "Enter the street address";\nexport const E = () => <p>Badges I have earned</p>;\n',
    ),
    [],
  );
  const words = codeWords(
    "h.tsx",
    'const o = { earned: 1 }; o["unearned"]; // ssn\nconst E = () => <b>address</b>;',
  );
  assert.ok(
    words.has("earned") &&
      words.has("unearned") &&
      !words.has("ssn") &&
      !words.has("address"),
  );
});

test("a CSS or HTML file carries its top matter in one block comment", () => {
  const body = (open: string, close: string) =>
    `${open}\n * SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC\n * SPDX-License-Identifier: LicenseRef-Proprietary\n *\n * @file Sample.\n * @module sample\n * @remarks\n * Data handled: none.\n * Access: none - styles only.\n ${close}\n`;
  assert.deepEqual(
    problems("a.css", `${body("/*", "*/")}a { color: red; }\n`),
    [],
  );
  assert.deepEqual(
    problems("a.html", `${body("<!--", "-->")}<!doctype html>\n`),
    [],
  );
  assert.ok(
    problems("b.css", "a { color: red; }\n").some((m) => m.startsWith("@file")),
    "a CSS file with no block fails",
  );
});

test("licensing() fails loudly when the reuse tool is missing", () => {
  // An empty folder as PATH holds no reuse command, so the spawn fails; process.execPath is absolute.
  const run = spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "--eval",
      "import('./scripts/check_headers.ts').then(m => m.licensing())",
    ],
    {
      encoding: "utf8",
      env: { ...process.env, PATH: mkdtempSync(join(tmpdir(), "no-reuse-")) },
    },
  );
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /reuse lint did not run/);
});

test("headers:fix prints REUSE.toml guidance and leaves Markdown and YAML files untouched", () => {
  const md = join(dir, "note.md");
  const yml = join(dir, "config.yml");
  writeFileSync(md, "# Note\n");
  writeFileSync(yml, "key: value\n");
  for (const file of [md, yml]) {
    const before = readFileSync(file, "utf8");
    const run = spawnSync(
      process.execPath,
      ["--import", "tsx", "scripts/check_headers.ts", "--fix", file],
      { encoding: "utf8" },
    );
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stderr, /REUSE\.toml/);
    assert.doesNotMatch(run.stderr, /TypeError|Cannot use 'in' operator/);
    assert.equal(readFileSync(file, "utf8"), before);
    assert.deepEqual(checkFile(file, new Set()), []);
  }
});
