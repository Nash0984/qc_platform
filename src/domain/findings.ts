import { AGENCY_C, CAUSE, CLIENT_C, DISC, ELNAME, ELNAT, FIND, NAT, OCC } from './codes.js';
import type { Variance } from './calc.js';

export interface Finding {
  elem: number; nature: number; cause: number; finding: 2 | 3 | 4; amount: number; discovery: number; verified: number; occurrence: number; note?: string;
}

/** Checks findings against Handbook code tables and the computed variance (FNS-380-1 Section 2, items 12-19). */
export function findingProblems(findings: Finding[], V: Variance | null): string[] {
  const out: string[] = [];
  findings.forEach((f, i) => {
    const n = `Finding ${i + 1}`;
    if (!ELNAME[String(f.elem)]) out.push(`${n}: unknown element ${f.elem}`);
    const allowed = ELNAT[String(f.elem)];
    if (!NAT[String(f.nature)]) out.push(`${n}: unknown nature code ${f.nature}`);
    else if (allowed && !allowed.includes(f.nature)) out.push(`${n}: nature ${f.nature} is not valid for element ${f.elem}`);
    if (!CAUSE[String(f.cause)]) out.push(`${n}: unknown cause code ${f.cause}`);
    if (![2, 3, 4].includes(f.finding)) out.push(`${n}: finding must be 2, 3 or 4`);
    if (!DISC[String(f.discovery)]) out.push(`${n}: unknown discovery code`);
    if (!DISC[String(f.verified)]) out.push(`${n}: unknown verified code`);
    if (!OCC[String(f.occurrence)]) out.push(`${n}: unknown occurrence code`);
    if (V && V.over && f.finding !== V.item8) out.push(`${n}: finding ${f.finding} differs from the computed Item 8 result ${V.item8} (${FIND[String(V.item8)]})`);
  });
  return out;
}

export function agencyOrClient(cause: number): 'agency' | 'client' | 'other' {
  return AGENCY_C.includes(cause) ? 'agency' : CLIENT_C.includes(cause) ? 'client' : 'other';
}
