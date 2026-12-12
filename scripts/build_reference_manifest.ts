// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Writes settings/reference_data_manifest.json: the size and SHA-256 of every tracked reference file in the working tree, and of the archive that holds them. With --check it compares the file on disk with what the tree and the archive give now.
 * @module scripts/build_reference_manifest
 * @remarks
 * Data handled: reads the reference files and the archive named on the command line; writes only the manifest.
 * Access: run by a developer or CI from the repository root; needs read access and no credentials.
 */
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync, statSync, writeFileSync} from 'node:fs';
import {describeReferenceFiles} from '../server/reference_data_storage/hash_reference_files.js';
import {
  parseReferenceManifest,
  REFERENCE_DATA_ROOTS,
  type ReferenceManifest,
} from '../server/reference_data_storage/reference_manifest.js';

const MANIFEST = 'settings/reference_data_manifest.json';

/** The reference files git tracks. A file a test run left in the working tree (an ignored output) is not part of the archive. */
function trackedReferenceFiles(): Set<string> {
  const out = execFileSync(
    'git',
    ['ls-files', '-z', '--', ...REFERENCE_DATA_ROOTS],
    {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024},
  );
  return new Set(out.split('\0').filter(Boolean));
}

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function main() {
  const archivePath = argument('--archive');
  const objectKey = argument('--object-key');
  const check = process.argv.includes('--check');
  if (!archivePath || !objectKey) {
    console.error(
      'Usage: npm run reference:manifest -- --archive <file.tar.gz> --object-key <name in the bucket> [--check]',
    );
    process.exit(2);
  }
  const tracked = trackedReferenceFiles();
  const archive = readFileSync(archivePath);
  const manifest: ReferenceManifest = {
    archive: {
      objectKey,
      bytes: statSync(archivePath).size,
      sha256: createHash('sha256').update(archive).digest('hex'),
    },
    files: (await describeReferenceFiles('.')).filter(f => tracked.has(f.path)),
  };
  const text = `${JSON.stringify(manifest, null, 2)}\n`;
  parseReferenceManifest(text);
  if (check) {
    const onDisk = readFileSync(MANIFEST, 'utf8');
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
