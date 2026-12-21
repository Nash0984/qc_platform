// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The FNS-380-1 household schedule a reviewer enters on an active case: section 1 item 11, section 3 (items 20 to 45), section 4 (up to 16 household members, items 46 to 58) and section 5 (income by member, items 59 to 67). It checks each entry against the code lists and rules in the form instructions (leave blank when not applicable, fill every box with 9 when an amount is unknown, no zero for no information), lists what is missing or does not fit, and builds the case record preview keys. Items 48, 50 and 51 (relationship to the head of household, sex, race) are entered by the reviewer only, are never filled in or inferred, and are not read by any score or model. Items 6, 33 and 68 to 76 are not collected.
 * @module domain/fns380_schedule
 * @see FNS-380-1 items 7, 8, 11, 20 to 61 (settings/sources/fns-380-1-with-instructions.txt)
 * @remarks
 * Data handled: household characteristics by coded answer (relationship to the head of household, sex, race, citizenship status, employment status, age in years, income and resource amounts, deductions, certification dates). Members are identified by a person number only. No name, SSN, date of birth or address. Values are never written to the audit log; the case service records the field name only.
 * Access: none - pure computation; the case service checks who may save the schedule.
 */
import { z } from "zod";
import {
  DISP,
  DISP_COMPLETE,
  SCHEDULE_LIMITS,
  SCHEDULE_LISTS,
  SCHEDULE_VALUES,
} from "./codes.js";
import { parseYmd } from "./deadlines.js";
import {
  HOUSEHOLD_FIELDS,
  INCOME_AMOUNT_LABEL,
  INCOME_PERSON_FIELD,
  INCOME_SOURCE_FIELDS,
  INCOME_TYPE_LABEL,
  MEMBER_FIELDS,
  NINES,
  type HouseholdKey,
  type MemberKey,
  type ScheduleField,
} from "../../shared/fns380_schedule_fields.js";

/** The most people a household can have in the QC figures (the largest household size the case record takes). */
export const MAX_HOUSEHOLD_SIZE = 30;
/** What a reviewer enters for a dollar amount that exists but is not known. The preview turns it into the form's 9s. */
export const UNKNOWN = "unknown" as const;
export type Dollars = number | typeof UNKNOWN;

/** Item 23 code 1, no adjustment: item 24 stays blank (FNS-380-1 item 24, line 1099). */
const NO_ADJUSTMENT = "1";
/** Item 44(a) code 1, no utilities and no LIHEAP: item 44(b) stays blank (item 44, line 1253). */
const NO_UTILITIES = "1";
/** Item 47 code 1: an eligible member entitled to benefits. */
const ELIGIBLE_MEMBER = "1";
/** Item 47 code 99, unknown: the member is not yet known to be disqualified or ineligible, so item 48 is not forced (line 1318). */
const PARTICIPATION_UNKNOWN = "99";
/** Item 48 code 1, head of household. The head is person 1 (items 46 and 48, lines 1313 and 1353). */
const HEAD_OF_HOUSEHOLD = "1";
/** Item 47 code 10 (ABAWD time limit used up) and item 57 code 1: the form asks for both (item 57, line 1529). */
const ABAWD_NOT_ELIGIBLE_PARTICIPATION = "10";
const ABAWD_EXHAUSTED = "1";
/** The head of the household is person 1 (item 46, line 1313). */
export const HEAD_PERSON = 1;
/** Item 8 codes 4 and 5: the household was ineligible, so sections 4 and 5 are skipped (item 8, line 303). */
export const SECTIONS_SKIPPED_ITEM8: readonly number[] = [4, 5];
/** Items that must be entered when item 7 is 2, 3 or 4 (item 7, line 289): items 20 to 29 in section 3 and 46 to 53 in section 4. Item 9 is the allotment under review, and items 68 and 70 are not collected. */
const REQUIRED_HOUSEHOLD_ITEMS: readonly [number, number] = [20, 29];
const REQUIRED_MEMBER_ITEMS: readonly [number, number] = [46, 53];

export interface ScheduleMember {
  personNumber: number;
  participation?: string;
  relationship?: string;
  age?: number;
  sex?: string;
  race?: string;
  citizenship?: string;
  education?: string;
  employmentStatus?: string;
  employmentHours?: string;
  workRegistration?: string;
  employmentTraining?: string;
  abawd?: string;
  dependentCareCost?: Dollars;
}
export interface ScheduleIncomeSource {
  type?: string;
  amount?: Dollars;
}
export interface ScheduleIncome {
  personNumber: number;
  sources: ScheduleIncomeSource[];
}
/** The schedule as the case record holds it. Every item may be blank: a blank is a missing key. */
export interface Schedule {
  caseClassification?: string;
  certificationDate?: string;
  actionType?: string;
  certificationMonths?: number;
  allotmentAdjustment?: string;
  adjustmentAmount?: Dollars;
  householdMembers?: number;
  expeditedService?: string;
  authorizedRepresentative?: string;
  categoricalEligibility?: string;
  reportingRequirement?: string;
  liquidAssets?: Dollars;
  realProperty?: Dollars;
  vehicle?: string;
  secondVehicle?: string;
  otherNonLiquidAssets?: Dollars;
  grossIncome?: Dollars;
  netIncome?: Dollars;
  earnedIncomeDeduction?: Dollars;
  medicalDeduction?: Dollars;
  dependentCareDeduction?: Dollars;
  childSupportDeduction?: Dollars;
  shelterDeduction?: Dollars;
  homeless?: string;
  rentMortgage?: Dollars;
  suaUsage?: string;
  suaProration?: string;
  utilities?: Dollars;
  members?: ScheduleMember[];
  income?: ScheduleIncome[];
}

const named = (f: { item: string; label: string }) =>
  `Item ${f.item} (${f.label})`;
/** The codes of a list in words for a short list, "1 Certification or 2 Recertification"; a long list is on the form. */
const SHORT_LIST = 6;
function codeHint(list: Record<string, string>): string {
  const all = Object.entries(list).map(([c, t]) => `${c} ${t}`);
  return all.length <= SHORT_LIST
    ? `choose ${all.length > 1 ? `${all.slice(0, -1).join(", ")} or ${all.at(-1)}` : all[0]}.`
    : "choose a code from the list.";
}

const isDollars = (v: unknown, min: number): v is Dollars =>
  v === UNKNOWN || (Number.isSafeInteger(v) && (v as number) >= min);
const isWhole = (v: unknown, min: number, max: number): v is number =>
  Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max;
const isRealDay = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  try {
    parseYmd(v);
    return true;
  } catch {
    return false;
  }
};

/** One entry's check, with the message a reviewer reads when it fails. */
function leaf(f: ScheduleField & { noZero?: boolean }): z.ZodType {
  const who = named(f);
  switch (f.kind) {
    case "date":
      return z.custom<string>(isRealDay, {
        error: `${who}: enter a real date.`,
      });
    case "code": {
      const list = SCHEDULE_LISTS[f.list!];
      return z.custom<string>(
        (v) => typeof v === "string" && Object.hasOwn(list, v),
        { error: `${who}: ${codeHint(list)}` },
      );
    }
    case "months":
      return z.custom<number>(
        (v) => isWhole(v, 1, SCHEDULE_VALUES.uncertifiedMonths),
        {
          error: `${who}: enter the number of months, from 1 to ${SCHEDULE_VALUES.uncertifiedMonths}. Enter ${SCHEDULE_VALUES.uncertifiedMonths} for a household that was not certified for the month.`,
        },
      );
    case "count":
      return z.custom<number>((v) => isWhole(v, 0, MAX_HOUSEHOLD_SIZE), {
        error: `${who}: enter a whole number from 0 to ${MAX_HOUSEHOLD_SIZE}. Enter 0 if the household was ineligible.`,
      });
    case "age":
      return z.custom<number>((v) => isWhole(v, 0, SCHEDULE_VALUES.ageCap), {
        error: `${who}: enter a whole number from 0 to ${SCHEDULE_VALUES.ageCap}. Enter 0 for a child under 1 year and ${SCHEDULE_VALUES.ageCap} for anyone ${SCHEDULE_VALUES.ageCap} or older.`,
      });
    case "person":
      return z.custom<number>((v) => isWhole(v, 1, SCHEDULE_LIMITS.members), {
        error: `${who}: enter a person number from 1 to ${SCHEDULE_LIMITS.members}.`,
      });
    case "dollars":
    case "resource": {
      const min = f.noZero ? 1 : 0;
      return z.custom<Dollars>((v) => isDollars(v, min), {
        error: f.noZero
          ? `${who}: enter whole dollars of 1 or more, or "${UNKNOWN}" if the cost is not known. Leave it blank if there is no cost. Do not enter zero.`
          : `${who}: enter whole dollars, or "${UNKNOWN}" if the amount is not known. Leave it blank if you have no information. Do not enter zero for no information.`,
      });
    }
  }
}

/** Item 58 takes no zero (the note before item 46, line 1309). */
const NO_ZERO: readonly string[] = ["dependentCareCost"];
const fieldShape = (fields: Record<string, ScheduleField>, required = "") =>
  Object.fromEntries(
    Object.entries(fields).map(([k, f]) => {
      const one = leaf({ ...f, noZero: NO_ZERO.includes(k) });
      return [k, k === required ? one : one.optional()];
    }),
  );
const memberSchema = z.strictObject(fieldShape(MEMBER_FIELDS, "personNumber"));
const sourceSchema = z.strictObject({
  type: leaf({
    item: INCOME_SOURCE_FIELDS[0].type.item,
    label: INCOME_TYPE_LABEL,
    kind: "code",
    list: "incomeType",
    preview: "",
  }).optional(),
  amount: leaf({
    item: INCOME_SOURCE_FIELDS[0].amount.item,
    label: INCOME_AMOUNT_LABEL,
    kind: "dollars",
    preview: "",
  }).optional(),
});
const incomeSchema = z.strictObject({
  personNumber: leaf(INCOME_PERSON_FIELD),
  sources: z.array(sourceSchema),
});

type Check = (message: string) => void;

/** The rules that look across items. Each message says what to change. */
function crossChecks(s: Schedule, say: Check): void {
  if (
    s.allotmentAdjustment === NO_ADJUSTMENT &&
    s.adjustmentAmount !== undefined
  )
    say(
      "Leave item 24 (amount of allotment adjustment) blank when item 23 is code 1, no adjustment.",
    );
  if (s.suaUsage === NO_UTILITIES && s.suaProration !== undefined)
    say(
      "Leave item 44(b) (proration of the standard utility allowance) blank when item 44(a) is code 1.",
    );
  const members = s.members ?? [];
  const income = s.income ?? [];
  if (members.length > SCHEDULE_LIMITS.members)
    say(
      `Section 4 takes up to ${SCHEDULE_LIMITS.members} people. Put the others on a paper page.`,
    );
  const numbers = members.map((m) => m.personNumber);
  if (new Set(numbers).size !== numbers.length)
    say("Each person in section 4 needs a different person number (item 46).");
  if (members.length && !numbers.includes(HEAD_PERSON))
    say(`Number the head of the household as person ${HEAD_PERSON} (item 46).`);
  for (const m of members) {
    if (m.relationship === undefined) continue;
    const head = m.personNumber === HEAD_PERSON;
    if (m.relationship === HEAD_OF_HOUSEHOLD && !head)
      say(
        `Person ${m.personNumber}: item 48 code ${HEAD_OF_HOUSEHOLD}, head of household, is for person ${HEAD_PERSON} only.`,
      );
    if (head && m.relationship !== HEAD_OF_HOUSEHOLD)
      say(
        `Person ${HEAD_PERSON} is the head of the household, so item 48 for person ${HEAD_PERSON} is code ${HEAD_OF_HOUSEHOLD}.`,
      );
  }
  for (const m of members)
    if (
      m.abawd === ABAWD_EXHAUSTED &&
      m.participation !== ABAWD_NOT_ELIGIBLE_PARTICIPATION
    )
      say(
        `Person ${m.personNumber}: item 57 code ${ABAWD_EXHAUSTED} needs item 47 code ${ABAWD_NOT_ELIGIBLE_PARTICIPATION} first.`,
      );
  if (s.householdMembers === 0 && (members.length || income.length))
    say(
      "Item 25 is 0, so the household was ineligible. Leave sections 4 and 5 empty.",
    );
  if (income.length > SCHEDULE_LIMITS.incomeMembers)
    say(
      `Section 5 takes income for up to ${SCHEDULE_LIMITS.incomeMembers} people. Put the others on a paper page.`,
    );
  const incomeNumbers = income.map((i) => i.personNumber);
  if (new Set(incomeNumbers).size !== incomeNumbers.length)
    say(
      "Each person in section 5 can appear once. Put all of a person’s income on one line (item 59).",
    );
  for (const i of income) {
    if (!numbers.includes(i.personNumber))
      say(
        `Person ${i.personNumber} is in section 5 but not in section 4. Add the person to section 4 first (item 59).`,
      );
    if (i.sources.length > SCHEDULE_LIMITS.incomeSources)
      say(
        `Person ${i.personNumber}: section 5 takes up to ${SCHEDULE_LIMITS.incomeSources} income sources for each person.`,
      );
  }
}

const householdShape = fieldShape(HOUSEHOLD_FIELDS);
/**
 * The schedule on a case. A wrong code, a blank rule broken, a person who is not in section 4 or a household that is ineligible with members listed is refused with a message that names the item.
 * The rules that need the case (item 8 and item 7) are in `scheduleProblems`; item 8 also decides whether sections 4 and 5 are saved (`SECTIONS_SKIPPED_ITEM8`).
 */
export const ScheduleSchema = z
  .strictObject({
    ...householdShape,
    members: z.array(memberSchema).optional(),
    income: z.array(incomeSchema).optional(),
  })
  .superRefine((s, ctx) =>
    crossChecks(s as Schedule, (message) =>
      ctx.addIssue({ code: "custom", message }),
    ),
  ) as unknown as z.ZodType<Schedule>;

/** What the case says about the review, for the checks that need more than the schedule. */
export interface ScheduleContext {
  /** Item 7 code, null until recorded. */
  disposition: string | null;
  /** Item 8 code the computation gives, null when it cannot be worked out. */
  item8: number | null;
  /** True when item 9 (the allotment under review) is on the case. */
  item9Recorded: boolean;
}
const itemNumber = (f: ScheduleField) => Number.parseInt(f.item, 10);
const inRange = (n: number, [from, to]: readonly [number, number]) =>
  n >= from && n <= to;

/** True when the computed item 8 means sections 4 and 5 are skipped. */
export const sectionsSkipped = (item8: number | null): boolean =>
  item8 !== null && SECTIONS_SKIPPED_ITEM8.includes(item8);

/** What the schedule still needs, or has that does not fit the case. An empty list means nothing is missing. Saving does not wait for these: a reviewer enters the schedule over several saves. */
export function scheduleProblems(
  schedule: Schedule | undefined,
  ctx: ScheduleContext,
): string[] {
  const s = schedule ?? {};
  const members = s.members ?? [];
  const out: string[] = [];
  const hasSections = members.length > 0 || (s.income ?? []).length > 0;
  if (sectionsSkipped(ctx.item8) && hasSections)
    out.push(
      `Item 8 is ${ctx.item8}, so sections 4 and 5 are skipped. Remove the members and income.`,
    );
  const notComplete =
    ctx.disposition !== null &&
    Object.hasOwn(DISP, ctx.disposition) &&
    ctx.disposition !== DISP_COMPLETE;
  if (notComplete) {
    const why = `Item 7 is ${ctx.disposition}, so`;
    if (!ctx.item9Recorded)
      out.push(`${why} record item 9, the allotment under review.`);
    for (const [key, f] of Object.entries(HOUSEHOLD_FIELDS) as [
      HouseholdKey,
      ScheduleField,
    ][]) {
      if (!inRange(itemNumber(f), REQUIRED_HOUSEHOLD_ITEMS)) continue;
      if (
        key === "adjustmentAmount" &&
        !["2", "3"].includes(s.allotmentAdjustment ?? "")
      )
        continue;
      if (s[key] === undefined)
        out.push(`${why} enter item ${f.item} (${f.label}).`);
    }
    if (!sectionsSkipped(ctx.item8) && s.householdMembers !== 0) {
      if (!members.length)
        out.push(`${why} enter the household members in section 4.`);
      for (const m of members)
        for (const [key, f] of Object.entries(MEMBER_FIELDS) as [
          MemberKey,
          ScheduleField,
        ][])
          if (
            inRange(itemNumber(f), REQUIRED_MEMBER_ITEMS) &&
            m[key] === undefined
          )
            out.push(
              `${why} enter item ${f.item} (${f.label}) for person ${m.personNumber}.`,
            );
    }
  }
  // Item 48: once any member has a value, one member (person 1) must hold code 1. A disqualified or ineligible member must have a value (line 1302), unless item 7 already asks for every item 46 to 53 above.
  if (!sectionsSkipped(ctx.item8) && s.householdMembers !== 0) {
    if (
      members.some((m) => m.relationship !== undefined) &&
      !members.some((m) => m.relationship === HEAD_OF_HOUSEHOLD)
    )
      out.push(
        `Item 48: enter code ${HEAD_OF_HOUSEHOLD}, head of household, for person ${HEAD_PERSON}.`,
      );
    if (!notComplete)
      for (const m of members)
        if (
          m.relationship === undefined &&
          m.participation !== undefined &&
          m.participation !== ELIGIBLE_MEMBER &&
          m.participation !== PARTICIPATION_UNKNOWN
        )
          out.push(
            `Person ${m.personNumber} is disqualified or ineligible (item 47 code ${m.participation}), so enter item 48 (${MEMBER_FIELDS.relationship.label}).`,
          );
  }
  const eligible = members.filter(
    (m) => m.participation === ELIGIBLE_MEMBER,
  ).length;
  if (
    s.householdMembers !== undefined &&
    s.householdMembers > 0 &&
    members.length > 0 &&
    members.every((m) => m.participation !== undefined) &&
    eligible !== s.householdMembers
  )
    out.push(
      `Item 25 is ${s.householdMembers}, but ${eligible} ${eligible === 1 ? "person is" : "people are"} coded 1 in item 47.`,
    );
  return out;
}

/** The value one item has in the case record preview. A blank is null. */
function recordValue(f: ScheduleField, v: unknown): unknown {
  if (v === undefined) return null;
  if (f.kind === "code") return Number(v);
  if (f.kind === "resource")
    return v === UNKNOWN
      ? SCHEDULE_VALUES.resourceUnknown
      : Math.min(v as number, SCHEDULE_VALUES.resourceOver);
  if (f.kind === "dollars" && v === UNKNOWN) return NINES;
  return v;
}

/** Items 7, 11, 20 to 45 and the members and income lines as the case record would carry them, keyed by item number. A blank item is null. Item 7 is the case's disposition. */
export function schedulePreview(
  schedule: Schedule | undefined,
  ctx: ScheduleContext,
) {
  const s = schedule ?? {};
  const fromTable = (
    fields: Record<string, ScheduleField>,
    from: object,
  ): Record<string, unknown> =>
    Object.fromEntries(
      Object.entries(fields).map(([k, f]) => [
        f.preview,
        recordValue(f, (from as Record<string, unknown>)[k]),
      ]),
    );
  return {
    item7_disposition:
      ctx.disposition === null ? null : Number(ctx.disposition),
    ...fromTable(HOUSEHOLD_FIELDS, s),
    members: (s.members ?? []).map((m) => fromTable(MEMBER_FIELDS, m)),
    income: (s.income ?? []).map((i) => ({
      [INCOME_PERSON_FIELD.preview]: i.personNumber,
      ...Object.fromEntries(
        INCOME_SOURCE_FIELDS.flatMap((f, n) => [
          [
            f.type.preview,
            i.sources[n]?.type === undefined ? null : Number(i.sources[n].type),
          ],
          [
            f.amount.preview,
            i.sources[n]?.amount === undefined
              ? null
              : i.sources[n].amount === UNKNOWN
                ? NINES
                : i.sources[n].amount,
          ],
        ]),
      ),
    })),
    schedule_problems: scheduleProblems(schedule, ctx),
  };
}
