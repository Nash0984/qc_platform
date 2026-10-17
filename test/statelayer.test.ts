// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that a State's rules are held as a layer beside the Federal rules they stand in for, with a comparison showing both values, lint of federalId links, the Delaware pairing, and the comparison API.
 * @module statelayer.test
 * @see DE-9.4
 * @remarks
 * Data handled: none (rules only).
 * Access: enforced by the API under test; needs a session.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RuleSet, lintRule, type RuleRecord } from "../src/rules/index.js";

const src = { citation: "test", snippet: "q", tier: 0 as const };
const R = (
  id: string,
  value: unknown,
  extra: Partial<RuleRecord> = {},
): RuleRecord => ({
  id,
  layer: "federal",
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

test("comparison: a State value that differs shows the Federal value it stands in for, by shared id or by federalId", () => {
  const rs = new RuleSet([
    R("fed.cap", 76_900),
    R("fed.limit", 300_000),
    R("fed.cap", 80_000, {
      layer: "state",
      jurisdiction: "MD",
      authority: "option",
    }), // same id: paired by id
    R("md.limit", 200_000, {
      layer: "state",
      jurisdiction: "MD",
      federalId: "fed.limit",
      authority: "option",
    }), // different id: paired by federalId
    R("md.other", 5, { layer: "state", jurisdiction: "MD" }), // no counterpart: not listed
    R("pa.cap", 1, {
      layer: "state",
      jurisdiction: "PA",
      federalId: "fed.cap",
    }), // another State
  ]);
  const rows = rs.compare({ rulesInForceOn: "2026-10-01", state: "MD" });
  assert.deepEqual(
    rows.map((r) => [
      r.id,
      r.stateValue,
      r.federalId,
      r.federalValue,
      r.differs,
    ]),
    [
      ["fed.cap", 80_000, "fed.cap", 76_900, true],
      ["md.limit", 200_000, "fed.limit", 300_000, true],
    ],
  );
  assert.equal(
    rs.compare({ rulesInForceOn: "2026-10-01", state: "NJ" }).length,
    0,
    "a State with no rules shows nothing",
  );
  assert.equal(
    rs.compare({ rulesInForceOn: "1999-01-01", state: "MD" }).length,
    0,
    "before any rule is in force",
  );
});
test("lint: federalId must name a real Federal rule, not the rule itself, and only a State rule carries it", () => {
  const rs = new RuleSet([R("fed.limit", 1)]);
  const st = (x: Partial<RuleRecord>) =>
    R("md.limit", 1, {
      layer: "state",
      jurisdiction: "MD",
      authority: "option",
      ...x,
    });
  assert.deepEqual(lintRule(st({ federalId: "fed.limit" }), rs), []);
  assert.match(
    lintRule(st({ federalId: "fed.nothing" }), rs).join(),
    /not a Federal rule/,
  );
  assert.match(
    lintRule(R("fed.limit", 1, { federalId: "fed.limit" }), rs).join(),
    /Only a State or office rule/,
  );
  assert.match(
    lintRule(st({ id: "fed.limit", federalId: "fed.limit" }), rs).join(),
    /already paired/,
  );
});
test("Delaware: every active State value is listed beside its Federal counterpart, and none is paired to a rule that does not exist", () => {
  const load = (f: string): RuleRecord[] =>
    JSON.parse(
      readFileSync(
        new URL(`../config/rules/${f}.json`, import.meta.url),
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
  const rows = rs.compare({ rulesInForceOn: "2026-10-13", state: "DE" });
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
      `${r.id} is stored equal to its Federal counterpart today; a difference would have to be sourced`,
    );
  for (const r of all.filter((x) => x.federalId))
    assert.deepEqual(
      lintRule(r, rs).filter((p) => /Federal/.test(p)),
      [],
      r.id,
    );
  assert.ok(
    !ids.includes("snap.state.de.resource_limit_general"),
    "draft rules are not in force and are not listed",
  );
});

import { apiEnv } from "./support.js";
test("State comparison API: needs a session, a valid State and date, and returns the Delaware rows with their Federal values", async () => {
  const e = await apiEnv();
  assert.equal(
    (await e.call({}, "GET", "/api/rules/state-comparison?state=DE")).status,
    401,
  );
  const jar = await e.signin("reviewer1@demo.example");
  assert.equal(
    (await e.call(jar, "GET", "/api/rules/state-comparison")).status,
    400,
  );
  assert.equal(
    (
      await e.call(
        jar,
        "GET",
        "/api/rules/state-comparison?state=DE&rulesInForceOn=soon",
      )
    ).status,
    400,
  );
  const r = await e.call(
    jar,
    "GET",
    "/api/rules/state-comparison?state=DE&rulesInForceOn=2026-10-13",
  );
  assert.equal(r.status, 200);
  const row = r.json.rules.find(
    (x: any) => x.id === "snap.state.de.cert_max_months",
  );
  assert.equal(row.federalId, "snap.cert.max_months_standard");
  assert.equal(row.stateValue, 12);
  assert.equal(row.federalValue, 12);
});
