// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the FNS-245 findings of a negative case review: the item H, J, L and M codes against the stored instructions, the item K reason codes against Handbook 310 (2026) Figure 3, the items a completed review still lacks, the valid or invalid finding under s.1350.2 and the three outcomes of 7 CFR 275.13(c)(1) as stored, and that only FNS-245 codes can be saved.
 * @module negative_review.test
 * @see FNS-245 items H to N; Handbook 310 s.1350, s.1360; 7 CFR 275.13(c)(1)
 * @remarks
 * Data handled: none - FNS-245 code values only.
 * Access: none - pure computation.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FNS245} from '../server/domain/codes.js';
import {
  NegativeReviewSchema,
  negativeFinding,
  negativeReviewProblems,
} from '../server/domain/negative_review.js';

const source = (name: string) =>
  readFileSync(new URL(`../settings/sources/${name}`, import.meta.url), 'utf8')
    .replace(/ﬁ/g, 'fi')
    .replace(/ﬂ/g, 'fl')
    .replace(/[–’]/g, m => (m === '–' ? '-' : "'"));
const flat = (s: string) => s.replace(/\s+/g, ' ');
const instructions = flat(source('fns-245-with-instructions.txt'));
const item = (from: string, to: string) =>
  instructions.slice(instructions.indexOf(from), instructions.indexOf(to));

test('FNS-245 items H, J, L and M are the codes in the stored instructions', () => {
  for (const [table, from, to] of [
    [FNS245.actionType, 'ITEM H. Action Type', 'ITEM I.'],
    [FNS245.notice, 'ITEM J. Notice Requirement', 'ITEM K.'],
    [FNS245.reasonValidity, 'ITEM L. Validity of Recorded Reason', 'ITEM M.'],
    [FNS245.expandedReview, 'ITEM M. Result of Expanded Review', 'ITEM N.'],
  ] as const) {
    const block = item(from, to);
    assert.ok(block.length > 0, from);
    for (const [k, label] of Object.entries(table))
      assert.ok(block.includes(`${k} - ${label}`), `${from}: ${k} ${label}`);
  }
});

test('the recorded reason codes are the codes in Handbook 310 (2026) s.1360 Figure 3, 1 to 33 and 99', () => {
  const hb = source('fna-handbook-310-2026.txt');
  const fig = flat(
    hb.slice(
      hb.indexOf('Figure 3: Examples of Acceptable Documentation'),
      hb.indexOf('1370 Transmission of Negative Case Findings to FNA,'),
    ),
  );
  assert.deepEqual(Object.keys(FNS245.reason), [
    ...Array.from({length: 33}, (_, i) => String(i + 1)),
    '99',
  ]);
  for (const [k, label] of Object.entries(FNS245.reason)) {
    // The figure prints each reason in a narrow column beside its example, so a long reason breaks across lines: the code and first word are checked in place, the other words anywhere in the figure.
    const words = label.split(' ');
    assert.ok(fig.includes(`${k} ${words[0]}`), `${k} ${words[0]}`);
    for (const w of words) assert.ok(fig.includes(w), `${k}: ${w}`);
  }
});

const valid = {actionType: '1', notice: '1', reason: '11', reasonValid: '1'};

test('Handbook 310 s.1350.2: an action is valid only with a valid reason and a correct notice', () => {
  assert.equal(negativeFinding(valid), 'valid');
  assert.equal(negativeFinding({...valid, notice: '2'}), 'invalid');
  assert.equal(negativeFinding({...valid, reasonValid: '2'}), 'invalid');
  assert.equal(
    negativeFinding({...valid, reasonValid: '2', expanded: '1'}),
    'valid',
    'a review beyond the record found the recorded reason correct',
  );
  assert.equal(
    negativeFinding({
      ...valid,
      reasonValid: '2',
      expanded: '2',
      otherReason: '8',
    }),
    'invalid',
    'valid for a reason the agency did not give is invalid, because the notice must match the reason',
  );
  assert.equal(
    negativeFinding({...valid, reasonValid: '2', expanded: '3'}),
    'invalid',
  );
  assert.equal(
    negativeFinding({...valid, notice: '2', reasonValid: '2', expanded: '1'}),
    'invalid',
    'a wrong notice makes the action invalid whatever the reason',
  );
});

test('REV-26: 7 CFR 275.13(c)(1) as stored decides the three outcomes: verified from the record, verified by contact, and not verified', () => {
  const cfr = flat(source('ecfr-7cfr-275.xml'));
  for (const quote of [
    'A negative case shall be considered valid if the reviewer is able to verify through documentation in the household case record that a household was correctly denied, suspended, or terminated from the program in accordance with the reason for the action given by the State agency in the notice.',
    'the QC reviewer may contact the household or a collateral contact to verify the correctness of the specific negative action under review.',
    "If the reviewer is unable to verify the correctness of the State agency's decision to deny, suspend, or terminate the case for the specific reason given for the action, the negative case shall be considered invalid.",
  ])
    assert.ok(cfr.includes(quote), quote);
  // Verified from the case record: item L code 1.
  assert.equal(negativeFinding(valid), 'valid');
  // The record does not verify it (item L code 2); a contact beyond the record verifies the reason given (item M code 1).
  assert.equal(
    negativeFinding({...valid, reasonValid: '2', expanded: '1'}),
    'valid',
  );
  // Not verified for the specific reason given: no review beyond the record, one that found it invalid, or one that found another reason.
  for (const expanded of [undefined, '3', '2'])
    assert.equal(
      negativeFinding({
        ...valid,
        reasonValid: '2',
        ...(expanded ? {expanded} : {}),
        ...(expanded === '2' ? {otherReason: '8'} : {}),
      }),
      'invalid',
      `item M ${expanded ?? 'blank'}`,
    );
});

test('a completed negative review lists each FNS-245 item it still lacks', () => {
  assert.deepEqual(negativeReviewProblems(undefined), [
    'Record the action type (Form FNS-245 item H)',
    'Record whether the notice met the rules (Form FNS-245 item J)',
    'Record the reason the agency gave (Form FNS-245 item K)',
    'Record whether that reason is valid (Form FNS-245 item L)',
  ]);
  assert.deepEqual(negativeReviewProblems(valid), []);
  assert.deepEqual(negativeReviewProblems({...valid, expanded: '1'}), [
    'Leave item M empty when the reason is valid (Form FNS-245 item L code 1)',
  ]);
  assert.deepEqual(
    negativeReviewProblems({...valid, reasonValid: '2', expanded: '2'}),
    [
      'Record the other reason the action was valid for (Form FNS-245 item M(b))',
    ],
  );
  // FNS-245 item M: "Go to Item N if an expanded review was not done", so a blank item M with item L code 2 is complete and the action is invalid.
  assert.deepEqual(negativeReviewProblems({...valid, reasonValid: '2'}), []);
  assert.equal(negativeFinding({...valid, reasonValid: '2'}), 'invalid');
  assert.deepEqual(negativeReviewProblems({...valid, otherReason: '8'}), [
    'Leave item M(b) empty unless item M is code 2',
  ]);
});

test('only FNS-245 codes can be saved, and no other field', () => {
  assert.ok(NegativeReviewSchema.safeParse(valid).success);
  assert.ok(!NegativeReviewSchema.safeParse({...valid, reason: '34'}).success);
  assert.ok(!NegativeReviewSchema.safeParse({...valid, notice: '3'}).success);
  assert.ok(!NegativeReviewSchema.safeParse({...valid, extra: '1'}).success);
});
