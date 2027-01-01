// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Tests uploads against a stand-in ClamAV server and, during the verified preview startup, the real loopback ClamAV TLS scanner: clean files are stored, EICAR is refused before storage, unavailable scanners fail closed, and production must name a TLS scanner on outboundHosts.
 * @module virus_scan.test
 * @remarks
 * Data handled: isolated test records and fabricated document bytes, including the harmless EICAR test string.
 * Access: uploads run as an explicitly created reviewer in a disposable database; live scanner integration is restricted to the local preview TLS endpoint.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server, type Socket } from "node:net";
import { once } from "node:events";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSecureContext, createServer as createTlsServer } from "node:tls";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { DocumentService } from "../server/domain/documents/service.js";
import {
  readReply,
  scanForViruses,
  type DocumentScanner,
} from "../server/domain/documents/virus_scan.js";
import {
  AgencyConfigSchema,
  loadStateConfig,
  validateInvariants,
} from "../server/config.js";
import { checkOutbound } from "../server/outbound.js";
import { runInPracticeSandbox } from "../server/practice/sandbox_context.js";

/** The EICAR test string: every virus scanner reports it as a virus, and it does no harm (eicar.org). */
const EICAR =
  "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";
const SIGNATURE = "Eicar-Test-Signature";
/** clamd INSTREAM: each chunk starts with its length as a 4-byte big-endian number. */
const LENGTH_BYTES = 4;
const COMMAND = "zINSTREAM\0";
/** Scan time limits: long enough for a local stand-in, short enough that a silent one fails fast. */
const SCAN_MS = 5000;
const SHORT_MS = 2000;
/** A scan that waits on a stuck scanner must end soon after its time limit, not run on. */
const SLACK_MS = 1000;
/** A file larger than one 64 KiB INSTREAM chunk, so the stand-in must join several chunks. */
const BIG_BYTES = 200_000;
/** Days the throwaway test certificate is valid. */
const CERT_DAYS = 1;
const PROD_MS = 30_000;
/** HTTP statuses the upload must answer with. */
const UNPROCESSABLE = 422;
const UNAVAILABLE = 503;
/** The sign-in level the principal holds. */
const SIGN_IN_LEVEL = 2;

/** The file inside an INSTREAM request that starts at `at`, or null while more bytes are due. */
function instreamFile(
  buf: Buffer,
  at: number,
  parts: Buffer[] = [],
): Buffer | null {
  if (buf.length < at + LENGTH_BYTES) return null;
  const n = buf.readUInt32BE(at);
  if (n === 0) return Buffer.concat(parts);
  const end = at + LENGTH_BYTES + n;
  if (buf.length < end) return null;
  return instreamFile(buf, end, [
    ...parts,
    buf.subarray(at + LENGTH_BYTES, end),
  ]);
}

/**
 * A stand-in ClamAV server on a free local port. It reads a clamd INSTREAM request (zINSTREAM, then chunks each led by a
 * 4-byte length, ended by a zero length) and answers the way clamd does: "stream: OK" or "stream: <name> FOUND".
 * With silent set, it reads the request and closes without an answer. With hang set, it reads the request and keeps
 * the connection open with no answer, the way a stuck scanner does. With noNul set, it answers "stream: OK" without
 * the closing NUL byte and closes, the way a cut-off reply looks.
 */
async function fakeClamd(
  opts: { silent?: boolean; hang?: boolean; noNul?: boolean } = {},
) {
  const seen: Buffer[] = [];
  const server: Server = createServer((sock: Socket) => {
    let buf = Buffer.alloc(0);
    sock.on("data", (d: Buffer) => {
      buf = Buffer.concat([buf, d]);
      const start = buf.indexOf(COMMAND);
      if (start < 0) return;
      const file = instreamFile(buf, start + COMMAND.length);
      if (!file) return;
      seen.push(file);
      if (opts.hang) return;
      if (opts.noNul) {
        sock.end("stream: OK");
        return;
      }
      if (opts.silent) {
        sock.destroy();
        return;
      }
      sock.end(
        file.includes(EICAR) ? `stream: ${SIGNATURE} FOUND\0` : "stream: OK\0",
      );
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = (server.address() as { port: number }).port;
  return {
    url: `tcp://127.0.0.1:${port}`,
    host: `127.0.0.1:${port}`,
    seen,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

test("the scanner answers clean for a plain file and names the virus for the EICAR test file", async () => {
  const c = await fakeClamd();
  try {
    const setting = { url: c.url, timeoutMs: SCAN_MS };
    assert.deepEqual(
      await scanForViruses(Buffer.from("%PDF-1.4 a"), setting, [c.host]),
      { outcome: "clean" },
    );
    const r = await scanForViruses(Buffer.from(EICAR), setting, [c.host]);
    assert.equal(r.outcome, "virus_found");
    assert.ok(
      r.outcome === "virus_found" && r.signatures.includes(SIGNATURE),
      "the virus name comes back",
    );
    assert.equal(
      c.seen.at(-1)!.toString(),
      EICAR,
      "the scanner got every byte",
    );
  } finally {
    await c.close();
  }
});

test("no answer, no server and a host off outboundHosts all stop the scan", async () => {
  const silent = await fakeClamd({ silent: true });
  try {
    assert.equal(
      (
        await scanForViruses(
          Buffer.from("a"),
          { url: silent.url, timeoutMs: SHORT_MS },
          [silent.host],
        )
      ).outcome,
      "unavailable",
      "a closed connection with no answer",
    );
  } finally {
    await silent.close();
  }
  const gone = await fakeClamd();
  await gone.close();
  assert.equal(
    (
      await scanForViruses(
        Buffer.from("a"),
        { url: gone.url, timeoutMs: SHORT_MS },
        [gone.host],
      )
    ).outcome,
    "unavailable",
    "nothing listening",
  );
  await assert.rejects(
    scanForViruses(
      Buffer.from("a"),
      { url: gone.url, timeoutMs: SHORT_MS },
      [],
    ),
    // The refusal names outboundHosts: matches "... add it to outboundHosts in deployment.json", rejects "connection refused".
    /outboundHosts/,
  );
});

test("a scanner that keeps the connection open and never answers ends the scan at its time limit", async () => {
  const stuck = await fakeClamd({ hang: true });
  try {
    const started = Date.now();
    assert.equal(
      (
        await scanForViruses(
          Buffer.from("a"),
          { url: stuck.url, timeoutMs: SHORT_MS },
          [stuck.host],
        )
      ).outcome,
      "unavailable",
    );
    assert.ok(Date.now() - started < SHORT_MS + SLACK_MS);
  } finally {
    await stuck.close();
  }
});

test("a file larger than one chunk arrives whole, and only a clear OK or FOUND reply counts", async () => {
  const c = await fakeClamd();
  try {
    const big = Buffer.alloc(BIG_BYTES, "q");
    assert.deepEqual(
      await scanForViruses(big, { url: c.url, timeoutMs: SCAN_MS }, [c.host]),
      { outcome: "clean" },
    );
    assert.ok(c.seen.at(-1)!.equals(big));
  } finally {
    await c.close();
  }
  assert.deepEqual(readReply("stream: OK\0"), { outcome: "clean" });
  assert.deepEqual(readReply("stream: Win.Test.EICAR_HDB-1 FOUND\0"), {
    outcome: "virus_found",
    signatures: ["Win.Test.EICAR_HDB-1"],
  });
  ["INSTREAM size limit exceeded. ERROR\0", "", "stream: OK ERROR"].forEach(
    (r) => assert.equal(readReply(r).outcome, "unavailable", r),
  );
});

test("a reply cut off before its closing NUL byte is no answer", async () => {
  const c = await fakeClamd({ noNul: true });
  try {
    assert.equal(
      (
        await scanForViruses(
          Buffer.from("a"),
          { url: c.url, timeoutMs: SHORT_MS },
          [c.host],
        )
      ).outcome,
      "unavailable",
    );
  } finally {
    await c.close();
  }
});

test("over TLS the scanner gets the host name (SNI), an untrusted certificate stops the scan, and an IP address gets no SNI and no crash", async () => {
  // A throwaway self-signed certificate for "localhost", made with openssl. No trusted authority signed it, so the scan must refuse it.
  const dir = mkdtempSync(join(tmpdir(), "qcp-tls-"));
  try {
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-subj",
        "/CN=localhost",
        "-addext",
        "subjectAltName=DNS:localhost,IP:127.0.0.1",
        "-days",
        String(CERT_DAYS),
        "-keyout",
        join(dir, "key.pem"),
        "-out",
        join(dir, "cert.pem"),
      ],
      { stdio: "ignore" },
    );
    const ctx = {
      key: readFileSync(join(dir, "key.pem")),
      cert: readFileSync(join(dir, "cert.pem")),
    };
    const names: string[] = [];
    let handshakes = 0;
    const server = createTlsServer(
      {
        ...ctx,
        SNICallback: (name, cb) => {
          names.push(name);
          cb(null, createSecureContext(ctx));
        },
      },
      (sock) => {
        sock.once("data", () => sock.end("stream: OK\0"));
      },
    );
    server.on("secureConnection", () => (handshakes += 1));
    server.on("tlsClientError", () => undefined);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const port = (server.address() as { port: number }).port;
    try {
      const outcomes = await Promise.all(
        ["localhost", "127.0.0.1"].map(async (host) => [
          host,
          (
            await scanForViruses(
              Buffer.from("a"),
              { url: `tls://${host}:${port}`, timeoutMs: SHORT_MS },
              [`${host}:${port}`],
            )
          ).outcome,
        ]),
      );
      assert.deepEqual(outcomes, [
        ["localhost", "unavailable"],
        ["127.0.0.1", "unavailable"],
      ]);
      assert.deepEqual(
        names,
        ["localhost"],
        "SNI sent for the name, not for the IP address",
      );
      assert.equal(
        handshakes,
        0,
        "the client refused the untrusted certificate",
      );
      const prevCa = process.env.QCP_CA_BUNDLE_PEM;
      process.env.QCP_CA_BUNDLE_PEM = ctx.cert.toString("utf8");
      try {
        assert.deepEqual(
          await scanForViruses(
            Buffer.from("a"),
            { url: `tls://localhost:${port}`, timeoutMs: SHORT_MS },
            [`localhost:${port}`],
          ),
          { outcome: "clean" },
        );
      } finally {
        if (prevCa === undefined) delete process.env.QCP_CA_BUNDLE_PEM;
        else process.env.QCP_CA_BUNDLE_PEM = prevCa;
      }
      assert.equal(handshakes, 1, "the client verified the pinned CA bundle");
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("upload: a clean file is saved; a virus is refused, logged and never stored; a silent scanner refuses the upload", async () => {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e);
  const r1 = await e.auth.principalOf(
    scenario.ids.reviewerOne,
    SIGN_IN_LEVEL,
    new Date(),
  );
  const caseId = (await e.svc.list(r1))[0].id;
  const docsWith = (url: string, host: string) =>
    new DocumentService(
      e.db,
      {
        ...e.cfg,
        outboundHosts: [...e.cfg.outboundHosts, host],
        documents: {
          ...e.cfg.documents,
          virusScan: { url, timeoutMs: SHORT_MS },
        },
      },
      e.audit,
      () => "2026-10-14",
    );
  const file = (text: string) => ({
    docType: "PAYSTUB",
    title: "Pay stub",
    fileName: "stub.pdf",
    mediaType: "application/pdf",
    contentBase64: Buffer.from(`%PDF-1.4 ${text}`).toString("base64"),
    periodEnd: "2026-10-01",
  });
  const stored = async () =>
    Number(
      (
        await e.db.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM case_document_versions",
        )
      ).rows[0].n,
    );

  const c = await fakeClamd();
  try {
    const docs = docsWith(c.url, c.host);
    const before = await stored();
    const withoutScanner = { ...e.cfg, documents: { ...e.cfg.documents } };
    delete withoutScanner.documents.virusScan;
    const noScannerDocs = new DocumentService(
      e.db,
      withoutScanner,
      e.audit,
      () => "2026-10-14",
    );
    await assert.rejects(
      noScannerDocs.upload(r1, caseId, file("clean")),
      (e: Error) => {
        assert.equal((e as { code?: string }).code, "scan_unavailable");
        assert.equal((e as { status?: number }).status, UNAVAILABLE);
        return true;
      },
    );
    assert.equal(
      await stored(),
      before,
      "a file is not saved when no scanner is configured",
    );

    await docs.upload(r1, caseId, file("clean"));
    assert.equal(await stored(), before + 1, "a clean file is saved");

    await assert.rejects(docs.upload(r1, caseId, file(EICAR)), (e: Error) => {
      assert.equal((e as { code?: string }).code, "virus_found");
      assert.equal((e as { status?: number }).status, UNPROCESSABLE);
      return true;
    });
    assert.equal(
      await stored(),
      before + 1,
      "the file with a virus is not saved",
    );
    const row = (
      await e.db.query<{ detail: string; resource_id: string }>(
        "SELECT detail, resource_id FROM audit_log WHERE action='document.virus_found'",
      )
    ).rows;
    assert.equal(row.length, 1);
    assert.equal(row[0].resource_id, caseId);
    assert.deepEqual(
      (JSON.parse(row[0].detail) as { signatures: string[] }).signatures,
      [SIGNATURE],
    );
  } finally {
    await c.close();
  }

  const silent = await fakeClamd({ silent: true });
  try {
    const before = await stored();
    await assert.rejects(
      docsWith(silent.url, silent.host).upload(r1, caseId, file("clean")),
      (e: Error) => {
        assert.equal((e as { code?: string }).code, "scan_unavailable");
        assert.equal((e as { status?: number }).status, UNAVAILABLE);
        return true;
      },
    );
    assert.equal(await stored(), before, "nothing unscanned is saved");
  } finally {
    await silent.close();
  }
});

test(
  "live preview ClamAV stores a clean test upload and rejects EICAR before storage",
  {
    skip: !process.env.QCP_PREVIEW_CLAMAV_URL
      ? "only runs from the verified local preview-scanner startup"
      : false,
  },
  async () => {
    const url = process.env.QCP_PREVIEW_CLAMAV_URL;
    const host = process.env.QCP_PREVIEW_CLAMAV_HOST;
    assert.equal(
      url,
      "tls://127.0.0.1:3310",
      "the integration test may only send test data to the local TLS scanner",
    );
    assert.equal(host, "127.0.0.1:3310");
    assert.ok(
      process.env.NODE_EXTRA_CA_CERTS &&
        existsSync(process.env.NODE_EXTRA_CA_CERTS),
      "the local preview scanner certificate must be trusted",
    );
    assert.equal(
      process.env.DATABASE_URL,
      undefined,
      "the test must not use an application database",
    );
    assert.equal(
      process.env.TEST_DATABASE_URL,
      undefined,
      "the test must use its isolated embedded database",
    );

    const e = await apiEnv(
      (c) => {
        c.documents.virusScan = { url, timeoutMs: PROD_MS };
        c.outboundHosts = [...new Set([...c.outboundHosts, host])];
      },
      undefined,
      "demo",
    );
    const scenario = await createCaseEligibilityScenario(e);
    const reviewer = await e.auth.principalOf(
      scenario.ids.reviewerOne,
      SIGN_IN_LEVEL,
      new Date(),
    );
    const caseId = (await e.svc.list(reviewer))[0]?.id;
    assert.ok(caseId, "the test reviewer must have an assigned case");
    const docs = new DocumentService(e.db, e.cfg, e.audit, () => "2026-10-14");
    const cleanBytes = Buffer.from(
      "%PDF-1.4\nQC Platform test clean scanner upload\n",
    );
    const upload = (
      fileName: string,
      bytes: Buffer,
      mediaType: "application/pdf" | "text/plain" = "application/pdf",
    ) =>
      docs.upload(reviewer, caseId, {
        docType: "PAYSTUB",
        title: "Test scanner check",
        fileName,
        mediaType,
        contentBase64: bytes.toString("base64"),
        periodEnd: "2026-10-01",
      });
    const counts = async () => {
      const documents = await e.db.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM case_documents WHERE case_id=$1",
        [caseId],
      );
      const versions = await e.db.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM case_document_versions WHERE agency_id=$1",
        [e.cfg.agencyId],
      );
      return {
        documents: Number(documents.rows[0].n),
        versions: Number(versions.rows[0].n),
      };
    };

    const before = await counts();
    const clean = await upload("test-clean.pdf", cleanBytes);
    assert.equal(clean.version, 1);
    assert.deepEqual(await counts(), {
      documents: before.documents + 1,
      versions: before.versions + 1,
    });
    const downloaded = await docs.download(reviewer, clean.documentId);
    assert.ok(
      Buffer.from(downloaded.contentBase64, "base64").equals(cleanBytes),
      "the clean file must be retrievable from application storage",
    );

    const afterClean = await counts();
    await assert.rejects(
      upload("test-eicar.txt", Buffer.from(EICAR), "text/plain"),
      (error: Error) => {
        assert.equal((error as { code?: string }).code, "virus_found");
        assert.equal((error as { status?: number }).status, UNPROCESSABLE);
        return true;
      },
    );
    assert.deepEqual(
      await counts(),
      afterClean,
      "the rejected EICAR upload must create neither a document nor a version",
    );
    const stored = await e.db.query<{ content: Buffer }>(
      "SELECT v.content FROM case_document_versions v JOIN case_documents d ON d.id=v.document_id WHERE d.case_id=$1",
      [caseId],
    );
    assert.ok(
      stored.rows.every(
        (row) => !Buffer.from(row.content).includes(Buffer.from(EICAR)),
      ),
      "the harmless EICAR test string must never be stored",
    );
  },
);

test("SEC-125: upload runs the virus scanner before parsing image headers", async () => {
  const c = await fakeClamd();
  try {
    const e = await apiEnv((cfg) => {
      cfg.documents.virusScan = { url: c.url, timeoutMs: SCAN_MS };
      cfg.outboundHosts = [...new Set([...cfg.outboundHosts, c.host])];
    });
    const scenario = await createCaseEligibilityScenario(e, { caseCount: 1 });
    const reviewer = await e.auth.principalOf(
      scenario.ids.reviewerOne,
      SIGN_IN_LEVEL,
      new Date(),
    );
    const docs = new DocumentService(e.db, e.cfg, e.audit, () => "2026-10-17");
    await assert.rejects(
      () =>
        docs.prepareFile(reviewer, scenario.caseIds[0], {
          mediaType: "image/png",
          contentBase64: Buffer.from(EICAR).toString("base64"),
        }),
      (err: { code?: string; status?: number }) =>
        err.code === "virus_found" && err.status === UNPROCESSABLE,
    );
  } finally {
    await c.close();
  }
});

test("asynchronous scans remain quarantined through outages, recover idempotently, and never release infected files", async (t) => {
  const e = await apiEnv();
  t.after(async () => {
    await e.app.close();
    await e.db.close();
  });
  const scenario = await createCaseEligibilityScenario(e);
  const reviewer = await e.auth.principalOf(
    scenario.ids.reviewerOne,
    SIGN_IN_LEVEL,
    new Date(),
  );
  const administrator = (
    await createTestActor(e, {
      name: "Test system administrator",
      roles: ["system_admin"],
    })
  ).principal;
  const caseId = (await e.svc.list(reviewer))[0].id;
  let nextVerdict: "pending" | "clean" | "virus_found" = "pending";
  let reference = 0;
  const scanner: DocumentScanner = {
    id: "test-async",
    scan() {
      reference++;
      return Promise.resolve({
        outcome: "pending",
        reference: `job-${reference}`,
      });
    },
    poll() {
      if (nextVerdict === "clean") return Promise.resolve({ outcome: "clean" });
      if (nextVerdict === "virus_found")
        return Promise.resolve({
          outcome: "virus_found",
          signatures: [SIGNATURE],
        });
      return Promise.resolve({
        outcome: "pending",
        reference: `job-${reference}`,
      });
    },
  };
  const docs = new DocumentService(
    e.db,
    e.cfg,
    e.audit,
    () => "2026-10-14",
    scanner,
  );
  const file = (title: string) => ({
    docType: "PAYSTUB",
    title,
    fileName: `${title}.pdf`,
    mediaType: "application/pdf",
    contentBase64: Buffer.from("%PDF-1.4 deferred scan test").toString(
      "base64",
    ),
  });

  const held = await docs.upload(reviewer, caseId, file("Held pay record"));
  const scanStatus = async (documentId: string) =>
    (await docs.list(reviewer, caseId)).find((d) => d.id === documentId)!
      .versions[0].scanStatus;
  assert.deepEqual(held.scan, { status: "pending" });
  assert.equal(held.checks, null);
  await assert.rejects(
    docs.download(reviewer, held.documentId),
    (error: { code?: string }) => error.code === "scan_not_clean",
  );
  assert.equal(await scanStatus(held.documentId), "pending");
  await assert.rejects(
    docs.listScanJobs(reviewer),
    (error: { status?: number }) => error.status === 403,
  );
  const jobs = await docs.listScanJobs(administrator);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].status, "pending");

  assert.deepEqual(await docs.processPendingScans(), {
    checked: 1,
    clean: 0,
    infected: 0,
    deferred: 1,
  });
  assert.equal(await scanStatus(held.documentId), "unavailable");
  await docs.retryScanJob(administrator, jobs[0].id);
  nextVerdict = "clean";
  assert.deepEqual(await docs.processPendingScans(), {
    checked: 1,
    clean: 1,
    infected: 0,
    deferred: 0,
  });
  assert.ok((await docs.download(reviewer, held.documentId)).contentBase64);
  assert.deepEqual(await docs.processPendingScans(), {
    checked: 0,
    clean: 0,
    infected: 0,
    deferred: 0,
  });

  nextVerdict = "pending";
  const infected = await docs.upload(
    reviewer,
    caseId,
    file("Blocked pay record"),
  );
  nextVerdict = "virus_found";
  assert.deepEqual(await docs.processPendingScans(), {
    checked: 1,
    clean: 0,
    infected: 1,
    deferred: 0,
  });
  assert.equal(await scanStatus(infected.documentId), "infected");
  await assert.rejects(
    docs.download(reviewer, infected.documentId),
    (error: { code?: string }) => error.code === "scan_not_clean",
  );
});

test("a scanner is optional at deployment startup, but a configured ClamAV adapter must use TLS and an allowed host", () => {
  const c = loadStateConfig("demo");
  c.environment = "production";
  delete c.documents.virusScan;
  assert.ok(
    !validateInvariants(c).some((m) => m.includes("documents.virusScan")),
  );
  c.documents.virusScan = {
    url: "tcp://clamav.example.gov:3310",
    timeoutMs: PROD_MS,
  };
  const errs = validateInvariants(c);
  assert.ok(errs.some((m) => m.includes("over TLS")));
  assert.ok(
    errs.some((m) =>
      m.includes("add the host of tcp://clamav.example.gov:3310"),
    ),
  );
  c.documents.virusScan.url = "tls://clamav.example.gov:3310";
  c.outboundHosts = [...c.outboundHosts, "clamav.example.gov"];
  assert.ok(
    !validateInvariants(c).some((m) => m.includes("documents.virusScan")),
  );
});

test("the scanner address needs tls: or tcp:, a host and a port from 1 to 65535, and no user name", () => {
  const ok = (url: string) =>
    AgencyConfigSchema.shape.documents.safeParse({ virusScan: { url } })
      .success;
  assert.ok(ok("tls://clamav.example.gov:3310"));
  assert.ok(ok("tcp://10.0.0.5:3310"));
  [
    "tls://clamav.example.gov",
    "tls://h:0",
    "tls://h:65536",
    "tls://user@h:3310",
    "https://h:3310",
  ].forEach((u) => assert.ok(!ok(u), u));
});

test("practice sandbox uploads reach the configured virus scanner while other outbound calls stay blocked", async () => {
  const c = await fakeClamd();
  try {
    const setting = { url: c.url, timeoutMs: SCAN_MS };
    await runInPracticeSandbox(
      {
        userId: "practice-user-1",
        sandboxAgencyId: "practice:practice-user-1",
        activeRole: "qc_reviewer",
      },
      async () => {
        assert.deepEqual(
          await scanForViruses(Buffer.from("%PDF-1.4 clean"), setting, [
            c.host,
          ]),
          { outcome: "clean" },
        );
        const found = await scanForViruses(Buffer.from(EICAR), setting, [
          c.host,
        ]);
        assert.equal(found.outcome, "virus_found");
        await assert.rejects(
          scanForViruses(Buffer.from("%PDF-1.4 clean"), setting, []),
          /outboundHosts/,
        );
        assert.throws(
          () =>
            checkOutbound("https://api.resend.com/emails", [
              "api.resend.com:443",
            ]),
          (err: { code?: string }) => err.code === "PRACTICE_OUTBOUND_BLOCKED",
        );
      },
    );
  } finally {
    await c.close();
  }
  const gone = await fakeClamd();
  await gone.close();
  await runInPracticeSandbox(
    {
      userId: "practice-user-1",
      sandboxAgencyId: "practice:practice-user-1",
      activeRole: "qc_reviewer",
    },
    async () => {
      assert.equal(
        (
          await scanForViruses(
            Buffer.from("%PDF-1.4 clean"),
            { url: gone.url, timeoutMs: SHORT_MS },
            [gone.host],
          )
        ).outcome,
        "unavailable",
      );
    },
  );
});
