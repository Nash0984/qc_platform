// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Two small helpers for rates: a fraction as a percent in words ("No data" when there is none), and the federal fiscal year (October to September) a date falls in. The director start page and the forecast panel read them, so a rate is written one way.
 * @module lib/rates
 * @see 7 CFR 275.23
 * @remarks
 * Data handled: none - numbers and dates only.
 * Access: none - pure functions.
 */

/** A rate (a fraction from 0 to 1) as a percent, or "No data". One decimal unless `digits` says otherwise. */
export const formatRate = (v: number | null | undefined, digits = 1): string =>
  v === null || v === undefined ? "No data" : `${(v * 100).toFixed(digits)}%`;

/** The federal fiscal year (October to September) a YYYY-MM-DD date falls in. October 1, 2026 is in fiscal year 2027. */
export function fiscalYearOn(ymd: string): number {
  const [y, m] = ymd.split("-").map(Number);
  return m >= 10 ? y + 1 : y;
}
