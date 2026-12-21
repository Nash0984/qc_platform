// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file A horizontal bar chart with plain markup, no chart library: one row for each item with its name, its value in words at the end of the row, and a bar from a single baseline that is as long as the value against the largest value. Colors come from the chart color tokens. Each bar is 12 pixels thick with a 4 pixel rounded end.
 * @module components/app/charts/bar_chart
 * @see WCAG 2.2 1.4.1, 1.4.11
 * @remarks
 * Data handled: counts and names handed in by the page; no household or worker detail. Nothing is stored.
 * Access: none - it shows what the caller already read.
 */
import { cv } from "@/components/app/charts/chart_colors";
import type { BarRow } from "@/lib/director_start";

/**
 * The bars. The graphic is one image for a screen reader, which reads the table instead; the values are also written beside each bar, so no value depends on bar length or color.
 */
export function BarChartGraphic({
  rows,
  max,
  label,
}: {
  rows: readonly BarRow[];
  max: number;
  label: string;
}) {
  return (
    <div role="img" aria-label={label}>
      <ul
        className="m-0 list-none p-0"
        style={{ borderLeft: `1px solid ${cv("axis")}` }}
      >
        {rows.map((r) => (
          <li key={r.key} className="mb-3 pl-2 last:mb-0" data-bar={r.key}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 wrap-break-word">{r.label}</span>
              <span
                className="shrink-0 font-bold"
                data-value={r.value}
                style={{ color: cv("text") }}
              >
                {r.valueText}
              </span>
            </div>
            <div
              className="mt-1 h-3"
              style={{
                width: `${(r.value / max) * 100}%`,
                minWidth: r.value > 0 ? 4 : 0,
                background: cv("series"),
                borderRadius: "0 4px 4px 0",
              }}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
