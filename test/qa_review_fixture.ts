// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Starts one drawn QA review in tests, assigned to the named test reviewer, and returns its case and review ids.
 * @module qa_review_fixture
 * @remarks
 * Data handled: isolated test records only.
 * Access: none - test helper.
 */
import type { Principal } from "../server/policy/permissions.js";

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
/** A supervisor starts one drawn QA review assigned to the named reviewer and gets back its case. */
export async function startQaReview(
  w: {
    P: (role: "supervisor") => Promise<Principal>;
    reviewerId: string;
    qa: {
      reviews(
        p: Principal,
        period: string,
      ): Promise<{ reviews: { id: string; caseRef: string }[] }>;
    };
    reviews: {
      start(p: Principal, id: string, b: unknown): Promise<{ caseId: string }>;
    };
  },
  period: string,
  caseRef: string,
  office = "North",
  program = "SNAP",
) {
  const sup = await w.P("supervisor");
  const rv = (await w.qa.reviews(sup, period)).reviews.find(
    (r) => r.caseRef === caseRef,
  )!;
  const { caseId } = await w.reviews.start(sup, rv.id, {
    reviewerId: w.reviewerId,
    caseNumber: caseRef,
    type: "Active",
    office,
    head: "Test household",
    program,
    participation: "Participating",
    ew: QA_EW,
  });
  return { caseId, reviewId: rv.id };
}
