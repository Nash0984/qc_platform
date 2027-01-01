// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Checks the menu sections: every page a role may open is in exactly one section, the side menu stays at six links or fewer, and the role's main tasks come first as tabs.
 * @module menu_groups.test
 * @remarks Data handled: configured role ids, permissions and page keys only.
 * Access: pure configuration test; no database or user records.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadStateConfig } from "../server/config.js";
import { MENU_GROUPS, pagesFor } from "../server/domain/page_registry.js";
import { Policy } from "../server/policy/permissions.js";
import {
  MESSAGES_SECTION,
  activeEntry,
  menuSections,
  type MenuPage,
} from "../portal/lib/menu_groups.js";

const cfg = loadStateConfig("demo");
const policy = new Policy(cfg);

/** The pages the server lists for a role, as /api/auth/me sends them. */
function pagesOf(roleId: string): MenuPage[] {
  const permissions = policy.permissionsOf({
    id: `menu-test-${roleId}`,
    kind: cfg.roles[roleId].kind,
    roles: [roleId],
    aal: 0,
  });
  return pagesFor(permissions, { callCenter: true });
}

const humanRoles = Object.keys(cfg.roles).filter(
  (id) => cfg.roles[id].kind === "human",
);
const sectionsOf = (roleId: string, counts: Record<string, number> = {}) =>
  menuSections({
    pages: pagesOf(roleId),
    menu: cfg.roles[roleId].menu ?? null,
    counts,
  });

test("every page a role may open is in exactly one section, for every role", () => {
  for (const roleId of humanRoles) {
    const shown = sectionsOf(roleId).flatMap((s) => s.items.map((i) => i.key));
    const allowed = pagesOf(roleId)
      .filter((p) => p.group)
      .map((p) => p.key);
    assert.equal(new Set(shown).size, shown.length, `${roleId} no repeats`);
    assert.deepEqual(shown.toSorted(), allowed.toSorted(), roleId);
  }
});

test("the side menu has at most six links, in the registry order, starting with Home", () => {
  for (const roleId of humanRoles) {
    const names = sectionsOf(roleId).map((s) => s.name);
    const side = names.filter((n) => n !== MESSAGES_SECTION);
    assert.ok(side.length <= 6, `${roleId}: ${side.join(", ")}`);
    assert.equal(side[0], "Home", roleId);
    assert.deepEqual(
      names,
      MENU_GROUPS.filter((g) => names.includes(g)),
      `${roleId} order`,
    );
  }
});

test("a role's main tasks come first in their section, and the section opens on the first one", () => {
  const results = sectionsOf("qc_director").find((s) => s.name === "Results");
  assert.ok(results);
  const main = cfg.roles.qc_director.menu!.main.filter((k) =>
    results.items.some((i) => i.key === k),
  );
  assert.ok(main.length > 1);
  assert.deepEqual(
    results.items.slice(0, main.length).map((i) => i.key),
    main,
  );
  assert.equal(results.to, `/${main[0]}`);
});

test("Cases opens the case list for every role that can read cases", () => {
  for (const roleId of humanRoles) {
    const cases = sectionsOf(roleId).find((s) => s.name === "Cases");
    if (cases?.items.some((i) => i.key === "cases"))
      assert.equal(cases.to, "/cases", roleId);
  }
});

test("unknown and hidden keys in main add nothing", () => {
  const pages = pagesOf("qc_reviewer");
  assert.ok(!pages.some((p) => p.key === "accounts"));
  const keysWith = (main: string[]) =>
    menuSections({ pages, menu: { start: "reviewer", main }, counts: {} })
      .flatMap((s) => s.items.map((i) => i.key))
      .toSorted();
  assert.deepEqual(keysWith(["no-such-page", "accounts"]), keysWith([]));
});

test("a section shows the count its name explains, and no other", () => {
  const sections = sectionsOf("qc_supervisor", {
    open: 4,
    review: 2,
    unread: 3,
    late: 1,
  });
  const badge = (name: string) => sections.find((s) => s.name === name)?.badge;
  assert.equal(badge("Cases"), 4);
  assert.equal(badge("Quality checks"), 2);
  assert.equal(badge(MESSAGES_SECTION), 3);
  assert.equal(badge("Results"), undefined, "late cases show on their own tab");
  assert.equal(
    sections.flatMap((s) => s.items).find((i) => i.key === "timeliness")?.badge,
    1,
  );
});

test("the open page, and a page inside it, marks its section and tab", () => {
  const sections = sectionsOf("qc_reviewer");
  assert.equal(activeEntry(sections, "/")?.entry.key, "");
  assert.equal(activeEntry(sections, "/letters")?.section.name, "Cases");
  const inCase = activeEntry(sections, "/case/abc");
  assert.equal(inCase?.section.name, "Cases");
  assert.equal(inCase?.entry.key, "cases");
  assert.equal(activeEntry(sections, "/no-such-page"), undefined);
});
