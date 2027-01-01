// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Loads the original content and context of one source asset on demand.
 * @module pages/rules/source_inventory_asset_detail
 * @remarks
 * Data handled: captured source fields rendered as escaped text, never executed.
 * Access: the asset API independently requires sign-in and config:read.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api, errText } from "@/lib/api";
import type { InventoryGlossaryEntry } from "./source_inventory_glossary_types";

interface AssetDetail {
  asset: { capturedValue: unknown };
  sourceRecord: unknown;
  sourceDocumentMetadata: unknown;
  fieldDefinitions: InventoryGlossaryEntry[];
  limitation: string;
}
const pretty = (value: unknown) =>
  JSON.stringify(value, null, 2) ?? String(value);

export function SourceInventoryAssetDetail({
  occurrenceId,
}: {
  occurrenceId: string;
}) {
  const [data, setData] = useState<AssetDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function load() {
    setLoading(true);
    setError("");
    try {
      setData(
        await api<AssetDetail>(
          "GET",
          `/api/rules/inventory/assets/${encodeURIComponent(occurrenceId)}`,
        ),
      );
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }
  return (
    <details
      className="mt-3 min-w-0"
      onToggle={(event) => {
        if (event.currentTarget.open && !data && !loading && !error)
          void load();
      }}
    >
      <summary className="min-h-11 cursor-pointer py-2 font-semibold underline">
        Inspect original asset
      </summary>
      {loading && <p role="status">Loading captured source content…</p>}
      {error && (
        <div role="alert" className="mt-2">
          <p>{error}</p>
          <Button
            type="button"
            variant="outline"
            className="mt-2"
            onClick={() => void load()}
          >
            Try again
          </Button>
        </div>
      )}
      {data && (
        <div className="mt-2 space-y-3">
          <p className="text-sm">{data.limitation}</p>
          <details>
            <summary className="min-h-11 cursor-pointer py-2 underline">
              Shared field definitions
            </summary>
            <dl className="space-y-2 text-sm">
              {data.fieldDefinitions.map((entry) => (
                <div key={entry.key} data-term-key={entry.key}>
                  <dt className="break-all font-mono font-semibold">
                    {entry.term}
                  </dt>
                  <dd>{entry.definition}</dd>
                </div>
              ))}
            </dl>
          </details>
          <pre
            role="region"
            aria-label="Original source asset content"
            tabIndex={0}
            className="max-h-96 max-w-full overflow-auto whitespace-pre-wrap break-all rounded bg-code-block p-3 text-xs"
          >
            {pretty(data.asset.capturedValue)}
          </pre>
          <details>
            <summary className="min-h-11 cursor-pointer py-2 underline">
              Enclosing source record and provenance
            </summary>
            <pre
              role="region"
              aria-label="Original asset source context"
              tabIndex={0}
              className="mt-2 max-h-96 max-w-full overflow-auto whitespace-pre-wrap break-all rounded bg-code-block p-3 text-xs"
            >
              {pretty({
                sourceRecord: data.sourceRecord,
                sourceDocumentMetadata: data.sourceDocumentMetadata,
              })}
            </pre>
          </details>
        </div>
      )}
    </details>
  );
}
