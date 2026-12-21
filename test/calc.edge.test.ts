// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Edge, boundary and property tests for the FNS-380 computation (lines 1-34) with FY2027 parameters; expected values are worked by hand, not copied from calc(). Cases without a primary-source answer are named CHARACTERIZATION (unverified rule).
 * @module calc.edge.test
 * @see 7 CFR 273.9; 7 CFR 273.10; Handbook 310 s.1120, 1140, 1150, 1170
 * @remarks
 * Data handled: synthetic test data only (invented household income and expenses).
 * Access: none - pure computation.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { calc, keepCents, testParams, type Inputs } from "./support.js";

/**
 * Every expected value is worked by hand from 7 CFR 273.9 / 273.10 and Handbook 310, never copied from calc() output.
 *
 * Parameters used (settings/policy/base.json and settings/agencies/demo):
 *   std 1-3: 217, 4: 229, 5: 268, 6+: 308 | shelter cap 769 | min benefit 25 (1-2 persons) | medical threshold 35
 *   TFP  1:306 2:562 3:808 4:1023 5:1217 6:1463 7:1616 8:1841, +225 per person above 8
 *   gross 1:1729 2:2345 3:2960 4:3575 5:4191 6:4806 7:5421 8:6037, +616 per person above 8
 *   net   1:1330 2:1804 3:2277 4:2750 5:3224 6:3697 7:4170 8:4644, +474 per person above 8
 * Rounding used in the arithmetic below: 30% of net income is rounded UP to the next whole dollar (the existing calc.test.ts shows
 * the round-up and round-allotment-down options are equivalent).
 */
// These cases check arithmetic to the cent, so they run as a State that keeps cents (7 CFR 273.10(e)(1)(ii)(B)).
const P = keepCents(testParams());
const B: Inputs = {
  hh: 1,
  ed: false,
  cat: false,
  earned: 0,
  unearned: 0,
  medical: 0,
  depcare: 0,
  child: 0,
  rent: 0,
  util: 0,
  homeless: false,
};
const run = (o: Partial<Inputs>) => calc({ ...B, ...o }, P);

describe("household size tiers: standard deduction, limits and maximum allotment", () => {
  // [hh, unearned, std, net income (L30), 30% rounded up, allotment]
  const tiers: [number, number, number, number, number, number][] = [
    // hh3: 1000 - 217 = 783; 30% = 234.9 -> 235; 808 - 235 = 573
    [3, 1000, 217, 783, 235, 573],
    // hh4: 1500 - 229 = 1271; 30% = 381.3 -> 382; 1023 - 382 = 641
    [4, 1500, 229, 1271, 382, 641],
    // hh5: 2000 - 268 = 1732; 30% = 519.6 -> 520; 1217 - 520 = 697
    [5, 2000, 268, 1732, 520, 697],
    // hh6: 2500 - 308 = 2192; 30% = 657.6 -> 658; 1463 - 658 = 805
    [6, 2500, 308, 2192, 658, 805],
    // hh7 uses the 6+ standard deduction: 2500 - 308 = 2192; 658; 1616 - 658 = 958
    [7, 2500, 308, 2192, 658, 958],
    // hh8: 3000 - 308 = 2692; 30% = 807.6 -> 808; 1841 - 808 = 1033
    [8, 3000, 308, 2692, 808, 1033],
    // hh9: TFP 1841 + 225 = 2066; 3000 - 308 = 2692; 808; 2066 - 808 = 1258
    [9, 3000, 308, 2692, 808, 1258],
  ];
  for (const [hh, u, std, net, pct, allot] of tiers)
    test(`household of ${hh}, unearned ${u}: std ${std}, net ${net}, 30% ${pct}, allotment ${allot}`, () => {
      const r = run({ hh, unearned: u });
      assert.equal(r.L[13], std);
      assert.equal(r.L[30], net);
      assert.equal(r.L[33], pct);
      assert.equal(r.elig, true);
      assert.equal(r.allot, allot);
    });

  test("standard deduction steps at household size 4 (229) and 5 (268) and 6 (308); 1-3 share 217; 6+ share 308", () => {
    const got = [1, 2, 3, 4, 5, 6, 7, 8, 9, 12].map((hh) => run({ hh }).L[13]);
    assert.deepEqual(got, [217, 217, 217, 229, 268, 308, 308, 308, 308, 308]);
  });

  test("gross limits (line 10) and net limits (line 31) and max allotments (line 32) for sizes 1-8", () => {
    const rows = [1, 2, 3, 4, 5, 6, 7, 8].map((hh) => {
      const r = run({ hh });
      return [r.L[10], r.L[31], r.L[32]];
    });
    assert.deepEqual(rows, [
      [1729, 1330, 306],
      [2345, 1804, 562],
      [2960, 2277, 808],
      [3575, 2750, 1023],
      [4191, 3224, 1217],
      [4806, 3697, 1463],
      [5421, 4170, 1616],
      [6037, 4644, 1841],
    ]);
  });

  // Per-person increments above 8: gross 6037 + 616n, net 4644 + 474n, TFP 1841 + 225n.
  test("households of 9, 10 and 12 use per-person increments on every table", () => {
    const rows = [9, 10, 12].map((hh) => {
      const r = run({ hh });
      return [r.L[10], r.L[31], r.L[32]];
    });
    assert.deepEqual(rows, [
      [6037 + 616, 4644 + 474, 1841 + 225], // 6653, 5118, 2066
      [6037 + 1232, 4644 + 948, 1841 + 450], // 7269, 5592, 2291
      [6037 + 2464, 4644 + 1896, 1841 + 900], // 8501, 6540, 2741
    ]);
    assert.equal(run({ hh: 10 }).allot, 2291); // no income: full TFP
  });

  // hh4 gross limit 3575: at limit passes gross, $1 over fails gross. (Net fails either way at these amounts, so only the flag is asserted.)
  test("gross-test flag flips exactly at the limit for sizes 4-9", () => {
    const lim: Record<number, number> = {
      4: 3575,
      5: 4191,
      6: 4806,
      7: 5421,
      8: 6037,
      9: 6653,
    };
    for (const [hh, l] of Object.entries(lim)) {
      assert.equal(
        run({ hh: +hh, unearned: l }).grossFail,
        false,
        `hh ${hh} at limit`,
      );
      assert.equal(
        run({ hh: +hh, unearned: l + 1 }).grossFail,
        true,
        `hh ${hh} one over`,
      );
    }
  });

  // hh9 net limit 5118: unearned 5426 - 308 = 5118 (at limit, gross 5426 <= 6653). 30% = 1535.4 -> 1536; 2066 - 1536 = 530.
  // 5427 - 308 = 5119 > 5118 -> net test fails.
  test("household of 9: net income exactly at the 5118 limit is eligible, $1 over is not", () => {
    const at = run({ hh: 9, unearned: 5426 });
    assert.equal(at.L[30], 5118);
    assert.equal(at.netFail, false);
    assert.equal(at.elig, true);
    assert.equal(at.allot, 530);
    const over = run({ hh: 9, unearned: 5427 });
    assert.equal(over.L[30], 5119);
    assert.equal(over.netFail, true);
    assert.equal(over.elig, false);
    assert.equal(over.allot, 0);
  });
});

describe("dependent care and child support (lines 16-19)", () => {
  // earned 1000: 20% = 200; 800 - 217 std - 200 dep care = 383; 30% = 114.9 -> 115; 306 - 115 = 191
  test("dependent care 200 is deducted in full (lines 16 and 17)", () => {
    const r = run({ earned: 1000, depcare: 200 });
    assert.equal(r.L[11], 200);
    assert.equal(r.L[16], 200);
    assert.equal(r.L[17], 200);
    assert.equal(r.L[22], 383);
    assert.equal(r.allot, 191);
  });
  // unearned 1000 - 217 - 300 child support = 483; 30% = 144.9 -> 145; 306 - 145 = 161
  test("child support paid 300 is deducted in full (lines 18 and 19)", () => {
    const r = run({ unearned: 1000, child: 300 });
    assert.equal(r.L[18], 300);
    assert.equal(r.L[19], 300);
    assert.equal(r.L[22], 483);
    assert.equal(r.allot, 161);
  });
  // earned 1500: 300 (20%); 1200 - 217 - 100 dep care - 150 child = 733; 30% = 219.9 -> 220; 306 - 220 = 86
  test("dependent care and child support together", () => {
    const r = run({ earned: 1500, depcare: 100, child: 150 });
    assert.equal(r.L[22], 733);
    assert.equal(r.allot, 86);
  });
  // unearned 300 - 217 - 500 < 0 -> line 22 floors at 0; no net income; full TFP 306
  test("deductions larger than income floor net income at zero (allotment is the maximum, not more)", () => {
    const r = run({ unearned: 300, depcare: 500 });
    assert.equal(r.L[22], 0);
    assert.equal(r.L[30], 0);
    assert.equal(r.L[33] + 0, 0 /* calc yields -0 here; numerically zero */);
    assert.equal(r.allot, 306);
  });
  // The agency config does not say whether child support paid is a deduction or an income exclusion (Handbook 310 s.1180.4
  // describes the exclusion alternative). calc() treats it as a deduction after the gross test, so gross 1800 > 1729 fails the gross test.
  test("CHARACTERIZATION (unverified rule): child support paid does not reduce gross income for the line 9/10 test", () => {
    const r = run({ unearned: 1800, child: 200 });
    assert.equal(r.L[9], 1800);
    assert.equal(r.grossFail, true);
    assert.equal(r.elig, false);
  });
});

describe("excess medical (line 15): elderly/disabled only, over $35", () => {
  // ed, unearned 1000: medical 35 -> 0 (not over 35); 1000 - 217 = 783; 234.9 -> 235; 306 - 235 = 71
  test("medical exactly $35 gives no deduction", () => {
    const r = run({ ed: true, unearned: 1000, medical: 35 });
    assert.equal(r.L[14], 35);
    assert.equal(r.L[15], 0);
    assert.equal(r.L[22], 783);
    assert.equal(r.allot, 71);
  });
  // medical 36 -> 1; 1000 - 217 - 1 = 782; 234.6 -> 235; 71
  test("medical $36 gives a $1 deduction", () => {
    const r = run({ ed: true, unearned: 1000, medical: 36 });
    assert.equal(r.L[15], 1);
    assert.equal(r.L[22], 782);
    assert.equal(r.allot, 71);
  });
  // medical 1000 - 35 = 965; 1000 - 217 - 965 < 0 -> 0 net; 306
  test("medical larger than income floors net income at zero", () => {
    const r = run({ ed: true, unearned: 1000, medical: 1000 });
    assert.equal(r.L[15], 965);
    assert.equal(r.L[22], 0);
    assert.equal(r.allot, 306);
  });
  // Handbook 1170: only elderly/disabled members get the deduction. 1000 - 217 = 783; 235; 71
  test("a household with no elderly/disabled member gets no medical deduction even with large expenses", () => {
    const r = run({ ed: false, unearned: 1000, medical: 500 });
    assert.equal(r.L[14], 500);
    assert.equal(r.L[15], 0);
    assert.equal(r.allot, 71);
  });
  test("medical 0 or 20 (below the $35 threshold) never goes negative", () => {
    assert.equal(run({ ed: true, medical: 0 }).L[15], 0);
    assert.equal(run({ ed: true, medical: 20 }).L[15], 0);
  });
});

describe("categorical eligibility skips the gross and net tests", () => {
  // cat hh6, unearned 5000 (> gross 4806). 5000 - 308 = 4692 (> net 3697). 30% = 1407.6 -> 1408; 1463 - 1408 = 55.
  test("categorically eligible household over both limits is eligible and gets the computed allotment", () => {
    const r = run({ hh: 6, unearned: 5000, cat: true });
    assert.equal(r.grossFail, false);
    assert.equal(r.netFail, false);
    assert.equal(r.elig, true);
    assert.equal(r.L[30], 4692);
    assert.equal(r.L[33], 1408);
    assert.equal(r.allot, 55);
  });
  test("the same household without categorical eligibility fails the gross test", () => {
    const r = run({ hh: 6, unearned: 5000 });
    assert.equal(r.grossFail, true);
    assert.equal(r.elig, false);
    assert.equal(r.allot, 0);
  });
  // cat hh1 earned 5000: 20% = 1000; 4000 - 217 = 3783; 30% = 1134.9 -> 1135; 306 - 1135 < 0 -> 0; 1-2 person minimum benefit 25
  test("categorically eligible 1-person household with a negative computed allotment gets the $25 minimum benefit", () => {
    const r = run({ earned: 5000, cat: true });
    assert.equal(r.elig, true);
    assert.equal(r.L[34], 25);
    assert.equal(r.allot, 25);
  });
  // Source for the 3+ person $0 outcome is not in the extract (7 CFR 273.10(e)(2)(ii)(C) limits the minimum benefit to 1-2 person households).
  // cat hh3 earned 5000: 3783; 1135; 808 - 1135 < 0 -> 0.
  test("CHARACTERIZATION (unverified rule): categorically eligible 3-person household whose allotment computes to $0 is reported as ineligible", () => {
    const r = run({ hh: 3, earned: 5000, cat: true });
    assert.equal(r.elig, false);
    assert.equal(r.reason, "Allotment computes to $0");
    assert.equal(r.allot, 0);
  });
});

describe("earned income deduction (line 11) rounding", () => {
  // The Federal baseline rounds income to the whole dollar (7 CFR 273.10(e)(1)(ii)(A)).
  const FED = testParams();
  const run = (o: Partial<Inputs>) => calc({ ...B, ...o }, FED);
  // Handbook 310 s.1120 worked example: $763 x .20 = $152.60 -> $153 deductible; 763 - 153 = 610.
  test("Handbook s.1120 example: earned 763 gives a deduction of 153", () => {
    const r = run({ earned: 763 });
    assert.equal(r.L[11], 153);
    assert.equal(r.L[12], 610);
  });
  test("earned 762 (152.4) rounds down to 152; earned 764 (152.8) rounds up to 153; earned 1000 is exactly 200; earned 0 is 0", () => {
    assert.equal(run({ earned: 762 }).L[11], 152);
    assert.equal(run({ earned: 764 }).L[11], 153);
    assert.equal(run({ earned: 1000 }).L[11], 200);
    assert.equal(run({ earned: 0 }).L[11], 0);
  });
  // Handbook s.1120 shows only a non-half example; the Handbook says to round dollar amounts to the nearest dollar for QCRS entry (App. C)
  // but does not say how an exact half is treated in the computation. calc() uses Math.round (half up).
  test("CHARACTERIZATION (unverified rule): an exact half-dollar deduction rounds up (12.5*0.2 = 2.5 -> 3; 2.5*0.2 = 0.5 -> 1; 22.5*0.2 = 4.5 -> 5)", () => {
    assert.equal(run({ earned: 12.5 }).L[11], 3);
    assert.equal(run({ earned: 2.5 }).L[11], 1);
    assert.equal(run({ earned: 22.5 }).L[11], 5);
  });
  test("a State that keeps cents (7 CFR 273.10(e)(1)(ii)(B)) keeps them in line 11: 763 x .20 = 152.60", () => {
    assert.equal(calc({ ...B, earned: 763 }, P).L[11], 152.6);
    assert.equal(calc({ ...B, earned: 763 }, P).L[12], 610.4);
  });
  test("the deduction applies to earned income only, not unearned", () => {
    const r = run({ earned: 0, unearned: 1000 });
    assert.equal(r.L[11], 0);
    assert.equal(r.L[12], 1000);
  });
});

describe("excess shelter: the 50% line (lines 22-26)", () => {
  // unearned 1017 -> line 22 = 1017 - 217 = 800, so line 23 (50%) = 400.
  const at = (shelter: Partial<Inputs>) => run({ unearned: 1017, ...shelter });
  test("shelter below the 50% line: excess is 0; net stays 800; 240; 306 - 240 = 66", () => {
    const r = at({ rent: 399 });
    assert.equal(r.L[22], 800);
    assert.equal(r.L[23], 400);
    assert.equal(r.L[26], 0);
    assert.equal(r.L[29], 0);
    assert.equal(r.L[30], 800);
    assert.equal(r.allot, 66);
  });
  test("shelter exactly at the 50% line: excess is 0", () => {
    const r = at({ rent: 400 });
    assert.equal(r.L[26], 0);
    assert.equal(r.L[30], 800);
    assert.equal(r.allot, 66);
  });
  // shelter 401: excess 1; net 799; 30% = 239.7 -> 240; 66
  test("shelter $1 over the 50% line: excess is 1", () => {
    const r = at({ rent: 401 });
    assert.equal(r.L[26], 1);
    assert.equal(r.L[29], 1);
    assert.equal(r.L[30], 799);
    assert.equal(r.allot, 66);
  });
  // shelter 410: excess 10; net 790; 237; 306 - 237 = 69
  test("shelter 10 over the line lowers the allotment to 69", () => {
    const r = at({ rent: 410 });
    assert.equal(r.L[26], 10);
    assert.equal(r.L[30], 790);
    assert.equal(r.allot, 69);
  });
  test("rent and utilities are added before the 50% test (300 + 100 equals 400 rent)", () => {
    const r = at({ rent: 300, util: 100 });
    assert.equal(r.L[24], 400);
    assert.equal(r.L[26], 0);
    assert.equal(at({ rent: 300, util: 110 }).L[26], 10);
  });
  // unearned 1018: line 22 = 801, line 23 = 400.5. shelter 401 -> excess 0.5; net 800.5; 30% = 240.15 -> 241; 306 - 241 = 65
  test("odd line 22: the half-dollar is kept (not rounded) in line 23", () => {
    const r = run({ unearned: 1018, rent: 401 });
    assert.equal(r.L[23], 400.5);
    assert.equal(r.L[26], 0.5);
    assert.equal(r.L[30], 800.5);
    assert.equal(r.allot, 65);
  });
  test("no shelter costs: line 23 is 0 and nothing is deducted", () => {
    const r = at({});
    assert.equal(r.L[23], 0);
    assert.equal(r.L[24], 0);
    assert.equal(r.L[26], 0);
    assert.equal(r.L[30], 800);
  });
});

describe("shelter cap (line 27) boundary at $769 for non-elderly households", () => {
  // unearned 1217 -> line 22 = 1000, line 23 = 500. excess = shelter - 500.
  const s = (shelter: number, ed = false) =>
    run({ unearned: 1217, rent: shelter, ed });
  // shelter 1268: excess 768 < cap; net 232; 69.6 -> 70; 306 - 70 = 236
  test("excess 768 (one under the cap) is allowed in full", () => {
    const r = s(1268);
    assert.equal(r.L[26], 768);
    assert.equal(r.L[29], 768);
    assert.equal(r.L[30], 232);
    assert.equal(r.allot, 236);
  });
  // shelter 1269: excess 769 = cap; net 231; 69.3 -> 70; 236
  test("excess exactly 769 is allowed in full", () => {
    const r = s(1269);
    assert.equal(r.L[26], 769);
    assert.equal(r.L[29], 769);
    assert.equal(r.L[30], 231);
    assert.equal(r.allot, 236);
  });
  // shelter 1270: excess 770 capped to 769; net 231; 236
  test("excess 770 is capped at 769", () => {
    const r = s(1270);
    assert.equal(r.L[26], 770);
    assert.equal(r.L[27], 769);
    assert.equal(r.L[29], 769);
    assert.equal(r.L[30], 231);
    assert.equal(r.allot, 236);
  });
  // ed shelter 1270: no cap, 770 allowed; net 230; 30% = 69 exactly; 306 - 69 = 237
  test("elderly/disabled household at excess 770 is not capped", () => {
    const r = s(1270, true);
    assert.equal(r.L[29], 770);
    assert.equal(r.L[30], 230);
    assert.equal(r.L[33], 69);
    assert.equal(r.allot, 237);
  });
  // ed shelter 1300: excess 800; net 200; 30% = 60; 246
  test("elderly/disabled household with excess 800 gets all 800", () => {
    const r = s(1300, true);
    assert.equal(r.L[29], 800);
    assert.equal(r.L[30], 200);
    assert.equal(r.allot, 246);
  });
});

describe("30% of net income (line 33) rounding and floating-point behaviour", () => {
  // hh3 (TFP 808, std 217). unearned = net + 217. 30% of a whole-dollar net that is an exact multiple must NOT round up.
  for (const [net, pct] of [
    [10, 3],
    [30, 9],
    [70, 21],
    [100, 30],
    [1000, 300],
  ] as const)
    test(`net ${net}: 30% is exactly ${pct}, allotment ${808 - pct}`, () => {
      const r = run({ hh: 3, unearned: net + 217 });
      assert.equal(r.L[30], net);
      assert.equal(r.L[33], pct);
      assert.equal(r.allot, 808 - pct);
    });
  // net 100.01 -> 30.003 -> next whole dollar 31 -> 808 - 31 = 777
  test("net 100.01: 30% = 30.003 rounds up to 31", () => {
    const r = run({ hh: 3, unearned: 317.01 });
    assert.equal(r.L[33], 31);
    assert.equal(r.allot, 777);
  });
  // net 0.01 -> 0.003 -> 1 -> 807
  test("net one cent: 30% = 0.003 rounds up to 1", () => {
    const r = run({ hh: 3, unearned: 217.01 });
    assert.equal(r.L[33], 1);
    assert.equal(r.allot, 807);
  });
});

describe("fractional cents at the eligibility limits", () => {
  // hh1 net limit 1330: 1547 - 217 = 1330 passes; 1547.01 -> 1330.01 fails
  test("net income of 1330.01 fails the 1330 limit; 1330.00 passes", () => {
    assert.equal(run({ unearned: 1547 }).netFail, false);
    assert.equal(run({ unearned: 1547.01 }).netFail, true);
    // sub-cent amounts cannot be represented: money is whole cents, so 1547.001 is read as 1547.00 at the boundary
    assert.equal(run({ unearned: 1547.001 }).netFail, false);
  });
  test("gross income of 1729.01 fails the 1729 limit; 1729.00 passes", () => {
    assert.equal(run({ earned: 1729 }).grossFail, false);
    assert.equal(run({ earned: 1729.01 }).grossFail, true);
  });
  // unearned 1017 line 22 = 800 (line 23 = 400); rent 400.01 -> excess 0.01; net 799.99; 239.997 -> 240; 66
  test("shelter one cent over the 50% line", () => {
    const r = run({ unearned: 1017, rent: 400.01 });
    assert.ok(Math.abs(r.L[26] - 0.01) < 1e-9);
    assert.equal(r.allot, 66);
  });
});

describe("zero and unusual inputs", () => {
  test("all zeros: one person gets the full 306 and every deduction line is 0", () => {
    const r = run({});
    assert.equal(r.elig, true);
    assert.equal(r.allot, 306);
    for (const l of [
      1, 9, 11, 14, 15, 16, 17, 18, 19, 21, 22, 23, 24, 25, 26, 28, 29, 30, 33,
    ])
      assert.equal(r.L[l] || 0, 0, `line ${l}`);
  });
  // unearned 217 = std deduction exactly -> net 0
  test("income equal to the standard deduction leaves zero net income and the maximum allotment", () => {
    const r = run({ unearned: 217 });
    assert.equal(r.L[30], 0);
    assert.equal(r.allot, 306);
  });
  test("income below the standard deduction does not produce negative net income", () => {
    const r = run({ unearned: 100 });
    assert.equal(r.L[22], 0);
    assert.equal(r.allot, 306);
  });
  // household size 0 / negative / NaN are not meaningful; calc() treats them as 1; 2.9 truncates to 2.
  test("CHARACTERIZATION (unverified rule): household size below 1 or NaN is treated as 1; 2.9 is truncated to 2", () => {
    assert.equal(run({ hh: 0 }).L[32], 306);
    assert.equal(run({ hh: -3 }).L[32], 306);
    assert.equal(run({ hh: NaN }).L[32], 306);
    assert.equal(run({ hh: 2.9 }).L[32], 562);
  });
  // The API rejects negatives (zod), but calc() is exported. No rule defines negative income, so these pin down current behaviour.
  // earned -100: line 11 = round(-20) = -20; line 12 = -100 + 20 = -80; floors to 0 at line 22 -> 306
  test("CHARACTERIZATION (unverified rule): negative earned income floors to zero net income", () => {
    const r = run({ earned: -100 });
    assert.equal(r.L[22], 0);
    assert.equal(r.allot, 306);
  });
  // depcare -100 acts as +100 income: 1000 - 217 + 100 = 883; 264.9 -> 265; 306 - 265 = 41
  test("CHARACTERIZATION (unverified rule): a negative deduction input increases net income (inputs are not sanitised in calc)", () => {
    const r = run({ unearned: 1000, depcare: -100 });
    assert.equal(r.L[22], 883);
    assert.equal(r.allot, 41);
  });
  test("CHARACTERIZATION (unverified rule): negative rent is ignored (no shelter deduction)", () => {
    const r = run({ unearned: 1000, rent: -500 });
    assert.equal(r.L[23], 0);
    assert.equal(r.L[26], 0);
    assert.equal(r.allot, 71);
  });
});

describe("properties (seeded pseudo-random inputs, so failures reproduce)", () => {
  const rng = (seed: number) => () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gen = (r: () => number): Inputs => ({
    hh: 1 + Math.floor(r() * 12),
    ed: r() < 0.3,
    cat: r() < 0.15,
    earned: r() < 0.5 ? 0 : Math.round(r() * 600000) / 100,
    unearned: r() < 0.4 ? 0 : Math.round(r() * 500000) / 100,
    medical: r() < 0.5 ? 0 : Math.round(r() * 80000) / 100,
    depcare: r() < 0.6 ? 0 : Math.round(r() * 40000) / 100,
    child: r() < 0.7 ? 0 : Math.round(r() * 40000) / 100,
    rent: r() < 0.2 ? 0 : Math.round(r() * 200000) / 100,
    util: r() < 0.3 ? 0 : Math.round(r() * 50000) / 100,
    homeless: r() < 0.1,
  });
  const tfp = (hh: number) =>
    hh <= 8
      ? [0, 306, 562, 808, 1023, 1217, 1463, 1616, 1841][hh]
      : 1841 + 225 * (hh - 8);
  const N = 3000;

  test("allotment is an integer-or-cent value never negative, never above the maximum allotment for the size, 0 when ineligible", () => {
    const r = rng(1);
    for (let k = 0; k < N; k++) {
      const i = gen(r);
      const o = calc(i, P);
      assert.ok(Number.isFinite(o.allot), JSON.stringify(i));
      assert.ok(o.allot >= 0, `negative ${JSON.stringify(i)}`);
      assert.ok(o.allot <= tfp(i.hh), `above TFP ${JSON.stringify(i)}`);
      if (!o.elig) assert.equal(o.allot, 0, JSON.stringify(i));
      if (o.elig && i.hh <= 2)
        assert.ok(o.allot >= 25, `min benefit ${JSON.stringify(i)}`);
      if (o.elig && i.hh > 2)
        assert.ok(o.allot >= 1, `3+ eligible with $0 ${JSON.stringify(i)}`);
    }
  });
  test("eligible implies the applicable income tests were met", () => {
    const r = rng(2);
    for (let k = 0; k < N; k++) {
      const i = gen(r);
      const o = calc(i, P);
      if (o.elig && !i.cat)
        assert.ok(o.L[30] <= o.L[31], `net ${JSON.stringify(i)}`);
      if (o.elig && !i.cat && !i.ed)
        assert.ok(o.L[9] <= o.L[10], `gross ${JSON.stringify(i)}`);
    }
  });
  test("maximum allotment with no income is the Thrifty Food Plan for every household size 1-14", () => {
    for (let hh = 1; hh <= 14; hh++)
      assert.equal(run({ hh }).allot, tfp(hh), `hh ${hh}`);
  });
  const monotone = (
    field: keyof Inputs,
    dir: "down" | "up",
    steps: number[],
  ) => {
    const r = rng(3 + steps.length);
    for (let k = 0; k < 400; k++) {
      const base = gen(r);
      let prev: number | null = null;
      for (const v of steps) {
        const a = calc({ ...base, [field]: v }, P).allot;
        if (prev !== null)
          assert.ok(
            dir === "down" ? a <= prev : a >= prev,
            `${field}=${v}: ${a} vs previous ${prev} for ${JSON.stringify(base)}`,
          );
        prev = a;
      }
    }
  };
  const ramp = (max: number, n = 40) =>
    Array.from(
      { length: n },
      (_, k) => Math.round(((max * k) / (n - 1)) * 100) / 100,
    );
  test("more earned income never increases the allotment", () =>
    monotone("earned", "down", ramp(7000)));
  test("more unearned income never increases the allotment", () =>
    monotone("unearned", "down", ramp(7000)));
  test("more dependent care never decreases the allotment", () =>
    monotone("depcare", "up", ramp(1500)));
  test("more child support paid never decreases the allotment", () =>
    monotone("child", "up", ramp(1500)));
  test("more rent never decreases the allotment", () =>
    monotone("rent", "up", ramp(3000)));
  test("more medical expense never decreases the allotment", () =>
    monotone("medical", "up", ramp(1500)));

  test("calc is deterministic and does not mutate its inputs", () => {
    const r = rng(9);
    for (let k = 0; k < 200; k++) {
      const i = gen(r);
      const copy = { ...i };
      const a = calc(i, P),
        b = calc(i, P);
      assert.deepEqual(a, b);
      assert.deepEqual(i, copy);
    }
  });
});
