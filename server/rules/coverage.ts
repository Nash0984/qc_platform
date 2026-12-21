// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Summarizes the rule records the engine can resolve by program and jurisdiction, without treating a non-empty set as proof of complete policy coverage.
 * @module rules/coverage
 * @remarks
 * Data handled: policy rule records and jurisdiction names only.
 * Access: pure computation; the caller enforces access.
 */
import { hashSnippet } from "./integrity.js";
import { JurisdictionTree } from "./jurisdictions.js";
import { RuleSet } from "./ruleset.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";
import { RuleError, type RuleRecord } from "./types.js";

const US_CENSUS_ISLAND_AREAS = [
  { code: "AS", name: "American Samoa" },
  { code: "GU", name: "Guam" },
  { code: "MP", name: "Northern Mariana Islands" },
  { code: "PR", name: "Puerto Rico" },
  { code: "VI", name: "U.S. Virgin Islands" },
] as const;

const US_CENSUS_ISLAND_AREAS_SOURCE =
  "https://www.census.gov/programs-surveys/international-programs/about/idb/island-areas.html";

export interface RuleCoverageRow {
  program: string;
  jurisdiction: string;
  jurisdictionName: string;
  jurisdictionType: string;
  parents: string[];
  status: "rules_found" | "no_records" | "ambiguous";
  resolvedRules: number;
  directRules: number;
  inheritedRules: number;
  tier0Or1WithLockedQuote: number;
  tier2Or3OrQuoteIssue: number;
  ambiguousRules: number;
}

export interface RuleCoverageSummary {
  asOf: string;
  programCount: number;
  jurisdictionCount: number;
  programs: {
    program: string;
    jurisdictionsWithRules: number;
    jurisdictionsWithoutRules: number;
    ambiguousJurisdictions: number;
  }[];
  rows: RuleCoverageRow[];
  islandAreas: {
    source: string;
    baselineCount: number;
    missing: { code: string; name: string }[];
  };
  limitations: {
    programsComeFromStoredRuleRecords: true;
    jurisdictionsComeFromConfiguredTree: true;
    islandAreaReferenceIsNotACompleteUSJurisdictionCatalog: true;
    completenessCertified: false;
  };
}

function hasLockedTier0Or1Quote(r: RuleRecord): boolean {
  if (r.source.tier > 1 || !r.source.snippet || !r.source.snippetHash)
    return false;
  return hashSnippet(r.source.snippet) === r.source.snippetHash;
}

/**
 * Inventory records resolvable for a program/jurisdiction pair on a date.
 * "Rules found" means only that at least one record resolves; it does not
 * certify that every applicable policy requirement has been captured.
 */
export function summarizeRuleCoverage(
  records: RuleRecord[],
  tree: JurisdictionTree,
  asOf: string,
): RuleCoverageSummary {
  // UTF-16 code unit order, the same on every host. `localeCompare` follows the host's language setting.
  const programs = [...new Set(records.map((r) => r.program))].sort(
    comparePaths,
  );
  const jurisdictions = tree.all().sort((a, b) => comparePaths(a.name, b.name));
  const jurisdictionIds = new Set(
    jurisdictions.map((jurisdiction) => jurisdiction.id.toUpperCase()),
  );
  const rows: RuleCoverageRow[] = [];

  for (const program of programs) {
    const programRecords = records.filter((r) => r.program === program);
    const rules = new RuleSet(programRecords, tree);
    const ids = rules.ids();
    for (const jurisdiction of jurisdictions) {
      const resolved: RuleRecord[] = [];
      let ambiguousRules = 0;
      for (const id of ids) {
        try {
          resolved.push(
            rules.resolve(id, {
              jurisdiction: jurisdiction.id,
              rulesInForceOn: asOf,
            }).rule,
          );
        } catch (error) {
          if (error instanceof RuleError && error.code === "ambiguous") {
            ambiguousRules += 1;
            continue;
          }
          if (error instanceof RuleError && error.code === "no_rule") continue;
          throw error;
        }
      }
      const directRules = resolved.filter(
        (r) => r.jurisdiction === jurisdiction.id,
      ).length;
      rows.push({
        program,
        jurisdiction: jurisdiction.id,
        jurisdictionName: jurisdiction.name,
        jurisdictionType: jurisdiction.type,
        parents: jurisdiction.parents,
        status: ambiguousRules
          ? "ambiguous"
          : resolved.length
            ? "rules_found"
            : "no_records",
        resolvedRules: resolved.length,
        directRules,
        inheritedRules: resolved.length - directRules,
        tier0Or1WithLockedQuote: resolved.filter(hasLockedTier0Or1Quote).length,
        tier2Or3OrQuoteIssue: resolved.filter((r) => !hasLockedTier0Or1Quote(r))
          .length,
        ambiguousRules,
      });
    }
  }

  return {
    asOf,
    programCount: programs.length,
    jurisdictionCount: jurisdictions.length,
    programs: programs.map((program) => {
      const cells = rows.filter((r) => r.program === program);
      return {
        program,
        jurisdictionsWithRules: cells.filter((r) => r.resolvedRules > 0).length,
        jurisdictionsWithoutRules: cells.filter((r) => r.resolvedRules === 0)
          .length,
        ambiguousJurisdictions: cells.filter((r) => r.ambiguousRules > 0)
          .length,
      };
    }),
    rows,
    islandAreas: {
      source: US_CENSUS_ISLAND_AREAS_SOURCE,
      baselineCount: US_CENSUS_ISLAND_AREAS.length,
      missing: US_CENSUS_ISLAND_AREAS.filter(
        (area) => !jurisdictionIds.has(area.code),
      ),
    },
    limitations: {
      programsComeFromStoredRuleRecords: true,
      jurisdictionsComeFromConfiguredTree: true,
      islandAreaReferenceIsNotACompleteUSJurisdictionCatalog: true,
      completenessCertified: false,
    },
  };
}
