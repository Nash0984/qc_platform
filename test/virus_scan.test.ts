// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the upload virus scan against a stand-in ClamAV server on a local port: clean files are saved, the EICAR test file is refused and logged, a scanner that does not answer refuses the upload, and production must name a TLS scanner on outboundHosts.
 * @module virus_scan.test
 * @remarks
 * Data handled: synthetic test data only (fabricated document bytes and the harmless EICAR test string).
 * Access: enforced by the document service under test; uploads run as a demo reviewer.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer, type Server, type Socket} from 'node:net';
import {once} from 'node:events';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSecureContext, createServer as createTlsServer} from 'node:tls';
import {bootWorld} from './support.js';
import {seedDemo} from '../tools/demo/seed.js';
import {DocumentService} from '../server/domain/documents/service.js';
import {
  readReply,
  scanForViruses,
} from '../server/domain/documents/virus_scan.js';
import {
  AgencyConfigSchema,
  loadStateConfig,
  validateInvariants,
} from '../server/config.js';

/** The EICAR test string: every virus scanner reports it as a virus, and it does no harm (eicar.org). */
const EICAR =
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
const SIGNATURE = 'Eicar-Test-Signature';
/** clamd INSTREAM: each chunk starts with its length as a 4-byte big-endian number. */
const LENGTH_BYTES = 4;
const COMMAND = 'zINSTREAM\0';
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
/** Cases the demo seed makes, and the sign-in level the principal holds. */
const SEED_CASES = 6;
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
  opts: {silent?: boolean; hang?: boolean; noNul?: boolean} = {},
) {
  const seen: Buffer[] = [];
  const server: Server = createServer((sock: Socket) => {
    let buf = Buffer.alloc(0);
    sock.on('data', (d: Buffer) => {
      buf = Buffer.concat([buf, d]);
      const start = buf.indexOf(COMMAND);
      if (start < 0) return;
      const file = instreamFile(buf, start + COMMAND.length);
      if (!file) return;
      seen.push(file);
      if (opts.hang) return;
      if (opts.noNul) {
        sock.end('stream: OK');
        return;
      }
      if (opts.silent) {
        sock.destroy();
        return;
      }
      sock.end(
        file.includes(EICAR) ? `stream: ${SIGNATURE} FOUND\0` : 'stream: OK\0',
      );
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = (server.address() as {port: number}).port;
  return {
    url: `tcp://127.0.0.1:${port}`,
    host: `127.0.0.1:${port}`,
    seen,
    close: () => new Promise<void>(r => server.close(() => r())),
  };
}

test('the scanner answers clean for a plain file and names the virus for the EICAR test file', async () => {
  const c = await fakeClamd();
  try {
    const setting = {url: c.url, timeoutMs: SCAN_MS};
    assert.deepEqual(
      await scanForViruses(Buffer.from('%PDF-1.4 a'), setting, [c.host]),
      {outcome: 'clean'},
    );
    const r = await scanForViruses(Buffer.from(EICAR), setting, [c.host]);
    assert.equal(r.outcome, 'virus_found');
    assert.ok(
      r.outcome === 'virus_found' && r.signatures.includes(SIGNATURE),
      'the virus name comes back',
    );
    assert.equal(
      c.seen.at(-1)!.toString(),
      EICAR,
      'the scanner got every byte',
    );
  } finally {
    await c.close();
  }
});

test('no answer, no server and a host off outboundHosts all stop the scan', async () => {
  const silent = await fakeClamd({silent: true});
  try {
    assert.equal(
      (
        await scanForViruses(
          Buffer.from('a'),
          {url: silent.url, timeoutMs: SHORT_MS},
          [silent.host],
        )
      ).outcome,
      'unavailable',
      'a closed connection with no answer',
    );
  } finally {
    await silent.close();
  }
  const gone = await fakeClamd();
  await gone.close();
  assert.equal(
    (
      await scanForViruses(
        Buffer.from('a'),
        {url: gone.url, timeoutMs: SHORT_MS},
        [gone.host],
      )
    ).outcome,
    'unavailable',
    'nothing listening',
  );
  await assert.rejects(
    scanForViruses(Buffer.from('a'), {url: gone.url, timeoutMs: SHORT_MS}, []),
    // The refusal names outboundHosts: matches "... add it to outboundHosts in deployment.json", rejects "connection refused".
    /outboundHosts/,
  );
});

test('a scanner that keeps the connection open and never answers ends the scan at its time limit', async () => {
  const stuck = await fakeClamd({hang: true});
  try {
    const started = Date.now();
    assert.equal(
      (
        await scanForViruses(
          Buffer.from('a'),
          {url: stuck.url, timeoutMs: SHORT_MS},
          [stuck.host],
        )
      ).outcome,
      'unavailable',
    );
    assert.ok(Date.now() - started < SHORT_MS + SLACK_MS);
  } finally {
    await stuck.close();
  }
});

test('a file larger than one chunk arrives whole, and only a clear OK or FOUND reply counts', async () => {
  const c = await fakeClamd();
  try {
    const big = Buffer.alloc(BIG_BYTES, 'q');
    assert.deepEqual(
      await scanForViruses(big, {url: c.url, timeoutMs: SCAN_MS}, [c.host]),
      {outcome: 'clean'},
    );
    assert.ok(c.seen.at(-1)!.equals(big));
  } finally {
    await c.close();
  }
  assert.deepEqual(readReply('stream: OK\0'), {outcome: 'clean'});
  assert.deepEqual(readReply('stream: Win.Test.EICAR_HDB-1 FOUND\0'), {
    outcome: 'virus_found',
    signatures: ['Win.Test.EICAR_HDB-1'],
  });
  ['INSTREAM size limit exceeded. ERROR\0', '', 'stream: OK ERROR'].forEach(r =>
    assert.equal(readReply(r).outcome, 'unavailable', r),
  );
});

test('a reply cut off before its closing NUL byte is no answer', async () => {
  const c = await fakeClamd({noNul: true});
  try {
    assert.equal(
      (
        await scanForViruses(
          Buffer.from('a'),
          {url: c.url, timeoutMs: SHORT_MS},
          [c.host],
        )
      ).outcome,
      'unavailable',
    );
  } finally {
    await c.close();
  }
});

test('over TLS the scanner gets the host name (SNI), an untrusted certificate stops the scan, and an IP address gets no SNI and no crash', async () => {
  // A throwaway self-signed certificate for "localhost", made with openssl. No trusted authority signed it, so the scan must refuse it.
  const dir = mkdtempSync(join(tmpdir(), 'qcp-tls-'));
  try {
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-subj',
        '/CN=localhost',
        '-addext',
        'subjectAltName=DNS:localhost,IP:127.0.0.1',
        '-days',
        String(CERT_DAYS),
        '-keyout',
        join(dir, 'key.pem'),
        '-out',
        join(dir, 'cert.pem'),
      ],
      {stdio: 'ignore'},
    );
    const ctx = {
      key: readFileSync(join(dir, 'key.pem')),
      cert: readFileSync(join(dir, 'cert.pem')),
    };
    const names: string[] = [];
    let handshakes = 0;
    const server = createTlsServer({
      ...ctx,
      SNICallback: (name, cb) => {
        names.push(name);
        cb(null, createSecureContext(ctx));
      },
    });
    server.on('secureConnection', () => (handshakes += 1));
    server.on('tlsClientError', () => undefined);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const port = (server.address() as {port: number}).port;
    try {
      const outcomes = await Promise.all(
        ['localhost', '127.0.0.1'].map(async host => [
          host,
          (
            await scanForViruses(
              Buffer.from('a'),
              {url: `tls://${host}:${port}`, timeoutMs: SHORT_MS},
              [`${host}:${port}`],
            )
          ).outcome,
        ]),
      );
      assert.deepEqual(outcomes, [
        ['localhost', 'unavailable'],
        ['127.0.0.1', 'unavailable'],
      ]);
      assert.deepEqual(
        names,
        ['localhost'],
        'SNI sent for the name, not for the IP address',
      );
      assert.equal(
        handshakes,
        0,
        'the client refused the untrusted certificate',
      );
    } finally {
      await new Promise<void>(r => server.close(() => r()));
    }
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('upload: a clean file is saved; a virus is refused, logged and never stored; a silent scanner refuses the upload', async () => {
  const {cfg, db, audit, auth, svc} = await bootWorld();
  const seeded = await seedDemo(db, cfg, auth, svc, SEED_CASES);
  const r1 = await auth.principalOf(
    seeded.ids['reviewer1@demo.example'],
    SIGN_IN_LEVEL,
    new Date(),
  );
  const caseId = (await svc.list(r1))[0].id;
  const docsWith = (url: string, host: string) =>
    new DocumentService(
      db,
      {
        ...cfg,
        outboundHosts: [...cfg.outboundHosts, host],
        documents: {...cfg.documents, virusScan: {url, timeoutMs: SHORT_MS}},
      },
      audit,
      () => '2026-10-14',
    );
  const file = (text: string) => ({
    docType: 'PAYSTUB',
    title: 'Pay stub',
    fileName: 'stub.pdf',
    mediaType: 'application/pdf',
    contentBase64: Buffer.from(`%PDF-1.4 ${text}`).toString('base64'),
    periodEnd: '2026-10-01',
  });
  const stored = async () =>
    Number(
      (
        await db.query<{n: number}>(
          'SELECT count(*)::int AS n FROM case_document_versions',
        )
      ).rows[0].n,
    );

  const c = await fakeClamd();
  try {
    const docs = docsWith(c.url, c.host);
    const before = await stored();
    const withoutScanner = {...cfg, documents: {...cfg.documents}};
    delete withoutScanner.documents.virusScan;
    const noScannerDocs = new DocumentService(
      db,
      withoutScanner,
      audit,
      () => '2026-10-14',
    );
    await assert.rejects(
      noScannerDocs.upload(r1, caseId, file('clean')),
      (e: Error) => {
        assert.equal((e as {code?: string}).code, 'scan_unavailable');
        assert.equal((e as {status?: number}).status, UNAVAILABLE);
        return true;
      },
    );
    assert.equal(
      await stored(),
      before,
      'a file is not saved when no scanner is configured',
    );

    await docs.upload(r1, caseId, file('clean'));
    assert.equal(await stored(), before + 1, 'a clean file is saved');

    await assert.rejects(docs.upload(r1, caseId, file(EICAR)), (e: Error) => {
      assert.equal((e as {code?: string}).code, 'virus_found');
      assert.equal((e as {status?: number}).status, UNPROCESSABLE);
      return true;
    });
    assert.equal(
      await stored(),
      before + 1,
      'the file with a virus is not saved',
    );
    const row = (
      await db.query<{detail: string; resource_id: string}>(
        "SELECT detail, resource_id FROM audit_log WHERE action='document.virus_found'",
      )
    ).rows;
    assert.equal(row.length, 1);
    assert.equal(row[0].resource_id, caseId);
    assert.deepEqual(
      (JSON.parse(row[0].detail) as {signatures: string[]}).signatures,
      [SIGNATURE],
    );
  } finally {
    await c.close();
  }

  const silent = await fakeClamd({silent: true});
  try {
    const before = await stored();
    await assert.rejects(
      docsWith(silent.url, silent.host).upload(r1, caseId, file('clean')),
      (e: Error) => {
        assert.equal((e as {code?: string}).code, 'scan_unavailable');
        assert.equal((e as {status?: number}).status, UNAVAILABLE);
        return true;
      },
    );
    assert.equal(await stored(), before, 'nothing unscanned is saved');
  } finally {
    await silent.close();
  }
});

test('a production deployment must name its scanner, reach it over TLS, and list its host', () => {
  const c = loadStateConfig('demo');
  c.environment = 'production';
  delete c.documents.virusScan;
  assert.ok(
    validateInvariants(c).some(m => m.includes('must name its ClamAV server')),
  );
  c.documents.virusScan = {
    url: 'tcp://clamav.example.gov:3310',
    timeoutMs: PROD_MS,
  };
  const errs = validateInvariants(c);
  assert.ok(errs.some(m => m.includes('over TLS')));
  assert.ok(
    errs.some(m => m.includes('add the host of tcp://clamav.example.gov:3310')),
  );
  c.documents.virusScan.url = 'tls://clamav.example.gov:3310';
  c.outboundHosts = [...c.outboundHosts, 'clamav.example.gov'];
  assert.ok(
    !validateInvariants(c).some(m => m.includes('documents.virusScan')),
  );
});

test('the scanner address needs tls: or tcp:, a host and a port from 1 to 65535, and no user name', () => {
  const ok = (url: string) =>
    AgencyConfigSchema.shape.documents.safeParse({virusScan: {url}}).success;
  assert.ok(ok('tls://clamav.example.gov:3310'));
  assert.ok(ok('tcp://10.0.0.5:3310'));
  [
    'tls://clamav.example.gov',
    'tls://h:0',
    'tls://h:65536',
    'tls://user@h:3310',
    'https://h:3310',
  ].forEach(u => assert.ok(!ok(u), u));
});
