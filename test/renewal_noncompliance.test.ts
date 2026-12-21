// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the Medicaid community engagement noncompliance steps in 42 CFR 435.557(c)(1) and 435.558: the data check before any notice, the 30 calendar day response period, and other eligibility bases before a denial.
 * @module renewal_noncompliance.test
 * @see 42 CFR 435.557 and 435.558 (settings/sources/42cfr435-557.xml, 42cfr435-558.xml)
 * @remarks
 * Data handled: synthetic member facts and the shipped rule files, in memory.
 * Access: none - pure computation.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { RenewalReviewMember } from "../contracts/renewal_review.js";
import {
  reviewRenewal,
  reviewRenewalSolved,
} from "../server/iee/renewal_review.js";
import { renewalPolicyCoverage } from "../server/iee/renewal_policy_coverage.js";
import { RuleSet, readRuleFiles } from "../server/rules/index.js";

const rules = new RuleSet(readRuleFiles().map(({ rule }) => rule));
const ID = "medicaid.qc.renewal.noncompliance";
const ended = {
  program: "medicaid",
  medicaidBasis: "magi",
  group: "adult_without_children",
  action: "coverage_ended",
  endReason: "community_engagement",
  householdSize: 1,
  noncomplianceNoticeSentOn: "2027-03-01",
  noncomplianceResponseDueOn: "2027-04-05",
  actionOn: "2027-05-01",
  allReliableDataChecked: true,
  otherBasesConsidered: true,
} satisfies RenewalReviewMember;
const review = (
  m: Partial<RenewalReviewMember>,
  renewalOn = "2027-03-01",
  jurisdiction = "US",
) =>
  reviewRenewal(rules, {
    jurisdiction,
    renewalOn,
    members: [{ ...ended, ...m }],
  }).members[0].checks;
const find = (checks: ReturnType<typeof review>, check: string) =>
  checks.find((c) => c.check === check)!;

test("the 30 day period and the 5 day receipt presumption come from the rule records", () => {
  const value = (id: string) => {
    const r = rules.resolve(`${ID}.${id}`, {
      jurisdiction: "US",
      rulesInForceOn: "2027-01-01",
    }).rule;
    assert.equal(r.source.tier, 0);
    return r.value;
  };
  assert.equal(value("response_days"), 30);
  assert.equal(value("receipt_days"), 5);
});

test("data check: a notice passes only when all reliable data was checked first", () => {
  const pass = find(review({}), "noncompliance_data_check");
  assert.equal(pass.status, "consistent");
  assert.match(pass.rules![0].citation, /435\.557\(c\)\(1\)\(i\)\(A\)/);
  assert.equal(
    find(review({ allReliableDataChecked: false }), "noncompliance_data_check")
      .status,
    "discrepancy",
  );
  assert.equal(
    find(
      review({ allReliableDataChecked: undefined }),
      "noncompliance_data_check",
    ).status,
    "not_verified",
  );
});

test("response period: 30 days from receipt, with receipt 5 days after the notice date", () => {
  const due = (day: string) =>
    find(
      review({ noncomplianceResponseDueOn: day }),
      "noncompliance_response_period",
    ).status;
  assert.equal(due("2027-04-04"), "consistent");
  assert.equal(due("2027-04-03"), "discrepancy");
  assert.equal(due("2027-05-01"), "consistent");
  assert.equal(
    find(
      review({ noncomplianceResponseDueOn: undefined }),
      "noncompliance_response_period",
    ).status,
    "not_verified",
  );
});

test("coverage may not end before the 30 days run out", () => {
  const at = (actionOn: string) =>
    find(
      review({ actionOn, noncomplianceResponseDueOn: "2027-04-05" }),
      "noncompliance_response_period",
    ).status;
  assert.equal(at("2027-03-10"), "discrepancy");
  assert.equal(at("2027-04-05"), "discrepancy");
  assert.equal(at("2027-04-06"), "consistent");
  assert.equal(
    find(review({ actionOn: undefined }), "noncompliance_response_period")
      .status,
    "not_verified",
  );
});

test("other bases: ending coverage for noncompliance needs all other bases considered", () => {
  assert.equal(
    find(review({}), "noncompliance_other_bases").status,
    "consistent",
  );
  const missed = find(
    review({ otherBasesConsidered: false }),
    "noncompliance_other_bases",
  );
  assert.equal(missed.status, "discrepancy");
  assert.match(missed.rules![0].citation, /435\.558\(d\)\(1\)/);
});

test("a notice with no ended coverage checks the data and period but not other bases", () => {
  const checks = review({ action: "pending", endReason: undefined });
  assert.equal(find(checks, "noncompliance_data_check").status, "consistent");
  assert.equal(
    find(checks, "noncompliance_response_period").status,
    "consistent",
  );
  assert.equal(
    find(checks, "noncompliance_other_bases").status,
    "not_applicable",
  );
});

test("no notice and no community engagement ending means the checks do not apply", () => {
  const checks = review({
    action: "pending",
    endReason: undefined,
    noncomplianceNoticeSentOn: undefined,
  });
  for (const check of [
    "noncompliance_data_check",
    "noncompliance_response_period",
    "noncompliance_other_bases",
  ])
    assert.equal(find(checks, check).status, "not_applicable", check);
  assert.equal(
    find(
      review({ noncomplianceNoticeSentOn: undefined }),
      "noncompliance_data_check",
    ).status,
    "not_verified",
  );
});

test("the rules do not apply before the requirement starts, and the coverage page lists them", () => {
  assert.equal(
    find(
      review({ noncomplianceNoticeSentOn: "2026-12-01" }),
      "noncompliance_data_check",
    ).status,
    "not_verified",
  );
  const coverage = renewalPolicyCoverage(rules, "US", "2027-03-01");
  for (const key of ["data_check", "response_period", "other_bases"])
    assert.equal(
      coverage.areas.find((a) => a.key === `${ID}.${key}`)?.records.length,
      1,
      key,
    );
});

test("Z3 confirms every noncompliance answer", async () => {
  const { result, proofs } = await reviewRenewalSolved(
    rules,
    { jurisdiction: "US", renewalOn: "2027-03-01", members: [ended] },
    30_000,
  );
  const checks = result.members[0].checks.filter((c) =>
    c.check.startsWith("noncompliance_"),
  );
  assert.deepEqual(
    checks.map((c) => c.status),
    ["consistent", "consistent", "consistent"],
  );
  assert.ok(proofs.length >= 3);
});

test("the work requirement checks do not apply in a territory", () => {
  for (const territory of ["PR", "GU", "AS", "MP", "VI"])
    for (const check of [
      "noncompliance_data_check",
      "noncompliance_response_period",
      "noncompliance_other_bases",
    ])
      assert.equal(
        find(review({}, "2027-03-01", territory), check).status,
        "not_applicable",
        `${territory} ${check}`,
      );
  assert.equal(
    find(review({}, "2027-03-01", "MD"), "noncompliance_data_check").status,
    "consistent",
  );
});
