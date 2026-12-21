// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Computes the minimum annual QC sample size from caseload bands and the agency-computed weighted payment error rate by sample month. Also maps a sample month to its federal fiscal year.
 * @module domain/sampling
 * @see 7 CFR 275.11(b); 7 CFR 275.23(b)(2)
 * @remarks
 * Data handled: none - aggregate counts and dollars only.
 * Access: none - pure computation.
 */
import { DomainError } from "./errors.js";

export interface Band {
  from: number;
  to?: number;
  fixed?: number;
  base?: number;
  slope?: number;
  offset?: number;
}

/** Bands must start at 0, join with no gap or overlap, and end open. A table that does not is refused rather than guessed at. */
export function checkBands(bands: Band[]): void {
  if (!bands.length) throw new RangeError("No sample-size bands");
  const b = [...bands].sort((x, y) => x.from - y.from);
  if (b[0].from !== 0)
    throw new RangeError("Sample-size bands must start at 0");
  for (let i = 0; i < b.length; i++) {
    const last = i === b.length - 1;
    if (last && b[i].to !== undefined)
      throw new RangeError("The last sample-size band must be open-ended");
    if (!last && (b[i].to === undefined || b[i + 1].from !== b[i].to! + 1))
      throw new RangeError(
        "Sample-size bands must join with no gap or overlap",
      );
    const fixed = b[i].fixed !== undefined,
      sloped =
        b[i].slope !== undefined &&
        b[i].base !== undefined &&
        b[i].offset !== undefined;
    if (fixed === sloped)
      throw new RangeError(
        "Each band is either a fixed size or a base plus slope",
      );
  }
}

/** Minimum annual sample size for an average monthly caseload, rounded up (the rule states a minimum number of cases).
 *  Done in integer arithmetic: 0.042 × 25,000 must be exactly 1,050, not 1,050.0000000000002. */
export function requiredSample(bands: Band[], caseload: number): number {
  if (!Number.isInteger(caseload) || caseload < 0)
    throw new RangeError(
      "Caseload must be a non-negative whole number of households",
    );
  checkBands(bands);
  const band = bands.find(
    (x) => caseload >= x.from && (x.to === undefined || caseload <= x.to),
  )!;
  if (band.fixed !== undefined) return band.fixed;
  const S = 1_000_000;
  const total =
    Math.round(band.base! * S) +
    Math.round(band.slope! * S) * (caseload - band.offset!);
  return Math.ceil(total / S);
}

export interface RateCase {
  sampleMonth: string;
  allot: number;
  over: number;
  under: number;
}
export interface RateMonth {
  month: string;
  completed: number;
  universe: number | null;
  weight: number | null;
}
export interface WeightedRate {
  /** Fractions of dollars issued (0.0432 is 4.32%). Null when any month with completed reviews has no frame, because an unweighted guess would not be this rate. */
  overRate: number | null;
  underRate: number | null;
  rate: number | null;
  months: RateMonth[];
  missingFrames: string[];
  completed: number;
}

/** Agency-computed payment error rate: each completed review stands for universe ÷ completed reviews in its month; the rate is weighted error dollars over weighted dollars issued.
 *  This is the rate before FNA's federal re-review regression adjustment (7 CFR 275.23(b)(2)); it is not the rate FNA publishes. */
export function weightedRate(
  cases: RateCase[],
  universe: Record<string, number>,
): WeightedRate {
  const byMonth = new Map<
    string,
    { n: number; allot: number; over: number; under: number }
  >();
  for (const c of cases) {
    for (const [k, v] of [
      ["allot", c.allot],
      ["over", c.over],
      ["under", c.under],
    ] as const)
      if (!Number.isInteger(v) || v < 0)
        throw new RangeError(
          `${k} dollars must be a non-negative whole number of cents`,
        );
    const m = byMonth.get(c.sampleMonth) ?? {
      n: 0,
      allot: 0,
      over: 0,
      under: 0,
    };
    m.n++;
    m.allot += c.allot;
    m.over += c.over;
    m.under += c.under;
    byMonth.set(c.sampleMonth, m);
  }
  const months: RateMonth[] = [];
  const missing: string[] = [];
  let wAllot = 0,
    wOver = 0,
    wUnder = 0;
  for (const [month, m] of [...byMonth].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const u = universe[month];
    if (u === undefined || u <= 0) {
      missing.push(month);
      months.push({ month, completed: m.n, universe: u ?? null, weight: null });
      continue;
    }
    const w = u / m.n;
    months.push({ month, completed: m.n, universe: u, weight: w });
    wAllot += w * m.allot;
    wOver += w * m.over;
    wUnder += w * m.under;
  }
  const completed = cases.length;
  if (missing.length || wAllot === 0)
    return {
      overRate: null,
      underRate: null,
      rate: null,
      months,
      missingFrames: missing,
      completed,
    };
  return {
    overRate: wOver / wAllot,
    underRate: wUnder / wAllot,
    rate: (wOver + wUnder) / wAllot,
    months,
    missingFrames: [],
    completed,
  };
}

export function fiscalYearOf(sampleMonth: string): number {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(sampleMonth);
  if (!m)
    throw new DomainError("bad_month", "Sample month must be YYYY-MM", 400);
  return Number(m[2]) >= 10 ? Number(m[1]) + 1 : Number(m[1]);
}
export function monthsOfFiscalYear(fy: number): string[] {
  return Array.from({ length: 12 }, (_, i) => {
    const mm = ((9 + i) % 12) + 1;
    const yy = mm >= 10 ? fy - 1 : fy;
    return `${yy}-${String(mm).padStart(2, "0")}`;
  });
}
