// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file API tests for the eligibility-system routes: the mapping lifecycle by role, loading an extract only under the approved mapping, a refused file loading nothing, and reject reasons without row content.
 * @module iee_routes.test
 * @see docs/IEE_ADAPTERS_DESIGN.md; gate HG-11
 * @remarks
 * Data handled: isolated test records only.
 * Access: test-created director, administrator, reviewer and supervisor identities.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { apiEnv, type Jar } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { generate } from "./iee/composite.js";
import Fastify from "fastify";
import { registerIeeRoutes } from "../server/routes/iee.js";
import { DomainError } from "../server/domain/errors.js";
import type { MappingRegistry } from "../server/iee/field_mapping_approvals.js";
import type { IeeExtractStore } from "../server/iee/saved_extracts.js";
import type { IeeRecompute } from "../server/iee/recompute.js";
import type { IeeScheduleService } from "../server/iee/schedule.js";
import type { Principal } from "../server/policy/permissions.js";

process.env.QCP_DATA_KEY = process.env.QCP_DATA_KEY ?? "11".repeat(32);
const base = JSON.parse(
  readFileSync(
    new URL("../settings/iee/composite-test.json", import.meta.url),
    "utf8",
  ),
);
const mapping = (state: string) => ({
  ...base,
  id: `${state.toLowerCase()}-api`,
  state,
  testOnly: false,
});

async function actors(e: Awaited<ReturnType<typeof apiEnv>>) {
  const supervisor = await createTestActor(e, {
    name: "Test QC supervisor",
    roles: ["qc_supervisor"],
  });
  const reviewer = await createTestActor(e, {
    name: "Test QC reviewer",
    roles: ["qc_reviewer"],
    supervisorId: supervisor.id,
  });
  const director = await createTestActor(e, {
    name: "Test QC director",
    roles: ["qc_director"],
  });
  const admin = await createTestActor(e, {
    name: "Test system administrator",
    roles: ["system_admin"],
  });
  return {
    admin: await admin.signIn(),
    director: await director.signIn(),
    reviewer: await reviewer.signIn(),
  };
}

test("mapping lifecycle over the API, then a load under the approved mapping", async () => {
  const e = await apiEnv();
  const { admin, director: dir, reviewer: rev } = await actors(e);
  const g = generate("api", 6);
  const up = (jar: Jar, extra: object = {}) =>
    e.call(jar, "POST", "/api/iee/extracts", {
      stateCode: "DE",
      sourceLabel: "nightly",
      cases: g.cases,
      members: g.members,
      ...extra,
    });
  assert.equal((await e.call(rev, "GET", "/api/iee")).status, 403);
  assert.equal((await up(dir)).status, 409, "no mapping approved yet");
  const prop = await e.call(admin, "POST", "/api/iee/mappings", {
    stateCode: "DE",
    mapping: mapping("DE"),
    reason: "Delaware extract layout",
  });
  assert.equal(prop.status, 200);
  assert.equal(
    (
      await e.call(admin, "POST", `/api/iee/mappings/${prop.json.id}/approve`, {
        note: "I should not be able to",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await e.call(dir, "POST", `/api/iee/mappings/${prop.json.id}/approve`, {
        note: "Checked against the layout",
      })
    ).status,
    200,
  );
  const view = await e.call(dir, "GET", "/api/iee");
  assert.equal(view.json.active.DE.version, 1);
  assert.equal((await up(admin)).status, 403, "the administrator cannot load");
  const ok = await up(dir);
  assert.equal(ok.status, 200);
  assert.equal(ok.json.nCases, 6);
  assert.equal((await up(dir)).json.alreadyLoaded, true);
  assert.equal((await e.call(dir, "GET", "/api/iee")).json.extracts.length, 1);
});

test("a damaged file is refused whole and loads nothing; rejects show reasons, never content", async () => {
  const e = await apiEnv();
  const { admin, director: dir, reviewer: rev } = await actors(e);
  const p = await e.call(admin, "POST", "/api/iee/mappings", {
    stateCode: "MD",
    mapping: mapping("MD"),
    reason: "Maryland extract layout",
  });
  await e.call(dir, "POST", `/api/iee/mappings/${p.json.id}/approve`, {
    note: "Checked against the layout",
  });
  const g = generate("dmg", 4);
  const bad = await e.call(dir, "POST", "/api/iee/extracts", {
    stateCode: "MD",
    sourceLabel: "x",
    cases: g.cases.replace("CASE_NO", "CASE_ID"),
    members: g.members,
  });
  assert.equal(bad.status, 422);
  assert.equal(bad.json.error, "extract_refused");
  assert.match(JSON.stringify(bad.json), /header mismatch/);
  assert.equal((await e.call(dir, "GET", "/api/iee")).json.extracts.length, 0);
  const part = await e.call(dir, "POST", "/api/iee/extracts", {
    stateCode: "MD",
    sourceLabel: "y",
    cases: g.cases + "short|row\n",
    members: g.members + "secret words\n",
  });
  assert.equal(part.status, 200);
  const rj = await e.call(
    dir,
    "GET",
    `/api/iee/extracts/${part.json.id}/rejects`,
  );
  assert.equal(rj.json.length, 2);
  assert.ok(
    !JSON.stringify(rj.json).includes("secret") &&
      !JSON.stringify(rj.json).includes("short"),
  );
  assert.equal(
    (await e.call(rev, "GET", `/api/iee/extracts/${part.json.id}/rejects`))
      .status,
    403,
  );
});

/** The IEE routes on their own, with a mapping list that is empty and an extract list that fails the way `fail` says. */
async function ieeAppWhereExtractsFail(fail: Error) {
  const app = Fastify();
  registerIeeRoutes(app, {
    registry: {
      list: () => Promise.resolve([]),
      active: () => Promise.resolve(null),
    } as unknown as MappingRegistry,
    store: {
      list: () => Promise.reject(fail),
    } as unknown as IeeExtractStore,
    recompute: {} as IeeRecompute,
    schedules: {} as IeeScheduleService,
    caseKey: () => "key",
    principalOf: () =>
      Promise.resolve({
        id: "u1",
        kind: "human",
        roles: ["system_admin"],
      } as Principal),
  });
  await app.ready();
  return app;
}

test("a failed read of the extracts is an error; a person who may not read extracts sees none", async () => {
  // Only the parts of each service this route reads are stubbed; the casts say so.
  const down = await ieeAppWhereExtractsFail(new Error("database unavailable"));
  assert.equal(
    (await down.inject({ method: "GET", url: "/api/iee" })).statusCode,
    500,
  );
  const refused = await ieeAppWhereExtractsFail(
    new DomainError("forbidden", "no permission to read IEE extracts", 403),
  );
  const r = await refused.inject({ method: "GET", url: "/api/iee" });
  assert.equal(r.statusCode, 200);
  assert.deepEqual(
    (JSON.parse(r.body) as { extracts: unknown[] }).extracts,
    [],
  );
});
