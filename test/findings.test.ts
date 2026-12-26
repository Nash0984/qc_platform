// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests finding validation, the 7 CFR 275.12(d)(2) variance exclusions run on their rule records (REV-06, 07, 10, 12 to 21) with expected results taken from the regulation, Handbook 310 s.753.2 and the stored OBBB memos, and the FNS-380-1 code tables; expected code lists are transcribed from the Handbook text, not from codes.json. The item 7 disposition codes are read from the stored FNS-380-1 instructions, and the FNS-245 item N codes from the stored Handbook 310 Appendix D, and both are checked against the code files and the database CHECK list.
 * @module findings.test
 * @see 7 CFR 275.12(d)(2); Handbook 310 s.750 to 757; Handbook 310 Appendix C, items 12-19, pp. C-9 to C-23; Handbook 310 s.1231 (Item 8); FNS-380-1 item 7 (settings/sources/fns-380-1-with-instructions.txt); FNS-245 item N (settings/sources/fns-245-with-instructions.txt); 7 CFR 275.13(e)
 * @remarks
 * Data handled: synthetic test data only (invented findings).
 * Access: none - pure computation.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EXCLUSION_LABELS,
  EXCLUSIONS,
  findingProblems,
  agencyOrClient,
  type Finding,
} from "../server/domain/findings.js";
import { QcRules } from "../server/domain/qc_rules.js";
import { ruleSetFromSourceFiles } from "../server/rules/load.js";
import { RuleSet } from "../server/rules/ruleset.js";
import {
  EXCLUDED_CAUSE,
  ELEMS,
  ELNAT,
  ELNAME,
  NAT,
  CAUSE,
  CLIENT_C,
  AGENCY_C,
  DISC,
  OCC,
  FIND,
  DISP,
  DISP_CODES,
  DISP_COMPLETE,
  DISP_INCOMPLETE,
  DISP_WORDS,
  NEGATIVE_DISP,
  NEGATIVE_DISP_WORDS,
  dispositionCodes,
} from "../server/domain/codes.js";
import type { Variance } from "../server/domain/calc.js";
import { ANY_NAT } from "./support.js";
import {
  allowedNatures,
  chosenNature,
  itemsInWords,
  itemsToChoose,
} from "../portal/pages/finding_form.js";

const OK: Finding = {
  elem: 311,
  nature: 41,
  cause: 2,
  finding: 2,
  amount: 100,
  discovery: 4,
  verified: 4,
  occurrence: 2,
};
const fp = (o: Partial<Finding>, V: Variance | null = null) =>
  findingProblems([{ ...OK, ...o }], V, ANY_NAT);
const V = (over: boolean, item8: 1 | 2 | 3 | 4): Variance =>
  ({ over, item8, amt: 100, code: item8, diff: 0 }) as unknown as Variance;

describe("findingProblems: valid input", () => {
  test("a fully valid finding with no variance gives no problems", () =>
    assert.deepEqual(fp({}), []));
  test("an empty list gives no problems", () =>
    assert.deepEqual(findingProblems([], null, ANY_NAT), []));
  test("a valid finding matching the computed Item 8 gives no problems", () =>
    assert.deepEqual(fp({ finding: 2 }, V(true, 2)), []));
  test("every Handbook-listed (element, nature) pair for the elements in the Handbook appendix validates", () => {
    for (const [e, natures] of Object.entries(ELNAT))
      for (const n of natures)
        assert.deepEqual(fp({ elem: +e, nature: n }), [], `${e}/${n}`);
  });
});

describe("findingProblems: every message path", () => {
  test("unknown element", () =>
    assert.deepEqual(fp({ elem: 999 }), ["Finding 1: unknown element 999"]));
  test("unknown nature code", () =>
    assert.deepEqual(fp({ nature: 555 }), [
      "Finding 1: unknown nature code 555",
    ]));
  test("nature not allowed for the element: 52 (deduction) on 311 (wages)", () =>
    assert.deepEqual(fp({ nature: 52 }), [
      "Finding 1: nature 52 is not valid for element 311",
    ]));
  test("unknown cause code (5, 6, 9, 11, 13 and 22 are not Handbook causes)", () => {
    for (const c of [0, 5, 6, 9, 11, 13, 22, 100])
      assert.deepEqual(fp({ cause: c }), [
        `Finding 1: unknown cause code ${c}`,
      ]);
  });
  test("finding must be 2, 3 or 4: 0, 1 and 5 are rejected", () => {
    for (const f of [0, 1, 5])
      assert.deepEqual(fp({ finding: f as never }), [
        "Finding 1: finding must be 2, 3 or 4",
      ]);
  });
  test("unknown discovery code (0 and 10)", () => {
    for (const d of [0, 10])
      assert.deepEqual(fp({ discovery: d }), [
        "Finding 1: unknown discovery code",
      ]);
  });
  test("unknown verified code (0 and 10)", () => {
    for (const d of [0, 10])
      assert.deepEqual(fp({ verified: d }), [
        "Finding 1: unknown verified code",
      ]);
  });
  test("unknown occurrence code (0, 4, 5 and 8; only 1, 2, 3 and 9 exist)", () => {
    for (const o of [0, 4, 5, 8])
      assert.deepEqual(fp({ occurrence: o }), [
        "Finding 1: unknown occurrence code",
      ]);
  });
  test("finding differing from a computed Item 8 that is over the threshold names both codes", () =>
    assert.deepEqual(fp({ finding: 3 }, V(true, 2)), [
      "Finding 1: finding 3 differs from the computed Item 8 result 2 (2 Overissuance)",
    ]));
  test("Item 8 4 (ineligible) with finding 2 is flagged with the code 4 label", () =>
    assert.deepEqual(fp({ finding: 2 }, V(true, 4)), [
      "Finding 1: finding 2 differs from the computed Item 8 result 4 (4 Ineligible)",
    ]));
  test("no Item 8 comparison when the variance is not over the threshold, or when no variance is supplied", () => {
    assert.deepEqual(fp({ finding: 3 }, V(false, 1)), []);
    assert.deepEqual(fp({ finding: 3 }, null), []);
  });
  test("several problems on one finding are reported in field order", () =>
    assert.deepEqual(
      fp({
        elem: 999,
        nature: 555,
        cause: 5,
        finding: 1 as never,
        discovery: 0,
        verified: 0,
        occurrence: 0,
      }),
      [
        "Finding 1: unknown element 999",
        "Finding 1: unknown nature code 555",
        "Finding 1: unknown cause code 5",
        "Finding 1: finding must be 2, 3 or 4",
        "Finding 1: unknown discovery code",
        "Finding 1: unknown verified code",
        "Finding 1: unknown occurrence code",
      ],
    ));
  test("findings are numbered from 1 in list order", () => {
    const out = findingProblems(
      [OK, { ...OK, cause: 5 }, { ...OK, occurrence: 0 }],
      null,
      ANY_NAT,
    );
    assert.deepEqual(out, [
      "Finding 2: unknown cause code 5",
      "Finding 3: unknown occurrence code",
    ]);
  });
  test("non-numeric and NaN codes are rejected as unknown", () => {
    assert.deepEqual(fp({ elem: NaN }), ["Finding 1: unknown element NaN"]);
    assert.deepEqual(fp({ cause: "abc" as never }), [
      "Finding 1: unknown cause code abc",
    ]);
  });
  test("the amount and note fields are not validated here (only the code fields are)", () => {
    assert.deepEqual(fp({ amount: -5 }), []);
    assert.deepEqual(fp({ amount: NaN }), []);
  });
});

describe("findingProblems: defects against Handbook 310", () => {
  // Handbook App. C item 13 (p. C-9): "These nature codes may be used in any element: 97 Not required to be reported ... below the error
  // threshold; 98 Transcription or computation errors; 99 Other."
  test("nature 98 and 99 are accepted on any element (Handbook item 13), e.g. 311 wages", () => {
    assert.deepEqual(fp({ elem: 311, nature: 98 }), []);
    assert.deepEqual(fp({ elem: 311, nature: 99 }), []);
  });
  test("nature 97 (below error threshold) is accepted on any element (Handbook item 13), e.g. 365 medical", () => {
    assert.deepEqual(fp({ elem: 365, nature: 97 }), []);
  });
  // Handbook item 15: Error Finding is per variance ("impact of individual variances"); with more than one variance the individual
  // codes can differ from Item 8. Here Item 8 is 2 overall, a second variance is an underissuance (3).
  test("multiple variances may carry different per-variance finding codes (Handbook item 15); only a lone variance must equal Item 8", () => {
    const out = findingProblems(
      [
        { ...OK, finding: 2 },
        { ...OK, elem: 365, nature: 52, finding: 3 },
      ],
      V(true, 2),
      ANY_NAT,
    );
    assert.deepEqual(out, []);
  });
  // codes.json is an ordinary object, so inherited property names resolve truthy. The API (zod) only passes integers, so this is not
  // reachable over HTTP, but findingProblems() is exported and its contract is to reject non-codes.
  test("inherited property names are not accepted as codes", () => {
    for (const k of [
      "constructor",
      "toString",
      "__proto__",
      "hasOwnProperty",
    ]) {
      assert.deepEqual(
        fp({ elem: k as never }),
        [`Finding 1: unknown element ${k}`],
        `elem ${k}`,
      );
      assert.deepEqual(
        fp({ cause: k as never }),
        [`Finding 1: unknown cause code ${k}`],
        `cause ${k}`,
      );
    }
  });
});

describe("characterization of gaps and table choices", () => {
  // Elements 214, 362, 540, 542 are flagged "(proposed)" in codes.json and are not in the Handbook Appendix C element/nature list
  // for FNS-380-1, so nothing says which natures apply. findingProblems skips the nature/element check when ELNAT has no entry.
  test("CHARACTERIZATION (unverified rule): elements with no nature list (214, 362, 540, 542) accept any known nature code", () => {
    for (const e of [214, 362, 540, 542]) {
      assert.equal(ELNAT[String(e)], undefined);
      assert.deepEqual(fp({ elem: e, nature: 41 }), [], String(e));
    }
  });
  // The Verified table (item 18) has its own wording (e.g. 3 = from information provided by recipient) but the same keys 1-9 as Discovery.
  test("CHARACTERIZATION (unverified rule): verified codes are validated against the discovery table (same keys 1-9, different Handbook labels)", () => {
    for (let c = 1; c <= 9; c++) assert.deepEqual(fp({ verified: c }), []);
  });
  test("agencyOrClient: client causes 1-4, agency causes 10-21 and 99, others (7 collateral, 8 federal match)", () => {
    for (const c of [1, 2, 3, 4]) assert.equal(agencyOrClient(c), "client");
    for (const c of [10, 12, 14, 15, 16, 17, 18, 19, 20, 21, 99])
      assert.equal(agencyOrClient(c), "agency");
    for (const c of [7, 8, 0, 5, 50]) assert.equal(agencyOrClient(c), "other");
  });
});

describe("code tables", () => {
  const keys = (o: object) =>
    Object.keys(o)
      .map(Number)
      .sort((a, b) => a - b);
  test("cause codes are exactly the Handbook item 14 list", () =>
    assert.deepEqual(
      keys(CAUSE),
      [1, 2, 3, 4, 7, 8, 10, 12, 14, 15, 16, 17, 18, 19, 20, 21, 99],
    ));
  test("discovery codes are exactly 1-9", () =>
    assert.deepEqual(keys(DISC), [1, 2, 3, 4, 5, 6, 7, 8, 9]));
  test("occurrence codes are exactly 1, 2, 3, 9", () =>
    assert.deepEqual(keys(OCC), [1, 2, 3, 9]));
  test("Item 8 finding codes are exactly 1-4 and labelled", () => {
    assert.deepEqual(keys(FIND), [1, 2, 3, 4]);
    assert.deepEqual(Object.values(FIND), [
      "1 Amount correct",
      "2 Overissuance",
      "3 Underissuance",
      "4 Ineligible",
    ]);
  });
  test("client cause codes are 1-4 and agency cause codes are the Handbook agency causes; the sets are disjoint and within CAUSE", () => {
    assert.deepEqual(
      [...CLIENT_C].sort((a, b) => a - b),
      [1, 2, 3, 4],
    );
    assert.deepEqual(
      [...AGENCY_C].sort((a, b) => a - b),
      [10, 12, 14, 15, 16, 17, 18, 19, 20, 21, 99],
    );
    for (const c of [...CLIENT_C, ...AGENCY_C])
      assert.ok(CAUSE[String(c)], `cause ${c}`);
    assert.equal(CLIENT_C.filter((c) => AGENCY_C.includes(c)).length, 0);
  });
  test("no duplicate element numbers across all groups, and no empty group", () => {
    const all: number[] = [];
    for (const [name, els] of ELEMS) {
      assert.ok(els.length > 0, name);
      for (const [n] of els) all.push(n);
    }
    assert.equal(new Set(all).size, all.length);
    assert.equal(Object.keys(ELNAME).length, all.length);
  });
  test("no duplicate group names; every element has a non-empty name and an integer number", () => {
    assert.equal(new Set(ELEMS.map((g) => g[0])).size, ELEMS.length);
    for (const g of ELEMS)
      for (const [n, name] of g[1]) {
        assert.ok(Number.isInteger(n) && n >= 100 && n < 900);
        assert.ok(name.trim().length > 0);
      }
  });
  test("every ELNAT key is a known element and every nature in it is a known nature; no duplicate natures per element", () => {
    for (const [e, list] of Object.entries(ELNAT)) {
      assert.ok(ELNAME[e], `element ${e}`);
      assert.equal(new Set(list).size, list.length, `dups in ${e}`);
      for (const n of list) assert.ok(NAT[String(n)], `nature ${n} of ${e}`);
    }
  });
  test("every element except the four proposed ones has a nature list", () => {
    const missing = Object.keys(ELNAME)
      .filter((e) => !ELNAT[e])
      .map(Number)
      .sort((a, b) => a - b);
    assert.deepEqual(missing, [214, 362, 540, 542]);
  });
  // FNS-380-1 item 7, read from the stored form instructions, not from the code file.
  const item7 = () => {
    const text = readFileSync(
      new URL(
        "../settings/sources/fns-380-1-with-instructions.txt",
        import.meta.url,
      ),
      "utf8",
    );
    const at = text.indexOf(
      "7.    Disposition - Enter one of the following codes:",
    );
    assert.ok(at >= 0, "item 7 is in the stored instructions");
    const block = text.slice(at, text.indexOf("8.    Review Findings", at));
    return Object.fromEntries(
      [...block.matchAll(/^\s+(\d) - (.+?)\s*$/gm)].map((m) => [m[1], m[2]]),
    );
  };
  test("the item 7 disposition codes are the codes in the stored FNS-380-1 instructions", () => {
    assert.deepEqual(DISP, item7());
    assert.equal(DISP[DISP_COMPLETE], "Complete");
    assert.equal(DISP[DISP_INCOMPLETE], "Incomplete");
    assert.equal(
      DISP_WORDS,
      "1 Complete, 2 Not subject to review, 3 Incomplete or 4 Case deselected",
    );
  });
  test("the database accepts exactly the item 7 codes in cases.disposition", () => {
    const sql = readFileSync(
      new URL("../server/db/schema.sql", import.meta.url),
      "utf8",
    );
    const m = /^\s*disposition TEXT CHECK \(disposition IN \(([^)]*)\)\)/m.exec(
      sql,
    );
    assert.ok(m, "cases.disposition has a CHECK list");
    assert.deepEqual(
      m[1].split(",").map((x) => x.trim().replace(/'/g, "")),
      DISP_CODES,
    );
  });
  // FNS-245 item N, read from the stored Handbook 310 Appendix D instructions, not from the code file.
  const itemN = () => {
    const text = readFileSync(
      new URL(
        "../settings/sources/fns-245-with-instructions.txt",
        import.meta.url,
      ),
      "utf8",
    );
    const at = text.indexOf("ITEM N. Disposition of Review");
    assert.ok(at >= 0, "item N is in the stored instructions");
    const block = text.slice(at, text.indexOf("ITEM O.", at));
    return Object.fromEntries(
      [...block.matchAll(/^\s+(\d) [-\u2013] (.+?)\s*$/gm)].map((m) => [
        m[1],
        m[2].split(". ")[0].replace(/\.$/, ""),
      ]),
    );
  };
  test("the item N disposition codes for negative cases are the codes in the stored FNS-245 instructions", () => {
    assert.deepEqual(NEGATIVE_DISP, itemN());
    assert.equal(NEGATIVE_DISP[DISP_COMPLETE], "Review completed");
    assert.equal(
      NEGATIVE_DISP[DISP_INCOMPLETE],
      "Incomplete/Review Not Processed",
    );
    const sql = readFileSync(
      new URL("../server/db/schema.sql", import.meta.url),
      "utf8",
    );
    const m = /^\s*disposition TEXT CHECK \(disposition IN \(([^)]*)\)\)/m.exec(
      sql,
    );
    assert.ok(m, "cases.disposition has a CHECK list");
    assert.deepEqual(
      Object.keys(NEGATIVE_DISP),
      m[1].split(",").map((x) => x.trim().replace(/'/g, "")),
      "the database CHECK list holds the item N codes too",
    );
    assert.equal(dispositionCodes("Negative").words, NEGATIVE_DISP_WORDS);
    assert.equal(dispositionCodes("Active").words, DISP_WORDS);
  });
  test("every label is non-empty in every table", () => {
    for (const t of [NAT, CAUSE, DISC, OCC, FIND, DISP, NEGATIVE_DISP])
      for (const [k, v] of Object.entries(t)) assert.ok(v.trim().length > 0, k);
  });

  // Element requirements (Handbook App. C and ch. 11): 311 wages, 363 shelter, 364 SUA, 365 medical.
  test("required elements exist with Handbook names: 311 wages, 363 shelter, 364 SUA, 365 medical", () => {
    assert.equal(ELNAME["311"], "Wages and salaries");
    assert.equal(ELNAME["363"], "Shelter deduction");
    assert.equal(ELNAME["364"], "Standard utility allowance");
    assert.equal(ELNAME["365"], "Medical deductions");
  });
  test("the other income and deduction elements the calculator relies on exist: 321, 323, 361, 366, 371, 372", () => {
    for (const e of [321, 323, 361, 366, 371, 372])
      assert.ok(ELNAME[String(e)], String(e));
  });
  // FNS-380-1 items 12 and 13 list error elements from 111, so 110 cannot be reported. Handbook 310 s.811 is headed "Age - 110".
  // The FNS-380 worksheet (edition expired 2023-04-30) has a "110 AGE" line with result codes 1 to 3. The FY2024 SNAP QC Technical
  // Documentation (Mathematica, https://snapqcdata.net/sites/default/files/2026-08/FY-2024-Tech-Doc.pdf, read 2026-10-19) gives
  // ELEMENT1-9 the range 111 to 820.
  test("element 110 (Age) is not an error element: FNS-380-1 cannot carry it", () => {
    assert.equal(ELNAME["110"], undefined);
  });
  test("a finding on element 110 is refused as an unknown element", () =>
    assert.deepEqual(fp({ elem: 110, nature: 99 }), [
      "Finding 1: unknown element 110",
    ]));
  test("the element codes in codes.json are the element codes in the FNS-380-1 code file", () => {
    const schedule = JSON.parse(
      readFileSync(
        new URL("../settings/data/fns-380-1-codes.json", import.meta.url),
        "utf8",
      ),
    ) as { elements: Record<string, unknown> };
    const sorted = (xs: string[]) => [...xs].sort((a, b) => +a - +b);
    assert.deepEqual(
      sorted(Object.keys(ELNAME)),
      sorted(Object.keys(schedule.elements)),
    );
  });

  // Handbook nature lists for the elements the calculator touches (Appendix C pp. C-13 to C-19).
  test("nature lists for 311, 361, 363, 364, 365, 366, 520 match Handbook Appendix C exactly", () => {
    assert.deepEqual(
      ELNAT["311"],
      [32, 35, 36, 38, 39, 40, 41, 42, 43, 44, 46, 123],
    );
    assert.deepEqual(ELNAT["361"], [52, 53, 65]);
    assert.deepEqual(ELNAT["363"], [52, 53, 64, 123]);
    assert.deepEqual(ELNAT["364"], [52, 53, 54, 64, 123]);
    assert.deepEqual(ELNAT["365"], [52, 53]);
    assert.deepEqual(ELNAT["366"], [52, 53]);
    assert.deepEqual(ELNAT["520"], [75, 79, 80]);
  });
  test('the "any element" natures 97, 98, 99 exist in the nature table', () => {
    for (const n of [97, 98, 99]) assert.ok(NAT[String(n)], String(n));
  });
  // Handbook item 13 names 301-309 specifically (301 retrospective budgeting ... 309 transitional benefits); codes.json uses a generic label.
  test("CHARACTERIZATION (unverified rule): reporting-system natures 301-309 carry a generic label rather than the Handbook names", () => {
    assert.equal(
      NAT["301"],
      "Household improperly participating under reporting system 301",
    );
  });
});

describe("the Add a finding form: nothing starts chosen and every item is required", () => {
  const byElement = Object.fromEntries(
    Object.entries(ELNAT).map(([k, v]) => [k, [...v]]),
  );
  const natures = Object.fromEntries(
    Object.entries(NAT).map(([k, v]) => [k, String(v)]),
  );
  test("a new form still needs items 12, 13, 14, 17, 18 and 19", () =>
    assert.deepEqual(itemsToChoose({}, undefined), [12, 13, 14, 17, 18, 19]));
  test("the items already chosen are not asked for again", () =>
    assert.deepEqual(
      itemsToChoose({ elem: 311, cause: 2, occurrence: 2 }, undefined),
      [13, 17, 18],
    ));
  test("with every item chosen the finding can be saved", () => {
    const allowed = allowedNatures(byElement, natures, 311);
    const nature = chosenNature(allowed, 41);
    assert.equal(nature, 41);
    assert.deepEqual(
      itemsToChoose(
        { elem: 311, cause: 2, discovery: 4, verified: 4, occurrence: 2 },
        nature,
      ),
      [],
    );
  });
  test("changing the element clears a nature that element does not allow", () => {
    assert.ok(ELNAT[311].includes(41));
    assert.ok(!ELNAT[361].includes(41));
    assert.equal(chosenNature(allowedNatures(byElement, natures, 311), 41), 41);
    assert.equal(
      chosenNature(allowedNatures(byElement, natures, 361), 41),
      undefined,
    );
  });
  test("before an element is chosen every nature is listed", () =>
    assert.deepEqual(
      allowedNatures(byElement, natures, undefined),
      Object.keys(natures),
    ));
  test("the missing items read as plain words", () => {
    assert.equal(itemsInWords([14]), "item 14");
    assert.equal(itemsInWords([13, 17]), "items 13 and 17");
    assert.equal(itemsInWords([12, 13, 19]), "items 12, 13 and 19");
  });
});

describe("7 CFR 275.12(d)(2) variance exclusions: each test record as the regulation states it", () => {
  const qc = new QcRules(ruleSetFromSourceFiles(), "US");
  // A sample month inside the OBBB window; every exclusion record is in force then.
  const MONTH = "2025-09";
  // A day after the memos of November 19, 2026, on which the QC decision is made.
  const DECIDED = "2026-12-26";
  const met = (
    rule: string,
    facts: Record<string, boolean | string>,
    early: { provision: string; date: string; noticeDate: string }[] = [],
  ) => {
    const r = qc.exclusionTest({ rule, facts }, MONTH, early, DECIDED);
    assert.equal(r.problem, undefined, r.problem ?? rule);
    return r.met;
  };
  const yes = (...ks: string[]) =>
    Object.fromEntries(ks.map((k) => [`v.${k}`, true]));

  test("every exclusion names a rule record in force, and asks for each yes-or-no fact its record reads", () => {
    for (const [rule, questions] of Object.entries(EXCLUSIONS)) {
      const r = ruleSetFromSourceFiles().resolve(rule, {
        rulesInForceOn: "2025-09-01",
        jurisdiction: "US",
      }).rule;
      const asked = new Set(questions.map((q) => q.fact));
      for (const i of r.inputs ?? [])
        if (
          i !== "fact:v.within_120_days_of_implementation_date" &&
          i !== "fact:v.occurred_before_state_implemented"
        )
          assert.ok(asked.has(i.slice(5)), `${rule} asks for ${i}`);
    }
    assert.equal(Object.keys(EXCLUSIONS).length, 13);
  });

  test("REV-12: (d)(2)(i) income excluded only with conclusive documentation that the source would not cooperate and no other source existed", () => {
    const R = "qc.variance_excl.unverifiable_income";
    const all = yes(
      "income_source_refused_verification",
      "no_other_verification_source",
      "conclusive_documentation_of_attempts",
    );
    assert.equal(met(R, all), true);
    // "If there is no conclusive documentation as explained above, then the reviewer shall not exclude any resulting variance".
    assert.equal(
      met(R, { ...all, "v.conclusive_documentation_of_attempts": false }),
      false,
    );
    assert.equal(
      met(R, { ...all, "v.no_other_verification_source": false }),
      false,
    );
  });

  test("REV-13: (d)(2)(ii) expedited postponed verification is excluded in the first month, and in the second only when the household applied after the 15th (Handbook 310 s.753.2)", () => {
    const R = "qc.variance_excl.expedited_postponed_verification";
    const first = yes("expedited_first_month", "from_postponed_verification");
    assert.equal(met(R, first), true);
    // "if a case ... contains a variance as a result of a residency deficiency ... the variance shall be included".
    assert.equal(
      met(R, {
        ...first,
        "v.is_residency_or_boi_or_identity_or_expedited_income_error": true,
      }),
      false,
    );
    const second = yes("expedited_second_month", "from_postponed_verification");
    assert.equal(met(R, second), false, "second month, applied by the 15th");
    assert.equal(met(R, { ...second, "v.applied_after_15th": true }), true);
    assert.equal(
      met(R, yes("expedited_first_month")),
      false,
      "a variance not from the postponed proof",
    );
  });

  test("REV-14: (d)(2)(iii) a change after certification is excluded only when it was neither reported nor required to be reported", () => {
    const R = "qc.variance_excl.unreported_not_required";
    const base = yes("change_after_certification");
    assert.equal(met(R, base), true);
    // "If, however, a change in any element is reported, and the State agency fails to act ... included".
    assert.equal(met(R, { ...base, "v.was_reported": true }), false);
    assert.equal(
      met(R, { ...base, "v.required_to_be_reported_by_review_date": true }),
      false,
    );
  });

  test("REV-15: (d)(2)(iv) a questionable expense left out is excluded unless proof came later and benefits were not redone", () => {
    const R = "qc.variance_excl.questionable_expense_not_provided_for";
    const base = yes("deduction_not_provided_for_questionable_expense");
    assert.equal(met(R, base), true);
    assert.equal(
      met(R, {
        ...base,
        "v.verification_later_provided_state_did_not_redetermine": true,
      }),
      false,
    );
  });

  test("REV-16: (d)(2)(v) Federal source facts are excluded only when the agency processed them correctly and on time", () => {
    const R = "qc.variance_excl.federal_source_info";
    const all = yes(
      "info_from_appropriate_federal_source",
      "correctly_processed_timely",
    );
    assert.equal(met(R, all), true);
    assert.equal(
      met(R, { ...all, "v.correctly_processed_timely": false }),
      false,
    );
  });

  test("REV-17 and REV-18: (d)(2)(vi)(A) and (B) SAVE variances are excluded only with proper use and the items the agency must supply", () => {
    const A = "qc.variance_excl.save_verification";
    const a = yes(
      "based_on_save_verification",
      "state_used_save_properly",
      "state_gave_name_status_and_verification_number_or_g845",
    );
    assert.equal(met(A, a), true);
    assert.equal(met(A, { ...a, "v.state_used_save_properly": false }), false);
    assert.equal(
      met(A, {
        ...a,
        "v.state_gave_name_status_and_verification_number_or_g845": false,
      }),
      false,
    );
    const B = "qc.variance_excl.save_wait";
    const b = yes(
      "waiting_for_ins_response",
      "state_used_save_properly",
      "state_gave_request_date_or_g845",
    );
    assert.equal(met(B, b), true);
    assert.equal(
      met(B, { ...b, "v.state_gave_request_date_or_g845": false }),
      false,
    );
  });

  test("REV-20: (d)(2)(viii) wrong written Federal policy is excluded only when the agency applied it correctly", () => {
    const R = "qc.variance_excl.incorrect_written_federal_policy";
    const all = yes(
      "from_incorrect_written_federal_policy",
      "state_applied_it_correctly",
    );
    assert.equal(met(R, all), true);
    assert.equal(
      met(R, { ...all, "v.state_applied_it_correctly": false }),
      false,
    );
  });

  test("REV-21: (d)(2)(ix) a child support deduction variance is excluded only when it comes from an unreported change after the last certification", () => {
    const R = "qc.variance_excl.child_support_unreported_change";
    const all = yes(
      "element_is_child_support_deduction",
      "from_unreported_change_after_certification",
    );
    assert.equal(met(R, all), true);
    assert.equal(
      met(R, { ...all, "v.from_unreported_change_after_certification": false }),
      false,
    );
    assert.equal(
      met(R, { ...all, "v.element_is_child_support_deduction": false }),
      false,
    );
  });

  test("REV-12, 14 to 18, 20 and 21: every part of each test record is needed; making any one part fail leaves the variance in the error", () => {
    // [record, facts that must be yes, facts that must be no] as the regulation states each test.
    const parts: [string, string[], string[]][] = [
      [
        "qc.variance_excl.unverifiable_income",
        [
          "income_source_refused_verification",
          "no_other_verification_source",
          "conclusive_documentation_of_attempts",
        ],
        [],
      ],
      [
        "qc.variance_excl.unreported_not_required",
        ["change_after_certification"],
        ["was_reported", "required_to_be_reported_by_review_date"],
      ],
      [
        "qc.variance_excl.questionable_expense_not_provided_for",
        ["deduction_not_provided_for_questionable_expense"],
        ["verification_later_provided_state_did_not_redetermine"],
      ],
      [
        "qc.variance_excl.federal_source_info",
        ["info_from_appropriate_federal_source", "correctly_processed_timely"],
        [],
      ],
      [
        "qc.variance_excl.save_verification",
        [
          "based_on_save_verification",
          "state_used_save_properly",
          "state_gave_name_status_and_verification_number_or_g845",
        ],
        [],
      ],
      [
        "qc.variance_excl.save_wait",
        [
          "waiting_for_ins_response",
          "state_used_save_properly",
          "state_gave_request_date_or_g845",
        ],
        [],
      ],
      [
        "qc.variance_excl.incorrect_written_federal_policy",
        ["from_incorrect_written_federal_policy", "state_applied_it_correctly"],
        [],
      ],
      [
        "qc.variance_excl.child_support_unreported_change",
        [
          "element_is_child_support_deduction",
          "from_unreported_change_after_certification",
        ],
        [],
      ],
    ];
    for (const [R, must, mustNot] of parts) {
      const all = yes(...must);
      assert.equal(met(R, all), true, R);
      for (const k of must)
        assert.equal(
          met(R, { ...all, [`v.${k}`]: false }),
          false,
          `${R}: ${k} no`,
        );
      for (const k of mustNot)
        assert.equal(
          met(R, { ...all, [`v.${k}`]: true }),
          false,
          `${R}: ${k} yes`,
        );
      // Every question the record asks is one of the parts above.
      assert.deepEqual(
        EXCLUSIONS[R].map((q) => q.fact).sort(),
        [...must, ...mustNot].map((k) => `v.${k}`).sort(),
        R,
      );
    }
  });

  const R7 = "qc.variance_excl.new_provision_120_days";
  const vii = (
    action: string,
    stateImplemented = "2025-07-04",
    extra: Record<string, string> = {},
  ) => ({
    "v.from_new_provision": true,
    "v.required_implementation_date": "2025-07-04",
    "v.state_implemented_date": stateImplemented,
    "v.action_date": action,
    ...extra,
  });

  test("REV-10 and REV-19: (d)(2)(vii) the window starts on the required date and ends on the 120th day after it, read from the day count record", () => {
    // 120 days from 2025-07-04 is 2025-11-01.
    assert.equal(met(R7, vii("2025-07-04")), true);
    assert.equal(met(R7, vii("2025-11-01")), true, "the 120th day");
    assert.equal(met(R7, vii("2025-11-02")), false);
    assert.equal(met(R7, vii("2025-07-03")), false, "before the window");
    assert.equal(
      met(R7, { ...vii("2025-08-01"), "v.from_new_provision": false }),
      false,
    );
    // The day count comes from qc.variance_exclusion.new_provision_days: a record of 90 days ends the window on 2025-10-02.
    const shorter = new QcRules(
      new RuleSet(
        ruleSetFromSourceFiles()
          .all()
          .map((r) =>
            r.id === "qc.variance_exclusion.new_provision_days"
              ? { ...r, value: 90 }
              : r,
          ),
      ),
      "US",
    );
    const at = (action: string) =>
      shorter.exclusionTest(
        { rule: R7, facts: vii(action) },
        MONTH,
        [],
        DECIDED,
      ).met;
    assert.equal(at("2025-10-02"), true);
    assert.equal(at("2025-10-03"), false);
  });

  test("REV-19: (vii)(B) to (E) a late State gets only the time left, a State after the window gets none, nothing before it put the change in effect is excluded, and the exclusion ends once the case is recertified or acted on for another reason", () => {
    assert.equal(met(R7, vii("2025-07-20", "2025-08-01")), false, "(B)");
    assert.equal(met(R7, vii("2025-08-15", "2025-08-01")), true);
    assert.equal(met(R7, vii("2025-11-01", "2025-08-01")), true);
    assert.equal(met(R7, vii("2025-11-02", "2025-08-01")), false, "(D)");
    assert.equal(met(R7, vii("2025-11-03", "2025-11-02")), false, "(C)");
    // "until the case is required to be recertified or acted upon for some other reason".
    assert.equal(
      met(R7, {
        ...vii("2025-08-15"),
        "v.recertified_or_acted_on_since": true,
      }),
      false,
      "recertified or acted on since",
    );
    assert.equal(
      met(R7, {
        ...vii("2025-08-15"),
        "v.recertified_or_acted_on_since": false,
      }),
      true,
    );
  });

  test("REV-10 and REV-19: (vii)(A) an early start counts only with the agency setting that records written notice to the Regional Office before it", () => {
    const early = [
      {
        provision: "89 FR 12345",
        date: "2025-06-01",
        noticeDate: "2025-05-15",
      },
    ];
    const f = (action: string, provision = "89 FR 12345") =>
      vii(action, "2025-06-01", { "v.provision": provision });
    assert.equal(met(R7, f("2025-06-10"), early), true);
    // "end on the 120th day that follows" the early date.
    assert.equal(met(R7, f("2025-09-29"), early), true);
    assert.equal(met(R7, f("2025-09-30"), early), false);
    // "Absent such notification, the exclusionary period will commence with the required implementation date."
    assert.equal(met(R7, f("2025-06-10"), []), false);
    assert.equal(met(R7, f("2025-06-10", "another change"), early), false);
    assert.equal(met(R7, f("2025-11-01"), []), true);
  });

  test("REV-06 and REV-07: the OBBB work rule, noncitizen and energy assistance exclusions end on April 2, 2027, as the memos of November 19, 2026 say", () => {
    const memo = (name: string) =>
      readFileSync(
        new URL(`../settings/sources/${name}`, import.meta.url),
        "utf8",
      );
    for (const name of [
      "abawd-exceptions",
      "alien-eligibility",
      "energy-assistance",
    ])
      assert.match(
        memo(`fna-snap-obbb-${name}-memo-2026-11-19.txt`),
        /SNAP households until the exclusionary period end date on April 2, 2027\./,
      );
    for (const R of [
      "snap.qc.obbb_abawd_misapplication_exclusion_end",
      "snap.qc.obbb_alien_misapplication_exclusion_end",
      "snap.qc.obbb_sua_misapplication_exclusion_end",
    ]) {
      // The day the agency put the change in effect is not asked.
      const f = (action: string) => ({
        "v.from_new_provision": true,
        "v.action_date": action,
      });
      assert.equal(met(R, f("2025-07-04")), true, R);
      assert.equal(met(R, f("2027-04-02")), true, R);
      assert.equal(met(R, f("2027-04-03")), false, R);
      assert.equal(met(R, f("2025-07-03")), false, R);
      assert.equal(
        met(R, {
          ...f("2025-08-15"),
          "v.recertified_or_acted_on_since": true,
        }),
        false,
        R,
      );
      // An early start on record changes nothing: the window starts with the law.
      assert.equal(
        qc.exclusionTest(
          { rule: R, facts: { ...f("2025-06-10"), "v.provision": R } },
          MONTH,
          [{ provision: R, date: "2025-06-01", noticeDate: "2025-05-01" }],
          DECIDED,
        ).met,
        false,
        R,
      );
    }
  });

  test("REV-06: an older sample month uses the end date in force on the day of the QC decision", () => {
    for (const R of [
      "snap.qc.obbb_abawd_misapplication_exclusion_end",
      "snap.qc.obbb_alien_misapplication_exclusion_end",
    ]) {
      const facts = {
        "v.from_new_provision": true,
        "v.action_date": "2026-03-15",
      };
      const on = (day: string) =>
        qc.exclusionTest({ rule: R, facts }, "2025-09", [], day);
      assert.deepEqual(on("2026-11-19").window, {
        start: "2025-07-04",
        end: "2027-04-02",
      });
      assert.equal(on("2026-11-19").met, true, R);
      assert.deepEqual(on("2026-11-18").window, {
        start: "2025-07-04",
        end: "2025-11-01",
      });
      assert.equal(on("2026-11-18").met, false, R);
    }
  });

  test("a missing or badly written date, a day that does not exist, or an unknown exclusion, says what to fix", () => {
    const r = qc.exclusionTest(
      {
        rule: R7,
        facts: { ...vii("2025-08-01"), "v.action_date": "08/01/2025" },
      },
      MONTH,
      [],
      DECIDED,
    );
    assert.equal(r.met, false);
    assert.match(
      r.problem ?? "",
      /^Enter the date as year-month-day for "Date of the action/,
    );
    // A day that does not exist is refused, even though Date.parse accepts it.
    for (const bad of ["2025-02-30", "2025-04-31", "2025-13-01"])
      assert.match(
        qc.exclusionTest(
          { rule: R7, facts: { ...vii("2025-08-01"), "v.action_date": bad } },
          MONTH,
          [],
          DECIDED,
        ).problem ?? "",
        /^Enter the date as year-month-day/,
        bad,
      );
    assert.match(
      qc.exclusionTest({ rule: "qc.other", facts: {} }, MONTH, [], DECIDED)
        .problem ?? "",
      /not one of the variance exclusions in 7 CFR 275\.12\(d\)\(2\)/,
    );
  });

  test("an exclusion whose record is not in force for the sample month says what to do and does not throw", () => {
    // The OBBB records start on 2025-07-04, so a June 2025 sample month has none.
    assert.equal(
      qc.exclusionTest(
        { rule: "snap.qc.obbb_abawd_misapplication_exclusion_end", facts: {} },
        "2025-06",
        [],
        DECIDED,
      ).problem,
      "The rule for this exclusion is not in force for sample month 2025-06. Choose another exclusion, or remove it",
    );
  });

  test('only the exclusion record not in force reads as "not in force": a missing day-count record or an unknown jurisdiction is a rule error that names the fix', () => {
    const noDays = new QcRules(
      new RuleSet(
        ruleSetFromSourceFiles()
          .all()
          .filter((r) => r.id !== "qc.variance_exclusion.new_provision_days"),
      ),
      "US",
    );
    assert.throws(
      () =>
        noDays.exclusionTest(
          { rule: R7, facts: vii("2025-08-01") },
          MONTH,
          [],
          DECIDED,
        ),
      (e: { code?: string; message?: string }) =>
        e.code === "no_parameters" &&
        (e.message ?? "").includes("qc.variance_exclusion.new_provision_days"),
    );
    assert.throws(
      () =>
        new QcRules(ruleSetFromSourceFiles(), "ZZ").exclusionTest(
          { rule: "qc.variance_excl.federal_source_info", facts: {} },
          MONTH,
          [],
          DECIDED,
        ),
      (e: { code?: string }) => e.code === "invalid",
    );
  });

  test("the early-start setting entry and the window used are returned with the rules the test ran", () => {
    const early = [
      {
        provision: "89 FR 12345",
        date: "2025-06-01",
        noticeDate: "2025-05-15",
      },
    ];
    // Spaces at the ends and letter case do not change which entry applies.
    const r = qc.exclusionTest(
      {
        rule: R7,
        facts: vii("2025-06-10", "2025-06-01", {
          "v.provision": " 89 fr 12345 ",
        }),
      },
      MONTH,
      early,
      DECIDED,
    );
    assert.equal(r.met, true);
    assert.deepEqual(r.window, { start: "2025-06-01", end: "2025-09-29" });
    assert.deepEqual(r.earlyImplementation, early[0]);
    assert.ok(r.trace?.some((t) => t.id === R7 && t.value === true));
    const plain = qc.exclusionTest(
      { rule: R7, facts: vii("2025-08-01") },
      MONTH,
      early,
      DECIDED,
    );
    assert.equal(plain.earlyImplementation, null);
  });

  test("the exclusion list gives each a plain name, offers the early-start provisions on the new-rule question, and drops only a record not in force", () => {
    const early = [
      {
        provision: "89 FR 12345",
        date: "2025-06-01",
        noticeDate: "2025-05-15",
      },
    ];
    const list = qc.exclusionList("2025-09-01", early);
    assert.deepEqual(
      list.map((x) => x.rule),
      Object.keys(EXCLUSIONS),
    );
    for (const x of list) {
      assert.equal(x.label, EXCLUSION_LABELS[x.rule]);
      assert.ok(x.label.length > 0 && x.label.split(" ").length <= 25, x.rule);
      assert.doesNotMatch(
        x.label,
        /\bOBBB\b|\(INS\)|\balien\b(?! Verification)/i,
        x.rule,
      );
    }
    assert.deepEqual(
      list
        .find((x) => x.rule === R7)!
        .questions.find((q) => q.fact === "v.provision")?.options,
      ["89 FR 12345"],
    );
    // The OBBB records start on 2025-07-04: on 2025-06-01 those three drop out and the rest still list.
    const june = qc.exclusionList("2025-06-01", []);
    assert.equal(june.length, Object.keys(EXCLUSIONS).length - 3);
    assert.ok(
      !june.some((x) => x.rule.startsWith("snap.qc.obbb_")),
      "the OBBB exclusions are left out",
    );
  });

  test("the cause left out of the error is read from the code list and matches the stored FNS-380-1 Item 14 text", () => {
    const fns380 = readFileSync(
      new URL(
        "../settings/sources/fns-380-1-with-instructions.txt",
        import.meta.url,
      ),
      "utf8",
    );
    const m =
      /(\d+) - [^\n]*\n[^\n]*\(This variance is excluded from the error determination but must be recorded\.\)/.exec(
        fns380,
      );
    assert.ok(m);
    assert.equal(EXCLUDED_CAUSE, Number(m[1]));
    assert.equal(EXCLUDED_CAUSE, 8);
  });

  test("an excluded variance is recorded but does not count: a lone counted finding must still match Item 8", () => {
    const V = { over: true, item8: 3 } as Variance;
    const excluded: Finding = {
      ...OK,
      finding: 2,
      exclusion: { rule: "qc.variance_excl.federal_source_info", facts: {} },
    };
    assert.deepEqual(
      findingProblems([{ ...OK, finding: 3 }, excluded], V, ANY_NAT),
      [],
    );
    assert.equal(
      findingProblems([{ ...OK, finding: 2 }, excluded], V, ANY_NAT).length,
      1,
    );
  });
});
