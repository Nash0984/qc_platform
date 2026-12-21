// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Downloads the reference data archive from the S3 compatible bucket (Neon object storage) with a signed GET, and checks its size and SHA-256 before it is kept.
 * @module reference_data_storage/fetch_reference_archive
 * @see X-21.1
 * @remarks
 * Data handled: reads the archive object (public policy sources and research files); the bucket credentials come from the environment and are never logged or returned.
 * Access: none - the server calls it at start-up. It only reads from the bucket (one GET); it never writes, lists or deletes.
 */
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { AwsClient } from "aws4fetch";
import { DomainError } from "../domain/errors.js";
import { guardFetch } from "../outbound.js";

/** What the server needs to read one bucket. The names of the environment values are the ones the AWS SDKs read, which Neon sets for a branch. */
export interface BucketAccess {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
}

const ENV_NAMES = [
  "AWS_ENDPOINT_URL_S3",
  "AWS_REGION",
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
] as const;

/** Reads the bucket credentials from the environment. Names every missing value at once and never prints a value. */
export function bucketAccessFromEnv(
  env: NodeJS.ProcessEnv,
  bucket: string,
): BucketAccess {
  const missing = ENV_NAMES.filter((name) => !env[name]);
  if (missing.length)
    throw new DomainError(
      "reference_bucket_credentials_missing",
      `Set ${missing.join(", ")} to read the reference data bucket.`,
      500,
    );
  return {
    endpoint: env.AWS_ENDPOINT_URL_S3!,
    region: env.AWS_REGION!,
    accessKeyId: env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY!,
    bucket,
  };
}

/** The object address in path style, which Neon object storage requires: endpoint, bucket, then the key with each part escaped. */
export function objectUrl(access: BucketAccess, objectKey: string): string {
  const key = objectKey.split("/").map(encodeURIComponent).join("/");
  let endpoint = access.endpoint;
  while (endpoint.endsWith("/")) endpoint = endpoint.slice(0, -1);
  return `${endpoint}/${encodeURIComponent(access.bucket)}/${key}`;
}

export interface FetchArchiveOptions {
  access: BucketAccess;
  objectKey: string;
  /** The size and SHA-256 the archive must have, from the manifest. */
  expected: { bytes: number; sha256: string };
  /** Where to write the archive. A file that fails the check is deleted. */
  destFile: string;
  /** The deployment's `outboundHosts` list (X-21.1). The bucket host must be on it. */
  outboundHosts: readonly string[];
  /** The whole download, headers and body, is stopped after this many milliseconds, so a bucket that stops sending cannot hold start-up forever. */
  timeoutMs: number;
  /** Tests pass a local fake. Production uses the global fetch. */
  fetchImpl?: typeof fetch;
}

/** Downloads the archive to `destFile`. Throws a plain error for a refused host, a bucket error status, or an archive that does not match the manifest. */
export async function fetchReferenceArchive(
  options: FetchArchiveOptions,
): Promise<void> {
  const { access, objectKey, expected, destFile, outboundHosts, timeoutMs } =
    options;
  const client = new AwsClient({
    accessKeyId: access.accessKeyId,
    secretAccessKey: access.secretAccessKey,
    region: access.region,
    service: "s3",
  });
  const guarded = guardFetch(outboundHosts, options.fetchImpl ?? fetch);
  const signed = await client.sign(objectUrl(access, objectKey), {
    method: "GET",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const response = await guarded(signed);
  if (!response.ok || !response.body) {
    throw new DomainError(
      "reference_archive_unavailable",
      `The bucket answered ${response.status} for ${objectKey}. Check the bucket name, the object key and the credentials.`,
      502,
    );
  }

  const hash = createHash("sha256");
  let bytes = 0;
  const count = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      bytes += chunk.length;
      // Stop at the size the manifest gives, so an object that is too large cannot fill the disk before it is refused.
      if (bytes > expected.bytes)
        return done(
          new DomainError(
            "reference_archive_mismatch",
            `The archive ${objectKey} is larger than the manifest says (${expected.bytes} bytes). The download was stopped and the file deleted.`,
            502,
          ),
        );
      hash.update(chunk);
      done(null, chunk);
    },
  });
  try {
    await pipeline(
      Readable.fromWeb(response.body as never),
      count,
      createWriteStream(destFile),
    );
  } catch (e) {
    await rm(destFile, { force: true });
    throw e;
  }
  if (bytes !== expected.bytes || hash.digest("hex") !== expected.sha256) {
    await rm(destFile, { force: true });
    throw new DomainError(
      "reference_archive_mismatch",
      `The archive ${objectKey} does not match the manifest (size or SHA-256). It was deleted. Rebuild the manifest or upload the archive again.`,
      502,
    );
  }
}
