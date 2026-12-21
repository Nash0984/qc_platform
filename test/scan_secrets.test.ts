// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies secret scanning covers repository source (Python, CSV, nested dotfiles, GitHub, Google and web token shapes, files over the size limit) without reading Git-ignored local state.
 * @module scan_secrets.test
 * @remarks Uses disposable Git repositories and generated test-only token text.
 * Data handled: temporary test strings only; no real credentials or user data.
 * Access: test process creates and removes a temporary directory.
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const script = fileURLToPath(
  new URL("../scripts/scan_secrets.ts", import.meta.url),
);

test("secret scan includes untracked source and excludes ignored environment files", () => {
  const root = mkdtempSync(join(tmpdir(), "qc-secret-scan-"));
  try {
    execFileSync("git", ["-C", root, "init", "--quiet"]);
    writeFileSync(join(root, ".gitignore"), ".env\n.local/\n");
    mkdirSync(join(root, "src"));
    writeFileSync(join(root, "src/tracked.ts"), "export const ready = true;\n");
    execFileSync("git", ["-C", root, "add", ".gitignore", "src/tracked.ts"]);

    const runScan = () =>
      spawnSync(process.execPath, ["--import", "tsx", script, root], {
        cwd: process.cwd(),
        encoding: "utf8",
      });
    const clean = runScan();
    assert.equal(clean.status, 0, clean.stderr);
    assert.match(clean.stdout, /No secrets found/);

    const value = ["ghp", "Z".repeat(24)].join("-");
    writeFileSync(join(root, ".env"), `API_KEY="${value}"\n`);
    mkdirSync(join(root, ".local"));
    writeFileSync(
      join(root, ".local/ignored.ts"),
      `const value = "${value}";\n`,
    );
    writeFileSync(
      join(root, "src/untracked.ts"),
      `const value = "${value}";\n`,
    );
    const result = runScan();

    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /src\/untracked\.ts:1\s+bearer or API token/);
    assert.doesNotMatch(result.stderr, /\.env|ignored\.ts/);
    assert.equal(result.stderr.includes(value), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("secret scan skips the captured fixture folder and still flags the same text elsewhere", () => {
  const root = mkdtempSync(join(tmpdir(), "qc-secret-scan-"));
  try {
    execFileSync("git", ["-C", root, "init", "--quiet"]);
    const folder = "research/rules-mining/jawnarch-axioms/source-bodies";
    mkdirSync(join(root, folder), { recursive: true });
    mkdirSync(join(root, "src"));
    const line = `const url = "${["postgres", "://", "user", ":", "hunter2hunter2", "@", "db.internal"].join("")}";\n`;
    writeFileSync(join(root, folder, "captured.txt"), line);
    const runScan = () =>
      spawnSync(process.execPath, ["--import", "tsx", script, root], {
        cwd: process.cwd(),
        encoding: "utf8",
      });
    execFileSync("git", ["-C", root, "add", "-A"]);
    const skipped = runScan();
    assert.equal(skipped.status, 0, skipped.stderr);

    writeFileSync(join(root, "src/other.ts"), line);
    execFileSync("git", ["-C", root, "add", "-A"]);
    const flagged = runScan();
    assert.equal(flagged.status, 1, flagged.stderr);
    assert.match(
      flagged.stderr,
      /src\/other\.ts:1\s+connection string with password/,
    );
    assert.doesNotMatch(flagged.stderr, /captured\.txt/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("secret scan reads Python, CSV and nested dotfiles and knows GitHub, Google and web token shapes", () => {
  const root = mkdtempSync(join(tmpdir(), "qc-secret-scan-"));
  try {
    execFileSync("git", ["-C", root, "init", "--quiet"]);
    mkdirSync(join(root, "tools/deep"), { recursive: true });
    const github = ["github", "pat", "Z".repeat(24)].join("_");
    const google = ["AIza", "Z".repeat(35)].join("");
    const web = [
      "eyJ" + "a".repeat(12),
      "eyJ" + "b".repeat(12),
      "c".repeat(12),
    ].join(".");
    writeFileSync(join(root, "tools/job.py"), `value = "${github}"\n`);
    writeFileSync(join(root, "tools/table.csv"), `id,value\n1,${google}\n`);
    writeFileSync(join(root, "tools/deep/.env.local"), `TOKEN=${web}\n`);
    writeFileSync(
      join(root, "tools/deep/.npmrc"),
      `//registry.npmjs.org/:_authToken="${["npm", "Z".repeat(36)].join("_")}"\n`,
    );
    execFileSync("git", ["-C", root, "add", "-A"]);
    const result = spawnSync(
      process.execPath,
      ["--import", "tsx", script, root],
      {
        cwd: process.cwd(),
        encoding: "utf8",
      },
    );
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /tools\/job\.py:1\s+GitHub fine-grained token/);
    assert.match(result.stderr, /tools\/table\.csv:2\s+Google API key/);
    assert.match(result.stderr, /tools\/deep\/\.env\.local:1\s+JSON web token/);
    assert.match(result.stderr, /tools\/deep\/\.npmrc:1\s+npm access token/);
    for (const value of [github, google, web])
      assert.equal(result.stderr.includes(value), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("secret scan reports a text file that is too large to scan instead of skipping it", () => {
  const root = mkdtempSync(join(tmpdir(), "qc-secret-scan-"));
  try {
    execFileSync("git", ["-C", root, "init", "--quiet"]);
    writeFileSync(join(root, "big.json"), "");
    truncateSync(join(root, "big.json"), 64 * 1024 * 1024 + 1);
    execFileSync("git", ["-C", root, "add", "-A"]);
    const result = spawnSync(
      process.execPath,
      ["--import", "tsx", script, root],
      {
        cwd: process.cwd(),
        encoding: "utf8",
      },
    );
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /big\.json:0\s+file too large to scan/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("secret scan refuses a root outside the workspace and the temp directory", () => {
  for (const outside of ["/", "..", join(tmpdir(), "..")]) {
    const result = spawnSync(
      process.execPath,
      ["--import", "tsx", script, outside],
      { cwd: process.cwd(), encoding: "utf8" },
    );
    assert.equal(result.status, 2, `${outside}: ${result.stderr}`);
    assert.match(result.stderr, /must be inside the current workspace/);
  }
});
