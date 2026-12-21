// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Prepares captured axioms for explicit installation in the database rule store.
 * @module rules/jawnarch_policy_package
 * @remarks
 * Data handled: public policy rules, competing versions, and package fingerprints.
 * Access: internal package preparation only; callers authorize explicit installation.
 */
import { jawnarchAllZ3Axioms } from "./jawnarch_all_z3.js";
import {
  currentJurisdictions,
  deliveredJurisdictions,
  readJurisdictionFile,
  useJurisdictions,
} from "./jurisdictions.js";
import { validatedPolicyPackage } from "../domain/policy_package.js";
import { readRuleFiles, ruleKey } from "./store.js";
import type { RuleRecord } from "./types.js";
import { isDeepStrictEqual } from "node:util";

function withoutCapturedLineage(rule: RuleRecord): RuleRecord {
  if (!rule.origin) return rule;
  const {
    sourceOccurrences: _occurrences,
    sourceRecordCopies: _copies,
    ...origin
  } = rule.origin;
  return { ...rule, origin };
}

function mergeUnique<T>(
  first: readonly T[] | undefined,
  second: readonly T[] | undefined,
): T[] | undefined {
  const merged: T[] = [];
  for (const item of [...(first ?? []), ...(second ?? [])]) {
    if (!merged.some((existing) => isDeepStrictEqual(existing, item)))
      merged.push(item);
  }
  return merged.length ? merged : undefined;
}

function mergeCapturedLineage(
  first: RuleRecord,
  second: RuleRecord,
): RuleRecord {
  const sourceOccurrences = mergeUnique(
    first.origin?.sourceOccurrences,
    second.origin?.sourceOccurrences,
  );
  const sourceRecordCopies = mergeUnique(
    first.origin?.sourceRecordCopies,
    second.origin?.sourceRecordCopies,
  );
  if (!first.origin || (!sourceOccurrences && !sourceRecordCopies))
    return first;
  return {
    ...first,
    origin: {
      ...first.origin,
      ...(sourceOccurrences ? { sourceOccurrences } : {}),
      ...(sourceRecordCopies ? { sourceRecordCopies } : {}),
    },
  };
}

/**
 * Keeps every compilable source version. Competing applicability periods are
 * drafts, not an arbitrary first-branch winner. Missing metadata is not invented.
 * Build against the delivered jurisdiction tree so preview and import do not
 * depend on which jurisdictions an agency has already stored. Restore the
 * application's tree synchronously before returning.
 */
export function jawnarchPolicyPackage() {
  const applicationTree = currentJurisdictions();
  useJurisdictions(deliveredJurisdictions());
  try {
    const capture = jawnarchAllZ3Axioms();
    const prepared = capture.rules.flatMap((source) =>
      source.proposal.available ? [source.proposal.record] : [],
    );
    // Several exact source versions can resolve to one reviewed executable record.
    const byIdentity = new Map<string, RuleRecord>();
    for (const rule of prepared) {
      const key = ruleKey(rule);
      const previous = byIdentity.get(key);
      if (previous) {
        if (
          !isDeepStrictEqual(
            withoutCapturedLineage(previous),
            withoutCapturedLineage(rule),
          )
        )
          throw new Error(
            `Differing captured proposals share one rule identity: ${key}`,
          );
        byIdentity.set(key, mergeCapturedLineage(previous, rule));
      } else {
        byIdentity.set(key, rule);
      }
    }
    const capturedRules = [...byIdentity.values()];
    const reusableRules = readRuleFiles()
      .filter(
        ({ file }) =>
          file.endsWith("/education-credits.json") ||
          file === "education-credits.json",
      )
      .map(({ rule }) => rule);
    const candidates = [...capturedRules, ...reusableRules];
    const competing = new Set<RuleRecord>();
    const groups = new Map<string, RuleRecord[]>();
    for (const rule of candidates) {
      const key = `${rule.program}|${rule.jurisdiction}|${rule.id}`;
      const group = groups.get(key) ?? [];
      group.push(rule);
      groups.set(key, group);
    }
    for (const group of groups.values()) {
      for (let left = 0; left < group.length; left++) {
        for (let right = left + 1; right < group.length; right++) {
          const a = group[left],
            b = group[right];
          if (
            (!a.effective.to || a.effective.to >= b.effective.from) &&
            (!b.effective.to || b.effective.to >= a.effective.from)
          ) {
            competing.add(a);
            competing.add(b);
          }
        }
      }
    }
    const rules: RuleRecord[] = candidates.map((rule) =>
      competing.has(rule)
        ? {
            ...rule,
            status: "draft",
            notes: `${rule.notes ?? ""} Not activated: captured source versions have overlapping applicability periods; no competing version was chosen.`,
          }
        : rule,
    );
    const pkg = validatedPolicyPackage(rules, readJurisdictionFile());
    return {
      ...pkg,
      accounting: {
        captured: capture.rules.length + reusableRules.length,
        resolvedSourceVersions: prepared.length,
        executableCapturedVersions: capturedRules.length,
        reusedEducationRules: reusableRules.length,
        active: rules.filter((rule) => rule.status === "active").length,
        draft: rules.filter((rule) => rule.status === "draft").length,
        unresolved: capture.rules
          .filter((rule) => !rule.proposal.available)
          .map((rule) => ({
            sourceKey: rule.sourceKey,
            versionSha256: rule.versionSha256,
            reason: rule.proposal.available ? "" : rule.proposal.reason,
          })),
      },
    };
  } finally {
    useJurisdictions(applicationTree);
  }
}
