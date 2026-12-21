// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file A line chart drawn in plain SVG, no chart library: the rate for each month as a dot joined by a line that breaks where a month has no rate, the 95 percent Wilson range for each month as a vertical line, and next month's forecast as a hollow dot on a dashed line with its likely range as a shaded band. The last month and the forecast carry their values as text. It is drawn at the width of its box, at least 240 pixels, so text stays 14 pixels on a phone.
 * @module components/app/charts/rate_chart
 * @see WCAG 2.2 1.4.1, 1.4.11
 * @remarks
 * Data handled: monthly rates and counts handed in by the page; no household or worker detail. Nothing is stored.
 * Access: none - it shows what the caller already read.
 */
import { useLayoutEffect, useRef, useState } from "react";
import { SERIES_WASH, cv } from "@/components/app/charts/chart_colors";
import type { RateChart } from "@/lib/director_start";
import { formatRate } from "@/lib/rates";

const HEIGHT = 260;
const LEFT = 48;
const RIGHT = 12;
const TOP = 24;
const BOTTOM = 32;
/** Least width between two month labels on the x-axis, in pixels. */
const LABEL_GAP = 78;
const FONT = 14;
/** Width of one character of the bold 14 pixel value label, and the room kept around a label, in pixels. Used only to keep the two value labels apart; the browser test measures the real boxes. */
const CHAR = 9;
const PAD = 6;

/** The width of an element, kept current as the window changes. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setWidth(Math.max(240, Math.floor(el.clientWidth)));
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return { ref, width };
}

export function RateChartGraphic({
  chart,
  label,
  month,
  shortMonth,
}: {
  chart: RateChart;
  label: string;
  /** A month such as "2026-10" in words. */
  month: (ym: string) => string;
  /** The same month, short, for the x-axis. */
  shortMonth: (ym: string) => string;
}) {
  const { ref, width } = useWidth();
  const { marks, axis } = chart;
  const n = marks.length;
  const plotW = width - LEFT - RIGHT;
  const plotH = HEIGHT - TOP - BOTTOM;
  const x = (i: number) => LEFT + (plotW / n) * (i + 0.5);
  const y = (v: number) => TOP + plotH * (1 - v / axis.max);
  const every = Math.max(1, Math.ceil(LABEL_GAP / (plotW / n)));
  // The line breaks at a month with no rate: a gap is never joined across.
  const line = marks
    .map((m, i) => ({ m, i }))
    .filter(({ m }) => !m.forecast)
    .map(({ m, i }, k, all) =>
      m.rate === null
        ? ""
        : `${all[k - 1] && all[k - 1].m.rate !== null ? "L" : "M"}${x(i).toFixed(1)} ${y(m.rate).toFixed(1)}`,
    )
    .join("");
  const fi = marks.findIndex((m) => m.forecast);
  const li = marks.reduce(
    (at, m, i) => (!m.forecast && m.rate !== null ? i : at),
    -1,
  );
  const bandHalf = Math.min(20, (plotW / n) * 0.3);
  const lm = li >= 0 ? marks[li] : null;
  const fm = fi >= 0 ? marks[fi] : null;
  const latestText = lm ? formatRate(lm.rate) : "";
  const forecastText = fm ? formatRate(fm.rate) : "";
  // Value labels: the last month's above its range, the forecast's above its band. When their boxes would meet, the forecast's goes below its band.
  const latestBox =
    lm && fm
      ? {
          right: x(li),
          left: x(li) - latestText.length * CHAR,
          top: y(lm.high!) - 8 - FONT,
          bottom: y(lm.high!) - 8,
        }
      : null;
  const above = fm
    ? {
        right: x(fi) + bandHalf,
        left: x(fi) + bandHalf - forecastText.length * CHAR,
        top: y(fm.high!) - 8 - FONT,
        bottom: y(fm.high!) - 8,
      }
    : null;
  const meets =
    latestBox &&
    above &&
    latestBox.left - PAD < above.right &&
    above.left - PAD < latestBox.right &&
    latestBox.top - PAD < above.bottom &&
    above.top - PAD < latestBox.bottom;
  const forecastY = fm ? (meets ? y(fm.low!) + 8 + FONT : y(fm.high!) - 8) : 0;
  return (
    <div ref={ref} className="w-full">
      <svg
        role="img"
        aria-label={label}
        width={width}
        height={HEIGHT}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        className="block max-w-full"
        style={{ fontSize: FONT }}
      >
        {axis.ticks.map((t) => (
          <g key={t}>
            <line
              x1={LEFT}
              x2={width - RIGHT}
              y1={y(t)}
              y2={y(t)}
              style={{ stroke: t === 0 ? cv("axis") : cv("grid") }}
              strokeWidth={1}
            />
            <text
              x={LEFT - 8}
              y={y(t)}
              dy="0.35em"
              textAnchor="end"
              style={{ fill: cv("textMuted") }}
            >
              {formatRate(t, 0)}
            </text>
          </g>
        ))}
        {marks.map((m, i) =>
          (n - 1 - i) % every === 0 ? (
            <text
              key={m.month}
              x={x(i)}
              y={HEIGHT - 8}
              textAnchor={i === n - 1 ? "end" : "middle"}
              style={{ fill: cv("textMuted") }}
            >
              {shortMonth(m.month)}
            </text>
          ) : null,
        )}
        {fm && (
          <>
            <rect
              x={x(fi) - bandHalf}
              width={bandHalf * 2}
              y={y(fm.high!)}
              height={Math.max(1, y(fm.low!) - y(fm.high!))}
              style={{ fill: SERIES_WASH }}
            />
            {[fm.high!, fm.low!].map((v) => (
              <line
                key={v}
                x1={x(fi) - bandHalf}
                x2={x(fi) + bandHalf}
                y1={y(v)}
                y2={y(v)}
                style={{ stroke: cv("series") }}
                strokeWidth={2}
              />
            ))}
            {lm && (
              <line
                x1={x(li)}
                y1={y(lm.rate!)}
                x2={x(fi)}
                y2={y(fm.rate!)}
                style={{ stroke: cv("series") }}
                strokeWidth={2}
                strokeDasharray="6 4"
              />
            )}
          </>
        )}
        <path
          d={line}
          fill="none"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ stroke: cv("series") }}
        />
        {marks.map((m, i) =>
          m.rate === null ? (
            <g key={m.month} data-month={m.month} data-gap={m.why}>
              <title>{`${month(m.month)}: no rate. ${m.why}.`}</title>
              <line
                x1={x(i) - 5}
                x2={x(i) + 5}
                y1={y(0)}
                y2={y(0)}
                strokeWidth={2}
                style={{ stroke: cv("axis") }}
              />
            </g>
          ) : (
            <g
              key={m.month}
              data-month={m.month}
              data-rate={m.rate}
              data-low={m.low}
              data-high={m.high}
              data-forecast={m.forecast}
            >
              <title>
                {m.forecast
                  ? `${month(m.month)}, forecast: ${formatRate(m.rate)}, probably between ${formatRate(m.low)} and ${formatRate(m.high)}.`
                  : `${month(m.month)}: ${m.errors} of ${m.cases} finished reviews with an error (${formatRate(m.rate)}). Probably between ${formatRate(m.low)} and ${formatRate(m.high)}.`}
              </title>
              {!m.forecast && (
                <line
                  x1={x(i)}
                  x2={x(i)}
                  y1={y(m.high!)}
                  y2={y(m.low!)}
                  style={{ stroke: cv("series") }}
                  strokeWidth={2}
                />
              )}
              <circle
                cx={x(i)}
                cy={y(m.rate)}
                r={5}
                strokeWidth={2}
                style={{
                  fill: m.forecast ? cv("surface") : cv("series"),
                  stroke: m.forecast ? cv("series") : cv("surface"),
                }}
              />
            </g>
          ),
        )}
        {lm && (
          <text
            data-label="latest"
            x={x(li)}
            y={y(lm.high!) - 8}
            textAnchor={fm ? "end" : "middle"}
            fontWeight={700}
            style={{ fill: cv("text") }}
          >
            {latestText}
          </text>
        )}
        {fm && (
          <text
            data-label="forecast"
            data-below={meets ? "true" : "false"}
            x={x(fi) + bandHalf}
            y={forecastY}
            textAnchor="end"
            fontWeight={700}
            style={{ fill: cv("text") }}
          >
            {forecastText}
          </text>
        )}
      </svg>
    </div>
  );
}
