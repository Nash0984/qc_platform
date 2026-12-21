// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies captured SNAP source data flows through proposal, approval, case calculation, and replay.
 * @module captured_axiom_case_workflow.test
 * @remarks
 * Data handled: public rule source records and fabricated case facts in an isolated database.
 * Access: actual sign-in and passkey step-up routes; all records are test-only.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { installEligibilityExample } from "./case_eligibility_fixture.js";
import { apiEnv } from "./support.js";
import { jawnarchCapturedAxioms } from "../server/rules/jawnarch_capture.js";

test("a captured SNAP axiom is approved, calculated, archived, and replayed", async () => {
  const e = await apiEnv((cfg) => {
    cfg.brand.jurisdictionId = "IL";
  });
  const scenario = await createCaseEligibilityScenario(e, {
    caseCount: 1,
    sampleMonth: "2026-10",
  });
  const policy = await createTestActor(e, {
    name: "Captured Rule Policy Staff",
    roles: ["policy_staff"],
  });
  const policyJar = await policy.signIn();
  const directorJar = await e.signin(
    scenario.emails.director,
    scenario.password,
  );
  const reviewerJar = await e.signin(
    scenario.emails.reviewerOne,
    scenario.password,
  );

  const source = jawnarchCapturedAxioms().rules.find(
    (rule) => rule.ruleId === "fr_il_snap_bbce_165fpl",
  );
  if (!source?.proposal.available)
    throw new Error("The dated Illinois SNAP source rule must be importable.");
  const capturedRecord = source.proposal.record;
  const proposalResponse = await e.call(
    policyJar,
    "POST",
    "/api/rule-changes",
    {
      record: capturedRecord,
      reason: "Test captured-source proposal and case execution",
    },
  );
  assert.equal(
    proposalResponse.status,
    200,
    JSON.stringify(proposalResponse.json),
  );
  const proposal = proposalResponse.json as {
    id: string;
    proposed: { origin?: unknown };
  };
  const repeated = await e.call(policyJar, "POST", "/api/rule-changes", {
    record: capturedRecord,
    reason: "Confirm repeated source import is not duplicated",
  });
  assert.equal(repeated.status, 409);
  assert.equal((repeated.json as { error: string }).error, "open_proposal");
  const proposedDetail = await e.call(
    directorJar,
    "GET",
    `/api/rule-changes/${proposal.id}`,
  );
  assert.equal(proposedDetail.status, 200);
  assert.deepEqual(
    (proposedDetail.json as { proposed: { origin?: unknown } }).proposed.origin,
    capturedRecord.origin,
  );

  let decision = await e.call(
    directorJar,
    "POST",
    `/api/rule-changes/${proposal.id}/decide`,
    { approve: true, note: "Test the normal approval route" },
  );
  if (
    decision.status === 403 &&
    (decision.json as { error?: string }).error === "step_up_required"
  ) {
    assert.equal(await e.stepUp(scenario.emails.director, directorJar), 200);
    decision = await e.call(
      directorJar,
      "POST",
      `/api/rule-changes/${proposal.id}/decide`,
      { approve: true, note: "Test the normal approval route" },
    );
  }
  assert.equal(decision.status, 200, JSON.stringify(decision.json));
  assert.equal((decision.json as { status: string }).status, "approved");

  const version = await e.call(
    directorJar,
    "GET",
    `/api/rules/${source.proposal.record.id}`,
  );
  assert.equal(version.status, 200);
  const stored = (
    version.json as { versions: { origin?: unknown }[] }
  ).versions.find(
    (item) =>
      (item.origin as { versionSha256?: string } | undefined)?.versionSha256 ===
      capturedRecord.origin?.versionSha256,
  );
  assert.ok(stored, "approved captured rule is reloaded into the rule store");
  assert.deepEqual(stored.origin, capturedRecord.origin);

  const caseId = scenario.caseIds[0];
  await installEligibilityExample(e.db, [{ id: caseId }]);
  const replayPath = `/api/cases/${caseId}/eligibility-replay`;
  const records = await e.call(reviewerJar, "GET", replayPath);
  assert.equal(records.status, 200);
  const recordList = records.json as { version: number };
  const verification = await e.call(
    reviewerJar,
    "POST",
    `/api/cases/${caseId}/eligibility-verification`,
    {
      version: recordList.version,
      evidenceReference: "Fabricated test case facts verified for execution",
    },
  );
  assert.equal(verification.status, 200, JSON.stringify(verification.json));
  const answer = await e.call(reviewerJar, "POST", "/api/policy-chat/ask", {
    question: "Calculate SNAP eligibility for this case",
    intent: "eligibility_advisory",
    caseId,
  });
  assert.equal(answer.status, 200, JSON.stringify(answer.json));
  const exchangeId = (answer.json as { id: string }).id;
  const replay = await e.call(
    reviewerJar,
    "GET",
    `/api/cases/${caseId}/eligibility-replay/${exchangeId}`,
  );
  assert.equal(replay.status, 200, JSON.stringify(replay.json));
  const calculation = (
    replay.json as {
      matched: boolean;
      advice: {
        calculation: {
          result: {
            elig: boolean;
            sourceAxioms: {
              ruleId: string;
              status: string;
              result?: boolean;
              source: { versionSha256: string };
            }[];
          };
          rules: { id: string; origin?: { versionSha256: string } }[];
        };
      };
    }
  ).advice.calculation;
  assert.equal((replay.json as { matched: boolean }).matched, true);
  const check = calculation.result.sourceAxioms.find(
    (item) => item.ruleId === capturedRecord.id,
  );
  assert.ok(check);
  assert.equal(check.status, "verified");
  assert.equal(check.result, true);
  assert.equal(
    check.source.versionSha256,
    capturedRecord.origin?.versionSha256,
  );
  assert.ok(
    calculation.rules.some(
      (rule) =>
        rule.id === capturedRecord.id &&
        rule.origin?.versionSha256 === capturedRecord.origin?.versionSha256,
    ),
    "the exact executed source version is in the replay archive",
  );
  assert.equal(typeof calculation.result.elig, "boolean");
});
