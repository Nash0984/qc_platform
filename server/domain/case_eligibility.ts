// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Captures and replays the SNAP case eligibility calculation, independently of chat wording.
 * @module domain/case_eligibility
 * @remarks
 * Data handled: verified QC inputs, selected rule records, arithmetic, and solver evidence.
 * Access: case permission and human verification are enforced by CaseService.
 */
import {createHash} from 'node:crypto';
import {RuleSet} from '../rules/ruleset.js';
import {JurisdictionTree, type Jurisdiction} from '../rules/jurisdictions.js';
import type {Recorded} from '../rules/evaluate.js';
import {FactsNeeded, SolverFailed} from '../rules/solve.js';
import {SmtUnsupported} from '../rules/smt.js';
import {
  RuleError,
  type RuleRecord,
  type Scope,
  type Tier,
} from '../rules/types.js';
import {
  calc,
  daysInSampleMonth,
  decide,
  EngineMismatch,
  type CalcResult,
  type Decided,
  type Inputs,
  type RuleContext,
} from './calc.js';
import {eligibilitySchema, type EligibilityBlock} from './eligibility.js';
import {DomainError} from './errors.js';

export function eligibilityDigest(value: unknown): string {
  const json = JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : v,
  );
  return createHash('sha256').update(json).digest('hex');
}

export type EligibilityInputs = Omit<Inputs, 'uf'> & {elig: EligibilityBlock};

export function eligibilityInputs(
  sq: Inputs,
  scope: Scope,
  copied: readonly string[],
): EligibilityInputs {
  const block = eligibilitySchema.safeParse(sq.elig);
  if (!block.success || copied.length)
    throw new DomainError(
      'eligibility_facts_missing',
      'Complete the household and member facts and enter or confirm all QC figures first.',
      422,
    );
  if (
    sq.initial &&
    (!sq.applicationDay ||
      sq.applicationDay > daysInSampleMonth(scope.rulesInForceOn))
  )
    throw new DomainError(
      'eligibility_facts_missing',
      'Record a valid application day to calculate the initial month.',
      422,
    );
  const {uf: _unused, ...budget} = sq;
  return {...budget, elig: block.data};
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
  scope: Scope;
  inputs: EligibilityInputs;
  minTier: Tier;
  result: CalcResult;
  evaluations: Recorded[];
  proofs: Decided<CalcResult>['proofs'];
  rules: RuleRecord[];
  jurisdictions: Jurisdiction[];
}

export interface EligibilityAdvice {
  format: 1;
  caseVersion: number;
  verification: EligibilityVerification;
  wageEvidenceReviewId?: string;
  calculation: Calculation;
  calculationHash: string;
}

// These existing federal worksheet helpers (normalizing size, displaying the
// first reason, and zeroing an ineligible allotment) are not policy tests.
const worksheetHelpers = new Set([
  'snap.hh',
  'snap.allotment',
  'snap.ineligible_reason',
]);

export async function calculateEligibility(
  ctx: RuleContext,
  inputs: EligibilityInputs,
): Promise<Calculation> {
  const evaluations: Recorded[] = [];
  const used = new Set<string>();
  const minTier = ctx.minTier ?? 1;
  const {result, proofs} = await decide(
    {...ctx, minTier},
    c => calc(inputs, c),
    (evaluation, proof) => {
      evaluations.push(evaluation);
      for (const id of proof.rulesUsed) used.add(id);
      for (const step of evaluation.trace ?? []) used.add(step.id);
    },
  );
  if (
    result.eligibility?.members.some(m => m.ok) &&
    result.eligibility.members.some(m => !m.ok)
  )
    throw new DomainError(
      'eligibility_facts_missing',
      'The calculation cannot allocate income and resources for a partially eligible household. Review those circumstances outside chat.',
      422,
    );
  const rules = [...used].sort().flatMap(id => {
    const {rule, overrides} = ctx.rules.resolve(id, ctx.scope);
    if (
      !rule.source.citation.trim() ||
      (rule.source.tier > minTier &&
        !(
          rule.source.tier === 2 &&
          rule.jurisdiction === 'US' &&
          rule.effective.from === '2000-01-01' &&
          worksheetHelpers.has(id)
        ))
    )
      throw new RuleError(
        'tier',
        `Rule "${id}" lacks verified governing policy.`,
        id,
      );
    return [rule, ...overrides];
  });
  const tree = ctx.rules.tree;
  const ids = ctx.scope.jurisdiction
    ? tree.chain(ctx.scope.jurisdiction).map(j => j.id)
    : tree.roots();
  const jurisdictions = ids.sort().map(id => tree.get(id));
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
      'eligibility_replay_invalid',
      'The saved calculation failed its integrity check.',
      409,
    );
  const {rules, jurisdictions, scope, inputs, minTier} = advice.calculation;
  const replayed = await calculateEligibility(
    {
      rules: new RuleSet(rules, new JurisdictionTree(jurisdictions)),
      scope,
      minTier,
      solverTimeoutMs,
    },
    inputs,
  );
  return eligibilityDigest(replayed) === advice.calculationHash;
}

export function advisoryGap(error: unknown): {
  status: 'facts_missing' | 'policy_missing' | 'unavailable';
  message: string;
} {
  if (
    error instanceof DomainError &&
    [
      'eligibility_facts_missing',
      'eligibility_input_missing',
      'evidence_reverification_required',
    ].includes(error.code)
  )
    return {status: 'facts_missing', message: error.message};
  if (
    error instanceof FactsNeeded ||
    (error instanceof RuleError && error.code === 'missing_fact')
  )
    return {status: 'facts_missing', message: error.message};
  if (
    error instanceof RuleError &&
    ['tier', 'no_rule', 'ambiguous', 'unknown_jurisdiction'].includes(
      error.code,
    )
  )
    return {status: 'policy_missing', message: error.message};
  if (
    error instanceof RuleError ||
    error instanceof SolverFailed ||
    error instanceof EngineMismatch ||
    error instanceof SmtUnsupported
  )
    return {
      status: 'unavailable',
      message:
        'The rules engine could not verify this calculation. No result was issued.',
    };
  throw error;
}
