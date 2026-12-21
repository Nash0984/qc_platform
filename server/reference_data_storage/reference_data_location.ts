// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Says where the reference data folders are right now: the repository, or the verified copy that start-up put in the cache folder. Readers ask it for a path each time they read, so a change at start-up reaches them.
 * @module reference_data_storage/reference_data_location
 * @remarks
 * Data handled: a folder path only; no file is read here.
 * Access: none - code calls it. Only start-up sets the folder.
 */
import { join } from "node:path";

const REPOSITORY_ROOT = join(import.meta.dirname, "..", "..");
let installedRoot: string | undefined;

/** Start-up calls this once with the verified copy. Pass undefined to go back to the repository copy (tests do). */
export function useReferenceDataRoot(root: string | undefined): void {
  installedRoot = root;
}

/** The folder that holds `research/`, `analysis/`, `settings/sources/` and `settings/screening/`. */
export function referenceDataRoot(): string {
  return installedRoot ?? REPOSITORY_ROOT;
}

/** A path under the reference data folder, such as `research/rules-mining/tax-rule-corrections.json`. */
export function referenceDataPath(relativePath: string): string {
  return join(referenceDataRoot(), relativePath);
}
