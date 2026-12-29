// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Read-only connectors to a State's eligibility-system extract (an uploaded file, a file under one configured folder, an https GET, an SFTP read through a read-only client): every read has a timeout and a size limit, a missing setting fails closed, errors have their own codes with credentials removed, and a circuit breaker pauses a source that keeps failing.
 * @module iee/connector
 * @see docs/IEE_ADAPTERS_DESIGN.md (Connector)
 * @remarks
 * Data handled: raw extract text passes through memory only; nothing is written to the source or to disk; credentials and URL queries are removed from every error message.
 * Access: none - the caller (a load run) checks iee:load; connectors only read.
 */
import {
  constants as fsConstants,
  lstatSync,
  realpathSync,
  openSync,
  readSync,
  closeSync,
  fstatSync,
} from "node:fs";
import { resolve, sep } from "node:path";

export type ConnectorErrorCode =
  | "bad_config"
  | "timeout"
  | "refused"
  | "http_error"
  | "too_large"
  | "not_found"
  | "path_escape"
  | "circuit_open"
  | "transport_error";
export class ConnectorError extends Error {
  constructor(
    public code: ConnectorErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ConnectorError";
  }
}

/** Read-only by construction: the only operation is `read`. There is no write, delete or acknowledge. */
export interface IeeConnector {
  readonly kind: "upload" | "path" | "http" | "sftp";
  readonly label: string;
  read(o: { timeoutMs: number; maxBytes: number }): Promise<string>;
}

/** Removes anything credential-like from text that may be logged or audited: userinfo, query strings, bearer tokens and long opaque strings. */
export function redact(s: string): string {
  return s
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]*@/gi, "$1***@")
    .replace(/(\?[^\s#]*)/g, "?***")
    .replace(
      /\b(bearer|basic|token|apikey|api-key|password|secret)(?:[ \t]*[:=][ \t]*|[ \t]+)\S+/gi,
      "$1 ***",
    )
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, "***");
}
const fail = (code: ConnectorErrorCode, m: string): never => {
  throw new ConnectorError(code, redact(m));
};
function requireConfig<T extends Record<string, unknown>>(
  c: T,
  keys: (keyof T)[],
): void {
  for (const k of keys)
    if (c[k] === undefined || c[k] === null || c[k] === "")
      fail("bad_config", `connector setting ${String(k)} is not configured`);
}

/** A file the user attached. The text is already in memory. */
export function uploadConnector(label: string, text: string): IeeConnector {
  return {
    kind: "upload",
    label,
    async read(o) {
      if (Buffer.byteLength(text) > o.maxBytes)
        fail("too_large", "file is larger than the limit");
      return text;
    },
  };
}

/** A file under one configured folder. Anything that resolves outside the folder (.., absolute paths, symlinks) is refused; the file is never written or removed. */
export function pathConnector(cfg: {
  root: string;
  file: string;
}): IeeConnector {
  requireConfig(cfg, ["root", "file"]);
  return {
    kind: "path",
    label: `path:${cfg.file}`,
    async read(o) {
      let root: string;
      try {
        root = realpathSync(resolve(cfg.root));
      } catch {
        return fail("bad_config", "configured folder does not exist");
      }
      const target = resolve(root, cfg.file);
      if (target !== root && !target.startsWith(root + sep))
        fail("path_escape", "file is outside the configured folder");
      let st;
      try {
        st = lstatSync(target);
      } catch {
        return fail("not_found", "file not found");
      }
      if (st.isSymbolicLink())
        fail("path_escape", "symbolic links are not followed");
      let realTarget: string;
      try {
        realTarget = realpathSync(target);
      } catch {
        return fail("not_found", "file not found");
      }
      if (realTarget !== root && !realTarget.startsWith(root + sep))
        fail("path_escape", "symbolic links are not followed");
      if (!st.isFile()) fail("not_found", "not a file");
      if (st.size > o.maxBytes)
        fail("too_large", "file is larger than the limit");
      let fd: number;
      try {
        fd = openSync(
          realTarget,
          fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW,
        );
      } catch (err) {
        const code = (err as { code?: string }).code;
        if (code === "ELOOP")
          fail("path_escape", "symbolic links are not followed");
        return fail("not_found", "file not found");
      }
      try {
        const fst = fstatSync(fd);
        if (!fst.isFile()) fail("not_found", "not a file");
        if (fst.size > o.maxBytes)
          fail("too_large", "file is larger than the limit");
        const buf = Buffer.alloc(fst.size);
        let n = 0;
        while (n < buf.length) {
          const r = readSync(fd, buf, n, buf.length - n, n);
          if (!r) break;
          n += r;
        }
        return buf.subarray(0, n).toString("utf8");
      } finally {
        closeSync(fd);
      }
    },
  };
}

export type FetchLike = (
  url: string,
  init: { method: "GET"; headers: Record<string, string>; signal: AbortSignal },
) => Promise<{
  ok: boolean;
  status: number;
  body: AsyncIterable<Uint8Array> | null;
}>;
/** GET only. A timeout covers the whole transfer including a body that stalls; the size limit is enforced while streaming. */
export function httpConnector(cfg: {
  url: string;
  headers?: Record<string, string>;
  fetchImpl: FetchLike;
}): IeeConnector {
  requireConfig(cfg, ["url", "fetchImpl"]);
  let host = "";
  try {
    const u = new URL(cfg.url);
    if (u.protocol !== "https:") fail("bad_config", "only https is allowed");
    host = u.host;
  } catch (e) {
    if (e instanceof ConnectorError) throw e;
    fail("bad_config", "url is not valid");
  }
  return {
    kind: "http",
    label: `http:${host}`,
    async read(o) {
      const ac = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        ac.abort();
      }, o.timeoutMs);
      try {
        const run = (async () => {
          let res;
          try {
            res = await cfg.fetchImpl(cfg.url, {
              method: "GET",
              headers: cfg.headers ?? {},
              signal: ac.signal,
            });
          } catch (e) {
            if (timedOut || (e as Error)?.name === "AbortError")
              return fail("timeout", "the source did not answer in time");
            return fail(
              "refused",
              `could not reach the source: ${(e as Error)?.message ?? ""}`,
            );
          }
          if (!res.ok) fail("http_error", `the source answered ${res.status}`);
          if (!res.body) fail("http_error", "the source sent no body");
          const parts: Buffer[] = [];
          let size = 0;
          for await (const chunk of res.body!) {
            if (timedOut)
              fail("timeout", "the transfer did not finish in time");
            size += chunk.byteLength;
            if (size > o.maxBytes) {
              fail("too_large", "the source sent more than the limit");
            }
            parts.push(Buffer.from(chunk));
          }
          return Buffer.concat(parts).toString("utf8");
        })();
        const stalled = new Promise<never>((_, rej) => {
          ac.signal.addEventListener("abort", () => {
            rej(
              new ConnectorError(
                "timeout",
                timedOut ? "the transfer did not finish in time" : "cancelled",
              ),
            );
          });
        });
        return await Promise.race([run, stalled]);
      } finally {
        clearTimeout(timer);
        ac.abort();
      }
    },
  };
}

/** The part of an SFTP client the platform needs: read one file's bytes. No put, rename or remove exists in this interface. */
export interface SftpReadClient {
  readFile(
    path: string,
    o: { signal: AbortSignal; maxBytes: number },
  ): Promise<Uint8Array>;
}
export function sftpConnector(cfg: {
  host: string;
  path: string;
  client: SftpReadClient;
}): IeeConnector {
  requireConfig(cfg, ["host", "path", "client"]);
  return {
    kind: "sftp",
    label: `sftp:${cfg.host}`,
    async read(o) {
      const ac = new AbortController();
      const timer = setTimeout(() => {
        ac.abort();
      }, o.timeoutMs);
      try {
        const bytes = await Promise.race([
          cfg.client.readFile(cfg.path, {
            signal: ac.signal,
            maxBytes: o.maxBytes,
          }),
          new Promise<never>((_, rej) =>
            ac.signal.addEventListener("abort", () =>
              rej(
                new ConnectorError(
                  "timeout",
                  "the source did not answer in time",
                ),
              ),
            ),
          ),
        ]);
        if (bytes.byteLength > o.maxBytes)
          fail("too_large", "the source sent more than the limit");
        return Buffer.from(bytes).toString("utf8");
      } catch (e) {
        if (e instanceof ConnectorError) throw e;
        return fail(
          "transport_error",
          `transfer failed: ${(e as Error)?.message ?? ""}`,
        );
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/** Stops calling a source that keeps failing: after `threshold` failures in a row the circuit opens for `coolMs`, then one trial call is allowed. */
export class CircuitBreaker {
  private failures = 0;
  private openedAt = 0;
  constructor(
    private threshold = 3,
    private coolMs = 60_000,
    private now: () => number = Date.now,
  ) {}
  get state(): "closed" | "open" | "half_open" {
    return this.failures < this.threshold
      ? "closed"
      : this.now() - this.openedAt >= this.coolMs
        ? "half_open"
        : "open";
  }
  async run<T>(f: () => Promise<T>): Promise<T> {
    if (this.state === "open")
      throw new ConnectorError(
        "circuit_open",
        "this source has failed repeatedly and is paused",
      );
    try {
      const r = await f();
      this.failures = 0;
      return r;
    } catch (e) {
      this.failures++;
      if (this.failures >= this.threshold) this.openedAt = this.now();
      throw e;
    }
  }
}
