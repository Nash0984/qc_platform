// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file The error elements ranked by how often they were found, with a "Show as table" section that adds the error dollars. Shown on the Error results page.
 * @module components/app/element_ranking
 * @see FNS-380-1 item 12
 * @remarks
 * Data handled: counts and dollar totals by error element; no household detail.
 * Access: none - it draws the GET /api/analytics result the page already read.
 */
import { S, money, type Analytics } from "@/lib/api";
import { plural } from "@/lib/terms";
import { Empty, Panel } from "@/components/app/bits";
import { ChartFigure } from "@/components/app/charts/chart_frame";
import { BarChartGraphic } from "@/components/app/charts/bar_chart";
import { elementChart } from "@/lib/director_start";

export function ElementRanking({ results }: { results: Analytics }) {
  const chart = elementChart(
    results.byElem,
    new Map(Object.entries(S.ref!.ELNAME)),
    { errorCases: results.errors, cases: results.cases },
    money,
    { plural, month: (ym) => ym },
  );
  return (
    <Panel title="Error elements">
      {chart.bars.length === 0 ? (
        <Empty>No errors by element have been found.</Empty>
      ) : (
        <>
          <ChartFigure
            title="Error elements, most often found first"
            summary={chart.summary}
            note={chart.note}
            table={chart.table}
          >
            <BarChartGraphic
              rows={chart.bars}
              max={chart.max}
              label="Error elements, most often found first. The same values are in the table below."
            />
          </ChartFigure>
          {chart.more > 0 && (
            <p className="mt-2 mb-0 text-sm text-muted-foreground">
              {chart.more} more {chart.more === 1 ? "element" : "elements"} not
              shown.
            </p>
          )}
        </>
      )}
    </Panel>
  );
}
