// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Works out what-if budget scenarios: for each scenario (a payment error rate, benefit costs and administrative costs for a fiscal year) the State's benefit cost share and its share of administrative costs, with the difference from the first scenario, and a spreadsheet file of the result for budget staff.
 * @module domain/cost_scenarios
 * @see X-7.4, X-7.5, 7 USC 2013(a)(2)(B) and 2025(a)
 * @remarks
 * Data handled: none - aggregate rates and dollars typed in by the user; nothing is stored.
 * Access: none here; the route checks the analytics scope.
 */
import { z } from "zod";
import { costShare, type CostShareTier } from "./costshare.js";

export const ScenarioSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    fiscalYear: z.number().int().min(2000).max(2100),
    perPercent: z.number().min(0).max(100),
    benefitCosts: z.number().int().min(0).describe("whole cents"),
    adminCosts: z.number().int().min(0).describe("whole cents"),
  })
  .strict();
export const ScenarioListSchema = z.array(ScenarioSchema).min(1).max(8);
export type Scenario = z.infer<typeof ScenarioSchema>;

export interface ScenarioResult {
  name: string;
  fiscalYear: number;
  perPercent: number;
  benefitCosts: number;
  benefitSharePct: number;
  tier: string;
  stateBenefitCost: number;
  adminCosts: number;
  stateAdminSharePct: number;
  stateAdminCost: number;
  stateTotal: number;
  changeFromFirst: number;
}

/** What the rules say for one fiscal year: the benefit cost-share tiers and the federal share of administrative costs, both read from dated rules. */
export interface YearRules {
  tiers: CostShareTier[];
  federalAdminSharePct: number;
}

/** All money is whole cents. The State's administrative share is what the federal share leaves. */
export function runScenarios(
  list: Scenario[],
  rulesFor: (fiscalYear: number) => YearRules,
): ScenarioResult[] {
  const out: ScenarioResult[] = [];
  for (const s of list) {
    const r = rulesFor(s.fiscalYear);
    const c = costShare(s.perPercent, s.benefitCosts, r.tiers);
    const stateAdminSharePct = 100 - r.federalAdminSharePct;
    const stateAdminCost = Math.round(
      (s.adminCosts * stateAdminSharePct) / 100,
    );
    const stateTotal = c.stateCost + stateAdminCost;
    out.push({
      name: s.name,
      fiscalYear: s.fiscalYear,
      perPercent: s.perPercent,
      benefitCosts: s.benefitCosts,
      benefitSharePct: c.sharePct,
      tier: c.tier,
      stateBenefitCost: c.stateCost,
      adminCosts: s.adminCosts,
      stateAdminSharePct,
      stateAdminCost,
      stateTotal,
      changeFromFirst: stateTotal - (out[0]?.stateTotal ?? stateTotal),
    });
  }
  return out;
}

/**
 * Spreadsheet programs run cells that start with these characters as formulas, so such a cell gets a leading apostrophe.
 * A plain negative number such as -10000000.00 is left bare so the sheet can add it up; text such as -1+cmd is still guarded.
 */
const cell = (v: string | number): string =>
  `"${String(v)
    .replace(/^(?!-\d+(\.\d+)?$)[=+\-@\t\r]/, "'$&")
    .replace(/"/g, '""')}"`;
const dollars = (cents: number): string => (cents / 100).toFixed(2);

/** A file budget staff can open in a spreadsheet: one row per scenario, dollars with two decimals. */
export function scenariosCsv(rows: ScenarioResult[]): string {
  const head = [
    "Scenario",
    "Fiscal year",
    "Payment error rate (%)",
    "Benefit costs ($)",
    "Benefit cost share (%)",
    "Tier",
    "State benefit cost ($)",
    "Administrative costs ($)",
    "State administrative share (%)",
    "State administrative cost ($)",
    "State total ($)",
    "Change from first scenario ($)",
  ];
  const lines = rows.map((r) =>
    [
      r.name,
      r.fiscalYear,
      r.perPercent,
      dollars(r.benefitCosts),
      r.benefitSharePct,
      r.tier,
      dollars(r.stateBenefitCost),
      dollars(r.adminCosts),
      r.stateAdminSharePct,
      dollars(r.stateAdminCost),
      dollars(r.stateTotal),
      dollars(r.changeFromFirst),
    ]
      .map(cell)
      .join(","),
  );
  return [head.map(cell).join(","), ...lines].join("\r\n");
}
