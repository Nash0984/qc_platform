// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Fills a canonical case's State utility standard from the platform's own State rules for the case's State and sample month, never from an amount the eligibility system supplied; with no rule in force, or without the facts to choose one, it stays unavailable with the reason.
 * @module iee/parameters
 * @see docs/IEE_ADAPTERS_DESIGN.md; 7 CFR 273.9(d)(6)(iii)(D); server/domain/utility.ts
 * @remarks
 * Data handled: household size and age and disability facts of members as already held in the canonical case; nothing is stored here.
 * Access: none - pure computation; reads rules supplied by the caller.
 */
import { has, lack, type CanonicalCase } from "./canonical.js";
import { utilityStandard, type UtilityContext } from "../domain/utility.js";

/**
 * Fills the State's heating and cooling standard utility allowance for a case from the platform's own State rules (the governed rule store, as of the sample month),
 * never from an amount the eligibility system supplied. If the household size or elderly/disabled status is unknown, or the State has no rule in force for that date,
 * the anchor stays unavailable with the reason; no other State or year is used. An anchor the record already carries is left alone.
 */
export function withStateParameters(
  c: CanonicalCase,
  ctx: UtilityContext,
): CanonicalCase {
  if (c.suaAnchorCents.ok) return c;
  if (!c.householdSize.ok)
    return { ...c, suaAnchorCents: lack("household_size_unavailable") };
  if (
    !c.members.length ||
    c.members.some((m) => !m.ageYears.ok || !m.disabled.ok)
  )
    return { ...c, suaAnchorCents: lack("elderly_disabled_unavailable") };
  const ed = c.members.some(
    (m) =>
      (m.ageYears as { value: number }).value >= 60 ||
      (m.disabled as { value: boolean }).value,
  );
  const u = utilityStandard(
    {
      hh: c.householdSize.value,
      ed,
      heatCool: true,
      energyAssistance: false,
      otherUtility: false,
      phone: false,
      region: c.utilityFacts.ok ? c.utilityFacts.value.region : undefined,
    },
    ctx,
  );
  return {
    ...c,
    suaAnchorCents:
      u.status === "resolved" && u.amount !== null
        ? has(u.amount)
        : lack(u.status === "resolved" ? "no_amount" : u.status),
  };
}
