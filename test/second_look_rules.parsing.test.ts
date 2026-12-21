// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Independent characterization tests for the second-look rule parsers (parseRule, parseCsv and the rule list loader on corrupted and short rows), written only from the upstream Giannella lists, README, data dictionary and manifest, so they catch places where the implementation misreads upstream.
 * @module second_look_rules.parsing.test
 * @remarks
 * Data handled: none; fixtures are the public upstream rule lists and synthetic feature values.
 * Access: none - pure computation; reads config files and writes only to a temp directory.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  parseRule,
  parseCsv,
  ruleResult,
  RuleListError,
} from "../server/domain/second_look_rules.js";
import {
  parseRuleList,
  LISTS,
  FILES,
  FILE_NAMES,
  UPSTREAM_HEADER,
  readCsv,
  q,
  csvRow,
  csvOf,
  ZERO_SHA,
  mini,
  feats,
  ruleOf,
} from "./second_look_independent.js";

// ---------------------------------------------------------------------------------------------
describe("parseRule: grammar and boundary values", () => {
  it("parses a single term", () => {
    assert.deepEqual(parseRule("children_i >= 1"), [
      { feature: "children_i", op: ">=", value: 1 },
    ]);
  });
  it('parses terms joined by " & " in order, with decimals', () => {
    assert.deepEqual(parseRule("rawben_rel_max >= 0.932 & utilities_sua < 1"), [
      { feature: "rawben_rel_max", op: ">=", value: 0.932 },
      { feature: "utilities_sua", op: "<", value: 1 },
    ]);
  });
  it("parses all four operators, and <= / >= are not read as < / >", () => {
    assert.equal(parseRule("married <= 0")[0].op, "<=");
    assert.equal(parseRule("married < 0")[0].op, "<");
    assert.equal(parseRule("married >= 0")[0].op, ">=");
    assert.equal(parseRule("married > 0")[0].op, ">");
  });

  const probes: [number, number, number][] = [
    [0, -0.5, 0.5],
    [1, 0.99, 1.01],
    [580, 579.99, 580.01],
    [0.999, 0.998, 1],
    [1.02, 1.01, 1.03],
    [848, 847, 849],
    [604, 603.5, 604.5],
  ];
  for (const [t, below, above] of probes) {
    it(`threshold ${t}: '<' true only below`, () => {
      const r = ruleOf(`medical_deductions < ${t}`);
      assert.equal(ruleResult(r, feats({ medical_deductions: below })), true);
      assert.equal(ruleResult(r, feats({ medical_deductions: t })), false);
      assert.equal(ruleResult(r, feats({ medical_deductions: above })), false);
    });
    it(`threshold ${t}: '<=' true below and at`, () => {
      const r = ruleOf(`medical_deductions <= ${t}`);
      assert.equal(ruleResult(r, feats({ medical_deductions: below })), true);
      assert.equal(ruleResult(r, feats({ medical_deductions: t })), true);
      assert.equal(ruleResult(r, feats({ medical_deductions: above })), false);
    });
    it(`threshold ${t}: '>' true only above`, () => {
      const r = ruleOf(`medical_deductions > ${t}`);
      assert.equal(ruleResult(r, feats({ medical_deductions: below })), false);
      assert.equal(ruleResult(r, feats({ medical_deductions: t })), false);
      assert.equal(ruleResult(r, feats({ medical_deductions: above })), true);
    });
    it(`threshold ${t}: '>=' true at and above`, () => {
      const r = ruleOf(`medical_deductions >= ${t}`);
      assert.equal(ruleResult(r, feats({ medical_deductions: below })), false);
      assert.equal(ruleResult(r, feats({ medical_deductions: t })), true);
      assert.equal(ruleResult(r, feats({ medical_deductions: above })), true);
    });
  }

  it('indicator rendering: ">= 1" present, "<= 0" absent (README)', () => {
    const present = ruleOf("children_i >= 1");
    const absent = ruleOf("children_i <= 0");
    assert.equal(ruleResult(present, feats({ children_i: 1 })), true);
    assert.equal(ruleResult(present, feats({ children_i: 0 })), false);
    assert.equal(ruleResult(absent, feats({ children_i: 0 })), true);
    assert.equal(ruleResult(absent, feats({ children_i: 1 })), false);
  });

  it("a multi-term rule needs every term (AND)", () => {
    const r = ruleOf("married >= 1 & children_i >= 1");
    assert.equal(ruleResult(r, feats({ married: 1, children_i: 1 })), true);
    assert.equal(ruleResult(r, feats({ married: 1, children_i: 0 })), false);
    assert.equal(ruleResult(r, feats({ married: 0, children_i: 1 })), false);
  });

  it("two terms on the same feature (a band) work: unc > 0.999 & unc <= 1", () => {
    const r = ruleOf("unc_rawben_rel_max > 0.999 & unc_rawben_rel_max <= 1");
    assert.equal(ruleResult(r, feats({ unc_rawben_rel_max: 0.999 })), false);
    assert.equal(ruleResult(r, feats({ unc_rawben_rel_max: 0.9995 })), true);
    assert.equal(ruleResult(r, feats({ unc_rawben_rel_max: 1 })), true);
    assert.equal(ruleResult(r, feats({ unc_rawben_rel_max: 1.0001 })), false);
  });
});

// ---------------------------------------------------------------------------------------------
describe('parseRule: rejects anything that is not "feature op number"', () => {
  const bad: [string, string][] = [
    ["empty", ""],
    ["blanks only", "   "],
    ["unknown feature", "income >= 1"],
    ["wrong case feature", "CHILDREN_I >= 1"],
    ["constructor", "constructor >= 1"],
    ["__proto__", "__proto__ > 0"],
    ["toString", "toString >= 1"],
    ["hasOwnProperty", "hasOwnProperty < 1"],
    ["prototype", "prototype >= 1"],
    ["process.exit()", "process.exit()"],
    ["process.exit in term", "children_i >= 1 & process.exit()"],
    ["call after number", "children_i >= 1 && process.exit()"],
    ["require", "require('fs') >= 1"],
    ["eval", 'eval("1") >= 1'],
    ["semicolon", "children_i >= 1; married >= 1"],
    ["pipe", "children_i >= 1 | married >= 1"],
    ["double ampersand", "children_i >= 1 && married >= 1"],
    ["comma join", "children_i >= 1, married >= 1"],
    ["==", "children_i == 1"],
    ["=", "children_i = 1"],
    ["!=", "children_i != 1"],
    ["=>", "children_i => 1"],
    ["=<", "children_i =< 1"],
    ["<>", "children_i <> 1"],
    ["no operator", "children_i 1"],
    ["no number", "children_i >="],
    ["no feature", ">= 1"],
    ["non-numeric value", "children_i >= abc"],
    ["feature as value", "children_i >= married"],
    ["NaN", "children_i >= NaN"],
    ["Infinity", "children_i >= Infinity"],
    ["hex", "children_i >= 0x10"],
    ["trailing amp", "children_i >= 1 &"],
    ["leading amp", "& children_i >= 1"],
    ["double amp gap", "children_i >= 1 &  & married >= 1"],
    ["trailing garbage", "children_i >= 1 garbage"],
    ["paren", "(children_i >= 1)"],
    ["comment", "children_i >= 1 // x"],
    ["newline injection", "children_i >= 1\nprocess.exit()"],
    ["backtick", "children_i >= `1`"],
    ["unicode lookalike op", "children_i ≥ 1"],
    ["one bad term among good", "children_i >= 1 & married >= 1 & nope < 2"],
    ["null byte", "children_i >= 1\u0000"],
  ];
  for (const [label, text] of bad) {
    it(`throws RuleListError: ${label}`, () => {
      assert.throws(
        () => parseRule(text),
        (e) => e instanceof RuleListError,
      );
    });
  }

  it("hostile text never runs code and never pollutes Object.prototype", () => {
    const realExit = process.exit.bind(process);
    let exited = false;
    (process as { exit: unknown }).exit = () => {
      exited = true;
      throw new Error("process.exit was called");
    };
    try {
      for (const t of [
        "process.exit()",
        "constructor >= 1",
        "__proto__ >= 1",
        "children_i >= 1 & process.exit()",
        'constructor.constructor("process.exit()")() >= 1',
      ]) {
        assert.throws(
          () => parseRule(t),
          (e) => e instanceof RuleListError,
          t,
        );
      }
      assert.throws(
        () => mini(csvRow(1, "core", "process.exit()", "1")),
        (e) => e instanceof RuleListError,
      );
    } finally {
      (process as { exit: unknown }).exit = realExit;
    }
    assert.equal(exited, false);
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
    assert.equal(Object.keys(Object.prototype).length, 0);
  });

  it("a very long feature name is rejected quickly with RuleListError", () => {
    const t0 = Date.now();
    assert.throws(
      () => parseRule("a".repeat(200_000) + " >= 1"),
      (e) => e instanceof RuleListError,
    );
    assert.ok(Date.now() - t0 < 5000);
  });

  it("long runs of blanks and a huge digit string do not hang or crash", () => {
    const t0 = Date.now();
    assert.throws(
      () => parseRule("children_i" + " ".repeat(100_000) + "x"),
      (e) => e instanceof RuleListError,
    );
    assert.throws(
      () => parseRule("children_i >= 1" + " ".repeat(100_000) + "x"),
      (e) => e instanceof RuleListError,
    );
    try {
      const c = parseRule("children_i >= " + "9".repeat(100_000));
      assert.ok(
        c.every((x) => Number.isFinite(x.value)),
        "an unrepresentable number must not become Infinity",
      );
    } catch (e) {
      assert.ok(e instanceof RuleListError);
    }
    assert.ok(Date.now() - t0 < 10_000);
  });

  it("10,000 valid conditions either parse in full or are refused with RuleListError (no stack overflow)", () => {
    const text = Array.from({ length: 10_000 }, () => "children_i >= 1").join(
      " & ",
    );
    try {
      const c = parseRule(text);
      assert.equal(c.length, 10_000);
      assert.equal(
        ruleResult(ruleOf("children_i >= 1"), feats({ children_i: 1 })),
        true,
      );
    } catch (e) {
      assert.ok(e instanceof RuleListError, String(e));
    }
  });

  it("10,000 conditions with a bad one last must throw RuleListError", () => {
    const text =
      Array.from({ length: 9_999 }, () => "children_i >= 1").join(" & ") +
      " & process.exit() >= 1";
    assert.throws(
      () => parseRule(text),
      (e) => e instanceof RuleListError,
    );
  });

  it("10,000 conditions with one bad one first must throw RuleListError", () => {
    const text =
      "bogus >= 1 & " +
      Array.from({ length: 9_999 }, () => "children_i >= 1").join(" & ");
    assert.throws(
      () => parseRule(text),
      (e) => e instanceof RuleListError,
    );
  });
});

// ---------------------------------------------------------------------------------------------
describe("parseCsv: quoting and corrupted input", () => {
  it("plain rows", () =>
    assert.deepEqual(parseCsv("a,b\n1,2\n"), [
      ["a", "b"],
      ["1", "2"],
    ]));
  it("no trailing newline gives the same rows", () =>
    assert.deepEqual(parseCsv("a,b\n1,2"), [
      ["a", "b"],
      ["1", "2"],
    ]));
  it("CRLF line endings", () =>
    assert.deepEqual(parseCsv("a,b\r\n1,2\r\n"), [
      ["a", "b"],
      ["1", "2"],
    ]));
  it("quoted field with a comma", () =>
    assert.deepEqual(parseCsv('"a,b",c\n'), [["a,b", "c"]]));
  it("quoted field with doubled quotes", () =>
    assert.deepEqual(parseCsv('"say ""hi""",x\n'), [['say "hi"', "x"]]));
  it("quoted field with an embedded newline", () =>
    assert.deepEqual(parseCsv('"l1\nl2",x\n'), [["l1\nl2", "x"]]));
  it("empty fields are kept", () =>
    assert.deepEqual(parseCsv("a,,c\n"), [["a", "", "c"]]));
  it("quoted empty string is an empty field", () =>
    assert.deepEqual(parseCsv('"",b\n'), [["", "b"]]));
  it("an unterminated quote is refused with RuleListError", () => {
    assert.throws(
      () => parseCsv('a,"b\n1,2\n'),
      (e) => e instanceof RuleListError,
    );
  });
  it("agrees with an independent reader on every upstream file", () => {
    for (const f of FILE_NAMES) {
      const text = readFileSync(join(LISTS, f), "utf8");
      const mine = readCsv(text);
      const theirs = parseCsv(text).filter(
        (r) => !(r.length === 1 && r[0] === ""),
      );
      assert.deepEqual(theirs, mine, f);
      assert.equal(theirs.length, FILES[f] + 1);
      assert.ok(theirs.every((r) => r.length === 23));
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe("parseRuleList: corrupted and short rows", () => {
  it("a valid mini file loads", () => {
    const l = mini(
      csvRow(1, "core", "children_i >= 1", "1"),
      csvRow(2, "buffer", "married <= 0", "4+", { pool: "state" }),
    );
    assert.equal(l.rules.length, 2);
    assert.equal(l.rules[1].pool, "state");
    assert.equal(l.rules[1].stratum, "4+");
  });
  it("embedded commas and quotes in a narrative column do not shift columns", () => {
    const l = mini(
      csvRow(1, "core", "children_i >= 1", "1", {
        element_groups_to_75: 'shelter, "utility"; medical',
        precision_train: "0.7777",
        n_flagged_state: "9",
      }),
    );
    assert.equal(l.rules[0].precisionTrain, 0.7777);
    assert.equal(l.rules[0].nFlaggedState, 9);
  });
  it("trailing newline or none gives the same list", () => {
    const a = csvOf(csvRow(1, "core", "children_i >= 1", "1"));
    assert.deepEqual(
      parseRuleList(a, ZERO_SHA).rules,
      parseRuleList(a.trimEnd(), ZERO_SHA).rules,
    );
  });
  it("CRLF file gives the same rules", () => {
    const a = csvOf(csvRow(1, "core", "children_i >= 1", "1"));
    assert.deepEqual(
      parseRuleList(a.replace(/\n/g, "\r\n"), ZERO_SHA).rules,
      parseRuleList(a, ZERO_SHA).rules,
    );
  });

  const refuse = (label: string, csv: string): void => {
    it(`refuses: ${label}`, () => {
      assert.throws(
        () => parseRuleList(csv, ZERO_SHA),
        (e) => e instanceof RuleListError,
      );
    });
  };
  const good = csvRow(1, "core", "children_i >= 1", "1");
  refuse("empty file", "");
  refuse(
    "header missing the rule column",
    UPSTREAM_HEADER.filter((c) => c !== "rule")
      .map(q)
      .join(",") +
      "\n" +
      good +
      "\n",
  );
  refuse(
    "header missing the hh column",
    UPSTREAM_HEADER.filter((c) => c !== "hh")
      .map(q)
      .join(",") +
      "\n" +
      good.split(",").slice(0, 22).join(",") +
      "\n",
  );
  refuse(
    "short row (fewer fields than header)",
    csvOf(good.split(",").slice(0, 10).join(",")),
  );
  refuse("row with only a rank", csvOf('"1"'));
  refuse(
    "row cut off after the rule",
    csvOf(good.split(",").slice(0, 3).join(",")),
  );
  refuse("row with extra trailing fields", csvOf(good + ',"extra"'));
  refuse("unknown role", csvOf(csvRow(1, "extra", "children_i >= 1", "1")));
  refuse("empty role", csvOf(csvRow(1, "", "children_i >= 1", "1")));
  refuse("unknown stratum 5", csvOf(csvRow(1, "core", "children_i >= 1", "5")));
  refuse(
    'stratum 2 (must be "2-3")',
    csvOf(csvRow(1, "core", "children_i >= 1", "2")),
  );
  refuse(
    'stratum 4 (must be "4+")',
    csvOf(csvRow(1, "core", "children_i >= 1", "4")),
  );
  refuse("empty stratum", csvOf(csvRow(1, "core", "children_i >= 1", "")));
  refuse(
    "unknown pool",
    csvOf(csvRow(1, "core", "children_i >= 1", "1", { pool: "federal" })),
  );
  refuse(
    "non-numeric rank",
    csvOf(csvRow("abc", "core", "children_i >= 1", "1")),
  );
  refuse("empty rank", csvOf(csvRow("", "core", "children_i >= 1", "1")));
  refuse(
    "fractional rank",
    csvOf(csvRow("1.5", "core", "children_i >= 1", "1")),
  );
  refuse("zero rank", csvOf(csvRow(0, "core", "children_i >= 1", "1")));
  refuse("negative rank", csvOf(csvRow(-1, "core", "children_i >= 1", "1")));
  refuse(
    "duplicate rank",
    csvOf(
      csvRow(1, "core", "children_i >= 1", "1"),
      csvRow(1, "buffer", "married >= 1", "1"),
    ),
  );
  refuse(
    "non-numeric precision",
    csvOf(
      csvRow(1, "core", "children_i >= 1", "1", { precision_train: "abc" }),
    ),
  );
  refuse(
    "empty precision",
    csvOf(csvRow(1, "core", "children_i >= 1", "1", { precision_train: "" })),
  );
  refuse(
    "rule with unknown feature",
    csvOf(csvRow(1, "core", "income >= 1", "1")),
  );
  refuse("rule with code", csvOf(csvRow(1, "core", "process.exit()", "1")));
  refuse(
    "rule with prototype key",
    csvOf(csvRow(1, "core", "__proto__ >= 1", "1")),
  );
  refuse("empty rule", csvOf(csvRow(1, "core", "", "1")));
  refuse(
    "second row corrupt after a good first row",
    csvOf(good, csvRow(2, "core", "children_i === 1", "1")),
  );
  refuse("unterminated quote", csvOf(good) + '"3,"core');
});
