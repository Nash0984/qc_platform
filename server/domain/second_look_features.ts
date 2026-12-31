// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Turns one certified case (the agency's own figures and its computed FNS-380 lines) into the 19 numeric features the second-look rule lists read, in dollars, and returns each as a number or as unavailable with the inputs it needed. Any input other than the certified figures, their calc result and the case facts is refused (X-16.40). Nothing is defaulted: a missing fact never becomes zero or "low".
 * @module domain/second_look_features
 * @see X-16.40; docs/SECOND_LOOK_DESIGN.md; settings/screening/giannella-snap-qc/DATA_DICTIONARY.md; 7 CFR 275.11
 * @remarks
 * Data handled: household size, income, shelter and deduction amounts and yes/no facts about a case; no names, addresses or identifiers; nothing is stored here.
 * Access: none - pure computation; the caller decides who may screen a case.
 */
import type { CalcResult, Inputs } from "./calc.js";
import { DomainError } from "./errors.js";

/**
 * Evidence contract for the Recheck flagged cases list (design: docs/SECOND_LOOK_DESIGN.md).
 * A feature is either a number or `unavailable` with the inputs it needed. Nothing is ever defaulted to zero or "low":
 * a missing input never looks like a real value. Only the agency's certified figures feed these features, never the
 * reviewer's, and never a field that interviews often correct.
 */
export type Feature =
  { ok: true; value: number } | { ok: false; needs: string[] };

export const FEATURE_NAMES = [
  "HH_size_n",
  "earned_by_hh_size",
  "unearned_by_hh_size",
  "gross_by_hh_size",
  "total_deductions_by_hh_size",
  "shelter_expenses_by_hh_size",
  "medical_deductions",
  "rawben_rel_max",
  "unc_rawben_rel_max",
  "utilities_sua",
  "bbce_state_i",
  "elderly_disabled_i",
  "children_i",
  "married",
  "homeless",
  "expedited_i",
  "months_since_cert_n",
  "percent_abawd",
  "count_divisible_by_100",
] as const;
export type FeatureName = (typeof FEATURE_NAMES)[number];
/** Plain names shown to reviewers on screen. The code names above stay in files and the audit record. */
export const FEATURE_LABELS: Record<FeatureName, string> = {
  HH_size_n: "household size",
  earned_by_hh_size: "earned income per person",
  unearned_by_hh_size: "unearned income per person",
  gross_by_hh_size: "gross income per person",
  total_deductions_by_hh_size: "total deductions per person",
  shelter_expenses_by_hh_size: "rent and utilities per person",
  medical_deductions: "medical deduction",
  rawben_rel_max: "certified benefit compared with the maximum",
  unc_rawben_rel_max: "recomputed benefit compared with the maximum",
  utilities_sua: "utility allowance",
  bbce_state_i: "broad-based categorical eligibility",
  elderly_disabled_i: "elderly or disabled member",
  children_i: "children in the household",
  married: "married couple in the household",
  homeless: "homeless household",
  expedited_i: "expedited service",
  months_since_cert_n: "months since certification",
  percent_abawd: "share of members who are ABAWDs",
  count_divisible_by_100: "amounts that are round hundreds",
};
export type FeatureSet = Record<FeatureName, Feature>;

/** Facts the certified case record carries that calc() does not. Each is optional; an absent one makes only its own features unavailable. */
export interface CertFacts {
  /** Months since the last certification, from the case record. */
  monthsSinceCert?: number | null;
  /** True for expedited service (timely or not). */
  expedited?: boolean | null;
  /** Exactly one entry per household member (a shorter list is unavailable, never padded): true when the member is an able-bodied adult without dependents (ABAWD status 2 to 5 in the FNS data). */
  memberAbawd?: boolean[] | null;
  /** A spouse is a household member. */
  married?: boolean | null;
  /** The household has a child. */
  children?: boolean | null;
  /** Certified under broad-based categorical eligibility specifically (not any categorical eligibility). */
  bbce?: boolean | null;
  /** The State's published heating and cooling standard utility allowance for the review year, in whole cents. Null when none is published. */
  suaAnchorCents?: number | null;
  /** Every income and deduction amount on the certified record, in whole cents, one entry per source. Pass null when the record has not been loaded: an empty list means the record was read and has no amounts (a household with none), and counts as zero. */
  reportedAmountsCents?: number[] | null;
  /** The allotment the State certified for the sample month, in whole cents (USDA SNAP QC Database RAWBEN, "Reported amount of SNAP benefits that the unit was certified to receive during the sample month", FY 2023 technical documentation). Null when not supplied. */
  authorizedAllotmentCents?: number | null;
}

export interface SecondLookInput {
  /** The agency's certified figures (EW side). Never the reviewer's. */
  ew: Inputs;
  /** calc(ew) for the same sample month. */
  result: CalcResult;
  cert: CertFacts;
}

const ok = (value: number): Feature => ({ ok: true, value });
const no = (...needs: string[]): Feature => ({ ok: false, needs });
const isNum = (x: unknown): x is number =>
  typeof x === "number" && Number.isFinite(x);
const flag = (v: boolean | null | undefined, need: string): Feature =>
  typeof v === "boolean" ? ok(v ? 1 : 0) : no(need);
/** Whole cents to dollars. The only place this screen turns cents into dollars: the upstream rule lists are written in dollars. */
const dollars = (cents: number) => cents / 100;
const ELIGIBLE_BAND_DOLLARS = 10;

/** Utility tier from the upstream definition: 0 none; 1 positive and more than $10 below the anchor; 2 within $10 of the anchor or above. */
function utilitiesSua(
  util: number,
  anchor: number | null | undefined,
): Feature {
  if (!isNum(util) || util < 0) return no("ew.util");
  if (util === 0) return ok(0);
  if (!isNum(anchor) || anchor <= 0) return no("cert.suaAnchorCents");
  return ok(dollars(anchor - util) > ELIGIBLE_BAND_DOLLARS ? 1 : 2);
}

/**
 * The uncapped benefit over the maximum allotment (upstream RAWBEN_UNCAPPED / max; Better Government Lab, "Unlocking the potential of payment error buffers", May 22, 2026). Net income is not floored at zero, so a household whose deductions exceed its income reads above 1.0 by its buffer. The household's share of net income is read from the rate FNS-380 line 33 used (7 CFR 273.10(e)(2)(ii)(A)), never typed here.
 */
function uncappedBenefitRatio(
  r: CalcResult,
  hhOk: boolean,
  maxAllot: number,
): Feature {
  const L = r.L;
  const share = r.trace.find((t) => t.id === "snap.l33")?.reads[
    "snap.param.net_income_pct"
  ];
  const parts = [L[12], L[13], L[15], L[17], L[19], L[21], L[29]];
  if (!hhOk || !isNum(maxAllot) || maxAllot <= 0)
    return no("ew.hh", "calc.L32");
  if (!isNum(share) || !parts.every(isNum))
    return no("calc.L12-L29", "calc.L33");
  const [income, ...deductions] = parts;
  const net = income - deductions.reduce((a, b) => a + b, 0);
  // With net income at or above zero this is line 33 as the worksheet rounds it. Below zero the share is exact; upstream rounds it to the dollar, a difference under $1 on a maximum allotment of hundreds.
  // Line 33 is read only when net income is at or above zero, the one case that uses it.
  if (net >= 0 && !isNum(L[33])) return no("calc.L33");
  const contribution = net >= 0 ? L[33] : (net * share) / 100;
  return ok((maxAllot - contribution) / maxAllot);
}

/** The only keys a caller may pass. Anything else, such as the reviewer's QC-verified figures, is refused so it cannot feed a feature unseen (X-16.40). */
const INPUT_KEYS: readonly string[] = [
  "ew",
  "result",
  "cert",
] satisfies (keyof SecondLookInput)[];

export function secondLookFeatures(inp: SecondLookInput): FeatureSet {
  const extra = Object.keys(inp).filter((k) => !INPUT_KEYS.includes(k));
  if (extra.length)
    throw new DomainError(
      "not_certified_figures",
      `The recheck reads the agency's certified figures only. Remove: ${extra.join(", ")}.`,
      400,
    );
  const { ew, result: r, cert } = inp;
  const hhOk = Number.isInteger(ew.hh) && ew.hh >= 1;
  const money = (...v: number[]) => v.every((x) => isNum(x) && x >= 0);
  const L = r.L;
  const perHh = (cents: number, need: string): Feature =>
    !hhOk ? no("ew.hh") : !money(cents) ? no(need) : ok(dollars(cents) / ew.hh);

  const maxAllot = L[32];
  const gross = isNum(L[9]) ? L[9] : Number.NaN;
  const dedParts = [L[11], L[15], L[17], L[19], L[29]];
  const abawd = cert.memberAbawd;
  const amounts = cert.reportedAmountsCents;

  return {
    HH_size_n: hhOk ? ok(ew.hh) : no("ew.hh"),
    earned_by_hh_size: perHh(ew.earned, "ew.earned"),
    unearned_by_hh_size: perHh(ew.unearned, "ew.unearned"),
    gross_by_hh_size: perHh(gross, "calc.L9"),
    total_deductions_by_hh_size: dedParts.every(isNum)
      ? perHh(
          dedParts.reduce((a, b) => a + b, 0),
          "calc.L11-L29",
        )
      : no("calc.L11", "calc.L15", "calc.L17", "calc.L19", "calc.L29"),
    shelter_expenses_by_hh_size: !hhOk
      ? no("ew.hh")
      : money(ew.rent, ew.util)
        ? ok(dollars(ew.rent + ew.util) / ew.hh)
        : no(
            ...(money(ew.rent) ? [] : ["ew.rent"]),
            ...(money(ew.util) ? [] : ["ew.util"]),
          ),
    medical_deductions:
      isNum(L[15]) && L[15] >= 0 ? ok(dollars(L[15])) : no("calc.L15"),
    // Benefit relative to the maximum for the household size. Upstream "uncapped" is the maximum less the household's share of net income, with net income allowed below zero and no cap (unc_rawben_rel_max).
    // Upstream rawben is RAWBEN, the benefit the State certified (USDA FY 2023 technical documentation), so the State's own figure is used, never the recompute.
    rawben_rel_max:
      hhOk &&
      isNum(maxAllot) &&
      maxAllot > 0 &&
      isNum(cert.authorizedAllotmentCents) &&
      cert.authorizedAllotmentCents >= 0
        ? ok(cert.authorizedAllotmentCents / maxAllot)
        : no(
            ...(isNum(maxAllot) && maxAllot > 0 ? [] : ["calc.L32"]),
            ...(isNum(cert.authorizedAllotmentCents)
              ? []
              : ["cert.authorizedAllotmentCents"]),
          ),
    unc_rawben_rel_max: uncappedBenefitRatio(r, hhOk, maxAllot),
    utilities_sua: utilitiesSua(ew.util, cert.suaAnchorCents),
    bbce_state_i: flag(cert.bbce, "cert.bbce"),
    elderly_disabled_i:
      typeof ew.ed === "boolean" ? ok(ew.ed ? 1 : 0) : no("ew.ed"),
    children_i: flag(cert.children, "cert.children"),
    married: flag(cert.married, "cert.married"),
    homeless:
      typeof ew.homeless === "boolean"
        ? ok(ew.homeless ? 1 : 0)
        : no("ew.homeless"),
    expedited_i: flag(cert.expedited, "cert.expedited"),
    months_since_cert_n:
      isNum(cert.monthsSinceCert) && cert.monthsSinceCert >= 0
        ? ok(cert.monthsSinceCert)
        : no("cert.monthsSinceCert"),
    percent_abawd: !hhOk
      ? no("ew.hh")
      : Array.isArray(abawd) &&
          abawd.length === ew.hh &&
          abawd.every((x) => typeof x === "boolean")
        ? ok(abawd.filter(Boolean).length / ew.hh)
        : no("cert.memberAbawd"),
    count_divisible_by_100:
      Array.isArray(amounts) &&
      amounts.every((c) => Number.isInteger(c) && c >= 0)
        ? ok(amounts.filter((c) => c > 0 && c % 10000 === 0).length)
        : no("cert.reportedAmountsCents"),
  };
}
