// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Shapes the QC director's start page numbers from lists the page already reads: cases with an error by month with a Wilson range and next month's forecast, the payment error rate or the reason there is none, error elements ranked with count and share, corrective action plans by status, and the Federal upload file status for the fiscal year. Each chart comes with the rows of its table, made from the same numbers.
 * @module lib/director_start
 * @see 7 CFR 275.23; X-15.1; X-16.7
 * @remarks
 * Data handled: counts, rates and dollar totals by month, element and status, as already sent to the signed-in director. No household or worker detail. Nothing is stored.
 * Access: none - pure computation. The server limits each list (analytics:read:state, ca:read, transmit:create); this code only groups, counts and words them.
 */
import { wilson } from "../../shared/wilson.js";
import { formatRate } from "./rates.js";
import {
  OPEN_PLAN_STATUSES,
  PLAN_STATUS,
  PLAN_STATUS_ORDER,
  UPLOAD_STATUS,
} from "./status_labels.js";

/** Words the caller supplies so this file needs no browser code: the count with its plural, and a month such as "2026-10" in words. */
export interface TextEnv {
  plural: (n: number, one: string, many?: string) => string;
  month: (ym: string) => string;
}

/** A month such as "2026-10" as "Oct 2026", for an axis. Anything else is returned as it came. */
export const shortMonth = (ym: string): string =>
  /^\d{4}-\d{2}$/.test(ym)
    ? new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : ym;

/** Whole months shown in the monthly chart. Older months stay on the Payment error rate page. */
export const RATE_MONTHS = 12;
/** What the element chart does not show: a share is of every element found, and each share is rounded on its own. */
export const SHARE_NOTE =
  "Each share is of all elements found and is rounded, so the shares may not add up to 100%.";
/** Error elements shown before the "more not shown" line. */
export const ELEMENT_LIMIT = 8;

// ---------- payment error rate ----------

/** One row of /api/reports/review-results. The server sends one row per month and county office. */
export interface ResultRow {
  month: string;
  cases: number;
  errorCases: number;
}

export interface MonthPoint {
  month: string;
  /** Finished reviews. */
  cases: number;
  /** Finished reviews with an error. */
  errors: number;
  rate: number | null;
  /** 95 percent Wilson range for the month. Null when there is no rate. */
  low: number | null;
  high: number | null;
  /** Why the month has no rate, in words. Null when it has one. */
  why: string | null;
}

/** Why a month has no rate. */
export const NO_REVIEWS = "No finished reviews that month";
export const BAD_COUNTS = "More errors than reviews, so no rate";

const nextMonth = (ym: string): string => {
  const [y, m] = ym.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

/**
 * One point per sample month from the first to the last month with rows, earliest first, adding the county offices together.
 * The range is the 95 percent Wilson range from shared/wilson. A month with no rows between two months with rows has no rate
 * and says why. A month whose counts cannot be right (more errors than cases) has no rate, no range and says why, never a made-up one.
 */
export function monthlyRates(rows: readonly ResultRow[]): MonthPoint[] {
  const sums = new Map<string, { cases: number; errors: number }>();
  for (const r of rows) {
    const m = sums.get(r.month) ?? { cases: 0, errors: 0 };
    m.cases += r.cases;
    m.errors += r.errorCases;
    sums.set(r.month, m);
  }
  const months = [...sums.keys()].sort((a, b) => a.localeCompare(b));
  if (!months.length) return [];
  const out: MonthPoint[] = [];
  for (
    let ym = months[0];
    ym <= months[months.length - 1];
    ym = nextMonth(ym)
  ) {
    const m = sums.get(ym);
    if (!m) {
      out.push({
        month: ym,
        cases: 0,
        errors: 0,
        rate: null,
        low: null,
        high: null,
        why: NO_REVIEWS,
      });
      continue;
    }
    const ok =
      Number.isInteger(m.cases) &&
      Number.isInteger(m.errors) &&
      m.errors >= 0 &&
      m.errors <= m.cases;
    const w = ok ? wilson(m.errors, m.cases) : null;
    out.push({
      month: ym,
      cases: m.cases,
      errors: m.errors,
      rate: w?.estimate ?? null,
      low: w?.low ?? null,
      high: w?.high ?? null,
      why:
        typeof w?.estimate === "number"
          ? null
          : m.cases === 0
            ? NO_REVIEWS
            : BAD_COUNTS,
    });
  }
  return out;
}

/** The forecast as /api/reports/error-rate-forecast sends it. */
export interface ForecastIn {
  forMonth: string | null;
  rate: number | null;
  range: { low: number | null; high: number | null } | null;
  predictionInterval?: { low: number; high: number } | null;
  methodLabel: string | null;
  evidence: "weak" | "some" | "none";
  evidenceNote: string;
  thinMonths: string[];
}

export interface ForecastPoint {
  month: string;
  rate: number;
  low: number;
  high: number;
  methodLabel: string;
  evidence: "weak" | "some";
  evidenceNote: string;
  thinMonths: number;
}

/** The forecast point to draw: prefers the future prediction interval around the forecast rate, falling back to the historical pooled range only when no prediction interval is present. Null when the server made no forecast. */
export function forecastPoint(f: ForecastIn | null): ForecastPoint | null {
  if (!f) return null;
  const { forMonth, rate, methodLabel, evidence } = f;
  const low = f.predictionInterval?.low ?? f.range?.low;
  const high = f.predictionInterval?.high ?? f.range?.high;
  if (
    forMonth === null ||
    rate === null ||
    typeof low !== "number" ||
    typeof high !== "number" ||
    methodLabel === null ||
    evidence === "none"
  )
    return null;
  return {
    month: forMonth,
    rate,
    low,
    high,
    methodLabel,
    evidence,
    evidenceNote: f.evidenceNote,
    thinMonths: f.thinMonths.length,
  };
}

/** One month on the line chart, or the forecast. A month with no rate has `why` and no values: the chart leaves a gap and the table says why. */
export interface RateMark {
  month: string;
  rate: number | null;
  low: number | null;
  high: number | null;
  /** Finished reviews behind the point. Null for the forecast, which has no finished reviews of its own. */
  cases: number | null;
  errors: number | null;
  forecast: boolean;
  /** Why there is no rate, or null. */
  why: string | null;
}

/** Y-axis for rates: the top and the tick values, in clean steps. Never above 100 percent. */
export interface RateAxis {
  max: number;
  ticks: number[];
}

const STEPS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5];

/** A y-axis from 0 to a clean top that holds `top` with a little room, with at most 5 intervals. */
export function rateAxis(top: number): RateAxis {
  const want = Math.min(1, Math.max(top, 0) * 1.05);
  const step = STEPS.find((s) => Math.ceil(want / s) <= 5) ?? 1;
  const round = (v: number) => Math.round(v * 1e6) / 1e6;
  const max = Math.min(
    1,
    round(Math.max(step, Math.ceil(want / step - 1e-9) * step)),
  );
  const ticks: number[] = [];
  for (let i = 0; i * step <= max + 1e-9; i++) ticks.push(round(i * step));
  return { max, ticks };
}

export interface RateChart {
  marks: RateMark[];
  axis: RateAxis;
  /** Months with a rate, not counting the forecast. */
  observed: number;
  /** Months in the chart with no rate. */
  gaps: number;
  /** Finished reviews in the months shown. */
  cases: number;
  forecast: ForecastPoint | null;
  /** One sentence for what the chart shows. */
  summary: string;
  table: { head: string[]; rows: string[][] };
}

/** What the table says in the count cells of the forecast row: a forecast has no reviews of its own. */
export const NO_COUNT_FORECAST = "None, this is a forecast";

/**
 * The last RATE_MONTHS months (months with no rate stay in as gaps), the forecast, and the words and table for them.
 * Every month shown has a table row. A month with no rate reads "No rate" and its reason.
 */
export function rateChart(
  points: readonly MonthPoint[],
  forecast: ForecastPoint | null,
  env: TextEnv,
): RateChart {
  const marks: RateMark[] = points.slice(-RATE_MONTHS).map((p) => ({
    month: p.month,
    rate: p.rate,
    low: p.low,
    high: p.high,
    cases: p.cases,
    errors: p.errors,
    forecast: false,
    why: p.why,
  }));
  const observed = marks.filter((m) => m.rate !== null).length;
  const gaps = marks.length - observed;
  if (forecast)
    marks.push({
      month: forecast.month,
      rate: forecast.rate,
      low: forecast.low,
      high: forecast.high,
      cases: null,
      errors: null,
      forecast: true,
      why: null,
    });
  const cases = marks.reduce((t, m) => t + (m.cases ?? 0), 0);
  const last = marks.filter((m) => !m.forecast && m.rate !== null).at(-1);
  const summary = !observed
    ? "No month has a rate yet."
    : `${env.plural(observed, "month")} with a rate, ${env.plural(cases, "finished review")} in all. ${env.month(last!.month)}: the rate of finished reviews with an error was ${formatRate(last!.rate)} (${last!.errors} of ${last!.cases}).${gaps ? ` ${env.plural(gaps, "month")} in the chart ${gaps === 1 ? "has" : "have"} no rate.` : ""}${forecast ? ` ${env.month(forecast.month)} is a forecast of ${formatRate(forecast.rate)}, probably between ${formatRate(forecast.low)} and ${formatRate(forecast.high)}.` : ""}`;
  const withRate = marks.filter((m) => m.high !== null);
  return {
    marks,
    axis: rateAxis(Math.max(0, ...withRate.map((m) => m.high!))),
    observed,
    gaps,
    cases,
    forecast,
    summary,
    table: {
      head: [
        "Month",
        "Finished reviews",
        "With an error",
        "Rate",
        "Probably between",
      ],
      rows: marks.map((m) => [
        m.forecast ? `${env.month(m.month)} (forecast)` : env.month(m.month),
        m.cases === null ? NO_COUNT_FORECAST : String(m.cases),
        m.errors === null ? NO_COUNT_FORECAST : String(m.errors),
        m.rate === null ? "No rate" : formatRate(m.rate),
        m.rate === null
          ? (m.why ?? "")
          : `${formatRate(m.low)} to ${formatRate(m.high)}`,
      ]),
    },
  };
}

/** What /api/payment-error-rate sends that the start page reads. */
export interface PaymentRateIn {
  fiscalYear: number;
  computed: {
    rate: number | null;
    overRate: number;
    underRate: number;
    completed: number;
    missingFrames?: string[];
  };
  published: {
    state?: { pct: number } | null;
    national?: { pct: number } | null;
  };
}

/** How many fiscal years before the current one the page looks back for a published rate. FNA publishes a year's rate after the year ends. */
export const EARLIER_YEARS = 3;

export interface PublishedRate {
  pct: number;
  fiscalYear: number;
}

/** The newest published jurisdiction rate and national rate among the years read, each with its fiscal year. A year with none is skipped. */
export function latestPublished(rates: readonly PaymentRateIn[]): {
  state: PublishedRate | null;
  national: PublishedRate | null;
} {
  const newest = rates.toSorted((a, b) => b.fiscalYear - a.fiscalYear);
  const pick = (kind: "state" | "national"): PublishedRate | null => {
    for (const r of newest) {
      const p = r.published[kind];
      if (p) return { pct: p.pct, fiscalYear: r.fiscalYear };
    }
    return null;
  };
  return { state: pick("state"), national: pick("national") };
}

/** True while an earlier year could still hold a published rate that the years read so far lack. */
export const needsEarlierRates = (rates: readonly PaymentRateIn[]): boolean => {
  const p = latestPublished(rates);
  return !p.state || !p.national;
};

export interface PaymentRateView {
  /** The rate in words, or "No rate yet". */
  value: string;
  /** How many cases stand behind it, or why there is none. */
  note: string;
  hasRate: boolean;
  /** The reason in a full sentence, for a notice. Empty when there is a rate. */
  reason: string;
  /** The published jurisdiction rate tile: the label names the fiscal year of the newest published rate. */
  publishedLabel: string;
  published: string;
  publishedNote: string;
  /** The newest published jurisdiction and national rates in one line, for the start page. */
  publishedShort: string;
}

/**
 * The payment error rate tile. With no rate it says why: the months with finished reviews but no count of active cases
 * (the sample frame), or no finished reviews yet. It never shows 0% for a missing rate.
 * FNA publishes a year's rate after the year ends, so the published tile shows the newest year among `earlier` and the current year, and names it.
 */
export function paymentRateView(
  r: PaymentRateIn,
  env: TextEnv,
  earlier: readonly PaymentRateIn[] = [],
): PaymentRateView {
  const c = r.computed;
  const missing = c.missingFrames ?? [];
  const reason = missing.length
    ? `The count of active cases is missing for ${missing.map(env.month).join(", ")}. A person who manages the sample can add it on the Payment error rate page.`
    : "No finished reviews with benefits issued are on file for this fiscal year.";
  const pub = latestPublished([r, ...earlier]);
  const nationalNote = pub.national
    ? `National ${pub.national.pct}%${pub.national.fiscalYear === pub.state?.fiscalYear ? "" : ` (fiscal year ${pub.national.fiscalYear})`}`
    : "National not published";
  return {
    value: c.rate === null ? "No rate yet" : formatRate(c.rate, 2),
    note:
      c.rate === null
        ? reason
        : `${env.plural(c.completed, "finished review")}. Not the official rate.`,
    hasRate: c.rate !== null,
    reason: c.rate === null ? reason : "",
    publishedLabel: pub.state
      ? `Published jurisdiction rate, fiscal year ${pub.state.fiscalYear}`
      : "Published jurisdiction rate",
    published: pub.state ? `${pub.state.pct}%` : "Not published",
    publishedNote: pub.state
      ? nationalNote
      : `None for fiscal year ${r.fiscalYear} or the ${EARLIER_YEARS} years before it. ${nationalNote}`,
    publishedShort: [
      pub.state &&
        `Published rate: ${pub.state.pct}% (fiscal year ${pub.state.fiscalYear}).`,
      pub.national &&
        `National rate: ${pub.national.pct}% (fiscal year ${pub.national.fiscalYear}).`,
    ]
      .filter(Boolean)
      .join(" "),
  };
}

// ---------- error elements ----------

/** One horizontal bar: a name, a value and the value in words. */
export interface BarRow {
  key: string;
  label: string;
  value: number;
  valueText: string;
}

export interface BarChart {
  bars: BarRow[];
  /** Largest value, the full length of a bar. Never below 1. */
  max: number;
  summary: string;
  table: { head: string[]; rows: string[][] };
  /** Rows left out of the chart and the table. */
  more: number;
  /** What the chart does not show, in plain words. */
  note?: string;
}

/** What /api/analytics sends for error elements. */
export type ByElement = Record<string, { n: number; dollars: number }>;

/**
 * Error elements ranked by how often they were found, then by error dollars, then by code. Shows the first ELEMENT_LIMIT.
 * Each share is of every element found, shown or not. `errorCases` and `cases` say how many reviews stand behind the counts.
 */
export function elementChart(
  byElem: ByElement,
  names: ReadonlyMap<string, string>,
  counts: { errorCases: number; cases: number },
  money: (cents: number) => string,
  env: TextEnv,
): BarChart {
  const all = Object.entries(byElem)
    .filter(([, v]) => v.n > 0)
    .sort(
      ([ak, a], [bk, b]) =>
        b.n - a.n || b.dollars - a.dollars || ak.localeCompare(bk),
    );
  const total = all.reduce((t, [, v]) => t + v.n, 0);
  const shown = all.slice(0, ELEMENT_LIMIT);
  const share = (n: number) => `${Math.round((n / total) * 100)}%`;
  const label = (code: string) => `${code} ${names.get(code) ?? ""}`.trim();
  return {
    bars: shown.map(([code, v]) => ({
      key: code,
      label: label(code),
      value: v.n,
      valueText: `${v.n} (${share(v.n)})`,
    })),
    max: Math.max(1, ...shown.map(([, v]) => v.n)),
    summary: total
      ? `${label(shown[0][0])} was found most often: ${env.plural(shown[0][1].n, "time")}, ${share(shown[0][1].n)} of ${env.plural(total, "element")} found, in ${counts.errorCases} of ${env.plural(counts.cases, "finished review")} with an error.`
      : "No error elements are on file yet.",
    table: {
      head: [
        "Element",
        "Times found",
        "Share of elements found",
        "Error dollars",
      ],
      rows: shown.map(([code, v]) => [
        label(code),
        String(v.n),
        share(v.n),
        money(v.dollars),
      ]),
    },
    more: Math.max(0, all.length - shown.length),
    note: SHARE_NOTE,
  };
}

// ---------- corrective actions ----------

/** What /api/corrective-actions sends that the start page reads. */
export interface PlanIn {
  status: string;
  flag: "overdue" | "due_soon" | null;
}

export interface PlanChart extends BarChart {
  total: number;
  open: number;
  overdue: number;
}

/** Plans counted by status in the order a plan moves, with the open and past-due counts. A status with no plans still gets a bar of length 0. */
export function planChart(plans: readonly PlanIn[], env: TextEnv): PlanChart {
  const count = new Map<string, number>();
  for (const p of plans) count.set(p.status, (count.get(p.status) ?? 0) + 1);
  const keys = [
    ...PLAN_STATUS_ORDER,
    ...[...count.keys()].filter(
      (k) => !(PLAN_STATUS_ORDER as readonly string[]).includes(k),
    ),
  ];
  const bars = keys.map((k) => ({
    key: k,
    label: PLAN_STATUS[k] ?? k,
    value: count.get(k) ?? 0,
    valueText: String(count.get(k) ?? 0),
  }));
  const open = plans.filter((p) =>
    OPEN_PLAN_STATUSES.includes(p.status),
  ).length;
  const overdue = plans.filter(
    (p) => OPEN_PLAN_STATUSES.includes(p.status) && p.flag === "overdue",
  ).length;
  return {
    bars,
    max: Math.max(1, ...bars.map((b) => b.value)),
    summary: plans.length
      ? `${env.plural(plans.length, "plan")} in all. ${open} ${open === 1 ? "is" : "are"} open and ${overdue} ${overdue === 1 ? "is" : "are"} past the due date.`
      : "No corrective action plan is on file yet.",
    table: {
      head: ["Status", "Plans"],
      rows: bars.map((b) => [b.label, b.valueText]),
    },
    more: 0,
    total: plans.length,
    open,
    overdue,
  };
}

// ---------- Federal upload file ----------

/** What /api/transmittals sends that the start page reads. The list is newest first. */
export interface UploadIn {
  fiscal_year: number;
  case_type: string;
  review_count: number;
  status: string;
}

export interface UploadLine {
  caseType: string;
  label: string;
  /** The newest file's status, or "none" when no file was made. */
  status: string;
  text: string;
  /** The status in a few words, after the label. */
  short: string;
}

export interface UploadView {
  lines: UploadLine[];
  /** Files in any fiscal year that wait for approval. */
  waiting: number;
}

const UPLOAD_TYPES: [string, string][] = [
  ["Active", "Active reviews"],
  ["Negative", "Negative reviews"],
];

/**
 * The newest Federal upload file for each case type in the fiscal year, in the words of the Federal upload file page.
 * A withdrawn file counts only when no other file exists for that type. With no file the line says so; nothing is invented.
 */
export function uploadView(
  files: readonly UploadIn[],
  fiscalYear: number,
  env: Pick<TextEnv, "plural">,
): UploadView {
  return {
    waiting: files.filter((f) => f.status === "drafted").length,
    lines: UPLOAD_TYPES.map(([type, label]) => {
      const mine = files.filter(
        (f) => f.fiscal_year === fiscalYear && f.case_type === type,
      );
      const f = mine.find((x) => x.status !== "withdrawn") ?? mine[0];
      return f
        ? {
            caseType: type,
            label,
            status: f.status,
            text: `${UPLOAD_STATUS[f.status] ?? f.status}. ${env.plural(f.review_count, "review")} in the file.`,
            short: UPLOAD_STATUS[f.status] ?? f.status,
          }
        : {
            caseType: type,
            label,
            status: "none",
            text: `No upload file is made for fiscal year ${fiscalYear}.`,
            short: "No file yet",
          };
    }),
  };
}
