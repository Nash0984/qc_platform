// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The parts of the rules inventory that depend on the rules in the database. The rest of the inventory comes from source files alone, so it can be built once and stored (rules/source_reports).
 * @module rules/inventory_installed
 * @remarks
 * Data handled: public rule metadata, payload hashes and glossary terms. No personal data.
 * Access: pure helpers used by the protected source inventory.
 */
import { createHash } from "node:crypto";
import {
  canonicalJson,
  canonicalProgramOf,
  type CanonicalProgramMapping,
  type ProjectedCapturedRule,
} from "./inventory.js";
import {
  buildInventoryGlossary,
  type InventoryTermDomain,
} from "./inventory_glossary.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";
import type { RuleRecord } from "./types.js";

export interface GlossaryTerm {
  domain: InventoryTermDomain;
  term: string;
}

/** What the installed rules are compared with for one captured record. */
export interface CapturedPayload {
  canonicalProgram: string;
  contentSha256: string;
}

export interface ProgramGroup {
  canonicalProgram: string;
  mappingStatus: "mapped" | "unresolved";
  occurrences: number;
  distinctPayloads: number;
  rawAliases: string[];
  jurisdictions: string[];
  effectivePeriods: string[];
  taxYears: string[];
  ruleShapes: Record<string, number>;
  installedRecords: number;
  installedRuleIds: string[];
  installedRuleShapes: Record<string, number>;
  installedStatuses: Record<string, number>;
  exactInstalledPayloadMatches: number;
  runtimeSupportStatus: "not_assessed";
  exercisedTestTraceStatus: "not_linked";
  substantiveBodyStatus: "not_semantically_deduplicated";
}

/** The hash a captured record is compared with to say whether the same payload is installed. */
export const installedPayloadHash = (rule: RuleRecord): string =>
  createHash("sha256").update(canonicalJson(rule)).digest("hex");

const effectivePeriod = (effective: {
  from?: string | null;
  to?: string | null;
}) =>
  effective.from || effective.to
    ? `${effective.from ?? "unknown"}..${effective.to ?? "open"}`
    : "undated";

function groupBy<T>(items: Iterable<T>, keyOf: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

const sorted = (values: Iterable<string>) => [...values].sort(comparePaths);

const sortedCounts = (values: string[]) => {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return Object.fromEntries([...counts].sort(([a], [b]) => a.localeCompare(b)));
};

const byProgramName = (a: ProgramGroup, b: ProgramGroup) =>
  a.canonicalProgram.localeCompare(b.canonicalProgram);

const emptyGroup = (mapping: CanonicalProgramMapping): ProgramGroup => ({
  canonicalProgram: mapping.canonicalProgram,
  mappingStatus: mapping.mappingStatus,
  occurrences: 0,
  distinctPayloads: 0,
  rawAliases: [],
  jurisdictions: [],
  effectivePeriods: [],
  taxYears: [],
  ruleShapes: {},
  installedRecords: 0,
  installedRuleIds: [],
  installedRuleShapes: {},
  installedStatuses: {},
  exactInstalledPayloadMatches: 0,
  runtimeSupportStatus: "not_assessed",
  exercisedTestTraceStatus: "not_linked",
  substantiveBodyStatus: "not_semantically_deduplicated",
});

/** The captured records by program, before any installed rule is counted. */
export function capturedProgramGroups(
  records: (ProjectedCapturedRule &
    CanonicalProgramMapping & { contentSha256: string })[],
): ProgramGroup[] {
  return [...groupBy(records, (record) => record.canonicalProgram).values()]
    .map((group) => ({
      ...emptyGroup(group[0]),
      occurrences: group.length,
      distinctPayloads: new Set(group.map((r) => r.contentSha256)).size,
      rawAliases: sorted(new Set(group.map((r) => r.program))),
      jurisdictions: sorted(new Set(group.map((r) => r.jurisdiction))),
      effectivePeriods: sorted(
        new Set(group.map((r) => effectivePeriod(r.effective))),
      ),
      taxYears: sorted(
        new Set(
          group
            .filter((r) => r.declaredTaxYear !== null)
            .map((r) => String(r.declaredTaxYear)),
        ),
      ),
      ruleShapes: sortedCounts(group.map((r) => r.kind)),
    }))
    .sort(byProgramName);
}

/** Counts the installed rules in the captured program groups. A program with installed rules only gets its own group. */
export function addInstalledPrograms(
  groups: ProgramGroup[],
  captured: Iterable<CapturedPayload>,
  installed: RuleRecord[],
  installedHashes: ReadonlySet<string>,
): ProgramGroup[] {
  const matches = new Map<string, number>();
  for (const { canonicalProgram, contentSha256 } of captured)
    if (installedHashes.has(contentSha256))
      matches.set(canonicalProgram, (matches.get(canonicalProgram) ?? 0) + 1);
  const byProgram = new Map(groups.map((g) => [g.canonicalProgram, g]));
  const rulesOf = groupBy(
    installed,
    (rule) => canonicalProgramOf(rule.program).canonicalProgram,
  );
  for (const [program, rules] of rulesOf) {
    const group =
      byProgram.get(program) ??
      emptyGroup(canonicalProgramOf(rules[0].program));
    byProgram.set(program, {
      ...group,
      rawAliases: sorted(
        new Set([...group.rawAliases, ...rules.map((r) => r.program)]),
      ),
      jurisdictions: sorted(
        new Set([...group.jurisdictions, ...rules.map((r) => r.jurisdiction)]),
      ),
      effectivePeriods: sorted(
        new Set([
          ...group.effectivePeriods,
          ...rules.map((r) => effectivePeriod(r.effective)),
        ]),
      ),
      installedRecords: rules.length,
      installedRuleIds: sorted(new Set(rules.map((r) => r.id))),
      installedRuleShapes: sortedCounts(rules.map((r) => r.kind)),
      installedStatuses: sortedCounts(rules.map((r) => r.status)),
    });
  }
  return [...byProgram.values()]
    .map((group) => ({
      ...group,
      exactInstalledPayloadMatches: matches.get(group.canonicalProgram) ?? 0,
    }))
    .sort(byProgramName);
}

/** The first use of a term names its entry, so installed rules keep their place between the captured records and the other source assets. */
export function glossaryWithInstalled(
  terms: { captured: GlossaryTerm[]; supplemental: GlossaryTerm[] },
  installed: RuleRecord[],
) {
  return buildInventoryGlossary([
    ...terms.captured,
    ...installed.flatMap((record): GlossaryTerm[] => [
      { domain: "program", term: record.program },
      { domain: "jurisdiction", term: record.jurisdiction },
      { domain: "kind", term: record.kind },
      { domain: "status", term: record.status },
    ]),
    ...terms.supplemental,
  ]);
}

/** Drops repeats and keeps the first use of each term. */
export function distinctTerms(terms: GlossaryTerm[]): GlossaryTerm[] {
  return [...new Map(terms.map((t) => [`${t.domain}\n${t.term}`, t])).values()];
}
