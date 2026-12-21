// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that a State rule on the wrong side of a federal limit is reported as a breach, that a value inside the limit is not, and that no saved State rule breaks a limit above it.
 * @module rules.floor_limit.test
 * @see 7 CFR 273.10(f)
 * @remarks Data handled: rule records and their values only; no personal data.
 * Access: test only.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  JurisdictionTree,
  readJurisdictionFile,
} from "../server/rules/jurisdictions.js";
import { RuleSet } from "../server/rules/ruleset.js";
import { readRuleFiles } from "../server/rules/store.js";
import type { RuleRecord } from "../server/rules/types.js";

const tree = () => new JurisdictionTree(readJurisdictionFile());
const records = () => readRuleFiles().map(({ rule }) => rule);
const scope = { jurisdiction: "DE", rulesInForceOn: "2026-06-01" };
const STATE_ID = "snap.state.de.cert_max_months";

function certRow(rules: RuleRecord[]) {
  return new RuleSet(rules, tree())
    .compare(scope)
    .find((row) => row.id === STATE_ID);
}

test("the federal certification period limits are maximums", () => {
  const byId = new Map(records().map((r) => [r.id, r]));
  assert.equal(byId.get("snap.cert.max_months_standard")?.limit, "max");
  assert.equal(byId.get("snap.cert.max_months_elderly_disabled")?.limit, "max");
});

test("a State certification period at the limit is no breach, and one above it is", () => {
  const inside = certRow(records());
  assert.equal(inside?.floorLimit, "max");
  assert.equal(inside?.breach, false);
  const longer = records().map((r) =>
    r.id === STATE_ID ? { ...r, value: 18 } : r,
  );
  assert.equal(certRow(longer)?.breach, true);
  const shorter = records().map((r) =>
    r.id === STATE_ID ? { ...r, value: 6 } : r,
  );
  assert.equal(certRow(shorter)?.breach, false);
});

test("a rule above with no limit never reports a breach", () => {
  const noLimit = records().map((r) =>
    r.id === "snap.cert.max_months_standard" ? { ...r, limit: undefined } : r,
  );
  const row = certRow(noLimit);
  assert.equal(row?.floorLimit, null);
  assert.equal(row?.breach, null);
});

test("no saved State rule breaks a federal limit above it", () => {
  const set = new RuleSet(records(), tree());
  const states = new Set(
    records()
      .map((r) => r.jurisdiction)
      .filter((j) => j !== "US"),
  );
  for (const jurisdiction of states) {
    const rows = set.compare({ jurisdiction, rulesInForceOn: "2026-06-01" });
    assert.deepEqual(
      rows.filter((row) => row.breach).map((row) => row.id),
      [],
      jurisdiction,
    );
  }
});

test("federal resource limits are minimums and the homeless shelter standard is a maximum; Delaware uses the federal figures", () => {
  const all = records();
  const byId = (id: string) => all.filter((r) => r.id === id);
  for (const id of [
    "snap.param.resource_limit",
    "snap.param.resource_limit_ed",
  ])
    for (const r of byId(id)) assert.equal(r.limit, "min", id);
  for (const r of byId("snap.param.homeless_ded"))
    assert.equal(r.limit, "max", r.id);
  // Delaware's printed manual figures sit below the federal ones; the owner chose the higher federal figure on 2026-12-05, so they are kept as evidence only.
  for (const id of [
    "snap.state.de.resource_limit_general",
    "snap.state.de.resource_limit_elderly_disabled",
    "snap.state.de.homeless_shelter_deduction",
  ])
    assert.equal(byId(id)[0]?.status, "retired", id);
});
