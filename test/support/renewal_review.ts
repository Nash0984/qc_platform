// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Supplies policy bundle fixtures and renewal rule proposal helpers for tests.
 * @module support/renewal_review
 * @remarks
 * Data handled: checked-in policy proposals, synthetic rules, and test-session information.
 * Access: isolated test environment only.
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chipReviewProposals} from '../../contracts/renewal_rule_proposals.js';
import type {RuleRecord} from '../../server/rules/types.js';
import type {apiEnv, Jar} from '../support.js';

const bundle = JSON.parse(
  readFileSync(
    new URL(
      '../../portal/assets/medicaid-chip-renewal-rule-proposals.json',
      import.meta.url,
    ),
    'utf8',
  ),
) as {rules: RuleRecord[]};
export const renewalProposals = bundle.rules;
export const allKidsReviewProposals: RuleRecord[] = chipReviewProposals(
  JSON.parse(
    readFileSync(
      new URL(
        '../../portal/assets/alabama-all-kids-review.json',
        import.meta.url,
      ),
      'utf8',
    ),
  ) as Parameters<typeof chipReviewProposals<RuleRecord['source']>>[0],
).rules;

export async function proposeRenewalRules(
  e: Awaited<ReturnType<typeof apiEnv>>,
  proposer: Jar,
  parameters: boolean,
  records: RuleRecord[] = renewalProposals,
) {
  const ids: string[] = [];
  for (const record of records.filter(
    r => (r.kind === 'parameter') === parameters,
  )) {
    const response = await e.call(proposer, 'POST', '/api/rule-changes', {
      record,
      reason:
        'Exercise this proposal in the isolated synthetic renewal review.',
    });
    assert.equal(
      response.status,
      200,
      `${record.id}: ${JSON.stringify(response.json)}`,
    );
    ids.push((response.json as {id: string}).id);
  }
  return ids;
}

export async function approveRenewalRules(
  e: Awaited<ReturnType<typeof apiEnv>>,
  approver: Jar,
  ids: string[],
) {
  for (const id of ids) {
    const response = await e.call(
      approver,
      'POST',
      `/api/rule-changes/${id}/decide`,
      {
        approve: true,
        note: 'Approve for this isolated synthetic renewal review only.',
      },
    );
    assert.equal(
      response.status,
      200,
      `${id}: ${JSON.stringify(response.json)}`,
    );
    assert.equal((response.json as {status: string}).status, 'approved');
  }
}
