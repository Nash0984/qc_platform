// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Puts the reference data on disk: reuses a verified copy in the cache folder, or downloads the archive, unpacks it, checks every file against the manifest, and moves it into place in one step.
 * @module reference_data_storage/install_reference_data
 * @see X-21.1
 * @remarks
 * Data handled: writes the reference files (public policy sources and research files) under the cache folder; no personal data.
 * Access: none - the server calls it at start-up. It writes only inside the cache folder it is given.
 */
import {mkdir, rename, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {extract} from 'tar';
import {DomainError} from '../domain/errors.js';
import {
  type BucketAccess,
  fetchReferenceArchive,
} from './fetch_reference_archive.js';
import type {ReferenceManifest} from './reference_manifest.js';
import {verifyReferenceFiles} from './verify_reference_files.js';

export interface InstallOptions {
  manifest: ReferenceManifest;
  access: BucketAccess;
  /** A folder the server may write. The verified copy goes in a folder named for the archive SHA-256. */
  cacheDir: string;
  outboundHosts: readonly string[];
  fetchImpl?: typeof fetch;
}

export interface InstalledReferenceData {
  /** A folder that holds `research/`, `settings/sources/` and the other reference data folders. */
  root: string;
  /** False when a verified copy was already in the cache. */
  downloaded: boolean;
}

function mismatchError(problems: {path: string; problem: string}[]) {
  const first = problems
    .slice(0, 5)
    .map(p => `${p.path} (${p.problem})`)
    .join(', ');
  return new DomainError(
    'reference_data_mismatch',
    `${problems.length} reference file(s) do not match the manifest, for example ${first}. Nothing was installed.`,
    500,
  );
}

/** A copy of the reference data that matches the manifest, in the cache folder. Throws, and leaves no half copy, when the download or any file fails the check. */
export async function installReferenceData(
  options: InstallOptions,
): Promise<InstalledReferenceData> {
  const {manifest, cacheDir} = options;
  const root = join(cacheDir, manifest.archive.sha256);

  const existing = await verifyReferenceFiles(root, manifest);
  if (existing.length === 0) return {root, downloaded: false};
  await rm(root, {recursive: true, force: true});

  const work = join(
    cacheDir,
    `${manifest.archive.sha256}.partial-${process.pid}`,
  );
  const archiveFile = join(work, 'archive.tar.gz');
  const unpacked = join(work, 'files');
  await rm(work, {recursive: true, force: true});
  await mkdir(unpacked, {recursive: true});
  try {
    await fetchReferenceArchive({
      access: options.access,
      objectKey: manifest.archive.objectKey,
      expected: manifest.archive,
      destFile: archiveFile,
      outboundHosts: options.outboundHosts,
      fetchImpl: options.fetchImpl,
    });
    // Only plain files and folders are unpacked. A link or device entry is dropped, and the check below then reports what is missing.
    await extract({
      file: archiveFile,
      cwd: unpacked,
      strict: true,
      filter: (_path, entry) =>
        'type' in entry &&
        (entry.type === 'File' || entry.type === 'Directory'),
    });
    const problems = await verifyReferenceFiles(unpacked, manifest);
    if (problems.length > 0) throw mismatchError(problems);
    try {
      await rename(unpacked, root);
    } catch (e) {
      // Another start-up may have installed the same copy first. Use it if it is whole.
      if ((await verifyReferenceFiles(root, manifest)).length > 0) throw e;
    }
    return {root, downloaded: true};
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}
