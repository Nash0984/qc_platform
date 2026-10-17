// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks a case's findings against the Handbook code tables and the computed variance, and classifies a cause as agency or client.
 * @module domain/findings
 * @see FNS-380-1 Section 2 items 12-19; Handbook 310 Appendix C
 * @remarks
 * Data handled: finding codes, dollar amounts and an optional note; no direct identifiers.
 * Access: none - pure computation.
 */
import {
  AGENCY_C,
  CAUSE,
  CLIENT_C,
  DISC,
  ELNAME,
  ELNAT,
  FIND,
  NAT,
  OCC,
} from "./codes.js";
import type { Variance } from "./calc.js";

export interface Finding {
  elem: number;
  nature: number;
  cause: number;
  finding: 2 | 3 | 4;
  amount: number;
  discovery: number;
  verified: number;
  occurrence: number;
  note?: string;
}

const has = (o: object, k: string) => Object.hasOwn(o, k);

/** `anyElementNatures` (parameter, Handbook 310 Appendix C) lists nature codes valid with any element. */
export function findingProblems(
  findings: Finding[],
  V: Variance | null,
  anyElementNatures: number[],
): string[] {
  const out: string[] = [];
  findings.forEach((f, i) => {
    const n = `Finding ${i + 1}`;
    if (!has(ELNAME, String(f.elem)))
      out.push(`${n}: unknown element ${f.elem}`);
    const allowed = has(ELNAT, String(f.elem))
      ? ELNAT[String(f.elem)]
      : undefined;
    if (!has(NAT, String(f.nature)))
      out.push(`${n}: unknown nature code ${f.nature}`);
    else if (
      allowed &&
      !anyElementNatures.includes(f.nature) &&
      !allowed.includes(f.nature)
    )
      out.push(`${n}: nature ${f.nature} is not valid for element ${f.elem}`);
    if (!has(CAUSE, String(f.cause)))
      out.push(`${n}: unknown cause code ${f.cause}`);
    if (![2, 3, 4].includes(f.finding))
      out.push(`${n}: finding must be 2, 3 or 4`);
    if (!has(DISC, String(f.discovery)))
      out.push(`${n}: unknown discovery code`);
    if (!has(DISC, String(f.verified))) out.push(`${n}: unknown verified code`);
    if (!has(OCC, String(f.occurrence)))
      out.push(`${n}: unknown occurrence code`);
    // Appendix C item 15: with one variance the finding must equal Item 8; with several, each finding records an individual variance's impact.
    if (V && V.over && findings.length === 1 && f.finding !== V.item8)
      out.push(
        `${n}: finding ${f.finding} differs from the computed Item 8 result ${V.item8} (${FIND[String(V.item8)]})`,
      );
  });
  return out;
}

export function agencyOrClient(cause: number): "agency" | "client" | "other" {
  return AGENCY_C.includes(cause)
    ? "agency"
    : CLIENT_C.includes(cause)
      ? "client"
      : "other";
}
