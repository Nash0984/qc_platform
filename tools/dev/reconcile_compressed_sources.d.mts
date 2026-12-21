// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Describes the non-executing, read-only accounting helper exports.
 * @module tools/dev/reconcile_compressed_sources.d
 * @remarks
 * Data handled: source field labels and parsed literal primitives.
 * Access: no external APIs or credential values.
 */
export type CapturedRowClass =
  "path_metadata" | "search_log_event" | "stored_rule_row" | "other_record";

export type CapturedObjectInspection = {
  state:
    "syntax_unresolved" | "not_an_object_literal" | "parsed_without_execution";
  fields: string[];
  literals: Record<string, string | number | boolean>;
};

export declare function classifyRow(row: unknown): CapturedRowClass;
export declare function inspectObject(
  sourceText: string,
): CapturedObjectInspection;
