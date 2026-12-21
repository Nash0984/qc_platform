// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The Wilson score interval for a share of cases (k of n, 95 percent), moved here from server/domain/second_look_backtest.ts so the server and the web app count a range one way.
 * @module shared/wilson
 * @see Wilson, E. B. (1927), Journal of the American Statistical Association 22(158), 209-212
 * @remarks
 * Data handled: none - counts only.
 * Access: none - pure function.
 */

export interface Interval {
  estimate: number | null;
  low: number | null;
  high: number | null;
  n: number;
}

/** Wilson score interval for k of n (z = 1.96, 95 percent). With n = 0 every figure is null: no data is never a zero. */
export function wilson(k: number, n: number, z = 1.96): Interval {
  if (!Number.isInteger(k) || !Number.isInteger(n) || n < 0 || k < 0 || k > n)
    throw new RangeError("wilson needs 0 <= k <= n, both whole numbers");
  if (n === 0) return { estimate: null, low: null, high: null, n: 0 };
  const p = k / n;
  const z2 = z * z;
  const centre = (p + z2 / (2 * n)) / (1 + z2 / n);
  const half =
    (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
  return {
    estimate: p,
    low: Math.max(0, centre - half),
    high: Math.min(1, centre + half),
    n,
  };
}
