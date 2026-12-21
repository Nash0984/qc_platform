// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the reference files in a directory against the manifest: every listed file is there with the right size and SHA-256, and no other file is.
 * @module reference_data_storage/verify_reference_files
 * @remarks
 * Data handled: reads the reference files; reports paths and the kind of problem, never file contents.
 * Access: none - callers choose the directory; the function writes nothing.
 */
import { stat } from "node:fs/promises";
import { join } from "node:path";
import {
  listReferenceEntries,
  mapInParallel,
  sha256OfFile,
} from "./hash_reference_files.js";
import { comparePaths, type ReferenceManifest } from "./reference_manifest.js";

export interface ReferenceFileProblem {
  path: string;
  problem:
    "missing" | "extra" | "not_a_file" | "size_differs" | "content_differs";
}

/** The problems found, in path order. An empty list means the directory matches the manifest exactly. */
export async function verifyReferenceFiles(
  root: string,
  manifest: ReferenceManifest,
): Promise<ReferenceFileProblem[]> {
  const entries = await listReferenceEntries(root);
  const present = new Set(entries.files);
  const others = new Set(entries.others);
  const listed = new Set(manifest.files.map((f) => f.path));
  const problems: ReferenceFileProblem[] = [];
  // A link, pipe or device is never reference data, even at a path the manifest lists. It is not followed or read.
  for (const path of entries.others)
    problems.push({ path, problem: "not_a_file" });
  for (const path of present)
    if (!listed.has(path)) problems.push({ path, problem: "extra" });

  const checked = await mapInParallel(
    manifest.files,
    async (file): Promise<ReferenceFileProblem | null> => {
      if (!present.has(file.path))
        // A link at this path is already reported as not_a_file; do not report it twice.
        return others.has(file.path)
          ? null
          : { path: file.path, problem: "missing" };
      const size = (await stat(join(root, file.path))).size;
      if (size !== file.bytes)
        return { path: file.path, problem: "size_differs" };
      if ((await sha256OfFile(join(root, file.path))) !== file.sha256)
        return { path: file.path, problem: "content_differs" };
      return null;
    },
  );
  for (const problem of checked) if (problem) problems.push(problem);
  return problems.sort((a, b) => comparePaths(a.path, b.path));
}
