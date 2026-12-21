// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Converts published Medicaid and CHIP policy thresholds into reviewable rule proposals.
 * @module contracts/renewal_rule_proposals
 * @remarks
 * Data handled: policy thresholds, jurisdiction and source citations; no individual records.
 * Access: none for conversion; proposal submission and approval are separate authorized actions.
 */
/** Turn reviewed threshold data into the existing Rules upload format. */
export interface PercentageIncomeRuleData<Source extends object = object> {
  jurisdiction: string;
  program: string;
  groupBasis?: string;
  effective: { from: string; to?: string };
  notes: string;
  source: Source;
  groups: {
    code: string;
    label: string;
    maxPercent: number;
    snippet: string;
    snippetHash: string;
  }[];
}

export function percentageIncomeProposals<Source extends object>(
  data: PercentageIncomeRuleData<Source>,
) {
  if (
    (data.program === "Medicaid" &&
      !["magi", "non_magi"].includes(data.groupBasis ?? "")) ||
    (data.program === "CHIP" && data.groupBasis !== undefined) ||
    !["Medicaid", "CHIP"].includes(data.program)
  )
    throw new Error(
      "The percentage income bundle has an unsupported program or income basis.",
    );
  const prefix =
    data.program === "Medicaid"
      ? `medicaid.qc.renewal.income.${data.groupBasis}`
      : "chip.qc.renewal.income";
  return {
    rules: data.groups.map(
      ({ code, label, maxPercent, snippet, snippetHash }) => ({
        id: `${prefix}.${code}`,
        jurisdiction: data.jurisdiction,
        program: data.program,
        title: `${label} — published ${data.program} income screen`,
        status: "active" as const,
        kind: "test" as const,
        unit: "bool" as const,
        effective: data.effective,
        notes: data.notes,
        source: { ...data.source, snippet, snippetHash },
        inputs: ["fact:countable_income_fpl_percent"],
        expr: {
          op: "le" as const,
          args: [{ fact: "countable_income_fpl_percent" }, maxPercent] as [
            { fact: string },
            number,
          ],
        },
      }),
    ),
  };
}

interface ChipReviewRuleData<Source extends object> {
  jurisdiction: string;
  effective: { from: string; to?: string };
  reviewPath: string;
  source: Source;
  pathSnippet: string;
  pathSnippetHash: string;
  stages: {
    code: string;
    label: string;
    maxDays: number;
    requiresWrittenRequest: boolean;
    snippet: string;
    snippetHash: string;
  }[];
}

export function chipReviewProposals<Source extends object>(
  data: ChipReviewRuleData<Source>,
) {
  const common = {
    jurisdiction: data.jurisdiction,
    effective: data.effective,
    program: "CHIP",
    kind: "test" as const,
    unit: "bool" as const,
    status: "active" as const,
    authority: "option" as const,
  };
  const path = { fact: "chip_review_path" };
  const days = { fact: "days_since_prior_decision" };
  const written = { fact: "written_request" };
  const pathMatches = {
    op: "eq" as const,
    args: [path, data.reviewPath] as [{ fact: string }, string],
  };
  return {
    rules: [
      {
        ...common,
        id: "chip.qc.renewal.review_path",
        title: "Separate CHIP review process selected in the state plan",
        notes: "Applies to separate CHIP only, not CHIP-funded Medicaid.",
        inputs: [`fact:${path.fact}`],
        expr: pathMatches,
        source: {
          ...data.source,
          snippet: data.pathSnippet,
          snippetHash: data.pathSnippetHash,
        },
      },
      ...data.stages.map((stage) => ({
        ...common,
        id: `chip.qc.renewal.review_request.${stage.code}`,
        title: stage.label,
        notes:
          "Standard request only. Use the actual decision date from the immediately preceding stage and the request date specified in the source. Does not rule on exceptions, expedited review, the merits, or whether coverage must continue.",
        source: {
          ...data.source,
          snippet: stage.snippet,
          snippetHash: stage.snippetHash,
        },
        inputs: [
          `fact:${path.fact}`,
          `fact:${days.fact}`,
          ...(stage.requiresWrittenRequest ? [`fact:${written.fact}`] : []),
        ],
        expr: {
          op: "and" as const,
          args: [
            pathMatches,
            {
              op: "ge" as const,
              args: [days, 0] as [{ fact: string }, number],
            },
            {
              op: "le" as const,
              args: [days, stage.maxDays] as [{ fact: string }, number],
            },
            ...(stage.requiresWrittenRequest ? [written] : []),
          ],
        },
      })),
    ],
  };
}
