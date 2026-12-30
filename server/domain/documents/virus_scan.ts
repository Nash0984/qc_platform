// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Sends one uploaded file to the jurisdiction's ClamAV server (clamd INSTREAM) before it is saved and answers clean, virus found or unavailable. The server address comes from documents.virusScan and must be on outboundHosts.
 * @module domain/documents/virus_scan
 * @see X-21.1
 * @remarks
 * Data handled: the bytes of an uploaded case document (may hold names, SSN, income and addresses), sent only to the scanner the jurisdiction names, over TLS when the address starts with tls:. Nothing is stored here.
 * Access: none of its own; the document service runs it inside an upload the caller may already make.
 */
import { connect as tcpConnect, isIP, type Socket } from "node:net";
import { connect as tlsConnect, rootCertificates } from "node:tls";
import { checkOutbound } from "../../outbound.js";

/** The jurisdiction's `documents.virusScan` setting. */
export interface VirusScanSetting {
  url: string;
  timeoutMs: number;
}

export type ScanResult =
  | { outcome: "clean" }
  | { outcome: "virus_found"; signatures: string[] }
  | { outcome: "pending"; reference: string }
  | { outcome: "unavailable"; reason: string };

/** A provider-independent scanner port. Providers must return a durable reference before work is deferred. */
export interface DocumentScanner {
  readonly id: string;
  scan(bytes: Buffer): Promise<ScanResult>;
  poll(reference: string): Promise<ScanResult>;
}

/** clamd INSTREAM (clamd(8), "INSTREAM"): the command ends with a NUL byte, each chunk starts with its length as a 4-byte unsigned integer in network byte order, and a zero-length chunk ends the file. */
const COMMAND = "zINSTREAM\0";
const LENGTH_BYTES = 4;
/** 64 KiB per chunk. clamd's StreamMaxLength limits the whole file; documents.maxUploadBytes (at most 25,000,000) stays under clamd's 25M default. */
const CHUNK_BYTES = 65_536;
/** The reply for a clean file is "stream: OK"; for a virus it is "stream: <name> FOUND". A reply ends with a NUL byte because the command used the z prefix. */
const CLEAN = /^stream: OK$/;
/** Matches "stream: Eicar-Test-Signature FOUND" (name "Eicar-Test-Signature"); rejects "stream: OK" and "INSTREAM size limit exceeded. ERROR". */
const FOUND = /^stream: (.+) FOUND$/;
/** A clamd reply is one short line. A reply past this size with no closing NUL byte is not one. */
const MAX_REPLY_BYTES = 4096;

/** The file as INSTREAM chunks, then the zero-length end chunk. */
function instream(bytes: Buffer): Buffer {
  const count = Math.ceil(bytes.length / CHUNK_BYTES);
  const chunks = Array.from({ length: count }, (_, i) => {
    const part = bytes.subarray(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES);
    const len = Buffer.alloc(LENGTH_BYTES);
    len.writeUInt32BE(part.length);
    return Buffer.concat([len, part]);
  });
  return Buffer.concat([
    Buffer.from(COMMAND),
    ...chunks,
    Buffer.alloc(LENGTH_BYTES),
  ]);
}

/** What one clamd reply means. Anything but a clear OK or FOUND counts as no answer. */
export function readReply(reply: string): ScanResult {
  let raw = reply;
  while (raw.endsWith("\0")) raw = raw.slice(0, -1);
  const line = raw.trim();
  if (CLEAN.test(line)) return { outcome: "clean" };
  const found = FOUND.exec(line);
  return found
    ? { outcome: "virus_found", signatures: [found[1]] }
    : { outcome: "unavailable", reason: `unclear reply: ${line.slice(0, 80)}` };
}

/**
 * Sends one file's bytes to the jurisdiction's ClamAV server with the clamd INSTREAM command and says whether it is clean.
 * The address must be on outboundHosts (X-21.1). A tls: address sends the host name (SNI) and checks the certificate
 * against Node's trusted certificates plus any in NODE_EXTRA_CA_CERTS or QCP_CA_BUNDLE_PEM, where an agency puts its own certificate authority.
 * An error, a closed connection, an unclear reply or no reply within `timeoutMs` is "unavailable", so the caller refuses
 * the upload: nothing unscanned is stored. The cause (an error code, never file content) goes to the server log.
 * Written here because clamscan 2.4.0, the most used npm client, does not end a started scan at its timeout, sends no SNI,
 * and runs a local clamdscan binary on each call.
 */
export async function scanForViruses(
  bytes: Buffer,
  setting: VirusScanSetting,
  outboundHosts: readonly string[],
): Promise<ScanResult> {
  // Inbound uploads inside a practice sandbox must still pass the deployment's configured virus scanner.
  checkOutbound(setting.url, outboundHosts, { allowInPractice: true });
  const u = new URL(setting.url);
  const where = { host: u.hostname, port: Number(u.port) };
  const caBundle = process.env.QCP_CA_BUNDLE_PEM?.trim();
  const tlsOptions = {
    ...(isIP(u.hostname) === 0 ? { ...where, servername: u.hostname } : where),
    ...(caBundle ? { ca: [...rootCertificates, caBundle] } : {}),
  };
  return new Promise((resolve) => {
    // SNI takes a host name only; Node refuses an IP address there (ERR_INVALID_ARG_VALUE).
    const socket: Socket =
      u.protocol === "tls:" ? tlsConnect(tlsOptions) : tcpConnect(where);
    const parts: Buffer[] = [];
    let settled = false;
    const finish = (r: ScanResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      if (r.outcome === "unavailable")
        console.warn(`virus scan at ${u.host} unavailable: ${r.reason}`);
      resolve(r);
    };
    const timer = setTimeout(
      () =>
        finish({
          outcome: "unavailable",
          reason: `no answer in ${setting.timeoutMs} ms`,
        }),
      setting.timeoutMs,
    );
    socket.once(u.protocol === "tls:" ? "secureConnect" : "connect", () =>
      socket.write(instream(bytes)),
    );
    let replyBytes = 0;
    socket.on("data", (d: Buffer) => {
      parts.push(d);
      replyBytes += d.length;
      if (d.includes(0)) finish(readReply(Buffer.concat(parts).toString()));
      else if (replyBytes > MAX_REPLY_BYTES)
        finish({ outcome: "unavailable", reason: "reply too long" });
    });
    // A z command always gets a NUL-ended reply (clamd(8)), so a close before the NUL means the reply was cut off.
    socket.once("end", () =>
      finish({
        outcome: "unavailable",
        reason: "connection closed before the reply ended",
      }),
    );
    socket.on("error", (e: NodeJS.ErrnoException) =>
      finish({ outcome: "unavailable", reason: e.code ?? e.message }),
    );
  });
}

/** The currently installed synchronous adapter; other provider adapters implement the same scan/poll contract. */
export class ClamAvDocumentScanner implements DocumentScanner {
  readonly id = "clamav";
  constructor(
    private readonly setting: VirusScanSetting,
    private readonly outboundHosts: readonly string[],
  ) {}
  scan(bytes: Buffer) {
    return scanForViruses(bytes, this.setting, this.outboundHosts);
  }
  poll(_reference: string): Promise<ScanResult> {
    return Promise.resolve({
      outcome: "unavailable",
      reason: "The synchronous ClamAV provider has no deferred scan jobs",
    });
  }
}
