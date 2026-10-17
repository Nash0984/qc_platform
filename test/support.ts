// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shared test helpers: converts dollars to cents at the boundary, builds test rule parameters (with a labelled test-only tolerance fixture), and boots the app and API environment on a fresh database.
 * @module support
 * @see config/rules
 * @remarks
 * Data handled: synthetic test data only; includes a labelled test-only tolerance fixture, never loaded by the product.
 * Access: none - test helpers; sign-in helpers act as the seeded demo users.
 */
import { after, afterEach } from "node:test";
import {
  calc as calcC,
  variance as varianceC,
  rulesInForceOnForSampleMonth,
  type Inputs,
  type RuleContext,
  type CalcResult,
  type Variance,
} from "../src/domain/calc.js";
import { seedRuleSet } from "../src/rules/load.js";
import { evaluate } from "../src/rules/evaluate.js";
import { RuleSet } from "../src/rules/ruleset.js";
import { QcRules } from "../src/domain/qcRules.js";
import { seedRules } from "../src/rules/store.js";
import type { Db } from "../src/db/client.js";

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
  const o: any = { ...i };
  for (const k of MONEY) o[k] = Math.round(i[k] * 100);
  return o;
};
export const toDollars = (c: number) => c / 100;

export interface TestCtx extends RuleContext {
  thresh: number;
}
/** Rules as of the sample month (default October 2026, FY2027).
 *  FNS has not published the FY2027 tolerance, so the shipped rules have none for October 2026 (a review there fails with "no rule").
 *  These calculation tests do not depend on the threshold value, so a clearly labelled test-only fixture stands in. It is never loaded by the product. */
export function testParams(sampleMonth = "2026-10"): TestCtx {
  const base = seedRuleSet();
  const scope = { rulesInForceOn: rulesInForceOnForSampleMonth(sampleMonth) };
  let rules = base;
  try {
    base.resolve("snap.param.tolerance", scope);
  } catch {
    const fy26 = base.resolve("snap.param.tolerance", {
      rulesInForceOn: "2026-09-01",
    }).rule;
    rules = new RuleSet(base.all());
    rules.add({
      ...fy26,
      value: 5800,
      effective: { from: scope.rulesInForceOn },
      source: {
        citation: "TEST FIXTURE: not a published FNS threshold",
        tier: 3,
      },
    } as any);
  }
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

/** The same rules with a State-layer override of the tolerance threshold, read as that State. */
export function withTolerance(base: TestCtx, dollars: number): TestCtx {
  const cur = base.rules.resolve("snap.param.tolerance", base.scope).rule;
  const rules = new RuleSet(base.rules.all());
  rules.add({
    ...cur,
    layer: "state",
    jurisdiction: "MD",
    value: Math.round(dollars * 100),
    effective: { from: "2000-01-01" },
  });
  return {
    ...base,
    rules,
    scope: { ...base.scope, state: "MD" },
    thresh: dollars,
  };
}

/** QC procedure rules straight from config/rules, for tests with no database. The sample month only picks the edition in force. */
const FILE_QC = new QcRules(seedRuleSet());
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
/** Seeds the rules into a test database and returns the provider the services read from. */
export async function qcFor(db: Db): Promise<QcRules> {
  await seedRules(db);
  return QcRules.fromDb(db);
}

// ---- API harness: an in-memory app with demo data and a signed-in session per demo user ----
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openLocalDb, type Db as DbApi } from "../src/db/client.js";
import type { PGlite } from "@electric-sql/pglite";
type TestDb = PGlite & DbApi;
import { loadStateConfig } from "../src/config.js";
import { buildApp } from "../src/app.js";
import { DEMO_PASSWORD, seedDemo } from "../tools/demo/seed.js";
import { currentCode } from "../src/auth/totp.js";

export type Jar = { cookie?: string; csrf?: string };
/** A stand-in for the built web app, one per test process, so the tests never depend on a build: it holds one app page. Removed after the file's tests. */
export const WEB_ROOT = mkdtempSync(join(tmpdir(), "qcp-web-"));
writeFileSync(
  join(WEB_ROOT, "index.html"),
  "<!doctype html><title>test</title>\n",
);
after(() => rmSync(WEB_ROOT, { recursive: true, force: true }));
/** A fresh migrated in-memory database. Starting PGlite costs seconds, cloning a migrated one costs a fraction of that, so each test process migrates once and clones. */
let template: Promise<TestDb> | undefined;
const opened: TestDb[] = [];
// Registered when this module loads (the file's root), not inside a test, so it runs once after the whole file.
// Clones hold the process open, so every one is closed here.
after(async () => {
  for (const d of opened) await d.close().catch(() => {});
  if (template) await (await template).close().catch(() => {});
});
/** One database per test file is reused: the first one a test opens is the file's pooled database, emptied after every test, and any further one in the same test is a fresh clone. Emptying keeps the migrated tables and costs a fraction of cloning (clone about 0.6 to 1 second, empty well under 0.1). */
let pooled: TestDb | undefined;
let pooledTaken = false;
let current: TestDb[] = [];
/** Removes every row from every table and restarts the counters. The append-only guards fire on row changes, so they are switched off for the emptying only. */
async function emptyAll(d: TestDb): Promise<void> {
  const { rows } = await d.query<{ t: string }>(
    `SELECT quote_ident(schemaname) || '.' || quote_ident(tablename) AS t FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'`,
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
    if (d === pooled) {
      await emptyAll(d).catch(async () => {
        await d.close().catch(() => {});
        pooled = undefined;
      });
      pooledTaken = false;
    } else await d.close().catch(() => {});
  }
});
export async function openTestDb(): Promise<TestDb> {
  template ??= openLocalDb() as Promise<TestDb>;
  let d: TestDb;
  if (!pooledTaken) {
    pooled ??= (await (await template).clone()) as TestDb;
    pooledTaken = true;
    d = pooled;
    if (!opened.includes(d)) opened.push(d);
  } else {
    d = (await (await template).clone()) as TestDb;
    opened.push(d);
  }
  current.push(d);
  // The test login owns the tables; map it to the demo agency so new rows get an agency (bootWorld re-maps it to the configured one).
  await d.query(
    `INSERT INTO db_login_agency (role_name, agency_id, purpose) VALUES (session_user, 'demo-state', 'owner') ON CONFLICT (role_name) DO UPDATE SET agency_id = 'demo-state'`,
  );
  return d;
}
/** The product's own start-up (rules, stage positions, deployment checks, services) on a fresh test database. Tests build their world here and never wire services by hand. */
export async function bootWorld(
  mut?: (c: ReturnType<typeof loadStateConfig>) => void,
  state?: string,
) {
  const cfg = loadStateConfig(state);
  cfg.auth.password.pbkdf2Iterations = 1000;
  mut?.(cfg);
  const db = await openTestDb();
  const built = await buildApp({
    db,
    cfg,
    key: randomBytes(32),
    baseUrl: "http://localhost:3999",
    webRoot: WEB_ROOT,
  });
  return { cfg, db, ...built };
}
export async function apiEnv(
  mut?: (c: ReturnType<typeof loadStateConfig>) => void,
) {
  const { cfg, db, ...built } = await bootWorld(mut);
  await seedDemo(db, cfg, built.auth, built.svc, 4);
  const call = async (
    jar: Jar,
    method: string,
    url: string,
    body?: unknown,
  ) => {
    const r = await built.app.inject({
      method: method as "GET",
      url,
      payload: body as object,
      headers: {
        ...(jar.cookie ? { cookie: jar.cookie } : {}),
        ...(jar.csrf && method !== "GET" ? { "x-csrf-token": jar.csrf } : {}),
      },
    });
    const sc = r.headers["set-cookie"];
    if (sc) jar.cookie = String(Array.isArray(sc) ? sc[0] : sc).split(";")[0];
    let json: any = null;
    try {
      json = r.json();
    } catch {
      /* not json */
    }
    return { status: r.statusCode, json };
  };
  const signin = async (email: string): Promise<Jar> => {
    const jar: Jar = {};
    const l = await call(jar, "POST", "/api/auth/login", {
      email,
      password: DEMO_PASSWORD,
    });
    assert.equal(l.status, 200);
    jar.csrf = l.json.csrf;
    if (l.json.stage === "enroll") {
      const s = await call(jar, "POST", "/api/auth/mfa/totp/enroll/start");
      assert.equal(
        (
          await call(jar, "POST", "/api/auth/mfa/totp/enroll/confirm", {
            code: currentCode(s.json.secret),
          })
        ).status,
        200,
      );
    }
    return jar;
  };
  return { ...built, db, cfg, call, signin };
}

/** The tables the given tables point to through foreign keys, as "table -> target" lines, read from the migrated database. Used to prove one feature's tables never depend on another's. */
export async function foreignKeysFrom(prefixes: string[]): Promise<string[]> {
  const db = await openTestDb();
  const { rows } = await db.query<{ t: string; r: string }>(
    `SELECT conrelid::regclass::text AS t, confrelid::regclass::text AS r FROM pg_constraint WHERE contype = 'f'`,
  );
  return rows
    .filter((x) => prefixes.some((p) => x.t.startsWith(p)))
    .map((x) => `${x.t} -> ${x.r}`)
    .sort();
}
