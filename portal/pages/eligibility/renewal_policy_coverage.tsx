// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows Medicaid and CHIP renewal policy coverage, cited evidence and available proposals.
 * @module pages/eligibility/renewal_policy_coverage
 * @remarks
 * Data handled: jurisdiction policy coverage and public reference material; no household records.
 * Access: the coverage endpoint requires `iee:read`; proposal actions follow their own API permissions.
 */
import { Chip, ErrorBox, Loading } from "@/components/app/bits";
import { has } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { RenewalPolicyCoverage as Coverage } from "../../../contracts/renewal_review";
import cmsEvidence from "@/assets/cms-medicaid-chip-jurisdiction-evidence.json";
import allKidsReview from "@/assets/alabama-all-kids-review.json";
import federalRoles from "@/assets/federal-medicaid-chip-renewal-role-proposals.json";
import georgiaPeachCare from "@/assets/georgia-peachcare-renewal-income.json";
import minnesotaFcep from "@/assets/minnesota-chip-fcep-renewal-income.json";
import minnesota from "@/assets/minnesota-medicaid-renewal-income.json";
import minnesotaRoles from "@/assets/minnesota-medicaid-renewal-role-proposals.json";
import {
  chipReviewProposals,
  percentageIncomeProposals,
} from "../../../contracts/renewal_rule_proposals";

const profiles: Record<string, string> = cmsEvidence.profiles;
const evidence = new Map(
  cmsEvidence.rules.map((rule) => [rule.jurisdiction, rule]),
);
const bundle = (rules: unknown[]) =>
  `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify({ rules }, null, 2))}`;
const minnesotaBundle = bundle(percentageIncomeProposals(minnesota).rules);
const rolesBundle = bundle(federalRoles.rules);
const minnesotaRolesBundle = bundle(minnesotaRoles.rules);
const allKidsReviewBundle = bundle(chipReviewProposals(allKidsReview).rules);
const chipIncomeBundles = [
  {
    data: georgiaPeachCare,
    label: "Georgia PeachCare for Kids",
    filename: "georgia-peachcare-income-proposals.json",
  },
  {
    data: minnesotaFcep,
    label: "Minnesota separate CHIP pregnancy coverage",
    filename: "minnesota-chip-fcep-income-proposals.json",
  },
].map((source) => ({
  ...source,
  href: bundle(percentageIncomeProposals<object>(source.data).rules),
}));

export function RenewalPolicyCoverage({
  jurisdiction,
  on,
}: {
  jurisdiction: string;
  on: string;
}) {
  const { data, error, loading, reload } = useApi<Coverage>(
    jurisdiction && on
      ? `/api/iee/renewal-review/coverage?${new URLSearchParams({ jurisdiction, on })}`
      : null,
  );
  const snapshot = evidence.get(jurisdiction);
  if (!jurisdiction) return null;
  return (
    <details className="rounded border border-border p-3">
      <summary className="cursor-pointer font-bold">
        Rule coverage and governing jurisdictions
      </summary>
      <div className="mt-3 space-y-3 text-sm">
        <p>
          The same checks are listed for every jurisdiction. A rule listed here
          does not establish that its entire policy area is covered.
        </p>
        {has("param:propose") && (
          <p>
            <a
              className="usa-link"
              href={rolesBundle}
              download="federal-medicaid-chip-renewal-role-proposals.json"
            >
              Download federal eligibility and review role proposals
            </a>{" "}
            for Rules and sources → Changes.
          </p>
        )}
        {profiles[jurisdiction] && (
          <p>
            <a
              className="usa-link"
              href={profiles[jurisdiction]}
              target="_blank"
              rel="noreferrer"
            >
              Official CMS jurisdiction profile
            </a>
          </p>
        )}
        {snapshot && (
          <div>
            <p>
              <strong>Historical reference only:</strong> CMS reported these
              income standards on December 1, 2023. This observation does not
              apply to case reviews.
            </p>
            {has("param:propose") && (
              <a
                className="usa-link"
                href={bundle([snapshot])}
                download={`cms-magi-${jurisdiction.toLowerCase()}-2023-12-01-draft.json`}
              >
                Download CMS figures as a draft rule record
              </a>
            )}
            <a
              className="usa-link ml-3"
              href={snapshot.source.url}
              target="_blank"
              rel="noreferrer"
            >
              CMS table and footnotes
            </a>
          </div>
        )}
        {jurisdiction === minnesota.jurisdiction && has("param:propose") && (
          <div>
            <a
              className="usa-link"
              href={minnesotaBundle}
              download="minnesota-medicaid-renewal-income-proposals.json"
            >
              Download Minnesota’s six Medicaid income check proposals
            </a>
            <p>
              Upload under Rules and sources → Changes. For July 2026–June 2027
              only.
            </p>
            <p>
              Coverage group codes:{" "}
              {minnesota.groups.map((g) => g.code).join(", ")}.
            </p>
            <a
              className="usa-link"
              href={minnesotaRolesBundle}
              download="minnesota-medicaid-renewal-role-proposals.json"
            >
              Download Minnesota’s servicing agency appeal-referral proposal
            </a>
          </div>
        )}
        {has("param:propose") &&
          chipIncomeBundles
            .filter(({ data }) => data.jurisdiction === jurisdiction)
            .map(({ data, label, filename, href }) => (
              <div key={filename}>
                <a className="usa-link" href={href} download={filename}>
                  Download {label} income check proposal
                </a>
                <p>
                  Coverage group code:{" "}
                  {data.groups.map((group) => group.code).join(", ")}. Edition:{" "}
                  {data.effective.from} through {data.effective.to}. Upload
                  under Rules and sources → Changes.
                </p>
              </div>
            ))}
        {has("param:propose") &&
          jurisdiction === allKidsReview.jurisdiction && (
            <p>
              <a
                className="usa-link"
                href={allKidsReviewBundle}
                download="alabama-all-kids-review-proposals.json"
              >
                Download Alabama ALL Kids review process and request checks
              </a>{" "}
              for Rules and sources → Changes.
            </p>
          )}
        {!on ? (
          <p>Enter the renewal date to see rules installed for that date.</p>
        ) : loading ? (
          <Loading />
        ) : error ? (
          <ErrorBox e={error} retry={() => void reload()} />
        ) : (
          data?.on === on &&
          data.jurisdiction === jurisdiction && (
            <>
              <p>
                <strong>Jurisdictions in scope:</strong>{" "}
                {data.chain.map((j) => j.name).join(" · ")}.
              </p>
              <ul className="divide-y">
                {data.areas.map((area) => (
                  <li className="py-2" key={area.key}>
                    <div className="flex flex-wrap items-center gap-2">
                      <strong>{area.label}</strong>
                      {area.ambiguous && (
                        <Chip tone="warn">Conflicting authorities</Chip>
                      )}
                      {!area.records.length && !area.ambiguous && (
                        <Chip tone="neutral">No check installed</Chip>
                      )}
                    </div>
                    {area.records.map(([chosen, ...ancestors]) => (
                      <div key={chosen.id} className="my-1 break-words">
                        <p>
                          {chosen.title} · {chosen.jurisdiction} ·{" "}
                          {chosen.citation}
                        </p>
                        <p>
                          Effective {chosen.effectiveFrom}
                          {chosen.effectiveTo &&
                            ` through ${chosen.effectiveTo}`}
                          {chosen.sourceVerifiedOn &&
                            ` · Source checked ${chosen.sourceVerifiedOn}`}
                        </p>
                        {area.key.includes(".income.") && (
                          <p>
                            Coverage group code: {chosen.id.split(".").at(-1)}
                          </p>
                        )}
                        {!chosen.primarySource && (
                          <p>Primary-source verification needed.</p>
                        )}
                        {chosen.authority && (
                          <p>
                            Authority: {chosen.authority.replaceAll("_", " ")}
                          </p>
                        )}
                        {chosen.floorId && (
                          <p>Related baseline: {chosen.floorId}</p>
                        )}
                        {ancestors.map((rule) => (
                          <p key={`${rule.jurisdiction}/${rule.effectiveFrom}`}>
                            Rule above it: {rule.jurisdiction} · {rule.citation}{" "}
                            · edition starting {rule.effectiveFrom}
                          </p>
                        ))}
                      </div>
                    ))}
                  </li>
                ))}
              </ul>
            </>
          )
        )}
      </div>
    </details>
  );
}
