// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Typed static-extraction contract for synthetic source-unit tests.
 * @module tools/dev/extract_corpus_units_types
 * @remarks
 * Data handled: static source text and syntax metadata.
 * Access: no execution, credentials or external services.
 */
export interface SourceUnit {
  syntax: string;
  name?: string | null;
  pointer?: string;
  startByte: number;
  endByte: number;
  firstLine?: number;
  lastLine?: number;
  sourceText?: string;
  sourceTextSha256: string;
  value?: unknown;
  literalProperties?: Record<string, string | number | boolean | null>;
}
export interface ExtractionResult {
  state: string;
  units: SourceUnit[];
  visitedNodes?: number;
  diagnostics?: unknown[];
}
export function extractTypeScript(
  text: string,
  extension?: string,
): ExtractionResult;
export function extractYaml(text: string): ExtractionResult;
export function extractSql(text: string): ExtractionResult;
export function extractBody(text: string, extension: string): ExtractionResult;
