// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Shared test helpers: converts dollars to cents at the boundary, builds test rule parameters from the shipped rules, boots the app and API environment on a fresh database (embedded, or a copy of one migrated template on the Postgres server in TEST_DATABASE_URL), plays a software passkey so test sign-ins use the default second factor, gives a copy of a database whose matching queries fail as an outage would, and waits by the clock for a background result.
 * @module support
 * @see settings/rules
 * @remarks
 * Data handled: test inputs and throwaway passkey key pairs held in memory. No shared database rows are populated by this module.
 * Access: none - tests must explicitly create any required users, cases, and rule records. When TEST_DATABASE_URL is set, connects to that Postgres server as a login that may create and drop databases named qcp_tpl_*, qcp_t_* and qcp_b_*; each test's copy is dropped when the test ends.
 */
import { after, afterEach } from "node:test";
import { createServer, type Socket } from "node:net";
import { once } from "node:events";
import { z } from "zod";
import {
  calc as calcC,
  variance as varianceC,
  rulesInForceOnForSampleMonth,
  type Inputs,
  type RuleContext,
  type CalcResult,
  type Variance,
} from "../server/domain/calc.js";
import { ruleSetFromSourceFiles } from "../server/rules/load.js";
import { evaluate } from "../server/rules/evaluate.js";
import { RuleSet } from "../server/rules/ruleset.js";
import { QcRules } from "../server/domain/qc_rules.js";
import type { Db } from "../server/db/client.js";
import type { AgencyConfig } from "../server/config.js";
import { configureAgencyDatabase } from "../server/configure_agency.js";

/** One local, synthetic-only clamd-protocol fixture shared by tests that exercise uploads. */
let testClamd: Promise<{ url: string; host: string }> | undefined;
async function testScanner() {
  testClamd ??= (async () => {
    const server = createServer((socket: Socket) => {
      let pending = Buffer.alloc(0);
      socket.on("data", (chunk: Buffer) => {
        pending = Buffer.concat([pending, chunk]);
        const command = pending.indexOf("zINSTREAM\0");
        if (command < 0) return;
        let offset = command + "zINSTREAM\0".length;
        while (pending.length >= offset + 4) {
          const size = pending.readUInt32BE(offset);
          offset += 4;
          if (size === 0) {
            socket.end("stream: OK\0");
            return;
          }
          if (pending.length < offset + size) return;
          offset += size;
        }
      });
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    server.unref();
    return {
      host: "127.0.0.1",
      url: `tcp://127.0.0.1:${(server.address() as { port: number }).port}`,
    };
  })();
  return testClamd;
}

export type { Inputs };
/** Tests are written in dollars, as the hand-worked cases were. These wrappers convert at the boundary only; the product itself uses whole cents. */
const MONEY = [
  "earned",
  "unearned",
  "medical",
  "depcare",
  "child",
  "rent",
  "util",
] as const;
export const toCents = (i: Inputs): Inputs => {
  const o = { ...i };
  for (const k of MONEY) o[k] = Math.round(i[k] * 100);
  return o;
};
export const toDollars = (c: number) => c / 100;

export interface TestCtx extends RuleContext {
  thresh: number;
}
/** Rules as of the sample month (default October 2026, FY2027). */
export function testParams(sampleMonth = "2026-10"): TestCtx {
  const rules = ruleSetFromSourceFiles();
  const scope = { rulesInForceOn: rulesInForceOnForSampleMonth(sampleMonth) };
  return {
    rules,
    scope,
    thresh: toDollars(
      evaluate(rules, {}, scope, ["snap.param.tolerance"]).values[
        "snap.param.tolerance"
      ] as number,
    ),
  };
}
/** The same rules for a State that keeps cents in income calculations, as its TANF program does (7 CFR 273.10(e)(1)(ii)(B)): a State rule sets snap.opt.round_income_to_dollar to false. */
export function keepCents(ctx: TestCtx, jurisdiction = "WY"): TestCtx {
  const opt = ctx.rules.resolve(
    "snap.opt.round_income_to_dollar",
    ctx.scope,
  ).rule;
  const rules = new RuleSet(ctx.rules.all());
  rules.add({ ...opt, jurisdiction, authority: "option", value: false });
  return { ...ctx, rules, scope: { ...ctx.scope, jurisdiction } };
}
export interface CalcD extends Omit<CalcResult, "L"> {
  L: Record<number, number>;
}
export function calc(i: Inputs, ctx: RuleContext): CalcD {
  const r = calcC(toCents(i), ctx);
  const L: Record<number, number> = {};
  for (const [k, v] of Object.entries(r.L)) L[Number(k)] = toDollars(v);
  return { ...r, L, allot: toDollars(r.allot) };
}
export function variance(
  ew: Inputs,
  sq: Inputs,
  ctx: RuleContext,
): Omit<Variance, "a" | "b"> & { a: CalcD; b: CalcD } {
  const v = varianceC(toCents(ew), toCents(sq), ctx);
  const d = (r: CalcResult): CalcD => {
    const L: Record<number, number> = {};
    for (const [k, x] of Object.entries(r.L)) L[Number(k)] = toDollars(x);
    return { ...r, L, allot: toDollars(r.allot) };
  };
  return {
    ...v,
    a: d(v.a),
    b: d(v.b),
    amt: toDollars(v.amt),
    diff: toDollars(v.diff),
  };
}

/** The same rules with a State override of the tolerance threshold, read as that State. */
export function withTolerance(base: TestCtx, dollars: number): TestCtx {
  const cur = base.rules.resolve("snap.param.tolerance", base.scope).rule;
  const rules = new RuleSet(base.rules.all());
  rules.add({
    ...cur,
    jurisdiction: "MD",
    value: Math.round(dollars * 100),
    effective: { from: "2000-01-01" },
  });
  return {
    ...base,
    rules,
    scope: { ...base.scope, jurisdiction: "MD" },
    thresh: dollars,
  };
}

/** QC procedure rules straight from settings/rules, for tests with no database. The sample month only picks the edition in force. */
const FILE_QC = new QcRules(ruleSetFromSourceFiles());
export const ARB = FILE_QC.arbitration("2025-01");
export const HOLIDAYS = ARB.holidayRules;
export const ANY_NAT = FILE_QC.anyElementNatures("2025-01");
/** Illustrative tiers for the cost-share arithmetic. The real tiers are an unchecked draft rule and are not loaded. */
export const TIERS = [
  { minPer: 0, sharePct: 0 },
  { minPer: 6, sharePct: 5 },
  { minPer: 8, sharePct: 10 },
  { minPer: 10, sharePct: 15 },
];
/** Reads configured QC rules from the database; it inserts no records. */
export async function qcFor(db: Db): Promise<QcRules> {
  return QcRules.fromDb(db);
}

// ---- API harness: an in-memory app with no pre-created application records ----
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import {
  openLocalDb,
  openPgDb,
  schemaChecksum,
  type Db as DbApi,
} from "../server/db/client.js";
import type { PGlite } from "@electric-sql/pglite";
/** What a test may rely on: the product's one database surface. The embedded database is also a PGlite, which only this file uses. */
type TestDb = DbApi;
type EmbeddedDb = PGlite & DbApi;
import { loadStateConfig } from "../server/config.js";
import { buildApp } from "../server/app.js";
import { addDays, todayYmd } from "../server/domain/deadlines.js";
import { createHash, createSign, generateKeyPairSync } from "node:crypto";
import { isoCBOR } from "@simplewebauthn/server/helpers";

export interface Jar {
  cookie?: string;
  csrf?: string;
}

/** Validate API response JSON before tests inspect fields or array entries. */
export const jsonObject = (value: unknown) =>
  z.record(z.string(), z.unknown()).parse(value);
export const jsonArray = (value: unknown) => z.array(z.unknown()).parse(value);
export const jsonString = (value: unknown) => z.string().parse(value);

/**
 * A software passkey for tests: an ES256 (P-256) key that answers the server's WebAuthn registration and sign-in options the way a browser and authenticator would
 * (W3C Web Authentication Level 3: attestation "none", user present and user verified flags). No maintained Node package plays the authenticator side, so this is written here.
 */
export class SoftPasskey {
  private key = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  readonly id = randomBytes(16);
  private count = 0;
  constructor(private origin: string) {}
  private rpHash() {
    return createHash("sha256").update(new URL(this.origin).hostname).digest();
  }
  private clientData(type: string, challenge: string) {
    return Buffer.from(
      JSON.stringify({
        type,
        challenge,
        origin: this.origin,
        crossOrigin: false,
      }),
    );
  }
  private counter() {
    const b = Buffer.alloc(4);
    b.writeUInt32BE(++this.count);
    return b;
  }
  /** The browser's answer to `navigator.credentials.create` for the given registration options. */
  register(opts: { challenge: string }) {
    const jwk = this.key.publicKey.export({ format: "jwk" });
    const cose = isoCBOR.encode(
      new Map<number, number | Uint8Array>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, Buffer.from(jwk.x!, "base64url")],
        [-3, Buffer.from(jwk.y!, "base64url")],
      ]),
    );
    const len = Buffer.alloc(2);
    len.writeUInt16BE(this.id.length);
    const authData = Buffer.concat([
      this.rpHash(),
      Buffer.from([0x45]),
      this.counter(),
      Buffer.alloc(16),
      len,
      this.id,
      Buffer.from(cose),
    ]);
    const att = isoCBOR.encode(
      new Map<string, string | Uint8Array | Map<string, string>>([
        ["fmt", "none"],
        ["attStmt", new Map<string, string>()],
        ["authData", authData],
      ]),
    );
    const id = this.id.toString("base64url");
    return {
      id,
      rawId: id,
      type: "public-key",
      clientExtensionResults: {},
      response: {
        clientDataJSON: this.clientData(
          "webauthn.create",
          opts.challenge,
        ).toString("base64url"),
        attestationObject: Buffer.from(att).toString("base64url"),
        transports: ["internal"],
      },
    };
  }
  /** The browser's answer to `navigator.credentials.get` for the given sign-in options. */
  assert(opts: { challenge: string }) {
    const authData = Buffer.concat([
      this.rpHash(),
      Buffer.from([0x05]),
      this.counter(),
    ]);
    const cd = this.clientData("webauthn.get", opts.challenge);
    const sig = createSign("sha256")
      .update(
        Buffer.concat([authData, createHash("sha256").update(cd).digest()]),
      )
      .sign(this.key.privateKey);
    const id = this.id.toString("base64url");
    return {
      id,
      rawId: id,
      type: "public-key",
      clientExtensionResults: {},
      response: {
        clientDataJSON: cd.toString("base64url"),
        authenticatorData: authData.toString("base64url"),
        signature: sig.toString("base64url"),
      },
    };
  }
}
type Call<J extends Jar = Jar> = (
  jar: J,
  method: string,
  url: string,
  body?: unknown,
) => Promise<{ status: number; json: unknown }>;
/** Registers a new software passkey through the API for a session at the enroll stage, and returns it. */
export async function enrollPasskey<J extends Jar>(
  call: Call<J>,
  jar: J,
  origin: string,
): Promise<SoftPasskey> {
  const key = new SoftPasskey(origin);
  const o = await call(jar, "POST", "/api/auth/webauthn/register/options");
  assert.equal(o.status, 200, JSON.stringify(o.json));
  const v = await call(jar, "POST", "/api/auth/webauthn/register/verify", {
    response: key.register(o.json as { challenge: string }),
  });
  assert.equal(v.status, 200, JSON.stringify(v.json));
  return key;
}
/** Signs in or steps up with a registered software passkey through the API; returns the verify status. */
export async function usePasskey<J extends Jar>(
  call: Call<J>,
  jar: J,
  key: SoftPasskey,
  purpose: "login" | "stepup" = "login",
): Promise<number> {
  const o = await call(jar, "POST", "/api/auth/webauthn/auth/options");
  assert.equal(o.status, 200, JSON.stringify(o.json));
  return (
    await call(jar, "POST", "/api/auth/webauthn/auth/verify", {
      response: key.assert(o.json as { challenge: string }),
      purpose,
    })
  ).status;
}
/** A stand-in for the built web app, one per test process, so the tests never depend on a build: it holds one app page. Removed after the file's tests. */
export const WEB_ROOT = mkdtempSync(join(tmpdir(), "qcp-web-"));
writeFileSync(
  join(WEB_ROOT, "index.html"),
  "<!doctype html><title>test</title>\n",
);
after(() => rmSync(WEB_ROOT, { recursive: true, force: true }));
/** When set, tests run on this Postgres server instead of the embedded database. It must allow CREATE DATABASE. Each test gets its own copy of one migrated template database, made with CREATE DATABASE ... TEMPLATE (about 0.1 second, against 4 seconds to start and migrate the embedded database), and the copy is dropped when the test ends. */
const SERVER_URL = process.env.TEST_DATABASE_URL;
const TEMPLATE_PREFIX = "qcp_tpl_";
const COPY_PREFIX = "qcp_t_";
const BUILD_PREFIX = "qcp_b_";
/** One key so test processes take turns while one of them builds the template or copies it. */
const COPY_LOCK = 7_261_027;
const databaseUrl = (name: string): string => {
  const u = new URL(SERVER_URL!);
  u.pathname = `/${name}`;
  return u.toString();
};
let admin: Promise<pg.Client> | undefined;
const adminClient = (): Promise<pg.Client> =>
  (admin ??= (async () => {
    const c = new pg.Client({ connectionString: SERVER_URL });
    // An idle connection that the server drops emits 'error'; with no listener Node ends the whole test process (node-postgres, Client 'error' event).
    c.on("error", (e) =>
      console.error("test database admin connection error:", e.message),
    );
    await c.connect();
    return c;
  })());
const processAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};
/** Names like qcp_t_<pid>_<n> and qcp_b_<pid> carry the process that made them. A database whose process has gone is left over from a run that crashed. */
const leftOver = (name: string): boolean => {
  if (name.startsWith(TEMPLATE_PREFIX))
    return name !== TEMPLATE_PREFIX + schemaChecksum().slice(0, 12);
  if (name.startsWith(COPY_PREFIX) || name.startsWith(BUILD_PREFIX))
    return !processAlive(Number(name.split("_")[2]));
  return false;
};
/** Builds the migrated template under a build name and renames it when complete, so a crash never leaves a half-built template under the real name. Old templates and databases left by crashed runs are dropped first. */
async function buildTemplate(c: pg.Client, template: string): Promise<void> {
  const id = (n: string) => c.escapeIdentifier(n);
  const { rows } = await c.query<{ datname: string }>(
    "SELECT datname FROM pg_database WHERE datname LIKE ANY ($1)",
    [[`${TEMPLATE_PREFIX}%`, `${COPY_PREFIX}%`, `${BUILD_PREFIX}%`]],
  );
  for (const { datname } of rows)
    if (leftOver(datname))
      await c.query(`DROP DATABASE IF EXISTS ${id(datname)} WITH (FORCE)`);
  const build = `${BUILD_PREFIX}${process.pid}`;
  await c.query(`DROP DATABASE IF EXISTS ${id(build)} WITH (FORCE)`);
  await c.query(`CREATE DATABASE ${id(build)}`);
  await (await openPgDb({ url: databaseUrl(build), max: 1 })).close();
  await c.query(`ALTER DATABASE ${id(build)} RENAME TO ${id(template)}`);
}
let copies = 0;
const copyNames = new Map<DbApi, string>();
/** A new database for one test: a copy of the template, which is built first if this schema has none yet. */
async function openServerDb(): Promise<TestDb> {
  const c = await adminClient();
  const id = (n: string) => c.escapeIdentifier(n);
  const template = TEMPLATE_PREFIX + schemaChecksum().slice(0, 12);
  const name = `${COPY_PREFIX}${process.pid}_${++copies}`;
  await c.query("SELECT pg_advisory_lock($1)", [COPY_LOCK]);
  try {
    const { rows } = await c.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [template],
    );
    if (!rows.length) await buildTemplate(c, template);
    await c.query(`CREATE DATABASE ${id(name)} TEMPLATE ${id(template)}`);
  } finally {
    await c.query("SELECT pg_advisory_unlock($1)", [COPY_LOCK]);
  }
  const db = await openPgDb({ url: databaseUrl(name), max: 2 });
  copyNames.set(db, name);
  return db;
}
async function dropServerDb(d: DbApi): Promise<void> {
  const name = copyNames.get(d);
  copyNames.delete(d);
  await d.close().catch(() => {});
  if (!name) return;
  const c = await adminClient();
  await c.query(
    `DROP DATABASE IF EXISTS ${c.escapeIdentifier(name)} WITH (FORCE)`,
  );
}

/** A fresh migrated in-memory database. Starting PGlite costs seconds, cloning a migrated one costs a fraction of that, so each test process migrates once and clones. */
let template: Promise<EmbeddedDb> | undefined;
const opened: EmbeddedDb[] = [];
// Registered when this module loads (the file's root), not inside a test, so it runs once after the whole file.
// Clones hold the process open, so every one is closed here.
after(async () => {
  for (const d of opened) await d.close().catch(() => {});
  if (template) await (await template).close().catch(() => {});
  for (const d of [...copyNames.keys()]) await dropServerDb(d);
  if (admin) await (await admin).end().catch(() => {});
});
/** One database per test file is reused: the first one a test opens is the file's pooled database, emptied after every test, and any further one in the same test is a fresh clone. Emptying keeps the migrated tables and costs a fraction of cloning (clone about 0.6 to 1 second, empty well under 0.1). */
let pooled: EmbeddedDb | undefined;
let pooledTaken = false;
let current: TestDb[] = [];
/** Removes every row from every table and restarts the counters. The append-only guards fire on row changes, so they are switched off for the emptying only. */
async function emptyAll(d: TestDb): Promise<void> {
  const { rows } = await d.query<{ t: string }>(
    "SELECT quote_ident(schemaname) || '.' || quote_ident(tablename) AS t FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'",
  );
  if (!rows.length) return;
  await d.exec(
    `SET session_replication_role = replica; TRUNCATE ${rows.map((r) => r.t).join(", ")} RESTART IDENTITY CASCADE; RESET session_replication_role;`,
  );
}
afterEach(async () => {
  const done = current;
  current = [];
  for (const d of done) {
    if (copyNames.has(d)) await dropServerDb(d);
    else if (d === pooled) {
      await emptyAll(d).catch(async () => {
        await d.close().catch(() => {});
        pooled = undefined;
      });
      pooledTaken = false;
    } else await d.close().catch(() => {});
  }
});
async function openEmbeddedDb(): Promise<TestDb> {
  template ??= openLocalDb() as Promise<EmbeddedDb>;
  let d: EmbeddedDb;
  if (!pooledTaken) {
    pooled ??= (await (await template).clone()) as EmbeddedDb;
    pooledTaken = true;
    d = pooled;
    if (!opened.includes(d)) opened.push(d);
  } else {
    d = (await (await template).clone()) as EmbeddedDb;
    opened.push(d);
  }
  return d;
}
export async function openTestDb(
  cfg: AgencyConfig = loadStateConfig(),
): Promise<TestDb> {
  const d = SERVER_URL ? await openServerDb() : await openEmbeddedDb();
  current.push(d);
  await configureAgencyDatabase(d, cfg);
  return d;
}
/** The same database, except that any query whose text contains `fragment` fails as a database outage would. Tests use it to check that a failed read is reported, never shown as an empty result. A plain text match, so no pattern built from a caller's input runs. */
export function failingDb(db: Db, fragment: string): Db {
  return new Proxy(db, {
    get(target, key) {
      if (key === "query")
        return (sql: string, params?: unknown[]) =>
          sql.includes(fragment)
            ? Promise.reject(new Error("database unavailable"))
            : target.query(sql, params);
      const value: unknown = Reflect.get(target, key);
      return typeof value === "function"
        ? (value as (...args: unknown[]) => unknown).bind(target)
        : value;
    },
  });
}
/** A date `offsetDays` from today in the agency's time zone (accountManagement.workHours.timeZone), as YYYY-MM-DD. Server code counts days from this date, so tests that set due dates relative to "today" use it too. */
export function agencyDay(offsetDays = 0, state?: string): string {
  const tz = loadStateConfig(state).accountManagement.workHours.timeZone;
  return addDays(todayYmd(tz), offsetDays);
}
/** The address the test app runs at. The WebAuthn relying party and origin come from it. */
export const BASE_URL = "http://localhost:3999";
/** The product's own start-up (rules, stage positions, deployment checks, services) on a fresh test database. Tests build their world here and never wire services by hand. */
export async function bootWorld(
  mut?: (c: ReturnType<typeof loadStateConfig>) => void,
  state?: string,
  documentScanner?:
    import("../server/domain/documents/virus_scan.js").DocumentScanner | null,
  practiceEmail?: import("../server/routes/hub.js").Deps["practiceEmail"],
) {
  const cfg = loadStateConfig(state);
  const scanner = await testScanner();
  cfg.documents.virusScan = { url: scanner.url, timeoutMs: 5000 };
  cfg.outboundHosts = [...new Set([...cfg.outboundHosts, scanner.host])];
  cfg.auth.password.pbkdf2Iterations = 1000;
  mut?.(cfg);
  const db = await openTestDb(cfg);
  const secondLookDir = mkdtempSync(join(tmpdir(), "qcp-models-"));
  cpSync(
    "settings/screening/giannella-snap-qc/MANIFEST.json",
    join(secondLookDir, "MANIFEST.json"),
  );
  cpSync(
    "settings/screening/giannella-snap-qc/lists",
    join(secondLookDir, "lists"),
    { recursive: true },
  );
  const key = randomBytes(32);
  const built = await buildApp({
    db,
    cfg,
    key,
    baseUrl: BASE_URL,
    webRoot: WEB_ROOT,
    documentScanner,
    practiceEmail,
    secondLookDir,
  });
  built.app.addHook("onClose", (_instance, done) => {
    rmSync(secondLookDir, { recursive: true, force: true });
    done();
  });
  return { cfg, db, key, secondLookDir, ...built };
}
export async function apiEnv(
  mut?: (c: ReturnType<typeof loadStateConfig>) => void,
  documentScanner?:
    import("../server/domain/documents/virus_scan.js").DocumentScanner | null,
  state?: string,
  practiceEmail?: import("../server/routes/hub.js").Deps["practiceEmail"],
) {
  const { cfg, db, ...built } = await bootWorld(
    mut,
    state,
    documentScanner,
    practiceEmail,
  );
  const call = async (
    jar: Jar,
    method: string,
    url: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    const r = await built.app.inject({
      method: method as "GET",
      url,
      payload: body as object,
      headers: {
        ...(jar.cookie ? { cookie: jar.cookie } : {}),
        ...(jar.csrf && method !== "GET" ? { "x-csrf-token": jar.csrf } : {}),
        ...headers,
      },
    });
    const sc = r.headers["set-cookie"];
    if (sc) jar.cookie = String(Array.isArray(sc) ? sc[0] : sc).split(";")[0];
    let json = null;
    try {
      json = r.json();
    } catch {
      /* not json */
    }
    return { status: r.statusCode, json };
  };
  /** The software passkey each person registered in this environment, by email. */
  const passkeys = new Map<string, SoftPasskey>();
  const origin = new URL(BASE_URL).origin;
  /** Signs in only with a password explicitly supplied by the test. */
  const signin = async (email: string, password: string): Promise<Jar> => {
    const jar: Jar = {};
    const l = await call(jar, "POST", "/api/auth/login", { email, password });
    assert.equal(l.status, 200);
    jar.csrf = l.json.csrf;
    if (l.json.stage === "enroll")
      passkeys.set(email, await enrollPasskey(call, jar, origin));
    else if (l.json.stage === "pending" && passkeys.has(email))
      assert.equal(await usePasskey(call, jar, passkeys.get(email)!), 200);
    return jar;
  };
  /** Steps up a signed-in person with their passkey, for gates that need a fresh second factor. */
  const stepUp = async (email: string, jar: Jar) =>
    usePasskey(call, jar, passkeys.get(email)!, "stepup");
  return { ...built, db, cfg, call, signin, stepUp, passkeys, origin };
}

/** The tables the given tables point to through foreign keys, as "table -> target" lines, read from the migrated database. Used to prove one feature's tables never depend on another's. */
export async function foreignKeysFrom(prefixes: string[]): Promise<string[]> {
  const db = await openTestDb();
  const { rows } = await db.query<{ t: string; r: string }>(
    "SELECT conrelid::regclass::text AS t, confrelid::regclass::text AS r FROM pg_constraint WHERE contype = 'f'",
  );
  return rows
    .filter((x) => prefixes.some((p) => x.t.startsWith(p)))
    .map((x) => `${x.t} -> ${x.r}`)
    .sort((a, b) => a.localeCompare(b));
}

/** Waits by the clock until `done` is true, running `step` before each look, and fails after 10 seconds. A count of loop turns or a fixed sleep ends too early on a busy machine. */
export async function until(done: () => boolean, step = () => {}) {
  const end = Date.now() + 10_000;
  while (!done()) {
    assert.ok(Date.now() < end, "timed out waiting");
    step();
    await new Promise((r) => setTimeout(r, 5));
  }
}
