// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Starts one drawn QA review in tests, assigned to the first demo reviewer, and returns its case and review ids.
 * @module qa_review_fixture
 * @remarks
 * Data handled: synthetic test data only.
 * Access: none - test helper.
 */
import type {Principal} from '../server/policy/permissions.js';

const QA_EW = {
  hh: 2,
  ed: false,
  cat: true,
  earned: 150000,
  unearned: 0,
  medical: 0,
  depcare: 0,
  child: 0,
  rent: 80000,
  util: 15000,
  homeless: false,
};
/** A supervisor starts one drawn QA review (assigned to reviewer1) and gets back its case. The world needs `P`, `qa` (QaSamplingService), `reviews` (QaReviewService) and `seeded`. */
export async function startQaReview(
  w: {
    P: (email: string) => Promise<Principal>;
    qa: {
      reviews(
        p: Principal,
        period: string,
      ): Promise<{reviews: {id: string; caseRef: string}[]}>;
    };
    reviews: {
      start(p: Principal, id: string, b: unknown): Promise<{caseId: string}>;
    };
    seeded: {ids: Record<string, string>};
  },
  period: string,
  caseRef: string,
  office = 'North',
) {
  const sup = await w.P('supervisor@demo.example');
  const rv = (await w.qa.reviews(sup, period)).reviews.find(
    r => r.caseRef === caseRef,
  )!;
  const {caseId} = await w.reviews.start(sup, rv.id, {
    reviewerId: w.seeded.ids['reviewer1@demo.example'],
    caseNumber: caseRef,
    type: 'Active',
    office,
    head: 'Synthetic household',
    program: 'SNAP',
    participation: 'Participating',
    ew: QA_EW,
  });
  return {caseId, reviewId: rv.id as string};
}
