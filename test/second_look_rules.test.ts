// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests for the rule-list loader's hardening: file size and type limits, digest checks, the delivered manifest's scoring code digest (equal to the running code, refused when missing or different), strict CSV and number reading, that a list with nothing for a household band reads as unavailable, and that every split threshold in the delivered lists sends one step below, the threshold and one step above to the side its operator defines.
 * @module second_look_rules.test
 * @see docs/SECOND_LOOK_DESIGN.md; settings/screening/giannella-snap-qc/MANIFEST.json
 * @remarks
 * Data handled: synthetic rule lists written to a temp directory; no real data.
 * Access: none - pure computation.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  loadRuleList,
  loadDeliveredList,
  parseCsv,
  parseRule,
  strataOf,
  secondLookCase,
  RuleListError,
  LIMITS,
  deliveredListNames,
  ruleResult,
  runningCodeSha256,
  SECOND_LOOK_DIR,
  PROTECTED_INPUTS,
  type Condition,
  type Op,
} from "../server/domain/second_look_rules.js";
import type { FeatureSet } from "../server/domain/second_look_features.js";
import { FEATURE_NAMES } from "../server/domain/second_look_features.js";

const DIR = SECOND_LOOK_DIR;
const HEAD =
  "rank,role,rule,hh,pool,precision_train,precision_train_lcb,dollars_per_flag_train,n_flagged_state";
const row = (
  rank: number,
  hh: string,
  rule = "children_i >= 1",
  role = "core",
  extra = "0.6,0.5,100,10",
) => `${rank},${role},"${rule}",${hh},national,${extra}`;
const sha = (b: string | Buffer) =>
  createHash("sha256").update(b).digest("hex");
const folders: string[] = [];
after(() =>
  folders.forEach((d) => rmSync(d, { recursive: true, force: true })),
);
const file = (text: string | Buffer) => {
  const d = mkdtempSync(join(tmpdir(), "sr-"));
  folders.push(d);
  const f = join(d, "l.csv");
  writeFileSync(f, text);
  return { f, d };
};
const full = [HEAD, row(1, "1"), row(2, "2-3"), row(3, "4+")].join("\n") + "\n";
const load = (t: string, opts?: { requireEveryBand?: boolean }) => {
  const { f } = file(t);
  return loadRuleList(f, sha(t), opts);
};
const feats = (
  o: Record<
    string,
    { ok: true; value: number } | { ok: false; needs: string[] }
  >,
): FeatureSet =>
  Object.fromEntries(
    FEATURE_NAMES.map((n) => [n, o[n] ?? { ok: false, needs: ["x." + n] }]),
  ) as FeatureSet;
const v = (value: number) => ({ ok: true as const, value });

test("the four delivered lists load through the manifest with the upstream counts less the rules that read a protected input (7 CFR 272.6(a))", () => {
  const want: Record<string, [kept: number, withheld: number]> = {
    "blended_delivery_Delaware_2022_2024_budget05.csv": [58, 7],
    "blended_delivery_Delaware_2022_2024_budget10.csv": [137, 16],
    "national_delivery_Delaware_2022_2024_budget05.csv": [97, 10],
    "national_delivery_Delaware_2022_2024_budget10.csv": [200, 14],
  };
  for (const [name, [kept, withheld]] of Object.entries(want)) {
    const list = loadDeliveredList(DIR, name);
    assert.equal(list.rules.length, kept, name);
    assert.equal(list.withheld, withheld, name);
  }
});

/** A copy of the delivery folder whose manifest `codeSha256` is set to `code` (removed when undefined). */
const deliveredCopy = (code: string | undefined) => {
  const d = mkdtempSync(join(tmpdir(), "sr-code-"));
  folders.push(d);
  cpSync(DIR, d, { recursive: true });
  const mp = join(d, "MANIFEST.json");
  const m = JSON.parse(readFileSync(mp, "utf8")) as Record<string, unknown>;
  if (code === undefined) delete m.codeSha256;
  else m.codeSha256 = code;
  writeFileSync(mp, JSON.stringify(m, null, 2) + "\n");
  return d;
};
const BUDGET05 = "blended_delivery_Delaware_2022_2024_budget05.csv";

test("the delivered manifest records the digest of the scoring code running now (GRD-08)", () => {
  const m = JSON.parse(readFileSync(join(DIR, "MANIFEST.json"), "utf8")) as {
    codeSha256?: string;
  };
  assert.equal(
    m.codeSha256,
    runningCodeSha256(),
    "the scoring code changed: run test/second_look_rules.independent.test.ts, then record the new digest as codeSha256 in MANIFEST.json",
  );
});

test("a delivered list checked against other scoring code, or with no code digest, is refused at load, also after a cached load (GRD-08, GRD-09)", () => {
  const ok = deliveredCopy(runningCodeSha256());
  assert.equal(loadDeliveredList(ok, BUDGET05).rules.length, 58);
  const mp = join(ok, "MANIFEST.json");
  const m = JSON.parse(readFileSync(mp, "utf8")) as Record<string, unknown>;
  writeFileSync(mp, JSON.stringify({ ...m, codeSha256: sha("other code") }));
  assert.throws(
    () => loadDeliveredList(ok, BUDGET05),
    (e: Error) =>
      e instanceof RuleListError &&
      e.message.startsWith(
        `"${BUDGET05}" was checked against scoring code that differs from the code running now.`,
      ) &&
      e.message.endsWith(
        `Check the delivered lists against the code running now, record that code's digest as codeSha256 in MANIFEST.json, prepare new evidence for "${BUDGET05}", then approve it again`,
      ),
  );
  for (const code of [undefined, "not a digest"])
    assert.throws(
      () => loadDeliveredList(deliveredCopy(code), BUDGET05),
      /^RuleListError: the manifest of the delivered lists names no scoring code digest\. Check the delivered lists/,
      String(code),
    );
});

test("a rule that reads a protected input is left out when the list loads, so it never flags a case (7 CFR 272.6(a))", () => {
  const text =
    [
      HEAD,
      row(1, "1"),
      row(2, "2-3"),
      row(3, "4+"),
      row(4, "2-3", `${PROTECTED_INPUTS[0]} >= 1 & children_i >= 1`),
    ].join("\n") + "\n";
  const list = load(text);
  assert.equal(list.withheld, 1);
  assert.deepEqual(
    list.rules.map((r) => r.rank),
    [1, 2, 3],
  );
  const household = feats({
    HH_size_n: v(2),
    children_i: v(0),
    [PROTECTED_INPUTS[0]]: v(1),
  });
  assert.deepEqual(secondLookCase(list, household), { status: "not_flagged" });
});

test("a file not in the manifest, or named with a path, is refused", () => {
  assert.throws(() => loadDeliveredList(DIR, "nope.csv"), RuleListError);
  assert.throws(
    () => loadDeliveredList(DIR, "../MANIFEST.json"),
    RuleListError,
  );
  assert.throws(() => loadDeliveredList(DIR, "__proto__"), RuleListError);
  assert.throws(() => loadDeliveredList(DIR, "constructor"), RuleListError);
});

test("a changed byte, a wrong digest, or an uppercase digest of the right bytes", () => {
  const { f } = file(full);
  assert.throws(() => loadRuleList(f, sha(full + " ")), /manifest digest/);
  assert.throws(() => loadRuleList(f, ""), RuleListError);
  assert.throws(() => loadRuleList(f, "zz"), RuleListError);
  assert.equal(loadRuleList(f, sha(full).toUpperCase()).rules.length, 3);
});

test("the digest error names neither the full path nor the real digest", () => {
  const { f } = file(full);
  try {
    loadRuleList(f, sha("x"));
    assert.fail("should throw");
  } catch (e) {
    const m = (e as Error).message;
    assert.ok(
      !m.includes(sha(full)) && !m.includes(sha("x")) && !m.includes("/sr-"),
    );
  }
});

test("size and type limits: too large a file, a directory, a missing file", () => {
  const big = Buffer.alloc(LIMITS.fileBytes + 1, "a");
  const { f, d } = file(big);
  assert.throws(() => loadRuleList(f, sha(big)), /too large/);
  assert.throws(() => loadRuleList(d, sha("x")), RuleListError);
  assert.throws(() => loadRuleList(join(d, "missing.csv"), sha("x")));
});

test("limits on rows, columns, field length and conditions", () => {
  assert.throws(
    () =>
      load(
        [
          HEAD,
          ...Array.from({ length: LIMITS.rows + 1 }, (_, i) => row(i + 1, "1")),
        ].join("\n"),
      ),
    /too many rows/,
  );
  assert.throws(
    () =>
      parseCsv(
        Array.from({ length: LIMITS.columns + 1 }, (_, i) => "c" + i).join(","),
      ),
    /too many columns/,
  );
  assert.throws(
    () => parseCsv("a," + "x".repeat(LIMITS.fieldChars + 1)),
    /too long/,
  );
  assert.throws(
    () => parseCsv('a,"' + "x".repeat(LIMITS.fieldChars + 1) + '"'),
    /too long/,
  );
  assert.throws(
    () =>
      parseRule(
        Array.from(
          { length: LIMITS.conditions + 1 },
          () => "married >= 1",
        ).join(" & "),
      ),
    RuleListError,
  );
  assert.equal(
    parseRule(
      Array.from({ length: LIMITS.conditions }, () => "married >= 1").join(
        " & ",
      ),
    ).length,
    LIMITS.conditions,
  );
  assert.throws(() => parseRule("&".repeat(5_000_000)), RuleListError);
});

test("strict CSV: stray or trailing quotes, repeated header, BOM, invalid UTF-8", () => {
  assert.throws(() => parseCsv('ab"c,d'), /quote inside/);
  assert.throws(() => parseCsv('"a"b,c'), /after a closing quote/);
  assert.throws(() => parseCsv('"never closed'), /unterminated/);
  assert.throws(
    () => load(full.replace("hh,pool", "hh,hh")),
    /repeated column|missing column/,
  );
  assert.equal(load("\ufeff" + full).rules.length, 3);
  assert.throws(
    () =>
      load(
        HEAD +
          '\n1,core,"married >= 1",1,national,0.6,0.5,100,10\n'.replace(
            "1,core",
            "1,co\u0000re",
          ),
      ),
    RuleListError,
  );
  const bad = Buffer.concat([Buffer.from(full), Buffer.from([0xff, 0xfe])]);
  const { f } = file(bad);
  assert.throws(() => loadRuleList(f, sha(bad)), /UTF-8/);
});

test("numbers are plain and in range: no hex, exponent, padding, or out-of-range precision", () => {
  for (const bad of ["0x10", "1e3", " 5", "+5", ".5", "NaN", "Infinity", ""])
    assert.throws(
      () =>
        load(
          [
            HEAD,
            row(1, "1").replace(/,10$/, "," + bad),
            row(2, "2-3"),
            row(3, "4+"),
          ].join("\n"),
        ),
      RuleListError,
      `n_flagged_state ${JSON.stringify(bad)}`,
    );
  assert.throws(
    () =>
      load(
        [
          HEAD,
          row(1, "1", "children_i >= 1", "core", "7,0.5,100,10"),
          row(2, "2-3"),
          row(3, "4+"),
        ].join("\n"),
      ),
    /between 0 and 1/,
  );
  assert.throws(
    () =>
      load(
        [
          HEAD,
          row(1, "1", "children_i >= 1", "core", "0.4,0.5,100,10"),
          row(2, "2-3"),
          row(3, "4+"),
        ].join("\n"),
      ),
    /lower bound/,
  );
  assert.throws(
    () =>
      load(
        [
          HEAD,
          row(1, "1", "children_i >= 1", "core", "0.6,0.5,-1,10"),
          row(2, "2-3"),
          row(3, "4+"),
        ].join("\n"),
      ),
    /negative/,
  );
  assert.throws(
    () =>
      load(
        [
          HEAD,
          row(1, "1", "children_i >= 1", "core", "0.6,0.5,100,2.5"),
          row(2, "2-3"),
          row(3, "4+"),
        ].join("\n"),
      ),
    /whole number/,
  );
  assert.throws(
    () =>
      load(
        [
          HEAD,
          row(Number.MAX_SAFE_INTEGER + 2, "1"),
          row(2, "2-3"),
          row(3, "4+"),
        ].join("\n"),
      ),
    /whole number/,
  );
  assert.throws(
    () => load([HEAD, row(1, "1"), row(1, "2-3"), row(3, "4+")].join("\n")),
    /repeated/,
  );
  assert.throws(() => parseRule("married >= 0x10"), RuleListError);
  assert.throws(() => parseRule("married >= 1e3"), RuleListError);
  assert.equal(
    Object.is(parseRule("married >= -0")[0].value, 0),
    true,
    "negative zero is normalised",
  );
});

test("a list with no core rule in a household band is refused as delivered, and unavailable as a fixture", () => {
  const one = [HEAD, row(1, "1")].join("\n");
  assert.throws(() => load(one), /no core rule/);
  assert.throws(() => load(HEAD + "\n"), /no core rule/);
  const l = load(one, { requireEveryBand: false });
  assert.deepEqual(
    secondLookCase(l, feats({ HH_size_n: v(5), children_i: v(1) })),
    { status: "unavailable", reason: "no_rules_for_band", needs: [] },
  );
  assert.deepEqual(
    secondLookCase(
      load(HEAD + "\n", { requireEveryBand: false }),
      feats({ HH_size_n: v(1) }),
    ),
    { status: "unavailable", reason: "no_rules_for_band", needs: [] },
  );
});

test("no roles active is an error, not a clean result", () => {
  assert.throws(
    () =>
      secondLookCase(load(full), feats({ HH_size_n: v(1), children_i: v(1) }), {
        roles: [],
      }),
    RuleListError,
  );
});

test("the bad household size cannot be sorted into a band", () => {
  for (const hh of [0, -1, 1.5, NaN, Infinity])
    assert.throws(() => strataOf(hh), RuleListError, String(hh));
  assert.deepEqual([1, 2, 3, 4, 30].map(strataOf), [
    "1",
    "2-3",
    "2-3",
    "4+",
    "4+",
  ]);
});

test("a rule with an unknown input and no false condition makes the case unavailable and names the input; a false condition settles it", () => {
  const l = load(
    [
      HEAD,
      row(1, "1", "children_i >= 1 & married >= 1"),
      row(2, "2-3"),
      row(3, "4+"),
    ].join("\n"),
  );
  const base = { HH_size_n: v(1) };
  assert.deepEqual(secondLookCase(l, feats({ ...base, children_i: v(1) })), {
    status: "unavailable",
    reason: "rule_inputs_unavailable",
    needs: ["x.married"],
  });
  assert.deepEqual(secondLookCase(l, feats({ ...base, children_i: v(0) })), {
    status: "not_flagged",
  });
  assert.deepEqual(
    secondLookCase(l, feats({ ...base, children_i: v(1), married: v(1) })),
    { status: "flagged", firedRanks: [1], topRank: 1 },
  );
});

test("an unknown with an empty needs list still reads as unavailable", () => {
  const l = load(full);
  const f = feats({ HH_size_n: v(1), children_i: { ok: false, needs: [] } });
  assert.equal(secondLookCase(l, f).status, "unavailable");
});

/** Steps per whole unit of a threshold as the list writes it: 580 steps by 1 (1), 0.932 by 0.001 (1000). */
const scaleOf = (t: number) => {
  const s = String(t);
  assert.doesNotMatch(s, /e/i, `threshold ${s} is written plainly`);
  return 10 ** (s.split(".")[1]?.length ?? 0);
};
/** t moved by n steps, counted in whole steps so 0.999 and one step is 1, not 0.9999999999999999. */
const shift = (t: number, scale: number, n: number) =>
  (Math.round(t * scale) + n) / scale;
/** Which side of a threshold each operator puts a value on, from the operator's definition: below, at, above. */
const SIDE: Record<Op, [boolean, boolean, boolean]> = {
  "<": [true, false, false],
  "<=": [true, true, false],
  ">": [false, false, true],
  ">=": [false, true, true],
};
const holds = (c: Condition, x: number) => {
  const [below, at, above] = SIDE[c.op];
  return x < c.value ? below : x === c.value ? at : above;
};

/** A value for one feature that meets every condition the rule puts on it, tried at each bound and one step inside it. */
function inside(conds: Condition[]): number | undefined {
  const scale = Math.max(...conds.map((c) => scaleOf(c.value)));
  const tries = conds.flatMap((c) => [
    c.value,
    shift(c.value, scale, 1),
    shift(c.value, scale, -1),
  ]);
  return tries.find((x) => conds.every((c) => holds(c, x)));
}

test("every split threshold in the delivered lists puts one step below, the threshold and one step above on the side its operator defines", () => {
  let checked = 0;
  for (const file of deliveredListNames(DIR))
    for (const rule of loadDeliveredList(DIR, file).rules) {
      const byFeature = new Map<string, Condition[]>();
      for (const c of rule.conditions)
        byFeature.set(c.feature, [...(byFeature.get(c.feature) ?? []), c]);
      // Every other input meets its conditions, so the rule's result turns on the feature under test.
      const met: Record<string, { ok: true; value: number }> = {};
      for (const [f, conds] of byFeature) {
        const x = inside(conds);
        assert.notEqual(
          x,
          undefined,
          `${file} rank ${rule.rank}: ${f} can be met`,
        );
        met[f] = v(x!);
      }
      for (const c of rule.conditions) {
        const scale = scaleOf(c.value);
        const same = byFeature.get(c.feature)!;
        for (const n of [-1, 0, 1]) {
          const x = shift(c.value, scale, n);
          const want = holds(c, x) && same.every((o) => holds(o, x));
          assert.equal(
            ruleResult(rule, feats({ ...met, [c.feature]: v(x) })),
            want,
            `${file} rank ${rule.rank}: ${c.feature} ${c.op} ${c.value} at ${x}`,
          );
          checked++;
        }
      }
    }
  // 4 lists, each with at least one rule of at least one condition, 3 points each.
  assert.ok(checked >= 4 * 3, `${checked} points checked`);
});

test("hostile feature names in a list are refused, not looked up", () => {
  for (const name of ["__proto__", "constructor", "toString", "hasOwnProperty"])
    assert.throws(() => parseRule(`${name} >= 1`), /unknown feature/);
});
