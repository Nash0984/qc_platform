// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Identifies which Medicaid and CHIP renewal checks have published policy for a jurisdiction and date.
 * @module iee/renewal_policy_coverage
 * @remarks
 * Data handled: jurisdiction, policy dates, rule coverage and income threshold references; no case records.
 * Access: none for evaluation; the route enforces staff access when exposing results.
 */
import type {
  RenewalPolicyCoverage,
  RenewalPolicyLayer,
} from "../../contracts/renewal_review.js";
import { DomainError } from "../domain/errors.js";
import { RuleError, type RuleRecord, type RuleSet } from "../rules/index.js";

const statewide = new Set(["state", "federal district", "territory"]);

/** A federal baseline alone is not a local eligibility income limit. */
export function hasIncomeAuthority(
  rules: RuleSet,
  jurisdiction: string,
  issuer: string,
): boolean {
  if (issuer === jurisdiction) return true;
  const authorities = rules.tree
    .chain(jurisdiction)
    .filter(({ id }) => statewide.has(rules.tree.get(id).type));
  // A local area with several state/territory parents must use an explicit
  // local rule rather than picking the only state that happens to have data.
  return authorities.length === 1 && authorities[0].id === issuer;
}

const fixedChecks: [string, string][] = [
  [
    "medicaid.qc.renewal.role.eligibility_agency",
    "Medicaid eligibility agency or local delegation",
  ],
  [
    "medicaid.qc.renewal.role.hearing_official",
    "Medicaid impartial hearing official",
  ],
  [
    "chip.qc.renewal.role.program_specific_reviewer",
    "Separate CHIP impartial program-specific reviewer",
  ],
  [
    "chip.qc.renewal.role.statewide_reviewer",
    "Separate CHIP statewide reviewer authority",
  ],
  [
    "medicaid.qc.renewal.role.appeal_referral",
    "Medicaid servicing agency appeal-referral duties",
  ],
  ["medicaid.qc.renewal.ex_parte", "Medicaid renewal from available records"],
  ["medicaid.qc.renewal.form.magi", "Medicaid MAGI renewal form"],
  ["medicaid.qc.renewal.form.non_magi", "Medicaid non-MAGI renewal form"],
  ["medicaid.qc.renewal.notice", "Medicaid adverse notice"],
  ["medicaid.qc.renewal.continuation", "Medicaid fair hearing continuation"],
  [
    "medicaid.qc.renewal.noncompliance.data_check",
    "Medicaid work requirement: data checked before notice",
  ],
  [
    "medicaid.qc.renewal.noncompliance.response_period",
    "Medicaid work requirement: 30 days to respond",
  ],
  [
    "medicaid.qc.renewal.noncompliance.other_bases",
    "Medicaid work requirement: other ways to qualify checked",
  ],
  ["chip.qc.renewal.ex_parte", "Separate CHIP renewal from available records"],
  ["chip.qc.renewal.form", "Separate CHIP renewal form"],
  ["chip.qc.renewal.notice", "Separate CHIP adverse notice"],
  [
    "chip.qc.renewal.notice.statewide",
    "Separate CHIP statewide review adverse notice",
  ],
  ["chip.qc.renewal.continuation", "Separate CHIP review continuation"],
  ["chip.qc.renewal.review_path", "Separate CHIP plan review process"],
  [
    "chip.qc.renewal.review_request.informal",
    "Separate CHIP informal review request",
  ],
  [
    "chip.qc.renewal.review_request.administrative",
    "Separate CHIP administrative review request",
  ],
  [
    "chip.qc.renewal.review_request.formal",
    "Separate CHIP formal review request",
  ],
  [
    "chip.qc.renewal.continuation.statewide",
    "Separate CHIP statewide review continuation",
  ],
];
const incomePrefixes: [string, string][] = [
  ["medicaid.qc.renewal.income.magi.", "Medicaid MAGI income groups"],
  ["medicaid.qc.renewal.income.non_magi.", "Medicaid non-MAGI income groups"],
  ["chip.qc.renewal.income.", "Separate CHIP income groups"],
];

function asLayer(record: RuleRecord): RenewalPolicyLayer {
  return {
    id: record.id,
    title: record.title,
    jurisdiction: record.jurisdiction,
    citation: record.source.citation,
    effectiveFrom: record.effective.from,
    effectiveTo: record.effective.to,
    sourceVerifiedOn: record.source.verifiedAt,
    authority: record.authority,
    floorId: record.floorId,
    primarySource: record.source.tier === 0,
  };
}

/** Shows installed coverage without treating “has a check” as coverage of the whole policy area. */
export function renewalPolicyCoverage(
  rules: RuleSet,
  jurisdiction: string,
  on: string,
): RenewalPolicyCoverage {
  if (!rules.tree.has(jurisdiction))
    throw new DomainError(
      "unknown_jurisdiction",
      "Choose a jurisdiction registered in Rules.",
      422,
    );
  const scope = { jurisdiction, rulesInForceOn: on };
  const chain = rules.tree
    .chain(jurisdiction)
    .map(({ id }) => rules.tree.get(id));
  const ids = rules.ids();
  const area = (
    key: string,
    label: string,
    targets: string[],
    income: boolean,
  ) => {
    const records: RenewalPolicyLayer[][] = [];
    let ambiguous = false;
    for (const id of targets) {
      try {
        const { rule, overrides } = rules.resolve(id, scope);
        if (
          income &&
          !hasIncomeAuthority(rules, jurisdiction, rule.jurisdiction)
        )
          continue;
        const expectedProgram = id.startsWith("medicaid.")
          ? "medicaid"
          : "chip";
        if (
          rule.program.toLowerCase() !== expectedProgram ||
          rule.unit !== "bool" ||
          (rule.kind !== "test" && rule.kind !== "validation")
        )
          continue;
        records.push([asLayer(rule), ...overrides.map(asLayer)]);
      } catch (err) {
        if (!(err instanceof RuleError)) throw err;
        if (err.code === "ambiguous") ambiguous = true;
        else if (err.code !== "no_rule") throw err;
      }
    }
    return { key, label, ambiguous, records };
  };
  return {
    jurisdiction,
    on,
    chain,
    areas: [
      ...incomePrefixes.map(([key, label]) =>
        area(
          key,
          label,
          ids.filter((id) => id.startsWith(key)),
          true,
        ),
      ),
      ...fixedChecks.map(([key, label]) => area(key, label, [key], false)),
    ],
  };
}
