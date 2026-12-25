// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Projects non-rule source assets without executing or approving them.
 * @module rules/inventory_assets
 * @remarks
 * Data handled: source metadata; original content is opt-in for protected detail and export routes and is never executed.
 * Access: called only by the protected read-only source inventory.
 */
import { z } from "zod";
import type { InventorySource } from "./inventory.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

const object = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const text = (value: unknown) => (typeof value === "string" ? value : null);
const pointerPart = (value: string) =>
  value.replaceAll("~", "~0").replaceAll("/", "~1");

/** Read field names from complete structured values without executing source text. */
export function sourceAssetFieldNames(value: unknown): Set<string> {
  const names = new Set<string>();
  const pending = [value];
  const seen = new Set<object>();
  while (pending.length) {
    const item = pending.pop();
    if (!item || typeof item !== "object" || seen.has(item)) continue;
    seen.add(item);
    if (Array.isArray(item)) {
      for (const child of item) pending.push(child);
    } else {
      for (const [key, child] of Object.entries(item)) {
        names.add(key);
        pending.push(child);
      }
    }
  }
  return names;
}
const provenanceSchema = z.object({
  schemaVersion: z.literal(1),
  sources: z.array(
    z.object({
      locator: z.string(),
      repository: z.string(),
      revision: z.string().regex(/^[a-f0-9]{40}$/),
      path: z.string(),
      blobSha: z.string().regex(/^[a-f0-9]{40}$/),
      sha256: z.string().regex(/^[a-f0-9]{64}$/),
      bytes: z.number().int().nonnegative().optional(),
    }),
  ),
});

/** Attach an upstream identity only when its captured bytes match this snapshot. */
export function linkInventoryProvenance(
  sources: InventorySource[],
  value: unknown,
) {
  const captures =
    value === undefined ? [] : provenanceSchema.parse(value).sources;
  return {
    captures,
    sources: sources.map((source) => {
      const candidates = captures.filter((c) => c.locator === source.locator);
      const matches = candidates.filter((c) => c.sha256 === source.sha256);
      return {
        ...source,
        upstream: matches[0] ?? null,
        upstreamCaptures: matches,
        provenanceFreshness: !candidates.length
          ? "not_recorded"
          : matches.length
            ? "current"
            : "changed_since_capture",
      };
    }),
  };
}

/** SQL, parameters and decision-graph nodes are distinct assets, not extra eligibility rules. */
export function captureSupplementalAssets(
  sources: InventorySource[],
  snapshots: Pick<ReadonlyMap<string, unknown>, "get">,
  hash: (value: unknown) => string,
  includeCapturedValues = false,
) {
  const fieldNames = new Set<string>();
  const sourceRecords: {
    sourceId: string;
    locator: string;
    sourceSha256: string | null;
    jsonPointer: string;
    sourceRecord: Record<string, unknown>;
  }[] = [];
  const records: {
    occurrenceId: string;
    kind: string;
    name: string;
    representation: string;
    programNamespace: string | null;
    jurisdiction: string | null;
    effectiveFrom: string | null;
    effectiveTo: string | null;
    sourceStatus: string | null;
    sourceDatabase: string | null;
    sourceId: string;
    locator: string;
    jsonPointer: string;
    contentSha256: string;
    inspection: InventorySource["inspection"];
    authorityVerified: false;
    installed: false;
    capturedValue?: unknown;
  }[] = [];
  for (const source of sources) {
    const envelope = object(snapshots.get(source.locator));
    if (!envelope) continue;
    const add = (
      payload: unknown,
      jsonPointer: string,
      fields: Pick<
        (typeof records)[number],
        "kind" | "name" | "representation"
      > &
        Partial<
          Pick<
            (typeof records)[number],
            | "programNamespace"
            | "jurisdiction"
            | "effectiveFrom"
            | "effectiveTo"
            | "sourceStatus"
          >
        >,
    ) => {
      for (const key of sourceAssetFieldNames(payload)) fieldNames.add(key);
      const contentSha256 = hash(payload);
      records.push({
        programNamespace: null,
        jurisdiction: null,
        effectiveFrom: null,
        effectiveTo: null,
        sourceStatus: null,
        ...fields,
        sourceDatabase: text(envelope.sourceDatabase),
        sourceId: source.id,
        locator: source.locator,
        jsonPointer,
        contentSha256,
        occurrenceId: hash([
          source.id,
          source.sha256,
          jsonPointer,
          contentSha256,
        ]),
        inspection: source.inspection,
        authorityVerified: false,
        installed: false,
        ...(includeCapturedValues ? { capturedValue: payload } : {}),
      });
    };
    if (
      envelope.assetKind === "portfolio_architecture_model" &&
      object(envelope.tables) &&
      object(envelope.capture)
    ) {
      add(envelope, "", {
        kind: "portfolio_architecture_model",
        name: text(envelope.title) ?? "Captured portfolio architecture model",
        representation: "database_relation_snapshot",
        sourceStatus: text(envelope.sourceStatus),
      });
    }
    if (Array.isArray(envelope.objects)) {
      for (const [index, candidate] of envelope.objects.entries()) {
        const sql = object(candidate);
        if (
          sql &&
          typeof sql.definition === "string" &&
          typeof sql.object_kind === "string" &&
          typeof sql.object_name === "string" &&
          typeof sql.schema_name === "string"
        ) {
          const signature =
            typeof sql.signature === "string"
              ? sql.signature
              : JSON.stringify(sql.signature);
          add(candidate, `/objects/${index}`, {
            kind: "database_definition",
            representation: sql.object_kind,
            name: `${sql.schema_name}.${sql.object_name}${signature ? ` — ${signature}` : ""}`,
          });
        }
      }
    }
    if (!Array.isArray(envelope.records)) continue;
    for (const [index, candidate] of envelope.records.entries()) {
      const wrapper = object(candidate);
      const payload = object(wrapper?.payload);
      if (!payload) continue;
      const previousCount = records.length;
      if (object(payload._meta)) {
        add(payload._meta, `/records/${index}/payload/_meta`, {
          kind: "source_index_metadata",
          name: "Source-declared index metadata",
          representation: "source_metadata_snapshot",
        });
      }
      if (
        typeof payload.id === "string" &&
        typeof payload.type === "string" &&
        payload.content !== undefined
      ) {
        add(payload, `/records/${index}/payload`, {
          kind: "decision_graph_node",
          name: payload.id,
          representation: payload.type,
        });
        const content = object(payload.content);
        if (
          payload.type === "decisionTableNode" &&
          Array.isArray(content?.rules)
        ) {
          for (const [rowIndex, row] of content.rules.entries()) {
            const rule = object(row);
            if (!rule) continue;
            add(rule, `/records/${index}/payload/content/rules/${rowIndex}`, {
              kind: "decision_table_row",
              name: text(rule.id) ?? `Decision row ${rowIndex + 1}`,
              representation: "decision_table_row_snapshot",
            });
          }
        }
      }
      for (const [name, parameter] of Object.entries(payload)) {
        const definition = object(parameter);
        if (!definition || !Array.isArray(definition.values)) continue;
        for (const [
          valueIndex,
          candidateValue,
        ] of definition.values.entries()) {
          const value = object(candidateValue);
          if (!value) continue;
          add(
            candidateValue,
            `/records/${index}/payload/${pointerPart(name)}/values/${valueIndex}`,
            {
              kind: "parameter_value",
              name,
              representation: "parameter_value_snapshot",
              // This is a literal identifier namespace, not a verified program crosswalk.
              programNamespace: name.includes(".") ? name.split(".")[0] : null,
              jurisdiction: text(value.jurisdiction_code),
              effectiveFrom: text(value.start_date),
              effectiveTo: text(value.end_date),
              sourceStatus: text(value.status),
            },
          );
        }
      }
      if (wrapper && records.length > previousCount) {
        for (const key of sourceAssetFieldNames(wrapper)) fieldNames.add(key);
        // Preserve descriptions and every wrapper field once, not once per value.
        // Asset JSON pointers continue to address the original source document.
        if (includeCapturedValues)
          sourceRecords.push({
            sourceId: source.id,
            locator: source.locator,
            sourceSha256: source.sha256,
            jsonPointer: `/records/${index}`,
            sourceRecord: wrapper,
          });
      }
    }
  }
  const byKind = Object.create(null) as Record<string, number>;
  for (const record of records)
    byKind[record.kind] = (byKind[record.kind] ?? 0) + 1;
  return {
    records,
    totalOccurrences: records.length,
    byKind,
    fieldNames: [...fieldNames].sort(comparePaths),
    ...(includeCapturedValues ? { sourceRecords } : {}),
    limitation:
      "Source assets are not additional approved or executable eligibility rules. Parameter namespaces and source statuses are preserved, not harmonized or promoted to application approval.",
  };
}

/** Expose extraction coverage, not raw workbook contents or a semantic-review certificate. */
export function summarizeWorkbookCapture(value: unknown) {
  if (value === undefined) return null;
  return z
    .object({
      schemaVersion: z.literal(1),
      limitation: z.string(),
      workbooks: z.array(
        z.object({
          name: z.string(),
          sha256: z.string(),
          gridSha256: z.string(),
          inspection: z.string(),
          sheets: z.array(
            z.object({
              name: z.string(),
              state: z.string(),
              dataRows: z.number().int(),
              cells: z.number().int(),
              formulaCells: z.number().int(),
            }),
          ),
        }),
      ),
    })
    .parse(value);
}

/** Historical source metadata stays separate from every live database catalog. */
export function summarizeHistoricalSchema(
  value: unknown,
  sources: InventorySource[],
) {
  if (value === undefined) return null;
  const capture = z
    .object({
      schemaVersion: z.literal(1),
      sourceLocator: z.string(),
      sourceSha256: z.string(),
      registerDate: z.string().nullable(),
      queryObservedAt: z.string().nullable(),
      inspection: z.literal("metadata_read"),
      tableCount: z.number().int(),
      columnRows: z.number().int(),
      distinctColumnIdentities: z.number().int(),
      duplicateColumnOccurrences: z.number().int(),
      limitation: z.string(),
      schemas: z.array(
        z.object({
          schema: z.string(),
          tableCount: z.number().int(),
          columnRows: z.number().int(),
        }),
      ),
    })
    .parse(value);
  return {
    ...capture,
    matchesSourceBytes: sources.some(
      (source) =>
        source.locator === capture.sourceLocator &&
        source.sha256 === capture.sourceSha256,
    ),
  };
}
