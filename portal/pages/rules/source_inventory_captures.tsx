// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Separates verified content capture from semantic review in the source register.
 * @module pages/rules/source_inventory_captures
 * @remarks
 * Data handled: source counts and immutable repository locators only.
 * Access: inherits the Rules page and inventory API permissions.
 */
import { Stat } from "@/components/app/bits";
import { revisionUrl } from "./source_links";
import type { Inventory } from "./source_inventory_types";

/** Counts are source occurrences, never installed or legally validated policy. */
export function SourceInventoryCaptures({ data }: { data: Inventory }) {
  const capture = data.portfolioCapture;
  if (!capture) return null;
  return (
    <section aria-labelledby="portfolio-capture-heading" className="space-y-3">
      <h3 id="portfolio-capture-heading" className="text-lg font-bold">
        Captured portfolio contents
      </h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Recorded Git file captures"
          value={capture.repositories.reduce(
            (n, row) => n + row.filesCaptured,
            0,
          )}
        />
        <Stat
          label="SQL definitions captured"
          value={capture.databases.reduce(
            (n, row) => n + row.capturedDefinitions,
            0,
          )}
        />
        <Stat
          label="Native workbooks captured"
          value={capture.workbooks.capturedNativeWorkbooks}
        />
        <Stat
          label="Notion representations reviewed"
          value={capture.notion.reviewedRepresentations}
        />
      </div>
      <p className="text-sm">
        These are capture-time observations, not live verification. Supporting
        source caches are not bundled with the application. Captured bytes are
        not completed code review or approved policy. Git counts cover the saved
        revisions below—not every branch or historical version. SQL definitions
        are source assets, not installed rules. Portfolio inspection remains
        incomplete.
      </p>
      <p className="text-sm">
        {
          capture.databases.filter(
            (row) => row.captureConsistency === "single_statement_snapshot",
          ).length
        }{" "}
        databases have one-statement definition snapshots;{" "}
        {
          capture.databases.filter(
            (row) => row.captureConsistency !== "single_statement_snapshot",
          ).length
        }{" "}
        have separate statement observations only. Neither includes a complete
        review of database contents or table rows.
      </p>
      <p className="text-sm">
        {capture.workbooks.versionBoundNativeWorkbooks.toLocaleString()} native
        workbook captures have matching before/after Drive versions, from{" "}
        {capture.workbooks.knownNativeWorkbooks.toLocaleString()} known workbook
        sources. Other Drive formats remain separate. Notion review covers{" "}
        {capture.notion.reviewedRepresentations.toLocaleString()} of{" "}
        {capture.notion.capturedRepresentations.toLocaleString()} returned
        representations; linked code and unreturned content need their own
        inspection.
      </p>
      <details className="rounded border p-3">
        <summary className="cursor-pointer font-semibold">
          Saved source revision details
        </summary>
        <ul className="mt-2 space-y-3 text-sm">
          {capture.repositories.map((row) => (
            <li key={`${row.repository}:${row.revision}`} className="min-w-0">
              <a
                href={revisionUrl(row.repository, row.revision) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all underline"
              >
                {row.repository}
              </a>{" "}
              · {row.filesCaptured.toLocaleString()} files
              <p className="break-all font-mono text-xs">{row.revision}</p>
              <p>
                Commit-bound hashes were verified at capture time
                {row.verifiedAt ? ` (${row.verifiedAt})` : ""}; content review
                remains pending. Evidence:{" "}
                {(
                  {
                    manifest_unavailable:
                      "capture manifest unavailable in this runtime",
                    manifest_changed:
                      "capture manifest changed; re-verification required",
                    blob_cache_unavailable:
                      "blob cache unavailable in this runtime",
                    manifest_locator_invalid:
                      "invalid capture manifest locator",
                    manifest_available_blobs_not_reverified:
                      "manifest available; blob hashes not reverified here",
                    not_checked: "runtime evidence not checked in this export",
                  } as Record<string, string>
                )[row.evidenceState] ?? "not checked"}
                .
              </p>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
