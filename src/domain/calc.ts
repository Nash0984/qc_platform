/**
 * FNS-380 computation (lines 1-34) and the QC variance, evaluated from rule records (config/rules/snap.json).
 * No policy number or formula lives in this file. All money is whole cents.
 */
import { evaluate } from '../rules/evaluate.js';
import type { RuleSet } from '../rules/ruleset.js';
import { RuleError, type Scope, type TraceEntry, type Tier } from '../rules/types.js';
import { evaluateEligibility, type EligibilityBlock, type EligibilityResult } from './eligibility.js';

export interface Inputs { hh: number; ed: boolean; cat: boolean; earned: number; unearned: number; medical: number; depcare: number; child: number; rent: number; util: number; homeless: boolean;
  /** The sample month is the household's initial month: no minimum benefit applies, and an allotment under $10 is not issued (7 CFR 273.10(e)(2)(ii)(B)-(C)). Absent means not an initial month. */
  initial?: boolean;
  /** Optional non-financial and resource facts. When present, `cat` is derived from the rules and the non-financial tests decide eligibility too. */
  elig?: EligibilityBlock; }
/** Rules plus the date they are read as of. For a QC case, asOf is the first day of the sample month. */
export interface RuleContext { rules: RuleSet; scope: Scope; minTier?: Tier; enforceTier?: boolean }
export interface CalcResult { L: Record<number, number>; elig: boolean; reason: string; allot: number; grossFail: boolean; netFail: boolean; trace: TraceEntry[];
  /** Present only when the case carried non-financial facts. Absent means those tests were not evaluated. */
  eligibility?: EligibilityResult; }
/** item8 is the FNS-380-1 Item 8 code (1-4) and is recorded even when the difference is at or below the error threshold (Handbook 310 s.621.3, s.1231). `over` says whether it counts toward the error rate. */
export interface Variance { a: CalcResult; b: CalcResult; amt: number; code: 1 | 2 | 3 | 4; over: boolean | null; toleranceKnown: boolean; item8: 1 | 2 | 3 | 4; diff: number; trace: TraceEntry[]; }

const LINES = [1, 9, 10, 11, 12, 13, 14, 15, 17, 19, 21, 22, 23, 24, 25, 26, 27, 29, 30, 31, 32, 33, 34] as const;
const opts = (c: RuleContext) => ({ minTier: c.minTier, enforceTier: c.enforceTier });

/** First day of a sample month: the date from which the benefit tables and thresholds are read. */
export const asOfSampleMonth = (sampleMonth: string): string => `${sampleMonth}-01`;

export function calc(i: Inputs, ctx: RuleContext): CalcResult {
  const nf = i.elig ? evaluateEligibility(i.elig, i.ed, ctx) : undefined;
  const facts = { hh: Math.max(1, i.hh | 0), ed: i.ed, cat: nf ? nf.cat : i.cat, earned: i.earned, unearned: i.unearned, medical: i.medical, depcare: i.depcare, child: i.child, rent: i.rent, util: i.util, homeless: i.homeless, initial: !!i.initial };
  const ev = evaluate(ctx.rules, facts, ctx.scope, [...LINES.map((n) => `snap.l${n}`), 'snap.gross_fail', 'snap.net_fail', 'snap.eligible', 'snap.allotment', 'snap.ineligible_reason'], opts(ctx));
  const v = ev.values; const L: Record<number, number> = {};
  for (const n of LINES) L[n] = v[`snap.l${n}`] as number;
  L[16] = L[17]; L[18] = L[19]; L[28] = L[22];
  const financialElig = v['snap.eligible'] as boolean;
  const elig = financialElig && (nf ? nf.ok : true);
  const reason = !financialElig || !nf || nf.ok ? v['snap.ineligible_reason'] as string
    : nf.householdFailed.length ? `Non-financial test failed: ${nf.householdFailed.join(', ')}` : 'No household member meets the non-financial requirements';
  const trace = nf ? [...nf.trace, ...ev.trace.filter((t) => !nf.trace.some((x) => x.id === t.id))] : ev.trace;
  return { L, elig, reason, allot: elig ? v['snap.allotment'] as number : 0, grossFail: v['snap.gross_fail'] as boolean, netFail: v['snap.net_fail'] as boolean, trace, ...(nf ? { eligibility: nf } : {}) };
}

/** Rule id of the error tolerance threshold: the one input to `qc.counts` that FNS publishes each year and that may not exist yet. */
const TOLERANCE_ID = 'snap.param.tolerance';

/**
 * `over` is null when the tolerance threshold for this sample month has not been published and the item 8 code is not 4.
 * Ineligible (code 4) always counts, so it does not need the threshold. Nothing here guesses a threshold.
 */
export function variance(ew: Inputs, sq: Inputs, ctx: RuleContext): Variance {
  const a = calc(ew, ctx), b = calc(sq, ctx);
  let toleranceKnown = true;
  try { ctx.rules.resolve(TOLERANCE_ID, ctx.scope); } catch (e) { if (e instanceof RuleError && e.code === 'no_rule') toleranceKnown = false; else throw e; }
  const facts = { a_elig: a.elig, b_elig: b.elig, a_allot: a.allot, b_allot: b.allot };
  const ev = evaluate(ctx.rules, facts, ctx.scope, toleranceKnown ? ['qc.item8', 'qc.amount', 'qc.counts', 'qc.diff'] : ['qc.item8', 'qc.amount', 'qc.diff'], opts(ctx));
  const code = ev.values['qc.item8'] as 1 | 2 | 3 | 4;
  const over = toleranceKnown ? ev.values['qc.counts'] as boolean : code === 4 ? true : null;
  return { a, b, amt: ev.values['qc.amount'] as number, code, over, toleranceKnown, item8: code, diff: ev.values['qc.diff'] as number, trace: ev.trace };
}
