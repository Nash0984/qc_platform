// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that rules resolve through the jurisdiction tree: the nearest jurisdiction's rule wins, a comparison shows each rule beside the rule above it, floorId links are linted, two equally near jurisdictions are refused, an unknown jurisdiction fails, the Delaware pairing, and the comparison API.
 * @module jurisdiction_rules.test
 * @see DE-9.4
 * @remarks
 * Data handled: none (rules only).
 * Access: enforced by the API under test; needs a session.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  JurisdictionTree,
  RuleError,
  RuleSet,
  lintRule,
  type RuleRecord,
} from "../server/rules/index.js";

const src = { citation: "test", snippet: "q", tier: 0 as const };
const R = (
  id: string,
  value: unknown,
  extra: Partial<RuleRecord> = {},
): RuleRecord => ({
  id,
  jurisdiction: "US",
  program: "SNAP",
  kind: "parameter",
  title: id,
  effective: { from: "2000-01-01" },
  unit: "cents",
  value,
  source: src,
  status: "active",
  ...extra,
});

test("resolution: the rule from the jurisdiction nearest the one in scope wins, and the ones above it are listed as overridden", () => {
  const rs = new RuleSet([
    R("cap", 1),
    R("cap", 2, { jurisdiction: "NY", authority: "option" }),
    R("cap", 3, { jurisdiction: "NYC", authority: "option" }),
  ]);
  const at = (jurisdiction?: string) =>
    rs.resolve("cap", { rulesInForceOn: "2026-10-01", jurisdiction });
  assert.equal(at("NYC").rule.value, 3);
  assert.deepEqual(
    at("NYC").overrides.map((o) => o.jurisdiction),
    ["NY", "US"],
  );
  assert.equal(
    at("NY").rule.value,
    2,
    "a State sees its own rule, not the city rule below it",
  );
  assert.equal(
    at("MD").rule.value,
    1,
    "a State with no rule of its own falls to the top",
  );
  assert.equal(
    at(undefined).rule.value,
    1,
    "no jurisdiction in scope: roots only",
  );
});

test("resolution: an unknown jurisdiction in scope fails instead of falling back", () => {
  const rs = new RuleSet([R("cap", 1)]);
  assert.throws(
    () =>
      rs.resolve("cap", { rulesInForceOn: "2026-10-01", jurisdiction: "ZZ" }),
    (e: unknown) => e instanceof RuleError && e.code === "unknown_jurisdiction",
  );
});

test("resolution: two jurisdictions equally near, both with the rule, are refused", () => {
  const tree = new JurisdictionTree([
    { id: "TOP", name: "Top", type: "federal", parents: [] },
    { id: "P1", name: "Parent one", type: "state", parents: ["TOP"] },
    { id: "P2", name: "Parent two", type: "state", parents: ["TOP"] },
    { id: "KID", name: "Kid", type: "tribal", parents: ["P1", "P2"] },
  ]);
  const only1 = new RuleSet(
    [R("cap", 1, { jurisdiction: "TOP" }), R("cap", 2, { jurisdiction: "P1" })],
    tree,
  );
  assert.equal(
    only1.resolve("cap", { rulesInForceOn: "2026-10-01", jurisdiction: "KID" })
      .rule.value,
    2,
  );
  const both = new RuleSet(
    [R("cap", 2, { jurisdiction: "P1" }), R("cap", 3, { jurisdiction: "P2" })],
    tree,
  );
  assert.throws(
    () =>
      both.resolve("cap", {
        rulesInForceOn: "2026-10-01",
        jurisdiction: "KID",
      }),
    (e: unknown) => e instanceof RuleError && e.code === "ambiguous",
  );
});

test("comparison: a value that differs shows the rule above it, by shared id or by floorId, and a city is compared with its State first", () => {
  const rs = new RuleSet([
    R("fed.cap", 76_900),
    R("fed.limit", 300_000),
    R("fed.cap", 80_000, { jurisdiction: "MD", authority: "option" }), // same id: paired by id
    R("md.limit", 200_000, {
      jurisdiction: "MD",
      floorId: "fed.limit",
      authority: "option",
    }), // different id: paired by floorId
    R("md.other", 5, { jurisdiction: "MD" }), // no counterpart: not listed
    R("pa.cap", 1, { jurisdiction: "PA", floorId: "fed.cap" }), // another State
    R("fed.cap", 90_000, { jurisdiction: "NY", authority: "option" }),
    R("fed.cap", 95_000, { jurisdiction: "NYC", authority: "option" }),
  ]);
  const rows = rs.compare({ rulesInForceOn: "2026-10-01", jurisdiction: "MD" });
  assert.deepEqual(
    rows.map((r) => [r.id, r.value, r.floorId, r.floorValue, r.differs]),
    [
      ["fed.cap", 80_000, "fed.cap", 76_900, true],
      ["md.limit", 200_000, "fed.limit", 300_000, true],
    ],
  );
  assert.equal(
    rs.compare({ rulesInForceOn: "2026-10-01", jurisdiction: "NJ" }).length,
    0,
    "a State with no rules shows nothing",
  );
  assert.equal(
    rs.compare({ rulesInForceOn: "1999-01-01", jurisdiction: "MD" }).length,
    0,
    "before any rule is in force",
  );
  const city = rs
    .compare({ rulesInForceOn: "2026-10-01", jurisdiction: "NYC" })
    .find((r) => r.id === "fed.cap")!;
  assert.equal(city.value, 95_000);
  assert.equal(
    city.floorJurisdiction,
    "NY",
    "the nearest rule above is the State, not the top",
  );
  assert.equal(city.floorValue, 90_000);
});

test("lint: floorId must name a rule from a jurisdiction above, not the rule itself, and only a rule below the top carries it", () => {
  const rs = new RuleSet([R("fed.limit", 1)]);
  const st = (x: Partial<RuleRecord>) =>
    R("md.limit", 1, { jurisdiction: "MD", authority: "option", ...x });
  assert.deepEqual(lintRule(st({ floorId: "fed.limit" }), rs), []);
  assert.match(
    lintRule(st({ floorId: "fed.nothing" }), rs).join(),
    /not a rule from a jurisdiction above/,
  );
  assert.match(
    lintRule(R("fed.limit", 1, { floorId: "fed.limit" }), rs).join(),
    /top jurisdiction/,
  );
  assert.match(
    lintRule(st({ id: "fed.limit", floorId: "fed.limit" }), rs).join(),
    /already paired/,
  );
});

test("lint: a jurisdiction that is not in the list, and a control kind below the top, are flagged", () => {
  const rs = new RuleSet([R("gate.x", 1)]);
  assert.match(
    lintRule(R("a.b", 1, { jurisdiction: "ZZ" }), rs).join(),
    /not in the jurisdiction list/,
  );
  assert.match(
    lintRule(
      R("gate.x", 1, {
        jurisdiction: "MD",
        kind: "gate",
        expr: true,
        value: undefined,
        authority: "option",
      }),
      rs,
    ).join(),
    /only come from a top jurisdiction/,
  );
});

test("Delaware: every active value is listed beside its counterpart above, and none is paired to a rule that does not exist", () => {
  const load = (f: string): RuleRecord[] =>
    JSON.parse(
      readFileSync(
        new URL(`../settings/rules/${f}.json`, import.meta.url),
        "utf8",
      ),
    ).rules;
  const all = [
    "snap",
    "snap-eligibility",
    "snap-procedure",
    "snap-state-regs-de",
  ].flatMap(load);
  const rs = new RuleSet(all);
  const rows = rs.compare({ rulesInForceOn: "2026-10-13", jurisdiction: "DE" });
  const ids = rows.map((r) => r.id);
  for (const id of [
    "snap.state.de.cert_max_months",
    "snap.state.de.cert_elderly_disabled_months",
    "snap.state.de.income_report_days",
  ])
    assert.ok(ids.includes(id), id);
  for (const r of rows)
    assert.equal(
      r.differs,
      false,
      `${r.id} is stored equal to its counterpart above today; a difference would have to be sourced`,
    );
  for (const r of all.filter((x) => x.floorId))
    assert.deepEqual(
      lintRule(r, rs).filter((p) => p.includes("floorId")),
      [],
      r.id,
    );
  assert.ok(
    !ids.includes("snap.state.de.resource_limit_general"),
    "draft rules are not in force and are not listed",
  );
});

import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { installRuleFixture } from "./rule_fixture.js";
import { readRuleFiles } from "../server/rules/store.js";
test("Jurisdiction comparison API: needs a session, a listed jurisdiction and a date, and returns the Delaware rows with the values above", async () => {
  const e = await apiEnv();
  const comparisonRules = readRuleFiles()
    .map(({ rule }) => rule)
    .filter(
      (rule) =>
        rule.program === "SNAP" && ["US", "DE"].includes(rule.jurisdiction),
    );
  await installRuleFixture(e, comparisonRules);
  const reviewer = await createTestActor(e, {
    name: "Test Jurisdiction Reviewer",
    roles: ["qc_reviewer"],
  });
  const path = "/api/rules/jurisdiction-comparison";
  assert.equal(
    (await e.call({}, "GET", `${path}?jurisdiction=DE`)).status,
    401,
  );
  const jar = await reviewer.signIn();
  assert.equal((await e.call(jar, "GET", path)).status, 400);
  assert.equal(
    (await e.call(jar, "GET", `${path}?jurisdiction=ZZ`)).status,
    400,
    "a jurisdiction not in the list is refused",
  );
  assert.equal(
    (await e.call(jar, "GET", `${path}?jurisdiction=DE&rulesInForceOn=soon`))
      .status,
    400,
  );
  const r = await e.call(
    jar,
    "GET",
    `${path}?jurisdiction=DE&rulesInForceOn=2026-10-13`,
  );
  assert.equal(r.status, 200);
  const row = r.json.rules.find(
    (x: { id: string }) => x.id === "snap.state.de.cert_max_months",
  );
  assert.equal(row.floorId, "snap.cert.max_months_standard");
  assert.equal(row.value, 12);
  assert.equal(row.floorValue, 12);
});
