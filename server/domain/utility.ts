// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Looks up the State standard utility allowance for a household from the State rules as of a date, returning the figure and the rule that gave it, or saying why it cannot. It never guesses or falls back to another State or year; all money is whole cents.
 * @module domain/utility
 * @see 7 CFR 273.9(d)(6)(iii)(D); P.L. 119-21; State rules snap.state.* and snap.sua.liheap_requires_elderly_disabled
 * @remarks
 * Data handled: none - household facts (size, utility flags) only; no direct identifiers.
 * Access: none - pure computation; reads rules supplied by the caller.
 */
/**
 * The amount in `Inputs.util` that goes into the FNS-380 shelter line is still the reviewer's; this is what it is checked against.
 * No dollar figure or policy condition lives here. All money is whole cents.
 */
import { evaluate } from "../rules/evaluate.js";
import {
  RuleError,
  type Scope,
  type Tier,
  type TraceEntry,
} from "../rules/types.js";
import type { RuleSet } from "../rules/ruleset.js";

export interface UtilityFacts {
  /** Household size. */
  hh: number;
  /** The household has an elderly or disabled member. */
  ed: boolean;
  /** The household incurs heating or cooling costs of its own. */
  heatCool: boolean;
  /** The household received, or had made on its behalf, a LIHEAP or similar payment of more than $20 in the current or the preceding 12 months (7 CFR 273.9(d)(6)(iii)(D)). */
  energyAssistance: boolean;
  /** The household has a utility cost other than heating, cooling and telephone. */
  otherUtility: boolean;
  /** The household has a telephone cost. */
  phone: boolean;
  /** A sub-area the State prices separately (the State rule id carries it, such as `nassau_suffolk`). */
  region?: string;
}
export type UtilityBasis =
  "heating_cooling" | "non_heating" | "phone_only" | "none";
export interface UtilityStandard {
  /** resolved: `amount` is the State figure. no_rule: no State rule in force for this basis, state and date. needs_rule: the federal energy-assistance rule is not in force, so the basis cannot be decided. */
  status: "resolved" | "no_rule" | "needs_rule";
  basis: UtilityBasis;
  amount: number | null;
  ruleId?: string;
  reason: string;
  trace: TraceEntry[];
}
export interface UtilityContext {
  rules: RuleSet;
  scope: Scope;
  minTier?: Tier;
  enforceTier?: boolean;
}

const ENERGY_ASSISTANCE_RULE = "snap.sua.liheap_requires_elderly_disabled";

const inForce = (rules: RuleSet, id: string, scope: Scope): boolean => {
  try {
    rules.resolve(id, scope);
    return true;
  } catch (e) {
    if (e instanceof RuleError && e.code === "no_rule") return false;
    throw e;
  }
};

/** Candidate State rule ids for a basis, most specific first. */
function candidates(
  basis: UtilityBasis,
  f: UtilityFacts,
  state: string,
): string[] {
  const tier = f.hh >= 4 ? "hh4plus" : "hh1_3";
  const region = f.region ? (b: string) => [`${b}_${f.region}`] : () => [];
  if (basis === "heating_cooling")
    return [
      ...region("snap.state.hcsua"),
      `snap.state.hcsua.${tier}`,
      "snap.state.hcsua",
    ];
  if (basis === "non_heating")
    return [
      ...region("snap.state.sua"),
      ...(f.hh === 1 ? [`snap.state.${state.toLowerCase()}.sua_single`] : []),
      `snap.state.sua.${tier}`,
      "snap.state.sua",
    ];
  if (basis === "phone_only")
    return [
      ...region("snap.state.phone_allowance"),
      "snap.state.phone_allowance",
    ];
  return [];
}

export function utilityStandard(
  f: UtilityFacts,
  ctx: UtilityContext,
): UtilityStandard {
  const { rules, scope } = ctx;
  if (!scope.jurisdiction)
    throw new RuleError(
      "bad_rule",
      "A utility standard is read for one jurisdiction; the scope names none",
    );
  const opts = { minTier: ctx.minTier, enforceTier: ctx.enforceTier };
  let basis: UtilityBasis;
  if (f.heatCool) basis = "heating_cooling";
  else if (f.energyAssistance) {
    // Since P.L. 119-21 the energy-assistance route applies only with an elderly or disabled member. Without the rule in force we do not know which law applies.
    if (!inForce(rules, ENERGY_ASSISTANCE_RULE, scope)) {
      return {
        status: "needs_rule",
        basis: "none",
        amount: null,
        reason: `The household's only route to the heating/cooling allowance is energy assistance, and "${ENERGY_ASSISTANCE_RULE}" is not in force on ${scope.rulesInForceOn}`,
        trace: [],
      };
    }
    const requiresEd =
      evaluate(rules, {}, scope, [ENERGY_ASSISTANCE_RULE], opts).values[
        ENERGY_ASSISTANCE_RULE
      ] === true;
    basis =
      !requiresEd || f.ed
        ? "heating_cooling"
        : f.otherUtility
          ? "non_heating"
          : f.phone
            ? "phone_only"
            : "none";
  } else
    basis = f.otherUtility ? "non_heating" : f.phone ? "phone_only" : "none";
  if (basis === "none")
    return {
      status: "resolved",
      basis,
      amount: 0,
      reason: "No utility cost that qualifies for a standard",
      trace: [],
    };
  const id = candidates(basis, f, scope.jurisdiction).find((c) =>
    inForce(rules, c, scope),
  );
  if (!id)
    return {
      status: "no_rule",
      basis,
      amount: null,
      reason: `No ${basis.replace("_", "/")} utility standard rule is in force for ${scope.jurisdiction} on ${scope.rulesInForceOn}`,
      trace: [],
    };
  const ev = evaluate(rules, {}, scope, [id], opts);
  return {
    status: "resolved",
    basis,
    amount: ev.values[id] as number,
    ruleId: id,
    reason: `${id} for ${scope.jurisdiction} as of ${scope.rulesInForceOn}`,
    trace: ev.trace,
  };
}
