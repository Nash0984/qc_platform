// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows recovered historical database schema metadata as a distinct inventory source.
 * @module pages/rules/source_inventory_database_schema
 * @remarks
 * Data handled: captured schema/table/column metadata and source hashes only; no database contents are shown.
 * Access: receives the capture through the protected Rules inventory response.
 */
import { Banner, Empty, Stat } from "@/components/app/bits";
import type { Inventory } from "./source_inventory_types";

const format = (value: number) => value.toLocaleString();
const text = (value: string | null) =>
  value === null || value.trim() === "" ? "Unknown" : value;

export function HistoricalDatabaseSchema({
  data,
  search,
}: {
  data: Inventory;
  search: string;
}) {
  const capture = data.databaseSchemaCapture;
  const needle = search.trim().toLowerCase();

  if (!capture) {
    return (
      <section
        aria-labelledby="historical-schema-heading"
        className="space-y-3 border-t pt-4"
      >
        <h3 id="historical-schema-heading" className="text-lg font-bold">
          Historical Replit / Helium CSV schema capture
        </h3>
        <Empty>
          No historical database schema capture is available in this inventory.
          This does not describe the current runtime or current Neon catalog.
        </Empty>
      </section>
    );
  }

  const searchable = [
    capture.sourceLocator,
    capture.sourceSha256,
    capture.registerDate ?? "",
    capture.queryObservedAt ?? "",
    capture.inspection,
    capture.limitation,
    capture.tableCount,
    capture.columnRows,
    capture.distinctColumnIdentities,
    capture.duplicateColumnOccurrences,
    ...capture.schemas.flatMap((schema) => [
      schema.schema,
      schema.tableCount,
      schema.columnRows,
    ]),
  ]
    .join(" ")
    .toLowerCase();

  return (
    <section
      aria-labelledby="historical-schema-heading"
      className="space-y-3 border-t pt-4"
    >
      <div>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 id="historical-schema-heading" className="text-lg font-bold">
            Historical Replit / Helium CSV schema capture
          </h3>
          <span className="inline-flex min-h-7 items-center border border-input bg-secondary px-2 text-sm font-semibold">
            Metadata only
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Recovered historical schema metadata, displayed separately from
          installed runtime records and the current Neon catalog. Schema names
          and metadata counts do not establish policy scope, program coverage,
          table contents, or rule counts.
        </p>
      </div>

      {needle && !searchable.includes(needle) ? (
        <Empty>No historical schema metadata matches this search.</Empty>
      ) : (
        <div className="space-y-4">
          {!capture.matchesSourceBytes && (
            <div role="status">
              <Banner tone="warn" slim className="mb-0">
                <strong>Source-byte freshness warning:</strong> the historical
                capture SHA does not match the available source bytes. Treat
                this as stale or unmatched metadata, not a current database
                observation.
              </Banner>
            </div>
          )}
          {capture.matchesSourceBytes && (
            <div role="status">
              <Banner tone="ok" slim className="mb-0">
                The capture SHA matches the inventoried source file. This
                verifies source-file identity only, not freshness of any
                database.
              </Banner>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat
              label="Captured table count (schema metadata)"
              value={format(capture.tableCount)}
              note="Not table-content inspection or rule count"
            />
            <Stat
              label="Captured column rows"
              value={format(capture.columnRows)}
              note="Metadata rows only"
            />
            <Stat
              label="Distinct column identities"
              value={format(capture.distinctColumnIdentities)}
              note="As represented in the capture"
            />
            <Stat
              label="Duplicate column occurrences"
              value={format(capture.duplicateColumnOccurrences)}
              note="Metadata occurrence count"
            />
          </div>

          <div className="grid grid-cols-1 gap-x-6 gap-y-3 rounded border p-3 text-sm sm:grid-cols-2">
            <div>
              <h4 className="font-semibold">Original query time</h4>
              <p>{text(capture.queryObservedAt)}</p>
              <p className="text-muted-foreground">
                Unknown means no query timestamp was captured.
              </p>
            </div>
            <div>
              <h4 className="font-semibold">Register date</h4>
              <p>{text(capture.registerDate)}</p>
              <p className="text-muted-foreground">
                Historical register date—not a database observation time.
              </p>
            </div>
            <div>
              <h4 className="font-semibold">Inspection</h4>
              <p>Metadata-only inspection ({capture.inspection})</p>
              <p className="text-muted-foreground">
                No full table-content inspection is represented here.
              </p>
            </div>
            <div className="min-w-0">
              <h4 className="font-semibold">Literal source locator</h4>
              <p className="break-all font-mono">{capture.sourceLocator}</p>
            </div>
            <div className="min-w-0 sm:col-span-2">
              <h4 className="font-semibold">Source SHA-256</h4>
              <p className="break-all font-mono text-xs">
                {capture.sourceSha256}
              </p>
            </div>
          </div>

          <div>
            <h4 className="font-semibold">Per-schema metadata counts</h4>
            <p className="mb-2 text-sm text-muted-foreground">
              Names are literal schema identifiers from the historical capture;
              counts are not programs, policy coverage, or inspected table
              contents.
            </p>
            {capture.schemas.length ? (
              <ul className="divide-y border-y">
                {capture.schemas.map((schema, index) => (
                  <li
                    key={`${schema.schema}:${index}`}
                    className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_repeat(2,minmax(9rem,auto))] sm:items-center sm:gap-4"
                  >
                    <h5 className="break-all font-mono font-semibold">
                      {schema.schema}
                    </h5>
                    <p className="text-sm">
                      <span className="font-semibold">
                        {format(schema.tableCount)}
                      </span>{" "}
                      captured tables
                    </p>
                    <p className="text-sm">
                      <span className="font-semibold">
                        {format(schema.columnRows)}
                      </span>{" "}
                      captured column rows
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No per-schema breakdown was recorded.</Empty>
            )}
          </div>

          <p className="text-sm text-muted-foreground">{capture.limitation}</p>
        </div>
      )}
    </section>
  );
}
