// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Combines captured JAWN registry and workbook Z3 versions without losing copies.
 * @module rules/jawnarch_all_z3
 * @remarks
 * Data handled: captured public policy versions and their source provenance.
 * Access: internal read-only source projection; does not activate database rules.
 * Equal normalized policy-version hashes are linked into one review candidate;
 * every source payload and occurrence remains attached as provenance.
 */
import {
  jawnarchCapturedAxioms,
  type JawnarchCapturedRule,
} from './jawnarch_capture.js';
import {jawnarchWorkbookZ3Axioms} from './jawnarch_workbook_capture.js';
import {applyTaxRuleCorrections} from './tax_rule_corrections.js';
import type {
  RuleRecord,
  RuleSourceCopy,
  RuleSourceOccurrence,
} from './types.js';
import {currentJurisdictions} from './jurisdictions.js';

import {resolveCapturedRules} from './captured_rule_resolutions.js';

interface CombinedCapture {
  registryRuleVersions: number;
  workbookRuleVersions: number;
  linkedVersionGroups: number;
  branchCount: number;
  revisionCount: number;
  rules: JawnarchCapturedRule[];
}

let cached: CombinedCapture | undefined;
let cachedTree: ReturnType<typeof currentJurisdictions> | undefined;

function copyOf(rule: JawnarchCapturedRule): RuleSourceCopy {
  const occurrence = rule.sourceOccurrences?.[0];
  if (
    !rule.sourceFamily ||
    !rule.sourcePayloadSha256 ||
    !rule.captureSourceRecordSha256 ||
    !rule.sourceRecordJson
  )
    throw new Error(
      `Captured rule ${rule.sourceKey} is missing source-copy provenance.`,
    );
  return {
    family: rule.sourceFamily === 'workbook_z3' ? 'workbook_z3' : 'registry_z3',
    sourceKey: rule.sourceKey,
    sourceId: occurrence?.sourceId ?? rule.sourceKey,
    sourcePath: occurrence?.sourcePath ?? rule.sourceKey,
    ...(occurrence?.sourcePointer
      ? {sourcePointer: occurrence.sourcePointer}
      : {}),
    sourcePayloadSha256: rule.sourcePayloadSha256,
    captureRecordSha256: rule.captureSourceRecordSha256,
    payloadJson: rule.sourceRecordJson,
  };
}

function sourceOccurrences(
  rules: JawnarchCapturedRule[],
): RuleSourceOccurrence[] {
  const byKey = new Map<string, RuleSourceOccurrence>();
  for (const rule of rules) {
    for (const occurrence of rule.sourceOccurrences ?? []) {
      byKey.set(JSON.stringify(occurrence), occurrence);
    }
  }
  return [...byKey.values()];
}

function mergeVersion(rules: JawnarchCapturedRule[]): JawnarchCapturedRule {
  const preferred =
    rules.find(
      rule => rule.proposal.available && rule.sourceFamily === 'registry_z3',
    ) ??
    rules.find(rule => rule.proposal.available) ??
    rules[0];
  const families = new Set(rules.map(rule => rule.sourceFamily));
  const copiesByKey = new Map<string, RuleSourceCopy>();
  for (const rule of rules) {
    for (const copy of rule.sourceRecordCopies ?? []) {
      copiesByKey.set(
        `${copy.family}|${copy.sourceKey}|${copy.sourcePayloadSha256}`,
        copy,
      );
    }
    if (rule !== preferred) {
      const copy = copyOf(rule);
      copiesByKey.set(
        `${copy.family}|${copy.sourceKey}|${copy.sourcePayloadSha256}`,
        copy,
      );
    }
  }
  const copies = [...copiesByKey.values()];
  const occurrences = sourceOccurrences(rules);
  const proposalStatuses = new Set(rules.map(rule => rule.proposal.available));
  const proposal =
    proposalStatuses.size > 1
      ? {
          available: false as const,
          reason:
            'Matching policy-version bodies produced different import results; review the linked source copies before proposing.',
        }
      : preferred.proposal;
  const preferredOrigin = preferred.proposal.available
    ? preferred.proposal.record.origin
    : undefined;
  const record: RuleRecord | null =
    proposal.available && preferred.proposal.available && preferredOrigin
      ? {
          ...preferred.proposal.record,
          origin: {
            ...preferredOrigin,
            sourceOccurrences: occurrences,
            sourceRecordCopies: copies,
          },
        }
      : null;
  const familyList = [...families];
  return {
    ...preferred,
    captureId: preferred.versionSha256,
    sourceFamily:
      familyList.includes('registry_z3') && familyList.includes('workbook_z3')
        ? ('registry_and_workbook_z3' as const)
        : preferred.sourceFamily,
    sourceOccurrenceCount: occurrences.length,
    sourceOccurrences: occurrences,
    sourceRecordCopies: copies,
    proposal:
      record && proposal.available
        ? {available: true, record}
        : {
            available: false,
            reason: proposal.available
              ? 'No validated source rule record is available.'
              : proposal.reason,
          },
  };
}

function load(): CombinedCapture {
  if (cached && cachedTree === currentJurisdictions()) return cached;
  const registry = jawnarchCapturedAxioms();
  const workbook = jawnarchWorkbookZ3Axioms();
  const grouped = new Map<string, JawnarchCapturedRule[]>();
  for (const rule of [...registry.rules, ...workbook]) {
    const group = grouped.get(rule.versionSha256) ?? [];
    group.push(rule);
    grouped.set(rule.versionSha256, group);
  }
  const rules = resolveCapturedRules(
    applyTaxRuleCorrections([...grouped.values()].map(mergeVersion)),
  ).sort((a, b) =>
    `${a.canonicalProgram ?? a.program ?? ''}|${a.canonicalJurisdiction ?? a.jurisdiction ?? ''}|${a.ruleId ?? ''}|${a.versionSha256}`.localeCompare(
      `${b.canonicalProgram ?? b.program ?? ''}|${b.canonicalJurisdiction ?? b.jurisdiction ?? ''}|${b.ruleId ?? ''}|${b.versionSha256}`,
    ),
  );
  const linkedVersionGroups = [...grouped.values()].filter(
    group =>
      group.some(rule => rule.sourceFamily === 'registry_z3') &&
      group.some(rule => rule.sourceFamily === 'workbook_z3'),
  ).length;
  cached = {
    registryRuleVersions: registry.rules.length,
    workbookRuleVersions: workbook.length,
    linkedVersionGroups,
    branchCount: registry.branchCount,
    revisionCount: registry.revisionCount,
    rules,
  };
  cachedTree = currentJurisdictions();
  return cached;
}

/** Registry and workbook Z3 candidates, linked by rule-version hash. */
export function jawnarchAllZ3Axioms() {
  return load();
}

/** Looks up an imported source candidate by its stable rule-version hash. */
export function jawnarchAllZ3Axiom(captureId: string) {
  return load().rules.find(rule => rule.captureId === captureId) ?? null;
}
