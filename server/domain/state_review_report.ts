// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Turns the analytics numbers into the State review results report: finished Active reviews by sample month and county office, with a State total and a spreadsheet file. It adds no numbers of its own, so the report total always equals the analytics total.
 * @module domain/state_review_report
 * @see X-15.1; 7 CFR 275.21; 7 CFR 275.23
 * @remarks
 * Data handled: counts, dollar totals and rates per sample month and office; no household or worker detail.
 * Access: none of its own. The analytics scope is applied before the numbers reach it, and the route asks for released cases only, the same cases the office error-rate alerts use.
 */

interface Bucket {
  n: number;
  err: number;
  dollars: number;
  issued: number;
  over: number;
  under: number;
}
interface Analytics {
  cases: number;
  errors: number;
  issuedDollars: number;
  errorDollars: number;
  overissuedDollars: number;
  underissuedDollars: number;
  byMonthOffice: Record<string, Bucket>;
  unratedReviewsByMonth: Record<string, number>;
}

export interface ReviewResultsRow {
  month: string;
  office: string;
  cases: number;
  errorCases: number;
  caseErrorRatePct: number | null;
  issuedDollars: number;
  overissuedDollars: number;
  underissuedDollars: number;
  errorDollars: number;
  dollarErrorRatePct: number | null;
}

const pct = (a: number, b: number) =>
  b > 0 ? Math.round((a / b) * 10000) / 100 : null;
const row = (month: string, office: string, b: Bucket): ReviewResultsRow => ({
  month,
  office,
  cases: b.n,
  errorCases: b.err,
  caseErrorRatePct: pct(b.err, b.n),
  issuedDollars: b.issued,
  overissuedDollars: b.over,
  underissuedDollars: b.under,
  errorDollars: b.dollars,
  dollarErrorRatePct: pct(b.dollars, b.issued),
});

/** Rows ordered by month then office, and the State total taken straight from the analytics total. */
export function reviewResults(
  a: Analytics,
  range?: { from?: string; to?: string },
) {
  const rows = Object.entries(a.byMonthOffice)
    .map(([k, b]) => {
      const [month, office] = k.split("|");
      return row(month, office, b);
    })
    .filter(
      (r) =>
        (!range?.from || r.month >= range.from) &&
        (!range?.to || r.month <= range.to),
    )
    .sort((x, y) =>
      x.month === y.month
        ? x.office.localeCompare(y.office)
        : x.month.localeCompare(y.month),
    );
  const total =
    range?.from || range?.to
      ? row(
          "Total",
          "All offices",
          rows.reduce(
            (t, r) => ({
              n: t.n + r.cases,
              err: t.err + r.errorCases,
              dollars: t.dollars + r.errorDollars,
              issued: t.issued + r.issuedDollars,
              over: t.over + r.overissuedDollars,
              under: t.under + r.underissuedDollars,
            }),
            { n: 0, err: 0, dollars: 0, issued: 0, over: 0, under: 0 },
          ),
        )
      : row("Total", "All offices", {
          n: a.cases,
          err: a.errors,
          dollars: a.errorDollars,
          issued: a.issuedDollars,
          over: a.overissuedDollars,
          under: a.underissuedDollars,
        });
  const unrated = Object.entries(a.unratedReviewsByMonth)
    .filter(
      ([m]) =>
        (!range?.from || m >= range.from) && (!range?.to || m <= range.to),
    )
    .map(([month, reviews]) => ({ month, reviews }));
  return { rows, total, unrated };
}

const cell = (v: unknown) => {
  const raw = v === null || v === undefined ? "" : String(v);
  const s =
    typeof v === "string" && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const dollars = (n: number) => (n / 100).toFixed(2);

/** The spreadsheet file: one line per month and office, then the State total. */
export function reviewResultsCsv(r: ReturnType<typeof reviewResults>): string {
  const head = [
    "Sample month",
    "County office",
    "Finished reviews",
    "Reviews with an error",
    "Case error rate (%)",
    "Benefits issued ($)",
    "Overissued ($)",
    "Underissued ($)",
    "Error dollars ($)",
    "Dollar error rate (%)",
  ];
  const line = (x: ReviewResultsRow) =>
    [
      x.month,
      x.office,
      x.cases,
      x.errorCases,
      x.caseErrorRatePct ?? "",
      dollars(x.issuedDollars),
      dollars(x.overissuedDollars),
      dollars(x.underissuedDollars),
      dollars(x.errorDollars),
      x.dollarErrorRatePct ?? "",
    ]
      .map(cell)
      .join(",");
  return [head.join(","), ...r.rows.map(line), line(r.total)].join("\n") + "\n";
}
