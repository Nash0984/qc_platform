// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows that the SNAP mail filing rules are used when they carry a low evidence tier, and are left out only when they cite nothing.
 * @module mailroom_rule_tier_label.test
 * @remarks
 * Data handled: source rule records in a disposable test database; no case or household data.
 * Access: local tests only.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { snapRules } from "../server/domain/mailroom/snap_timing.js";
import { readRuleFiles } from "../server/rules/store.js";
import { apiEnv } from "./support.js";
import { installRuleFixture } from "./rule_fixture.js";

const ids = [
  "snap.mail.filing",
  "snap.mail.after_hours",
  "snap.mail.institutional_release",
  "snap.mail.screen_at_filing",
  "snap.mail.late_discovery",
  "snap.exp.issue_days",
];

test("a SNAP mail filing rule below tier 0 is used, and one with no citation is not", async () => {
  const e = await apiEnv();
  const source = readRuleFiles()
    .map(({ rule }) => rule)
    .filter((rule) => ids.includes(rule.id));
  assert.equal(new Set(source.map((r) => r.id)).size, ids.length);
  await installRuleFixture(
    e,
    source.map((rule) => ({
      ...rule,
      source: {
        ...rule.source,
        tier: 2 as const,
        citation:
          rule.id === "snap.mail.late_discovery" ? " " : rule.source.citation,
      },
    })),
  );
  const find = await snapRules(e.db, e.cfg, "2026-11-01");
  assert.ok(find, "the lookup exists for this agency");
  assert.equal(find("snap.mail.filing")?.source.tier, 2);
  assert.equal(find("snap.mail.after_hours")?.source.tier, 2);
  assert.equal(find("snap.mail.late_discovery"), null);
});
