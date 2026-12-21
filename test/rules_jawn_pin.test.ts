// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that settings/rules parameters take their figures from the pinned rules jawn records: every pinned file matches its SHA-256 in the lock, every pinned figure and quote equals the settings/rules copy, rule loading uses the pinned figure, and a changed pinned file is refused.
 * @module rules_jawn_pin.test
 * @see server/rules/rules_jawn.ts; settings/rules-jawn/release-lock.json
 * @remarks
 * Data handled: none (rules only).
 * Access: none - reads local files.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  applyPinnedFigures,
  pinnedFigureFor,
  readPinnedFigures,
  readPinnedRules,
  readReleaseLock,
  RULES_JAWN_DIR,
} from "../server/rules/rules_jawn.js";
import { readRuleFiles } from "../server/rules/store.js";
import type { RuleRecord } from "../server/rules/types.js";

const settingsRules = (): RuleRecord[] => readRuleFiles().map((x) => x.rule);

test("the lock names a rules jawn commit and every pinned file matches its SHA-256", () => {
  const lock = readReleaseLock();
  assert.equal(lock.repository, "Nash0984/rules-jawn");
  // A full git commit id: 40 lowercase hex digits. Matches "9d2c97c9ad64707c34118a30e370bbc53bca4bbf"; rejects "9d2c97c9".
  assert.match(lock.commit, /^[0-9a-f]{40}$/);
  assert.ok(lock.records.length > 0);
  assert.doesNotThrow(() => readPinnedFigures());
});

test("every pinned figure and quote equals its settings/rules copy", () => {
  const figures = readPinnedFigures();
  const differ = settingsRules()
    .filter((rule) => rule.value !== undefined)
    .flatMap((rule) => {
      const pinned = pinnedFigureFor(rule, figures);
      if (!pinned) return [];
      const sameValue =
        JSON.stringify(pinned.value) === JSON.stringify(rule.value);
      const sameQuote = pinned.quoteSha256.includes(
        rule.source.snippetHash ?? "",
      );
      return sameValue && sameQuote
        ? []
        : [`${rule.id} (${rule.jurisdiction}, ${rule.effective.from})`];
    });
  assert.deepEqual(differ, []);
});

test("rule loading takes a figure from its pinned rules jawn record", () => {
  const figures = readPinnedFigures();
  const rule = settingsRules().find(
    (r) => r.value !== undefined && pinnedFigureFor(r, figures),
  );
  assert.ok(rule, "at least one settings/rules figure is pinned");
  const changed = { ...rule, value: -1 };
  const [applied] = applyPinnedFigures([changed]);
  assert.deepEqual(applied.value, pinnedFigureFor(rule, figures)?.value);
});

test("a parameter rules jawn has no record for keeps its own figure", () => {
  const rule = {
    ...settingsRules().find((r) => r.value !== undefined)!,
    id: "not.in.rules.jawn",
    value: 1,
  };
  assert.deepEqual(applyPinnedFigures([rule])[0].value, 1);
});

test("a pinned file that no longer matches the lock is refused", () => {
  const copy = mkdtempSync(join(tmpdir(), "rules-jawn-"));
  cpSync(RULES_JAWN_DIR, copy, { recursive: true });
  const [first] = readReleaseLock().records;
  writeFileSync(join(copy, "rules", first.path), "{}");
  assert.throws(
    () => readPinnedRules(pathToFileURL(`${copy}/`)),
    // The refusal message. Matches "... does not match its SHA-256 in release-lock.json"; rejects "file not found".
    /does not match its SHA-256/,
  );
});

test("a dated rules jawn figure settings/rules has no version for is added as tier 2, unsigned when only Claude checked it", () => {
  // New York's standard utility allowance for federal fiscal year 2027 (OTDA GIS 26DC045).
  const added = settingsRules().find(
    (r) =>
      r.id === "snap.state.sua" &&
      r.jurisdiction === "NY" &&
      r.effective.from === "2026-10-01",
  );
  assert.ok(added, "the FY 2027 New York SUA comes from rules jawn");
  assert.equal(added.value, 36800);
  assert.equal(added.source.tier, 2);
  assert.equal(added.source.verifiedBy, undefined);
  assert.match(added.notes ?? "", /^From rules jawn NY\/snap\//);
  assert.ok(added.source.snippet && added.source.snippetHash);
});

test("no figure added from rules jawn overlaps the dates of another version of the same rule", () => {
  const rules = settingsRules().filter((r) => r.value !== undefined);
  const added = rules.filter((r) => r.notes?.startsWith("From rules jawn"));
  assert.ok(added.length > 0);
  const clash = added.filter((a) =>
    rules.some(
      (b) =>
        a !== b &&
        a.id === b.id &&
        a.jurisdiction === b.jurisdiction &&
        a.effective.from <= (b.effective.to ?? "9999-12-31") &&
        b.effective.from <= (a.effective.to ?? "9999-12-31"),
    ),
  );
  assert.deepEqual(
    clash.map((r) => `${r.id} ${r.jurisdiction} ${r.effective.from}`),
    [],
  );
});
