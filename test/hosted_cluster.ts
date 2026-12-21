// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Starts and stops a throwaway Postgres server for tests that need a login without superuser rights, as a hosted provider gives, and a proxy that refuses SCRAM verifiers in CREATE ROLE and ALTER ROLE, as Neon does.
 * @module hosted_cluster
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: none - the server holds invented test roles and databases in a temporary folder that is deleted when the test ends.
 * Access: test code only. The server listens on 127.0.0.1 at a free port and asks for a random password on every connection.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  chownSync,
  existsSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** What a test needs from the throwaway server. */
export interface HostedCluster {
  host: string;
  port: number;
  /** The superuser that only the test uses to build the scene. A hosted provider never hands this login out. */
  adminUser: string;
  adminPassword: string;
  stop(): void;
}

/**
 * The folder with initdb and pg_ctl: QCP_PG_BIN, else what `pg_config --bindir` reports.
 * Undefined when the server software is not installed. A machine can have pg_config and the client tools without initdb and pg_ctl (a CI image can: its Postgres runs in Docker), so the folder counts only when both programs are in it.
 */
function binDir(env: NodeJS.ProcessEnv): string | undefined {
  let dir = env.QCP_PG_BIN;
  if (!dir) {
    try {
      dir = execFileSync("pg_config", ["--bindir"], {
        encoding: "utf8",
      }).trim();
    } catch {
      return undefined;
    }
  }
  return ["initdb", "pg_ctl"].every((p) => existsSync(join(dir, p)))
    ? dir
    : undefined;
}

/** A port nobody uses right now: the operating system picks it when asked for port 0. */
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
  });
}

/**
 * Starts a Postgres server in a new temporary folder on a free port. Returns undefined when the server software is missing, so the test can skip.
 * Postgres refuses to run as root, so a root caller (a container) runs the server as QCP_PG_RUN_AS (default "postgres").
 */
export async function startCluster(
  env: NodeJS.ProcessEnv = process.env,
): Promise<HostedCluster | undefined> {
  const bin = binDir(env);
  if (!bin) return undefined;
  const root = process.getuid?.() === 0;
  const runAs = env.QCP_PG_RUN_AS ?? "postgres";
  const prefix = root ? ["runuser", "-u", runAs, "--"] : [];
  const dir = mkdtempSync(join(tmpdir(), "qcp-hosted-pg-"));
  if (root) chownSync(dir, ...ids(runAs));
  const run = (cmd: string, args: string[]) => {
    const [exe, ...rest] = [...prefix, join(bin, cmd), ...args];
    const r = spawnSync(exe, rest, { encoding: "utf8" });
    if (r.status !== 0)
      throw new Error(`${cmd} failed: ${r.stderr || r.stdout || r.error}`);
  };
  const data = join(dir, "data");
  const adminUser = "qcp_cluster_admin";
  const adminPassword = randomBytes(18).toString("hex");
  const pwfile = join(dir, "pw");
  writeFileSync(pwfile, adminPassword, { mode: 0o600 });
  if (root) chownSync(pwfile, ...ids(runAs));
  const port = await freePort();
  try {
    run("initdb", [
      "-D",
      data,
      "-U",
      adminUser,
      "--auth=scram-sha-256",
      `--pwfile=${pwfile}`,
      "-E",
      "UTF8",
      "--no-sync",
    ]);
    run("pg_ctl", [
      "-D",
      data,
      "-w",
      "-l",
      join(dir, "log"),
      "-o",
      `-p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=${dir} -c fsync=off`,
      "start",
    ]);
  } catch (e) {
    rmSync(dir, { recursive: true, force: true });
    throw e;
  }
  return {
    host: "127.0.0.1",
    port,
    adminUser,
    adminPassword,
    stop() {
      try {
        run("pg_ctl", ["-D", data, "-m", "immediate", "-w", "stop"]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}
function ids(user: string): [number, number] {
  const id = (flag: string) =>
    Number(execFileSync("id", [flag, user], { encoding: "utf8" }));
  return [id("-u"), id("-g")];
}

/** The message Neon returns for a SCRAM verifier in a role statement. */
export const NEON_PLAINTEXT_ONLY =
  "Neon only supports being given plaintext passwords";
const SCRAM_ROLE_STATEMENT =
  /\b(CREATE|ALTER)\s+(ROLE|USER)\b[^;]*\bPASSWORD\s+'SCRAM-SHA-256\$/i;

export interface PlaintextOnlyProxy {
  port: number;
  /** Statements the proxy turned into an error because they carried a SCRAM verifier. */
  refused: string[];
  close(): Promise<void>;
}

/**
 * A TCP proxy in front of the server. It forwards every message untouched, except a simple query that makes or changes a role with a SCRAM verifier: that one is swapped for a statement that raises Neon's error, so the transaction fails the same way it does on Neon.
 * Postgres itself accepts verifiers, so a proxy is the only place to enforce the rule without changing the server software. Only simple queries are checked, and `CREATE ROLE` cannot take bound parameters, so the product sends it that way.
 */
export async function plaintextOnlyProxy(
  target: { host: string; port: number },
  listenPort?: number,
): Promise<PlaintextOnlyProxy> {
  const refused: string[] = [];
  const sockets = new Set<net.Socket>();
  const server = net.createServer((client) => {
    const upstream = net.connect(target.port, target.host);
    sockets.add(client).add(upstream);
    let buf = Buffer.alloc(0);
    let started = false;
    client.on("data", (chunk: Buffer) => {
      buf = Buffer.concat([buf, chunk]);
      for (;;) {
        const head = started ? 5 : 4;
        if (buf.length < head) return;
        const len = buf.readInt32BE(started ? 1 : 0);
        const total = started ? len + 1 : len;
        if (buf.length < total) return;
        let msg = buf.subarray(0, total);
        buf = buf.subarray(total);
        if (started && msg[0] === 0x51 /* Q */) {
          const sql = msg.subarray(5, msg.length - 1).toString("utf8");
          if (SCRAM_ROLE_STATEMENT.test(sql)) {
            refused.push(sql);
            const fail = Buffer.from(
              `DO $$ BEGIN RAISE EXCEPTION '${NEON_PLAINTEXT_ONLY}'; END $$\0`,
              "utf8",
            );
            msg = Buffer.concat([Buffer.from([0x51, 0, 0, 0, 0]), fail]);
            msg.writeInt32BE(fail.length + 4, 1);
          }
        }
        started = true;
        upstream.write(msg);
      }
    });
    upstream.on("data", (d) => client.write(d));
    const end = () => {
      client.destroy();
      upstream.destroy();
      sockets.delete(client);
      sockets.delete(upstream);
    };
    client.on("close", end).on("error", end);
    upstream.on("close", end).on("error", end);
  });
  const port = listenPort ?? (await freePort());
  await new Promise<void>((resolve) =>
    server.listen(port, "127.0.0.1", resolve),
  );
  return {
    port,
    refused,
    close: () =>
      new Promise<void>((resolve) => {
        for (const s of sockets) s.destroy();
        server.close(() => resolve());
      }),
  };
}
