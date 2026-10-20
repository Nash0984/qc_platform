// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds the worksheet line labels for one sample month from that month's rule values, so a label cannot disagree with the calculation.
 * @module domain/lines
 * @see settings/sources/fns-380-worksheet.txt (line numbers)
 * @remarks
 * Data handled: none - labels and rule values only.
 * Access: none - pure computation.
 */
const dollars = (cents: number) =>
  '$' + (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2));
export const lineLabels = (P: {
  earnedDeductionPct: number;
  medStdCents: number;
  excessShelterPct: number;
  netIncomeFactorPct: number;
}): [number, string][] => [
  [1, 'Gross earned income'],
  [9, 'Total gross income'],
  [10, 'Gross income limit'],
  [11, `Earned income deduction (${P.earnedDeductionPct}%)`],
  [12, 'Income after earned deduction'],
  [13, 'Standard deduction'],
  [15, `Medical deduction (over ${dollars(P.medStdCents)}, elderly/disabled)`],
  [17, 'Dependent care deduction'],
  [19, 'Child support paid deduction'],
  [21, 'Homeless shelter deduction'],
  [22, 'Income after other deductions'],
  [23, `${P.excessShelterPct}% of line 22 (if shelter costs)`],
  [24, 'Total shelter costs'],
  [26, 'Excess shelter costs'],
  [27, 'Shelter cap (no elderly/disabled)'],
  [29, 'Shelter deduction allowed'],
  [30, 'Net income'],
  [31, 'Net income limit'],
  [32, 'Thrifty Food Plan (max allotment)'],
  [33, `${P.netIncomeFactorPct}% of net income`],
  [34, 'Allotment'],
];
