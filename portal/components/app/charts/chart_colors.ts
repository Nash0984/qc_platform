// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The one list of colors the charts use, each a theme token with the token it sits on and the lowest contrast ratio it must keep (WCAG 2.2 1.4.3 for text, 1.4.11 for lines and bars). The chart parts read the token names here; test/chart_colors.test.ts checks every pair in every installed design.
 * @module components/app/charts/chart_colors
 * @see docs/DESIGN_TOKENS.md
 * @remarks
 * Data handled: none - color token names only.
 * Access: none - display values.
 */

/** A chart color: the CSS token, and either the token it must stand out from with the lowest ratio, or `decorative` when the color carries no meaning (a gridline whose value is also written as text). */
export type ChartColor =
  | { cssVar: string; against: string; min: number }
  | { cssVar: string; decorative: true };

export const CHART_COLORS = {
  /** Lines, dots, range lines and bars. Every value they show is also written as text and in the table. */
  series: { cssVar: "--color-action", against: "--color-surface", min: 3 },
  /** The baseline and the tick marks. */
  axis: { cssVar: "--color-border-input", against: "--color-surface", min: 3 },
  /** Values, axis numbers and names. */
  text: { cssVar: "--color-text", against: "--color-surface", min: 4.5 },
  /** Notes, units and the axis numbers that are not a finding. */
  textMuted: {
    cssVar: "--color-text-muted",
    against: "--color-surface",
    min: 4.5,
  },
  /** The chart background. */
  surface: { cssVar: "--color-surface", decorative: true },
  /** Gridlines. Each gridline's value is written on the axis. */
  grid: { cssVar: "--color-border", decorative: true },
} as const satisfies Record<string, ChartColor>;

/** `var(--token)` for a chart color, for an inline style. */
export const cv = (role: keyof typeof CHART_COLORS): string =>
  `var(${CHART_COLORS[role].cssVar})`;

/** A see-through wash of the series color over the surface, for the forecast range. The edges of the range are drawn with the full series color, so the range stays visible without the wash. */
export const SERIES_WASH = `color-mix(in srgb, ${cv("series")} 14%, ${cv("surface")})`;
