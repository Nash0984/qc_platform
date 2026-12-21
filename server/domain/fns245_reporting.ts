// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Validates and selects the current FNS-245 answers frozen when a negative QC case is cleared.
 * @module domain/fns245_reporting
 * @see https://snapqcs.fns.usda.gov/Welcome/Doc/FNS-245WithInstructions.pdf
 * @remarks
 * Data handled: coded review facts, dates and findings narrative. Do not include household identifiers in the narrative.
 * Access: case service and SNAP-QCS exporter; no external reads or writes.
 */
import { z } from "zod";
import {
  FNS245_FIELDS,
  FNS245_VARIANCES,
  fns245Fields,
  type Fns245Field,
  type Fns245Report,
} from "../../shared/fns245_fields.js";

const entries = Object.entries(FNS245_FIELDS) as [
  Fns245Field,
  { label: string; choices?: Record<string, string>; kind?: string },
][];
const date = z.iso.date();
const variance = z.strictObject({
  element: z.string().refine((v) => Object.hasOwn(FNS245_VARIANCES, v)),
  nature: z
    .string()
    .regex(/^\d{3}$/)
    .refine((v) =>
      Object.values(FNS245_VARIANCES).some((e) => Object.hasOwn(e.natures, v)),
    ),
});
const fieldSchema = (
  label: string,
  choices?: Record<string, string>,
  kind?: string,
) =>
  choices
    ? z
        .string()
        .refine((v) => Object.hasOwn(choices, v), `Choose a code for ${label}.`)
    : kind === "date"
      ? date
      : kind === "narrative"
        ? z
            .string()
            .trim()
            .max(7000)
            // eslint-disable-next-line no-control-regex -- Reject control characters other than tab and line feed in an upload field.
            .regex(/^[^\u0000-\u0008\u000b-\u001f\u007f]*$/u)
        : z.string().regex(/^\d{1,2}$/);

const fields = {} as Record<Fns245Field, z.ZodOptional<z.ZodType<string>>>;
for (const [key, { label, choices, kind }] of entries)
  fields[key] = fieldSchema(label, choices, kind).optional();

export const Fns245ReportSchema = z.strictObject({
  ...fields,
  variances: z.array(variance).max(3).optional(),
});

/** Empty fields may be saved while editing; no incomplete form may be frozen or exported. */
export function fns245Problems(
  value: unknown,
  disposition: string | null,
): string[] {
  const parsed = Fns245ReportSchema.safeParse(value ?? {});
  if (!parsed.success)
    return parsed.error.issues.map(
      (i) => `Correct FNS-245 ${i.path.join(".")}.`,
    );
  const data = parsed.data;
  const errors = fns245Fields(disposition, data)
    .filter(([key, spec]) => !spec.optional && !data[key])
    .map(([, spec]) => `Record FNS-245 ${spec.label}.`);
  if (data.stratum && !/^\d{2}$/.test(data.stratum))
    errors.push("Enter the sample stratum as two digits.");
  if (disposition !== "1") return errors;
  if (data.finding === "2" && !data.variances?.length)
    errors.push(
      "Record at least one element and nature code for an invalid finding.",
    );
  if (data.finding === "1" && data.recordedReasonAccuracy === "2")
    errors.push("An inaccurate recorded reason requires an invalid finding.");
  if (
    data.finding === "1" &&
    (data.noticeRequirements === "2" ||
      data.noticeLanguage === "2" ||
      data.noticeClarity === "2" ||
      ["12", "21", "22"].includes(data.noticeReasonAccuracy ?? ""))
  )
    errors.push(
      "A missing required notice or a deficient notice requires an invalid finding.",
    );
  if (
    data.noticeSent &&
    data.noticeRequirements &&
    (data.noticeSent === "yes") !== ["1", "3"].includes(data.noticeRequirements)
  )
    errors.push("Item 13 must agree with whether a notice was sent.");
  const noNotice = data.noticeSent === "no";
  for (const [key, absent] of [
    ["noticeLanguage", "3"],
    ["noticeClarity", "3"],
    ["noticeReason", "00"],
    ["noticeReasonAccuracy", "99"],
    ["noticeTimeliness", "3"],
  ] as const) {
    if (data.noticeSent && data[key] && (data[key] === absent) !== noNotice)
      errors.push(
        `${FNS245_FIELDS[key].label} must agree with whether a notice was sent.`,
      );
  }
  if (
    data.noticeSent === "yes" &&
    data.noticeReason &&
    data.recordedReason &&
    data.noticeReasonAccuracy &&
    data.recordedReason !== "00" &&
    (data.noticeReason === data.recordedReason) !==
      ["11", "21"].includes(data.noticeReasonAccuracy)
  )
    errors.push(
      "Item 14(d) must agree with whether the notice reason matches the case record.",
    );
  for (const key of ["actionDays", "noticeDays"] as const)
    if (
      fns245Fields(disposition, data).some(([k]) => k === key) &&
      data[key] &&
      Number(data[key]) === 0
    )
      errors.push(`${FNS245_FIELDS[key].label} must be between 1 and 99.`);
  return errors;
}

/** Do not freeze or export answers belonging to an inapplicable branch. */
export function reportableFns245(
  data: Fns245Report,
  disposition: string,
): Fns245Report {
  const selected = Object.fromEntries(
    fns245Fields(disposition, data).flatMap(([key]) =>
      data[key] === undefined ? [] : [[key, data[key]]],
    ),
  );
  return {
    ...selected,
    ...(disposition === "1" && data.variances?.length
      ? { variances: data.variances }
      : {}),
  };
}
