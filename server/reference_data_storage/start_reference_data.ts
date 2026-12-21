// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Start-up step for the reference data: with `referenceDataStorage.source` set to `repo` it changes nothing. With `bucket` it installs the verified copy from the bucket and points the readers at it.
 * @module reference_data_storage/start_reference_data
 * @see X-21.1
 * @remarks
 * Data handled: reads the manifest and the bucket credentials from the environment; never prints a credential.
 * Access: none - `server/server.ts` calls it once before the server listens.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AgencyConfig } from "../config.js";
import { DomainError } from "../domain/errors.js";
import { bucketAccessFromEnv } from "./fetch_reference_archive.js";
import { installReferenceData } from "./install_reference_data.js";
import {
  referenceDataRoot,
  useReferenceDataRoot,
} from "./reference_data_location.js";
import {
  parseReferenceManifest,
  type ReferenceManifest,
} from "./reference_manifest.js";

const MANIFEST_FILE = "settings/reference_data_manifest.json";

export interface StartedReferenceData {
  source: "repo" | "bucket";
  root: string;
  /** True when this start downloaded the archive. */
  downloaded: boolean;
}

/** Applies `cfg.referenceDataStorage`. Throws a plain error when the bucket copy cannot be installed, so the server does not start on missing data. */
export async function startReferenceData(
  cfg: Pick<AgencyConfig, "referenceDataStorage" | "outboundHosts">,
  env: NodeJS.ProcessEnv,
  options: { manifest?: ReferenceManifest; fetchImpl?: typeof fetch } = {},
): Promise<StartedReferenceData> {
  const storage = cfg.referenceDataStorage;
  if (storage.source === "repo") {
    useReferenceDataRoot(undefined);
    return { source: "repo", root: referenceDataRoot(), downloaded: false };
  }
  if (!storage.bucket || !storage.cacheDir)
    throw new DomainError(
      "reference_storage_not_set",
      "Set bucket and cacheDir in referenceDataStorage to read the reference data from the bucket.",
      500,
    );
  const manifest =
    options.manifest ??
    parseReferenceManifest(
      readFileSync(
        join(import.meta.dirname, "..", "..", MANIFEST_FILE),
        "utf8",
      ),
    );
  const installed = await installReferenceData({
    manifest,
    access: bucketAccessFromEnv(env, storage.bucket),
    cacheDir: storage.cacheDir,
    outboundHosts: cfg.outboundHosts,
    timeoutMs: storage.timeoutSeconds * 1000,
    fetchImpl: options.fetchImpl,
  });
  useReferenceDataRoot(installed.root);
  return { source: "bucket", ...installed };
}
