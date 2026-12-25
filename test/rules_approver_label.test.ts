// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows that the rule list, its health counts and the evaluation trace name who approved each rule, and count rules with no approver.
 * @module rules_approver_label.test
 * @remarks
 * Data handled: source rule records only; no case or household data.
 * Access: local tests only.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { summarize } from "../server/routes/rules.js";
import { evaluate, RuleSet } from "../server/rules/index.js";
import { personApproval } from "../server/rules/provenance.js";
import { readRuleFiles } from "../server/rules/store.js";
import type { RuleRecord } from "../server/rules/types.js";

const on = "2026-11-29";
const approver = "Test Approver, approved 2026-11-29";

function twoCurrentParameters(): [RuleRecord, RuleRecord] {
  const found = readRuleFiles()
    .map(({ rule }) => rule)
    .filter(
      (rule) =>
        rule.kind === "parameter" &&
        rule.status === "active" &&
        rule.jurisdiction === "US" &&
        rule.effective.from <= on &&
        (!rule.effective.to || rule.effective.to >= on),
    );
  const [a, b] = [found[0], found.find((r) => r.id !== found[0].id)!];
  return [
    { ...a, source: { ...a.source, verifiedBy: approver } },
    { ...b, source: { ...b.source, verifiedBy: undefined } },
  ];
}

test("the rule list names each approver and counts the rules in force that have none", () => {
  const [named, blank] = twoCurrentParameters();
  const { rows, health } = summarize([named, blank], on);
  assert.equal(rows.find((r) => r.id === named.id)?.approvedBy, approver);
  assert.equal(rows.find((r) => r.id === blank.id)?.approvedBy, null);
  assert.equal(health.noApprover, 1);
});

test("the evaluation trace names the approver of each rule it read", () => {
  const [named] = twoCurrentParameters();
  const result = evaluate(new RuleSet([named]), {}, { rulesInForceOn: on }, [
    named.id,
  ]);
  assert.equal(result.trace[0].verifiedBy, approver);
});

test("a check that only software made is not an approval", () => {
  for (const entry of [
    "Claude, primary-text read 2026-10-13; sign-off pending",
    "Claude Code session, 2026-12-25, for Test Approver: section read",
    "Claude Code session for Test Approver; not human approval",
    "Replit Agent, compared with the saved primary text for this proposal; approval remains separate",
    "Replit Agent automated source comparison; not human approval",
    "Claude, read 2026-10-13; to be signed off by Test Approver",
    "Claude, read 2026-10-13; not yet approved by a person",
    "Claude, read 2026-10-13; signed off by Claude",
    "Codex, primary-text read 2026-10-13",
    "  ",
    "",
    null,
    undefined,
  ]) {
    assert.equal(personApproval(entry), null, String(entry));
  }
  for (const entry of [
    approver,
    "Test Approver, signed off 2026-10-12",
    "Claude, primary-text read 2026-10-12; signed off by Test Approver 2026-10-12",
    "Claude, primary-text read 2026-10-12; approved by Test Approver 2026-10-12",
    "Claudette Approver, approved 2026-10-12",
  ]) {
    assert.equal(personApproval(entry), entry);
  }
});

test("the rule list counts a rule that only software checked as having no approver", () => {
  const [named] = twoCurrentParameters();
  const checkedBySoftware = {
    ...named,
    source: {
      ...named.source,
      verifiedBy: "Claude, primary-text read 2026-10-13; sign-off pending",
    },
  };
  const { rows, health } = summarize([checkedBySoftware], on);
  assert.equal(rows[0].approvedBy, null);
  assert.equal(health.noApprover, 1);
});

test("no rule file entry that says a person has not approved it counts as approved", () => {
  for (const { file, rule } of readRuleFiles()) {
    const entry = rule.source.verifiedBy ?? "";
    if (/pending|not human approval|remains separate/i.test(entry))
      assert.equal(personApproval(entry), null, `${file} ${rule.id}`);
  }
});
