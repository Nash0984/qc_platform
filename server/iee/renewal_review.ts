// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Evaluates Medicaid and CHIP renewal facts against published rules without making a determination, and has the Z3 solver confirm every rule answer the review gives.
 * @module iee/renewal_review
 * @remarks
 * Data handled: member facts, income, renewal actions and dates, and policy evaluation results; the facts go to Z3 as constants in a script held in memory only.
 * Access: none for evaluation; the staff route enforces human access and agency scope.
 */
import type {
  RenewalReviewInput,
  RenewalReviewMember as Member,
  RenewalReviewCheck as Check,
  RenewalCheckResult as CheckResult,
  RenewalReviewResult,
} from "../../contracts/renewal_review.js";
import { diffDays } from "../domain/deadlines.js";
import { DomainError } from "../domain/errors.js";
import {
  evaluate,
  RuleError,
  type Facts,
  type RuleRecord,
  type RuleSet,
} from "../rules/index.js";
import { EngineMismatch } from "../domain/calc.js";
import type { Recorded } from "../rules/evaluate.js";
import { FactsNeeded, solve, type Solved } from "../rules/solve.js";
import { approverOf } from "../rules/sources.js";
import { hasIncomeAuthority } from "./renewal_policy_coverage.js";

/** What the Z3 pass needs from a review: every rule question asked, and a reason to refuse an answer Z3 could not confirm. */
interface SolverHooks {
  record?: Recorded[];
  refuse?: (question: Recorded) => string | undefined;
}

const unavailable = (check: Check, message: string): CheckResult => ({
  check,
  status: "not_verified",
  message,
});
/** How each rule behind a result was checked and who approved it. The tier labels the evidence and never stops a rule from running. */
const sourceLabel = ({ source }: RuleRecord) => ({
  sourceVerifiedOn: source.verifiedAt,
  sourceTier: source.tier,
  sourceApprovedBy: approverOf(source) ?? undefined,
});
const notApplicable = (check: Check, message: string): CheckResult => ({
  check,
  status: "not_applicable",
  message,
});

function setFacts(values: Record<string, Facts[string] | undefined>): Facts {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined),
  ) as Facts;
}

function runCheck(
  rules: RuleSet,
  input: RenewalReviewInput,
  program: Member["program"],
  check: Check,
  suffix: string,
  on: string,
  facts: Facts,
  observedIncome?: boolean,
  solver?: SolverHooks,
): CheckResult {
  const target = `${program}.qc.renewal.${suffix}`;
  const scope = { jurisdiction: input.jurisdiction, rulesInForceOn: on };
  try {
    const { rule } = rules.resolve(target, scope);
    if (
      rule.program.toLowerCase() !== program ||
      rule.unit !== "bool" ||
      !["test", "validation"].includes(rule.kind)
    ) {
      return unavailable(
        check,
        "The installed rule does not match this program and check.",
      );
    }
    if (
      check === "income" &&
      !hasIncomeAuthority(rules, input.jurisdiction, rule.jurisdiction)
    ) {
      return unavailable(
        check,
        "No approved income check from this jurisdiction or its applicable state or territorial authority.",
      );
    }
    const asked: Recorded[] = [];
    const result = evaluate(rules, facts, scope, [target], {
      minTier: 0,
      enforceTier: false,
      record: asked,
    });
    solver?.record?.push(...asked);
    const refusal = asked.map((q) => solver?.refuse?.(q)).find(Boolean);
    if (refusal) return unavailable(check, refusal);
    const value = result.values[target] === true;
    const evidence = result.trace.map(
      ({ id, title, jurisdiction, citation, effectiveFrom, effectiveTo }) => ({
        id,
        title,
        jurisdiction,
        citation,
        effectiveFrom,
        effectiveTo,
        ...sourceLabel(rules.resolve(id, scope).rule),
      }),
    );
    if (check === "income" && observedIncome === undefined)
      return {
        ...unavailable(
          check,
          "The income check ran, but the agency’s income finding was not recorded.",
        ),
        incomeCriterionMet: value,
        rules: evidence,
      };
    const consistent = check === "income" ? value === observedIncome : value;
    return {
      check,
      status: consistent ? "consistent" : "discrepancy",
      message: consistent
        ? "The recorded evidence agrees with this rule."
        : "The recorded evidence differs from this rule. A reviewer must resolve the difference.",
      ...(check === "income" ? { incomeCriterionMet: value } : {}),
      rules: evidence,
    };
  } catch (err) {
    if (!(err instanceof RuleError)) throw err;
    switch (err.code) {
      case "no_rule":
        return unavailable(
          check,
          "No approved rule is in force for this check, jurisdiction, and date.",
        );
      case "missing_fact":
        return unavailable(
          check,
          check === "income"
            ? "Supply the verified income inputs this rule uses: countable monthly dollars and household size, or countable income as a percentage of the applicable poverty guideline."
            : "The record does not establish all the evidence this rule requires.",
        );
      case "ambiguous":
        return unavailable(
          check,
          "More than one governing jurisdiction has a rule in force. Establish the applicable authority before using this check.",
        );
      default:
        return unavailable(
          check,
          "The rule or its parameters could not be evaluated for these facts.",
        );
    }
  }
}

/** Checks a recorded agency action; never issues a determination or changes coverage. */
export function reviewRenewal(
  rules: RuleSet,
  input: RenewalReviewInput,
  solver?: SolverHooks,
): RenewalReviewResult {
  if (!rules.tree.has(input.jurisdiction))
    throw new DomainError(
      "unknown_jurisdiction",
      "Choose a jurisdiction registered in Rules.",
      422,
    );
  const members = input.members.map((m, index) => {
    const check = (
      kind: Check,
      suffix: string,
      values: Parameters<typeof setFacts>[0],
      on = input.renewalOn,
    ) =>
      runCheck(
        rules,
        input,
        m.program,
        kind,
        suffix,
        on,
        setFacts(values),
        m.agencyIncomeMet,
        solver,
      );
    const income = check(
      "income",
      m.program === "medicaid"
        ? `income.${m.medicaidBasis}.${m.group}`
        : `income.${m.group}`,
      {
        monthly_income_dollars: m.monthlyIncomeDollars,
        household_size: m.householdSize,
        countable_income_fpl_percent: m.countableIncomeFplPercent,
      },
    );
    const exParte =
      m.action === "pending"
        ? notApplicable("ex_parte", "No completed renewal action was supplied.")
        : check("ex_parte", "ex_parte", {
            reliable_data_checked: m.reliableDataChecked,
            could_renew_from_data: m.canRenewFromData,
            renewed_without_contact: m.action === "renewed_ex_parte",
          });
    const needsForm =
      m.action === "form_requested" ||
      (m.action === "coverage_ended" && m.endReason === "missing_information");
    const form = needsForm
      ? !m.formSentOn
        ? unavailable(
            "renewal_form",
            "Record the date of the renewal form to select the rule in force.",
          )
        : check(
            "renewal_form",
            m.program === "medicaid" ? `form.${m.medicaidBasis}` : "form",
            {
              prepopulated: m.formPrepopulated,
              response_days:
                m.formSentOn && m.formDueOn
                  ? diffDays(m.formDueOn, m.formSentOn)
                  : undefined,
              closed_before_due:
                m.action === "coverage_ended"
                  ? m.formDueOn && m.actionOn
                    ? m.actionOn <= m.formDueOn
                    : undefined
                  : false,
            },
            m.formSentOn,
          )
      : m.action === "coverage_ended" && !m.endReason
        ? unavailable(
            "renewal_form",
            "Record why coverage ended to check the renewal form and response period.",
          )
        : notApplicable(
            "renewal_form",
            "The supplied action did not require this form check.",
          );
    const isChipAdverse = m.program === "chip" && m.action === "coverage_ended";
    const chipReviewPath =
      isChipAdverse && m.noticeSentOn
        ? check(
            "chip_review_path",
            "review_path",
            { chip_review_path: m.chipReviewPath },
            m.noticeSentOn,
          )
        : isChipAdverse
          ? unavailable("chip_review_path", "Record the date of the notice.")
          : undefined;
    const wrongChipPath = chipReviewPath?.status === "discrepancy";
    const notice =
      m.action === "coverage_ended"
        ? !m.noticeSentOn
          ? unavailable(
              "notice",
              "Record the date notice was sent to select the rule in force.",
            )
          : m.program === "medicaid" && m.noticeException !== false
            ? unavailable(
                "notice",
                "Confirm whether a standard advance notice applies. An exception needs individual review.",
              )
            : m.program === "chip" && (!m.chipReviewPath || wrongChipPath)
              ? unavailable(
                  "notice",
                  "Confirm the review process the separate CHIP state plan uses before checking the notice.",
                )
              : check(
                  "notice",
                  m.program === "chip" &&
                    m.chipReviewPath === "statewide_standard"
                    ? "notice.statewide"
                    : "notice",
                  {
                    notice_days:
                      m.noticeSentOn && m.actionOn
                        ? diffDays(m.actionOn, m.noticeSentOn)
                        : undefined,
                    notice_basis: m.noticeBasis,
                    notice_rights: m.noticeRights,
                    notice_authority: m.noticeAuthority,
                    notice_continuation: m.noticeContinuation,
                  },
                  m.noticeSentOn,
                )
        : notApplicable("notice", "No adverse renewal action was supplied.");
    let continuation: CheckResult;
    if (m.action !== "coverage_ended" || m.reviewStatus === "none") {
      continuation = notApplicable(
        "continuation",
        "No pending challenge to the adverse renewal action was supplied.",
      );
    } else if (
      m.reviewStatus !== "pending" ||
      !m.reviewRequestedOn ||
      !m.actionOn
    ) {
      continuation = unavailable(
        "continuation",
        "A pending request and the effective date are needed for this check. Review completed or undocumented appeals separately.",
      );
    } else if (
      m.program === "medicaid" &&
      (m.continuationException !== false ||
        notice.status !== "consistent" ||
        m.reviewRequestedOn >= m.actionOn)
    ) {
      continuation = unavailable(
        "continuation",
        "This check only covers standard notice and a hearing requested before the action, without a continuation exception.",
      );
    } else if (m.program === "chip" && (!m.chipReviewPath || wrongChipPath)) {
      continuation = unavailable(
        "continuation",
        "Confirm which review process the separate CHIP state plan uses.",
      );
    } else {
      continuation = check(
        "continuation",
        m.program === "chip" && m.chipReviewPath === "statewide_standard"
          ? "continuation.statewide"
          : "continuation",
        {
          coverage_continued: m.coverageContinued,
          continuation_offered: m.continuationOffered,
        },
        m.reviewRequestedOn,
      );
    }
    const determinationAuthority =
      m.program !== "medicaid" || m.action === "pending"
        ? notApplicable(
            "determination_authority",
            "This check addresses the Medicaid eligibility authority for a recorded action.",
          )
        : check("determination_authority", "role.eligibility_agency", {
            state_medicaid_agency:
              m.medicaidDecisionMaker === undefined
                ? undefined
                : m.medicaidDecisionMaker === "state_agency",
            delegation_documented: m.medicaidDelegationDocumented,
          });
    let independence: CheckResult;
    if (m.action !== "coverage_ended" || m.reviewStatus !== "decided") {
      independence = notApplicable(
        "review_independence",
        "No completed hearing or review was supplied.",
      );
    } else if (!m.reviewDecisionOn) {
      independence = unavailable(
        "review_independence",
        "Enter the review decision date to select the rule in force.",
      );
    } else if (m.program === "chip" && (!m.chipReviewPath || wrongChipPath)) {
      independence = unavailable(
        "review_independence",
        "Confirm which review process the separate CHIP state plan uses.",
      );
    } else {
      const suffix =
        m.program === "medicaid"
          ? "role.hearing_official"
          : m.chipReviewPath === "program_specific"
            ? "role.program_specific_reviewer"
            : "role.statewide_reviewer";
      independence = check(
        "review_independence",
        suffix,
        { independent_reviewer: m.reviewerIndependent },
        m.reviewDecisionOn,
      );
    }
    const appealReferral =
      m.program !== "medicaid" ||
      m.action !== "coverage_ended" ||
      (m.reviewStatus !== "pending" && m.reviewStatus !== "decided") ||
      m.appealFiledWithServicingAgency === false
        ? notApplicable(
            "appeal_referral",
            "No Medicaid appeal filed through a servicing agency was supplied.",
          )
        : m.appealFiledWithServicingAgency !== true || !m.reviewRequestedOn
          ? unavailable(
              "appeal_referral",
              "Record whether the appeal was filed through a servicing agency and the date it was received.",
            )
          : check(
              "appeal_referral",
              "role.appeal_referral",
              {
                referred_to_hearing_office: m.appealForwardedToHearingOffice,
              },
              m.reviewRequestedOn,
            );
    const chipReviewRequest =
      isChipAdverse &&
      (m.reviewStatus === "pending" || m.reviewStatus === "decided")
        ? !m.chipReviewPath ||
          wrongChipPath ||
          !m.chipReviewStage ||
          !m.reviewRequestedOn
          ? unavailable(
              "chip_review_request",
              "Record the applicable CHIP review process, the request stage, and the request date.",
            )
          : check(
              "chip_review_request",
              `review_request.${m.chipReviewStage}`,
              {
                chip_review_path: m.chipReviewPath,
                days_since_prior_decision: m.priorDecisionOn
                  ? diffDays(m.reviewRequestedOn, m.priorDecisionOn)
                  : undefined,
                written_request: m.chipReviewRequestedInWriting,
              },
              m.reviewRequestedOn,
            )
        : undefined;
    const ceEnded =
      m.action === "coverage_ended" && m.endReason === "community_engagement";
    const ceNoticeOn = m.noncomplianceNoticeSentOn;
    const ceInScope = (on: string) => {
      try {
        const { rule } = rules.resolve(
          "medicaid.qc.renewal.noncompliance.applies",
          { jurisdiction: input.jurisdiction, rulesInForceOn: on },
        );
        return rule.value !== false;
      } catch (err) {
        if (err instanceof RuleError && err.code === "no_rule") return true;
        throw err;
      }
    };
    const ceApplies =
      m.program === "medicaid" &&
      (ceEnded || !!ceNoticeOn) &&
      ceInScope(ceNoticeOn ?? input.renewalOn);
    const ceNone = (check: Check) =>
      notApplicable(
        check,
        "No work requirement notice or action applies here. The work requirement rules cover the 50 States and DC, not the territories.",
      );
    const ceNeedsDate = (check: Check) =>
      unavailable(
        check,
        "Record the date of the work requirement notice to select the rule in force.",
      );
    const noncomplianceDataCheck = !ceApplies
      ? ceNone("noncompliance_data_check")
      : !ceNoticeOn
        ? ceNeedsDate("noncompliance_data_check")
        : check(
            "noncompliance_data_check",
            "noncompliance.data_check",
            {
              noncompliance_notice_sent: true,
              all_reliable_data_checked: m.allReliableDataChecked,
            },
            ceNoticeOn,
          );
    const noncomplianceResponsePeriod = !ceApplies
      ? ceNone("noncompliance_response_period")
      : !ceNoticeOn
        ? ceNeedsDate("noncompliance_response_period")
        : !m.noncomplianceResponseDueOn
          ? unavailable(
              "noncompliance_response_period",
              "Record the deadline the work requirement notice gave.",
            )
          : m.action === "coverage_ended" && !m.actionOn
            ? unavailable(
                "noncompliance_response_period",
                "Record the effective date of the action.",
              )
            : check(
                "noncompliance_response_period",
                "noncompliance.response_period",
                {
                  days_from_notice_to_deadline: diffDays(
                    m.noncomplianceResponseDueOn,
                    ceNoticeOn,
                  ),
                  coverage_ended: m.action === "coverage_ended",
                  days_from_notice_to_action: m.actionOn
                    ? diffDays(m.actionOn, ceNoticeOn)
                    : 0,
                },
                ceNoticeOn,
              );
    const noncomplianceOtherBases = !(ceEnded && ceApplies)
      ? ceNone("noncompliance_other_bases")
      : !ceNoticeOn
        ? ceNeedsDate("noncompliance_other_bases")
        : check(
            "noncompliance_other_bases",
            "noncompliance.other_bases",
            {
              denied_for_noncompliance: true,
              other_bases_considered: m.otherBasesConsidered,
            },
            ceNoticeOn,
          );
    return {
      member: index + 1,
      program: m.program,
      checks: [
        income,
        exParte,
        form,
        notice,
        continuation,
        ...(chipReviewPath ? [chipReviewPath] : []),
        ...(chipReviewRequest ? [chipReviewRequest] : []),
        determinationAuthority,
        independence,
        appealReferral,
        noncomplianceDataCheck,
        noncomplianceResponsePeriod,
        noncomplianceOtherBases,
      ],
    };
  });
  return {
    jurisdiction: input.jurisdiction,
    renewalOn: input.renewalOn,
    members,
  };
}

const questionKey = (q: Recorded): string =>
  JSON.stringify([q.scope, q.targets, q.facts]);

/**
 * Runs the renewal review, then has the Z3 solver answer every rule question the review asked, under the same facts and the same date each check used.
 * A different answer throws EngineMismatch and a solver failure throws a SolverFailed, so no result is returned that Z3 contradicted. When the rule steps reach an
 * answer without a fact that Z3 needs, Z3 cannot confirm it; that one check is returned as not verified, and the other checks are kept. `proofs` lists what Z3 answered.
 */
export async function reviewRenewalSolved(
  rules: RuleSet,
  input: RenewalReviewInput,
  solverTimeoutMs: number,
): Promise<{
  result: RenewalReviewResult;
  proofs: Pick<Solved, "ruleSetHash" | "scriptSha256">[];
}> {
  const asked: Recorded[] = [];
  const first = reviewRenewal(rules, input, { record: asked });
  const proofs: Pick<Solved, "ruleSetHash" | "scriptSha256">[] = [];
  const unconfirmed = new Set<string>();
  for (const q of asked) {
    try {
      const z = await solve(rules, q.facts, q.scope!, q.targets, {
        timeoutMs: solverTimeoutMs,
      });
      for (const t of q.targets)
        if (z.values[t] !== q.values[t])
          throw new EngineMismatch(t, z.values[t], q.values[t]);
      proofs.push({ ruleSetHash: z.ruleSetHash, scriptSha256: z.scriptSha256 });
    } catch (error) {
      if (!(error instanceof FactsNeeded)) throw error;
      unconfirmed.add(questionKey(q));
    }
  }
  return {
    result: unconfirmed.size
      ? reviewRenewal(rules, input, {
          refuse: (q) =>
            unconfirmed.has(questionKey(q))
              ? "The record does not establish all the evidence this rule requires."
              : undefined,
        })
      : first,
    proofs,
  };
}
