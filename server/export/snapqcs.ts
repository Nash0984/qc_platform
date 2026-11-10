// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds and validates the SNAP-QCS "380 variable length format" upload file for one case type, fiscal year and state. Each case carries its stored FNS-380-1 item 7 disposition; a case coded other than complete carries no finding or error amount. Validation lists every problem, including an unknown disposition and text fields longer than their field, so the caller can refuse with the list before a file is built.
 * @module export/snapqcs
 * @see snapqcs.fns.usda.gov/Get380Schema.aspx (named in this file); FNS-380-1 items 7 to 10 (settings/sources/fns-380-1-with-instructions.txt)
 * @remarks
 * Data handled: Review number, case number, reviewer and supervisor staff reference numbers, dates, disposition, finding and dollar amounts; no client names, SSN, DOB or address. Protection: none; the file is plain text, and the layout is marked unverified until tested against a SNAP-QCS test upload.
 * Access: enforced by caller (transmittal approval); this file does no permission check.
 */

/**
 * SNAP-QCS "380 variable length format" upload file.
 * Source: snapqcs.fns.usda.gov/Get380Schema.aspx (schema page, database version 10.17 as fetched).
 * Structure as published: header row $Active or $Negative; one block per review identified by its 6-digit review number;
 * fields written as {fieldId}value (list fields {fieldId:rowidx}value); trailer $TRAIL$fiscalYear$jurisdictionFips$jurisdictionName$reviewCount.
 * One file = one case type, one fiscal year, one state. Escapes: \n newline, \{ brace, \\ backslash.
 * UNVERIFIED: exact line layout, date format and code lists. Validate against a SNAP-QCS test upload before any real submission.
 */
import {DISP_CODES, DISP_COMPLETE, DISP_WORDS} from '../domain/codes.js';

export interface ExportCase {
  reviewNo: string;
  caseNumber: string;
  lac: string;
  sampleMonth: string; // MMYYYY
  reviewer: string;
  supervisor: string;
  assignedDate: string;
  completedDate: string;
  clearedDate: string;
  /** FNS-380-1 item 7 code. */
  disposition: string;
  /** Item 8, for a complete review (disposition 1) only. */
  item8: number | null;
  /** Item 9. */
  allotment: number;
  /** Item 10, for a complete review (disposition 1) only. */
  errorAmount: number | null;
}

const FIELD_MAX: Record<string, number> = {
  '380.A.CaseNumber': 10,
  '380.A.LAC': 3,
  '380.A.SampleMonth': 6,
  '380.A.Reviewer': 50,
  '380.A.Supervisor': 50,
  '380.A.AssignedDate': 10,
  '380.A.CompletedDate': 10,
  '380.A.ClearedDate': 10,
  '380.D.Disposition': 1,
  '380.D.Finding': 1,
  '380.D.Allotment': 4,
  '380.D.ErrorAmount': 4,
};

/** Free-text fields checked against FIELD_MAX before any file is built, with the words used in the error. */
const TEXT_FIELDS: [keyof ExportCase, string, string][] = [
  ['caseNumber', '380.A.CaseNumber', 'case number'],
  ['lac', '380.A.LAC', 'local agency code'],
  ['reviewer', '380.A.Reviewer', 'reviewer staff reference number'],
  ['supervisor', '380.A.Supervisor', 'supervisor staff reference number'],
];

export function esc(v: string) {
  return v.replace(/\\/g, '\\\\').replace(/\{/g, '\\{').replace(/\n/g, '\\n');
}
const mdy = (iso: string) =>
  iso ? `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}` : '';

/** FNS-380-1 item 7: items 8 and 10 are entered for a complete review only. */
function dispositionProblems(c: ExportCase): string[] {
  if (!DISP_CODES.includes(c.disposition))
    return [`Review ${c.reviewNo}: disposition must be one of ${DISP_WORDS}`];
  if (c.disposition === DISP_COMPLETE)
    return c.item8 === null || ![1, 2, 3, 4].includes(c.item8)
      ? [`Review ${c.reviewNo}: finding must be 1-4`]
      : [];
  return c.item8 !== null || c.errorAmount !== null
    ? [
        `Review ${c.reviewNo}: a review that is not complete has no finding or error amount`,
      ]
    : [];
}

/** A missing value is left out of the file, so only a value that is there can be too long. */
function textProblems(c: ExportCase): string[] {
  return TEXT_FIELDS.flatMap(([key, id, name]) => {
    const v = c[key];
    return typeof v === 'string' && v.length > FIELD_MAX[id]
      ? [
          `Review ${c.reviewNo}: ${name} is longer than ${FIELD_MAX[id]} characters`,
        ]
      : [];
  });
}

function caseProblems(c: ExportCase, seen: Set<string>): string[] {
  const errs: string[] = [];
  if (!/^\d{6}$/.test(c.reviewNo))
    errs.push(`Review ${c.reviewNo}: review number must be 6 digits`);
  // LAC format and field width are independent constraints. A value longer
  // than three digits must report both problems rather than hiding either.
  if (!/^\d{3}$/.test(c.lac))
    errs.push(`Review ${c.reviewNo}: local agency code must be three digits`);
  if (seen.has(c.reviewNo))
    errs.push(`Review ${c.reviewNo}: duplicate review number`);
  seen.add(c.reviewNo);
  if (!c.clearedDate) errs.push(`Review ${c.reviewNo}: not cleared`);
  if (!/^\d{6}$/.test(c.sampleMonth))
    errs.push(`Review ${c.reviewNo}: sample month must be MMYYYY`);
  errs.push(...dispositionProblems(c));
  if (c.allotment > 9999 || (c.errorAmount ?? 0) > 9999)
    errs.push(`Review ${c.reviewNo}: dollar amounts exceed the 4-digit field`);
  errs.push(...textProblems(c));
  return errs;
}

export function validateExport(
  cases: ExportCase[],
  fy: number,
  jurisdictionFips: string,
): string[] {
  const errs: string[] = [];
  if (!/^\d{2}$/.test(jurisdictionFips))
    errs.push('Jurisdiction FIPS code must be two digits');
  if (!(fy >= 2000 && fy <= 2100)) errs.push('Fiscal year is invalid');
  const seen = new Set<string>();
  for (const c of cases) errs.push(...caseProblems(c, seen));
  return errs;
}

/** A missing number is left out of the file: items 8 and 10 for a review that is not complete. */
const optional = (n: number | null) =>
  n === null ? '' : String(Math.round(n));

/** The field lines for one case. An empty value is left out; a value longer than its field stops the file. */
function caseLines(c: ExportCase): string[] {
  const f: [string, string][] = [
    ['380.A.CaseNumber', c.caseNumber],
    ['380.A.LAC', c.lac],
    ['380.A.SampleMonth', c.sampleMonth],
    ['380.A.Reviewer', c.reviewer],
    ['380.A.AssignedDate', mdy(c.assignedDate)],
    ['380.A.CompletedDate', mdy(c.completedDate)],
    ['380.A.Supervisor', c.supervisor],
    ['380.A.ClearedDate', mdy(c.clearedDate)],
    ['380.D.Disposition', c.disposition],
    ['380.D.Finding', optional(c.item8)],
    ['380.D.Allotment', String(Math.round(c.allotment))],
    ['380.D.ErrorAmount', optional(c.errorAmount)],
  ];
  return f.flatMap(([id, v]) => {
    if (v === null || v === undefined || v === '') return [];
    if (v.length > (FIELD_MAX[id] ?? 7000))
      throw new Error(
        `Review ${c.reviewNo}: ${id} exceeds ${FIELD_MAX[id]} characters`,
      );
    return [`{${id}}${esc(v)}`];
  });
}

export function buildUpload(
  cases: ExportCase[],
  o: {
    caseType: 'Active' | 'Negative';
    fy: number;
    jurisdictionFips: string;
    jurisdictionName: string;
  },
): string {
  const errs = validateExport(cases, o.fy, o.jurisdictionFips);
  if (errs.length) throw new Error('Export blocked:\n' + errs.join('\n'));
  const lines: string[] = [`$${o.caseType}`];
  for (const c of cases) lines.push(c.reviewNo, ...caseLines(c));
  lines.push(
    `$TRAIL$${o.fy}$${o.jurisdictionFips}$${o.jurisdictionName}$${cases.length}`,
  );
  return lines.join('\n') + '\n';
}
