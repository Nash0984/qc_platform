// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Works out how often the State's findings match the Regional Office's results, by sample month and by element. Only released Active cases that have a recorded Regional Office result count as compared; released cases with no result are counted apart and never treated as agreeing. A variance excluded under 7 CFR 275.12(d)(2) is not a State finding element.
 * @module domain/federal_agreement
 * @see X-15.2; 7 CFR 275.3(d)
 * @remarks
 * Data handled: counts and rates by sample month and element; arbitration decision counts; no household or worker detail.
 * Access: none of its own. The route allows State-level analytics readers only.
 */
import type { Db } from "../db/client.js";
import { q } from "../db/client.js";
import { ELNAME } from "./codes.js";

export interface AgreementRow {
  month: string;
  element: number | null;
  elementName: string;
  compared: number;
  agreed: number;
  differed: number;
  agreementPct: number | null;
  stateUpheld: number;
  regionalUpheld: number;
  alternate: number;
  undecided: number;
  returned: number;
}

const pct = (a: number, b: number) =>
  b > 0 ? Math.round((a / b) * 10000) / 100 : null;
const blank = () => ({
  compared: 0,
  agreed: 0,
  differed: 0,
  stateUpheld: 0,
  regionalUpheld: 0,
  alternate: 0,
  undecided: 0,
  returned: 0,
});
type Acc = ReturnType<typeof blank>;
const out = (month: string, element: number | null, a: Acc): AgreementRow => ({
  month,
  element,
  elementName:
    element === null || element === undefined
      ? "All elements"
      : (ELNAME[String(element)] ?? String(element)),
  ...a,
  agreementPct: pct(a.agreed, a.compared),
});

/**
 * A case is compared when it has at least one Regional Office result. It agrees when no result for it was a return or a disagreement. For an element: the case counts when the State found that element or the Regional Office named it, and it differs only when the Regional Office named it.
 * Of the cases that differed, the arbitration decision (if any) is counted as State upheld, Regional upheld, alternate finding, or not yet decided.
 */
export async function federalAgreement(
  db: Db,
  agencyId: string,
  releasedStage: number,
  range?: { from?: string; to?: string },
) {
  const cases = await q<{ id: string; sample_month: string; data: string }>(
    db,
    "SELECT id, sample_month, data FROM cases WHERE agency_id=$1 AND kind='qc' AND case_type='Active' AND stage>=$2",
    [agencyId, releasedStage],
  );
  const inRange = (m: string) =>
    (!range?.from || m >= range.from) && (!range?.to || m <= range.to);
  const used = cases.filter((c) => inRange(c.sample_month));
  const ids = used.map((c) => c.id);
  const outs = ids.length
    ? await q<{
        case_id: string;
        outcome: "approved" | "returned" | "disagreement";
        elements: string;
        dispute_id: string | null;
      }>(
        db,
        "SELECT case_id, outcome, elements, dispute_id FROM regional_outcomes WHERE agency_id=$1 AND case_id = ANY($2)",
        [agencyId, ids],
      )
    : [];
  const decisions = ids.length
    ? await q<{
        case_id: string;
        decision:
          | "State finding upheld"
          | "Regional finding upheld"
          | "Alternate finding"
          | null;
      }>(
        db,
        "SELECT case_id, decision FROM disputes WHERE agency_id=$1 AND case_id = ANY($2)",
        [agencyId, ids],
      )
    : [];
  const byCase = new Map<string, typeof outs>();
  for (const o of outs)
    (byCase.get(o.case_id) ?? byCase.set(o.case_id, []).get(o.case_id)!).push(
      o,
    );
  const decOf = new Map<string, (string | null)[]>();
  for (const d of decisions)
    (decOf.get(d.case_id) ?? decOf.set(d.case_id, []).get(d.case_id)!).push(
      d.decision,
    );
  const months: Record<string, Acc> = {};
  const cells: Record<string, Acc> = {};
  const notCompared: Record<string, number> = {};
  const tally = (
    a: Acc,
    differed: boolean,
    dec: string | undefined,
    noDispute: boolean,
  ) => {
    a.compared++;
    if (!differed) {
      a.agreed++;
      return;
    }
    a.differed++;
    if (dec === "State finding upheld") a.stateUpheld++;
    else if (dec === "Regional finding upheld") a.regionalUpheld++;
    else if (dec === "Alternate finding") a.alternate++;
    else if (noDispute) a.returned++;
    else a.undecided++;
  };
  for (const c of used) {
    const os = byCase.get(c.id) ?? [];
    if (!os.length) {
      notCompared[c.sample_month] = (notCompared[c.sample_month] ?? 0) + 1;
      continue;
    }
    const differed = os.some((o) => o.outcome !== "approved");
    const named = new Set<number>(
      os.flatMap((o) => JSON.parse(o.elements) as number[]),
    );
    const found = new Set<number>(
      (
        (JSON.parse(c.data).findings ?? []) as {
          elem: number;
          exclusion?: unknown;
        }[]
      )
        .filter((f) => !f.exclusion)
        .map((f) => f.elem),
    );
    const ds = decOf.get(c.id) ?? [];
    const noDispute = ds.length === 0;
    const dec = ds.includes("Regional finding upheld")
      ? "Regional finding upheld"
      : ds.includes("Alternate finding")
        ? "Alternate finding"
        : ds.includes("State finding upheld")
          ? "State finding upheld"
          : undefined;
    tally((months[c.sample_month] ??= blank()), differed, dec, noDispute);
    for (const e of new Set([...found, ...named]))
      tally(
        (cells[`${c.sample_month}|${e}`] ??= blank()),
        named.has(e),
        dec,
        noDispute,
      );
  }
  const rows: AgreementRow[] = [
    ...Object.entries(months).map(([m, a]) => out(m, null, a)),
    ...Object.entries(cells).map(([k, a]) => {
      const [m, e] = k.split("|");
      return out(m, Number(e), a);
    }),
  ].sort(
    (x, y) =>
      x.month.localeCompare(y.month) || (x.element ?? -1) - (y.element ?? -1),
  );
  const total = blank();
  for (const a of Object.values(months))
    for (const k of Object.keys(total) as (keyof Acc)[]) total[k] += a[k];
  return {
    rows,
    total: out("Total", null, total),
    notCompared: Object.entries(notCompared)
      .map(([month, cases]) => ({ month, cases }))
      .sort((a, b) => a.month.localeCompare(b.month)),
  };
}

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** The spreadsheet file: the all-elements line and one line per element for each month, then the total. */
export function federalAgreementCsv(
  r: Awaited<ReturnType<typeof federalAgreement>>,
): string {
  const head = [
    "Sample month",
    "Element",
    "Compared",
    "Agreed",
    "Differed",
    "Agreement (%)",
    "Arbitration: State upheld",
    "Arbitration: Regional upheld",
    "Arbitration: alternate finding",
    "Arbitration not decided",
    "Returned, no arbitration",
  ];
  const line = (x: AgreementRow) =>
    [
      x.month,
      x.element === null || x.element === undefined
        ? x.elementName
        : `${x.element} ${x.elementName}`,
      x.compared,
      x.agreed,
      x.differed,
      x.agreementPct ?? "",
      x.stateUpheld,
      x.regionalUpheld,
      x.alternate,
      x.undecided,
      x.returned,
    ]
      .map(cell)
      .join(",");
  return (
    [head.map(cell).join(","), ...r.rows.map(line), line(r.total)].join("\n") +
    "\n"
  );
}
