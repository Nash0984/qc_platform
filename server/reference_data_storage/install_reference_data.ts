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
import { randomBytes } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  open,
  readdir,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import { join } from "node:path";
import { extract } from "tar";
import { DomainError } from "../domain/errors.js";
import {
  type BucketAccess,
  fetchReferenceArchive,
} from "./fetch_reference_archive.js";
import type { ReferenceManifest } from "./reference_manifest.js";
import { verifyReferenceFiles } from "./verify_reference_files.js";

export interface InstallOptions {
  manifest: ReferenceManifest;
  access: BucketAccess;
  /** A folder the server may write. The verified copy goes in a folder named for the archive SHA-256. */
  cacheDir: string;
  outboundHosts: readonly string[];
  /** Milliseconds the download may take. From `referenceDataStorage.timeoutSeconds` in `server/config.ts`. */
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}

export interface InstalledReferenceData {
  /** A folder that holds `research/`, `settings/sources/` and the other reference data folders. */
  root: string;
  /** False when a verified copy was already in the cache. */
  downloaded: boolean;
}

function mismatchError(problems: { path: string; problem: string }[]) {
  const first = problems
    .slice(0, 5)
    .map((p) => `${p.path} (${p.problem})`)
    .join(", ");
  return new DomainError(
    "reference_data_mismatch",
    `${problems.length} reference file(s) do not match the manifest, for example ${first}. Nothing was installed.`,
    500,
  );
}

/** A work folder left by a crashed start-up is removed after this long. A live start-up finishes in seconds. */
const STALE_WORK_MS = 60 * 60 * 1000;

/** Removes work folders (`<sha>.partial-*` and `<sha>.stale-*`) that nobody has touched for an hour. Each holds up to a whole archive. */
async function removeOldWorkFolders(cacheDir: string, sha256: string) {
  const names = await readdir(cacheDir).catch(() => [] as string[]);
  for (const name of names) {
    if (
      !name.startsWith(`${sha256}.partial-`) &&
      !name.startsWith(`${sha256}.stale-`)
    )
      continue;
    const path = join(cacheDir, name);
    const modified = await stat(path).then(
      (s) => s.mtimeMs,
      () => Date.now(),
    );
    if (Date.now() - modified > STALE_WORK_MS)
      await rm(path, { recursive: true, force: true });
  }
}

/** Serializes cache replacement for one archive SHA-256 across concurrent start-ups. */
async function withArchiveLock<T>(
  cacheDir: string,
  sha256: string,
  work: () => Promise<T>,
): Promise<T> {
  const lockPath = join(cacheDir, `${sha256}.lock`);
  const deadline = Date.now() + 30_000;
  for (;;) {
    try {
      const fh = await open(lockPath, "wx");
      await fh.close();
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      const modified = await stat(lockPath).then(
        (s) => s.mtimeMs,
        () => Date.now(),
      );
      if (Date.now() - modified > STALE_WORK_MS) {
        await rm(lockPath, { force: true });
        continue;
      }
      if (Date.now() >= deadline)
        throw new DomainError(
          "reference_data_lock_timeout",
          "Timed out waiting for another start-up to finish installing reference data.",
          503,
        );
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  try {
    return await work();
  } finally {
    await rm(lockPath, { force: true });
  }
}

/** A copy of the reference data that matches the manifest, in the cache folder. Throws, and leaves no half copy, when the download or any file fails the check.
 * Two servers may start at once on one cache folder. Each downloads into its own work folder, and a copy that passes the check is never removed: cache replacement is serialized with a per-archive lockfile. */
export async function installReferenceData(
  options: InstallOptions,
): Promise<InstalledReferenceData> {
  const { manifest, cacheDir } = options;
  const root = join(cacheDir, manifest.archive.sha256);
  await mkdir(cacheDir, { recursive: true });
  await removeOldWorkFolders(cacheDir, manifest.archive.sha256);

  if ((await verifyReferenceFiles(root, manifest)).length === 0)
    return { root, downloaded: false };

  const work = await mkdtemp(
    join(cacheDir, `${manifest.archive.sha256}.partial-`),
  );
  const archiveFile = join(work, "archive.tar.gz");
  const unpacked = join(work, "files");
  await mkdir(unpacked);
  try {
    await fetchReferenceArchive({
      access: options.access,
      objectKey: manifest.archive.objectKey,
      expected: manifest.archive,
      destFile: archiveFile,
      outboundHosts: options.outboundHosts,
      timeoutMs: options.timeoutMs,
      fetchImpl: options.fetchImpl,
    });
    // Only plain files and folders are unpacked. A link or device entry is dropped, and the check below then reports what is missing.
    await extract({
      file: archiveFile,
      cwd: unpacked,
      strict: true,
      filter: (_path, entry) =>
        "type" in entry &&
        (entry.type === "File" || entry.type === "Directory"),
    });
    const problems = await verifyReferenceFiles(unpacked, manifest);
    if (problems.length > 0) throw mismatchError(problems);

    // Put the new copy in place under the per-archive lock so two concurrent repairs never move aside a valid copy installed by the other.
    await withArchiveLock(cacheDir, manifest.archive.sha256, async () => {
      try {
        await rename(unpacked, root);
        return;
      } catch {
        if ((await verifyReferenceFiles(root, manifest)).length === 0) return;
        const aside = join(
          cacheDir,
          `${manifest.archive.sha256}.stale-${randomBytes(6).toString("hex")}`,
        );
        await rename(root, aside).catch((err: NodeJS.ErrnoException) => {
          if (err.code !== "ENOENT") throw err;
        });
        try {
          await rename(unpacked, root);
        } catch (retry) {
          if ((await verifyReferenceFiles(root, manifest)).length > 0)
            throw retry;
        }
        await rm(aside, { recursive: true, force: true });
      }
    });
    return { root, downloaded: true };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
