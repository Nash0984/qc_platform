// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Numbered SNAP FNS-245 reporting fields, their codes and conditional visibility.
 * @module shared/fns245_fields
 * @see https://snapqcs.fns.usda.gov/Welcome/Doc/FNS-245WithInstructions.pdf
 * @remarks
 * Data handled: public form definitions only.
 * Access: none.
 */
import codes from "../settings/data/fns-245-current-codes.json" with { type: "json" };

const coded = (labels: string[], start = 1, width = 1) =>
  Object.fromEntries(
    labels.map((label, i) => [String(start + i).padStart(width, "0"), label]),
  );

interface Field {
  label: string;
  choices?: Record<string, string>;
  kind?: "date" | "number" | "text" | "narrative";
  optional?: true;
}

const procedural = coded([
  "Required and completed correctly",
  "Required and not completed correctly",
  "Not required",
]);
export const FNS245_FIELDS = {
  stratum: {
    label: "5. Sample stratum (if used)",
    kind: "number",
    optional: true,
  },
  noticeSent: {
    label: "Was the notice sent?",
    choices: { yes: "Yes", no: "No" },
  },
  noticeDate: { label: "6. Notice date", kind: "date" },
  actionDate: { label: "7. Agency action date", kind: "date" },
  actionType: {
    label: "8. Action type",
    choices: coded(["Denied", "Terminated", "Suspended"]),
  },
  classification: {
    label: "9. Case classification",
    choices: coded([
      "Included in error rate",
      "Excluded: processed by SSA worker",
      "Excluded: designated by USDA",
    ]),
  },
  nstrReason: {
    label: "10(b). Why the action is not subject to review",
    choices: coded(
      [
        "Application withdrawn before the agency determined eligibility",
        "Active IPV investigation",
        "IPV investigation scheduled within five months",
        "Pending IPV hearing",
        "Certification period ended without recertification",
        "Removed to correct oversampling",
        "Pending notice without denial of participation",
        "Action listed in error",
        "Action under USDA-authorized disaster certification",
        "Reinstated in time with full benefits for the month",
        "Computer malfunction or error with USDA approval",
        "Later month of a multi-month suspension",
      ],
      1,
      2,
    ),
  },
  finding: { label: "11. Finding", choices: coded(["Valid", "Invalid"]) },
  recordedReason: {
    label: "12(a). Reason in the case record",
    choices: codes.recordedReasons,
  },
  recordedReasonAccuracy: {
    label: "12(b). Accuracy of the recorded reason",
    choices: coded(["Accurate", "Inaccurate", "Insufficient information"]),
  },
  noticeRequirements: {
    label: "13. Notice requirement and whether sent",
    choices: coded([
      "Required and sent",
      "Required and not sent",
      "Not required but sent",
      "Not required and not sent",
    ]),
  },
  noticeLanguage: {
    label: "14(a). Required language",
    choices: coded([
      "All required information included",
      "Required information missing",
      "No notice sent",
    ]),
  },
  noticeClarity: {
    label: "14(b). Specific, clear and understandable",
    choices: coded(["Yes", "No", "No notice sent"]),
  },
  noticeReason: {
    label: "14(c). Reason given on the notice",
    choices: { ...codes.recordedReasons, "00": "No notice sent" },
  },
  noticeReasonAccuracy: {
    label: "14(d). Accuracy of the reason on the notice",
    choices: {
      "11": "Accurate and matches case record",
      "12": "Accurate but does not match",
      "21": "Inaccurate but matches",
      "22": "Inaccurate and does not match",
      "99": "No notice sent",
    },
  },
  missedInterview: {
    label: "15(a). Notice of missed interview",
    choices: procedural,
  },
  requestContact: { label: "15(b). Request for contact", choices: procedural },
  requestVerification: {
    label: "15(c). Request for verification",
    choices: procedural,
  },
  periodicReport: {
    label: "15(d). Periodic report",
    choices: coded([
      "Required and sent",
      "Required and not sent",
      "Not required",
    ]),
  },
  actionTimeliness: {
    label: "16(a). Timeliness of the action",
    choices: coded(["Timely", "Early", "Late"]),
  },
  actionDays: {
    label: "16(b). Days early or late (99 for 99+)",
    kind: "number",
  },
  noticeTimeliness: {
    label: "16(c). Timeliness of the notice",
    choices: coded(["Timely", "Late", "No notice sent"]),
  },
  noticeDays: {
    label: "16(d). Days the notice was late (99 for 99+)",
    kind: "number",
  },
  contact: {
    label: "19. Collateral or household contact",
    choices: coded(
      [
        "No contact",
        "Called a collateral source",
        "Called the household",
        "Wrote to a collateral source",
        "Wrote to the household",
        "Met a collateral source",
        "Met the household",
      ],
      1,
      2,
    ),
  },
  initiatedBy: {
    label: "20. Event that started the action",
    choices: coded(
      [
        "Household reported information",
        "Automated source reported information",
        "Other source reported information",
        "Household applied for assistance",
        "Household filed interim report",
        "Interim report not filed",
        "Application verification not provided",
        "Interim-report verification not provided",
        "Household applied for recertification",
        "Recertification verification not provided",
        "Other",
      ],
      1,
      2,
    ),
  },
  narrative: { label: "V. Explanation of review findings", kind: "narrative" },
} satisfies Record<string, Field>;

export type Fns245Field = keyof typeof FNS245_FIELDS;
export type Fns245Report = Partial<Record<Fns245Field, string>> & {
  variances?: { element: string; nature: string }[];
};
export const FNS245_VARIANCES: Record<
  string,
  { name: string; natures: Record<string, string> }
> = codes.varianceElements;

export function fns245Fields(
  disposition: string | null,
  data: Fns245Report,
): [Fns245Field, Field][] {
  const keys: Fns245Field[] = [
    "stratum",
    "noticeSent",
    ...(data.noticeSent === "yes" ? ["noticeDate" as const] : []),
    "actionDate",
    "actionType",
    "classification",
  ];
  if (disposition === "2") keys.push("nstrReason");
  if (disposition === "1")
    keys.push(
      "finding",
      "recordedReason",
      "recordedReasonAccuracy",
      "noticeRequirements",
      "noticeLanguage",
      "noticeClarity",
      "noticeReason",
      "noticeReasonAccuracy",
      "missedInterview",
      "requestContact",
      "requestVerification",
      "periodicReport",
      "actionTimeliness",
      ...(data.actionTimeliness === "2" || data.actionTimeliness === "3"
        ? ["actionDays" as const]
        : []),
      "noticeTimeliness",
      ...(data.noticeTimeliness === "2" ? ["noticeDays" as const] : []),
      "contact",
      "initiatedBy",
      "narrative",
    );
  return keys.map((key) => [key, FNS245_FIELDS[key]]);
}
