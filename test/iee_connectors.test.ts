// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Failure-injection tests for the eligibility-system connectors and readers: refused connection, 5xx, no body, slow start, stalled or oversize body (also through Node's own fetch against a local server), path escape, symlink, truncated or wrongly encoded file, credential leaks, and the circuit breaker.
 * @module iee_connectors.test
 * @see docs/IEE_ADAPTERS_DESIGN.md (Conformance suite and failure injection)
 * @remarks
 * Data handled: synthetic test data only; test doubles or a local server stand in for every remote source.
 * Access: none - tests.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync, symlinkSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import {
  uploadConnector,
  pathConnector,
  httpConnector,
  sftpConnector,
  type SftpReadClient,
  CircuitBreaker,
  ConnectorError,
  redact,
  type FetchLike,
} from "../server/iee/connector.js";
import { readDelimited, ExtractRefused } from "../server/iee/readers.js";
import { generate, CASE_COLUMNS } from "./iee/composite.js";

const O = { timeoutMs: 80, maxBytes: 1_000_000 };
const code = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e) => (e instanceof ConnectorError ? e.code : `other:${e}`),
  );
const body = (chunks: string[], gapMs = 0): AsyncIterable<Uint8Array> => ({
  async *[Symbol.asyncIterator]() {
    for (const c of chunks) {
      if (gapMs) await new Promise((r) => setTimeout(r, gapMs));
      yield Buffer.from(c);
    }
  },
});
const ok =
  (chunks: string[], gap = 0): FetchLike =>
  async () => ({ ok: true, status: 200, body: body(chunks, gap) });

test("upload: returns the text, refuses over the size limit", async () => {
  assert.equal(await uploadConnector("f", "abc").read(O), "abc");
  assert.equal(
    await code(uploadConnector("f", "abcdef").read({ ...O, maxBytes: 3 })),
    "too_large",
  );
});

test("http: a good transfer, a refused connection, a 5xx, no body, a slow start, a stalled body and an oversize body each fail with their own reason", async () => {
  const url = "https://ee.example.test/extract";
  assert.equal(
    await httpConnector({ url, fetchImpl: ok(["a|b\n", "1|2\n"]) }).read(O),
    "a|b\n1|2\n",
  );
  assert.equal(
    await code(
      httpConnector({
        url,
        fetchImpl: async () => {
          throw new Error("ECONNREFUSED");
        },
      }).read(O),
    ),
    "refused",
  );
  assert.equal(
    await code(
      httpConnector({
        url,
        fetchImpl: async () => ({ ok: false, status: 503, body: null }),
      }).read(O),
    ),
    "http_error",
  );
  assert.equal(
    await code(
      httpConnector({
        url,
        fetchImpl: async () => ({ ok: true, status: 200, body: null }),
      }).read(O),
    ),
    "http_error",
  );
  assert.equal(
    await code(
      httpConnector({
        url,
        fetchImpl: (_u, i) =>
          new Promise((_, rej) =>
            i.signal.addEventListener("abort", () =>
              rej(Object.assign(new Error("aborted"), { name: "AbortError" })),
            ),
          ),
      }).read(O),
    ),
    "timeout",
  );
  assert.equal(
    await code(
      httpConnector({ url, fetchImpl: ok(["x", "y", "z"], 60) }).read(O),
    ),
    "timeout",
  );
  assert.equal(
    await code(
      httpConnector({
        url,
        fetchImpl: ok(["x".repeat(50), "y".repeat(50)]),
      }).read({ ...O, maxBytes: 60 }),
    ),
    "too_large",
  );
});

test("http: with Node's own fetch, a good transfer, a 5xx, a refused connection, a stalled body and an oversize body each give their own reason", async () => {
  // A local server stands in for the eligibility system, so the bundled fetch (undici) streams, aborts and refuses for real.
  const STALL_MS = 300;
  const LONG_MS = 5_000;
  const UNAVAILABLE = 503;
  const BIG_BYTES = 200;
  const LIMIT_BYTES = 1_000;
  const SMALL_LIMIT_BYTES = 100;
  const server = createServer((req, res) => {
    if (req.url === "/ok") {
      res.write("a|b\n");
      res.end("1|2\n");
    } else if (req.url === "/down") {
      res.writeHead(UNAVAILABLE).end();
    } else if (req.url === "/stall") {
      res.write("a|b\n");
    } else res.end("x".repeat(BIG_BYTES));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  const local: FetchLike = (u, init) =>
    fetch(`http://127.0.0.1:${port}${new URL(u).pathname}`, init);
  const read = (
    path: string,
    o = { timeoutMs: LONG_MS, maxBytes: LIMIT_BYTES },
  ) =>
    httpConnector({
      url: `https://ee.example.test${path}`,
      fetchImpl: local,
    }).read(o);
  try {
    assert.equal(await read("/ok"), "a|b\n1|2\n");
    assert.equal(await code(read("/down")), "http_error");
    assert.equal(
      await code(
        read("/stall", { timeoutMs: STALL_MS, maxBytes: LIMIT_BYTES }),
      ),
      "timeout",
    );
    assert.equal(
      await code(
        read("/big", { timeoutMs: LONG_MS, maxBytes: SMALL_LIMIT_BYTES }),
      ),
      "too_large",
    );
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
  assert.equal(await code(read("/ok")), "refused");
});

test("http: only https, and a missing setting fails closed rather than using a default", () => {
  assert.throws(
    () => httpConnector({ url: "http://x.example.test/a", fetchImpl: ok([]) }),
    (e: { code?: string }) => e.code === "bad_config",
  );
  assert.throws(
    () => httpConnector({ url: "", fetchImpl: ok([]) }),
    (e: { code?: string }) => e.code === "bad_config",
  );
  assert.throws(
    () => pathConnector({ root: "", file: "a" }),
    (e: { code?: string }) => e.code === "bad_config",
  );
  assert.throws(
    () => sftpConnector({ host: "h", path: "", client: {} as never }),
    (e: { code?: string }) => e.code === "bad_config",
  );
});

test("path: reads inside the folder; refuses .., absolute paths and symlinks; says not found; refuses oversize", async () => {
  const root = mkdtempSync(join(tmpdir(), "iee-"));
  const out = mkdtempSync(join(tmpdir(), "iee-out-"));
  writeFileSync(join(root, "a.txt"), "hello");
  writeFileSync(join(out, "secret.txt"), "nope");
  mkdirSync(join(root, "d"));
  symlinkSync(join(out, "secret.txt"), join(root, "link.txt"));
  assert.equal(await pathConnector({ root, file: "a.txt" }).read(O), "hello");
  assert.equal(
    await code(
      pathConnector({
        root,
        file: "../" + out.split("/").pop() + "/secret.txt",
      }).read(O),
    ),
    "path_escape",
  );
  assert.equal(
    await code(pathConnector({ root, file: join(out, "secret.txt") }).read(O)),
    "path_escape",
  );
  assert.equal(
    await code(pathConnector({ root, file: "link.txt" }).read(O)),
    "path_escape",
  );
  assert.equal(
    await code(pathConnector({ root, file: "missing.txt" }).read(O)),
    "not_found",
  );
  assert.equal(
    await code(pathConnector({ root, file: "d" }).read(O)),
    "not_found",
  );
  assert.equal(
    await code(
      pathConnector({ root, file: "a.txt" }).read({ ...O, maxBytes: 2 }),
    ),
    "too_large",
  );
  assert.equal(
    await code(
      pathConnector({ root: join(root, "nope"), file: "a.txt" }).read(O),
    ),
    "bad_config",
  );
});

test("sftp: reads through a read-only client; timeout, transport failure and oversize are distinct; the client interface has no way to write", async () => {
  const mk = (readFile: SftpReadClient["readFile"]) =>
    sftpConnector({
      host: "sftp.example.test",
      path: "/out/cases.txt",
      client: { readFile },
    });
  assert.equal(await mk(async () => Buffer.from("data")).read(O), "data");
  assert.equal(await code(mk(() => new Promise(() => {})).read(O)), "timeout");
  assert.equal(
    await code(
      mk(async () => {
        throw new Error("auth failed for user bob password hunter2");
      }).read(O),
    ),
    "transport_error",
  );
  assert.equal(
    await code(mk(async () => Buffer.alloc(50)).read({ ...O, maxBytes: 10 })),
    "too_large",
  );
  const err = await mk(async () => {
    throw new Error("login failed password hunter2");
  })
    .read(O)
    .then(
      () => new Error("did not fail"),
      (e) => e as Error,
    );
  assert.ok(!err.message.includes("hunter2"));
});

test("errors never carry credentials: userinfo, query strings, tokens and long opaque strings are removed", () => {
  const opaque = randomBytes(24).toString("hex");
  const s = redact(
    `GET https://bob:pw@host.example.test/x?token=abc123&k=1 failed, Bearer tok_${opaque} password=hunter2`,
  );
  for (const leak of ["bob", ":pw", "abc123", "hunter2", opaque])
    assert.ok(!s.includes(leak), leak);
});

test("circuit breaker: opens after repeated failures, refuses without calling the source, tries once after the cool-down and closes on success", async () => {
  let t = 0;
  let calls = 0;
  const b = new CircuitBreaker(2, 1000, () => t);
  const bad = () => {
    calls++;
    return Promise.reject(new ConnectorError("refused", "x"));
  };
  await code(b.run(bad));
  await code(b.run(bad));
  assert.equal(b.state, "open");
  assert.equal(await code(b.run(bad)), "circuit_open");
  assert.equal(calls, 2);
  t = 1500;
  assert.equal(b.state, "half_open");
  assert.equal(await code(b.run(bad)), "refused");
  assert.equal(b.state, "open");
  t = 3000;
  assert.equal(await b.run(async () => "fine"), "fine");
  assert.equal(b.state, "closed");
});

test("what arrives damaged is refused whole: truncated file, wrong encoding, wrong header, and a stream cut mid-file", async () => {
  const g = generate("dmg", 6);
  const read = (t: string, trailerCount?: number) =>
    readDelimited(t, { delimiter: "|", columns: CASE_COLUMNS, trailerCount });
  assert.throws(
    () => read(g.cases, 7),
    (e) => e instanceof ExtractRefused && e.reason === "trailer_count_mismatch",
  );
  assert.throws(
    () => read(g.cases.slice(0, 40), 6),
    (e) => e instanceof ExtractRefused,
  );
  assert.throws(
    () =>
      read(g.cases.slice(0, g.cases.lastIndexOf("\n", g.cases.length - 40)), 6),
    (e) => e instanceof ExtractRefused && e.reason === "trailer_count_mismatch",
  );
  assert.throws(
    () => read(Buffer.from(g.cases, "utf16le").toString("utf8")),
    (e) => e instanceof ExtractRefused,
  );
  assert.throws(
    () => read(g.cases.replace("CASE_NO", "CASE_ID")),
    (e) => e instanceof ExtractRefused && e.reason === "header_mismatch",
  );
  assert.equal(
    await code(
      httpConnector({
        url: "https://ee.example.test/x",
        fetchImpl: ok([g.cases.slice(0, 80), g.cases.slice(80)], 60),
      }).read({ ...O, timeoutMs: 100 }),
    ),
    "timeout",
  );
});

test("the connector surface is read-only: no write, delete or acknowledge exists on any connector", () => {
  const root = mkdtempSync(join(tmpdir(), "iee-"));
  for (const c of [
    uploadConnector("f", ""),
    pathConnector({ root, file: "a" }),
    httpConnector({ url: "https://a.example.test", fetchImpl: ok([]) }),
    sftpConnector({
      host: "h",
      path: "/p",
      client: { readFile: async () => new Uint8Array() },
    }),
  ])
    assert.deepEqual(Object.keys(c).sort(), ["kind", "label", "read"]);
});

test("pathConnector refuses a symlinked parent directory pointing outside root (SEC-122)", async () => {
  const root = mkdtempSync(join(tmpdir(), "iee-root-"));
  const outside = mkdtempSync(join(tmpdir(), "iee-out-"));
  writeFileSync(join(outside, "secret.csv"), "CASE_NO\n1\n");
  symlinkSync(outside, join(root, "linked"));
  assert.equal(
    await code(pathConnector({ root, file: "linked/secret.csv" }).read(O)),
    "path_escape",
  );
});
