// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Independent characterization tests for the second-look rule loader and evaluator, written only from the upstream Giannella lists, README, data dictionary and manifest, so they catch places where the implementation misreads upstream.
 * @module secondLookRules.independent.test
 * @remarks
 * Data handled: none; fixtures are the public upstream rule lists and synthetic feature values.
 * Access: none - pure computation; reads config files and writes only to a temp directory.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseRule,
  parseCsv,
  loadRuleList,
  secondLookCase,
  ruleResult,
  strataOf,
  RuleListError,
  type RuleList,
  type SecondLookRule,
} from "../src/domain/secondLookRules.js";
import {
  FEATURE_NAMES,
  type Feature,
  type FeatureName,
  type FeatureSet,
} from "../src/domain/secondLookFeatures.js";

// ---------------------------------------------------------------------------------------------
// Expectations come only from the upstream README, the data dictionary, the four CSVs, the
// MANIFEST and the behaviour spec. The CSV reader and rule evaluator below are written here on
// purpose so the implementation is compared with an independent reading of the upstream files.
// ---------------------------------------------------------------------------------------------

/** The module no longer exports a parser that trusts a caller-supplied digest, so these tests write the text to a temp file and load it with its true digest. */
const parseRuleList = (text: string, _ignored?: string): RuleList => {
  const d = mkdtempSync(join(tmpdir(), "rl-"));
  const f = join(d, "l.csv");
  writeFileSync(f, text);
  return loadRuleList(
    f,
    createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex"),
    { requireEveryBand: false },
  );
};

const HERE = dirname(fileURLToPath(import.meta.url));
const UP = join(HERE, "..", "config", "screening", "giannella-snap-qc");
const LISTS = join(UP, "lists");
const MANIFEST: { sha256: Record<string, string> } = JSON.parse(
  readFileSync(join(UP, "MANIFEST.json"), "utf8"),
);

const FILES = {
  "blended_delivery_Delaware_2022_2024_budget05.csv": 65,
  "blended_delivery_Delaware_2022_2024_budget10.csv": 153,
  "national_delivery_Delaware_2022_2024_budget05.csv": 107,
  "national_delivery_Delaware_2022_2024_budget10.csv": 214,
} as const;
const FILE_NAMES = Object.keys(FILES) as (keyof typeof FILES)[];

const UPSTREAM_HEADER = [
  "rank",
  "role",
  "rule",
  "hh",
  "pool",
  "engines",
  "mined_frames",
  "n_flagged_train",
  "precision_train",
  "precision_train_lcb",
  "dollars_per_flag_train",
  "mm_share_flags",
  "mm_share_errors",
  "mm_inflation",
  "n_flagged_state",
  "n_new_at_rank",
  "n_error_cases_national",
  "element_groups_to_75",
  "nature_groups_to_75",
  "found_in_case_record",
  "share_overissuance",
  "timing_at_certification",
  "cause_agency",
];

/** Minimal independent RFC-4180 reader (quotes, doubled quotes, CRLF). */
function readCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") {
      row.push(cur);
      cur = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = "";
    } else cur += ch;
  }
  if (cur !== "" || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

interface RawRow {
  rank: number;
  role: string;
  rule: string;
  hh: string;
  pool: string;
  precision: number;
  lcb: number;
  dollars: number;
  nState: number;
}
function rawRows(file: string): RawRow[] {
  const [head, ...body] = readCsv(readFileSync(join(LISTS, file), "utf8"));
  assert.deepEqual(head, UPSTREAM_HEADER);
  const ix = (n: string) => head!.indexOf(n);
  return body.map((r) => ({
    rank: Number(r[ix("rank")]),
    role: r[ix("role")]!,
    rule: r[ix("rule")]!,
    hh: r[ix("hh")]!,
    pool: r[ix("pool")]!,
    precision: Number(r[ix("precision_train")]),
    lcb: Number(r[ix("precision_train_lcb")]),
    dollars: Number(r[ix("dollars_per_flag_train")]),
    nState: Number(r[ix("n_flagged_state")]),
  }));
}

type RawTerm = { feature: string; op: string; value: number };
const rawTerms = (rule: string): RawTerm[] =>
  rule.split(" & ").map((t) => {
    const [feature, op, v] = t.split(" ");
    return { feature: feature!, op: op!, value: Number(v) };
  });

// ---- builders -------------------------------------------------------------------------------
const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
function csvRow(
  rank: number | string,
  role: string,
  rule: string,
  hh: string,
  over: Record<string, string> = {},
): string {
  const base: Record<string, string> = {
    rank: String(rank),
    role,
    rule,
    hh,
    pool: "national",
    engines: "xgboost",
    mined_frames: "any_error",
    n_flagged_train: "10",
    precision_train: "0.5",
    precision_train_lcb: "0.4",
    dollars_per_flag_train: "1.5",
    mm_share_flags: "0",
    mm_share_errors: "0",
    mm_inflation: "0",
    n_flagged_state: "3",
    n_new_at_rank: "2",
    n_error_cases_national: "5",
    element_groups_to_75: "a",
    nature_groups_to_75: "b",
    found_in_case_record: "0.1",
    share_overissuance: "0.2",
    timing_at_certification: "0.3",
    cause_agency: "0.4",
    ...over,
  };
  return UPSTREAM_HEADER.map((c) => q(base[c]!)).join(",");
}
const csvOf = (...rows: string[]) =>
  [UPSTREAM_HEADER.map(q).join(","), ...rows].join("\n") + "\n";
const ZERO_SHA = "0".repeat(64);
const mini = (...rows: string[]): RuleList =>
  parseRuleList(csvOf(...rows), ZERO_SHA);

const ok = (value: number): Feature => ({ ok: true, value });
const no = (...needs: string[]): Feature => ({ ok: false, needs });
function feats(
  over: Partial<Record<FeatureName, Feature | number>> = {},
): FeatureSet {
  const out = {} as Record<FeatureName, Feature>;
  for (const n of FEATURE_NAMES) {
    const o = over[n];
    out[n] = o === undefined ? ok(0) : typeof o === "number" ? ok(o) : o;
  }
  return out;
}
const ruleOf = (text: string, hh = "1", role = "core") =>
  mini(csvRow(1, role, text, hh)).rules[0]!;
const sha256 = (b: Buffer | string) =>
  createHash("sha256").update(b).digest("hex");

// ---------------------------------------------------------------------------------------------
describe("upstream lists: every row of the four CSVs loads", () => {
  for (const f of FILE_NAMES) {
    const expected = FILES[f];
    it(`${f}: loads with manifest digest and has ${expected} rules`, () => {
      const list = loadRuleList(join(LISTS, f), MANIFEST.sha256[f]!);
      assert.equal(list.rules.length, expected);
      assert.equal(list.fileSha256, MANIFEST.sha256[f]);
    });

    it(`${f}: each rule's text and conditions round-trip against the raw CSV row`, () => {
      const list = loadRuleList(join(LISTS, f), MANIFEST.sha256[f]!);
      const raw = rawRows(f);
      assert.equal(raw.length, expected);
      raw.forEach((r, i) => {
        const got = list.rules[i]!;
        const want = rawTerms(r.rule);
        assert.equal(got.text, r.rule, `rank ${r.rank} text`);
        assert.equal(
          got.conditions.length,
          want.length,
          `rank ${r.rank} condition count`,
        );
        got.conditions.forEach((c, j) => {
          assert.equal(c.feature, want[j]!.feature);
          assert.equal(c.op, want[j]!.op);
          assert.equal(c.value, want[j]!.value);
        });
        assert.equal(
          got.conditions
            .map((c) => `${c.feature} ${c.op} ${c.value}`)
            .join(" & "),
          r.rule,
          `rank ${r.rank} re-rendered`,
        );
        assert.equal(got.rank, r.rank);
        assert.equal(got.role, r.role);
        assert.equal(got.stratum, r.hh);
        assert.equal(got.pool, r.pool);
        assert.equal(got.precisionTrain, r.precision);
        assert.equal(got.precisionTrainLcb, r.lcb);
        assert.equal(got.dollarsPerFlagTrain, r.dollars);
        assert.equal(got.nFlaggedState, r.nState);
      });
    });

    it(`${f}: ranks are unique and run 1..N in file order, cores before buffers`, () => {
      const list = loadRuleList(join(LISTS, f), MANIFEST.sha256[f]!);
      assert.equal(new Set(list.rules.map((r) => r.rank)).size, expected);
      list.rules.forEach((r, i) => assert.equal(r.rank, i + 1));
      const lastCore = Math.max(
        ...list.rules.filter((r) => r.role === "core").map((r) => r.rank),
      );
      const firstBuffer = Math.min(
        ...list.rules.filter((r) => r.role === "buffer").map((r) => r.rank),
      );
      assert.ok(
        lastCore < firstBuffer,
        "all core ranks precede all buffer ranks",
      );
    });

    it(`${f}: roles, strata and pools are only the upstream vocabulary; every feature is one of the 19`, () => {
      const list = loadRuleList(join(LISTS, f), MANIFEST.sha256[f]!);
      for (const r of list.rules) {
        assert.ok(["core", "buffer"].includes(r.role));
        assert.ok(["1", "2-3", "4+"].includes(r.stratum));
        assert.ok(["national", "state"].includes(r.pool));
        for (const c of r.conditions)
          assert.ok(
            (FEATURE_NAMES as readonly string[]).includes(c.feature),
            c.feature,
          );
        assert.ok(r.conditions.length >= 1);
      }
    });
  }

  it("national-only lists contain only pool=national rules (README)", () => {
    for (const f of FILE_NAMES.filter((n) => n.startsWith("national_"))) {
      const list = loadRuleList(join(LISTS, f), MANIFEST.sha256[f]!);
      assert.ok(
        list.rules.every((r) => r.pool === "national"),
        f,
      );
    }
  });

  it("blended05 rank 1 is the 2-3 core rule with the literal upstream values", () => {
    const r = loadRuleList(
      join(LISTS, "blended_delivery_Delaware_2022_2024_budget05.csv"),
      MANIFEST.sha256["blended_delivery_Delaware_2022_2024_budget05.csv"]!,
    ).rules[0]!;
    assert.deepEqual(r.conditions, [
      { feature: "bbce_state_i", op: ">=", value: 1 },
      { feature: "gross_by_hh_size", op: ">", value: 580 },
      { feature: "unc_rawben_rel_max", op: ">", value: 0.999 },
      { feature: "unc_rawben_rel_max", op: "<=", value: 1 },
    ]);
    assert.equal(r.stratum, "2-3");
    assert.equal(r.role, "core");
    assert.equal(r.precisionTrain, 0.8125);
    assert.equal(r.precisionTrainLcb, 0.6526);
    assert.equal(r.dollarsPerFlagTrain, 216.88);
    assert.equal(r.nFlaggedState, 2);
  });

  it("blended05 rank 2 is the household-size-1 rule on utilities_sua < 1", () => {
    const r = loadRuleList(
      join(LISTS, "blended_delivery_Delaware_2022_2024_budget05.csv"),
      MANIFEST.sha256["blended_delivery_Delaware_2022_2024_budget05.csv"]!,
    ).rules[1]!;
    assert.equal(r.stratum, "1");
    assert.deepEqual(r.conditions[3], {
      feature: "utilities_sua",
      op: "<",
      value: 1,
    });
    assert.deepEqual(r.conditions[0], {
      feature: "rawben_rel_max",
      op: ">=",
      value: 0.932,
    });
    assert.deepEqual(r.conditions[1], {
      feature: "total_deductions_by_hh_size",
      op: ">=",
      value: 604,
    });
    assert.deepEqual(r.conditions[2], {
      feature: "unc_rawben_rel_max",
      op: "<",
      value: 1.02,
    });
  });

  it("literal boundary check on blended05 rank 1: 580 / 0.999 / 1 / bbce edges", () => {
    const r = loadRuleList(
      join(LISTS, "blended_delivery_Delaware_2022_2024_budget05.csv"),
      MANIFEST.sha256["blended_delivery_Delaware_2022_2024_budget05.csv"]!,
    ).rules[0]!;
    const base = {
      bbce_state_i: 1,
      gross_by_hh_size: 580.01,
      unc_rawben_rel_max: 1,
    } as const;
    assert.equal(ruleResult(r, feats(base)), true);
    assert.equal(
      ruleResult(r, feats({ ...base, gross_by_hh_size: 580 })),
      false,
      "gross > 580 is strict",
    );
    assert.equal(
      ruleResult(r, feats({ ...base, unc_rawben_rel_max: 0.999 })),
      false,
      "unc > 0.999 is strict",
    );
    assert.equal(
      ruleResult(r, feats({ ...base, unc_rawben_rel_max: 1.000001 })),
      false,
      "unc <= 1 includes only up to 1",
    );
    assert.equal(ruleResult(r, feats({ ...base, bbce_state_i: 0 })), false);
  });
});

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
    assert.equal(parseRule("married <= 0")[0]!.op, "<=");
    assert.equal(parseRule("married < 0")[0]!.op, "<");
    assert.equal(parseRule("married >= 0")[0]!.op, ">=");
    assert.equal(parseRule("married > 0")[0]!.op, ">");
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
    const realExit = process.exit;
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
    assert.equal(({} as Record<string, unknown>)["polluted"], undefined);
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
    assert.equal(l.rules[1]!.pool, "state");
    assert.equal(l.rules[1]!.stratum, "4+");
  });
  it("embedded commas and quotes in a narrative column do not shift columns", () => {
    const l = mini(
      csvRow(1, "core", "children_i >= 1", "1", {
        element_groups_to_75: 'shelter, "utility"; medical',
        precision_train: "0.7777",
        n_flagged_state: "9",
      }),
    );
    assert.equal(l.rules[0]!.precisionTrain, 0.7777);
    assert.equal(l.rules[0]!.nFlaggedState, 9);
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

  const refuse = (label: string, csv: string) =>
    it(`refuses: ${label}`, () => {
      assert.throws(
        () => parseRuleList(csv, ZERO_SHA),
        (e) => e instanceof RuleListError,
      );
    });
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

// ---------------------------------------------------------------------------------------------
describe("strataOf: certified household size to stratum", () => {
  for (const [hh, s] of [
    [1, "1"],
    [2, "2-3"],
    [3, "2-3"],
    [4, "4+"],
    [5, "4+"],
    [30, "4+"],
  ] as const) {
    it(`household size ${hh} is stratum ${s}`, () =>
      assert.equal(strataOf(hh), s));
  }
});

describe("secondLookCase: strata", () => {
  const list = mini(
    csvRow(1, "core", "children_i >= 1", "1"),
    csvRow(2, "core", "children_i >= 1", "2-3"),
    csvRow(3, "core", "children_i >= 1", "4+"),
  );
  const expectRank: [number, number][] = [
    [1, 1],
    [2, 2],
    [3, 2],
    [4, 3],
    [30, 3],
  ];
  for (const [hh, rank] of expectRank) {
    it(`household size ${hh}: only the rank-${rank} rule applies`, () => {
      const r = secondLookCase(list, feats({ HH_size_n: hh, children_i: 1 }));
      assert.deepEqual(r, {
        status: "flagged",
        firedRanks: [rank],
        topRank: rank,
      });
    });
  }
  it("a rule in another stratum never fires, even with a true condition", () => {
    const only4 = mini(csvRow(1, "core", "children_i >= 1", "4+"));
    assert.deepEqual(
      secondLookCase(only4, feats({ HH_size_n: 3, children_i: 1 })),
      { status: "unavailable", reason: "no_rules_for_band", needs: [] },
    ); // the 4+ rule never fires for a household of 3
    assert.deepEqual(
      secondLookCase(only4, feats({ HH_size_n: 4, children_i: 1 })),
      { status: "flagged", firedRanks: [1], topRank: 1 },
    );
  });
  it("unknown inputs of a rule in another stratum do not make the case unavailable", () => {
    const l = mini(
      csvRow(1, "core", "children_i >= 1", "1"),
      csvRow(2, "core", "married >= 1", "4+"),
    );
    assert.deepEqual(
      secondLookCase(
        l,
        feats({ HH_size_n: 1, children_i: 0, married: no("cert.married") }),
      ),
      { status: "not_flagged" },
    );
  });
  it("a stratum with no rules is unavailable, never not_flagged (a list with nothing for the band is not evidence of a clean case; Graham, 2026-10-13)", () => {
    const l = mini(csvRow(1, "core", "children_i >= 1", "1"));
    assert.deepEqual(
      secondLookCase(l, feats({ HH_size_n: 6, children_i: 1 })),
      { status: "unavailable", reason: "no_rules_for_band", needs: [] },
    );
  });
});

describe("secondLookCase: roles", () => {
  const list = mini(
    csvRow(1, "core", "children_i >= 1", "1"),
    csvRow(2, "buffer", "married >= 1", "1"),
  );
  it("default is core only: a buffer-only hit is not flagged", () => {
    assert.deepEqual(
      secondLookCase(list, feats({ HH_size_n: 1, children_i: 0, married: 1 })),
      { status: "not_flagged" },
    );
  });
  it("default core hit flags with only the core rank", () => {
    assert.deepEqual(
      secondLookCase(list, feats({ HH_size_n: 1, children_i: 1, married: 1 })),
      { status: "flagged", firedRanks: [1], topRank: 1 },
    );
  });
  it("roles [core, buffer] activates both and reports both ranks", () => {
    const r = secondLookCase(
      list,
      feats({ HH_size_n: 1, children_i: 1, married: 1 }),
      { roles: ["core", "buffer"] },
    );
    assert.equal(r.status, "flagged");
    if (r.status === "flagged") {
      assert.deepEqual([...r.firedRanks].sort(), [1, 2]);
      assert.equal(r.topRank, 1);
    }
  });
  it("roles [buffer] uses only buffers (substitution)", () => {
    const r = secondLookCase(
      list,
      feats({ HH_size_n: 1, children_i: 1, married: 1 }),
      { roles: ["buffer"] },
    );
    assert.deepEqual(r, { status: "flagged", firedRanks: [2], topRank: 2 });
  });
  it("an unknown input on an inactive buffer rule is ignored", () => {
    assert.deepEqual(
      secondLookCase(
        list,
        feats({ HH_size_n: 1, children_i: 0, married: no("cert.married") }),
      ),
      { status: "not_flagged" },
    );
  });
  it("an unknown input on an active buffer rule counts", () => {
    const r = secondLookCase(
      list,
      feats({ HH_size_n: 1, children_i: 0, married: no("cert.married") }),
      { roles: ["core", "buffer"] },
    );
    assert.equal(r.status, "unavailable");
  });
  it("topRank is the lowest rank among fired rules", () => {
    const l = mini(
      csvRow(7, "core", "children_i >= 1", "1"),
      csvRow(3, "core", "married >= 1", "1"),
      csvRow(9, "core", "homeless >= 1", "1"),
    );
    const r = secondLookCase(
      l,
      feats({ HH_size_n: 1, children_i: 1, married: 1, homeless: 1 }),
    );
    assert.equal(r.status, "flagged");
    if (r.status === "flagged") {
      assert.deepEqual(
        [...r.firedRanks].sort((a, b) => a - b),
        [3, 7, 9],
      );
      assert.equal(r.topRank, 3);
    }
  });
});

describe("secondLookCase and ruleResult: missing inputs", () => {
  const rule = ruleOf("children_i >= 1 & married >= 1");
  it("one definitely-false condition makes the rule false even if another input is missing (missing second)", () => {
    assert.equal(
      ruleResult(rule, feats({ children_i: 0, married: no("cert.married") })),
      false,
    );
  });
  it("one definitely-false condition makes the rule false even if another input is missing (missing first)", () => {
    assert.equal(
      ruleResult(rule, feats({ children_i: no("cert.children"), married: 0 })),
      false,
    );
  });
  it("true plus missing is unknown", () => {
    assert.equal(
      ruleResult(rule, feats({ children_i: 1, married: no("cert.married") })),
      "unknown",
    );
  });
  it("all missing is unknown", () => {
    assert.equal(
      ruleResult(rule, feats({ children_i: no("a"), married: no("b") })),
      "unknown",
    );
  });
  it("all true is true", () =>
    assert.equal(ruleResult(rule, feats({ children_i: 1, married: 1 })), true));

  const list = mini(
    csvRow(1, "core", "children_i >= 1 & married >= 1", "1"),
    csvRow(2, "core", "homeless >= 1", "1"),
  );
  it("flagged when one rule fires even though another rule cannot be checked", () => {
    const r = secondLookCase(
      list,
      feats({
        HH_size_n: 1,
        homeless: 1,
        children_i: 1,
        married: no("cert.married"),
      }),
    );
    assert.deepEqual(r, { status: "flagged", firedRanks: [2], topRank: 2 });
  });
  it("not_flagged when every rule is checkable and none fires", () => {
    assert.deepEqual(
      secondLookCase(
        list,
        feats({ HH_size_n: 1, homeless: 0, children_i: 1, married: 0 }),
      ),
      { status: "not_flagged" },
    );
  });
  it("not_flagged when the unchecked rule is already definitely false on another condition", () => {
    assert.deepEqual(
      secondLookCase(
        list,
        feats({
          HH_size_n: 1,
          homeless: 0,
          children_i: 0,
          married: no("cert.married"),
        }),
      ),
      { status: "not_flagged" },
    );
  });
  it("unavailable (not not_flagged) when a rule is unknown and nothing fired; names the missing input", () => {
    const r = secondLookCase(
      list,
      feats({
        HH_size_n: 1,
        homeless: 0,
        children_i: 1,
        married: no("cert.married"),
      }),
    );
    assert.equal(r.status, "unavailable");
    if (r.status === "unavailable") {
      assert.equal(r.reason, "rule_inputs_unavailable");
      assert.ok(r.needs.includes("cert.married"));
    }
  });
  it("unavailable names the inputs of every unknown rule", () => {
    const r = secondLookCase(
      list,
      feats({
        HH_size_n: 1,
        homeless: no("cert.homeless"),
        children_i: 1,
        married: no("cert.married"),
      }),
    );
    assert.equal(r.status, "unavailable");
    if (r.status === "unavailable") {
      assert.ok(r.needs.includes("cert.married"));
      assert.ok(r.needs.includes("cert.homeless"));
    }
  });
  it("a missing input that no applicable rule reads does not matter", () => {
    assert.deepEqual(
      secondLookCase(
        list,
        feats({
          HH_size_n: 1,
          homeless: 0,
          children_i: 0,
          married: 0,
          percent_abawd: no("cert.abawd"),
          expedited_i: no("cert.exp"),
        }),
      ),
      { status: "not_flagged" },
    );
  });
  it("household size unavailable makes the whole case unavailable, even if a rule could fire", () => {
    const r = secondLookCase(
      list,
      feats({ HH_size_n: no("ew.hh"), homeless: 1, children_i: 1, married: 1 }),
    );
    assert.equal(r.status, "unavailable");
    if (r.status === "unavailable") {
      assert.equal(r.reason, "household_size_unavailable");
      assert.deepEqual(r.needs, ["ew.hh"]);
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe("secondLookCase: differential check of the real lists against an independent evaluator", () => {
  function prng(seed: number) {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 2 ** 32;
    };
  }
  const stratumOf = (hh: number) => (hh <= 1 ? "1" : hh <= 3 ? "2-3" : "4+");
  const test = (op: string, x: number, v: number) =>
    op === "<" ? x < v : op === "<=" ? x <= v : op === ">" ? x > v : x >= v;

  for (const f of FILE_NAMES) {
    for (const roles of [["core"], ["core", "buffer"]] as const) {
      it(`${f} roles=${roles.join("+")}: 400 boundary-heavy cases agree on status, fired ranks and needs`, () => {
        const list = loadRuleList(join(LISTS, f), MANIFEST.sha256[f]!);
        const raw = rawRows(f);
        const thresholds = new Map<string, number[]>();
        for (const r of raw)
          for (const t of rawTerms(r.rule))
            (
              thresholds.get(t.feature) ??
              thresholds.set(t.feature, []).get(t.feature)!
            ).push(t.value);
        const rnd = prng(2026);
        const stats = { flagged: 0, not_flagged: 0, unavailable: 0 };
        for (let n = 0; n < 400; n++) {
          const hh = [1, 2, 3, 4, 5, 30][Math.floor(rnd() * 6)]!;
          const values: Record<string, Feature> = {};
          for (const name of FEATURE_NAMES) {
            if (rnd() < 0.12) {
              values[name] = no(`need:${name}`);
              continue;
            }
            const ts = thresholds.get(name);
            if (!ts || rnd() < 0.2) {
              values[name] = ok(Math.round(rnd() * 3 * 1000) / 1000);
              continue;
            }
            const t = ts[Math.floor(rnd() * ts.length)]!;
            values[name] = ok(
              t + [-0.001, 0, 0.001, 0, -1, 1][Math.floor(rnd() * 6)]!,
            );
          }
          values["HH_size_n"] = rnd() < 0.04 ? no("need:hh") : ok(hh);
          const fs = values as FeatureSet;
          const got = secondLookCase(list, fs, { roles: [...roles] });

          if (!values["HH_size_n"]!.ok) {
            assert.equal(got.status, "unavailable");
            if (got.status === "unavailable")
              assert.equal(got.reason, "household_size_unavailable");
            stats.unavailable++;
            continue;
          }
          const fired: number[] = [];
          const needs = new Set<string>();
          for (const r of raw) {
            if (
              r.hh !== stratumOf(hh) ||
              !(roles as readonly string[]).includes(r.role)
            )
              continue;
            let falseSeen = false;
            const unk: string[] = [];
            for (const t of rawTerms(r.rule)) {
              const x = values[t.feature]!;
              if (!x.ok) unk.push(...x.needs);
              else if (!test(t.op, x.value, t.value)) falseSeen = true;
            }
            if (falseSeen) continue;
            if (unk.length) unk.forEach((u) => needs.add(u));
            else fired.push(r.rank);
          }
          if (fired.length) {
            assert.equal(got.status, "flagged", `case ${n}`);
            if (got.status === "flagged") {
              assert.deepEqual(
                [...got.firedRanks].sort((a, b) => a - b),
                fired,
                `case ${n}`,
              );
              assert.equal(got.topRank, Math.min(...fired));
            }
            stats.flagged++;
          } else if (needs.size) {
            assert.equal(got.status, "unavailable", `case ${n}`);
            if (got.status === "unavailable") {
              assert.equal(got.reason, "rule_inputs_unavailable");
              assert.deepEqual(
                [...new Set(got.needs)].sort(),
                [...needs].sort(),
                `case ${n}`,
              );
            }
            stats.unavailable++;
          } else {
            assert.deepEqual(got, { status: "not_flagged" }, `case ${n}`);
            stats.not_flagged++;
          }
        }
        assert.ok(
          stats.flagged > 0 && stats.unavailable > 0,
          JSON.stringify(stats),
        );
      });
    }
  }
});

// ---------------------------------------------------------------------------------------------
describe("loadRuleList: digest check against MANIFEST.json", () => {
  const f = "blended_delivery_Delaware_2022_2024_budget05.csv";
  const good = MANIFEST.sha256[f]!;
  const dir = mkdtempSync(join(tmpdir(), "secondlookrules-"));
  const copy = (name: string, mutate?: (s: string) => string) => {
    const p = join(dir, name);
    if (!mutate) copyFileSync(join(LISTS, f), p);
    else writeFileSync(p, mutate(readFileSync(join(LISTS, f), "utf8")));
    return p;
  };

  it("the manifest digest really is the SHA-256 of the shipped bytes (test premise)", () => {
    for (const n of FILE_NAMES)
      assert.equal(sha256(readFileSync(join(LISTS, n))), MANIFEST.sha256[n]);
  });
  it("loads an untouched copy under a different name with the right digest", () => {
    assert.equal(loadRuleList(copy("same.csv"), good).rules.length, 65);
  });
  it("refuses when the expected digest is wrong by one hex digit", () => {
    const bad = (good[0] === "0" ? "1" : "0") + good.slice(1);
    assert.throws(
      () => loadRuleList(join(LISTS, f), bad),
      (e) => e instanceof RuleListError,
    );
  });
  it("refuses an empty expected digest", () => {
    assert.throws(
      () => loadRuleList(join(LISTS, f), ""),
      (e) => e instanceof RuleListError,
    );
  });
  it("refuses the digest of a different list", () => {
    assert.throws(
      () =>
        loadRuleList(
          join(LISTS, f),
          MANIFEST.sha256["national_delivery_Delaware_2022_2024_budget05.csv"]!,
        ),
      (e) => e instanceof RuleListError,
    );
  });
  it("refuses a file where one threshold was changed (580 to 581) though it still parses", () => {
    const p = copy("t1.csv", (s) =>
      s.replace("gross_by_hh_size > 580", "gross_by_hh_size > 581"),
    );
    assert.doesNotThrow(() => parseRuleList(readFileSync(p, "utf8"), ZERO_SHA));
    assert.throws(
      () => loadRuleList(p, good),
      (e) => e instanceof RuleListError,
    );
  });
  it("refuses a file where one operator was flipped", () => {
    const p = copy("t2.csv", (s) =>
      s.replace('unc_rawben_rel_max <= 1"', 'unc_rawben_rel_max < 1"'),
    );
    assert.throws(
      () => loadRuleList(p, good),
      (e) => e instanceof RuleListError,
    );
  });
  it("refuses a file with an extra trailing newline", () => {
    assert.throws(
      () =>
        loadRuleList(
          copy("t3.csv", (s) => s + "\n"),
          good,
        ),
      (e) => e instanceof RuleListError,
    );
  });
  it("refuses a file converted to CRLF line endings", () => {
    assert.throws(
      () =>
        loadRuleList(
          copy("t4.csv", (s) => s.replace(/\n/g, "\r\n")),
          good,
        ),
      (e) => e instanceof RuleListError,
    );
  });
  it("refuses a file with a row deleted", () => {
    assert.throws(
      () =>
        loadRuleList(
          copy("t5.csv", (s) =>
            s
              .split("\n")
              .filter((_, i) => i !== 5)
              .join("\n"),
          ),
          good,
        ),
      (e) => e instanceof RuleListError,
    );
  });
  it("refuses a file with an injected hostile rule row before ever evaluating it", () => {
    const p = copy(
      "t6.csv",
      (s) => s + csvRow(999, "core", "process.exit()", "1") + "\n",
    );
    assert.throws(
      () => loadRuleList(p, good),
      (e) => e instanceof RuleListError,
    );
  });
  it("a tampered file that matches its own new digest is accepted (digest is the only gate)", () => {
    const p = copy("t7.csv", (s) =>
      s.replace("gross_by_hh_size > 580", "gross_by_hh_size > 581"),
    );
    const l = loadRuleList(p, sha256(readFileSync(p)));
    assert.equal(l.rules[0]!.conditions[1]!.value, 581);
  });
  it("a missing file throws", () => {
    assert.throws(() => loadRuleList(join(dir, "nope.csv"), good));
  });
});
