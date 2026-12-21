// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the FNS-245 findings of a negative case review: the item H, J, L and M codes against the stored instructions, the variances of items O and P (when they are required, and the natures each element takes), the item K reason codes against Handbook 310 (2026) Figure 3, the items a completed review still lacks, the valid or invalid finding under s.1350.2 and the three outcomes of 7 CFR 275.13(c)(1) as stored, the SAVE exclusion of 7 CFR 275.13(c)(2) and the two reasons 7 CFR 275.13(e)(1) allows for a review not complete, run on their rule records, and that only FNS-245 codes can be saved.
 * @module negative_review.test
 * @see FNS-245 items H to P; Handbook 310 s.1350, s.1360; 7 CFR 275.13(c)(1), (c)(2), (e)(1)
 * @remarks
 * Data handled: none - FNS-245 code values only.
 * Access: none - pure computation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FNS245 } from "../server/domain/codes.js";
import {
  NOT_COMPLETE_REASONS,
  NegativeReviewSchema,
  SAVE_EXCLUSION_QUESTIONS,
  negativeFinding,
  negativeReviewProblems,
  variancePairProblems,
  variancesRequired,
} from "../server/domain/negative_review.js";
import { QcRules } from "../server/domain/qc_rules.js";
import { ruleSetFromSourceFiles } from "../server/rules/load.js";
import {
  documentText,
  loadSourceManifest,
  normalizeText,
} from "../server/rules/sources.js";

/** 7 CFR Part 275 as stored, tags removed and entities decoded, in the normal form the source check uses. */
const part275 = () =>
  documentText(loadSourceManifest().find((d) => d.id === "ecfr-7cfr-275")!);

const source = (name: string) =>
  readFileSync(new URL(`../settings/sources/${name}`, import.meta.url), "utf8")
    .replace(/ﬁ/g, "fi")
    .replace(/ﬂ/g, "fl")
    .replace(/[–’]/g, (m) => (m === "–" ? "-" : "'"));
const flat = (s: string) => s.replace(/\s+/g, " ");
const instructions = flat(source("fns-245-with-instructions.txt"));
const item = (from: string, to: string) =>
  instructions.slice(instructions.indexOf(from), instructions.indexOf(to));

test("FNS-245 items H, J, L and M are the codes in the stored instructions", () => {
  for (const [table, from, to] of [
    [FNS245.actionType, "ITEM H. Action Type", "ITEM I."],
    [FNS245.notice, "ITEM J. Notice Requirement", "ITEM K."],
    [FNS245.reasonValidity, "ITEM L. Validity of Recorded Reason", "ITEM M."],
    [FNS245.expandedReview, "ITEM M. Result of Expanded Review", "ITEM N."],
  ] as const) {
    const block = item(from, to);
    assert.ok(block.length > 0, from);
    for (const [k, label] of Object.entries(table))
      assert.ok(block.includes(`${k} - ${label}`), `${from}: ${k} ${label}`);
  }
});

test("the recorded reason codes are the codes in Handbook 310 (2026) s.1360 Figure 3, 1 to 33 and 99", () => {
  const hb = source("fna-handbook-310-2026.txt");
  const fig = flat(
    hb.slice(
      hb.indexOf("Figure 3: Examples of Acceptable Documentation"),
      hb.indexOf("1370 Transmission of Negative Case Findings to FNA,"),
    ),
  );
  assert.deepEqual(Object.keys(FNS245.reason), [
    ...Array.from({ length: 33 }, (_, i) => String(i + 1)),
    "99",
  ]);
  for (const [k, label] of Object.entries(FNS245.reason)) {
    // The figure prints each reason in a narrow column beside its example, so a long reason breaks across lines: the code and first word are checked in place, the other words anywhere in the figure.
    const words = label.split(" ");
    assert.ok(fig.includes(`${k} ${words[0]}`), `${k} ${words[0]}`);
    for (const w of words) assert.ok(fig.includes(w), `${k}: ${w}`);
  }
});

const valid = { actionType: "1", notice: "1", reason: "11", reasonValid: "1" };

test("Handbook 310 s.1350.2: an action is valid only with a valid reason and a correct notice", () => {
  assert.equal(negativeFinding(valid), "valid");
  assert.equal(negativeFinding({ ...valid, notice: "2" }), "invalid");
  assert.equal(negativeFinding({ ...valid, reasonValid: "2" }), "invalid");
  assert.equal(
    negativeFinding({ ...valid, reasonValid: "2", expanded: "1" }),
    "valid",
    "a review beyond the record found the recorded reason correct",
  );
  assert.equal(
    negativeFinding({
      ...valid,
      reasonValid: "2",
      expanded: "2",
      otherReason: "8",
    }),
    "invalid",
    "valid for a reason the agency did not give is invalid, because the notice must match the reason",
  );
  assert.equal(
    negativeFinding({ ...valid, reasonValid: "2", expanded: "3" }),
    "invalid",
  );
  assert.equal(
    negativeFinding({ ...valid, notice: "2", reasonValid: "2", expanded: "1" }),
    "invalid",
    "a wrong notice makes the action invalid whatever the reason",
  );
});

test("REV-26: 7 CFR 275.13(c)(1) as stored decides the three outcomes: verified from the record, verified by contact, and not verified", () => {
  const cfr = flat(source("ecfr-7cfr-275.xml"));
  for (const quote of [
    "A negative case shall be considered valid if the reviewer is able to verify through documentation in the household case record that a household was correctly denied, suspended, or terminated from the program in accordance with the reason for the action given by the State agency in the notice.",
    "the QC reviewer may contact the household or a collateral contact to verify the correctness of the specific negative action under review.",
    "If the reviewer is unable to verify the correctness of the State agency's decision to deny, suspend, or terminate the case for the specific reason given for the action, the negative case shall be considered invalid.",
  ])
    assert.ok(cfr.includes(quote), quote);
  // Verified from the case record: item L code 1.
  assert.equal(negativeFinding(valid), "valid");
  // The record does not verify it (item L code 2); a contact beyond the record verifies the reason given (item M code 1).
  assert.equal(
    negativeFinding({ ...valid, reasonValid: "2", expanded: "1" }),
    "valid",
  );
  // Not verified for the specific reason given: no review beyond the record, one that found it invalid, or one that found another reason.
  for (const expanded of [undefined, "3", "2"])
    assert.equal(
      negativeFinding({
        ...valid,
        reasonValid: "2",
        ...(expanded ? { expanded } : {}),
        ...(expanded === "2" ? { otherReason: "8" } : {}),
      }),
      "invalid",
      `item M ${expanded ?? "blank"}`,
    );
});

test("a completed negative review lists each FNS-245 item it still lacks", () => {
  assert.deepEqual(negativeReviewProblems(undefined), [
    "Record the action type (Form FNS-245 item H)",
    "Record whether the notice met the rules (Form FNS-245 item J)",
    "Record the reason the agency gave (Form FNS-245 item K)",
    "Record whether that reason is valid (Form FNS-245 item L)",
  ]);
  assert.deepEqual(negativeReviewProblems(valid), []);
  assert.deepEqual(negativeReviewProblems({ ...valid, expanded: "1" }), [
    "Leave item M empty when the reason is valid (Form FNS-245 item L code 1)",
  ]);
  assert.deepEqual(
    negativeReviewProblems({ ...valid, reasonValid: "2", expanded: "2" }),
    [
      "Record the other reason the action was valid for (Form FNS-245 item M(b))",
    ],
  );
  // FNS-245 item M: "Go to Item N if an expanded review was not done", so a blank item M with item L code 2 is complete and the action is invalid. Items O and P are then required (owner's rule, 2026-11-09).
  assert.deepEqual(negativeReviewProblems({ ...valid, reasonValid: "2" }), [
    "Record each variance: its element (Form FNS-245 item O) and its nature (item P). Items O and P are required here",
  ]);
  assert.deepEqual(
    negativeReviewProblems({
      ...valid,
      reasonValid: "2",
      variances: [{ element: "111", nature: "1" }],
    }),
    [],
  );
  assert.equal(negativeFinding({ ...valid, reasonValid: "2" }), "invalid");
  assert.deepEqual(negativeReviewProblems({ ...valid, otherReason: "8" }), [
    "Leave item M(b) empty when item M is empty",
  ]);
});

test('FNS-245 item M(b): "00" (not applicable) is entered with item M codes 1 and 3, and code 2 needs a reason code', () => {
  const mb = readFileSync(
    new URL(
      "../settings/sources/fns-245-with-instructions.txt",
      import.meta.url,
    ),
    "utf8",
  );
  // Item M code 1: 'Also enter "00" (not applicable) in Item M(b).' Code 3: 'Enter "00" (not applicable) in Item M(b).'
  assert.equal(
    mb.match(/enter “00” \(not\s+applicable\) in Item M\(b\)/gi)?.length,
    2,
  );
  const invalid = { ...valid, reasonValid: "2" };
  for (const expanded of ["1", "3"]) {
    const r = {
      ...invalid,
      expanded,
      otherReason: "00",
      // Item M code 3 is an invalid expanded review, which needs items O and P (Form FNS-245 Section IV).
      ...(expanded === "3"
        ? { variances: [{ element: "111", nature: "1" }] }
        : {}),
    };
    assert.ok(NegativeReviewSchema.safeParse(r).success, expanded);
    assert.deepEqual(negativeReviewProblems(r), [], expanded);
    const ask = [
      `Enter 00 (not applicable) in item M(b) when item M is code ${expanded}`,
    ];
    assert.deepEqual(
      negativeReviewProblems({ ...r, otherReason: "8" }),
      ask,
      expanded,
    );
    // The instructions say to enter it, so an empty item M(b) is not complete.
    const { otherReason: _none, ...blank } = r;
    assert.deepEqual(negativeReviewProblems(blank), ask, expanded);
  }
  assert.deepEqual(
    negativeReviewProblems({ ...invalid, expanded: "2", otherReason: "00" }),
    [
      "Record the other reason the action was valid for (Form FNS-245 item M(b))",
    ],
  );
  assert.ok(
    !NegativeReviewSchema.safeParse({ ...valid, otherReason: "01" }).success,
  );
});

test("only FNS-245 codes can be saved, and no other field", () => {
  assert.ok(NegativeReviewSchema.safeParse(valid).success);
  assert.ok(
    !NegativeReviewSchema.safeParse({ ...valid, reason: "34" }).success,
  );
  assert.ok(!NegativeReviewSchema.safeParse({ ...valid, notice: "3" }).success);
  assert.ok(!NegativeReviewSchema.safeParse({ ...valid, extra: "1" }).success);
});

test("REV-27: 7 CFR 275.13(c)(2) as stored: an action that rested on a wrong SAVE result with the three items supplied counts as valid, and only with all five facts", () => {
  const cfr = part275();
  for (const quote of [
    "The reviewer shall exclude the variance only if the State agency properly used SAVE, and the State agency provides the reviewer with: (i) The alien's name; (ii) The alien's status; and (iii) Either the Alien Status Verification Index (ASVI) Query Verification Number or the INS Form G-845, as annotated by INS.",
  ])
    assert.ok(cfr.includes(normalizeText(quote)), quote);
  const qc = new QcRules(ruleSetFromSourceFiles(), "US");
  const all = Object.fromEntries(
    Object.keys(SAVE_EXCLUSION_QUESTIONS).map((k) => [k, true]),
  );
  assert.equal(Object.keys(all).length, 5);
  assert.equal(qc.negativeSaveExcluded(all, "2025-09"), true);
  for (const k of Object.keys(all))
    assert.equal(
      qc.negativeSaveExcluded({ ...all, [k]: false }, "2025-09"),
      false,
      `without ${k}`,
    );
  const invalid = { ...valid, reasonValid: "2", expanded: "3" };
  assert.equal(negativeFinding(invalid), "invalid");
  assert.equal(negativeFinding(invalid, true), "valid");
  // A notice that broke the rules is its own variance, not the SAVE one, so it still makes the action invalid (Handbook 310 s.1350.2).
  assert.equal(negativeFinding({ ...invalid, notice: "2" }, true), "invalid");
  assert.ok(
    !NegativeReviewSchema.safeParse({
      ...valid,
      saveExclusion: { other: true },
    }).success,
  );
});

test("REV-28: 7 CFR 275.13(e)(1) as stored: a negative case is not complete only when the record is not found, or late with prior FNA approval", () => {
  assert.ok(
    part275().includes(
      normalizeText(
        "Negative cases shall be reported as not completed if the reviewer, after all reasonable efforts, is unable to locate the case record. In no event, however, shall any negative case be reported as not completed solely because the State agency was unable to process the case review in time for it to be reported in accordance with the timeframes specified in § 275.21(b)(2), without prior FNS approval.",
      ),
    ),
  );
  const qc = new QcRules(ruleSetFromSourceFiles(), "US");
  assert.deepEqual(Object.keys(NOT_COMPLETE_REASONS), [
    "record_not_found",
    "late_with_fna_approval",
  ]);
  for (const reason of ["record_not_found", "late_with_fna_approval"] as const)
    assert.equal(qc.notCompleteAllowed(reason, "2025-09"), true, reason);
  // FNS-245 item N code 3 also names a reviewer "unable to process the case", which the regulation does not allow.
  assert.ok(instructions.includes("was unable to process the case"));
  const r = NegativeReviewSchema.safeParse({
    notCompleteReason: "unable_to_process",
  });
  assert.ok(!r.success);
  assert.match(
    r.error.issues[0].message,
    /^A negative case is reported not complete for only two reasons \(7 CFR 275\.13\(e\)\(1\)\)\. One is that the case record cannot be found after all reasonable efforts\. The other is that the review is late and the Food and Nutrition Administration \(FNA, formerly FNS\) approved that before\. If the agency could not process the review, finish the review and code it complete\.$/,
  );
});

test("FNS-245 items O and P: required when item L is code 2 and item M is not completed, or when item M is code 3, and not otherwise", () => {
  assert.equal(variancesRequired({ ...valid, reasonValid: "2" }), true);
  assert.equal(
    variancesRequired({ ...valid, reasonValid: "2", expanded: "3" }),
    true,
  );
  assert.equal(
    variancesRequired({
      ...valid,
      reasonValid: "2",
      expanded: "1",
      otherReason: "00",
    }),
    false,
    "item M code 1 with L code 2 is a review beyond the record that found the reason correct",
  );
  assert.equal(variancesRequired({ ...valid, reasonValid: "1" }), false);
  assert.equal(
    variancesRequired({
      ...valid,
      reasonValid: "1",
      expanded: "3",
      otherReason: "00",
    }),
    true,
    "item M code 3 needs items O and P whatever item L says",
  );
  assert.deepEqual(
    negativeReviewProblems({
      ...valid,
      reasonValid: "2",
      expanded: "3",
      otherReason: "00",
    }),
    [
      "Record each variance: its element (Form FNS-245 item O) and its nature (item P). Items O and P are required here",
    ],
  );
});

test("FNS-245 items O and P: each nature must belong to its element, or be one every element takes (98 and 99)", () => {
  assert.deepEqual(variancePairProblems([{ element: "111", nature: "1" }]), []);
  assert.deepEqual(
    variancePairProblems([{ element: "111", nature: "98" }]),
    [],
  );
  assert.deepEqual(variancePairProblems([{ element: "111", nature: "18" }]), [
    "Variance 1: nature 18 is not valid for element 111 (Form FNS-245 item P)",
  ]);
  assert.deepEqual(variancePairProblems(undefined), []);
});

test("FNS-245 items O and P: up to three variances, each with an element from the FNS-380 list and a nature code, and no other field", () => {
  const v = (element: string, nature: string) => ({ element, nature });
  assert.ok(
    NegativeReviewSchema.safeParse({
      ...valid,
      variances: [v("111", "1"), v("140", "98"), v("111", "2")],
    }).success,
  );
  assert.ok(
    !NegativeReviewSchema.safeParse({
      ...valid,
      variances: [v("111", "1"), v("140", "98"), v("111", "2"), v("111", "1")],
    }).success,
    "a fourth variance is refused",
  );
  assert.ok(
    !NegativeReviewSchema.safeParse({ ...valid, variances: [v("999", "1")] })
      .success,
  );
  assert.ok(
    !NegativeReviewSchema.safeParse({ ...valid, variances: [v("111", "999")] })
      .success,
  );
  assert.ok(
    !NegativeReviewSchema.safeParse({
      ...valid,
      variances: [{ element: "111", nature: "1", x: 1 }],
    }).success,
  );
});
