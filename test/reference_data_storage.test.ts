// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the reference data loader: the manifest rules, the file check, the signed download from a bucket, and the install step that unpacks and verifies the archive before it moves into place.
 * @module reference_data_storage.test
 * @see X-21.1
 * @remarks
 * Data handled: small made-up files in a temporary folder and a local test server on the loopback address; no real reference data and no real credentials.
 * Access: none - the server listens on a random local port for the length of each test, and every folder is removed after the test.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, test } from "node:test";
import { create } from "tar";
import {
  bucketAccessFromEnv,
  fetchReferenceArchive,
  objectUrl,
} from "../server/reference_data_storage/fetch_reference_archive.js";
import { describeReferenceFiles } from "../server/reference_data_storage/hash_reference_files.js";
import {
  referenceDataPath,
  referenceDataRoot,
  useReferenceDataRoot,
} from "../server/reference_data_storage/reference_data_location.js";
import { startReferenceData } from "../server/reference_data_storage/start_reference_data.js";
import { taxRuleCorrectionBundle } from "../server/rules/tax_rule_corrections.js";
import { installReferenceData } from "../server/reference_data_storage/install_reference_data.js";
import {
  parseReferenceManifest,
  type ReferenceManifest,
} from "../server/reference_data_storage/reference_manifest.js";
import { verifyReferenceFiles } from "../server/reference_data_storage/verify_reference_files.js";

/** A download limit long enough for a local fake bucket. */
const TEST_TIMEOUT_MS = 30_000;

const FILES: Record<string, string> = {
  "analysis/topology.json": '{"nodes":[]}\n',
  "research/rules-mining/corrections.json": '{"rows":[1,2,3]}\n',
  "settings/screening/lists/example.csv": "id,score\n1,0.5\n",
  "settings/sources/manifest.json": '{"sources":[]}\n',
  "settings/sources/rule.txt": "Paragraph one.\n",
};

const folders: string[] = [];
afterEach(async () => {
  for (const f of folders.splice(0))
    await rm(f, { recursive: true, force: true });
});

async function tempFolder(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "ref-data-"));
  folders.push(dir);
  return dir;
}

function writeFiles(root: string, files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}

/** A fixture tree, its archive (with the ./ prefix a real `tar` gives) and the manifest that matches both. */
async function fixture(files: Record<string, string> = FILES) {
  const root = await tempFolder();
  writeFiles(root, files);
  const archiveFile = join(await tempFolder(), "reference.tar.gz");
  await create({ gzip: true, file: archiveFile, cwd: root, portable: true }, [
    ".",
  ]);
  const archive = readFileSync(archiveFile);
  const manifest: ReferenceManifest = {
    archive: {
      objectKey: "reference-test.tar.gz",
      bytes: archive.length,
      sha256: createHash("sha256").update(archive).digest("hex"),
    },
    files: await describeReferenceFiles(root),
  };
  return { root, archive, manifest };
}

interface FakeBucket {
  base: string;
  host: string;
  requests: IncomingMessage[];
  close(): Promise<void>;
}

/** A local server that answers like a bucket: path style, and only for a request signed with the test key. */
async function fakeBucket(
  serve: (req: IncomingMessage, res: ServerResponse) => void,
): Promise<FakeBucket> {
  const requests: IncomingMessage[] = [];
  const server = createServer((req, res) => {
    requests.push(req);
    serve(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    base: `http://127.0.0.1:${port}`,
    host: `127.0.0.1:${port}`,
    requests,
    close: () =>
      new Promise((resolve) => server.close(() => resolve(undefined))),
  };
}

function bucketServing(archive: Buffer, bucket = "test-bucket") {
  return fakeBucket((req, res) => {
    const signed = String(req.headers.authorization ?? "").startsWith(
      "AWS4-HMAC-SHA256 Credential=testkey/",
    );
    if (!signed) return void res.writeHead(403).end("not signed");
    if (req.method !== "GET" || req.url !== `/${bucket}/reference-test.tar.gz`)
      return void res.writeHead(404).end("no such object");
    res.writeHead(200, { "content-length": archive.length }).end(archive);
  });
}

function accessFor(b: FakeBucket, bucket = "test-bucket") {
  return bucketAccessFromEnv(
    {
      AWS_ENDPOINT_URL_S3: b.base,
      AWS_REGION: "us-east-1",
      AWS_ACCESS_KEY_ID: "testkey",
      AWS_SECRET_ACCESS_KEY: "testsecret",
    },
    bucket,
  );
}

test("manifest: a good manifest parses; a repeated path, a path outside the folders, a .. path, a bad digest and an unsorted list are refused", async () => {
  const { manifest } = await fixture();
  const text = JSON.stringify(manifest);
  assert.equal(parseReferenceManifest(text).files.length, 5);

  const bad = (edit: (m: ReferenceManifest) => void, expected: RegExp) => {
    const copy = JSON.parse(text) as ReferenceManifest;
    edit(copy);
    assert.throws(() => parseReferenceManifest(JSON.stringify(copy)), expected);
  };
  bad((m) => void m.files.push(m.files[m.files.length - 1]), /listed twice/);
  bad(
    (m) => void (m.files[0].path = "server/config.ts"),
    /outside the reference data folders/,
  );
  bad(
    (m) => void (m.files[0].path = "research/../server/config.ts"),
    /no \.\./,
  );
  bad((m) => void (m.files[0].sha256 = "ABC"), /64 lower case hex/);
  bad((m) => void m.files.reverse(), /out of order/);
  assert.throws(() => parseReferenceManifest("{not json"), /not valid JSON/);
});

test("verify: a matching folder has no problems; a missing, extra, resized or changed file is each reported once", async () => {
  const { root, manifest } = await fixture();
  assert.deepEqual(await verifyReferenceFiles(root, manifest), []);

  await rm(join(root, "analysis/topology.json"));
  writeFileSync(
    join(root, "research/rules-mining/corrections.json"),
    '{"rows":[1,2,3,4]}\n',
  );
  writeFileSync(join(root, "settings/sources/rule.txt"), "Paragraph ONE.\n");
  writeFileSync(
    join(root, "settings/sources/stray.txt"),
    "not in the manifest",
  );
  assert.deepEqual(await verifyReferenceFiles(root, manifest), [
    { path: "analysis/topology.json", problem: "missing" },
    { path: "research/rules-mining/corrections.json", problem: "size_differs" },
    { path: "settings/sources/rule.txt", problem: "content_differs" },
    { path: "settings/sources/stray.txt", problem: "extra" },
  ]);
});

test("fetch: the request is signed, goes to the path style address, and the archive is kept when its size and SHA-256 match", async () => {
  const { archive, manifest } = await fixture();
  const bucket = await bucketServing(archive);
  const dest = join(await tempFolder(), "a.tar.gz");
  try {
    await fetchReferenceArchive({
      access: accessFor(bucket),
      objectKey: manifest.archive.objectKey,
      expected: manifest.archive,
      destFile: dest,
      outboundHosts: [bucket.host],
      timeoutMs: TEST_TIMEOUT_MS,
    });
    assert.deepEqual(readFileSync(dest), archive);
    assert.equal(bucket.requests.length, 1);
    assert.match(
      String(bucket.requests[0]?.headers.authorization),
      /^AWS4-HMAC-SHA256 Credential=testkey\//,
    );
    assert.equal(
      objectUrl(accessFor(bucket), "a dir/file name.tar.gz"),
      `${bucket.base}/test-bucket/a%20dir/file%20name.tar.gz`,
    );
  } finally {
    await bucket.close();
  }
});

test("fetch: a host that is not on outboundHosts is refused before any request is sent", async () => {
  const { archive, manifest } = await fixture();
  const bucket = await bucketServing(archive);
  try {
    await assert.rejects(
      fetchReferenceArchive({
        access: accessFor(bucket),
        objectKey: manifest.archive.objectKey,
        expected: manifest.archive,
        destFile: join(await tempFolder(), "a.tar.gz"),
        outboundHosts: [],
        timeoutMs: TEST_TIMEOUT_MS,
      }),
    );
    assert.equal(bucket.requests.length, 0);
  } finally {
    await bucket.close();
  }
});

test("fetch: a bucket error, a changed archive and a missing credential each stop with a plain message and keep no file", async () => {
  const { archive, manifest } = await fixture();
  const bucket = await bucketServing(archive);
  try {
    const dest = join(await tempFolder(), "a.tar.gz");
    const base = {
      access: accessFor(bucket),
      expected: manifest.archive,
      destFile: dest,
      outboundHosts: [bucket.host],
      timeoutMs: TEST_TIMEOUT_MS,
    };
    await assert.rejects(
      fetchReferenceArchive({ ...base, objectKey: "other.tar.gz" }),
      /answered 404 for other\.tar\.gz/,
    );
    await assert.rejects(
      fetchReferenceArchive({
        ...base,
        objectKey: manifest.archive.objectKey,
        expected: { ...manifest.archive, sha256: "0".repeat(64) },
      }),
      /does not match the manifest/,
    );
    assert.equal(existsSync(dest), false);
    assert.throws(
      () => bucketAccessFromEnv({ AWS_REGION: "us-east-1" }, "test-bucket"),
      /Set AWS_ENDPOINT_URL_S3, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY to read/,
    );
  } finally {
    await bucket.close();
  }
});

test("fetch: a redirect from the bucket is not followed", async () => {
  const { manifest } = await fixture();
  const bucket = await fakeBucket(
    (_req, res) =>
      void res
        .writeHead(302, { location: "http://127.0.0.1:1/elsewhere" })
        .end(),
  );
  try {
    await assert.rejects(
      fetchReferenceArchive({
        access: accessFor(bucket),
        objectKey: manifest.archive.objectKey,
        expected: manifest.archive,
        destFile: join(await tempFolder(), "a.tar.gz"),
        outboundHosts: [bucket.host],
        timeoutMs: TEST_TIMEOUT_MS,
      }),
    );
    assert.equal(bucket.requests.length, 1);
  } finally {
    await bucket.close();
  }
});

test("install: downloads, unpacks and verifies once, then reuses the verified copy without another request", async () => {
  const { archive, manifest } = await fixture();
  const bucket = await bucketServing(archive);
  const cacheDir = await tempFolder();
  const options = {
    manifest,
    access: accessFor(bucket),
    cacheDir,
    outboundHosts: [bucket.host],
    timeoutMs: TEST_TIMEOUT_MS,
  };
  try {
    const first = await installReferenceData(options);
    assert.equal(first.downloaded, true);
    assert.equal(first.root, join(cacheDir, manifest.archive.sha256));
    assert.deepEqual(await verifyReferenceFiles(first.root, manifest), []);
    assert.equal(
      readFileSync(join(first.root, "settings/sources/rule.txt"), "utf8"),
      FILES["settings/sources/rule.txt"],
    );

    const second = await installReferenceData(options);
    assert.equal(second.downloaded, false);
    assert.equal(bucket.requests.length, 1);
  } finally {
    await bucket.close();
  }
});

test("install: a cached file that was changed is replaced by a fresh download", async () => {
  const { archive, manifest } = await fixture();
  const bucket = await bucketServing(archive);
  const cacheDir = await tempFolder();
  const options = {
    manifest,
    access: accessFor(bucket),
    cacheDir,
    outboundHosts: [bucket.host],
    timeoutMs: TEST_TIMEOUT_MS,
  };
  try {
    const { root } = await installReferenceData(options);
    writeFileSync(join(root, "analysis/topology.json"), "tampered");
    const again = await installReferenceData(options);
    assert.equal(again.downloaded, true);
    assert.deepEqual(await verifyReferenceFiles(again.root, manifest), []);
    assert.equal(bucket.requests.length, 2);
  } finally {
    await bucket.close();
  }
});

test("install: an archive whose files differ from the manifest installs nothing and leaves no partial folder", async () => {
  const good = await fixture();
  const other = await fixture({
    ...FILES,
    "settings/sources/rule.txt": "Paragraph ONE.\n",
  });
  // The archive and its own size and digest are right, but one file inside differs from the manifest the server was given.
  const manifest: ReferenceManifest = {
    ...good.manifest,
    archive: other.manifest.archive,
  };
  const bucket = await bucketServing(other.archive);
  const cacheDir = await tempFolder();
  try {
    await assert.rejects(
      installReferenceData({
        manifest,
        access: accessFor(bucket),
        cacheDir,
        outboundHosts: [bucket.host],
        timeoutMs: TEST_TIMEOUT_MS,
      }),
      /1 reference file\(s\) do not match the manifest, for example settings\/sources\/rule\.txt \(content_differs\)/,
    );
    assert.equal(existsSync(join(cacheDir, manifest.archive.sha256)), false);
    assert.deepEqual(readdirSync(cacheDir), []);
  } finally {
    await bucket.close();
  }
});

test("verify: a link or a named pipe at a listed path is reported as not a file and is never followed or read", async () => {
  const { root, manifest } = await fixture();
  const listed = join(root, "settings/sources/rule.txt");
  // A link to a file with the same content would pass if the check followed it.
  const same = join(root, "settings/sources/same.txt");
  writeFileSync(same, FILES["settings/sources/rule.txt"]);
  await rm(listed);
  symlinkSync(same, listed);
  const pipe = join(root, "analysis/topology.json");
  await rm(pipe);
  execFileSync("mkfifo", [pipe]);
  assert.deepEqual(await verifyReferenceFiles(root, manifest), [
    { path: "analysis/topology.json", problem: "not_a_file" },
    { path: "settings/sources/rule.txt", problem: "not_a_file" },
    { path: "settings/sources/same.txt", problem: "extra" },
  ]);
});

test("fetch: an object larger than the manifest says is stopped and deleted, not stored in full", async () => {
  const { archive, manifest } = await fixture();
  const bucket = await bucketServing(
    Buffer.concat([archive, Buffer.alloc(4096)]),
  );
  const dest = join(await tempFolder(), "a.tar.gz");
  try {
    await assert.rejects(
      fetchReferenceArchive({
        access: accessFor(bucket),
        objectKey: manifest.archive.objectKey,
        expected: manifest.archive,
        destFile: dest,
        outboundHosts: [bucket.host],
        timeoutMs: TEST_TIMEOUT_MS,
      }),
      /larger than the manifest says/,
    );
    assert.equal(existsSync(dest), false);
  } finally {
    await bucket.close();
  }
});

test("install: two starts at once on one cache folder both finish with a whole copy and leave no work folder", async () => {
  const { archive, manifest } = await fixture();
  const bucket = await bucketServing(archive);
  const cacheDir = await tempFolder();
  const options = {
    manifest,
    access: accessFor(bucket),
    cacheDir,
    outboundHosts: [bucket.host],
    timeoutMs: TEST_TIMEOUT_MS,
  };
  try {
    const [a, b] = await Promise.all([
      installReferenceData(options),
      installReferenceData(options),
    ]);
    assert.equal(a.root, b.root);
    assert.deepEqual(await verifyReferenceFiles(a.root, manifest), []);
    assert.deepEqual(readdirSync(cacheDir), [manifest.archive.sha256]);
  } finally {
    await bucket.close();
  }
});

test("install: a work folder left by a crash is removed after an hour, and a copy that was changed is moved aside and replaced", async () => {
  const { archive, manifest } = await fixture();
  const bucket = await bucketServing(archive);
  const cacheDir = await tempFolder();
  const options = {
    manifest,
    access: accessFor(bucket),
    cacheDir,
    outboundHosts: [bucket.host],
    timeoutMs: TEST_TIMEOUT_MS,
  };
  try {
    const old = join(cacheDir, `${manifest.archive.sha256}.partial-crashed`);
    const fresh = join(cacheDir, `${manifest.archive.sha256}.partial-running`);
    for (const dir of [old, fresh]) {
      mkdirSync(dir);
      writeFileSync(join(dir, "archive.tar.gz"), "half");
    }
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    utimesSync(old, twoHoursAgo, twoHoursAgo);

    const { root } = await installReferenceData(options);
    writeFileSync(join(root, "research/rules-mining/corrections.json"), "x");
    const again = await installReferenceData(options);
    assert.equal(again.downloaded, true);
    assert.deepEqual(await verifyReferenceFiles(again.root, manifest), []);
    assert.deepEqual(readdirSync(cacheDir).sort(), [
      `${manifest.archive.sha256}`,
      `${manifest.archive.sha256}.partial-running`,
    ]);
  } finally {
    await bucket.close();
  }
});

test("fetch: a bucket that accepts the request and then stops sending is given up on at the time limit, and no file is left", async () => {
  const { manifest } = await fixture();
  const bucket = await fakeBucket((_req, res) => {
    res.writeHead(200, { "content-length": String(manifest.archive.bytes) });
    res.write(Buffer.alloc(10));
    // The response is never finished.
  });
  const dest = join(await tempFolder(), "a.tar.gz");
  try {
    await assert.rejects(
      fetchReferenceArchive({
        access: accessFor(bucket),
        objectKey: manifest.archive.objectKey,
        expected: manifest.archive,
        destFile: dest,
        outboundHosts: [bucket.host],
        timeoutMs: 300,
      }),
      /time|abort/i,
    );
    assert.equal(existsSync(dest), false);
  } finally {
    bucket.requests.forEach((r) => r.socket.destroy());
    await bucket.close();
  }
});

test("install: a verified copy that another start-up put in place during the download is kept, not moved aside", async () => {
  const { archive, manifest } = await fixture();
  const bucket = await bucketServing(archive);
  const cacheDir = await tempFolder();
  const options = {
    manifest,
    access: accessFor(bucket),
    cacheDir,
    outboundHosts: [bucket.host],
    timeoutMs: TEST_TIMEOUT_MS,
  };
  const root = join(cacheDir, manifest.archive.sha256);
  let inodeBefore = 0;
  let nested: Promise<unknown> | undefined;
  // While this start-up downloads, a second start-up finishes its own install into the same folder.
  const racing: typeof fetch = async (input, init) => {
    nested = installReferenceData(options).then(() => {
      inodeBefore = statSync(root).ino;
    });
    await nested;
    return fetch(input, init);
  };
  try {
    const result = await installReferenceData({
      ...options,
      fetchImpl: racing,
    });
    assert.equal(result.root, root);
    assert.deepEqual(await verifyReferenceFiles(root, manifest), []);
    assert.equal(
      statSync(root).ino,
      inodeBefore,
      "the verified copy was not replaced",
    );
    assert.deepEqual(
      readdirSync(cacheDir).filter((name) => name.includes(".stale-")),
      [],
    );
  } finally {
    await bucket.close();
  }
});

test("location: readers use the repository copy until start-up sets a folder, and again after it is cleared", () => {
  useReferenceDataRoot(undefined);
  const repository = referenceDataRoot();
  assert.equal(
    referenceDataPath("research/x.json"),
    join(repository, "research/x.json"),
  );
  useReferenceDataRoot("/var/cache/qc/abc");
  assert.equal(
    referenceDataPath("settings/sources/manifest.json"),
    "/var/cache/qc/abc/settings/sources/manifest.json",
  );
  useReferenceDataRoot(undefined);
  assert.equal(referenceDataRoot(), repository);
});

test("start: source repo changes nothing and downloads nothing", async () => {
  const result = await startReferenceData(
    {
      referenceDataStorage: { source: "repo", timeoutSeconds: 600 },
      outboundHosts: [],
    },
    {},
  );
  assert.equal(result.source, "repo");
  assert.equal(result.downloaded, false);
  assert.equal(result.root, referenceDataRoot());
});

test("start: source bucket without a bucket name or cache folder refuses with a plain message", async () => {
  await assert.rejects(
    startReferenceData(
      {
        referenceDataStorage: { source: "bucket", timeoutSeconds: 600 },
        outboundHosts: [],
      },
      {},
    ),
    /Set bucket and cacheDir/,
  );
});

test("start: source bucket without credentials names every missing value and no value", async () => {
  await assert.rejects(
    startReferenceData(
      {
        referenceDataStorage: {
          source: "bucket",
          bucket: "qc-reference-data",
          cacheDir: await tempFolder(),
          timeoutSeconds: 600,
        },
        outboundHosts: [],
      },
      {},
    ),
    /AWS_ENDPOINT_URL_S3, AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY/,
  );
});

test("start: source bucket installs the verified copy and the readers then read from it, not from the repository", async () => {
  const { archive, manifest } = await fixture();
  const bucket = await bucketServing(archive);
  const cacheDir = await tempFolder();
  const access = accessFor(bucket);
  const env = {
    AWS_ENDPOINT_URL_S3: access.endpoint,
    AWS_REGION: access.region,
    AWS_ACCESS_KEY_ID: access.accessKeyId,
    AWS_SECRET_ACCESS_KEY: access.secretAccessKey,
  };
  try {
    const result = await startReferenceData(
      {
        referenceDataStorage: {
          source: "bucket",
          bucket: access.bucket,
          cacheDir,
          timeoutSeconds: 30,
        },
        outboundHosts: [bucket.host],
      },
      env,
      { manifest },
    );
    assert.equal(result.source, "bucket");
    assert.equal(result.downloaded, true);
    assert.equal(result.root, join(cacheDir, manifest.archive.sha256));
    assert.equal(referenceDataRoot(), result.root);
    assert.equal(
      readFileSync(referenceDataPath("settings/sources/rule.txt"), "utf8"),
      FILES["settings/sources/rule.txt"],
    );
  } finally {
    useReferenceDataRoot(undefined);
    await bucket.close();
  }
});

test("location: a reader that cached the repository copy reads again when start-up changes the folder", async () => {
  useReferenceDataRoot(undefined);
  // The repository copy lists corrections, so with no captured rules the bundle refuses. This also fills the cache.
  assert.throws(
    () => taxRuleCorrectionBundle([]),
    /corrected proposal for .* is unavailable/,
  );
  const root = await tempFolder();
  mkdirSync(join(root, "research/rules-mining"), { recursive: true });
  writeFileSync(
    join(root, "research/rules-mining/tax-rule-corrections.json"),
    JSON.stringify({ corrections: [] }),
  );
  try {
    useReferenceDataRoot(root);
    assert.deepEqual(taxRuleCorrectionBundle([]), []);
  } finally {
    useReferenceDataRoot(undefined);
  }
});
