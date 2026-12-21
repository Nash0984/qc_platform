// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Executes approved captured source predicates against explicitly mapped
 * case facts with the shared evaluator and Z3 solver.
 * @module rules/captured_axioms
 * @remarks
 * Data handled: source predicates, mapped case facts, and solver evidence.
 * Access: internal rule evaluator; callers must authorize access to case facts.
 * These checks are supplemental evidence only. They never select or change an
 * official program result.
 */
import { evaluate } from "./evaluate.js";
import { RuleSet } from "./ruleset.js";
import { FactsNeeded, solve, SolverFailed } from "./solve.js";
import { SmtUnsupported } from "./smt.js";
import { RuleError, type Facts, type RuleRecord, type Scope } from "./types.js";
import type { JurisdictionTree } from "./jurisdictions.js";
import { createHash } from "node:crypto";
import { canonicalProgramOf } from "./inventory.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

const SOURCE_REPOSITORY = "Nash0984/jawnarch";

function programIdentity(value: string): string {
  const mapping = canonicalProgramOf(value);
  return (mapping.mappingStatus === "mapped" ? mapping.canonicalProgram : value)
    .trim()
    .toLowerCase();
}

export type CapturedAxiomStatus =
  "verified" | "facts_missing" | "solver_unavailable" | "engine_mismatch";

export interface CapturedAxiomCheck {
  ruleId: string;
  title: string;
  program: string;
  jurisdiction: string;
  effective: RuleRecord["effective"];
  source: {
    repository: string;
    sourceId: string;
    locator: string;
    versionSha256: string;
    sourceOccurrenceCount: number;
  };
  status: CapturedAxiomStatus;
  mappedFactUnits: Record<string, string>;
  missingFacts?: string[];
  result?: boolean;
  evaluatorResult?: unknown;
  solverResult?: unknown;
  proof?: {
    ruleSetHash: string;
    scriptSha256: string;
    rulesUsed: string[];
  };
  limitation: string;
}

export interface CapturedAxiomExecution {
  checks: CapturedAxiomCheck[];
  consideredRules: RuleRecord[];
}

function source(rule: RuleRecord) {
  if (!rule.origin)
    return {
      repository: "",
      sourceId: rule.id,
      locator: rule.source.url ?? rule.source.citation,
      versionSha256: createHash("sha256")
        .update(JSON.stringify(rule))
        .digest("hex"),
      sourceOccurrenceCount: 0,
    };
  return {
    repository: rule.origin.repository,
    sourceId: rule.origin.sourceId,
    locator: rule.origin.locator,
    versionSha256: rule.origin.versionSha256,
    sourceOccurrenceCount: rule.origin.sourceOccurrences?.length ?? 0,
  };
}

function missingFacts(rule: RuleRecord, facts: Facts) {
  return (rule.inputs ?? [])
    .filter((input) => input.startsWith("fact:"))
    .map((input) => input.slice("fact:".length))
    .filter((fact) => !Object.hasOwn(facts, fact));
}

/**
 * Evaluates every active jawnarch predicate matching the program, scope and
 * date. A source conflict is evaluated as separate versions; no version wins.
 */
export async function executeCapturedAxioms(input: {
  rules: RuleRecord[];
  tree?: JurisdictionTree;
  program: string;
  scope: Scope;
  timeoutMs: number;
  factsFor: (rule: RuleRecord) => {
    facts: Facts;
    units: Record<string, string>;
  };
  /** Also include the rule version selected by RuleSet.resolve for each identity. */
  includeResolvedRuleRecords?: boolean;
}): Promise<CapturedAxiomExecution> {
  const { rules, scope, timeoutMs } = input;
  const tree = input.tree ?? new RuleSet(rules).tree;
  const allRules = new RuleSet(rules, tree);
  const jurisdictionChain = scope.jurisdiction
    ? new Set(
        tree.chain(scope.jurisdiction).map((jurisdiction) => jurisdiction.id),
      )
    : new Set(tree.roots());
  const candidates = rules
    .filter(
      (rule) =>
        rule.status === "active" &&
        (rule.kind === "test" ||
          (input.includeResolvedRuleRecords && rule.kind === "validation")) &&
        rule.unit === "bool" &&
        ((input.includeResolvedRuleRecords ?? false) ||
          rule.origin?.repository === SOURCE_REPOSITORY) &&
        programIdentity(rule.program) === programIdentity(input.program) &&
        jurisdictionChain.has(rule.jurisdiction) &&
        rule.effective.from <= scope.rulesInForceOn &&
        (!rule.effective.to || rule.effective.to >= scope.rulesInForceOn),
    )
    .filter(
      (rule) =>
        !input.includeResolvedRuleRecords ||
        rule.origin?.repository === SOURCE_REPOSITORY ||
        allRules.resolve(rule.id, scope).rule === rule,
    );

  const checks: CapturedAxiomCheck[] = [];
  const consideredRules: RuleRecord[] = [];
  for (const rule of candidates) {
    consideredRules.push(rule);
    const binding = input.factsFor(rule);
    const absent = missingFacts(rule, binding.facts);
    const base: Omit<
      CapturedAxiomCheck,
      "status" | "limitation" | "missingFacts" | "result" | "proof"
    > = {
      ruleId: rule.id,
      title: rule.title,
      program: rule.program,
      jurisdiction: rule.jurisdiction,
      effective: rule.effective,
      source: source(rule),
      mappedFactUnits: Object.fromEntries(
        Object.keys(binding.facts)
          .filter((name) => Object.hasOwn(binding.units, name))
          .sort(comparePaths)
          .map((name) => [name, binding.units[name]]),
      ),
    };
    if (absent.length) {
      checks.push({
        ...base,
        status: "facts_missing",
        missingFacts: absent,
        limitation:
          "The source predicate was not evaluated because QC does not have every required mapped fact.",
      });
      continue;
    }

    try {
      const isolated = new RuleSet(
        [rule, ...rules.filter((other) => other.id !== rule.id)],
        tree,
      );
      // The solver compiler inventories missing facts in dependencies too.
      const symbolic = await solve(isolated, binding.facts, scope, [rule.id], {
        timeoutMs,
      });
      const evaluated = evaluate(isolated, binding.facts, scope, [rule.id], {
        minTier: 0,
        enforceTier: false,
      });
      const evaluatorResult = evaluated.values[rule.id];
      const solverResult = symbolic.values[rule.id];
      if (evaluatorResult !== solverResult) {
        checks.push({
          ...base,
          status: "engine_mismatch",
          evaluatorResult,
          solverResult,
          limitation:
            "The shared evaluator and Z3 disagreed. This predicate is not verified and does not affect the QC result.",
        });
        continue;
      }
      checks.push({
        ...base,
        status: "verified",
        result: solverResult === true,
        proof: {
          ruleSetHash: symbolic.ruleSetHash,
          scriptSha256: symbolic.scriptSha256,
          rulesUsed: symbolic.rulesUsed,
        },
        limitation:
          "Verified only as a source predicate over these mapped facts; it is not a complete program decision or proof of legal authority.",
      });
    } catch (error) {
      if (error instanceof FactsNeeded) {
        checks.push({
          ...base,
          status: "facts_missing",
          missingFacts: error.facts,
          limitation:
            "The source predicate needs facts that QC did not supply. No result was inferred.",
        });
      } else if (
        error instanceof SolverFailed ||
        error instanceof SmtUnsupported ||
        error instanceof RuleError
      ) {
        checks.push({
          ...base,
          status: "solver_unavailable",
          limitation:
            "The source predicate could not be verified by the configured rule evaluator and Z3 solver.",
        });
      } else {
        throw error;
      }
    }
  }
  return { checks, consideredRules };
}

/** Maps only facts whose meaning and units match the QC SNAP workflow. */
export function snapCapturedAxiomFacts(input: {
  rule: RuleRecord;
  householdSize: number;
  elderlyOrDisabled: boolean;
  categoricallyEligible?: boolean;
  grossMonthlyCents: number;
  netMonthlyCents: number;
  countableResourceCents?: number;
  scope: Scope;
  rules: RuleRecord[];
  tree?: JurisdictionTree;
}): { facts: Facts; units: Record<string, string> } {
  const set = new RuleSet(input.rules, input.tree);
  const facts: Facts = {};
  const units: Record<string, string> = {};
  const bind = (
    names: string[],
    value: number | boolean | undefined,
    unit: string,
  ) => {
    if (value === undefined) return;
    for (const name of names) {
      if ((input.rule.inputs ?? []).includes(`fact:${name}`)) {
        facts[name] = value;
        units[name] = unit;
      }
    }
  };
  const parameter = (id: string): RuleRecord | undefined => {
    try {
      return set.resolve(id, input.scope).rule;
    } catch {
      return undefined;
    }
  };
  const tableAmount = (
    id: string,
    additionalId: string,
  ): number | undefined => {
    const value = parameter(id)?.value;
    if (typeof value !== "object" || value === null || Array.isArray(value))
      return undefined;
    const table = value as Record<string, unknown>;
    const size = Math.min(input.householdSize, 8);
    const base = table[String(size)];
    if (typeof base !== "number" || !Number.isSafeInteger(base))
      return undefined;
    if (input.householdSize <= 8) return base;
    const additional = parameter(additionalId)?.value;
    if (typeof additional !== "number" || !Number.isSafeInteger(additional))
      return undefined;
    const total = base + (input.householdSize - 8) * additional;
    return Number.isSafeInteger(total) ? total : undefined;
  };

  bind(
    ["monthlyGrossIncome", "grossMonthlyIncome", "GrossMonthlyIncome"],
    input.grossMonthlyCents,
    "whole cents per month",
  );
  bind(
    ["monthlyNetIncome", "netMonthlyIncome"],
    input.netMonthlyCents,
    "whole cents per month",
  );
  bind(["householdSize"], input.householdSize, "number of household members");
  bind(
    ["ed"],
    input.elderlyOrDisabled,
    "true when QC records an elderly or disabled household member",
  );
  bind(
    ["categoricallyEligible"],
    input.categoricallyEligible,
    "true when QC computed the household as categorically eligible",
  );
  bind(
    ["resourceCents"],
    input.countableResourceCents,
    "whole countable cents",
  );
  bind(
    ["snapApplicableResourceLimitCents"],
    parameter(
      input.elderlyOrDisabled
        ? "snap.param.resource_limit_ed"
        : "snap.param.resource_limit",
    )?.value as number | undefined,
    "whole cents",
  );
  bind(
    ["snapGrossIncomeLimitCents"],
    tableAmount("snap.param.gross_limit", "snap.param.gross_addl"),
    "whole cents per month",
  );
  bind(
    ["snapNetIncomeLimitCents"],
    tableAmount("snap.param.net_limit", "snap.param.net_addl"),
    "whole cents per month",
  );
  bind(
    ["federalPovertyLevel"],
    tableAmount("snap.param.net_limit", "snap.param.net_addl"),
    "whole cents per month; QC net limit is the 100% poverty amount",
  );
  return { facts, units };
}
