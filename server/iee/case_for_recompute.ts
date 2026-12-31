// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Turns a canonical IEE case into the shapes the platform's own engine reads (calc inputs, the Recheck flagged cases list's certified facts, the agency's figures) and compares the engine's recompute with the agency's allotment. Missing facts are listed, never defaulted, and the agency's figure never feeds the recompute.
 * @module iee/case_for_recompute
 * @see docs/IEE_ADAPTERS_DESIGN.md; 7 CFR 273.9
 * @remarks
 * Data handled: Household earned and unearned income and expense amounts in whole cents, and yes/no facts; nothing is stored here.
 * Access: none - pure computation; the caller decides who may use it.
 */
import type { Inputs } from "../domain/calc.js";
import type { CertFacts } from "../domain/second_look_features.js";
import type { CanonicalCase, Fact } from "./canonical.js";

export type Converted<T> =
  { ok: true; value: T } | { ok: false; needs: string[] };

const val = <T>(f: Fact<T>): T | null => (f.ok ? f.value : null);

/** Elderly or disabled: any member 60+ or disabled. Unavailable unless every member's age and disability status is known. */
function elderlyDisabled(c: CanonicalCase): Fact<boolean> {
  if (!c.members.length) return { ok: false, reason: "no_members" };
  let any = false;
  for (const m of c.members) {
    if (!m.ageYears.ok || !m.disabled.ok)
      return { ok: false, reason: "member_age_or_disability_unavailable" };
    if (m.ageYears.value >= 60 || m.disabled.value) any = true;
  }
  return { ok: true, value: any };
}

/** The inputs calc() reads, from the IEE's raw facts only (never its certified allotment). Lists every missing fact. */
export function toInputs(c: CanonicalCase): Converted<Inputs> {
  const ed = elderlyDisabled(c);
  const need: [string, Fact<unknown>][] = [
    ["householdSize", c.householdSize],
    ["earnedCents", c.earnedCents],
    ["unearnedCents", c.unearnedCents],
    ["medicalCents", c.medicalCents],
    ["dependentCareCents", c.dependentCareCents],
    ["childSupportCents", c.childSupportCents],
    ["rentCents", c.rentCents],
    ["utilityCents", c.utilityCents],
    ["homeless", c.homeless],
    ["categorical", c.categorical],
    ["elderlyDisabled", ed],
  ];
  const needs = need.filter(([, f]) => !f.ok).map(([n]) => n);
  if (needs.length) return { ok: false, needs };
  const g = <T>(f: Fact<T>) => (f as { value: T }).value;
  const inputs: Inputs = {
    hh: g(c.householdSize),
    ed: g(ed),
    cat: g(c.categorical),
    earned: g(c.earnedCents),
    unearned: g(c.unearnedCents),
    medical: g(c.medicalCents),
    depcare: g(c.dependentCareCents),
    child: g(c.childSupportCents),
    rent: g(c.rentCents),
    util: g(c.utilityCents),
    homeless: g(c.homeless),
  };
  if (c.homelessActual.ok) inputs.homelessActual = c.homelessActual.value;
  // An initial month is prorated from the day the household applied (7 CFR 273.10(a)(1)(ii)). The extract has no such day, so calc() would return the full month.
  // Say the figure is unavailable instead of recomputing a wrong one.
  if (c.initialMonth.ok && c.initialMonth.value)
    return { ok: false, needs: ["applicationDay"] };
  if (c.initialMonth.ok) inputs.initial = c.initialMonth.value;
  if (c.utilityFacts.ok) inputs.uf = c.utilityFacts.value;
  return { ok: true, value: inputs };
}

/** Facts the screen reads beyond calc(). Anything the source did not supply stays null/undefined, so only its own features become unavailable. */
export function toCertFacts(c: CanonicalCase): CertFacts {
  const memberAbawd =
    c.members.length &&
    c.members.every((m) => m.abawd.ok) &&
    (!c.householdSize.ok || c.members.length === c.householdSize.value)
      ? c.members.map((m) => (m.abawd as { value: boolean }).value)
      : null;
  return {
    monthsSinceCert: val(c.monthsSinceCert),
    expedited: val(c.expedited),
    memberAbawd,
    married: val(c.married),
    children: val(c.children),
    bbce: val(c.bbce),
    suaAnchorCents: val(c.suaAnchorCents),
    reportedAmountsCents: val(c.reportedAmountsCents),
    authorizedAllotmentCents: val(c.agencyAllotmentCents),
  };
}

/** The agency's own figures, for comparison with the recompute. Null when not supplied. */
export function toAgencyFigures(c: CanonicalCase): {
  allotmentCents: number | null;
  monthlyIncomeCents: number | null;
} {
  return {
    allotmentCents: val(c.agencyAllotmentCents),
    monthlyIncomeCents: val(c.agencyMonthlyIncomeCents),
  };
}

export type Comparison =
  | { status: "unavailable"; needs: string[] }
  | {
      status: "match" | "variance";
      recomputedCents: number;
      agencyCents: number;
      differenceCents: number;
    };
/** Recompute from raw facts and compare with the agency's allotment. A difference is a variance to examine, not an error finding. */
export function compareAllotment(
  c: CanonicalCase,
  recompute: (i: Inputs) => number,
): Comparison {
  const i = toInputs(c);
  if (!i.ok) return { status: "unavailable", needs: i.needs };
  const a = toAgencyFigures(c).allotmentCents;
  if (a === null)
    return { status: "unavailable", needs: ["agencyAllotmentCents"] };
  const r = recompute(i.value);
  return {
    status: r === a ? "match" : "variance",
    recomputedCents: r,
    agencyCents: a,
    differenceCents: r - a,
  };
}
