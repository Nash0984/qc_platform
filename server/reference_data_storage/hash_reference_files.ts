// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Lists the files under the reference data folders of a directory and works out the size and SHA-256 of each one.
 * @module reference_data_storage/hash_reference_files
 * @remarks
 * Data handled: reads the reference files named in the manifest; keeps only paths, sizes and digests.
 * Access: none - callers choose the directory; the functions read files and write nothing.
 */
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {readdir, stat} from 'node:fs/promises';
import {join} from 'node:path';
import {comparePaths, REFERENCE_DATA_ROOTS} from './reference_manifest.js';

/** How many files are hashed at the same time. */
const HASH_PARALLEL_FILES = 16;

export interface ReferenceFileFacts {
  path: string;
  bytes: number;
  sha256: string;
}

/** The SHA-256 of one file, read as a stream so a large file is never held whole in memory. */
export async function sha256OfFile(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file) as AsyncIterable<Buffer>)
    hash.update(chunk);
  return hash.digest('hex');
}

export interface ReferenceEntries {
  /** Regular files, as paths from the root, sorted. */
  files: string[];
  /** Links, pipes, sockets and devices. A directory entry reports its own type, so a link is never followed. */
  others: string[];
}

async function walk(dir: string, relative: string, out: ReferenceEntries) {
  let entries;
  try {
    entries = await readdir(dir, {withFileTypes: true});
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw e;
  }
  for (const entry of entries) {
    const rel = `${relative}/${entry.name}`;
    if (entry.isDirectory()) await walk(join(dir, entry.name), rel, out);
    else if (entry.isFile()) out.files.push(rel);
    else out.others.push(rel);
  }
}

/** Every entry under the reference data folders of `root`, split into regular files and everything else. A folder that does not exist adds nothing. */
export async function listReferenceEntries(
  root: string,
): Promise<ReferenceEntries> {
  const out: ReferenceEntries = {files: [], others: []};
  for (const folder of REFERENCE_DATA_ROOTS)
    await walk(join(root, folder), folder, out);
  out.files.sort(comparePaths);
  out.others.sort(comparePaths);
  return out;
}

/** The regular files under the reference data folders of `root`, sorted. */
export async function listReferenceFiles(root: string): Promise<string[]> {
  return (await listReferenceEntries(root)).files;
}

/** Runs `work` on each item, a fixed number at a time, and keeps the results in input order. */
export async function mapInParallel<T, R>(
  items: readonly T[],
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await work(items[i]);
    }
  };
  await Promise.all(
    Array.from({length: Math.min(HASH_PARALLEL_FILES, items.length)}, lane),
  );
  return results;
}

/** The path, size and SHA-256 of every reference file under `root`, sorted by path. */
export async function describeReferenceFiles(
  root: string,
): Promise<ReferenceFileFacts[]> {
  const paths = await listReferenceFiles(root);
  return mapInParallel(paths, async path => ({
    path,
    bytes: (await stat(join(root, path))).size,
    sha256: await sha256OfFile(join(root, path)),
  }));
}
