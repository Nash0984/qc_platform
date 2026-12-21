// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises non-SNAP QC rule review through real sign-in, approval, fact verification, and replay.
 * @module program_rule_case_workflow.test
 * @remarks
 * Data handled: fictional case facts, public rules, and isolated staff accounts.
 * Access: test-only application with normal server-created staff sessions.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { apiEnv } from "./support.js";
import { jawnarchCapturedAxioms } from "../server/rules/jawnarch_capture.js";
import { readRuleFiles } from "../server/rules/store.js";
import type { EligibilityAdvice } from "../server/domain/case_eligibility.js";

test("TANF QC executes an approved source axiom without the SNAP worksheet and replays it", async () => {
  const e = await apiEnv((cfg) => {
    cfg.brand.jurisdictionId = "WA";
  });
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 1 });
  const caseId = scenario.caseIds[0];
  const row = (
    await e.db.query<{ data: string }>("SELECT data FROM cases WHERE id=$1", [
      caseId,
    ])
  ).rows[0];
  const data = JSON.parse(row.data) as { face: { program: string } };
  data.face.program = "TANF";
  // Program is supplied by intake in production; this fixture changes only its test case.
  await e.db.query("UPDATE cases SET data=$2 WHERE id=$1", [
    caseId,
    JSON.stringify(data),
  ]);
  const policy = await createTestActor(e, {
    name: "Program Policy Staff",
    roles: ["policy_staff"],
  });
  const policyJar = await policy.signIn();
  const director = await e.signin(scenario.emails.director, scenario.password);
  const reviewer = await e.signin(
    scenario.emails.reviewerOne,
    scenario.password,
  );
  const otherReviewer = await e.signin(
    scenario.emails.reviewerTwo,
    scenario.password,
  );
  const source = jawnarchCapturedAxioms().rules.find(
    (rule) =>
      rule.sourceKey ===
      "governed/ga-wa-co-nj-de-ma-nc-tn-az:fr_wa_tanf_60_month_limit",
  );
  assert.ok(source?.proposal.available);
  const record = source.proposal.record;
  const proposed = await e.call(policyJar, "POST", "/api/rule-changes", {
    record,
    reason: "Exercise a captured TANF rule in its program-specific QC case",
  });
  assert.equal(proposed.status, 200, JSON.stringify(proposed.json));
  const proposalId = (proposed.json as { id: string }).id;
  await e.stepUp(scenario.emails.director, director);
  const approved = await e.call(
    director,
    "POST",
    `/api/rule-changes/${proposalId}/decide`,
    {
      approve: true,
      note: "Exercise the established approval route",
    },
  );
  assert.equal(approved.status, 200, JSON.stringify(approved.json));
  const root = `/api/cases/${caseId}`;
  const initial = await e.call(reviewer, "GET", `${root}/eligibility-replay`);
  assert.equal(initial.status, 200, JSON.stringify(initial.json));
  const initialList = initial.json as {
    supported: boolean;
    usesSnapWorksheet: boolean;
    version: number;
    ruleChecks: { ruleId: string; status: string; missingFacts?: string[] }[];
  };
  assert.equal(initialList.supported, true);
  assert.equal(initialList.usesSnapWorksheet, false);
  assert.deepEqual(
    initialList.ruleChecks.find((check) => check.ruleId === record.id)
      ?.missingFacts,
    ["workFirstCountableMonths"],
  );
  const ruleFacts = {
    workFirstCountableMonths: { value: 60, unit: "countable TANF months" },
  };
  const denied = await e.call(otherReviewer, "PATCH", root, {
    version: initialList.version,
    patch: { ruleFacts },
  });
  assert.equal(denied.status, 403);
  const saved = await e.call(reviewer, "PATCH", root, {
    version: initialList.version,
    patch: { ruleFacts },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  const verified = await e.call(
    reviewer,
    "POST",
    `${root}/eligibility-verification`,
    {
      version: (saved.json as { version: number }).version,
      evidenceReference: "Fabricated countable-month history reviewed",
    },
  );
  assert.equal(verified.status, 200, JSON.stringify(verified.json));
  const checked = await e.call(reviewer, "GET", `${root}/eligibility-replay`);
  assert.equal(checked.status, 200);
  const check = (checked.json as typeof initialList).ruleChecks.find(
    (item) => item.ruleId === record.id,
  );
  assert.equal(check?.status, "verified");
  const answer = await e.call(reviewer, "POST", "/api/policy-chat/ask", {
    question: "Check the TANF rules for this QC review",
    intent: "eligibility_advisory",
    caseId,
  });
  assert.equal(answer.status, 200, JSON.stringify(answer.json));
  const exchangeId = (answer.json as { id: string }).id;
  const replay = await e.call(
    reviewer,
    "GET",
    `${root}/eligibility-replay/${exchangeId}`,
  );
  assert.equal(replay.status, 200, JSON.stringify(replay.json));
  const replayed = replay.json as {
    matched: boolean;
    advice: EligibilityAdvice;
  };
  assert.equal(replayed.matched, true);
  assert.equal(replayed.advice.calculation.kind, "program_rules");
  assert.equal(replayed.advice.calculation.result.allot, undefined);
  assert.equal(replayed.advice.calculation.result.elig, undefined);
  const executed = replayed.advice.calculation.result.sourceAxioms?.find(
    (item) => item.ruleId === record.id,
  );
  assert.equal(executed?.result, true);
  assert.deepEqual(executed?.proof?.rulesUsed, [record.id]);
  assert.equal(executed?.source.versionSha256, record.origin?.versionSha256);
  const version = (checked.json as { version: number }).version;
  const changed = await e.call(reviewer, "PATCH", root, {
    version,
    patch: {
      ruleFacts: {
        workFirstCountableMonths: { value: 61, unit: "countable TANF months" },
      },
    },
  });
  assert.equal(changed.status, 200);
  const unverified = await e.call(
    reviewer,
    "GET",
    `${root}/eligibility-replay`,
  );
  assert.equal(
    (unverified.json as typeof initialList).ruleChecks.find(
      (item) => item.ruleId === record.id,
    )?.status,
    "facts_missing",
  );
  const archived = await e.call(
    reviewer,
    "GET",
    `${root}/eligibility-replay/${exchangeId}`,
  );
  assert.equal((archived.json as { matched: boolean }).matched, true);
  await e.db.query("UPDATE cases SET case_type='Negative' WHERE id=$1", [
    caseId,
  ]);
  const negative = await e.call(reviewer, "GET", `${root}/eligibility-replay`);
  assert.equal(negative.status, 200);
  assert.equal((negative.json as typeof initialList).supported, true);
  assert.equal((negative.json as typeof initialList).usesSnapWorksheet, false);
});

test("an IRS EITC batch reaches a signed-in case replay with the correct tax-year version", async () => {
  const e = await apiEnv();
  try {
    const scenario = await createCaseEligibilityScenario(e, {
      caseCount: 1,
      sampleMonth: "2025-06",
    });
    const caseId = scenario.caseIds[0];
    const row = (
      await e.db.query<{ data: string }>("SELECT data FROM cases WHERE id=$1", [
        caseId,
      ])
    ).rows[0];
    const data = JSON.parse(row.data) as { face: { program: string } };
    data.face.program = "EITC";
    await e.db.query("UPDATE cases SET data=$2 WHERE id=$1", [
      caseId,
      JSON.stringify(data),
    ]);

    const reviewer = await e.signin(
      scenario.emails.reviewerOne,
      scenario.password,
    );
    const root = `/api/cases/${caseId}`;
    const initial = await e.call(reviewer, "GET", `${root}/eligibility-replay`);
    assert.equal(initial.status, 200, JSON.stringify(initial.json));
    const initialState = initial.json as {
      ruleChecks: { ruleId: string; status: string }[];
    };
    assert.equal(
      initialState.ruleChecks.find(
        (check) => check.ruleId === "federal.eitc.income_and_investment_screen",
      )?.status,
      "facts_missing",
    );

    const ruleFacts = {
      adjustedGrossIncomeCents: { value: 6_155_499, unit: "cents" },
      investmentIncomeCents: { value: 1_195_000, unit: "cents" },
      qualifyingChildrenCount: { value: 3, unit: "qualifying children" },
      marriedFilingJointly: { value: false, unit: "boolean" },
    };
    const saved = await e.call(reviewer, "PATCH", root, {
      version: (initial.json as { version: number }).version,
      patch: { ruleFacts },
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.json));
    const persisted = (
      await e.db.query<{ data: string }>("SELECT data FROM cases WHERE id=$1", [
        caseId,
      ])
    ).rows[0];
    assert.deepEqual(
      (JSON.parse(persisted.data) as { ruleFacts?: unknown }).ruleFacts,
      ruleFacts,
      "the signed-in case update must persist the reviewed EITC facts",
    );
    const verified = await e.call(
      reviewer,
      "POST",
      `${root}/eligibility-verification`,
      {
        version: (saved.json as { version: number }).version,
        evidenceReference: "Reviewed annual income and investment-income facts",
      },
    );
    assert.equal(verified.status, 200, JSON.stringify(verified.json));
    const checked = await e.call(reviewer, "GET", `${root}/eligibility-replay`);
    assert.equal(checked.status, 200, JSON.stringify(checked.json));
    const checkedState = checked.json as {
      ruleChecks: {
        ruleId: string;
        status: string;
        missingFacts?: string[];
        result?: boolean;
        source?: { versionSha256: string };
      }[];
    };
    const check = checkedState.ruleChecks.find(
      (item) => item.ruleId === "federal.eitc.income_and_investment_screen",
    );
    assert.equal(check?.status, "verified", JSON.stringify(check));
    assert.equal(check?.result, true);
    const sourceRule = readRuleFiles().find(
      ({ rule }) =>
        rule.id === "federal.eitc.income_and_investment_screen" &&
        rule.origin?.sourceTaxYear === 2025,
    )?.rule;
    assert.ok(sourceRule);
    assert.equal(
      check?.source?.versionSha256,
      sourceRule.origin?.versionSha256,
    );
  } finally {
    await e.app.close();
  }
});

test("an approved Minnesota income group reaches a signed-in Medicaid case replay", async () => {
  const e = await apiEnv((cfg) => {
    cfg.brand.jurisdictionId = "MN";
  });
  try {
    const scenario = await createCaseEligibilityScenario(e, {
      caseCount: 1,
      sampleMonth: "2026-10",
    });
    const caseId = scenario.caseIds[0];
    const row = (
      await e.db.query<{ data: string }>("SELECT data FROM cases WHERE id=$1", [
        caseId,
      ])
    ).rows[0];
    const data = JSON.parse(row.data) as { face: { program: string } };
    data.face.program = "Medicaid";
    await e.db.query("UPDATE cases SET data=$2 WHERE id=$1", [
      caseId,
      JSON.stringify(data),
    ]);

    const reviewer = await e.signin(
      scenario.emails.reviewerOne,
      scenario.password,
    );
    const root = `/api/cases/${caseId}`;
    const initial = await e.call(reviewer, "GET", `${root}/eligibility-replay`);
    assert.equal(initial.status, 200, JSON.stringify(initial.json));
    const ruleFacts = {
      verifiedCoverageGroupCode: {
        value: "infants_under_2",
        unit: "verified Medicaid coverage group",
      },
      countableIncomePercentOfFPL: {
        value: 283,
        unit: "percent of federal poverty level",
      },
    };
    const saved = await e.call(reviewer, "PATCH", root, {
      version: (initial.json as { version: number }).version,
      patch: { ruleFacts },
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.json));
    const verified = await e.call(
      reviewer,
      "POST",
      `${root}/eligibility-verification`,
      {
        version: (saved.json as { version: number }).version,
        evidenceReference:
          "Reviewed Minnesota MAGI group and countable percentage",
      },
    );
    assert.equal(verified.status, 200, JSON.stringify(verified.json));
    const replay = await e.call(reviewer, "GET", `${root}/eligibility-replay`);
    assert.equal(replay.status, 200, JSON.stringify(replay.json));
    const checks = (
      replay.json as {
        ruleChecks: { ruleId: string; status: string; result?: boolean }[];
      }
    ).ruleChecks;
    assert.deepEqual(
      checks.find(
        (check) => check.ruleId === "medicaid.mn.income_screen.infants_under_2",
      ),
      {
        ...checks.find(
          (check) =>
            check.ruleId === "medicaid.mn.income_screen.infants_under_2",
        ),
        status: "verified",
        result: true,
      },
    );
    const sourceRule = readRuleFiles().find(
      ({ rule }) => rule.id === "medicaid.mn.income_screen.infants_under_2",
    )?.rule;
    assert.equal(sourceRule?.origin?.repository, "qc_platform");
    assert.equal(sourceRule?.origin?.sourcePayloadSha256?.length, 64);
  } finally {
    await e.app.close();
  }
});
