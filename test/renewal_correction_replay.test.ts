// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {
  RenewalReviewCheck,
  RenewalReviewInput,
  RenewalReviewMember,
  RenewalReviewResult,
} from '../contracts/renewal_review.js';
import type {RuleRecord} from '../server/rules/types.js';
import {apiEnv, type Jar} from './support.js';
import {
  allKidsReviewProposals,
  approveRenewalRules,
  proposeRenewalRules,
  renewalProposals,
} from './support/renewal_review.js';

const path = '/api/iee/renewal-review';
const renewalOn = '2026-02-01';
type ReviewEnvironment = Awaited<ReturnType<typeof apiEnv>>;
type MemberResult = RenewalReviewResult['members'][number];

async function review(
  e: ReviewEnvironment,
  reviewer: Jar,
  members: RenewalReviewMember[],
  on = renewalOn,
) {
  const response = await e.call(reviewer, 'POST', path, {
    jurisdiction: 'AL',
    renewalOn: on,
    members,
  } satisfies RenewalReviewInput);
  assert.equal(response.status, 200, JSON.stringify(response.json));
  const result = response.json as RenewalReviewResult & {reviewId: string};
  assert.equal(result.jurisdiction, 'AL');
  assert.equal(result.renewalOn, on);
  assert.deepEqual(
    result.members.map(({member, program}) => ({member, program})),
    members.map(({program}, index) => ({member: index + 1, program})),
  );
  return result;
}

function check(member: MemberResult, kind: RenewalReviewCheck) {
  const found = member.checks.find(c => c.check === kind);
  assert.ok(
    found,
    `Member ${member.member} (${member.program}): missing ${kind} check`,
  );
  return found;
}

async function approveAlabamaMedicaidRules(
  e: ReviewEnvironment,
  proposer: Jar,
  approver: Jar,
) {
  const proposals = renewalProposals.filter(
    r =>
      r.program.toLowerCase() === 'medicaid' &&
      (r.jurisdiction === 'US' || r.jurisdiction === 'AL'),
  );
  for (const parameters of [true, false])
    await approveRenewalRules(
      e,
      approver,
      await proposeRenewalRules(e, proposer, parameters, proposals),
    );
}

function snapshotCaseAndRuleRecords(e: ReviewEnvironment) {
  return Promise.all(
    [
      'cases',
      'case_events',
      'case_results',
      'negative_case_results',
      'iee_cases',
      'iee_extracts',
      'iee_recompute_runs',
      'iee_recompute_results',
      'rule_records',
      'rule_changes',
    ].map(async table => ({
      table,
      rows: (
        await e.db.query<{row: string}>(
          `SELECT to_jsonb(t)::text AS row FROM ${table} t ORDER BY row`,
        )
      ).rows,
    })),
  );
}

async function assertReviewAudit(
  e: ReviewEnvironment,
  reviewIds: string[],
  memberCount: number,
) {
  assert.equal(new Set(reviewIds).size, reviewIds.length);
  const audit = await e.db.query<{resource_id: string; detail: unknown}>(
    `SELECT resource_id, detail::jsonb AS detail FROM audit_log
     WHERE action = 'iee.renewal_review' AND outcome = 'success'
       AND resource_id = ANY($1::text[])
     ORDER BY resource_id`,
    [reviewIds],
  );
  assert.deepEqual(
    audit.rows,
    [...reviewIds].sort().map(resource_id => ({
      resource_id,
      detail: {memberCount},
    })),
  );
}

// Fictional agency records, supplied separately from the policy calculation.
// The correction changes a recorded action or finding, never the source facts.
const medicaid = {
  program: 'medicaid',
  group: 'children',
  medicaidBasis: 'magi',
  householdSize: 2,
  monthlyIncomeDollars: 2633,
  agencyIncomeMet: false,
  reliableDataChecked: true,
  canRenewFromData: true,
  medicaidDecisionMaker: 'state_agency',
  action: 'form_requested',
} satisfies RenewalReviewMember;
const chip = {
  program: 'chip',
  group: 'children',
  householdSize: 2,
  monthlyIncomeDollars: 5717,
  agencyIncomeMet: false,
  reliableDataChecked: true,
  canRenewFromData: false,
  action: 'coverage_ended',
  endReason: 'other',
  noticeSentOn: '2026-02-10',
  actionOn: '2026-02-12',
  noticeBasis: true,
  noticeRights: true,
  reviewStatus: 'pending',
  chipReviewPath: 'program_specific',
  chipReviewStage: 'informal',
  priorDecisionOn: '2026-02-10',
  reviewRequestedOn: '2026-02-11',
  continuationOffered: false,
} satisfies RenewalReviewMember;
const replays = [
  {
    original: medicaid,
    corrected: {
      ...medicaid,
      agencyIncomeMet: true,
      action: 'renewed_ex_parte',
    },
    incomeRuleId: 'medicaid.qc.renewal.income.magi.children',
    incomeCitation: /Alabama Medicaid Agency, Medicaid Income Limits for 2026/,
    procedure: 'ex_parte',
    procedureCitation: /42 CFR § 435\.916\(a\)\(2\)/,
  },
  {
    original: chip,
    corrected: {...chip, agencyIncomeMet: true, continuationOffered: true},
    incomeRuleId: 'chip.qc.renewal.income.children',
    incomeCitation: /ADPH ALL Kids Monthly Income Guidelines/,
    procedure: 'continuation',
    procedureCitation: /42 CFR § 457\.1170 \(June 2, 2024 edition\)/,
  },
] satisfies {
  original: RenewalReviewMember;
  corrected: RenewalReviewMember;
  incomeRuleId: string;
  incomeCitation: RegExp;
  procedure: RenewalReviewCheck;
  procedureCitation: RegExp;
}[];

test('independent Alabama Medicaid and ALL Kids renewal replays verify corrections without writing case records', async t => {
  const e = await apiEnv(cfg => {
    cfg.brand.jurisdictionId = 'AL';
  });
  t.after(() => e.app.close());
  const proposer = await e.signin('policy@demo.example');
  const director = await e.signin('director@demo.example');
  const proposals = [...renewalProposals, ...allKidsReviewProposals].filter(
    r => r.jurisdiction === 'US' || r.jurisdiction === 'AL',
  );
  await approveRenewalRules(
    e,
    director,
    await proposeRenewalRules(e, proposer, true, proposals),
  );
  const proposalIds = await proposeRenewalRules(e, proposer, false, proposals);
  const reviewOne = (member: RenewalReviewMember, on = renewalOn) =>
    review(e, director, [member], on);
  const checkOne = (result: RenewalReviewResult, kind: RenewalReviewCheck) =>
    check(result.members[0], kind);
  for (const {original, procedure} of replays) {
    const pending = await reviewOne(original);
    assert.equal(checkOne(pending, 'income').status, 'not_verified');
    assert.equal(checkOne(pending, procedure).status, 'not_verified');
  }
  await approveRenewalRules(e, director, proposalIds);

  const installed = await e.db.query<{record: RuleRecord}>(
    `SELECT record FROM rule_records
     WHERE seeded_from IS NULL AND status = 'active' AND id LIKE '%.qc.renewal.%'`,
  );
  assert.equal(installed.rows.length, proposals.length);
  for (const {record} of installed.rows) {
    const proposal = proposals.find(
      r => r.id === record.id && r.jurisdiction === record.jurisdiction,
    );
    assert.ok(proposal, `Unexpected installed rule: ${record.id}`);
    assert.deepEqual(record.effective, proposal.effective);
    assert.deepEqual(record.expr, proposal.expr);
    assert.deepEqual(record.value, proposal.value);
    assert.equal(record.source.citation, proposal.source.citation);
    assert.match(record.source.snippetHash ?? '', /^[a-f0-9]{64}$/);
  }

  const before = await snapshotCaseAndRuleRecords(e);
  const reviewIds: string[] = [];
  for (const {
    original,
    corrected,
    incomeRuleId,
    incomeCitation,
    procedure,
    procedureCitation,
  } of replays) {
    const priorDay = await reviewOne(original, '2026-01-31');
    assert.equal(checkOne(priorDay, 'income').status, 'not_verified');
    assert.equal(checkOne(priorDay, 'income').incomeCriterionMet, undefined);

    const first = await reviewOne(original);
    const income = checkOne(first, 'income');
    const action = checkOne(first, procedure);
    assert.equal(income.incomeCriterionMet, true);
    assert.equal(income.status, 'discrepancy');
    assert.equal(action.status, 'discrepancy');
    const programRule = income.rules?.find(r => r.id === incomeRuleId);
    assert.ok(programRule);
    assert.match(programRule.citation, incomeCitation);
    assert.equal(programRule.jurisdiction, 'AL');
    assert.equal(programRule.effectiveFrom, renewalOn);
    assert.equal(programRule.effectiveTo, '2026-12-31');
    const parameterIds = income.rules
      ?.filter(r => r.id.includes('.limit.'))
      .map(r => r.id);
    assert.deepEqual(
      parameterIds?.sort(),
      original.program === 'medicaid'
        ? ['medicaid.qc.renewal.limit.children']
        : [
            'chip.qc.renewal.limit.children',
            'medicaid.qc.renewal.limit.children',
          ],
    );
    assert.match(action.rules?.[0]?.citation ?? '', procedureCitation);

    const again = await reviewOne(corrected);
    assert.deepEqual(checkOne(again, 'income').rules, income.rules);
    assert.deepEqual(checkOne(again, procedure).rules, action.rules);
    assert.equal(checkOne(again, 'income').incomeCriterionMet, true);
    assert.equal(checkOne(again, 'income').status, 'consistent');
    assert.equal(checkOne(again, procedure).status, 'consistent');

    const reproduced = await reviewOne(original);
    assert.deepEqual(reproduced.members, first.members);
    reviewIds.push(
      priorDay.reviewId,
      first.reviewId,
      again.reviewId,
      reproduced.reviewId,
    );
  }
  assert.deepEqual(await snapshotCaseAndRuleRecords(e), before);
  await assertReviewAudit(e, reviewIds, 1);
});

test('a Medicaid renewal form for one household member leaves the other member’s renewal without contact intact', async t => {
  const e = await apiEnv(cfg => {
    cfg.brand.jurisdictionId = 'AL';
  });
  t.after(() => e.app.close());
  const proposer = await e.signin('policy@demo.example');
  const reviewer = await e.signin('director@demo.example');
  await approveAlabamaMedicaidRules(e, proposer, reviewer);

  // Two fictional children in the same household. The review packet has
  // verified income for only one; the other member's amount is unknown.
  const renewed = {
    ...replays[0].corrected,
    householdSize: 3,
  } satisfies RenewalReviewMember;
  const pending = {
    program: 'medicaid',
    group: 'children',
    medicaidBasis: 'magi',
    householdSize: 3,
    reliableDataChecked: true,
    canRenewFromData: false,
    medicaidDecisionMaker: 'state_agency',
    action: 'pending',
  } satisfies RenewalReviewMember;
  const formSent = {
    ...pending,
    action: 'form_requested',
    formSentOn: '2026-02-02',
    formDueOn: '2026-03-04',
    formPrepopulated: true,
  } satisfies RenewalReviewMember;
  const before = await snapshotCaseAndRuleRecords(e);
  const baseline = await review(e, reviewer, [renewed, pending]);
  const [renewedBefore, pendingBefore] = baseline.members;
  assert.equal(check(renewedBefore, 'income').status, 'consistent');
  assert.equal(check(renewedBefore, 'income').incomeCriterionMet, true);
  assert.equal(check(renewedBefore, 'ex_parte').status, 'consistent');
  assert.equal(
    check(renewedBefore, 'ex_parte').rules?.[0]?.id,
    'medicaid.qc.renewal.ex_parte',
  );
  assert.equal(check(renewedBefore, 'renewal_form').status, 'not_applicable');
  assert.equal(check(pendingBefore, 'ex_parte').status, 'not_applicable');
  assert.equal(check(pendingBefore, 'renewal_form').status, 'not_applicable');

  const afterForm = await review(e, reviewer, [renewed, formSent]);
  const [renewedAfter, sentAfter] = afterForm.members;
  assert.deepEqual(renewedAfter, renewedBefore);
  assert.equal(check(sentAfter, 'ex_parte').status, 'consistent');
  assert.equal(check(sentAfter, 'renewal_form').status, 'consistent');
  assert.equal(
    check(sentAfter, 'renewal_form').rules?.[0]?.id,
    'medicaid.qc.renewal.form.magi',
  );

  const undocumented = await review(e, reviewer, [
    renewed,
    {...formSent, canRenewFromData: undefined},
  ]);
  const [renewedUndocumented, sentUndocumented] = undocumented.members;
  assert.deepEqual(renewedUndocumented, renewedBefore);
  assert.equal(check(sentUndocumented, 'ex_parte').status, 'not_verified');
  assert.deepEqual(
    check(sentUndocumented, 'renewal_form'),
    check(sentAfter, 'renewal_form'),
  );
  for (const member of [pendingBefore, sentAfter, sentUndocumented]) {
    const income = check(member, 'income');
    assert.equal(income.status, 'not_verified');
    assert.equal(income.incomeCriterionMet, undefined);
    assert.match(income.message, /Supply the verified income inputs/);
    assert.equal(check(member, 'notice').status, 'not_applicable');
    assert.equal(check(member, 'continuation').status, 'not_applicable');
    assert.ok(member.checks.every(c => c.status !== 'discrepancy'));
  }

  const reversed = await review(e, reviewer, [formSent, renewed]);
  assert.deepEqual(reversed.members, [
    {...sentAfter, member: 1},
    {...renewedAfter, member: 2},
  ]);
  assert.deepEqual(await snapshotCaseAndRuleRecords(e), before);
  await assertReviewAudit(
    e,
    [baseline, afterForm, undocumented, reversed].map(
      result => result.reviewId,
    ),
    2,
  );
});

test('CMS Scenario 1c: a parent’s missed Medicaid renewal deadline does not undo the child’s verified renewal', async t => {
  const e = await apiEnv(cfg => {
    cfg.brand.jurisdictionId = 'AL';
  });
  t.after(() => e.app.close());
  const proposer = await e.signin('policy@demo.example');
  const reviewer = await e.signin('director@demo.example');
  await approveAlabamaMedicaidRules(e, proposer, reviewer);

  // CMS individual-level renewal guidance, Attachment B, Scenario 1c.
  // Replay the no-response stage with fictional dates and Alabama rules,
  // not the illustrative state's income thresholds.
  const child = replays[0].corrected;
  const parentForm = {
    program: 'medicaid',
    group: 'parent_caretaker',
    medicaidBasis: 'magi',
    householdSize: 2,
    reliableDataChecked: true,
    canRenewFromData: false,
    medicaidDecisionMaker: 'state_agency',
    action: 'form_requested',
    formPrepopulated: true,
    formSentOn: '2026-02-02',
    formDueOn: '2026-03-04', // 30 days to respond
  } satisfies RenewalReviewMember;
  const parentClosure = {
    ...parentForm,
    action: 'coverage_ended',
    endReason: 'missing_information',
    noticeSentOn: '2026-03-05',
    actionOn: '2026-03-15', // 10 days after notice, after the form deadline
    noticeBasis: true,
    noticeRights: true,
    noticeAuthority: true,
    noticeContinuation: true,
    noticeException: false,
    reviewStatus: 'none',
  } satisfies RenewalReviewMember;

  const before = await snapshotCaseAndRuleRecords(e);
  const baseline = await review(e, reviewer, [child, parentForm]);
  const [childBefore, parentBefore] = baseline.members;
  assert.equal(check(childBefore, 'income').incomeCriterionMet, true);
  assert.equal(check(childBefore, 'income').status, 'consistent');
  assert.equal(check(childBefore, 'ex_parte').status, 'consistent');
  assert.equal(check(childBefore, 'renewal_form').status, 'not_applicable');
  assert.equal(check(childBefore, 'notice').status, 'not_applicable');
  assert.equal(check(parentBefore, 'renewal_form').status, 'consistent');
  assert.equal(check(parentBefore, 'notice').status, 'not_applicable');

  const recorded = await review(e, reviewer, [child, parentClosure]);
  const [childAfter, parentAfter] = recorded.members;
  assert.deepEqual(childAfter, childBefore);
  assert.equal(check(parentAfter, 'ex_parte').status, 'consistent');
  assert.equal(check(parentAfter, 'income').status, 'not_verified');
  assert.equal(check(parentAfter, 'income').incomeCriterionMet, undefined);
  const form = check(parentAfter, 'renewal_form');
  assert.deepEqual(form, check(parentBefore, 'renewal_form'));
  assert.equal(form.rules?.[0]?.id, 'medicaid.qc.renewal.form.magi');
  const notice = check(parentAfter, 'notice');
  assert.equal(notice.status, 'consistent');
  assert.equal(notice.rules?.[0]?.id, 'medicaid.qc.renewal.notice');
  assert.match(notice.rules[0].citation, /431\.210 and 431\.211/);
  assert.ok(parentAfter.checks.every(c => c.status !== 'discrepancy'));

  const reviewIds = [baseline.reviewId, recorded.reviewId];
  const variants = [
    {
      label: 'closure on the last day to respond, despite ten days’ notice',
      change: {actionOn: '2026-03-04', noticeSentOn: '2026-02-22'},
      discrepancy: 'renewal_form',
    },
    {
      label: 'only 29 days allowed to respond',
      change: {formDueOn: '2026-03-03'},
      discrepancy: 'renewal_form',
    },
    {
      label: 'only nine days of advance notice',
      change: {noticeSentOn: '2026-03-06'},
      discrepancy: 'notice',
    },
    {
      label: 'notice does not explain fair-hearing rights',
      change: {noticeRights: false},
      discrepancy: 'notice',
    },
  ] satisfies {
    label: string;
    change: Partial<RenewalReviewMember>;
    discrepancy: RenewalReviewCheck;
  }[];
  for (const {label, change, discrepancy} of variants) {
    const result = await review(e, reviewer, [
      child,
      {...parentClosure, ...change},
    ]);
    const [childResult, parentResult] = result.members;
    assert.deepEqual(childResult, childBefore, label);
    assert.deepEqual(
      parentResult.checks
        .filter(c => c.status === 'discrepancy')
        .map(c => c.check),
      [discrepancy],
      label,
    );
    assert.deepEqual(
      parentResult.checks.filter(c => c.check !== discrepancy),
      parentAfter.checks.filter(c => c.check !== discrepancy),
      label,
    );
    reviewIds.push(result.reviewId);
  }

  assert.deepEqual(await snapshotCaseAndRuleRecords(e), before);
  await assertReviewAudit(e, reviewIds, 2);
});
