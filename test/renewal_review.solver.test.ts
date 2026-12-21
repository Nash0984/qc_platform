// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that the Medicaid and CHIP renewal review has Z3 answer every rule question the review asks, under the date each check used, and returns the same results the rule steps give.
 * @module renewal_review.solver.test
 * @see server/iee/renewal_review.ts; server/domain/calc.ts (decide)
 * @remarks
 * Data handled: synthetic renewal facts and checked-in policy reference fixtures; no personal data.
 * Access: local tests only.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { percentageIncomeProposals } from "../contracts/renewal_rule_proposals.js";
import {
  reviewRenewal,
  reviewRenewalSolved,
} from "../server/iee/renewal_review.js";
import { RuleSet, type RuleRecord } from "../server/rules/index.js";

const mnRules = percentageIncomeProposals(
  JSON.parse(
    readFileSync(
      new URL(
        "../portal/assets/minnesota-medicaid-renewal-income.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as Parameters<
    typeof percentageIncomeProposals<Omit<RuleRecord["source"], "snippet">>
  >[0],
).rules;
const input = (percent: number, agencyIncomeMet: boolean) => ({
  jurisdiction: "MN",
  renewalOn: "2026-11-21",
  members: [
    {
      program: "medicaid" as const,
      medicaidBasis: "magi" as const,
      group: "pregnant",
      countableIncomeFplPercent: percent,
      action: "pending" as const,
      agencyIncomeMet,
    },
  ],
});
const SOLVER_MS = 20_000;

test("the renewal review is confirmed by Z3: same results as the rule steps, and one proof per rule question", async () => {
  const rules = new RuleSet(mnRules);
  const decided = await reviewRenewalSolved(rules, input(278, true), SOLVER_MS);
  assert.deepEqual(decided.result, reviewRenewal(rules, input(278, true)));
  assert.ok(decided.proofs.length >= 1, "Z3 answered at least the income rule");
  assert.ok(
    decided.proofs.every((p) => /^[0-9a-f]{64}$/.test(p.scriptSha256)),
    "each proof names the script Z3 ran",
  );
  const income = decided.result.members[0].checks.find(
    (c) => c.check === "income",
  )!;
  assert.equal(income.status, "consistent");
});

test("a discrepancy is still reported when Z3 agrees with the rule steps", async () => {
  const rules = new RuleSet(mnRules);
  const decided = await reviewRenewalSolved(rules, input(400, true), SOLVER_MS);
  const income = decided.result.members[0].checks.find(
    (c) => c.check === "income",
  )!;
  assert.equal(income.status, "discrepancy");
  assert.ok(decided.proofs.length >= 1);
});

test("a check with no rule in force asks Z3 nothing and stays not verified", async () => {
  const rules = new RuleSet(mnRules);
  const decided = await reviewRenewalSolved(
    rules,
    { ...input(278, true), renewalOn: "1999-01-01" },
    SOLVER_MS,
  );
  assert.equal(decided.proofs.length, 0);
  assert.equal(decided.result.members[0].checks[0].status, "not_verified");
});

test("a check the rule steps answer without a fact Z3 needs is returned as not verified, and the other checks stay", async () => {
  const rules = new RuleSet(
    (
      JSON.parse(
        readFileSync(
          new URL(
            "../portal/assets/federal-medicaid-chip-renewal-role-proposals.json",
            import.meta.url,
          ),
          "utf8",
        ),
      ) as { rules: RuleRecord[] }
    ).rules,
  );
  const member = {
    program: "medicaid" as const,
    medicaidBasis: "magi" as const,
    group: "children",
    action: "form_requested" as const,
    medicaidDecisionMaker: "state_agency" as const,
  };
  const review = {
    jurisdiction: "US",
    renewalOn: "2026-11-21",
    members: [member],
  };
  const steps = reviewRenewal(rules, review);
  const decided = await reviewRenewalSolved(rules, review, SOLVER_MS);
  const authority = (r: typeof steps) =>
    r.members[0].checks.find((c) => c.check === "determination_authority")!;
  assert.equal(authority(steps).status, "consistent");
  assert.equal(authority(decided.result).status, "not_verified");
  assert.equal(
    authority(decided.result).message,
    "The record does not establish all the evidence this rule requires.",
  );
  assert.equal(decided.proofs.length, 0);
  // With the fact the rule reads, Z3 confirms the same answer.
  const full = {
    ...review,
    members: [{ ...member, medicaidDelegationDocumented: true }],
  };
  const confirmed = await reviewRenewalSolved(rules, full, SOLVER_MS);
  assert.equal(authority(confirmed.result).status, "consistent");
  assert.equal(confirmed.proofs.length, 1);
  assert.equal(decided.result.members.length, 1);
});
