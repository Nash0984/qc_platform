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
import {apiEnv} from './support.js';
import {
  allKidsReviewProposals,
  approveRenewalRules,
  proposeRenewalRules,
  renewalProposals,
} from './support/renewal_review.js';

const path = '/api/iee/renewal-review';
const renewalOn = '2026-02-01';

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
  const review = async (member: RenewalReviewMember, on = renewalOn) => {
    const response = await e.call(director, 'POST', path, {
      jurisdiction: 'AL',
      renewalOn: on,
      members: [member],
    } satisfies RenewalReviewInput);
    assert.equal(response.status, 200, JSON.stringify(response.json));
    const result = response.json as RenewalReviewResult & {reviewId: string};
    assert.equal(result.jurisdiction, 'AL');
    assert.equal(result.renewalOn, on);
    assert.equal(result.members.length, 1);
    assert.equal(result.members[0].program, member.program);
    return result;
  };
  const check = (result: RenewalReviewResult, kind: RenewalReviewCheck) => {
    const found = result.members[0].checks.find(c => c.check === kind);
    assert.ok(found, `${result.members[0].program}: missing ${kind} check`);
    return found;
  };
  for (const {original, procedure} of replays) {
    const pending = await review(original);
    assert.equal(check(pending, 'income').status, 'not_verified');
    assert.equal(check(pending, procedure).status, 'not_verified');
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

  const snapshot = async () =>
    Promise.all(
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
  const before = await snapshot();
  const reviewIds: string[] = [];
  for (const {
    original,
    corrected,
    incomeRuleId,
    incomeCitation,
    procedure,
    procedureCitation,
  } of replays) {
    const priorDay = await review(original, '2026-01-31');
    assert.equal(check(priorDay, 'income').status, 'not_verified');
    assert.equal(check(priorDay, 'income').incomeCriterionMet, undefined);

    const first = await review(original);
    const income = check(first, 'income');
    const action = check(first, procedure);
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

    const again = await review(corrected);
    assert.deepEqual(check(again, 'income').rules, income.rules);
    assert.deepEqual(check(again, procedure).rules, action.rules);
    assert.equal(check(again, 'income').incomeCriterionMet, true);
    assert.equal(check(again, 'income').status, 'consistent');
    assert.equal(check(again, procedure).status, 'consistent');

    const reproduced = await review(original);
    assert.deepEqual(reproduced.members, first.members);
    reviewIds.push(
      priorDay.reviewId,
      first.reviewId,
      again.reviewId,
      reproduced.reviewId,
    );
  }
  assert.equal(new Set(reviewIds).size, reviewIds.length);
  assert.deepEqual(await snapshot(), before);
  const audit = await e.db.query<{resource_id: string; detail: unknown}>(
    `SELECT resource_id, detail::jsonb AS detail FROM audit_log
     WHERE action = 'iee.renewal_review' AND outcome = 'success'
       AND resource_id = ANY($1::text[])`,
    [reviewIds],
  );
  assert.deepEqual(audit.rows.map(r => r.resource_id).sort(), reviewIds.sort());
  for (const row of audit.rows) assert.deepEqual(row.detail, {memberCount: 1});
});
