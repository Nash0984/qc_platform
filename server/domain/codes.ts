// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Loads the FNS-380-1 code tables (elements, natures, causes, discovery, occurrence, findings) from codes.json and builds an element-name lookup. Finds the Item 14 cause whose variance is excluded from the error determination from its label. Reads the disposition codes from the code files in settings/data: FNS-380-1 item 7 for an active case and FNS-245 item N for a negative case, and names the codes for a completed and a not complete review. Reads the item 11 case classification codes, and the code lists, limits and fixed values of FNS-380-1 sections 3 to 5 (household schedule), from the code files in settings/data.
 * @module domain/codes
 * @see server/domain/codes.json (FNS-380-1 code tables); settings/data/fns-380-1-codes.json (item 7 disposition); settings/sources/fns-380-1-with-instructions.txt items 7 and 11; settings/data/fns-380-1-sections-3-5-codes.json (items 21 to 61); settings/data/fns-245-codes.json (item N disposition); settings/sources/fns-245-with-instructions.txt item N; 7 CFR 275.12(g); 7 CFR 275.13(e)
 * @remarks
 * Data handled: none - reference code tables only.
 * Access: none - pure lookup.
 */
import { readFileSync } from "node:fs";
import raw from "./codes.json" with { type: "json" };
import type { ScheduleList } from "../../shared/fns380_schedule_fields.js";

export const ELEMS = raw.ELEMS as [string, [number, string][]][];
export const ELNAT = raw.ELNAT as Record<string, number[]>;
export const NAT = raw.NAT as Record<string, string>;
export const CAUSE = raw.CAUSE as Record<string, string>;
/** FNS-380-1 Item 14: the cause whose variance "is excluded from the error determination but must be recorded" (acted on incorrect Federal match information), read from its label in the code list. */
export const EXCLUDED_CAUSE = ((): number => {
  const k = Object.keys(CAUSE).find((c) =>
    /excluded from error determination/i.test(CAUSE[c]),
  );
  if (k === undefined)
    throw new Error(
      "codes.json CAUSE has no cause excluded from the error determination (FNS-380-1 Item 14)",
    );
  return Number(k);
})();
export const CLIENT_C = raw.CLIENT_C;
export const AGENCY_C = raw.AGENCY_C;
export const DISC = raw.DISC as Record<string, string>;
export const OCC = raw.OCC as Record<string, string>;
export const FIND = raw.FIND as Record<string, string>;
const FNS3801 = JSON.parse(
  readFileSync(
    new URL("../../settings/data/fns-380-1-codes.json", import.meta.url),
    "utf8",
  ),
) as {
  disposition: Record<string, string>;
  caseClassification: Record<string, string>;
};
/** FNS-380-1 item 7 disposition codes for an active case, read from the FNS-380-1 code file (settings/sources/fns-380-1-with-instructions.txt, item 7). */
export const DISP = FNS3801.disposition;
/** FNS-380-1 item 11 case classification codes (settings/sources/fns-380-1-with-instructions.txt, item 11). */
export const CASE_CLASSIFICATION = FNS3801.caseClassification;
/** The item 7 codes, in form order. */
export const DISP_CODES = Object.keys(DISP);
/** Item 7 code 1: the review is complete (7 CFR 275.12(g)). */
export const DISP_COMPLETE = "1";
/** Item 7 code 2 and FNS-245 item N code 2: the case is not subject to review (7 CFR 275.12(g)(2), 275.13(e)(2)). */
export const DISP_NOT_SUBJECT = "2";
/** Item 7 code 3: the review is not complete (7 CFR 275.12(g)(1)). 7 CFR 275.16(b)(4) counts this code. */
export const DISP_INCOMPLETE = "3";
/** Codes in words, such as "1 Complete, 2 Not subject to review, 3 Incomplete or 4 Case deselected", for messages staff read. */
const inWords = (codes: Record<string, string>) => {
  const v = Object.entries(codes).map(([k, t]) => `${k} ${t}`);
  return v.length > 1
    ? `${v.slice(0, -1).join(", ")} or ${v.at(-1)}`
    : v.join("");
};
/** The item 7 codes in words, for messages staff read. */
export const DISP_WORDS = inWords(DISP);
/** The FNS-245 code tables for a negative case review, read from settings/data/fns-245-codes.json: item N disposition, item H action type, item J notice, item K recorded reason (Handbook 310 s.1360 Figure 3), item L validity and item M expanded review. */
export const FNS245 = JSON.parse(
  readFileSync(
    new URL("../../settings/data/fns-245-codes.json", import.meta.url),
    "utf8",
  ),
) as Record<
  | "disposition"
  | "actionType"
  | "notice"
  | "reason"
  | "reasonValidity"
  | "expandedReview",
  Record<string, string>
> & {
  /** FNS-245 items O and P: each element's name and the natures item P takes under it; `anyElement` natures apply to every element. */
  variance: {
    element: Record<string, { name: string; natures: Record<string, string> }>;
    anyElement: Record<string, string>;
  };
};
/** FNS-245 item N disposition codes for a negative case (7 CFR 275.13(e)). */
export const NEGATIVE_DISP = FNS245.disposition;
/** The item N codes in words, for messages staff read. */
export const NEGATIVE_DISP_WORDS = inWords(NEGATIVE_DISP);
/** The disposition codes, their words and the form item for a case type: FNS-380-1 item 7 for an active case, FNS-245 item N for a negative case. Both forms use 1 for complete and 3 for not complete. */
export function dispositionCodes(caseType: "Active" | "Negative") {
  return caseType === "Active"
    ? { codes: DISP, words: DISP_WORDS, form: "Form FNS-380-1 item 7" }
    : {
        codes: NEGATIVE_DISP,
        words: NEGATIVE_DISP_WORDS,
        form: "Form FNS-245 item N",
      };
}
export const ELNAME: Record<string, string> = {};
for (const g of ELEMS) for (const e of g[1]) ELNAME[String(e[0])] = e[1];

interface ScheduleFile {
  limits: Record<
    "members" | "incomeMembers" | "incomeSources",
    { value: number }
  >;
  values: Record<
    "uncertifiedMonths" | "ageCap" | "resourceOver" | "resourceUnknown",
    { value: number }
  >;
  items: Record<
    string,
    { codes?: Record<string, string>; fromVehicleCodeAtLeast?: number }
  >;
}
const SCHEDULE = JSON.parse(
  readFileSync(
    new URL(
      "../../settings/data/fns-380-1-sections-3-5-codes.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as ScheduleFile;
/** Item 32(b) takes codes 2 through 8 of item 32(a) (settings/sources/fns-380-1-with-instructions.txt line 1189); the first code is in the code file. */
const SECOND_VEHICLE_FIRST_CODE =
  SCHEDULE.items.secondVehicle.fromVehicleCodeAtLeast ?? Infinity;
/** The code lists the household schedule uses, by list name: items 11 and 21 to 60 of FNS-380-1. Code 1 of item 32(a) ("No vehicles") is not a code of item 32(b). */
export const SCHEDULE_LISTS: Record<ScheduleList, Record<string, string>> = {
  caseClassification: CASE_CLASSIFICATION,
  secondVehicle: Object.fromEntries(
    Object.entries(SCHEDULE.items.vehicle.codes ?? {}).filter(
      ([code]) => Number(code) >= SECOND_VEHICLE_FIRST_CODE,
    ),
  ),
  ...(Object.fromEntries(
    Object.entries(SCHEDULE.items)
      .filter(([, v]) => v.codes)
      .map(([name, v]) => [name, v.codes]),
  ) as Record<
    Exclude<ScheduleList, "caseClassification" | "secondVehicle">,
    Record<string, string>
  >),
};
/** The most people section 4 takes, the most people section 5 takes, and the most income sources each of them has (items 46, 59 and 60 to 67). */
export const SCHEDULE_LIMITS = {
  members: SCHEDULE.limits.members.value,
  incomeMembers: SCHEDULE.limits.incomeMembers.value,
  incomeSources: SCHEDULE.limits.incomeSources.value,
};
/** The form's fixed values: item 22 code for a household not certified for the month, the oldest age item 49 takes, and item 30, 31 and 34 codes for an amount over $99,998 and for an unknown amount. */
export const SCHEDULE_VALUES = {
  uncertifiedMonths: SCHEDULE.values.uncertifiedMonths.value,
  ageCap: SCHEDULE.values.ageCap.value,
  resourceOver: SCHEDULE.values.resourceOver.value,
  resourceUnknown: SCHEDULE.values.resourceUnknown.value,
};
