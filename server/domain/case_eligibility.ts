// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Captures and replays program-scoped QC rule checks and the SNAP worksheet calculation.
 * @module domain/case_eligibility
 * @remarks
 * Data handled: verified QC inputs, selected rule records, arithmetic, and solver evidence.
 * Access: case permission and human verification are enforced by CaseService.
 */
import { createHash } from "node:crypto";
import { RuleSet } from "../rules/ruleset.js";
import { ruleKey } from "../rules/store.js";
import { JurisdictionTree, type Jurisdiction } from "../rules/jurisdictions.js";
import type { Recorded } from "../rules/evaluate.js";
import { FactsNeeded, SolverFailed } from "../rules/solve.js";
import { SmtUnsupported } from "../rules/smt.js";
import {
  RuleError,
  type RuleRecord,
  type Scope,
  type Tier,
} from "../rules/types.js";
import {
  calc,
  daysInSampleMonth,
  decide,
  EngineMismatch,
  type CalcResult,
  type Decided,
  type Inputs,
  type RuleContext,
} from "./calc.js";
import { eligibilitySchema, type EligibilityBlock } from "./eligibility.js";
import { DomainError } from "./errors.js";
import { z } from "zod";
import type { CapturedAxiomCheck } from "../rules/captured_axioms.js";
import {
  executeCapturedAxioms,
  snapCapturedAxiomFacts,
} from "../rules/captured_axioms.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

export function eligibilityDigest(value: unknown): string {
  const json = JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : v,
  );
  return createHash("sha256").update(json).digest("hex");
}

export type EligibilityInputs = Omit<Inputs, "uf"> & { elig: EligibilityBlock };

/** Explicit source-variable values, confirmed by the assigned human reviewer. */
export const programRuleFactsSchema = z
  .record(
    z.string().regex(/^[a-zA-Z0-9_.-]{1,160}$/),
    z
      .object({
        value: z.union([z.number().finite(), z.boolean(), z.string().max(200)]),
        unit: z.string().trim().min(1).max(200),
      })
      .strict(),
  )
  .refine((facts) => Object.keys(facts).length <= 100, "Too many rule facts");
export type ProgramRuleFacts = z.infer<typeof programRuleFactsSchema>;

export function eligibilityInputs(
  sq: Inputs,
  scope: Scope,
  copied: readonly string[],
): EligibilityInputs {
  const block = eligibilitySchema.safeParse(sq.elig);
  if (!block.success || copied.length)
    throw new DomainError(
      "eligibility_facts_missing",
      "Complete the household and member facts and enter or confirm all QC figures first.",
      422,
    );
  if (
    sq.initial &&
    (!sq.applicationDay ||
      sq.applicationDay > daysInSampleMonth(scope.rulesInForceOn))
  )
    throw new DomainError(
      "eligibility_facts_missing",
      "Record a valid application day to calculate the initial month.",
      422,
    );
  const { uf: _unused, ...budget } = sq;
  return { ...budget, elig: block.data };
}

export interface EligibilityVerification {
  id: string;
  caseVersion: number;
  inputHash: string;
  verifiedBy: string;
  verifiedAt: string;
  evidenceReference: string;
}

interface Calculation {
  kind?: never;
  scope: Scope;
  inputs: EligibilityInputs;
  minTier: Tier;
  result: CalcResult;
  evaluations: Recorded[];
  proofs: Decided<CalcResult>["proofs"];
  rules: RuleRecord[];
  jurisdictions: Jurisdiction[];
}

interface ProgramRuleCalculation {
  kind: "program_rules";
  program: string;
  scope: Scope;
  inputs: ProgramRuleFacts;
  minTier: Tier;
  result: {
    sourceAxioms: CapturedAxiomCheck[];
    elig?: never;
    allot?: never;
    eligibility?: never;
    reason?: never;
  };
  evaluations: Recorded[];
  proofs: [];
  rules: RuleRecord[];
  jurisdictions: Jurisdiction[];
}

export interface EligibilityAdvice {
  format: 1;
  caseVersion: number;
  verification: EligibilityVerification;
  wageEvidenceReviewId?: string;
  calculation: Calculation | ProgramRuleCalculation;
  calculationHash: string;
}

/** General QC tests are independent requirements, not a combined eligibility decision. */
export async function calculateProgramRules(
  ctx: RuleContext,
  program: string,
  inputs: ProgramRuleFacts,
): Promise<ProgramRuleCalculation> {
  const parsed = programRuleFactsSchema.parse(inputs);
  const execution = await executeCapturedAxioms({
    rules: ctx.rules.all(),
    tree: ctx.rules.tree,
    program,
    scope: ctx.scope,
    timeoutMs: ctx.solverTimeoutMs!,
    includeResolvedRuleRecords: true,
    factsFor: () => {
      const entries = Object.entries(parsed);
      return {
        facts: Object.fromEntries(
          entries.map(([name, fact]) => [name, fact.value]),
        ),
        units: Object.fromEntries(
          entries.map(([name, fact]) => [name, fact.unit]),
        ),
      };
    },
  });
  return {
    kind: "program_rules",
    program,
    scope: ctx.scope,
    inputs: parsed,
    minTier: ctx.minTier ?? 1,
    result: { sourceAxioms: execution.checks },
    evaluations: [],
    proofs: [],
    // Dependencies must remain available when the saved check is replayed.
    rules: ctx.rules.all(),
    jurisdictions: ctx.rules.tree.all(),
  };
}

// These existing federal worksheet helpers (normalizing size, displaying the
// first reason, and zeroing an ineligible allotment) are not policy tests.
export async function calculateEligibility(
  ctx: RuleContext,
  inputs: EligibilityInputs,
): Promise<Calculation> {
  const evaluations: Recorded[] = [];
  const used = new Set<string>();
  const minTier = ctx.minTier ?? 1;
  const { result, proofs } = await decide(
    { ...ctx, minTier },
    (c) => calc(inputs, c),
    (evaluation, proof) => {
      evaluations.push(evaluation);
      for (const id of proof.rulesUsed) used.add(id);
      for (const step of evaluation.trace ?? []) used.add(step.id);
    },
  );
  const capturedAxioms = await executeCapturedAxioms({
    rules: ctx.rules.all(),
    tree: ctx.rules.tree,
    program: "SNAP",
    scope: ctx.scope,
    timeoutMs: ctx.solverTimeoutMs!,
    factsFor: (rule) =>
      snapCapturedAxiomFacts({
        rule,
        householdSize: inputs.hh,
        elderlyOrDisabled: inputs.ed,
        categoricallyEligible: result.eligibility?.cat,
        grossMonthlyCents: result.L[1],
        netMonthlyCents: result.L[10],
        countableResourceCents: result.eligibility?.countableResources,
        scope: ctx.scope,
        rules: ctx.rules.all(),
        tree: ctx.rules.tree,
      }),
  });
  result.sourceAxioms = capturedAxioms.checks;
  if (
    result.eligibility?.members.some((m) => m.ok) &&
    result.eligibility.members.some((m) => !m.ok)
  )
    throw new DomainError(
      "eligibility_facts_missing",
      "The calculation cannot allocate income and resources for a partially eligible household. Review those circumstances outside chat.",
      422,
    );
  const rules = [...used].sort(comparePaths).flatMap((id) => {
    const { rule, overrides } = ctx.rules.resolve(id, ctx.scope);
    if (!rule.source.citation.trim())
      throw new RuleError(
        "bad_rule",
        `Rule "${id}" has no citation to governing policy.`,
        id,
      );
    return [rule, ...overrides];
  });
  const archivedKeys = new Set(rules.map(ruleKey));
  for (const rule of capturedAxioms.consideredRules) {
    const key = ruleKey(rule);
    if (!archivedKeys.has(key)) {
      archivedKeys.add(key);
      rules.push(rule);
    }
  }
  const tree = ctx.rules.tree;
  const ids = ctx.scope.jurisdiction
    ? tree.chain(ctx.scope.jurisdiction).map((j) => j.id)
    : tree.roots();
  const jurisdictions = ids.sort(comparePaths).map((id) => tree.get(id));
  return {
    scope: ctx.scope,
    inputs,
    minTier,
    result,
    evaluations,
    proofs,
    rules,
    jurisdictions,
  };
}

/** Re-run the same evaluator and solver from the archive, never from today's rules. */
export async function replayEligibility(
  advice: EligibilityAdvice,
  solverTimeoutMs: number,
) {
  if (
    advice.format !== 1 ||
    eligibilityDigest(advice.calculation) !== advice.calculationHash
  )
    throw new DomainError(
      "eligibility_replay_invalid",
      "The saved calculation failed its integrity check.",
      409,
    );
  const { rules, jurisdictions, scope, inputs, minTier } = advice.calculation;
  const ctx = {
    rules: new RuleSet(rules, new JurisdictionTree(jurisdictions)),
    scope,
    minTier,
    solverTimeoutMs,
  };
  const replayed =
    "kind" in advice.calculation && advice.calculation.kind === "program_rules"
      ? await calculateProgramRules(
          ctx,
          advice.calculation.program,
          advice.calculation.inputs,
        )
      : await calculateEligibility(ctx, inputs as EligibilityInputs);
  // Format-1 SNAP archives predate source checks. Compare their original result
  // shape without modifying the archive, its hash, or current-format checks.
  if (
    replayed.kind !== "program_rules" &&
    !Object.hasOwn(advice.calculation.result, "sourceAxioms")
  )
    delete replayed.result.sourceAxioms;
  return eligibilityDigest(replayed) === advice.calculationHash;
}

export function advisoryGap(error: unknown): {
  status: "facts_missing" | "policy_missing" | "unavailable";
  message: string;
} {
  if (
    error instanceof DomainError &&
    [
      "eligibility_facts_missing",
      "eligibility_input_missing",
      "evidence_reverification_required",
    ].includes(error.code)
  )
    return { status: "facts_missing", message: error.message };
  if (
    error instanceof FactsNeeded ||
    (error instanceof RuleError && error.code === "missing_fact")
  )
    return { status: "facts_missing", message: error.message };
  if (
    error instanceof RuleError &&
    ["bad_rule", "no_rule", "ambiguous", "unknown_jurisdiction"].includes(
      error.code,
    )
  )
    return { status: "policy_missing", message: error.message };
  if (
    error instanceof RuleError ||
    error instanceof SolverFailed ||
    error instanceof EngineMismatch ||
    error instanceof SmtUnsupported
  )
    return {
      status: "unavailable",
      message:
        "The rules engine could not verify this calculation. No result was issued.",
    };
  throw error;
}
