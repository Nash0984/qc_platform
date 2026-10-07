import type { Inputs, Variance } from './calc.js';

export interface RiskSuggestion { score: number; band: 'low' | 'medium' | 'high'; drivers: { element: number; text: string; weight: number }[]; model: string; }

/**
 * Transparent, hand-weighted review prioritiser. NOT a trained model and not a determination.
 * It only orders work and proposes things to check; a human accepts or rejects every suggestion (gate HG-2).
 */
export function riskScreen(ew: Inputs, opts: { monthsSinceCert?: number } = {}): RiskSuggestion {
  const d: RiskSuggestion['drivers'] = [];
  if (ew.earned > 0) d.push({ element: 311, text: 'Earned income present: wages are the most frequent source of variance', weight: 25 });
  if (ew.earned > 0 && ew.unearned > 0) d.push({ element: 331, text: 'Both earned and unearned income: more sources to verify', weight: 8 });
  if (ew.rent + ew.util > 0 && ew.rent + ew.util > (ew.earned + ew.unearned) * 0.6) d.push({ element: 363, text: 'Shelter costs are a large share of income: verify rent and utilities', weight: 15 });
  if (ew.medical > 0) d.push({ element: 365, text: 'Medical deduction claimed: verify expenses and household eligibility for the deduction', weight: 10 });
  if (ew.hh >= 5) d.push({ element: 150, text: 'Large household: composition changes are more likely', weight: 8 });
  if ((opts.monthsSinceCert ?? 0) >= 9) d.push({ element: 311, text: 'Long time since last certification action: income may have changed', weight: 8 });
  const score = Math.min(100, d.reduce((a, x) => a + x.weight, 5));
  return { score, band: score >= 45 ? 'high' : score >= 25 ? 'medium' : 'low', drivers: d, model: 'hand-weighted-v0 (untrained, not validated)' };
}

/** After the human computes the variance, propose a finding skeleton the reviewer must complete or reject. */
export function suggestFinding(V: Variance, ewVsSq: { earnedDiff: number; unearnedDiff: number; shelterDiff: number }) {
  if (!V.over) return null;
  const elem = Math.abs(ewVsSq.earnedDiff) >= Math.abs(ewVsSq.unearnedDiff) && Math.abs(ewVsSq.earnedDiff) >= Math.abs(ewVsSq.shelterDiff) ? 311 : Math.abs(ewVsSq.unearnedDiff) >= Math.abs(ewVsSq.shelterDiff) ? 331 : 363;
  return { elem, finding: V.item8, amount: V.amt, note: 'Suggested from the computation only. Cause, nature, discovery, verification and occurrence must be coded by the reviewer.' };
}
