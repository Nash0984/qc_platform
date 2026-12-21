// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads the payment error rates published by FNS (named FNA since June 1, 2026), by jurisdiction and fiscal year and national, from settings/data and answers lookups and rankings. A malformed file fails loudly.
 * @module domain/official_rates
 * @see settings/data/snap-state-error-rates.json; settings/data/snap-national-error-rates.json
 * @remarks
 * Data handled: none - published aggregate rates only.
 * Access: none - read-only lookups.
 */
import { readFileSync } from "node:fs";
import { z } from "zod";

const Pct = z.number().min(0).max(100);
const StateFile = z.object({
  source: z.object({
    citation: z.string(),
    url: z.string().optional(),
    tier: z.number(),
  }),
  rows: z.array(
    z.object({
      fiscalYear: z.string().regex(/^FY\d{4}$/),
      jurisdiction: z.string().length(2),
      overpaymentPct: Pct,
      underpaymentPct: Pct,
      paymentErrorRatePct: Pct,
    }),
  ),
  sourcesByYear: z
    .record(z.string(), z.object({ citation: z.string(), tier: z.number() }))
    .optional(),
});
const NationalFile = z.object({
  rows: z.array(
    z.object({
      fiscalYear: z.string().regex(/^FY\d{4}$/),
      paymentErrorRatePct: Pct.nullable().optional(),
      overpaymentPct: Pct.nullable().optional(),
      underpaymentPct: Pct.nullable().optional(),
      tier: z.number().optional(),
      citation: z.string().optional(),
      note: z.string().optional(),
    }),
  ),
});
export interface Published {
  pct: number;
  overPct: number | null;
  underPct: number | null;
  citation: string;
  tier: number;
}
const load = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../settings/data/${name}`, import.meta.url),
      "utf8",
    ),
  );

export class OfficialRates {
  private state: z.infer<typeof StateFile>;
  private national: z.infer<typeof NationalFile>;
  constructor(files?: { state: unknown; national: unknown }) {
    this.state = StateFile.parse(
      files?.state ?? load("snap-state-error-rates.json"),
    );
    this.national = NationalFile.parse(
      files?.national ?? load("snap-national-error-rates.json"),
    );
  }
  forState(jurisdiction: string, fy: number): Published | null {
    const r = this.state.rows.find(
      (x) => x.fiscalYear === `FY${fy}` && x.jurisdiction === jurisdiction,
    );
    const src = this.state.sourcesByYear?.[`FY${fy}`] ?? this.state.source;
    return r
      ? {
          pct: r.paymentErrorRatePct,
          overPct: r.overpaymentPct,
          underPct: r.underpaymentPct,
          citation: src.citation,
          tier: src.tier,
        }
      : null;
  }
  forNation(fy: number): Published | null {
    const r = this.national.rows.find((x) => x.fiscalYear === `FY${fy}`);
    if (
      !r ||
      r.paymentErrorRatePct === null ||
      r.paymentErrorRatePct === undefined
    )
      return null;
    return {
      pct: r.paymentErrorRatePct,
      overPct: r.overpaymentPct ?? null,
      underPct: r.underpaymentPct ?? null,
      citation: r.citation ?? "FNS",
      tier: r.tier ?? 3,
    };
  }
  /** Every other jurisdiction's published rate for the year, for ranking. */
  allStates(fy: number): { jurisdiction: string; pct: number }[] {
    return this.state.rows
      .filter((x) => x.fiscalYear === `FY${fy}`)
      .map((x) => ({
        jurisdiction: x.jurisdiction,
        pct: x.paymentErrorRatePct,
      }));
  }
}
