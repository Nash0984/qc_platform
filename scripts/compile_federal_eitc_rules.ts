// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Compiles the federal EITC tax tables in reference_data into versioned rule records in settings/rules/federal-eitc.json.
 * @module scripts/compile_federal_eitc_rules
 * @remarks
 * Data handled: published tax-table values and cited source excerpts; no personal data.
 * Access: explicit rules-data generation run by a developer; never writes to an application database.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

interface SourceYear {
  taxYear: number;
  investmentIncomeLimitDollars: number;
  agiLimitDollars: { nonjoint: number[]; joint: number[] };
  maximumCreditDollars: number[];
  /** Where this year's values come from when it is not the tables page named in the batch source (a year published first in a Revenue Procedure). A year with its own source and no `approvedBy` is written as tier 2 with no sign-off, until a person checks it and adds `approvedBy`. */
  source?: {
    citation: string;
    url: string;
    retrievedAt: string;
    sourceId: string;
    approvedBy?: string;
  };
}

interface SourceBatch {
  source: {
    citation: string;
    url: string;
    retrievedAt: string;
    sourceId: string;
    repository: string;
    incomeInvestmentScreen: {
      id: string;
      title: string;
      description: string;
      unit: "bool";
      expr: unknown;
      inputs: string[];
      notes: string;
    };
    years: SourceYear[];
  };
}

/** Sign-off text for the IRS table records: the owner approved them on this date (audit finding M2). */
const APPROVAL = "Graham O'Neill, approved 2026-12-05";
const root = resolve(import.meta.dirname, "..");
const sourcePath = resolve(root, "reference_data/federal-eitc-tables.json");
const outputPath = resolve(root, "settings/rules/federal-eitc.json");
const source = JSON.parse(readFileSync(sourcePath, "utf8")) as SourceBatch;
const { source: citation } = source;

if (
  !citation.years.length ||
  new Set(citation.years.map((year) => year.taxYear)).size !==
    citation.years.length
)
  throw new Error("EITC source years must be present and unique.");

const cents = (dollars: number) => {
  const value = dollars * 100;
  if (!Number.isSafeInteger(value) || value < 0)
    throw new Error(`Invalid dollar amount in EITC source: ${dollars}`);
  return value;
};

const rules = citation.years.flatMap((year) => {
  const { taxYear } = year;
  if (
    year.agiLimitDollars.nonjoint.length !== 4 ||
    year.agiLimitDollars.joint.length !== 4 ||
    year.maximumCreditDollars.length !== 4
  )
    throw new Error(`Tax year ${taxYear} must cover 0, 1, 2 and 3+ children.`);
  const labels = [
    "no qualifying children",
    "one qualifying child",
    "two qualifying children",
    "three or more qualifying children",
  ];
  const agiExcerpt = labels
    .map(
      (label, index) =>
        `${label}: $${year.agiLimitDollars.nonjoint[index].toLocaleString("en-US")} nonjoint ($${year.agiLimitDollars.joint[index].toLocaleString("en-US")} married filing jointly)`,
    )
    .join("; ");
  const creditExcerpt = year.maximumCreditDollars
    .map((value) => `$${value.toLocaleString("en-US")}`)
    .join(", ");
  const own = year.source;
  const unsigned = !!own && !own.approvedBy;
  const signer = own?.approvedBy ?? APPROVAL;
  const yearCitation = own
    ? own.citation
    : `${citation.citation}, tax year ${taxYear}`;
  const yearUrl = own?.url ?? citation.url;
  const yearRetrieved = own?.retrievedAt ?? citation.retrievedAt;
  const sourceId = own?.sourceId ?? citation.sourceId;
  const sourceCheck = {
    citation: yearCitation,
    url: yearUrl,
    tier: unsigned ? (2 as const) : (0 as const),
    ...(unsigned ? {} : { verifiedBy: signer }),
    verifiedAt: yearRetrieved,
    snippet: `Tax year ${taxYear} EITC table: maximum AGI—${agiExcerpt}; maximum investment income—$${year.investmentIncomeLimitDollars.toLocaleString("en-US")}; maximum credit by child count—${creditExcerpt}.`,
    governing: unsigned
      ? []
      : [
          {
            identity: `irs-eitc-table-ty${taxYear}`,
            citation: yearCitation,
            documentType: "table",
            url: yearUrl,
            readOnline: true,
            retrievedAt: yearRetrieved,
            reviewedBy: signer,
            role: "establishes_requirement" as const,
            roleExplanation:
              "The IRS table publishes the annual federal EITC income and investment limits.",
          },
        ],
  };
  const effective = {
    from: `${taxYear}-01-01`,
    to: `${taxYear}-12-31`,
  };
  const version = createHash("sha256")
    .update(
      JSON.stringify({
        citation: sourceId,
        taxYear,
        investmentIncomeLimitDollars: year.investmentIncomeLimitDollars,
        agiLimitDollars: year.agiLimitDollars,
        maximumCreditDollars: year.maximumCreditDollars,
      }),
    )
    .digest("hex");
  const origin = {
    repository: citation.repository,
    sourceId,
    locator: yearUrl,
    versionSha256: version,
    sourceTaxYear: taxYear,
    effectiveDateBasis: "source_tax_year" as const,
  };
  const table = (values: number[]) =>
    Object.fromEntries(values.map((value, index) => [index, cents(value)]));
  const parameter = (
    id: string,
    title: string,
    value: unknown,
    unit: "cents" | "json",
    description: string,
  ) => ({
    id,
    jurisdiction: "US",
    program: "EITC",
    kind: "parameter",
    title,
    description,
    effective,
    unit,
    value,
    source: {
      ...sourceCheck,
      snippet: `Tax year ${taxYear} EITC table values. All dollar thresholds are converted to whole cents; child-count tables use 0, 1, 2, and 3+ qualifying children.`,
    },
    origin,
    status: "active",
    notes: `Applies only to tax year ${taxYear}. This source version is kept separate from any dataset compilation or rule year.`,
  });

  return [
    parameter(
      "federal.eitc.agi_limit.nonjoint",
      `EITC maximum AGI for nonjoint filers, tax year ${taxYear}`,
      table(year.agiLimitDollars.nonjoint),
      "json",
      "Maximum annual adjusted gross income by qualifying-child count, in cents.",
    ),
    parameter(
      "federal.eitc.agi_limit.joint",
      `EITC maximum AGI for joint filers, tax year ${taxYear}`,
      table(year.agiLimitDollars.joint),
      "json",
      "Maximum annual adjusted gross income by qualifying-child count for married filing jointly, in cents.",
    ),
    parameter(
      "federal.eitc.investment_income_limit",
      `EITC investment income limit, tax year ${taxYear}`,
      cents(year.investmentIncomeLimitDollars),
      "cents",
      "Maximum investment income for the federal EITC, in cents.",
    ),
    parameter(
      "federal.eitc.maximum_credit",
      `EITC maximum credit by child count, tax year ${taxYear}`,
      table(year.maximumCreditDollars),
      "json",
      "Maximum federal EITC by qualifying-child count, in cents.",
    ),
    {
      ...citation.incomeInvestmentScreen,
      title: `${citation.incomeInvestmentScreen.title}, tax year ${taxYear}`,
      jurisdiction: "US",
      program: "EITC",
      kind: "test",
      effective,
      source: {
        ...sourceCheck,
        snippet: `Tax year ${taxYear} EITC table values. This check covers only adjusted gross income and investment income limits.`,
      },
      origin,
      status: "active",
    },
  ];
});

// Checked rules (tier 0 and 1) carry the hash of their quoted passage, so a later edit to the quote shows up (server/rules/integrity.ts).
for (const rule of rules) {
  const source = rule.source as unknown as {
    tier: number;
    snippet?: string;
    snippetHash?: string;
  };
  if (source.tier <= 1 && source.snippet && !source.snippetHash)
    source.snippetHash = createHash("sha256")
      .update(source.snippet, "utf8")
      .digest("hex");
}

writeFileSync(outputPath, `${JSON.stringify({ rules }, null, 2)}\n`);
console.log(`Wrote ${rules.length} versioned EITC rules to ${outputPath}`);
