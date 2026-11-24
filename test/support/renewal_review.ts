// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

import {readFileSync} from 'node:fs';
import {chipReviewProposals} from '../../contracts/renewal_rule_proposals.js';
import type {RuleRecord} from '../../server/rules/types.js';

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
