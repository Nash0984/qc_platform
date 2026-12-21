// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The frame every start-page chart sits in: a title, one sentence on what the chart shows, an optional note and key, the chart, and a "Show as table" section that holds the same numbers as a table for screen readers and keyboard users.
 * @module components/app/charts/chart_frame
 * @see WCAG 2.2 1.1.1, 1.3.1, 1.4.1, 1.4.11
 * @remarks
 * Data handled: counts and rates handed in by the page; no household or worker detail. Nothing is stored.
 * Access: none - it shows what the caller already read.
 */
import { useId, type ReactNode } from "react";
import { Disclosure } from "@/components/app/bits";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

/** The rows of a chart's table: the header cells, then one array of cells for each row. */
export interface ChartTable {
  head: readonly string[];
  rows: readonly (readonly string[])[];
}

export function ChartFigure({
  title,
  summary,
  note,
  legend,
  table,
  children,
}: {
  title: string;
  /** One sentence on what the chart shows. It is visible text, so it needs no other label. */
  summary: string;
  /** What the chart does not show, in plain words. */
  note?: ReactNode;
  /** The key for the marks, as text. Needed when the chart has more than one kind of mark. */
  legend?: ReactNode;
  table: ChartTable;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <figure
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-summary`}
      className="m-0 mt-4"
    >
      <figcaption>
        <h3 id={`${id}-title`} className="m-0 text-base font-bold">
          {title}
        </h3>
        <p id={`${id}-summary`} className="m-0 mt-1 text-sm">
          {summary}
        </p>
        {note && (
          <p className="m-0 mt-1 text-sm text-muted-foreground">{note}</p>
        )}
      </figcaption>
      {legend}
      <div className="mt-3">{children}</div>
      <Disclosure summary="Show as table" className="mt-2">
        <Table aria-label={`${title}, as a table`}>
          <TableHeader>
            <TableRow>
              {table.head.map((h) => (
                <TableHead key={h}>{h}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {table.rows.map((cells) => (
              <TableRow key={cells[0]}>
                {cells.map((c, i) => (
                  <TableCell key={table.head[i]}>{c}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Disclosure>
    </figure>
  );
}
