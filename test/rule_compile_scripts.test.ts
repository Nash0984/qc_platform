// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that the EITC and state income compile scripts reproduce the shipped rule files exactly and write a hash for every checked quote.
 * @module rule_compile_scripts.test
 * @remarks
 * Data handled: public tax and income-limit rule values; no personal data. The test restores the rule files it regenerates.
 * Access: test process reads and rewrites two files under settings/rules and puts them back.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const path = (relative: string) =>
  fileURLToPath(new URL(`../${relative}`, import.meta.url));

for (const [script, output] of [
  ["scripts/compile_federal_eitc_rules.ts", "settings/rules/federal-eitc.json"],
  [
    "scripts/compile_state_income_policy.ts",
    "settings/rules/state-income-policy.json",
  ],
]) {
  test(`${script} regenerates the shipped ${output} unchanged, with a hash on every checked quote`, () => {
    const before = readFileSync(path(output), "utf8");
    try {
      const run = spawnSync(
        process.execPath,
        ["--import", "tsx", path(script)],
        { encoding: "utf8" },
      );
      assert.equal(run.status, 0, run.stderr);
      const after = readFileSync(path(output), "utf8");
      assert.equal(after, before, `${output} is out of date with ${script}`);
      const { rules } = JSON.parse(after) as {
        rules: {
          source: { tier: number; snippet?: string; snippetHash?: string };
        }[];
      };
      assert.ok(rules.length > 0);
      for (const { source } of rules)
        if (source.tier <= 1 && source.snippet)
          assert.match(source.snippetHash ?? "", /^[0-9a-f]{64}$/);
    } finally {
      writeFileSync(path(output), before);
    }
  });
}
