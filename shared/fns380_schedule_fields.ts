// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Names the FNS-380-1 items a reviewer enters on the household schedule (sections 1, 3, 4 and 5): the item number, the plain label, the kind of entry, the code list it uses and the key it has in the case record preview. The server and the web app both read it, so a label or a key changes in one place.
 * @module shared/fns380_schedule_fields
 * @see FNS-380-1 items 11, 20 to 61
 * @remarks
 * Data handled: public form definitions only (the names of the relationship to the head of household, sex, race, age, employment, income, resources and citizenship status items); no case values. No name, SSN, date of birth or address.
 * Access: none.
 */

/** The code lists in settings/data/fns-380-1-sections-3-5-codes.json, and item 11 in settings/data/fns-380-1-codes.json. */
export type ScheduleList =
  | "caseClassification"
  | "actionType"
  | "allotmentAdjustment"
  | "expeditedService"
  | "authorizedRepresentative"
  | "categoricalEligibility"
  | "reportingRequirement"
  | "vehicle"
  | "secondVehicle"
  | "homeless"
  | "suaUsage"
  | "suaProration"
  | "participation"
  | "relationship"
  | "sex"
  | "race"
  | "citizenship"
  | "education"
  | "employmentStatus"
  | "employmentHours"
  | "workRegistration"
  | "employmentTraining"
  | "abawd"
  | "incomeType";

/**
 * How an item is entered.
 * `date`: a real day. `code`: one code of its list. `months`, `count` and `age`: whole numbers.
 * `dollars`: whole dollars, or "unknown" (every box 9). `resource`: dollars with the form's codes for an amount over $99,998 and for an unknown amount.
 * `person`: a person number.
 */
export type ScheduleKind =
  | "date"
  | "code"
  | "months"
  | "count"
  | "age"
  | "dollars"
  | "resource"
  | "person";

export interface ScheduleField {
  /** The item number on the form. */
  item: string;
  label: string;
  kind: ScheduleKind;
  list?: ScheduleList;
  /** The key the item has in the case record preview. */
  preview: string;
}

/** Items 11 and 20 to 45: the household as a whole. Keys are the names in the case record. */
export const HOUSEHOLD_FIELDS = {
  caseClassification: {
    item: "11",
    label: "Case classification",
    kind: "code",
    list: "caseClassification",
    preview: "item11_case_classification",
  },
  certificationDate: {
    item: "20",
    label: "Most recent certification action, effective date",
    kind: "date",
    preview: "item20_certification_date",
  },
  actionType: {
    item: "21",
    label: "Type of action",
    kind: "code",
    list: "actionType",
    preview: "item21_action_type",
  },
  certificationMonths: {
    item: "22",
    label: "Length of certification period, in months",
    kind: "months",
    preview: "item22_certification_months",
  },
  allotmentAdjustment: {
    item: "23",
    label: "Allotment adjustment",
    kind: "code",
    list: "allotmentAdjustment",
    preview: "item23_allotment_adjustment",
  },
  adjustmentAmount: {
    item: "24",
    label: "Amount of allotment adjustment",
    kind: "dollars",
    preview: "item24_adjustment_amount",
  },
  householdMembers: {
    item: "25",
    label: "Number of household members",
    kind: "count",
    preview: "item25_household_members",
  },
  expeditedService: {
    item: "26",
    label: "Receipt of expedited service",
    kind: "code",
    list: "expeditedService",
    preview: "item26_expedited_service",
  },
  authorizedRepresentative: {
    item: "27",
    label: "Authorized representative used at application",
    kind: "code",
    list: "authorizedRepresentative",
    preview: "item27_authorized_representative",
  },
  categoricalEligibility: {
    item: "28",
    label: "Categorical eligibility status",
    kind: "code",
    list: "categoricalEligibility",
    preview: "item28_categorical_eligibility",
  },
  reportingRequirement: {
    item: "29",
    label: "Reporting requirement",
    kind: "code",
    list: "reportingRequirement",
    preview: "item29_reporting_requirement",
  },
  liquidAssets: {
    item: "30",
    label: "Liquid assets",
    kind: "resource",
    preview: "item30_liquid_assets",
  },
  realProperty: {
    item: "31",
    label: "Real property, not the home",
    kind: "resource",
    preview: "item31_real_property",
  },
  vehicle: {
    item: "32(a)",
    label: "Vehicle",
    kind: "code",
    list: "vehicle",
    preview: "item32a_vehicle",
  },
  secondVehicle: {
    item: "32(b)",
    label: "Status of second vehicle",
    kind: "code",
    list: "secondVehicle",
    preview: "item32b_second_vehicle",
  },
  otherNonLiquidAssets: {
    item: "34",
    label: "Other non-liquid assets",
    kind: "resource",
    preview: "item34_other_nonliquid_assets",
  },
  grossIncome: {
    item: "35",
    label: "Gross countable income, monthly",
    kind: "dollars",
    preview: "item35_gross_income",
  },
  netIncome: {
    item: "36",
    label: "Net countable income, monthly",
    kind: "dollars",
    preview: "item36_net_income",
  },
  earnedIncomeDeduction: {
    item: "37",
    label: "Earned income deduction",
    kind: "dollars",
    preview: "item37_earned_income_deduction",
  },
  medicalDeduction: {
    item: "38",
    label:
      "Medical expenses, only the part over the standard medical deduction",
    kind: "dollars",
    preview: "item38_medical_deduction",
  },
  dependentCareDeduction: {
    item: "39",
    label: "Dependent care deduction",
    kind: "dollars",
    preview: "item39_dependent_care_deduction",
  },
  childSupportDeduction: {
    item: "40",
    label:
      "Child support deduction, only if used instead of the income exclusion",
    kind: "dollars",
    preview: "item40_child_support_deduction",
  },
  shelterDeduction: {
    item: "41",
    label: "Shelter deduction",
    kind: "dollars",
    preview: "item41_shelter_deduction",
  },
  homeless: {
    item: "42",
    label: "Homeless",
    kind: "code",
    list: "homeless",
    preview: "item42_homeless",
  },
  rentMortgage: {
    item: "43",
    label: "Rent or mortgage billed",
    kind: "dollars",
    preview: "item43_rent_mortgage",
  },
  suaUsage: {
    item: "44(a)",
    label: "Use of the standard utility allowance (SUA)",
    kind: "code",
    list: "suaUsage",
    preview: "item44a_sua_usage",
  },
  suaProration: {
    item: "44(b)",
    label: "Proration of the standard utility allowance",
    kind: "code",
    list: "suaProration",
    preview: "item44b_sua_proration",
  },
  utilities: {
    item: "45",
    label: "Utilities, the SUA used or the actual amount billed",
    kind: "dollars",
    preview: "item45_utilities",
  },
} as const satisfies Record<string, ScheduleField>;
export type HouseholdKey = keyof typeof HOUSEHOLD_FIELDS;

/** Section 4: one household member. Items 48, 50 and 51 (relationship to the head of household, sex, race) are entered by the reviewer only and are never filled in from other facts. The platform reports them to FNS and does not use them as an input to any score or model (`DEMOGRAPHICS_NOTE`). */
export const MEMBER_FIELDS = {
  personNumber: {
    item: "46",
    label: "Person number",
    kind: "person",
    preview: "item46_person_number",
  },
  participation: {
    item: "47",
    label: "SNAP program participation",
    kind: "code",
    list: "participation",
    preview: "item47_participation",
  },
  relationship: {
    item: "48",
    label: "Relationship to head of household",
    kind: "code",
    list: "relationship",
    preview: "item48_relationship",
  },
  age: {
    item: "49",
    label: "Age in years",
    kind: "age",
    preview: "item49_age",
  },
  sex: {
    item: "50",
    label: "Sex",
    kind: "code",
    list: "sex",
    preview: "item50_sex",
  },
  race: {
    item: "51",
    label: "Race",
    kind: "code",
    list: "race",
    preview: "item51_race",
  },
  citizenship: {
    item: "52",
    label: "Citizenship status",
    kind: "code",
    list: "citizenship",
    preview: "item52_citizenship",
  },
  education: {
    item: "53",
    label: "Educational level",
    kind: "code",
    list: "education",
    preview: "item53_education",
  },
  employmentStatus: {
    item: "54",
    label: "Employment, status (first box)",
    kind: "code",
    list: "employmentStatus",
    preview: "item54_employment_status",
  },
  employmentHours: {
    item: "54",
    label: "Employment, hours worked (second box)",
    kind: "code",
    list: "employmentHours",
    preview: "item54_employment_hours",
  },
  workRegistration: {
    item: "55",
    label: "SNAP work registration status",
    kind: "code",
    list: "workRegistration",
    preview: "item55_work_registration",
  },
  employmentTraining: {
    item: "56",
    label: "SNAP employment and training (E&T) program status",
    kind: "code",
    list: "employmentTraining",
    preview: "item56_employment_training",
  },
  abawd: {
    item: "57",
    label: "ABAWD status",
    kind: "code",
    list: "abawd",
    preview: "item57_abawd",
  },
  dependentCareCost: {
    item: "58",
    label: "Dependent care cost",
    kind: "dollars",
    preview: "item58_dependent_care_cost",
  },
} as const satisfies Record<string, ScheduleField>;
export type MemberKey = keyof typeof MEMBER_FIELDS;

/** Section 5: the person number (item 59) and each of up to four income sources (items 60 to 67). */
export const INCOME_PERSON_FIELD = {
  item: "59",
  label: "Person number",
  kind: "person",
  preview: "item59_person_number",
} as const satisfies ScheduleField;
/** The item numbers and preview keys of income sources 1 to 4. */
export const INCOME_SOURCE_FIELDS = [
  {
    type: { item: "60", preview: "item60_income_type" },
    amount: { item: "61", preview: "item61_amount" },
  },
  {
    type: { item: "62", preview: "item62_income_type" },
    amount: { item: "63", preview: "item63_amount" },
  },
  {
    type: { item: "64", preview: "item64_income_type" },
    amount: { item: "65", preview: "item65_amount" },
  },
  {
    type: { item: "66", preview: "item66_income_type" },
    amount: { item: "67", preview: "item67_amount" },
  },
] as const;
export const INCOME_TYPE_LABEL = "Income type";
export const INCOME_AMOUNT_LABEL = "Gross monthly amount";

/** Where the preview puts an unknown dollar amount: the form says to fill every box with 9, and the box count is not in the stored form text. */
export const NINES = "all 9s";
/** What the case record preview shows for an item with no entry. */
export const NOT_RECORDED = "Not recorded";
/** The preview value as text: a blank is "Not recorded". */
export const recordText = (v: unknown): string =>
  v === null || v === undefined || v === "" ? NOT_RECORDED : plain(v);
/** An entry as text: a string or a number as it is, anything else as nothing. */
export const plain = (v: unknown): string =>
  typeof v === "string" || typeof v === "number" || typeof v === "boolean"
    ? String(v)
    : "";

/** The member keys for items 48, 50 and 51. No score, model or SNAP QC review-prioritization feature reads them (test/schedule_demographics_not_model_inputs.test.ts). */
export const DEMOGRAPHIC_KEYS = [
  "relationship",
  "sex",
  "race",
] as const satisfies readonly MemberKey[];
/** What the case page tells the reviewer about items 48, 50 and 51. The test checks that it says the items are not used to score or rank cases. */
export const DEMOGRAPHICS_NOTE =
  "Items 48, 50 and 51 (relationship to the head of household, sex and race) are reported to FNS because the form asks for them. The platform does not use them to score or rank cases, or to prioritize SNAP QC cases for human review.";

/** Items on the form that this schedule does not collect, with the reason. The case record preview lists them so no one takes a blank for a decision. */
export const NOT_COLLECTED: [string, string][] = [
  ["6", "The stratum codes are not set up."],
  ["33", "Countable vehicle assets are not entered here."],
  ["68 to 76", "Section 6 is reserved coding."],
];
