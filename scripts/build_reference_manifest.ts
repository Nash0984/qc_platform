// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Writes settings/reference_data_manifest.json: the size and SHA-256 of every tracked reference file in the working tree, and of the archive that holds them. With --check it compares the file on disk with what the tree and the archive give now.
 * @module scripts/build_reference_manifest
 * @remarks
 * Data handled: reads the reference files and the archive named on the command line; writes only the manifest.
 * Access: run by a developer or CI from the repository root; needs read access and no credentials.
 */
import { createHash } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { describeReferenceFiles } from "../server/reference_data_storage/hash_reference_files.js";
import {
  parseReferenceManifest,
  type ReferenceManifest,
} from "../server/reference_data_storage/reference_manifest.js";

const MANIFEST = "settings/reference_data_manifest.json";

/** Every file git tracks, read from standard input as NUL separated paths (`git ls-files -z`, piped in by the package.json script). Only the files under REFERENCE_DATA_ROOTS are used, so the folder list lives in one place. A file a test run left in the working tree (an ignored output) is not on the list, so it is not part of the archive. The script runs no program itself, so it does not depend on the PATH variable. */
async function trackedFiles(): Promise<Set<string>> {
  if (process.stdin.isTTY) {
    console.error(
      "No file list arrived. Run it as npm run reference:manifest, which pipes in git ls-files.",
    );
    process.exit(2);
  }
  let text = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) text += chunk as string;
  return new Set(text.split("\0").filter(Boolean));
}

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function main() {
  const archivePath = argument("--archive");
  const objectKey = argument("--object-key");
  const check = process.argv.includes("--check");
  if (!archivePath || !objectKey) {
    console.error(
      "Usage: npm run reference:manifest -- --archive <file.tar.gz> --object-key <name in the bucket> [--check]",
    );
    process.exit(2);
  }
  const tracked = await trackedFiles();
  if (tracked.size === 0) {
    console.error(
      "No tracked files arrived on standard input. Run it as npm run reference:manifest, which pipes in git ls-files.",
    );
    process.exit(2);
  }
  const archive = readFileSync(archivePath);
  const manifest: ReferenceManifest = {
    archive: {
      objectKey,
      bytes: statSync(archivePath).size,
      sha256: createHash("sha256").update(archive).digest("hex"),
    },
    files: (await describeReferenceFiles(".")).filter((f) =>
      tracked.has(f.path),
    ),
  };
  const text = `${JSON.stringify(manifest, null, 2)}\n`;
  parseReferenceManifest(text);
  if (check) {
    const onDisk = readFileSync(MANIFEST, "utf8");
    if (onDisk !== text) {
      console.error(
        `${MANIFEST} is out of date with the working tree or the archive. Run npm run reference:manifest.`,
      );
      process.exit(1);
    }
    console.log(`${MANIFEST} matches ${manifest.files.length} files.`);
    return;
  }
  writeFileSync(MANIFEST, text);
  console.log(`Wrote ${MANIFEST}: ${manifest.files.length} files.`);
}

await main();
