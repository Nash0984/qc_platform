// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the per-role start page and short menu setting (`menu.start`, `menu.main`): the four configured roles, a role without a menu, a person with two roles, filtering of pages the person cannot open, and refusal of unknown page keys at start.
 * @module role_menu.test
 * @see settings/policy/base.json; server/domain/page_registry.ts
 * @remarks
 * Data handled: synthetic test accounts only; passwords are random throwaway values.
 * Access: the tests sign in as test accounts and read /api/auth/me; the setting never grants access, and these tests prove main is cut down to pages the person can open.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  AgencyConfigSchema,
  loadStateConfig,
  validateInvariants,
} from "../server/config.js";
import { PAGES } from "../server/domain/page_registry.js";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";

type MenuReply = { start: string; main: string[] } | null;

/** Signs in one test account and returns what /api/auth/me says about its menu and pages. */
async function meFor(
  e: Awaited<ReturnType<typeof apiEnv>>,
  roles: string[],
): Promise<{
  menu: MenuReply;
  pages: string[];
  roles: string[];
}> {
  const actor = await createTestActor(e, { name: "Menu Test", roles });
  const jar = await actor.signIn();
  const me = (await e.call(jar, "GET", "/api/auth/me")).json as {
    stage: string;
    menu: MenuReply;
    pages: { key: string }[];
    user: { roles: string[] };
  };
  assert.equal(me.stage, "full");
  return {
    menu: me.menu,
    pages: me.pages.map((p) => p.key),
    roles: me.user.roles,
  };
}

test("each of the four roles gets its start kind and a main list that is ordered as set and is a subset of its pages", async () => {
  const e = await apiEnv();
  for (const role of [
    "qc_director",
    "qc_supervisor",
    "qc_reviewer",
    "policy_staff",
  ]) {
    const set = e.cfg.roles[role].menu;
    assert.ok(set, `${role} has a menu in the settings`);
    const me = await meFor(e, [role]);
    assert.ok(me.menu, `${role} gets a menu`);
    assert.equal(me.menu.start, set.start);
    for (const key of me.menu.main)
      assert.ok(me.pages.includes(key), `${role}: ${key} is a page it opens`);
    assert.deepEqual(
      me.menu.main,
      set.main.filter((key) => me.pages.includes(key)),
      `${role} main keeps the order in the settings`,
    );
    assert.ok(me.menu.main.length > 0, `${role} main is not empty`);
  }
});

test("a role without a menu gets menu null and keeps its pages", async () => {
  const e = await apiEnv();
  assert.equal(e.cfg.roles.trainer.menu, undefined);
  const me = await meFor(e, ["trainer"]);
  assert.equal(me.menu, null);
  assert.ok(me.pages.includes("training"));
});

test("a person with two roles gets the menu of the first role that has one", async () => {
  const e = await apiEnv();
  const me = await meFor(e, ["qc_supervisor", "qc_reviewer"]);
  const first = me.roles.find((r) => e.cfg.roles[r].menu)!;
  assert.deepEqual(me.menu?.start, e.cfg.roles[first].menu!.start);
  assert.deepEqual(
    me.menu?.main,
    e.cfg.roles[first].menu!.main.filter((key) => me.pages.includes(key)),
  );
});

test("main never lists a page the person cannot open", async () => {
  const e = await apiEnv((cfg) => {
    // transmittal needs transmit:create and audit needs audit:read; a reviewer holds neither.
    cfg.roles.qc_reviewer.menu!.main = [
      "transmittal",
      ...cfg.roles.qc_reviewer.menu!.main,
      "audit",
    ];
  });
  const me = await meFor(e, ["qc_reviewer"]);
  assert.ok(!me.pages.includes("transmittal"));
  assert.ok(!me.pages.includes("audit"));
  assert.ok(e.cfg.roles.qc_reviewer.menu!.main.includes("transmittal"));
  assert.ok(!me.menu!.main.includes("transmittal"));
  assert.ok(!me.menu!.main.includes("audit"));
  assert.deepEqual(
    me.menu!.main,
    me.menu!.main.filter((key) => me.pages.includes(key)),
  );
});

test("an unknown page key in menu.main fails validation with a message that names the role and the key", () => {
  const cfg = loadStateConfig("demo");
  assert.deepEqual(
    validateInvariants(cfg).filter((m) => m.includes("menu.main")),
    [],
  );
  cfg.roles.qc_reviewer.menu!.main.push("not-a-page");
  const problems = validateInvariants(cfg).filter((m) =>
    m.includes("menu.main"),
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /role qc_reviewer/);
  assert.match(problems[0], /"not-a-page"/);
  assert.match(problems[0], /Use a page key from the page list/);
});

test("the setting accepts only the four start kinds and no repeated key", () => {
  const role = loadStateConfig("demo").roles.qc_reviewer;
  const roles = AgencyConfigSchema.shape.roles;
  const parse = (menu: unknown) =>
    roles.safeParse({ qc_reviewer: { ...role, menu } });
  assert.ok(parse({ start: "reviewer", main: ["cases"] }).success);
  assert.ok(!parse({ start: "admin", main: ["cases"] }).success);
  assert.ok(!parse({ start: "reviewer", main: ["cases", "cases"] }).success);
  assert.ok(!parse({ start: "reviewer", main: [""] }).success);
  assert.ok(!parse({ start: "reviewer" }).success);
});

test("every agency settings folder loads and every menu key is a page in the registry", () => {
  const folder = fileURLToPath(
    new URL("../settings/agencies", import.meta.url),
  );
  const keys = new Set(PAGES.map((p) => p.key));
  for (const agency of readdirSync(folder)) {
    const cfg = loadStateConfig(agency);
    for (const [id, role] of Object.entries(cfg.roles))
      for (const key of role.menu?.main ?? [])
        assert.ok(keys.has(key), `${agency} ${id}: ${key}`);
  }
});
