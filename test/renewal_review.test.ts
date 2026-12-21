// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks Medicaid and CHIP renewal review behavior under synthetic sets of facts and rules.
 * @module renewal_review.test
 * @remarks
 * Data handled: synthetic member facts, procedural dates and rule fixtures.
 * Access: local tests only.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type {
  RenewalReviewInput,
  RenewalReviewMember,
  RenewalReviewResult,
} from "../contracts/renewal_review.js";
import { reviewRenewal } from "../server/iee/renewal_review.js";
import { ProposedRuleSchema } from "../server/domain/rule_changes.js";
import { RuleSet } from "../server/rules/index.js";
import { lintAll } from "../server/rules/lint.js";
import type { RuleRecord } from "../server/rules/types.js";
import { readJurisdictionFile } from "../server/rules/jurisdictions.js";
import { createTestActor } from "./actor_fixture.js";
import { apiEnv } from "./support.js";
import { installRuleFixture } from "./rule_fixture.js";
import {
  allKidsReviewProposals,
  renewalProposals,
} from "./support/renewal_review.js";

const path = "/api/iee/renewal-review";
const medicaid = {
  program: "medicaid",
  medicaidBasis: "magi",
  group: "children",
  action: "renewed_ex_parte",
  reliableDataChecked: true,
  canRenewFromData: true,
  householdSize: 2,
  monthlyIncomeDollars: 2633,
  agencyIncomeMet: true,
} satisfies RenewalReviewMember;
const chip = {
  program: "chip",
  chipReviewPath: "program_specific",
  group: "children",
  action: "coverage_ended",
  endReason: "missing_information",
  reliableDataChecked: true,
  canRenewFromData: false,
  householdSize: 2,
  agencyIncomeMet: true,
  formSentOn: "2026-02-01",
  formDueOn: "2026-03-03",
  formPrepopulated: true,
  noticeSentOn: "2026-03-05",
  actionOn: "2026-03-20",
  noticeBasis: true,
  noticeRights: true,
  reviewStatus: "pending",
  reviewRequestedOn: "2026-03-19",
  continuationOffered: false,
} satisfies RenewalReviewMember;
const input: RenewalReviewInput = {
  jurisdiction: "AL",
  renewalOn: "2026-02-01",
  members: [medicaid, chip],
};
const resultFor = (
  review: RenewalReviewResult,
  member: number,
  check: string,
) => review.members[member].checks.find((c) => c.check === check)!;

test("Alabama ALL Kids reviews use the state-plan process and each stage’s own deadline", () => {
  for (const record of allKidsReviewProposals)
    assert.equal(ProposedRuleSchema.safeParse(record).success, true, record.id);
  const rules = new RuleSet([...renewalProposals, ...allKidsReviewProposals]);
  assert.deepEqual(lintAll(rules), []);
  const verify = (m: RenewalReviewMember, jurisdiction = "AL") =>
    reviewRenewal(rules, { ...input, jurisdiction, members: [m] });
  const request = (
    overrides: Partial<RenewalReviewMember>,
    jurisdiction = "AL",
  ) =>
    resultFor(
      verify({ ...chip, ...overrides }, jurisdiction),
      0,
      "chip_review_request",
    );
  for (const [stage, prior, deadline, late] of [
    ["informal", "2026-02-01", "2026-04-02", "2026-04-03"],
    ["administrative", "2026-03-10", "2026-03-20", "2026-03-21"],
    ["formal", "2026-04-10", "2026-04-20", "2026-04-21"],
  ] as const) {
    const evidence = {
      chipReviewStage: stage,
      priorDecisionOn: prior,
      chipReviewRequestedInWriting: stage === "informal" ? undefined : true,
      reviewRequestedOn: deadline,
    };
    const expected = request(evidence);
    assert.equal(expected.status, "consistent", stage);
    assert.equal(
      expected.rules?.[0].id,
      `chip.qc.renewal.review_request.${stage}`,
    );
    assert.match(expected.rules?.[0].citation ?? "", /AL-25-0033-NPP/);
    assert.equal(
      request({ ...evidence, reviewRequestedOn: late }).status,
      "discrepancy",
    );
    assert.equal(
      request({ ...evidence, reviewRequestedOn: "2026-01-31" }).status,
      "discrepancy",
    );
    assert.equal(
      request({ ...evidence, priorDecisionOn: undefined }).status,
      "not_verified",
    );
    assert.equal(request(evidence, "GA").status, "not_verified");
    if (stage !== "informal") {
      assert.equal(
        request({ ...evidence, chipReviewRequestedInWriting: undefined })
          .status,
        "not_verified",
      );
      assert.equal(
        request({ ...evidence, chipReviewRequestedInWriting: false }).status,
        "discrepancy",
      );
    }
  }
  const wrong = verify({ ...chip, chipReviewPath: "statewide_standard" });
  assert.equal(resultFor(wrong, 0, "chip_review_path").status, "discrepancy");
  for (const c of ["notice", "continuation", "chip_review_request"])
    assert.equal(resultFor(wrong, 0, c).status, "not_verified");
  assert.equal(
    resultFor(
      verify({ ...chip, noticeSentOn: "2025-06-02" }),
      0,
      "chip_review_path",
    ).status,
    "not_verified",
  );
  assert.ok(
    !verify(medicaid).members[0].checks.some(
      (c) => c.check === "chip_review_request",
    ),
  );
});

test("a superseding request rule takes effect on the request date without rewriting the earlier edition", () => {
  const old = allKidsReviewProposals.find(
    (r) => r.id === "chip.qc.renewal.review_request.informal",
  )!;
  const historical = {
    ...old,
    effective: { ...old.effective, to: "2026-03-31" },
  };
  // Simulate a revised rule to check version selection, not a change in law.
  const successor: RuleRecord = {
    ...old,
    effective: { from: "2026-04-01" },
    inputs: ["fact:days_since_prior_decision"],
    expr: { op: "le", args: [{ fact: "days_since_prior_decision" }, 30] },
    source: { ...old.source, verifiedAt: "2026-03-29" },
  };
  const rules = new RuleSet([
    ...allKidsReviewProposals.filter((r) => r !== old),
    historical,
    successor,
  ]);
  assert.deepEqual(lintAll(rules), []);
  const request = (reviewRequestedOn: string) =>
    resultFor(
      reviewRenewal(rules, {
        ...input,
        members: [
          {
            ...chip,
            chipReviewStage: "informal",
            reviewRequestedOn,
            priorDecisionOn: "2026-02-20",
          },
        ],
      }),
      0,
      "chip_review_request",
    );
  assert.equal(request("2026-03-31").status, "consistent");
  assert.equal(request("2026-03-31").rules?.[0].effectiveTo, "2026-03-31");
  assert.equal(request("2026-04-01").status, "discrepancy");
  assert.equal(request("2026-04-01").rules?.[0].effectiveFrom, "2026-04-01");
  assert.equal(request("2026-04-01").rules?.[0].sourceVerifiedOn, "2026-03-29");
});

test("the Alabama cutoff is exact for all eight published household sizes and never borrowed for another group, date, or state", () => {
  const rules = new RuleSet(renewalProposals);
  const boundary = (
    member: RenewalReviewMember,
    jurisdiction = "AL",
    renewalOn = "2026-02-01",
  ) =>
    resultFor(
      reviewRenewal(rules, { jurisdiction, renewalOn, members: [member] }),
      0,
      "income",
    );
  const lower = [1942, 2633, 3324, 4015, 4707, 5398, 6089, 6780];
  const upper = [4217, 5717, 7218, 8718, 10218, 11719, 13219, 14720];
  for (const [i, n] of lower.entries()) {
    const householdSize = i + 1;
    for (const [base, value, expected] of [
      [medicaid, n, true],
      [medicaid, n + 1, false],
      [chip, n, false],
      [chip, n + 1, true],
      [chip, upper[i], true],
      [chip, upper[i] + 1, false],
    ] as const) {
      const actual = boundary({
        ...base,
        householdSize,
        monthlyIncomeDollars: value,
        agencyIncomeMet: true,
      });
      assert.equal(
        actual.incomeCriterionMet,
        expected,
        `${base.program} size ${householdSize} income ${value}`,
      );
      assert.equal(actual.status, expected ? "consistent" : "discrepancy");
      assert.ok(
        actual.rules?.every(
          (r) => r.jurisdiction === "AL" && r.effectiveFrom === "2026-02-01",
        ),
      );
    }
  }
  for (const [m, jurisdiction, on] of [
    [medicaid, "AL", "2026-01-31"],
    [medicaid, "AL", "2027-01-01"],
    [medicaid, "MN", "2026-02-01"],
    [{ ...medicaid, group: "pregnancy" }, "AL", "2026-02-01"],
    [{ ...medicaid, medicaidBasis: "non_magi" }, "AL", "2026-02-01"],
    [{ ...medicaid, householdSize: 9 }, "AL", "2026-02-01"],
  ] as const) {
    assert.equal(boundary(m, jurisdiction, on).status, "not_verified");
  }
  const blankFinding = boundary({ ...medicaid, agencyIncomeMet: undefined });
  assert.equal(blankFinding.status, "not_verified");
  assert.equal(blankFinding.incomeCriterionMet, true);
});

test("a rule below tier 0 still runs, and the result names its tier and approver", () => {
  const approver = "Test Approver, approved 2026-01-01";
  const rules = new RuleSet(
    renewalProposals.map((r) => ({
      ...r,
      source: { ...r.source, tier: 2 as const, verifiedBy: approver },
    })),
  );
  const actual = resultFor(
    reviewRenewal(rules, {
      jurisdiction: "AL",
      renewalOn: "2026-02-01",
      members: [medicaid],
    }),
    0,
    "income",
  );
  assert.equal(actual.status, "consistent");
  assert.ok(actual.rules?.length);
  assert.ok(
    actual.rules?.every(
      (r) => r.sourceTier === 2 && r.sourceApprovedBy === approver,
    ),
  );
});

test("each program follows its own notice and challenge path, with evidence scoped to the person", () => {
  const rules = new RuleSet(renewalProposals);
  const ended = {
    ...medicaid,
    action: "coverage_ended",
    endReason: "missing_information",
    reliableDataChecked: true,
    canRenewFromData: true,
    formSentOn: "2026-02-01",
    formDueOn: "2026-03-02",
    formPrepopulated: true,
    noticeSentOn: "2026-02-20",
    actionOn: "2026-03-02",
    noticeBasis: true,
    noticeRights: true,
    noticeAuthority: true,
    noticeContinuation: true,
    noticeException: false,
    reviewStatus: "pending",
    reviewRequestedOn: "2026-03-01",
    continuationException: false,
    coverageContinued: false,
  } satisfies RenewalReviewMember;
  const result = reviewRenewal(rules, {
    ...input,
    members: [
      ended,
      chip,
      { ...chip, noticeSentOn: "2026-03-19", continuationOffered: true },
      { ...ended, reviewRequestedOn: "2026-03-02" },
      { ...ended, noticeException: true },
      { ...ended, noticeSentOn: "2026-03-03" },
      {
        ...ended,
        reliableDataChecked: undefined,
        formSentOn: undefined,
        reviewStatus: undefined,
      },
    ],
  });
  const status = (i: number, name: string) => resultFor(result, i, name).status;
  assert.equal(status(0, "ex_parte"), "discrepancy");
  assert.equal(status(0, "renewal_form"), "discrepancy");
  assert.equal(status(0, "notice"), "consistent");
  assert.equal(status(0, "continuation"), "discrepancy");
  assert.match(
    resultFor(result, 0, "continuation").rules![0].citation,
    /431\.230/,
  );
  assert.equal(status(1, "income"), "not_verified");
  assert.equal(status(1, "renewal_form"), "consistent");
  assert.equal(status(1, "continuation"), "discrepancy");
  assert.match(
    resultFor(result, 1, "continuation").rules![0].citation,
    /457\.1170/,
  );
  assert.equal(
    status(2, "notice"),
    "consistent",
    "do not apply the Medicaid 10-day clock to CHIP",
  );
  assert.equal(status(2, "continuation"), "consistent");
  assert.equal(
    status(3, "continuation"),
    "not_verified",
    "same-day hearing request requires separate review",
  );
  assert.equal(
    status(4, "notice"),
    "not_verified",
    "standard notice exception sent for human review",
  );
  assert.equal(
    status(5, "notice"),
    "discrepancy",
    "notice after action remains a real discrepancy",
  );
  assert.equal(status(6, "ex_parte"), "not_verified");
  assert.equal(status(6, "renewal_form"), "not_verified");
  assert.equal(status(6, "continuation"), "not_verified");
});

test("signed-in review uses source-linked Medicaid and CHIP rules without keeping case evidence", async (t) => {
  const e = await apiEnv((cfg) => {
    cfg.brand.jurisdictionId = "AL";
  });
  await installRuleFixture(
    e,
    [...renewalProposals, ...allKidsReviewProposals],
    readJurisdictionFile().map((jurisdiction) => jurisdiction.id),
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
  assert.equal((await e.call({}, "POST", path, input)).status, 401);
  const director = await directorActor.signIn();
  const reviewer = await reviewerActor.signIn();
  assert.equal((await e.call(reviewer, "POST", path, input)).status, 403);
  assert.equal(
    (await e.call({ ...director, csrf: undefined }, "POST", path, input))
      .status,
    403,
  );
  const check = () => e.call(director, "POST", path, input);
  const stored = await e.db.query<{
    id: string;
    record: RuleRecord;
  }>(
    "SELECT id, record FROM rule_records WHERE id LIKE '%.qc.renewal.%' AND jurisdiction = 'AL' ORDER BY id",
  );
  assert.equal(stored.rows.length, 8);
  for (const { id, record } of stored.rows) {
    const proposal = [...renewalProposals, ...allKidsReviewProposals].find(
      (r) => r.id === id,
    )!;
    assert.deepEqual(record.effective, proposal.effective);
    assert.deepEqual(record.expr, proposal.expr);
    assert.deepEqual(record.value, proposal.value);
    assert.deepEqual(record.source, proposal.source);
    assert.equal(record.status, "active");
  }
  const first = await check();
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.equal(
    resultFor(first.json as RenewalReviewResult, 0, "income").status,
    "consistent",
  );
  assert.equal(
    resultFor(first.json as RenewalReviewResult, 1, "income").status,
    "not_verified",
  );
  assert.equal(
    resultFor(first.json as RenewalReviewResult, 1, "chip_review_path").status,
    "consistent",
  );
  const reviewed = await check();
  assert.equal(reviewed.status, 200, JSON.stringify(reviewed.json));
  const result = reviewed.json as RenewalReviewResult;
  assert.equal(resultFor(result, 0, "income").status, "consistent");
  assert.equal(resultFor(result, 1, "income").status, "not_verified");
  assert.equal(resultFor(result, 1, "continuation").status, "discrepancy");
  assert.equal(resultFor(result, 1, "chip_review_path").status, "consistent");
  assert.equal(
    (
      await e.call(director, "POST", path, {
        ...input,
        renewalOn: "2026-02-31",
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await e.call(director, "POST", path, {
        ...input,
        members: [{ ...medicaid, name: "synthetic-name" }],
      })
    ).status,
    422,
  );
  const options = await e.call(director, "GET", `${path}/jurisdictions`);
  assert.equal(options.status, 200);
  const jurisdictions = options.json as { id: string }[];
  assert.deepEqual(
    jurisdictions.map((jurisdiction) => jurisdiction.id).sort(),
    readJurisdictionFile()
      .map((jurisdiction) => jurisdiction.id)
      .sort(),
  );
  for (const id of ["AS", "GU", "MP", "PR", "VI", "DC", "MN", "AL"]) {
    assert.ok(
      jurisdictions.some((r) => r.id === id),
      id,
    );
  }
  const ledger = await e.db.query<{ detail: Record<string, unknown> }>(
    "SELECT detail::jsonb AS detail FROM audit_log WHERE action = 'iee.renewal_review' AND outcome = 'success'",
  );
  assert.deepEqual(
    ledger.rows.map((r) => r.detail),
    [
      { memberCount: 2, solverChecks: 7 },
      { memberCount: 2, solverChecks: 7 },
    ],
  );
});
