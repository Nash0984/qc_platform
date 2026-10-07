/** FNS-380 computation sheet (lines 1-34) as read in Handbook 310. Parameters come from tenant config and are placeholders until verified. */
export interface Inputs { hh: number; ed: boolean; cat: boolean; earned: number; unearned: number; medical: number; depcare: number; child: number; rent: number; util: number; homeless: boolean; }
export interface Params {
  thresh: number; medStd: number; shelterCap: number; minBenefit: number; homeless: number;
  std: { s13: number; s4: number; s5: number; s6: number };
  tfp: Record<string, number>; addlTfp: number; gross: Record<string, number>; addlGross: number; net: Record<string, number>; addlNet: number;
}
export interface CalcResult { L: Record<number, number>; elig: boolean; reason: string; allot: number; grossFail: boolean; netFail: boolean; }
export interface Variance { a: CalcResult; b: CalcResult; amt: number; code: 1 | 2 | 3 | 4; over: boolean; item8: 1 | 2 | 3 | 4; diff: number; }

export function paramsFromConfig(p: Record<string, { value: any }>): Params {
  const o: any = {};
  for (const k of Object.keys(p)) o[k] = p[k].value;
  return o as Params;
}

const lim = (tbl: Record<string, number>, addl: number, hh: number) => (hh <= 8 ? tbl[String(hh)] : tbl['8'] + (hh - 8) * addl);

export function calc(i: Inputs, P: Params): CalcResult {
  const L: Record<number, number> = {};
  const hh = Math.max(1, i.hh | 0);
  L[1] = i.earned; L[9] = i.earned + i.unearned; L[10] = lim(P.gross, P.addlGross, hh);
  const grossFail = L[9] > L[10] && !i.ed && !i.cat;
  L[11] = Math.round(0.2 * L[1]); L[12] = L[9] - L[11];
  L[13] = hh <= 3 ? P.std.s13 : hh === 4 ? P.std.s4 : hh === 5 ? P.std.s5 : P.std.s6;
  L[14] = i.medical; L[15] = i.ed ? Math.max(0, i.medical - P.medStd) : 0;
  L[16] = i.depcare; L[17] = i.depcare; L[18] = i.child; L[19] = i.child;
  L[21] = i.homeless ? P.homeless : 0;
  L[22] = Math.max(0, L[12] - L[13] - L[15] - L[17] - L[19] - L[21]);
  const shelter = i.homeless ? 0 : i.rent + i.util;
  L[23] = shelter > 0 && !i.homeless ? L[22] / 2 : 0;
  L[24] = shelter; L[25] = L[23]; L[26] = Math.max(0, L[24] - L[25]); L[27] = P.shelterCap;
  L[28] = L[22]; L[29] = i.ed ? L[26] : Math.min(L[26], L[27]);
  L[30] = Math.max(0, L[28] - L[29]); L[31] = lim(P.net, P.addlNet, hh);
  const netFail = L[30] > L[31] && !i.cat;
  L[32] = lim(P.tfp, P.addlTfp, hh); L[33] = Math.ceil(0.3 * L[30] - 1e-9);
  L[34] = Math.max(0, L[32] - L[33]);
  let reason = ''; let elig = true;
  if (grossFail) { elig = false; reason = 'Gross income (line 9) exceeds limit (line 10)'; }
  else if (netFail) { elig = false; reason = 'Net income (line 30) exceeds limit (line 31)'; }
  else if (hh > 2 && L[34] <= 0) { elig = false; reason = 'Allotment computes to $0'; }
  if (elig && hh <= 2 && L[34] < P.minBenefit) L[34] = P.minBenefit;
  return { L, elig, reason, allot: elig ? L[34] : 0, grossFail, netFail };
}

export function variance(ew: Inputs, sq: Inputs, P: Params): Variance {
  const a = calc(ew, P), b = calc(sq, P);
  let amt: number; let code: 1 | 2 | 3 | 4;
  if (a.elig && !b.elig) { amt = a.allot; code = 4; }
  else if (!a.elig && b.elig) { amt = b.allot; code = 3; }
  else { const d = a.allot - b.allot; amt = Math.abs(d); code = d > 0 ? 2 : d < 0 ? 3 : 1; }
  const over = code === 4 || amt > P.thresh;
  return { a, b, amt, code, over, item8: over ? code : 1, diff: a.allot - b.allot };
}
