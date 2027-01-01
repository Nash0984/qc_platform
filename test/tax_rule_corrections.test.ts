// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Verifies reviewed federal and state tax corrections through import, approval, and saved-case replay.
 * @module tax_rule_corrections.test
 * @remarks
 * Data handled: public tax rules, fabricated case facts, and isolated test accounts.
 * Access: tests use normal server-created sign-in and owner step-up sessions in a disposable database.
 */
import assert from "node:assert/strict";
import { test, after } from "node:test";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { apiEnv } from "./support.js";
import { evaluate } from "../server/rules/evaluate.js";
import { RuleSet } from "../server/rules/ruleset.js";
import { taxRuleCorrectionBundle } from "../server/rules/tax_rule_corrections.js";
import { jawnarchAllZ3Axioms } from "../server/rules/jawnarch_all_z3.js";
import { jawnarchCapturedAxioms } from "../server/rules/jawnarch_capture.js";
import { jawnarchPolicyPackage } from "../server/rules/jawnarch_policy_package.js";
import { loadRuleRecords, ruleKey } from "../server/rules/store.js";
import {
  currentJurisdictions,
  isRuleJurisdictionInAgencyScope,
} from "../server/rules/jurisdictions.js";
import { stopSolver } from "../server/rules/solve.js";
import type { RuleRecord } from "../server/rules/types.js";
import type { EligibilityAdvice } from "../server/domain/case_eligibility.js";

after(stopSolver);

const corrections = taxRuleCorrectionBundle(jawnarchAllZ3Axioms().rules);
const record = (id: string, year: number) =>
  corrections.find(
    (item) => item.id === id && item.origin?.sourceTaxYear === year,
  )!;

function check(
  rule: RuleRecord,
  facts: Record<string, number | string>,
  date = rule.effective.from,
): boolean {
  const result = evaluate(
    new RuleSet([rule]),
    facts,
    { jurisdiction: rule.jurisdiction, rulesInForceOn: date },
    [rule.id],
  );
  return result.values[rule.id] as boolean;
}

test("tax correction imports stay inside the agency's rule-changing scope", () => {
  const captured = jawnarchAllZ3Axioms().rules;
  const tree = currentJurisdictions();
  const agencyJurisdictionId = "CA";
  const scoped = taxRuleCorrectionBundle(captured, {
    jurisdictionId: agencyJurisdictionId,
    portfolioOwner: false,
  });
  const expected = corrections.filter((rule) =>
    isRuleJurisdictionInAgencyScope(
      tree,
      rule.jurisdiction,
      agencyJurisdictionId,
    ),
  );

  assert.deepEqual(
    scoped.map(ruleKey).sort(),
    expected.map(ruleKey).sort(),
    "a state agency is offered only rules in its own jurisdiction tree",
  );
  assert.ok(
    expected.length && !scoped.some((rule) => rule.jurisdiction === "US"),
    "only the software owner may change federal rules",
  );
  assert.deepEqual(
    taxRuleCorrectionBundle(captured, {
      jurisdictionId: agencyJurisdictionId,
      portfolioOwner: true,
    })
      .map(ruleKey)
      .sort(),
    corrections.map(ruleKey).sort(),
    "the explicitly authorized portfolio owner retains the full collection",
  );
});

test("tax correction predicates keep their year, scope, and exact one-cent boundaries", () => {
  const allCaptured = jawnarchAllZ3Axioms().rules;
  const captured = new Map(allCaptured.map((item) => [item.captureId, item]));
  const byResolvedVersion = new Map(
    allCaptured.flatMap((item) =>
      item.proposal.available && item.proposal.record.origin?.versionSha256
        ? [[item.proposal.record.origin.versionSha256, item]]
        : [],
    ),
  );
  for (const correction of corrections) {
    const version = correction.origin?.versionSha256 ?? "";
    const projection = captured.get(version) ?? byResolvedVersion.get(version);
    assert.ok(projection?.proposal.available);
    if (projection?.proposal.available)
      assert.deepEqual(
        projection.proposal.record.expr,
        correction.expr,
        `${correction.id} uses its corrected rule in the ordinary capture path`,
      );
  }
  const packageVersions = new Map(
    jawnarchPolicyPackage().rules.map((item) => [
      item.origin?.versionSha256,
      item,
    ]),
  );
  for (const correction of corrections) {
    assert.deepEqual(
      packageVersions.get(correction.origin?.versionSha256)?.expr,
      correction.expr,
      `${correction.id} cannot re-enter the installer with its old predicate`,
    );
  }

  const maximum = record("fr_tax_eitc_max_credit_3plus_children", 2025);
  assert.equal(check(maximum, { computedEitcCents: 804600 }), true);
  assert.equal(check(maximum, { computedEitcCents: 804601 }), false);
  assert.equal(
    maximum.origin?.versionSha256,
    maximum.origin?.sourceTaxYear
      ? "1e963d9d68c11ff55d098f8e6fcd70eb91d9c037b2f95160590194f82a31e3bc"
      : null,
  );
  assert.ok(maximum.origin?.sourceRecordJson);
  assert.match(maximum.notes ?? "", /Original captured rule hash retained/);

  const income = record("fr_tax_eitc_agi_ceiling", 2025);
  for (const status of [
    "single",
    "head_of_household",
    "qualifying_surviving_spouse",
    "married_separate",
  ]) {
    assert.equal(
      check(income, {
        adjustedGrossIncome: 6155499,
        filingStatus: status,
        qualifyingChildCount: 3,
      }),
      true,
      `${status} remains below the non-joint boundary`,
    );
    assert.equal(
      check(income, {
        adjustedGrossIncome: 6155500,
        filingStatus: status,
        qualifyingChildCount: 3,
      }),
      false,
      `${status} is excluded at the non-joint boundary`,
    );
  }
  assert.equal(
    check(income, {
      adjustedGrossIncome: 6867499,
      filingStatus: "married_joint",
      qualifyingChildCount: 3,
    }),
    true,
  );
  assert.equal(
    check(income, {
      adjustedGrossIncome: 6867500,
      filingStatus: "married_joint",
      qualifyingChildCount: 3,
    }),
    false,
  );
  assert.equal(
    check(income, {
      adjustedGrossIncome: 90000000,
      filingStatus: "single",
      qualifyingChildCount: 2,
    }),
    true,
    "a 3+ child ceiling is not imposed on a return with fewer children",
  );
  assert.throws(
    () =>
      check(
        income,
        {
          adjustedGrossIncome: 6155499,
          filingStatus: "single",
          qualifyingChildCount: 3,
        },
        "2024-12-31",
      ),
    /No rule/,
    "the TY2025 rule is not available in TY2024",
  );

  const aotc = record("fr_fed_aotc_income_phaseout", 2024);
  assert.equal(
    check(aotc, { annualMAGI: 8999999, filingStatus: "single" }),
    true,
  );
  assert.equal(
    check(aotc, { annualMAGI: 9000000, filingStatus: "single" }),
    false,
  );
  assert.equal(
    check(aotc, { annualMAGI: 17999999, filingStatus: "married_joint" }),
    true,
  );
  assert.equal(
    check(aotc, { annualMAGI: 18000000, filingStatus: "married_joint" }),
    false,
  );
  assert.equal(
    check(aotc, { annualMAGI: 1000000, filingStatus: "married_separate" }),
    false,
  );

  const yctc = record("fr_state_ca_tax_ctc_yctc_agi_ceiling", 2025);
  assert.equal(
    check(yctc, { adjustedGrossIncome: 3290000 }, "2025-12-31"),
    true,
  );
  assert.equal(
    check(yctc, { adjustedGrossIncome: 3290001 }, "2025-12-31"),
    false,
  );
  const caleitc = record("fr_state_ca_tax_eitc_agi_ceiling", 2024);
  assert.equal(
    check(caleitc, { adjustedGrossIncome: 3195000 }, "2024-12-31"),
    true,
  );
  assert.equal(
    check(caleitc, { adjustedGrossIncome: 3195001 }, "2024-12-31"),
    false,
  );

  // Verify all 15 resolved TY2025 state EITC & CalYCTC corrections
  assert.equal(corrections.length, 21);
  for (const st of ["dc", "in", "md", "mi", "nm", "pa", "va"]) {
    const stateAgi = record(`fr_state_${st}_tax_eitc_agi_ceiling`, 2025);
    assert.ok(stateAgi, `missing TY2025 AGI ceiling for ${st}`);
    assert.equal(
      check(stateAgi, {
        adjustedGrossIncome: 6155499,
        filingStatus: "single",
        qualifyingChildCount: 3,
      }),
      true,
    );
    assert.equal(
      check(stateAgi, {
        adjustedGrossIncome: 6155500,
        filingStatus: "single",
        qualifyingChildCount: 3,
      }),
      false,
    );
    assert.equal(
      check(stateAgi, {
        adjustedGrossIncome: 6867499,
        filingStatus: "married_joint",
        qualifyingChildCount: 3,
      }),
      true,
    );
    assert.equal(
      check(stateAgi, {
        adjustedGrossIncome: 6867500,
        filingStatus: "married_joint",
        qualifyingChildCount: 3,
      }),
      false,
    );
    assert.equal(
      check(stateAgi, {
        adjustedGrossIncome: 90000000,
        filingStatus: "single",
        qualifyingChildCount: 2,
      }),
      true,
    );
  }
  for (const st of ["ca", "dc", "in", "md", "nm", "pa", "va"]) {
    const stateEarned = record(`fr_state_${st}_tax_eitc_earned_income`, 2025);
    assert.ok(stateEarned, `missing TY2025 earned income rule for ${st}`);
    assert.equal(check(stateEarned, { earnedIncome: 1 }), true);
    assert.equal(check(stateEarned, { earnedIncome: 0 }), false);
  }
  const yctcChild = record("fr_state_ca_tax_ctc_yctc_qualifying_child", 2025);
  assert.ok(yctcChild);
  assert.equal(check(yctcChild, { qualifyingChildrenUnderAge6: 1 }), true);
  assert.equal(
    check(yctcChild, {
      numberOfQualifyingChildren: 1,
      qualifyingChildrenUnderAge6: 0,
    }),
    false,
  );
});

test("the correction import proposes, approves, persists, repeats safely, and replays archived rules", async () => {
  const e = await apiEnv((cfg) => {
    cfg.softwareOwnership.soloApproval = true;
    cfg.softwareOwnership.localSignIn = true;
    cfg.brand.jurisdictionId = "CA";
  });
  const scenario = await createCaseEligibilityScenario(e, {
    caseCount: 1,
    sampleMonth: "2025-06",
  });
  const originalMaximum = jawnarchCapturedAxioms().rules.find(
    (item) =>
      item.versionSha256 ===
      "1e963d9d68c11ff55d098f8e6fcd70eb91d9c037b2f95160590194f82a31e3bc",
  );
  assert.ok(originalMaximum?.proposal.available);
  const agencyEditedMaximum = {
    ...originalMaximum.proposal.record,
    notes: `${originalMaximum.proposal.record.notes} Agency-specific review note retained in the proposed base.`,
  };
  await e.db.query(
    `INSERT INTO rule_records
       (rule_key,id,jurisdiction,program,kind,status,tier,effective_from,effective_to,record)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9::date,$10::jsonb)`,
    [
      ruleKey(agencyEditedMaximum),
      agencyEditedMaximum.id,
      agencyEditedMaximum.jurisdiction,
      agencyEditedMaximum.program,
      agencyEditedMaximum.kind,
      agencyEditedMaximum.status,
      agencyEditedMaximum.source.tier,
      agencyEditedMaximum.effective.from,
      agencyEditedMaximum.effective.to ?? null,
      JSON.stringify(agencyEditedMaximum),
    ],
  );
  const caseId = scenario.caseIds[0];
  const row = (
    await e.db.query<{ data: string }>("SELECT data FROM cases WHERE id=$1", [
      caseId,
    ])
  ).rows[0];
  const caseData = JSON.parse(row.data) as { face: { program: string } };
  caseData.face.program = "Earned Income Tax Credit";
  await e.db.query("UPDATE cases SET data=$2 WHERE id=$1", [
    caseId,
    JSON.stringify(caseData),
  ]);

  const ownerAccount = await createTestActor(e, {
    name: "Tax Rule Owner",
    roles: ["system_admin"],
  });
  await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, ownerAccount.email);
  const owner = await ownerAccount.signIn();
  assert.equal(
    (await e.call({}, "GET", "/api/rules/inventory/tax-corrections")).status,
    401,
    "anonymous requests cannot load the correction records",
  );
  const loaded = await e.call(
    owner,
    "GET",
    "/api/rules/inventory/tax-corrections",
  );
  assert.equal(loaded.status, 200, JSON.stringify(loaded.json));
  const bundle = loaded.json as { rules: RuleRecord[]; limitation: string };
  assert.equal(
    bundle.rules.length,
    19,
    "returns all corrections whose jurisdiction is in the installed jurisdiction tree (21 total minus 2 IN rules)",
  );
  assert.match(bundle.limitation, /does not install rules/);

  const selected = [
    record("fr_tax_eitc_max_credit_3plus_children", 2025),
    corrections.find((item) => item.id === "fr_tax_eitc_agi_ceiling")!,
    record("fr_fed_aotc_income_phaseout", 2024),
    record("fr_state_ca_tax_ctc_yctc_agi_ceiling", 2025),
    record("fr_state_ca_tax_eitc_agi_ceiling", 2024),
  ];
  const approved = [];
  for (const corrected of selected) {
    const proposed = await e.call(owner, "POST", "/api/rule-changes", {
      record: corrected,
      reason: "Apply the reviewed IRS TY2025 tax-rule correction",
    });
    assert.equal(proposed.status, 200, JSON.stringify(proposed.json));
    const proposalId = (proposed.json as { id: string }).id;
    if (corrected.id === "fr_tax_eitc_max_credit_3plus_children") {
      assert.equal((proposed.json as { kind: string }).kind, "revise");
      const review = await e.call(
        owner,
        "GET",
        `/api/rule-changes/${proposalId}`,
      );
      assert.equal(review.status, 200);
      const reviewData = review.json as {
        base: RuleRecord;
        proposed: RuleRecord;
        changes: { field: string }[];
      };
      assert.match(reviewData.base.notes ?? "", /Agency-specific review note/);
      assert.equal(
        (reviewData.base.expr as { op?: string } | undefined)?.op,
        "le",
      );
      assert.ok(reviewData.changes.some((change) => change.field === "expr"));
      assert.ok(reviewData.changes.some((change) => change.field === "notes"));
    }
    const repeated = await e.call(owner, "POST", "/api/rule-changes", {
      record: corrected,
      reason: "Repeat the same reviewed IRS tax-rule correction",
    });
    assert.equal(repeated.status, 409);
    assert.equal(
      (repeated.json as { error: string }).error,
      "open_proposal",
      "repeating an import never creates a second pending proposal",
    );
    assert.equal(await e.stepUp(ownerAccount.email, owner), 200);
    const decision = await e.call(
      owner,
      "POST",
      `/api/rule-changes/${proposalId}/decide`,
      {
        approve: true,
        note: "Owner approval through the authenticated review route",
      },
    );
    assert.equal(decision.status, 200, JSON.stringify(decision.json));
    approved.push({ corrected, proposalId });
  }

  const durable = await loadRuleRecords(e.db);
  for (const { corrected, proposalId } of approved) {
    const installed = durable.find(
      (item) =>
        item.id === corrected.id &&
        item.origin?.versionSha256 === corrected.origin?.versionSha256,
    );
    assert.ok(installed, `${corrected.id} was saved in the rule table`);
    assert.equal(
      installed?.expr && JSON.stringify(installed.expr),
      JSON.stringify(corrected.expr),
    );
    assert.equal(
      installed?.origin?.sourceRecordJson,
      corrected.origin?.sourceRecordJson,
    );
    assert.equal(
      installed?.origin?.versionSha256,
      corrected.origin?.versionSha256,
    );
    const history = await e.db.query<{ status: string; base: unknown }>(
      "SELECT status, base FROM rule_changes WHERE id=$1",
      [proposalId],
    );
    assert.equal(history.rows[0]?.status, "approved");
    if (corrected.id === "fr_tax_eitc_max_credit_3plus_children") {
      assert.ok(history.rows[0]?.base);
      const historicalBase = history.rows[0].base as RuleRecord;
      assert.match(historicalBase.notes ?? "", /Agency-specific review note/);
      assert.deepEqual(historicalBase.expr, agencyEditedMaximum.expr);
    } else {
      assert.deepEqual(history.rows[0]?.base, null);
    }
  }
  const duplicate = await e.call(owner, "POST", "/api/rule-changes", {
    record: selected[0],
    reason: "Repeat an already approved IRS correction",
  });
  assert.equal(duplicate.status, 400);
  assert.equal((duplicate.json as { error: string }).error, "no_change");

  const reviewer = await e.signin(
    scenario.emails.reviewerOne,
    scenario.password,
  );
  const root = `/api/cases/${caseId}`;
  const initial = await e.call(reviewer, "GET", `${root}/eligibility-replay`);
  assert.equal(initial.status, 200, JSON.stringify(initial.json));
  const version = (initial.json as { version: number }).version;
  const saved = await e.call(reviewer, "PATCH", root, {
    version,
    patch: {
      ruleFacts: {
        computedEitcCents: { value: 804600, unit: "cents" },
        adjustedGrossIncome: { value: 6155499, unit: "cents" },
        filingStatus: { value: "single", unit: "filing status" },
        qualifyingChildCount: { value: 3, unit: "qualifying children" },
      },
    },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  const verified = await e.call(
    reviewer,
    "POST",
    `${root}/eligibility-verification`,
    {
      version: (saved.json as { version: number }).version,
      evidenceReference: "Fictional test facts reviewed",
    },
  );
  assert.equal(verified.status, 200, JSON.stringify(verified.json));
  const answer = await e.call(reviewer, "POST", "/api/policy-chat/ask", {
    question: "Check the tax-rule predicates for this review",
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
  assert.equal(replayed.advice.calculation.result.elig, undefined);
  const checks = replayed.advice.calculation.result.sourceAxioms;
  assert.equal(
    checks.find((item) => item.ruleId === selected[0].id)?.result,
    true,
  );
  assert.equal(
    checks.find((item) => item.ruleId === selected[1].id)?.result,
    true,
  );
  assert.ok(
    replayed.advice.calculation.rules.some(
      (item) =>
        item.origin?.versionSha256 === selected[0].origin?.versionSha256 &&
        item.origin?.sourceRecordJson === selected[0].origin?.sourceRecordJson,
    ),
    "the saved calculation carries the captured source body and hash",
  );
});
