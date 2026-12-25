// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Projects independently sourced tax corrections onto captured records for governed proposals.
 * @module rules/tax_rule_corrections
 * @remarks
 * Data handled: public tax-rule source captures and correction citations.
 * Access: pure projection; installation remains behind rule-change proposal and approval routes.
 */
import { readFileSync } from "node:fs";
import {
  referenceDataPath,
  referenceDataRoot,
} from "../reference_data_storage/reference_data_location.js";
import type { Expr, RuleRecord } from "./types.js";
import type { JawnarchCapturedRule } from "./jawnarch_capture.js";
import {
  currentJurisdictions,
  isRuleJurisdictionInAgencyScope,
} from "./jurisdictions.js";

export interface TaxCorrectionScope {
  jurisdictionId?: string | null;
  portfolioOwner: boolean;
}

interface CorrectionDefinition {
  captureId: string;
  ruleId: string;
  taxYear: number;
  title: string;
  description: string;
  inputs: string[];
  expr: Expr;
  source: {
    citation: string;
    url: string;
    snippet: string;
    taxYear: number;
  };
  correction: string;
}

let definitionsCache:
  { root: string; corrections: CorrectionDefinition[] } | undefined;
/** The corrections file is read on first use and again when the reference data folder changes, so a start-up that moved the data to the cache folder is seen. */
function definitions(): CorrectionDefinition[] {
  const root = referenceDataRoot();
  if (definitionsCache?.root !== root)
    definitionsCache = {
      root,
      corrections: (
        JSON.parse(
          readFileSync(
            referenceDataPath(
              "research/rules-mining/tax-rule-corrections.json",
            ),
            "utf8",
          ),
        ) as { corrections: CorrectionDefinition[] }
      ).corrections,
    };
  return definitionsCache.corrections;
}

function recordFromUnavailableCapture(
  capture: JawnarchCapturedRule,
  correction: CorrectionDefinition,
): RuleRecord {
  if (
    !capture.canonicalProgram ||
    !capture.canonicalJurisdiction ||
    !capture.sourceRecordJson ||
    !capture.sourcePayloadSha256 ||
    !capture.captureSourceRecordSha256
  )
    throw new Error(
      `Captured source ${correction.captureId} lacks provenance needed for a corrected proposal.`,
    );
  return {
    id: correction.ruleId,
    jurisdiction: capture.canonicalJurisdiction,
    program: capture.canonicalProgram,
    kind: "test",
    title: correction.title,
    description: correction.description,
    effective: {
      from: `${correction.taxYear}-01-01`,
      to: `${correction.taxYear}-12-31`,
    },
    unit: "bool",
    expr: correction.expr,
    inputs: correction.inputs,
    source: {
      citation: correction.source.citation,
      url: correction.source.url,
      snippet: correction.source.snippet,
      tier: 3,
    },
    origin: {
      repository: "Nash0984/jawnarch",
      sourceId: capture.sourceKey,
      locator: capture.sourceOccurrences?.[0]?.sourcePath ?? capture.sourceKey,
      versionSha256: capture.versionSha256,
      sourceTaxYear: correction.taxYear,
      effectiveDateBasis: "source_tax_year",
      sourcePayloadSha256: capture.sourcePayloadSha256,
      captureSourceRecordSha256: capture.captureSourceRecordSha256,
      sourceRecordJson: capture.sourceRecordJson,
      ...(capture.sourceOccurrences?.length
        ? { sourceOccurrences: capture.sourceOccurrences }
        : {}),
      ...(capture.sourceRecordCopies?.length
        ? { sourceRecordCopies: capture.sourceRecordCopies }
        : {}),
    },
    status: "active",
  };
}

/** Builds correction records while keeping their captured source bodies immutable. */
export function applyTaxRuleCorrections(
  captures: readonly JawnarchCapturedRule[],
): JawnarchCapturedRule[] {
  const availableById = new Map(
    captures.map((capture) => [capture.captureId, capture]),
  );
  const correctedById = new Map<string, JawnarchCapturedRule>();
  for (const correction of definitions()) {
    const capture = availableById.get(correction.captureId);
    if (capture?.ruleId !== correction.ruleId)
      throw new Error(
        `The captured source for ${correction.ruleId} changed; refresh the correction evidence before importing.`,
      );
    const jurisdiction = capture.jurisdiction?.trim().toUpperCase();
    if (jurisdiction && !currentJurisdictions().has(jurisdiction)) {
      correctedById.set(capture.captureId, {
        ...capture,
        proposal: {
          available: false,
          reason: `The reviewed source needs jurisdiction "${jurisdiction}" in the installed jurisdiction tree before it can be proposed.`,
        },
      });
      continue;
    }
    const sourceRecord = capture.proposal.available
      ? capture.proposal.record
      : recordFromUnavailableCapture(capture, correction);
    if (sourceRecord.origin?.versionSha256 !== correction.captureId)
      throw new Error(
        `The captured source hash for ${correction.ruleId} does not match the correction evidence.`,
      );
    const corrected: RuleRecord = {
      ...sourceRecord,
      title: correction.title,
      description: correction.description,
      effective: {
        from: `${correction.taxYear}-01-01`,
        to: `${correction.taxYear}-12-31`,
      },
      inputs: correction.inputs,
      expr: correction.expr,
      source: {
        ...sourceRecord.source,
        citation: correction.source.citation,
        url: correction.source.url,
        snippet: correction.source.snippet,
      },
      origin: {
        ...sourceRecord.origin,
        sourceTaxYear: correction.taxYear,
        effectiveDateBasis: "source_tax_year",
      },
      notes: [
        sourceRecord.notes,
        correction.correction,
        `Correction evidence: ${correction.source.citation} (${correction.source.url}).`,
        `Original captured rule hash retained: ${correction.captureId}.`,
      ]
        .filter(Boolean)
        .join(" "),
    };
    correctedById.set(capture.captureId, {
      ...capture,
      title: corrected.title,
      proposal: { available: true, record: corrected },
    });
  }
  return captures.map(
    (capture) => correctedById.get(capture.captureId) ?? capture,
  );
}

/** Returns only the independently reviewed tax corrections for the focused import action. */
export function taxRuleCorrectionBundle(
  capturedRules: readonly JawnarchCapturedRule[],
  scope?: TaxCorrectionScope,
): RuleRecord[] {
  const captures = new Map(
    capturedRules.map((capture) => [capture.captureId, capture]),
  );
  const tree = currentJurisdictions();
  const records: RuleRecord[] = [];
  for (const correction of definitions()) {
    const capture = captures.get(correction.captureId);
    const jurisdiction = capture?.jurisdiction?.trim().toUpperCase();
    if (jurisdiction && !tree.has(jurisdiction)) continue;
    if (
      scope &&
      !scope.portfolioOwner &&
      jurisdiction &&
      !isRuleJurisdictionInAgencyScope(tree, jurisdiction, scope.jurisdictionId)
    )
      continue;
    if (!capture?.proposal.available)
      throw new Error(
        `The corrected proposal for ${correction.ruleId} is unavailable after source projection.`,
      );
    records.push(capture.proposal.record);
  }
  return records;
}
