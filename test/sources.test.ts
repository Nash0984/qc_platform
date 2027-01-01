// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Tests the source checks: stored copies match their digests, tier 0 and 1 rules name governing sources and quote passages found in a stored copy, edits are caught, and read-online sources need an address and reviewer.
 * @module sources.test
 * @remarks
 * Data handled: none (legal source texts and rules).
 * Access: none - pure computation.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  readRuleFiles,
  governingProblems,
  snippetProblems,
  lintAll,
  RuleSet,
} from "../server/rules/index.js";
import {
  manifestProblems,
  ruleSourceProblems,
  loadSourceManifest,
  normalizeText,
} from "../server/rules/sources.js";

const rules = readRuleFiles().map((x) => x.rule);

test("FNS schedule source identities share one stored text without losing provenance", () => {
  const docs = loadSourceManifest();
  const schedule = docs.find((d) => d.id === "fns-380-1-schedule");
  const instructions = docs.find((d) => d.id === "fns-380-1-with-instructions");
  assert.ok(schedule);
  assert.ok(instructions);
  assert.equal(schedule.textFile, instructions.file);
  assert.equal(schedule.textSha256, instructions.sha256);
  assert.notEqual(schedule.id, instructions.id);
  assert.notEqual(schedule.retrievedAt, instructions.retrievedAt);
  assert.ok(schedule.note);
  assert.ok(instructions.note);
});

test("stored source copies match their recorded digests", () => {
  assert.deepEqual(manifestProblems(), []);
  const docs = loadSourceManifest();
  assert.ok(docs.length >= 8);
  for (const d of docs) assert.match(d.url, /^https:\/\//, d.id);
});

test("every tier 0 and 1 rule names complete governing sources and quotes a passage found in a stored copy", () => {
  const checked = rules.filter((r) => r.source.tier <= 1);
  assert.ok(checked.length > 0);
  for (const r of checked)
    assert.deepEqual(governingProblems(r.source.governing), [], r.id);
  assert.deepEqual(ruleSourceProblems(rules), []);
  assert.deepEqual(rules.flatMap(snippetProblems), []);
  assert.deepEqual(lintAll(new RuleSet(rules)), []);
});

test("the source check catches an edited quote, a wrong digest and a missing governing source", () => {
  // A rule whose governing sources are all read online has no stored copy to quote against.
  const r = rules.find(
    (x) =>
      x.source.tier <= 1 &&
      x.source.governing?.some((g) => g.readOnline !== true),
  )!;
  const edit = (f: (c: typeof r) => void) => {
    const c = structuredClone(r);
    f(c);
    return ruleSourceProblems([c]);
  };
  assert.equal(edit(() => {}).length, 0);
  assert.match(
    edit((c) => {
      c.source.snippet = c.source.snippet + " and a sentence nobody wrote";
    })[0],
    /not in any of its governing documents/,
  );
  assert.match(
    edit((c) => {
      c.source.governing![0].sha256 = "sha256:" + "0".repeat(64);
    })[0],
    /not a stored document/,
  );
  assert.match(
    edit((c) => {
      c.source.governing![0].identity = "a-name-nobody-stored";
    })[0],
    /use that name/,
  );
  assert.match(
    edit((c) => {
      c.source.governing = [];
    })[0],
    /no governing sources/,
  );
});

test("normalizing text ignores layout, case, curly quotes and dashes only", () => {
  assert.equal(
    normalizeText("Washington’s  Birthday\n— third"),
    "washington's birthday - third",
  );
});

test("a governing source read online needs its address and reviewer but no stored copy; without that mark a digest is required", () => {
  const r = rules.find((x) => x.source.governing?.some((g) => g.readOnline))!;
  assert.ok(r, "at least one rule is verified from an online read");
  assert.deepEqual(governingProblems(r.source.governing), []);
  assert.deepEqual(ruleSourceProblems([r]), []);
  const at = r.source.governing!.findIndex((g) => g.readOnline);
  const unmarked = structuredClone(r.source.governing!);
  delete unmarked[at].readOnline;
  assert.match(governingProblems(unmarked).join(" "), /sha256 digest/);
  const noUrl = structuredClone(r.source.governing!);
  noUrl[at].url = "http://example.test/x";
  assert.match(governingProblems(noUrl).join(" "), /https/);
});

test("governingProblems reports invalid entries, duplicates, bad dates, roles, and explanations", () => {
  const valid = {
    identity: "7cfr273.9",
    citation: "7 CFR 273.9",
    documentType: "regulation",
    url: "https://example.test/reg",
    readOnline: true,
    retrievedAt: "2026-10-01",
    reviewedBy: "Reviewer",
    role: "establishes_requirement",
    roleExplanation: "Sets the core eligibility rule.",
  };
  assert.deepEqual(governingProblems([]), [
    "Name at least one governing source",
  ]);
  const probs = governingProblems([
    null,
    [],
    { ...valid, identity: " ", citation: "", documentType: 123 },
    { ...valid, sha256: "not-a-digest" },
    {
      ...valid,
      url: "https://user:pass@example.test/x",
      retrievedAt: "2026-99-99",
      reviewedBy: "",
      role: "invalid_role",
      roleExplanation: "too short",
    },
    { ...valid, role: 42 },
  ]).join(" | ");
  assert.match(probs, /Source 1 is not a record/);
  assert.match(probs, /Source 2 is not a record/);
  assert.match(probs, /needs identity/);
  assert.match(probs, /needs citation/);
  assert.match(probs, /needs documentType/);
  assert.match(probs, /sha256 that is not a valid digest/);
  assert.match(probs, /repeats the name "7cfr273\.9"/);
  assert.match(probs, /plain https:\/\//);
  assert.match(probs, /date the document was read/);
  assert.match(probs, /name of who reviewed it/);
  assert.match(probs, /role chosen from the list/);
  assert.match(probs, /at least 12 characters/);
});
