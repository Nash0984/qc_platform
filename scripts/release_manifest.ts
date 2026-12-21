// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Writes the release package manifest (X-21.3) for the current commit: reads the package.json version, the git commit, settings/rules and docs/CHANGELOG.md, and prints the manifest or writes it to the file after --out. Warns when server or settings/rules has uncommitted changes.
 * @module scripts/release_manifest
 * @see X-21.3; server/domain/release_package.ts
 * @remarks
 * Data handled: rule records and change notes only; no personal data.
 * Access: run by a developer or the release job from the repository root (npm run release:manifest); needs read access to the repository and no credentials.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildReleasePackage } from "../server/domain/release_package.js";

const RULES_DIR = "settings/rules";
const RULES_JAWN_LOCK = "settings/rules-jawn/release-lock.json";
const NOTES = "docs/CHANGELOG.md";

const args = process.argv.slice(2);
const at = args.indexOf("--out");
const out = at >= 0 ? args[at + 1] : undefined;
if (at >= 0 && !out) {
  console.error("Give a file after --out, for example --out release.json");
  process.exit(2);
}

const git = (...a: string[]) =>
  execFileSync("git", a, { encoding: "utf8" }).trim();
const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
  version: string;
};
const manifest = buildReleasePackage({
  version: pkg.version,
  commit: git("rev-parse", "HEAD"),
  uncommitted:
    git(
      "status",
      "--porcelain",
      "--",
      RULES_DIR,
      "settings/rules-jawn",
      "server",
    ) !== "",
  ruleFiles: readdirSync(RULES_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((file) => ({
      file,
      text: readFileSync(join(RULES_DIR, file), "utf8"),
    })),
  changeNotes: { file: NOTES, text: readFileSync(NOTES, "utf8") },
  rulesJawnLock: {
    file: RULES_JAWN_LOCK,
    text: readFileSync(RULES_JAWN_LOCK, "utf8"),
  },
});
const text = JSON.stringify(manifest, null, 2) + "\n";
if (out) {
  writeFileSync(out, text);
  console.error(
    `Release ${manifest.version} (${manifest.commit.slice(0, 12)}): ${manifest.editions.length} rule editions in ${manifest.ruleFiles.length} files, written to ${out}`,
  );
} else process.stdout.write(text);
if (manifest.uncommitted)
  console.error(
    "Warning: server or settings/rules has changes that are not committed. Use this package for testing only.",
  );
