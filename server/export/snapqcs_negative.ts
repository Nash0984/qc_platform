// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Serializes cleared FNS-245 reviews in the current SNAP-QCS negative upload layout.
 * @module export/snapqcs_negative
 * @see https://snapqcs.fns.usda.gov/Get380Schema.aspx
 * @remarks
 * Data handled: identifying review numbers, case references, coded findings and narrative; no FNS-245 section I fields.
 * Access: caller enforces transmittal permissions; does not submit files.
 */
import { DISP_CODES } from "../domain/codes.js";
import {
  fns245Problems,
  reportableFns245,
} from "../domain/fns245_reporting.js";
import type { Fns245Field, Fns245Report } from "../../shared/fns245_fields.js";
import { esc, mdy } from "./snapqcs.js";

export interface NegativeExportCase {
  reviewNo: string;
  caseNumber: string;
  lac: string;
  sampleMonth: string; // YYYY-MM
  disposition: string;
  report: Fns245Report;
}

const IDS = {
  stratum: "5",
  actionType: "8",
  classification: "9",
  nstrReason: "10b",
  finding: "11",
  recordedReason: "12a",
  recordedReasonAccuracy: "12b",
  noticeRequirements: "13",
  noticeLanguage: "14a",
  noticeClarity: "14b",
  noticeReason: "14c",
  noticeReasonAccuracy: "14d",
  missedInterview: "15a",
  requestContact: "15b",
  requestVerification: "15c",
  periodicReport: "15d",
  actionTimeliness: "16a",
  actionDays: "16b",
  noticeTimeliness: "16c",
  noticeDays: "16d",
  contact: "19.1",
  initiatedBy: "20.1",
  narrative: "V",
} as const satisfies Partial<Record<Fns245Field, string>>;

interface Options {
  fy: number;
  jurisdictionFips: string;
  jurisdictionName: string;
}

export function validateNegativeExport(
  cases: NegativeExportCase[],
  options: Options,
): string[] {
  const errors: string[] = [];
  if (!/^\d{2}$/.test(options.jurisdictionFips))
    errors.push("Jurisdiction FIPS code must be two digits.");
  if (
    !options.jurisdictionName.trim() ||
    /[$\r\n]/.test(options.jurisdictionName)
  )
    errors.push("Jurisdiction name must fit on the upload trailer.");
  if (!Number.isInteger(options.fy) || options.fy < 2000 || options.fy > 2100)
    errors.push("Fiscal year is invalid.");
  if (!cases.length)
    errors.push("The upload needs at least one negative review.");
  const reviewNumbers = new Set<string>();
  for (const c of cases) {
    const problems = fns245Problems(c.report, c.disposition);
    if (!DISP_CODES.includes(c.disposition))
      problems.push("Use an FNS-245 item 10(a) disposition.");
    if (!/^\d{6}$/.test(c.reviewNo))
      problems.push("Review number must be six digits.");
    if (reviewNumbers.has(c.reviewNo))
      problems.push("Duplicate review number.");
    reviewNumbers.add(c.reviewNo);
    if (
      !c.caseNumber.trim() ||
      c.caseNumber.length > 10 ||
      // eslint-disable-next-line no-control-regex -- Case references are printable single-line fields.
      /[\u0000-\u001f\u007f]/u.test(c.caseNumber)
    )
      problems.push("Case number must contain 1–10 printable characters.");
    if (!/^\d{3}$/.test(c.lac))
      problems.push("Enter a three-digit local agency code.");
    const [year, month] = c.sampleMonth.split("-").map(Number);
    if (
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(c.sampleMonth) ||
      year + (month >= 10 ? 1 : 0) !== options.fy
    )
      problems.push("Sample month does not match the upload fiscal year.");
    errors.push(...problems.map((p) => `Review ${c.reviewNo}: ${p}`));
  }
  return errors;
}

function negativeLines(c: NegativeExportCase): string[] {
  const report = reportableFns245(c.report, c.disposition);
  const fields: [string, string][] = [
    ["2", c.caseNumber],
    ["3", c.lac],
    ["4", c.sampleMonth.replace("-", "")],
    ["6", report.noticeSent === "no" ? "99/99/9999" : mdy(report.noticeDate!)],
    ["7", mdy(report.actionDate!)],
    ["10a", c.disposition],
  ];
  for (const key of Object.keys(IDS) as (keyof typeof IDS)[]) {
    const value = report[key];
    if (value !== undefined) fields.push([IDS[key], value]);
  }
  report.variances?.forEach(({ element, nature }, i) => {
    fields.push([`17.${i + 1}`, element], [`18.${i + 1}`, nature]);
  });
  return [
    c.reviewNo,
    ...fields.map(([id, value]) => `{245.${id}}${esc(value)}`),
  ];
}

export function buildNegativeUpload(
  cases: NegativeExportCase[],
  options: Options,
): string {
  const problems = validateNegativeExport(cases, options);
  if (problems.length)
    throw new Error(`Export blocked:\n${problems.join("\n")}`);
  return [
    "$Negative",
    ...cases.flatMap(negativeLines),
    `$TRAIL$${options.fy}$${options.jurisdictionFips}$${options.jurisdictionName}$${cases.length}`,
    "",
  ].join("\n");
}
