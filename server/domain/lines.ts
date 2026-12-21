// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds the worksheet line labels for one sample month from that month's rule values, so a label cannot disagree with the calculation. Also holds `usd`, the one place server text turns whole cents into dollars.
 * @module domain/lines
 * @see settings/sources/fns-380-worksheet.txt (line numbers)
 * @remarks
 * Data handled: none - labels and rule values only.
 * Access: none - pure computation.
 */
/** Whole cents as screen text: $1,183 with no cents, $1,183.50 with cents. The one place server text turns cents into dollars. */
export const usd = (cents: number): string =>
  (cents < 0 ? "-" : "") +
  "$" +
  (Math.abs(cents) / 100).toLocaleString("en-US", {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
export const lineLabels = (P: {
  earnedDeductionPct: number;
  medStdCents: number;
  excessShelterPct: number;
  netIncomeFactorPct: number;
}): [number, string][] => [
  [1, "Gross earned income"],
  [9, "Total gross income"],
  [10, "Gross income limit"],
  [11, `Earned income deduction (${P.earnedDeductionPct}%)`],
  [12, "Income after earned deduction"],
  [13, "Standard deduction"],
  [15, `Medical deduction (over ${usd(P.medStdCents)}, elderly/disabled)`],
  [17, "Dependent care deduction"],
  [19, "Child support paid deduction"],
  [21, "Homeless shelter deduction"],
  [22, "Income after other deductions"],
  [23, `${P.excessShelterPct}% of line 22 (if shelter costs)`],
  [24, "Total shelter costs"],
  [26, "Excess shelter costs"],
  [27, "Shelter cap (no elderly/disabled)"],
  [29, "Shelter deduction allowed"],
  [30, "Net income"],
  [31, "Net income limit"],
  [32, "Thrifty Food Plan (max allotment)"],
  [33, `${P.netIncomeFactorPct}% of net income`],
  [34, "Allotment"],
];
