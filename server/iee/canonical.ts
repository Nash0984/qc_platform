// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The canonical case model (version 1) every eligibility-system (IEE) extract is mapped into: each fact is a value or unavailable with a reason, money is whole cents, and each field records whether its layout was seen (S), seen only in JAWN's schema (J) or required with no layout seen (R).
 * @module iee/canonical
 * @see docs/IEE_ADAPTERS_DESIGN.md
 * @remarks
 * Data handled: Household size, earned and unearned income and expense amounts in whole cents, yes/no facts and member age in years, keyed by a keyed digest of the case number; no names, case numbers, addresses, dates of birth or identifiers.
 * Access: none - pure data definitions.
 */
import { z } from "zod";

/** A value the source supplied, or the reason it is not available. Nothing is ever defaulted. */
export type Fact<T> = { ok: true; value: T } | { ok: false; reason: string };
export const has = <T>(v: T): Fact<T> => ({ ok: true, value: v });
export const lack = <T = never>(reason: string): Fact<T> => ({
  ok: false,
  reason,
});

const factOf = <S extends z.ZodTypeAny>(s: S) =>
  z.union([
    z.object({ ok: z.literal(true), value: s }),
    z.object({ ok: z.literal(false), reason: z.string().min(1) }),
  ]);
const cents = z.number().int().nonnegative();
const unavailable = lack<never>("not_supplied");

export const CANONICAL_VERSION = 1 as const;

export const memberSchema = z.object({
  seq: z.number().int().positive(),
  ageYears: factOf(z.number().int().min(0).max(130)),
  disabled: factOf(z.boolean()),
  abawd: factOf(z.boolean()),
});

export const caseSchema = z.object({
  version: z.literal(CANONICAL_VERSION),
  /** Keyed digest of the IEE case number: the platform never holds the number itself. */
  caseKey: z.string().min(8),
  program: z.string().min(1),
  /** The eligibility worker's id in the State's system, when the extract carries one. Pre-sample QA counts reviews per worker by it. */
  workerRef: z.string().trim().min(1).max(80).optional(),
  householdSize: factOf(z.number().int().positive()),
  members: z.array(memberSchema).max(30),
  earnedCents: factOf(cents),
  unearnedCents: factOf(cents),
  medicalCents: factOf(cents),
  dependentCareCents: factOf(cents),
  childSupportCents: factOf(cents),
  rentCents: factOf(cents),
  utilityCents: factOf(cents),
  homeless: factOf(z.boolean()),
  homelessActual: factOf(z.boolean()),
  categorical: factOf(z.boolean()),
  bbce: factOf(z.boolean()),
  expedited: factOf(z.boolean()),
  initialMonth: factOf(z.boolean()),
  monthsSinceCert: factOf(z.number().int().nonnegative()),
  married: factOf(z.boolean()),
  children: factOf(z.boolean()),
  utilityFacts: factOf(
    z.object({
      heatCool: z.boolean(),
      energyAssistance: z.boolean(),
      otherUtility: z.boolean(),
      phone: z.boolean(),
      region: z.string().optional(),
    }),
  ),
  suaAnchorCents: factOf(cents.nullable()),
  /** Every income and deduction amount on the record, one per source. */
  reportedAmountsCents: factOf(z.array(cents)),
  /** What the agency certified. Compared with, never fed to, the recompute. */
  agencyAllotmentCents: factOf(cents),
  agencyMonthlyIncomeCents: factOf(cents),
  /** Provenance per canonical field: S seen in a real layout, J JAWN schema only, R required with no layout seen. */
  provenance: z.record(z.string(), z.enum(["S", "J", "R"])).default({}),
});
export type CanonicalCase = z.infer<typeof caseSchema>;
/** The case fields an extract mapping may fill: each caseSchema field that holds a fact. Read from caseSchema, so a new fact field needs no second list; caseKey, members, provenance and the other fields are never mappable. */
export const MAPPABLE_CASE_FIELDS: ReadonlySet<string> = new Set(
  Object.entries(caseSchema.shape)
    .filter(([, s]) => s.safeParse(unavailable).success)
    .map(([k]) => k),
);
export type Member = z.infer<typeof memberSchema>;

/** A case with every fact unavailable; mappers fill what the source supplied. */
export function emptyCase(caseKey: string, program = "SNAP"): CanonicalCase {
  const u = unavailable;
  return {
    version: CANONICAL_VERSION,
    caseKey,
    program,
    householdSize: u,
    members: [],
    earnedCents: u,
    unearnedCents: u,
    medicalCents: u,
    dependentCareCents: u,
    childSupportCents: u,
    rentCents: u,
    utilityCents: u,
    homeless: u,
    homelessActual: u,
    categorical: u,
    bbce: u,
    expedited: u,
    initialMonth: u,
    monthsSinceCert: u,
    married: u,
    children: u,
    utilityFacts: u,
    suaAnchorCents: u,
    reportedAmountsCents: u,
    agencyAllotmentCents: u,
    agencyMonthlyIncomeCents: u,
    provenance: {},
  };
}
