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
import { readFileSync } from "node:fs";
import { deserialize, serialize } from "node:v8";
import {
  capturedRuleVersionHash,
  jawnarchCapturedAxioms,
  type JawnarchCapturedRule,
} from "./jawnarch_capture.js";
import { jawnarchWorkbookZ3Axioms } from "./jawnarch_workbook_capture.js";
import { applyTaxRuleCorrections } from "./tax_rule_corrections.js";
import { canonicalJson } from "./inventory.js";
import type {
  RuleRecord,
  RuleSourceCopy,
  RuleSourceOccurrence,
} from "./types.js";
import { currentJurisdictions, matchesDelivered } from "./jurisdictions.js";

import { resolveCapturedRules } from "./captured_rule_resolutions.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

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
    family: rule.sourceFamily === "workbook_z3" ? "workbook_z3" : "registry_z3",
    sourceKey: rule.sourceKey,
    sourceId: occurrence?.sourceId ?? rule.sourceKey,
    sourcePath: occurrence?.sourcePath ?? rule.sourceKey,
    ...(occurrence?.sourcePointer
      ? { sourcePointer: occurrence.sourcePointer }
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
      (rule) => rule.proposal.available && rule.sourceFamily === "registry_z3",
    ) ??
    rules.find((rule) => rule.proposal.available) ??
    rules[0];
  const families = new Set(rules.map((rule) => rule.sourceFamily));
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
  const proposalStatuses = new Set(
    rules.map((rule) => rule.proposal.available),
  );
  const onlyMissingDateDiff =
    proposalStatuses.size > 1 &&
    rules.every(
      (rule) =>
        rule.proposal.available ||
        rule.proposal.reason.startsWith(
          "The captured source has no effective start date.",
        ),
    );
  const proposal =
    proposalStatuses.size > 1 && !onlyMissingDateDiff
      ? {
          available: false as const,
          reason:
            "Matching policy-version bodies produced different import results; review the linked source copies before proposing.",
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
      familyList.includes("registry_z3") && familyList.includes("workbook_z3")
        ? ("registry_and_workbook_z3" as const)
        : preferred.sourceFamily,
    sourceOccurrenceCount: occurrences.length,
    sourceOccurrences: occurrences,
    sourceRecordCopies: copies,
    proposal:
      record && proposal.available
        ? { available: true, record }
        : {
            available: false,
            reason: proposal.available
              ? "No validated source rule record is available."
              : proposal.reason,
          },
  };
}

function executableSignature(record: RuleRecord): string {
  return canonicalJson({
    id: record.id,
    program: record.program,
    jurisdiction: record.jurisdiction,
    kind: record.kind,
    from: record.effective.from,
    to: record.effective.to ?? null,
    inputs: [...(record.inputs ?? [])].sort(comparePaths),
    expr: record.expr ?? null,
  });
}

function linkRecoveredWorkbookCopies(
  rules: JawnarchCapturedRule[],
): JawnarchCapturedRule[] {
  const registryByVersion = new Map<string, number>();
  const registryByExec = new Map<string, number>();
  const result = [...rules];

  for (let i = 0; i < result.length; i++) {
    const rule = result[i];
    if (
      rule.sourceFamily !== "registry_z3" &&
      rule.sourceFamily !== "registry_and_workbook_z3"
    )
      continue;
    registryByVersion.set(rule.versionSha256, i);
    if (rule.proposal.available) {
      const sig = executableSignature(rule.proposal.record);
      if (!registryByExec.has(sig)) registryByExec.set(sig, i);
    }
  }

  const mergedOut = new Set<number>();
  for (let i = 0; i < result.length; i++) {
    const rule = result[i];
    if (
      rule.sourceFamily !== "workbook_z3" ||
      !rule.proposal.available ||
      !rule.sourceRecordJson ||
      !rule.proposal.record.notes?.includes(
        "recovered from unanimous captured source constant",
      )
    )
      continue;
    const payload = JSON.parse(rule.sourceRecordJson) as Record<
      string,
      unknown
    >;
    if (payload.effectiveDate !== null && payload.effectiveDate !== undefined)
      continue;
    const recoveredHash = capturedRuleVersionHash({
      ...payload,
      effectiveDate: rule.proposal.record.effective.from,
    });
    const targetIndex =
      registryByVersion.get(recoveredHash) ??
      registryByExec.get(executableSignature(rule.proposal.record));
    if (targetIndex === undefined) continue;
    result[targetIndex] = mergeVersion([result[targetIndex], rule]);
    mergedOut.add(i);
  }

  return result.filter((_, index) => !mergedOut.has(index));
}

let storedFile: string | undefined;
let stored: CombinedCapture | undefined;

/** Names a file made by `serializedCapture`. Undefined means the rules are prepared from the source files. */
export function useStoredCapture(file: string | undefined): void {
  storedFile = file;
  stored = undefined;
  cached = undefined;
}

/** The prepared rules in Node's own format. It keeps shared parts shared, so it is smaller and faster to read than JSON. */
export function serializedCapture(): Buffer {
  return serialize(load());
}

/** The stored rules, when what they say about each rule's jurisdiction holds for the tree in use. */
function readStored(): CombinedCapture | null {
  if (!storedFile) return null;
  stored ??= deserialize(readFileSync(storedFile)) as CombinedCapture;
  const ids = stored.rules.flatMap((rule) =>
    [rule.jurisdiction, rule.canonicalJurisdiction].flatMap((id) =>
      id ? [id.trim().toUpperCase()] : [],
    ),
  );
  return matchesDelivered(currentJurisdictions(), ids) ? stored : null;
}

function load(): CombinedCapture {
  if (cached && cachedTree === currentJurisdictions()) return cached;
  const ready = readStored();
  if (ready) {
    cached = ready;
    cachedTree = currentJurisdictions();
    return cached;
  }
  const registry = jawnarchCapturedAxioms();
  const workbook = jawnarchWorkbookZ3Axioms();
  const grouped = new Map<string, JawnarchCapturedRule[]>();
  for (const rule of [...registry.rules, ...workbook]) {
    const group = grouped.get(rule.versionSha256) ?? [];
    group.push(rule);
    grouped.set(rule.versionSha256, group);
  }
  const rules = linkRecoveredWorkbookCopies(
    applyTaxRuleCorrections(
      resolveCapturedRules([...grouped.values()].map(mergeVersion)),
    ),
  ).sort((a, b) =>
    `${a.canonicalProgram ?? a.program ?? ""}|${a.canonicalJurisdiction ?? a.jurisdiction ?? ""}|${a.ruleId ?? ""}|${a.versionSha256}`.localeCompare(
      `${b.canonicalProgram ?? b.program ?? ""}|${b.canonicalJurisdiction ?? b.jurisdiction ?? ""}|${b.ruleId ?? ""}|${b.versionSha256}`,
    ),
  );
  const linkedVersionGroups = rules.filter(
    (rule) => rule.sourceFamily === "registry_and_workbook_z3",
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
  return load().rules.find((rule) => rule.captureId === captureId) ?? null;
}
