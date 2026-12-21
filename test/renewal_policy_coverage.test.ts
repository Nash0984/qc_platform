// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests renewal policy coverage and the treatment of cited evidence and rule proposals.
 * @module renewal_policy_coverage.test
 * @remarks
 * Data handled: synthetic rule records and checked-in policy reference fixtures.
 * Access: local tests only.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type {
  RenewalPolicyCoverage,
  RenewalReviewResult,
} from "../contracts/renewal_review.js";
import { percentageIncomeProposals } from "../contracts/renewal_rule_proposals.js";
import { ProposedRuleSchema } from "../server/domain/rule_changes.js";
import { renewalPolicyCoverage } from "../server/iee/renewal_policy_coverage.js";
import { reviewRenewal } from "../server/iee/renewal_review.js";
import {
  JurisdictionTree,
  deliveredJurisdictions,
} from "../server/rules/jurisdictions.js";
import { lintAll } from "../server/rules/lint.js";
import { RuleSet, type RuleRecord } from "../server/rules/index.js";
import { createTestActor } from "./actor_fixture.js";
import { apiEnv } from "./support.js";
import { installRuleFixture } from "./rule_fixture.js";
import { renewalProposals } from "./support/renewal_review.js";

const cms = JSON.parse(
  readFileSync(
    new URL(
      "../portal/assets/cms-medicaid-chip-jurisdiction-evidence.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as {
  profiles: Record<string, string>;
  rules: RuleRecord[];
};
const readPercentageRules = (asset: string) =>
  percentageIncomeProposals(
    JSON.parse(
      readFileSync(
        new URL(`../portal/assets/${asset}.json`, import.meta.url),
        "utf8",
      ),
    ) as Parameters<
      typeof percentageIncomeProposals<Omit<RuleRecord["source"], "snippet">>
    >[0],
  ).rules;
const mnRecords = readPercentageRules("minnesota-medicaid-renewal-income");
const gaPeachCare = readPercentageRules("georgia-peachcare-renewal-income");
const mnFcep = readPercentageRules("minnesota-chip-fcep-renewal-income");
const readRules = (asset: string): RuleRecord[] =>
  (
    JSON.parse(
      readFileSync(
        new URL(`../portal/assets/${asset}.json`, import.meta.url),
        "utf8",
      ),
    ) as { rules: RuleRecord[] }
  ).rules;
const federalRoles = readRules("federal-medicaid-chip-renewal-role-proposals");
const mnRoles = readRules("minnesota-medicaid-renewal-role-proposals");
const on = "2026-11-20";
const scope = (jurisdiction: string, rulesInForceOn = on) => ({
  jurisdiction,
  rulesInForceOn,
});
const testCase = (
  jurisdiction: string,
  on: string,
  group: string,
  percent?: number,
) => ({
  jurisdiction,
  renewalOn: on,
  members: [
    {
      program: "medicaid" as const,
      medicaidBasis: "magi" as const,
      group,
      countableIncomeFplPercent: percent,
      action: "pending" as const,
      agencyIncomeMet: true,
    },
  ],
});
const income = (result: RenewalReviewResult) =>
  result.members[0].checks.find((c) => c.check === "income")!;

const chipCase = (
  jurisdiction: string,
  date: string,
  group: string,
  percent?: number,
) => ({
  jurisdiction,
  renewalOn: date,
  members: [
    {
      program: "chip" as const,
      group,
      countableIncomeFplPercent: percent,
      action: "pending" as const,
      agencyIncomeMet: true,
    },
  ],
});

test("PeachCare and Minnesota pregnancy-related CHIP use their own dated ceilings, not Medicaid cutoffs", () => {
  for (const record of [...gaPeachCare, ...mnFcep]) {
    assert.equal(ProposedRuleSchema.safeParse(record).success, true);
  }
  const rules = new RuleSet([...mnRecords, ...gaPeachCare, ...mnFcep]);
  assert.deepEqual(lintAll(rules), []);
  for (const [jurisdiction, group, percent] of [
    ["GA", "peachcare_children", 247],
    ["MN", "fcep", 278],
  ] as const) {
    const check = (date: string, value?: number) =>
      income(reviewRenewal(rules, chipCase(jurisdiction, date, group, value)));
    assert.equal(check("2026-11-21", percent).status, "consistent");
    assert.equal(check("2026-12-31", percent + 0.01).status, "discrepancy");
    assert.equal(check("2027-01-01", percent).status, "not_verified");
    assert.equal(check("2026-11-20", percent).status, "not_verified");
    assert.equal(check("2026-11-21").status, "not_verified");
    assert.equal(
      income(
        reviewRenewal(
          rules,
          testCase(jurisdiction, "2026-11-21", group, percent),
        ),
      ).status,
      "not_verified",
    );
    assert.equal(
      income(reviewRenewal(rules, chipCase("AL", "2026-11-21", group, percent)))
        .status,
      "not_verified",
    );
    assert.ok(check("2026-11-21", percent).rules?.[0].citation);
  }
  const how = renewalPolicyCoverage(rules, "MN", "2026-11-21");
  assert.deepEqual(
    how.areas
      .find((a) => a.key === "chip.qc.renewal.income.")
      ?.records.map((r) => r[0].id),
    ["chip.qc.renewal.income.fcep"],
  );
  assert.equal(
    income(reviewRenewal(rules, testCase("MN", "2026-11-21", "pregnant", 278)))
      .status,
    "consistent",
  );
});

test("every state, district and territory gets the same coverage grid without treating historical data as law", () => {
  const tree = deliveredJurisdictions();
  const jurisdictions = tree
    .all()
    .filter((j) => ["state", "federal district", "territory"].includes(j.type));
  assert.equal(jurisdictions.length, 56);
  assert.deepEqual(
    Object.keys(cms.profiles).sort(),
    jurisdictions.map((j) => j.id).sort(),
  );
  assert.deepEqual(
    cms.rules.map((r) => r.jurisdiction).sort(),
    jurisdictions
      .filter((j) => j.type !== "territory")
      .map((j) => j.id)
      .sort(),
  );
  assert.ok(
    Object.values(cms.profiles).every(
      (url) => new URL(url).origin === "https://www.medicaid.gov",
    ),
  );
  const rules = new RuleSet([...cms.rules, ...renewalProposals]);
  assert.deepEqual(lintAll(rules), []);
  const federalAreas = renewalPolicyCoverage(rules, "US", on).areas.map(
    (a) => a.key,
  );
  for (const j of jurisdictions) {
    const result = renewalPolicyCoverage(rules, j.id, on);
    assert.deepEqual(
      result.areas.map((a) => a.key),
      federalAreas,
      j.id,
    );
    assert.deepEqual(
      result.chain.map((x) => x.id),
      [j.id, "US"],
    );
    assert.equal(result.areas[0].records.length, j.id === "AL" ? 1 : 0);
  }
  for (const record of cms.rules) {
    assert.equal(record.status, "draft");
    assert.deepEqual(record.effective, {
      from: "2023-12-01",
      to: "2023-12-01",
    });
    assert.equal(Object.keys(record.value as object).length, 8);
    assert.throws(
      () => rules.resolve(record.id, scope(record.jurisdiction, "2023-12-01")),
      { code: "no_rule" },
    );
  }
  const california = cms.rules.find((r) => r.jurisdiction === "CA")!
    .value as Record<string, string>;
  const minnesota = cms.rules.find((r) => r.jurisdiction === "MN")!
    .value as Record<string, string>;
  assert.equal(california.separate_chip_children, "See note [6]");
  assert.equal(minnesota.medicaid_adult_expansion, "200% [11]");
});

test("Minnesota income uses the right coverage group, date, and verified percentage, including allowable local inheritance", () => {
  const tree = new JurisdictionTree([
    ...deliveredJurisdictions().all(),
    {
      id: "MN_TEST_LOCAL",
      name: "Minnesota synthetic locality",
      type: "county",
      parents: ["MN"],
    },
    {
      id: "TEST_CROSS_BORDER",
      name: "Synthetic cross-border authority",
      type: "tribal",
      parents: ["MN", "AL"],
    },
  ]);
  const rules = new RuleSet(mnRecords, tree);
  assert.deepEqual(lintAll(rules), []);
  for (const [group, percent] of [
    ["infants_under_2", 283],
    ["children_2_to_18", 275],
    ["pregnant", 278],
    ["young_adults_19_to_20", 133],
    ["parent_caretaker", 133],
    ["adult_without_children", 133],
  ] as const) {
    assert.equal(
      income(reviewRenewal(rules, testCase("MN", "2026-07-01", group, percent)))
        .status,
      "consistent",
    );
    assert.equal(
      income(
        reviewRenewal(
          rules,
          testCase("MN", "2027-06-30", group, percent + 0.01),
        ),
      ).status,
      "discrepancy",
    );
  }
  for (const [jurisdiction, date, percent] of [
    ["MN", "2026-06-30", 275],
    ["MN", "2027-07-01", 275],
    ["MN", on, undefined],
    ["AL", on, 275],
    ["TEST_CROSS_BORDER", on, 275],
  ] as const) {
    assert.equal(
      income(
        reviewRenewal(
          rules,
          testCase(jurisdiction, date, "children_2_to_18", percent),
        ),
      ).status,
      "not_verified",
    );
  }
  const local = income(
    reviewRenewal(
      rules,
      testCase("MN_TEST_LOCAL", on, "children_2_to_18", 275),
    ),
  );
  assert.equal(local.status, "consistent");
  assert.equal(local.rules?.[0].jurisdiction, "MN");
});

test("a coded local option retains the federal baseline and cannot override with a mere restatement", () => {
  const baseline = renewalProposals.find(
    (r) => r.id === "chip.qc.renewal.notice",
  )!;
  const override: RuleRecord = {
    ...baseline,
    jurisdiction: "NYC",
    title: "Synthetic local notice option",
    authority: "option",
  };
  const rules = new RuleSet([baseline, override]);
  const area = renewalPolicyCoverage(rules, "NYC", on).areas.find(
    (x) => x.key === baseline.id,
  )!;
  assert.deepEqual(
    area.records[0].map((r) => r.jurisdiction),
    ["NYC", "US"],
  );
  assert.equal(area.records[0][0].authority, "option");
  const improper = { ...override, authority: "federal_restatement" as const };
  assert.notEqual(lintAll(new RuleSet([baseline, improper])).length, 0);
});

test("federal delegation and impartial review coexist with state-specific local referral duties", () => {
  const tree = new JurisdictionTree([
    ...deliveredJurisdictions().all(),
    {
      id: "MN_TEST_LOCAL",
      name: "Minnesota synthetic locality",
      type: "county",
      parents: ["MN"],
    },
  ]);
  const rules = new RuleSet(
    [...federalRoles, ...mnRoles, ...renewalProposals],
    tree,
  );
  assert.deepEqual(lintAll(rules), []);
  const member = {
    ...testCase("MN_TEST_LOCAL", on, "children_2_to_18").members[0],
    action: "coverage_ended" as const,
    medicaidDecisionMaker: "delegated_agency" as const,
    medicaidDelegationDocumented: false,
    appealFiledWithServicingAgency: true,
    appealForwardedToHearingOffice: true,
    reviewStatus: "decided" as const,
    reviewRequestedOn: on,
    reviewDecisionOn: on,
    reviewerIndependent: false,
  };
  const chip = {
    program: "chip" as const,
    group: "children",
    action: "coverage_ended" as const,
    reviewStatus: "decided" as const,
    reviewDecisionOn: on,
    reviewerIndependent: false,
    noticeSentOn: on,
    actionOn: on,
    noticeBasis: true,
    noticeRights: true,
  };
  const result = reviewRenewal(rules, {
    jurisdiction: "MN_TEST_LOCAL",
    renewalOn: on,
    members: [
      member,
      {
        ...member,
        medicaidDelegationDocumented: undefined,
        appealForwardedToHearingOffice: undefined,
      },
      {
        ...member,
        medicaidDecisionMaker: "state_agency",
        medicaidDelegationDocumented: undefined,
        appealForwardedToHearingOffice: false,
      },
      { ...chip, chipReviewPath: "program_specific" },
      { ...chip, chipReviewPath: "statewide_standard" },
      chip,
    ],
  });
  const check = (i: number, key: string) =>
    result.members[i].checks.find((c) => c.check === key)!;
  assert.equal(check(0, "determination_authority").status, "discrepancy");
  assert.equal(check(0, "review_independence").status, "discrepancy");
  assert.equal(check(0, "review_independence").rules?.[0].jurisdiction, "US");
  assert.equal(check(0, "appeal_referral").status, "consistent");
  assert.equal(check(0, "appeal_referral").rules?.[0].jurisdiction, "MN");
  assert.equal(check(1, "determination_authority").status, "not_verified");
  assert.equal(check(1, "appeal_referral").status, "not_verified");
  assert.equal(check(2, "determination_authority").status, "consistent");
  assert.equal(check(2, "appeal_referral").status, "discrepancy");
  assert.equal(check(3, "review_independence").status, "discrepancy");
  assert.equal(check(4, "review_independence").status, "not_verified");
  assert.equal(check(4, "notice").status, "not_verified");
  assert.equal(check(5, "notice").status, "not_verified");
  assert.equal(check(5, "review_independence").status, "not_verified");
  const nonMinnesota = reviewRenewal(rules, {
    jurisdiction: "AL",
    renewalOn: on,
    members: [member],
  });
  assert.equal(
    nonMinnesota.members[0].checks.find((c) => c.check === "appeal_referral")
      ?.status,
    "not_verified",
  );
});

test("source-linked Medicaid and CHIP rules run from the shared dated database", async (t) => {
  const e = await apiEnv((cfg) => {
    cfg.brand.jurisdictionId = "MN";
  });
  await installRuleFixture(
    e,
    [
      ...federalRoles,
      ...mnRoles,
      ...renewalProposals,
      ...mnRecords,
      ...gaPeachCare,
      ...mnFcep,
    ],
    ["AL", "GA", "MN"],
  );
  const directorActor = await createTestActor(e, {
    name: "Test QC Director",
    roles: ["qc_director"],
  });
  const reviewerActor = await createTestActor(e, {
    name: "Test QC Reviewer",
    roles: ["qc_reviewer"],
  });
  t.after(async () => {
    await e.app.close();
    await e.db.close();
  });
  const director = await directorActor.signIn();
  const reviewer = await reviewerActor.signIn();
  const path = `/api/iee/renewal-review/coverage?jurisdiction=MN&on=${on}`;
  assert.equal((await e.call({}, "GET", path)).status, 401);
  assert.equal((await e.call(reviewer, "GET", path)).status, 403);
  assert.equal(
    (await e.call(director, "GET", path.replace(on, "2026-02-31"))).status,
    422,
  );
  const magiCoverage = async () => {
    const res = await e.call(director, "GET", path);
    assert.equal(res.status, 200);
    return (res.json as RenewalPolicyCoverage).areas[0].records;
  };
  assert.equal((await magiCoverage()).length, 6);
  const fcepPath = "/api/iee/renewal-review";
  const beforeFcep = await e.call(
    director,
    "POST",
    fcepPath,
    chipCase("MN", "2026-11-20", "fcep", 278),
  );
  assert.equal(beforeFcep.status, 200);
  assert.equal(
    income(beforeFcep.json as RenewalReviewResult).status,
    "not_verified",
  );
  const fcepInput = chipCase("MN", "2026-11-21", "fcep", 278);
  assert.equal(
    income(
      (await e.call(director, "POST", fcepPath, fcepInput))
        .json as RenewalReviewResult,
    ).status,
    "consistent",
  );
  assert.equal(
    income(
      (
        await e.call(
          director,
          "POST",
          fcepPath,
          chipCase("GA", "2026-11-21", "peachcare_children", 247),
        )
      ).json as RenewalReviewResult,
    ).status,
    "consistent",
  );
  const result = await e.call(
    director,
    "POST",
    "/api/iee/renewal-review",
    testCase("MN", on, "children_2_to_18", 275.01),
  );
  assert.equal(result.status, 200);
  assert.equal(
    income(result.json as RenewalReviewResult).status,
    "discrepancy",
  );
});
