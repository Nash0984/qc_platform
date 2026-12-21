// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Explicit visitor cases curated from the SNAP budget and case-review fixtures.
 * @module practice/case_content
 * @remarks Data handled: invented household income and expense evidence, no real household information.
 * Access: copied only when the verified visitor chooses Start practice; no startup loader.
 * @see test/case_eligibility_fixture.ts; test/case_work_fixture.ts
 */
import type { Inputs } from "../domain/calc.js";

const budget: Inputs = {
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
  initial: true,
  applicationDay: 16,
};

export const PRACTICE_CONTENT_VERSION = "2026-12-04";
// Activation requires an explicit deployment decision after review of this package.
export const PRACTICE_CASES = [
  {
    templateId: "initial-month",
    title: "SNAP initial-month budget",
    sampleMonth: "2026-10",
    summary:
      "One person applies on October 16. The recorded budget has no income or shelter deductions. Non-financial eligibility is outside this budget exercise.",
    evidence: [
      {
        title: "Application extract",
        text: "Application received October 16, 2026. Household size: one. Earned and unearned income: $0. The example reports no medical, dependent-care, child-support, rent, or utility expense.",
      },
      {
        title: "Review boundary",
        text: "Use the initial-month proration rules. Do not treat a budget calculation as proof of residency, identity, citizenship, or other non-financial eligibility.",
      },
    ],
    objective:
      "Inspect the prorated budget and its actual policy citations; explain what the calculation does and does not establish.",
    inputs: budget,
  },
  {
    templateId: "wage-evidence",
    title: "Wage evidence and monthly budgeting",
    sampleMonth: "2026-10",
    summary:
      "The application reports no earnings. An employer record shows a $250 gross payment for one pay period. The monthly amount has not been established.",
    evidence: [
      {
        title: "Application extract",
        text: "The household reported $0 earned income. The budget otherwise has the same one-person, initial-month circumstances as the first exercise.",
      },
      {
        title: "Employer record",
        text: "Observed gross pay: $250. Pay frequency, covered dates, expected future payments, and the correct budgeting method still need confirmation. Do not label one payment as a monthly amount.",
      },
    ],
    objective:
      "Document the discrepancy and request pay-frequency and period evidence before establishing a monthly figure. The calculation remains the reported budget, not a corrected eligibility decision.",
    inputs: budget,
  },
  {
    templateId: "missing-residency",
    title: "Follow up on missing residency evidence",
    sampleMonth: "2026-10",
    summary:
      "The case file does not establish whether the household lives in the reviewing state. The budget alone cannot resolve this missing fact.",
    evidence: [
      {
        title: "Case record",
        text: "The application’s residency statement and any confirming source are missing from this example’s evidence packet.",
      },
      {
        title: "Reviewer task",
        text: "Record what is missing and a usable follow-up path. Do not infer that a household is ineligible because a fact is absent.",
      },
    ],
    objective:
      "Write a specific evidence request and leave eligibility unresolved. No budget calculation is offered for this incomplete-evidence exercise.",
    inputs: null,
  },
] as const;
