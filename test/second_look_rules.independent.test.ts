// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Independent characterization tests for the second-look rule loader and evaluator (the four upstream lists, strata, roles, missing inputs, a differential check and the digest check), written only from the upstream Giannella lists, README, data dictionary and manifest, so they catch places where the implementation misreads upstream.
 * @module second_look_rules.independent.test
 * @remarks
 * Data handled: none; fixtures are the public upstream rule lists and synthetic feature values.
 * Access: none - pure computation; reads config files and writes only to a temp directory.
 */
import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  loadRuleList,
  secondLookCase,
  ruleResult,
  strataOf,
  RuleListError,
  PROTECTED_INPUTS,
} from "../server/domain/second_look_rules.js";
import {
  FEATURE_NAMES,
  type Feature,
  type FeatureSet,
} from "../server/domain/second_look_features.js";
import {
  parseRuleList,
  LISTS,
  MANIFEST,
  FILES,
  FILE_NAMES,
  rawRows,
  rawTerms,
  csvRow,
  ZERO_SHA,
  mini,
  ok,
  no,
  feats,
  ruleOf,
  sha256,
} from "./second_look_independent.js";

// ---------------------------------------------------------------------------------------------
/** Upstream rows per file that read a protected input (7 CFR 272.6(a)); the loader leaves them out. Fixed expected results. */
const WITHHELD: Record<string, number> = {
  "blended_delivery_Delaware_2022_2024_budget05.csv": 7,
  "blended_delivery_Delaware_2022_2024_budget10.csv": 16,
  "national_delivery_Delaware_2022_2024_budget05.csv": 10,
  "national_delivery_Delaware_2022_2024_budget10.csv": 14,
};
const PROTECTED_SET = new Set<string>(PROTECTED_INPUTS);
/** The raw upstream rows the loader keeps, read without the loader. */
const keptRows = (f: string) =>
  rawRows(f).filter(
    (r) => !rawTerms(r.rule).some((t) => PROTECTED_SET.has(t.feature)),
  );

describe("upstream lists: every row of the four CSVs loads", () => {
  for (const f of FILE_NAMES) {
    const expected = FILES[f];
    it(`${f}: loads with manifest digest and has ${expected} rules`, () => {
      const list = loadRuleList(join(LISTS, f), MANIFEST.sha256[f]);
      assert.equal(list.withheld, WITHHELD[f]);
      assert.equal(list.rules.length + list.withheld, expected);
      assert.equal(list.fileSha256, MANIFEST.sha256[f]);
    });

    it(`${f}: each rule's text and conditions round-trip against the raw CSV row`, () => {
      const list = loadRuleList(join(LISTS, f), MANIFEST.sha256[f]);
      assert.equal(rawRows(f).length, expected);
      const raw = keptRows(f);
      assert.equal(raw.length, list.rules.length);
      raw.forEach((r, i) => {
        const got = list.rules[i];
        const want = rawTerms(r.rule);
        assert.equal(got.text, r.rule, `rank ${r.rank} text`);
        assert.equal(
          got.conditions.length,
          want.length,
          `rank ${r.rank} condition count`,
        );
        got.conditions.forEach((c, j) => {
          assert.equal(c.feature, want[j].feature);
          assert.equal(c.op, want[j].op);
          assert.equal(c.value, want[j].value);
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

    it(`${f}: ranks are unique and rise in file order, cores before buffers`, () => {
      const list = loadRuleList(join(LISTS, f), MANIFEST.sha256[f]);
      assert.equal(
        new Set(list.rules.map((r) => r.rank)).size,
        list.rules.length,
      );
      list.rules.forEach((r, i) =>
        assert.ok(i === 0 || r.rank > list.rules[i - 1].rank),
      );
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
      const list = loadRuleList(join(LISTS, f), MANIFEST.sha256[f]);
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
      const list = loadRuleList(join(LISTS, f), MANIFEST.sha256[f]);
      assert.ok(
        list.rules.every((r) => r.pool === "national"),
        f,
      );
    }
  });

  it("blended05 rank 1 is the 2-3 core rule with the literal upstream values", () => {
    const r = loadRuleList(
      join(LISTS, "blended_delivery_Delaware_2022_2024_budget05.csv"),
      MANIFEST.sha256["blended_delivery_Delaware_2022_2024_budget05.csv"],
    ).rules[0];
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
      MANIFEST.sha256["blended_delivery_Delaware_2022_2024_budget05.csv"],
    ).rules[1];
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
      MANIFEST.sha256["blended_delivery_Delaware_2022_2024_budget05.csv"],
    ).rules[0];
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
      {
        status: "unavailable",
        reason: "no_rules_for_band",
        needs: [],
      },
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
        const list = loadRuleList(join(LISTS, f), MANIFEST.sha256[f]);
        const raw = keptRows(f);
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
          const hh = [1, 2, 3, 4, 5, 30][Math.floor(rnd() * 6)];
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
            const t = ts[Math.floor(rnd() * ts.length)];
            values[name] = ok(
              t + [-0.001, 0, 0.001, 0, -1, 1][Math.floor(rnd() * 6)],
            );
          }
          values.HH_size_n = rnd() < 0.04 ? no("need:hh") : ok(hh);
          const fs = values as FeatureSet;
          const got = secondLookCase(list, fs, { roles: [...roles] });

          if (!values.HH_size_n.ok) {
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
              const x = values[t.feature];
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
  const good = MANIFEST.sha256[f];
  const dir = mkdtempSync(join(tmpdir(), "secondlookrules-"));
  after(() => rmSync(dir, { recursive: true, force: true }));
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
    assert.equal(loadRuleList(copy("same.csv"), good).rules.length, 58);
  });
  it("refuses when the expected digest is wrong by one hex digit", () => {
    const bad = (good.startsWith("0") ? "1" : "0") + good.slice(1);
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
          MANIFEST.sha256["national_delivery_Delaware_2022_2024_budget05.csv"],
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
    assert.equal(l.rules[0].conditions[1].value, 581);
  });
  it("a missing file throws", () => {
    assert.throws(() => loadRuleList(join(dir, "nope.csv"), good));
  });
});
