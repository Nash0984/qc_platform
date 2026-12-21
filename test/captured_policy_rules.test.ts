// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies registry and workbook Z3 versions merge without losing sources,
 * recovers unambiguous captured constants as data, and preserves exact unresolved gaps.
 * @module captured_policy_rules.test
 * @remarks
 * Data handled: captured public policy source records and fabricated test facts. No database writes.
 * Access: test-only source readers; no application sessions or hosted data.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import {
  jawnarchAllZ3Axiom,
  jawnarchAllZ3Axioms,
} from "../server/rules/jawnarch_all_z3.js";
import { jawnarchPolicyPackage } from "../server/rules/jawnarch_policy_package.js";
import {
  inspectCapturedZ3Rule,
  compileCapturedZ3Rule,
} from "../server/rules/captured_z3.js";
import {
  capturedSourceConstants,
  resolveLogicTemplateTokens,
} from "../server/rules/captured_source_constants.js";
import {
  calculateProgramRules,
  eligibilityDigest,
  replayEligibility,
  type EligibilityAdvice,
  type ProgramRuleFacts,
} from "../server/domain/case_eligibility.js";
import { RuleSet } from "../server/rules/ruleset.js";
import { ProposedRuleSchema } from "../server/domain/rule_changes.js";
import { stopSolver } from "../server/rules/solve.js";
import { RuleError, type Facts } from "../server/rules/types.js";

after(stopSolver);

function confirmedFacts(facts: Facts): ProgramRuleFacts {
  return Object.fromEntries(
    Object.entries(facts).map(([name, value]) => {
      assert.ok(
        typeof value === "boolean" ||
          typeof value === "number" ||
          typeof value === "string",
      );
      return [
        name,
        {
          value,
          unit:
            typeof value === "boolean"
              ? "confirmed boolean"
              : typeof value === "string"
                ? "source-defined code"
                : "source-defined count or whole cents",
        },
      ];
    }),
  );
}

test("registry and workbook source versions share the governed proposal path", () => {
  const capture = jawnarchAllZ3Axioms();
  assert.equal(capture.registryRuleVersions, 584);
  assert.equal(capture.workbookRuleVersions, 565);
  assert.equal(capture.linkedVersionGroups, 484);
  assert.equal(capture.rules.length, 665);
  assert.equal(
    capture.rules.filter((rule) => rule.proposal.available).length,
    665,
  );
  assert.equal(
    capture.rules.filter((rule) => !rule.proposal.available).length,
    0,
  );
  assert.equal(capture.branchCount, 47);
  assert.equal(capture.revisionCount, 46);
});

test("linked versions retain both original source payloads and occurrences without mutating captured bytes", () => {
  const capture = jawnarchAllZ3Axioms();
  const linked = capture.rules.find(
    (rule) => rule.sourceFamily === "registry_and_workbook_z3",
  );
  assert.ok(linked);
  assert.equal(linked.sourceRecordCopies?.length, 1);
  assert.equal(linked.sourceRecordCopies?.[0]?.family, "workbook_z3");
  assert.ok(linked.sourceOccurrences?.some((item) => item.sourceKey));
  assert.ok(
    linked.sourceOccurrences?.some((item) =>
      item.sourcePath.includes("workbook"),
    ),
  );
  assert.ok(linked.sourceRecordJson);
  assert.ok(linked.sourceRecordCopies?.[0]?.payloadJson);
  assert.equal(jawnarchAllZ3Axiom(linked.captureId), linked);

  const chiDoc = capture.rules.find(
    (rule) => rule.ruleId === "fr_chi_emergency_aid_documented_emergency",
  );
  assert.ok(chiDoc);
  assert.equal(chiDoc.sourceFamily, "registry_and_workbook_z3");
  assert.equal(chiDoc.proposal.available, true);
  assert.equal(chiDoc.sourceRecordCopies?.length, 1);
  const wbCopy = JSON.parse(chiDoc.sourceRecordCopies[0].payloadJson) as {
    effectiveDate: unknown;
  };
  assert.equal(
    wbCopy.effectiveDate,
    null,
    "recovered workbook copy retains its original captured null effectiveDate",
  );
});

test("captured source constants parse unanimous dates and integers as data and surface conflicts explicitly", () => {
  const constants = capturedSourceConstants();
  assert.equal(constants.unanimousDates.get("FY2026")?.value, "2025-10-01");
  assert.equal(constants.unanimousDates.get("MD_FY2026")?.value, "2025-10-01");
  assert.equal(constants.unanimousDates.get("FED_FY2026")?.value, "2025-10-01");
  assert.equal(
    constants.unanimousIntegers.get("FEDERAL_EITC_AGI_CEILING_CENTS")?.value,
    5989900,
  );
  assert.deepEqual(
    constants.conflictingIntegers.get("JURISDICTION_EITC_TAX_YEAR"),
    [2024, 2025],
  );

  const resolved = resolveLogicTemplateTokens(
    "(assert (<= adjustedGrossIncome ${FEDERAL_EITC_AGI_CEILING_CENTS}))",
  );
  assert.equal(resolved.logic, "(assert (<= adjustedGrossIncome 5989900))");
  assert.equal(resolved.conflictingConstant, null);
  assert.equal(resolved.resolvedConstants.length, 1);

  const capture = jawnarchAllZ3Axioms();
  const unavailable = capture.rules.filter((rule) => !rule.proposal.available);
  const byReason = new Map<string, number>();
  for (const rule of unavailable) {
    if (!rule.proposal.available) {
      byReason.set(
        rule.proposal.reason,
        (byReason.get(rule.proposal.reason) ?? 0) + 1,
      );
    }
  }
  assert.equal(
    byReason.get(
      "The captured source has no effective start date. A test date cannot fill that legal evidence gap.",
    ),
    undefined,
    "all 205 previously undated captured rules now have source-hash-bound effective-date resolutions",
  );
  assert.equal(
    byReason.get(
      'The captured source references tax-year constant "JURISDICTION_EITC_TAX_YEAR", which has conflicting definitions across captured revisions (2024, 2025).',
    ),
    undefined,
    "all 15 state EITC rules with conflicting JURISDICTION_EITC_TAX_YEAR are resolved via hash-bound TY2025 corrections",
  );
  assert.equal(
    byReason.get("The captured rule has no Z3 logic field."),
    undefined,
  );
  assert.equal(
    unavailable.some(
      (rule) =>
        !rule.proposal.available &&
        rule.proposal.reason.includes("token this tester does not support"),
    ),
    false,
    "unanimous template tokens are resolved as data instead of failing as unsupported tokens",
  );
});

test("bare boolean assertions compile cleanly while non-boolean assertions still fail", () => {
  const baseDetail = {
    occurrenceId: "a".repeat(64),
    sourceId: "test",
    locator: "test.ts#0",
    sourceSha256: null,
    jsonPointer: "/payload",
    capturedValueJsonPointer: "",
    contentSha256: "b".repeat(64),
    capturedValueSha256: "b".repeat(64),
    capturedValueIsSourceRecord: false,
    policyPayloadIsCapturedValue: true,
    sourceDocumentMetadata: {},
    sourceRecord: { representation: "z3" },
    capturedValue: {
      id: "fr_test_bool_assertion",
      jurisdictionCode: "US",
      programCode: "SNAP",
      ruleName: "Boolean assertion check",
      statutoryCitation: "7 CFR 273.1",
      effectiveDate: "2025-10-01",
      z3Logic: "(assert documentedEmergency)",
    },
    policyPayload: {
      id: "fr_test_bool_assertion",
      jurisdictionCode: "US",
      programCode: "SNAP",
      ruleName: "Boolean assertion check",
      statutoryCitation: "7 CFR 273.1",
      effectiveDate: "2025-10-01",
      z3Logic: "(assert documentedEmergency)",
    },
    citationFields: [],
    logicFields: [],
  };
  const preview = inspectCapturedZ3Rule(baseDetail);
  assert.deepEqual(preview.inputTypes, { documentedEmergency: "boolean" });
  const compiled = compileCapturedZ3Rule(baseDetail, "2025-10-01");
  assert.deepEqual(compiled.rule.expr, { fact: "documentedEmergency" });

  for (const invalidLogic of [
    "(assert 5)",
    "(assert (+ count 1))",
    "(declare-const documentedEmergency Int) (assert documentedEmergency)",
  ]) {
    assert.throws(() =>
      inspectCapturedZ3Rule({
        ...baseDetail,
        capturedValue: { ...baseDetail.capturedValue, z3Logic: invalidLogic },
        policyPayload: { ...baseDetail.policyPayload, z3Logic: invalidLogic },
      }),
    );
  }
});

test("newly recovered executable rules evaluate and solve with actual program fact bindings", async () => {
  const pkg = jawnarchPolicyPackage();
  assert.equal(pkg.accounting.active, 546);
  assert.equal(pkg.accounting.draft, 61);
  assert.equal(pkg.accounting.unresolved.length, 0);
  for (const rule of pkg.rules) {
    assert.doesNotThrow(
      () => ProposedRuleSchema.parse(rule),
      `governed proposal schema accepts ${rule.id} (${rule.program})`,
    );
  }

  const set = new RuleSet(pkg.rules);

  const chiPass = await calculateProgramRules(
    {
      rules: set,
      scope: { jurisdiction: "CHI", rulesInForceOn: "2025-10-01" },
      solverTimeoutMs: 2000,
    },
    "Chicago emergency aid",
    confirmedFacts({ documentedEmergency: true }),
  );
  const chiCheckPass = chiPass.result.sourceAxioms.find(
    (item) => item.ruleId === "fr_chi_emergency_aid_documented_emergency",
  );
  assert.equal(chiCheckPass?.status, "verified");
  assert.equal(chiCheckPass?.result, true);
  assert.ok(chiCheckPass?.proof?.scriptSha256);

  const chiFail = await calculateProgramRules(
    {
      rules: set,
      scope: { jurisdiction: "CHI", rulesInForceOn: "2025-10-01" },
      solverTimeoutMs: 2000,
    },
    "Chicago emergency aid",
    confirmedFacts({ documentedEmergency: false }),
  );
  const chiCheckFail = chiFail.result.sourceAxioms.find(
    (item) => item.ruleId === "fr_chi_emergency_aid_documented_emergency",
  );
  assert.equal(chiCheckFail?.status, "verified");
  assert.equal(chiCheckFail?.result, false);

  const paLiheapPass = await calculateProgramRules(
    {
      rules: set,
      scope: { jurisdiction: "PA", rulesInForceOn: "2025-10-01" },
      solverTimeoutMs: 2000,
    },
    "LIHEAP",
    confirmedFacts({ grossIncomeCents: 300000, smiMonthlyCents: 500000 }),
  );
  const paCheck = paLiheapPass.result.sourceAxioms.find(
    (item) => item.ruleId === "fr_pa_liheap_income_60smi",
  );
  assert.equal(paCheck?.status, "verified");
  assert.equal(paCheck?.result, true);
  assert.ok(paCheck?.proof?.scriptSha256);

  const wicAdjunct = await calculateProgramRules(
    {
      rules: set,
      scope: { jurisdiction: "US", rulesInForceOn: "2025-10-01" },
      solverTimeoutMs: 2000,
    },
    "WIC",
    confirmedFacts({
      receives_medicaid: true,
      receives_snap: false,
      receives_tanf: false,
      wic_adjunct_eligible: true,
    }),
  );
  const wicCheck = wicAdjunct.result.sourceAxioms.find(
    (item) => item.ruleId === "fr_us_wic_adjunct_eligible_categorical",
  );
  assert.equal(wicCheck?.status, "verified");
  assert.equal(wicCheck?.result, true);

  const eitcChildless = await calculateProgramRules(
    {
      rules: set,
      scope: { jurisdiction: "US", rulesInForceOn: "2025-10-01" },
      solverTimeoutMs: 2000,
    },
    "Earned Income Tax Credit",
    confirmedFacts({
      taxpayer_age: 30,
      earned_income_cents: 1200000,
      agi_cents: 1200000,
      childless_agi_phaseout_cents: 1859100,
      eitc_childless_eligible: true,
    }),
  );
  const eitcCheck = eitcChildless.result.sourceAxioms.find(
    (item) => item.ruleId === "fr_us_eitc_childless_eligible_workers_gate",
  );
  assert.equal(eitcCheck?.status, "verified");
  assert.equal(eitcCheck?.result, true);

  // Verify all 15 resolved TY2025 state EITC & CalYCTC rules through calculateProgramRules + Z3
  const stateAgiStates = ["DC", "IN", "MD", "MI", "NM", "PA", "VA"] as const;
  for (const st of stateAgiStates) {
    const ruleId = `fr_state_${st.toLowerCase()}_tax_eitc_agi_ceiling`;
    const belowNonJoint = await calculateProgramRules(
      {
        rules: set,
        scope: { jurisdiction: st, rulesInForceOn: "2025-06-15" },
        solverTimeoutMs: 2000,
      },
      "Earned Income Tax Credit",
      {
        adjustedGrossIncome: { value: 6155499, unit: "cents" },
        filingStatus: { value: "single", unit: "filing status" },
        qualifyingChildCount: { value: 3, unit: "qualifying children" },
      },
    );
    const passCheck = belowNonJoint.result.sourceAxioms.find(
      (item) => item.ruleId === ruleId,
    );
    assert.equal(passCheck?.status, "verified", `${ruleId} non-joint pass`);
    assert.equal(passCheck?.result, true, `${ruleId} non-joint pass result`);
    assert.ok(passCheck?.proof?.scriptSha256, `${ruleId} Z3 proof hash`);

    const atNonJoint = await calculateProgramRules(
      {
        rules: set,
        scope: { jurisdiction: st, rulesInForceOn: "2025-06-15" },
        solverTimeoutMs: 2000,
      },
      "Earned Income Tax Credit",
      {
        adjustedGrossIncome: { value: 6155500, unit: "cents" },
        filingStatus: { value: "single", unit: "filing status" },
        qualifyingChildCount: { value: 3, unit: "qualifying children" },
      },
    );
    const failCheck = atNonJoint.result.sourceAxioms.find(
      (item) => item.ruleId === ruleId,
    );
    assert.equal(failCheck?.status, "verified", `${ruleId} non-joint fail`);
    assert.equal(failCheck?.result, false, `${ruleId} non-joint fail result`);

    const belowJoint = await calculateProgramRules(
      {
        rules: set,
        scope: { jurisdiction: st, rulesInForceOn: "2025-06-15" },
        solverTimeoutMs: 2000,
      },
      "Earned Income Tax Credit",
      {
        adjustedGrossIncome: { value: 6867499, unit: "cents" },
        filingStatus: { value: "married_joint", unit: "filing status" },
        qualifyingChildCount: { value: 3, unit: "qualifying children" },
      },
    );
    const jointPass = belowJoint.result.sourceAxioms.find(
      (item) => item.ruleId === ruleId,
    );
    assert.equal(jointPass?.status, "verified", `${ruleId} joint pass`);
    assert.equal(jointPass?.result, true, `${ruleId} joint pass result`);

    const atJoint = await calculateProgramRules(
      {
        rules: set,
        scope: { jurisdiction: st, rulesInForceOn: "2025-06-15" },
        solverTimeoutMs: 2000,
      },
      "Earned Income Tax Credit",
      {
        adjustedGrossIncome: { value: 6867500, unit: "cents" },
        filingStatus: { value: "married_joint", unit: "filing status" },
        qualifyingChildCount: { value: 3, unit: "qualifying children" },
      },
    );
    const jointFail = atJoint.result.sourceAxioms.find(
      (item) => item.ruleId === ruleId,
    );
    assert.equal(jointFail?.status, "verified", `${ruleId} joint fail`);
    assert.equal(jointFail?.result, false, `${ruleId} joint fail result`);
  }

  const earnedIncomeStates = [
    "CA",
    "DC",
    "IN",
    "MD",
    "NM",
    "PA",
    "VA",
  ] as const;
  for (const st of earnedIncomeStates) {
    const ruleId = `fr_state_${st.toLowerCase()}_tax_eitc_earned_income`;
    const pos = await calculateProgramRules(
      {
        rules: set,
        scope: { jurisdiction: st, rulesInForceOn: "2025-06-15" },
        solverTimeoutMs: 2000,
      },
      "Earned Income Tax Credit",
      confirmedFacts({ earnedIncome: 100 }),
    );
    const posCheck = pos.result.sourceAxioms.find(
      (item) => item.ruleId === ruleId,
    );
    assert.equal(posCheck?.status, "verified", `${ruleId} positive pass`);
    assert.equal(posCheck?.result, true, `${ruleId} positive pass result`);
    assert.ok(posCheck?.proof?.scriptSha256, `${ruleId} Z3 proof hash`);

    const zero = await calculateProgramRules(
      {
        rules: set,
        scope: { jurisdiction: st, rulesInForceOn: "2025-06-15" },
        solverTimeoutMs: 2000,
      },
      "Earned Income Tax Credit",
      confirmedFacts({ earnedIncome: 0 }),
    );
    const zeroCheck = zero.result.sourceAxioms.find(
      (item) => item.ruleId === ruleId,
    );
    assert.equal(zeroCheck?.status, "verified", `${ruleId} zero fail`);
    assert.equal(zeroCheck?.result, false, `${ruleId} zero fail result`);
  }

  const yctcPass = await calculateProgramRules(
    {
      rules: set,
      scope: { jurisdiction: "CA", rulesInForceOn: "2025-06-15" },
      solverTimeoutMs: 2000,
    },
    "Child Tax Credit",
    confirmedFacts({ qualifyingChildrenUnderAge6: 1 }),
  );
  const yctcPassCheck = yctcPass.result.sourceAxioms.find(
    (item) => item.ruleId === "fr_state_ca_tax_ctc_yctc_qualifying_child",
  );
  assert.equal(yctcPassCheck?.status, "verified");
  assert.equal(yctcPassCheck?.result, true);
  assert.ok(yctcPassCheck?.proof?.scriptSha256);

  const yctcFail = await calculateProgramRules(
    {
      rules: set,
      scope: { jurisdiction: "CA", rulesInForceOn: "2025-06-15" },
      solverTimeoutMs: 2000,
    },
    "Child Tax Credit",
    confirmedFacts({
      numberOfQualifyingChildren: 1,
      qualifyingChildrenUnderAge6: 0,
    }),
  );
  const yctcFailCheck = yctcFail.result.sourceAxioms.find(
    (item) => item.ruleId === "fr_state_ca_tax_ctc_yctc_qualifying_child",
  );
  assert.equal(yctcFailCheck?.status, "verified");
  assert.equal(yctcFailCheck?.result, false);

  // Representative newly-resolved undated rules across federal, state, and municipal/county families
  const vitaPass = await calculateProgramRules(
    {
      rules: set,
      scope: { jurisdiction: "US", rulesInForceOn: "2025-10-01" },
      solverTimeoutMs: 2000,
    },
    "VITA",
    confirmedFacts({ cert_tier_level: 2, required_tier_level: 2 }),
  );
  const vitaCheck = vitaPass.result.sourceAxioms.find(
    (item) => item.ruleId === "tax_vita_001",
  );
  assert.equal(vitaCheck?.status, "verified");
  assert.equal(vitaCheck?.result, true);

  const phlBsrpPass = await calculateProgramRules(
    {
      rules: set,
      scope: { jurisdiction: "PHL", rulesInForceOn: "2025-10-01" },
      solverTimeoutMs: 2000,
    },
    "Philadelphia Basic Systems Repair Program",
    confirmedFacts({
      grossAnnualIncomeCents: 4000000,
      ami100PctCents: 8000000,
    }),
  );
  const phlBsrpCheck = phlBsrpPass.result.sourceAxioms.find(
    (item) => item.ruleId === "fr_phl_bsrp_income_ami80",
  );
  assert.equal(phlBsrpCheck?.status, "verified");
  assert.equal(phlBsrpCheck?.result, true);

  const cookFreezePass = await calculateProgramRules(
    {
      rules: set,
      scope: { jurisdiction: "COOK", rulesInForceOn: "2025-10-01" },
      solverTimeoutMs: 2000,
    },
    "Cook County senior freeze",
    confirmedFacts({ grossAnnualIncomeCents: 6000000 }),
  );
  const cookFreezeCheck = cookFreezePass.result.sourceAxioms.find(
    (item) => item.ruleId === "fr_chi_cook_senior_freeze_income",
  );
  assert.equal(cookFreezeCheck?.status, "verified");
  assert.equal(cookFreezeCheck?.result, true);
});

function dayBefore(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function dayAfter(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

test("newly dated federal, state, and municipal rule families enforce pass, fail, and pre-effective-date boundaries", async () => {
  const set = new RuleSet(jawnarchPolicyPackage().rules);

  const cases: {
    jurisdiction: string;
    program: string;
    ruleId: string;
    effectiveFrom: string;
    pass: Facts;
    fail: Facts;
  }[] = [
    // Federal newly dated families
    {
      jurisdiction: "US",
      program: "Summer EBT",
      ruleId: "fr_fed_sebt_age_6to18",
      effectiveFrom: "2024-01-01",
      pass: { childAge: 18 },
      fail: { childAge: 5 },
    },
    {
      jurisdiction: "US",
      program: "Summer EBT",
      ruleId: "fr_fed_sebt_income_185",
      effectiveFrom: "2024-01-01",
      pass: { monthlyGrossIncome: 185000, federalPovertyLevel: 100000 },
      fail: { monthlyGrossIncome: 185001, federalPovertyLevel: 100000 },
    },
    {
      jurisdiction: "US",
      program: "Summer EBT",
      ruleId: "fr_fed_sebt_categorical",
      effectiveFrom: "2024-01-01",
      pass: {
        nslpFreeEligible: false,
        nslpReducedEligible: false,
        snapEnrolled: true,
        tanfEnrolled: false,
      },
      fail: {
        nslpFreeEligible: false,
        nslpReducedEligible: false,
        snapEnrolled: false,
        tanfEnrolled: false,
      },
    },
    {
      jurisdiction: "US",
      program: "National School Lunch Program",
      ruleId: "fr_fed_nslp_free_130",
      effectiveFrom: "1981-07-01",
      pass: {
        annualHouseholdIncome: 1300000,
        annualFederalPovertyLevel: 1000000,
      },
      fail: {
        annualHouseholdIncome: 1300001,
        annualFederalPovertyLevel: 1000000,
      },
    },
    {
      jurisdiction: "US",
      program: "National School Lunch Program",
      ruleId: "fr_fed_nslp_reduced_185",
      effectiveFrom: "1981-07-01",
      pass: {
        annualHouseholdIncome: 1850000,
        annualFederalPovertyLevel: 1000000,
      },
      fail: {
        annualHouseholdIncome: 1850001,
        annualFederalPovertyLevel: 1000000,
      },
    },
    {
      jurisdiction: "US",
      program: "National School Lunch Program",
      ruleId: "fr_fed_nslp_direct_cert",
      effectiveFrom: "2004-07-01",
      pass: { snapEnrolled: true, tanfEnrolled: false, fdpirEnrolled: false },
      fail: { snapEnrolled: false, tanfEnrolled: false, fdpirEnrolled: false },
    },
    {
      jurisdiction: "US",
      program: "Section 8 Housing Choice Voucher",
      ruleId: "fr_fed_section8_income_50ami",
      effectiveFrom: "1999-10-01",
      pass: { annualGrossIncome: 5000000, areaMedianIncome: 10000000 },
      fail: { annualGrossIncome: 5000001, areaMedianIncome: 10000000 },
    },
    {
      jurisdiction: "US",
      program: "Section 8 Housing Choice Voucher",
      ruleId: "fr_fed_section8_eli_preference",
      effectiveFrom: "1999-10-01",
      pass: { annualGrossIncome: 3000000, areaMedianIncome: 10000000 },
      fail: { annualGrossIncome: 3000001, areaMedianIncome: 10000000 },
    },
    {
      jurisdiction: "US",
      program: "Section 8 Housing Choice Voucher",
      ruleId: "fr_fed_section8_citizenship",
      effectiveFrom: "1995-06-19",
      pass: { eligibleMemberCount: 1 },
      fail: { eligibleMemberCount: 0 },
    },
    {
      jurisdiction: "US",
      program: "Lifeline",
      ruleId: "fr_fed_lifeline_income_135",
      effectiveFrom: "2016-12-02",
      pass: {
        annualHouseholdIncome: 1350000,
        annualFederalPovertyLevel: 1000000,
      },
      fail: {
        annualHouseholdIncome: 1350001,
        annualFederalPovertyLevel: 1000000,
      },
    },
    {
      jurisdiction: "US",
      program: "Lifeline",
      ruleId: "fr_fed_lifeline_adjunct",
      effectiveFrom: "2016-12-02",
      pass: {
        snapEnrolled: true,
        medicaidEnrolled: false,
        ssiEnrolled: false,
        fphaEnrolled: false,
        veteransPensionEnrolled: false,
        isEligible: true,
      },
      fail: {
        snapEnrolled: true,
        medicaidEnrolled: false,
        ssiEnrolled: false,
        fphaEnrolled: false,
        veteransPensionEnrolled: false,
        isEligible: false,
      },
    },
    {
      jurisdiction: "US",
      program: "Child care assistance (CCDF)",
      ruleId: "fr_fed_ccdf_income_85smi",
      effectiveFrom: "2016-11-29",
      pass: { monthlyGrossIncome: 850000, stateMedianIncome: 1000000 },
      fail: { monthlyGrossIncome: 850001, stateMedianIncome: 1000000 },
    },
    {
      jurisdiction: "US",
      program: "WIC",
      ruleId: "fr_fed_wic_adjunct_eligibility",
      effectiveFrom: "1989-11-10",
      pass: {
        snapEnrolled: false,
        tanfEnrolled: false,
        medicaidEnrolled: false,
        chipEnrolled: true,
        wicIncomeEligible: true,
      },
      fail: {
        snapEnrolled: false,
        tanfEnrolled: false,
        medicaidEnrolled: false,
        chipEnrolled: true,
        wicIncomeEligible: false,
      },
    },
    {
      jurisdiction: "US",
      program: "WIC",
      ruleId: "fr_fed_wic_income_185",
      effectiveFrom: "1989-11-10",
      pass: { monthlyGrossIncome: 185000, federalPovertyLevel: 100000 },
      fail: { monthlyGrossIncome: 185001, federalPovertyLevel: 100000 },
    },
    {
      jurisdiction: "US",
      program: "CHIP",
      ruleId: "fr_fed_chip_income_200",
      effectiveFrom: "1997-10-01",
      pass: { monthlyGrossIncome: 200000, federalPovertyLevel: 100000 },
      fail: { monthlyGrossIncome: 200001, federalPovertyLevel: 100000 },
    },
    {
      jurisdiction: "US",
      program: "LIHEAP",
      ruleId: "fr_fed_liheap_income_150",
      effectiveFrom: "1981-10-01",
      pass: { monthlyGrossIncome: 150000, federalPovertyLevel: 100000 },
      fail: { monthlyGrossIncome: 150001, federalPovertyLevel: 100000 },
    },
    {
      jurisdiction: "US",
      program: "TANF",
      ruleId: "fr_fed_tanf_lifetime_limit",
      effectiveFrom: "1996-10-01",
      pass: { tanfCountableMonths: 60 },
      fail: { tanfCountableMonths: 61 },
    },
    {
      jurisdiction: "US",
      program: "SSI",
      ruleId: "fr_fed_ssi_individual_fbr_fy2025",
      effectiveFrom: "2025-01-01",
      pass: { countableMonthlyIncomeCents: 96700 },
      fail: { countableMonthlyIncomeCents: 96701 },
    },
    {
      jurisdiction: "US",
      program: "American Opportunity Tax Credit",
      ruleId: "fr_tax_aoc_magi_ceiling",
      effectiveFrom: "2009-01-01",
      pass: { adjustedGrossIncome: 18000000 },
      fail: { adjustedGrossIncome: 18000001 },
    },
    {
      jurisdiction: "US",
      program: "Child and Dependent Care Credit",
      ruleId: "fr_tax_dependent_care_expense_cap",
      effectiveFrom: "2013-01-01",
      pass: { qualifiedDependentCareExpenses: 600000 },
      fail: { qualifiedDependentCareExpenses: 600001 },
    },
    {
      jurisdiction: "US",
      program: "Lifetime Learning Credit",
      ruleId: "fr_tax_llc_magi_ceiling",
      effectiveFrom: "2021-01-01",
      pass: { adjustedGrossIncome: 18000000 },
      fail: { adjustedGrossIncome: 18000001 },
    },
    {
      jurisdiction: "US",
      program: "Saver’s Credit",
      ruleId: "fr_tax_savers_credit_filer_age",
      effectiveFrom: "2007-01-01",
      pass: { filerAge: 18 },
      fail: { filerAge: 17 },
    },
    {
      jurisdiction: "US",
      program: "Cross-program enrollment",
      ruleId: "fr_fed_cross_chip_eligible",
      effectiveFrom: "2014-01-01",
      pass: {
        chipEligible: true,
        childrenUnder19: 1,
        percentOfFpl: 200,
        chipFplThresholdPct: 200,
      },
      fail: {
        chipEligible: true,
        childrenUnder19: 1,
        percentOfFpl: 201,
        chipFplThresholdPct: 200,
      },
    },

    // State WIC CHIP adjunct, CCDF, CHIP, TANF, LIHEAP, Medicaid, and SNAP families
    ...(["DC", "MD", "NM", "PA", "VA"] as const).map((st) => ({
      jurisdiction: st,
      program: "WIC",
      ruleId: `fr_${st.toLowerCase()}_wic_chip_adjunct_eligibility`,
      effectiveFrom: "2024-10-01",
      pass: { chipEnrolled: true, wicIncomeEligible: true },
      fail: { chipEnrolled: true, wicIncomeEligible: false },
    })),
    {
      jurisdiction: "MD",
      program: "Child care assistance (CCDF)",
      ruleId: "fr_md_ccap_income_300fpl",
      effectiveFrom: "2024-10-01",
      pass: { monthlyGrossIncome: 300000, federalPovertyLevel: 100000 },
      fail: { monthlyGrossIncome: 300001, federalPovertyLevel: 100000 },
    },
    {
      jurisdiction: "PA",
      program: "CHIP",
      ruleId: "fr_pa_chip_income_300fpl",
      effectiveFrom: "2024-10-01",
      pass: { monthlyGrossIncome: 300000, federalPovertyLevel: 100000 },
      fail: { monthlyGrossIncome: 300001, federalPovertyLevel: 100000 },
    },
    {
      jurisdiction: "DC",
      program: "TANF",
      ruleId: "fr_dc_tanf_time_limit_60",
      effectiveFrom: "1996-10-01",
      pass: { totalTanfMonthsReceived: 59 },
      fail: { totalTanfMonthsReceived: 60 },
    },
    {
      jurisdiction: "MD",
      program: "TANF",
      ruleId: "fr_md_tanf_income_200fpl",
      effectiveFrom: "2024-10-01",
      pass: { monthlyGrossIncome: 200000, federalPovertyLevel: 100000 },
      fail: { monthlyGrossIncome: 200001, federalPovertyLevel: 100000 },
    },
    ...(
      [
        ["CA", "LIHEAP", "fr_ca_liheap_60smi"],
        ["DC", "LIHEAP", "fr_dc_liheap_60smi"],
        ["IL", "LIHEAP", "fr_il_liheap_60smi"],
        ["IN", "LIHEAP", "fr_in_eap_60smi"],
        ["MD", "LIHEAP", "fr_md_ohep_60smi"],
        [
          "MD",
          "Maryland Office of Home Energy Programs",
          "fr_md_ohep_60smi_md_program",
        ],
        ["NM", "LIHEAP", "fr_nm_liheap_60smi"],
        ["NY", "LIHEAP", "fr_ny_liheap_60smi"],
        ["PA", "LIHEAP", "fr_pa_liheap_60smi_pa_program"],
        ["VA", "LIHEAP", "fr_va_liheap_60smi"],
      ] as const
    ).map(([jurisdiction, program, ruleId]) => ({
      jurisdiction,
      program,
      ruleId,
      effectiveFrom: "2024-10-01",
      pass: { grossIncomeCents: 600000, smiMonthlyCents: 1000000 },
      fail: { grossIncomeCents: 600001, smiMonthlyCents: 1000000 },
    })),
    ...(
      [
        ["DC", "fr_dc_medicaid_magi_138fpl", "2014-01-01"],
        ["IN", "fr_in_medicaid_magi_138fpl", "2015-02-01"],
        ["MI", "fr_mi_medicaid_magi_138fpl", "2014-04-01"],
        ["NM", "fr_nm_medicaid_magi_138fpl", "2014-01-01"],
        ["UT", "fr_ut_medicaid_magi_138fpl", "2020-01-01"],
        ["VA", "fr_va_medicaid_magi_138fpl", "2019-01-01"],
      ] as const
    ).map(([jurisdiction, ruleId, effectiveFrom]) => ({
      jurisdiction,
      program: "Medicaid",
      ruleId,
      effectiveFrom,
      pass: { magiIncome: 138000, federalPovertyLevel: 100000 },
      fail: { magiIncome: 138001, federalPovertyLevel: 100000 },
    })),
    ...(
      [
        ["CA", "fr_ca_snap_gross_income_200fpl", 200000],
        ["DC", "fr_dc_snap_gross_income_200fpl", 200000],
        ["IN", "fr_in_snap_gross_income_130fpl", 130000],
        ["MD", "fr_md_snap_gross_income_200fpl", 200000],
        ["MI", "fr_mi_snap_gross_income_bbce_200fpl", 200000],
        ["NM", "fr_nm_snap_gross_income_165fpl", 165000],
        ["UT", "fr_ut_snap_gross_income_130fpl", 130000],
        ["VA", "fr_va_snap_gross_income_200fpl", 200000],
      ] as const
    ).map(([jurisdiction, ruleId, limit]) => ({
      jurisdiction,
      program: "SNAP",
      ruleId,
      effectiveFrom: "2024-10-01",
      pass: { monthlyGrossIncome: limit, federalPovertyLevel: 100000 },
      fail: { monthlyGrossIncome: limit + 1, federalPovertyLevel: 100000 },
    })),

    // Chicago & Cook County newly dated families
    {
      jurisdiction: "CHI",
      program: "Chicago CityKey",
      ruleId: "fr_chi_citykey_residency",
      effectiveFrom: "2017-04-19",
      pass: { isChicagoResident: true },
      fail: { isChicagoResident: false },
    },
    {
      jurisdiction: "CHI",
      program: "Chicago CityKey",
      ruleId: "fr_chi_citykey_guardian_consent",
      effectiveFrom: "2017-04-19",
      pass: { age: 13, guardianConsentPresent: true },
      fail: { age: 13, guardianConsentPresent: false },
    },
    {
      jurisdiction: "CHI",
      program: "Chicago Utility Billing Relief",
      ruleId: "fr_chi_ubr_residency",
      effectiveFrom: "2020-01-01",
      pass: { isChicagoResident: true },
      fail: { isChicagoResident: false },
    },
    {
      jurisdiction: "CHI",
      program: "Chicago Utility Billing Relief",
      ruleId: "fr_chi_ubr_account_holder",
      effectiveFrom: "2020-01-01",
      pass: { hasWaterSewerAccount: true },
      fail: { hasWaterSewerAccount: false },
    },
    {
      jurisdiction: "CHI",
      program: "Chicago emergency aid",
      ruleId: "fr_chi_emergency_aid_residency",
      effectiveFrom: "2025-01-01",
      pass: { isChicagoResident: true },
      fail: { isChicagoResident: false },
    },
    {
      jurisdiction: "COOK",
      program: "Cook County disability exemption",
      ruleId: "fr_chi_cook_disability_exemption_owner_occupied",
      effectiveFrom: "2007-01-01",
      pass: { isOwnerOccupied: true },
      fail: { isOwnerOccupied: false },
    },
    {
      jurisdiction: "COOK",
      program: "Cook County homeowner exemption",
      ruleId: "fr_chi_cook_homeowner_exemption_owner_occupied",
      effectiveFrom: "1994-01-01",
      pass: { isOwnerOccupied: true },
      fail: { isOwnerOccupied: false },
    },
    {
      jurisdiction: "COOK",
      program: "Cook County senior exemption",
      ruleId: "fr_chi_cook_senior_exemption_age",
      effectiveFrom: "2018-01-01",
      pass: { age: 65 },
      fail: { age: 64 },
    },
    {
      jurisdiction: "COOK",
      program: "Cook County senior freeze",
      ruleId: "fr_chi_cook_senior_freeze_years",
      effectiveFrom: "2018-01-01",
      pass: { yearsAtResidence: 1 },
      fail: { yearsAtResidence: 0 },
    },

    // Philadelphia newly dated families (all 8 programs)
    {
      jurisdiction: "PHL",
      program: "Philadelphia Basic Systems Repair Program",
      ruleId: "fr_phl_bsrp_ownership_min",
      effectiveFrom: "2024-07-01",
      pass: { yearsOwned: 1 },
      fail: { yearsOwned: 0 },
    },
    {
      jurisdiction: "PHL",
      program: "Philadelphia City ID",
      ruleId: "fr_phl_city_id_guardian_consent",
      effectiveFrom: "2019-04-04",
      pass: { age: 13, guardianConsentPresent: true },
      fail: { age: 13, guardianConsentPresent: false },
    },
    {
      jurisdiction: "PHL",
      program: "Philadelphia Homestead Exemption",
      ruleId: "fr_phl_homestead_exemption_amount",
      effectiveFrom: "2023-01-01",
      pass: { homesteadExemptionCents: 10000000 },
      fail: { homesteadExemptionCents: 8000000 },
    },
    {
      jurisdiction: "PHL",
      program: "Philadelphia Longtime Owner Occupants Program",
      ruleId: "fr_phl_loop_ownership_years",
      effectiveFrom: "2014-01-01",
      pass: { yearsOwned: 10 },
      fail: { yearsOwned: 9 },
    },
    {
      jurisdiction: "PHL",
      program: "Philadelphia SPLASH utility assistance",
      ruleId: "fr_phl_splash_income_150fpl",
      effectiveFrom: "2017-07-01",
      pass: { grossMonthlyIncomeCents: 150000, fplMonthlyCents: 100000 },
      fail: { grossMonthlyIncomeCents: 150001, fplMonthlyCents: 100000 },
    },
    {
      jurisdiction: "PHL",
      program: "Philadelphia Utility Emergency Services Fund",
      ruleId: "fr_phl_uesf_income_175fpl",
      effectiveFrom: "2024-10-01",
      pass: {
        receivesSnapTanfSsi: false,
        grossMonthlyIncomeCents: 175000,
        fplMonthlyCents: 100000,
      },
      fail: {
        receivesSnapTanfSsi: false,
        grossMonthlyIncomeCents: 175001,
        fplMonthlyCents: 100000,
      },
    },
    {
      jurisdiction: "PHL",
      program: "Philadelphia property tax freeze",
      ruleId: "fr_phl_tax_freeze_income",
      effectiveFrom: "2018-01-01",
      pass: { grossAnnualIncomeCents: 3350000 },
      fail: { grossAnnualIncomeCents: 3350001 },
    },
    {
      jurisdiction: "PHL",
      program: "Philadelphia wage tax refund",
      ruleId: "fr_phl_wage_tax_refund_income",
      effectiveFrom: "2016-01-01",
      pass: { grossAnnualIncomeCents: 1506000, fplCents: 1506000 },
      fail: { grossAnnualIncomeCents: 1506001, fplCents: 1506000 },
    },
  ];

  for (const item of cases) {
    const passRun = await calculateProgramRules(
      {
        rules: set,
        scope: {
          jurisdiction: item.jurisdiction,
          rulesInForceOn: item.effectiveFrom,
        },
        solverTimeoutMs: 2000,
      },
      item.program,
      confirmedFacts(item.pass),
    );
    const passCheck = passRun.result.sourceAxioms.find(
      (axiom) => axiom.ruleId === item.ruleId,
    );
    assert.equal(passCheck?.status, "verified", `${item.ruleId} pass verified`);
    assert.equal(passCheck?.result, true, `${item.ruleId} pass result`);
    assert.ok(passCheck?.proof?.scriptSha256, `${item.ruleId} pass proof`);

    const failRun = await calculateProgramRules(
      {
        rules: set,
        scope: {
          jurisdiction: item.jurisdiction,
          rulesInForceOn: item.effectiveFrom,
        },
        solverTimeoutMs: 2000,
      },
      item.program,
      confirmedFacts(item.fail),
    );
    const failCheck = failRun.result.sourceAxioms.find(
      (axiom) => axiom.ruleId === item.ruleId,
    );
    assert.equal(failCheck?.status, "verified", `${item.ruleId} fail verified`);
    assert.equal(failCheck?.result, false, `${item.ruleId} fail result`);
    assert.ok(failCheck?.proof?.scriptSha256, `${item.ruleId} fail proof`);

    const beforeRun = await calculateProgramRules(
      {
        rules: set,
        scope: {
          jurisdiction: item.jurisdiction,
          rulesInForceOn: dayBefore(item.effectiveFrom),
        },
        solverTimeoutMs: 2000,
      },
      item.program,
      confirmedFacts(item.pass),
    );
    assert.equal(
      beforeRun.result.sourceAxioms.find(
        (axiom) => axiom.ruleId === item.ruleId,
      ),
      undefined,
      `${item.ruleId} excluded before ${item.effectiveFrom}`,
    );
  }
});

test("captured rules with an effective.to date verify with Z3 on their final active day and stop applying the day after", async () => {
  const pkg = jawnarchPolicyPackage();
  const set = new RuleSet(pkg.rules);

  const testCases: {
    jurisdiction: string;
    program: string;
    ruleId: string;
    effectiveTo: string;
    nextEffectiveTo?: string;
    pass: Facts;
    fail: Facts;
  }[] = [
    // Federal single-version expiring rules
    {
      jurisdiction: "US",
      program: "American Opportunity Tax Credit",
      ruleId: "fr_fed_aotc_income_phaseout",
      effectiveTo: "2024-12-31",
      pass: { filingStatus: "single", annualMAGI: 8999999 },
      fail: { filingStatus: "single", annualMAGI: 9000000 },
    },
    {
      jurisdiction: "US",
      program: "Child and Dependent Care Credit",
      ruleId: "fr_fed_cdcc_qualifying_expenses",
      effectiveTo: "2024-12-31",
      pass: { qualifyingExpenses: 600000 },
      fail: { qualifyingExpenses: 600001 },
    },
    {
      jurisdiction: "US",
      program: "Child Tax Credit",
      ruleId: "fr_tax_ctc_qualifying_child_count",
      effectiveTo: "2025-12-31",
      pass: { numberOfQualifyingChildren: 1 },
      fail: { numberOfQualifyingChildren: 0 },
    },
    {
      jurisdiction: "US",
      program: "Saver’s Credit",
      ruleId: "fr_tax_savers_credit_agi_ceiling",
      effectiveTo: "2025-12-31",
      pass: { filingStatus: "single", adjustedGrossIncome: 3950000 },
      fail: { filingStatus: "single", adjustedGrossIncome: 3950001 },
    },

    // State single-version expiring rules (CA CTC/YCTC, CA/MI EITC, and TY2025 state EITC families)
    {
      jurisdiction: "CA",
      program: "Child Tax Credit",
      ruleId: "fr_state_ca_tax_ctc_yctc_agi_ceiling",
      effectiveTo: "2025-12-31",
      pass: { adjustedGrossIncome: 3290000 },
      fail: { adjustedGrossIncome: 3290001 },
    },
    {
      jurisdiction: "CA",
      program: "Child Tax Credit",
      ruleId: "fr_state_ca_tax_ctc_yctc_qualifying_child",
      effectiveTo: "2025-12-31",
      pass: { qualifyingChildrenUnderAge6: 1 },
      fail: { qualifyingChildrenUnderAge6: 0 },
    },
    {
      jurisdiction: "CA",
      program: "Earned Income Tax Credit",
      ruleId: "fr_state_ca_tax_eitc_agi_ceiling",
      effectiveTo: "2024-12-31",
      pass: { adjustedGrossIncome: 3195000 },
      fail: { adjustedGrossIncome: 3195001 },
    },
    {
      jurisdiction: "MI",
      program: "Earned Income Tax Credit",
      ruleId: "fr_state_mi_tax_eitc_earned_income",
      effectiveTo: "2022-12-31",
      pass: { earnedIncome: 1 },
      fail: { earnedIncome: 0 },
    },
    ...(["DC", "IN", "MD", "MI", "NM", "PA", "VA"] as const).map((st) => ({
      jurisdiction: st,
      program: "Earned Income Tax Credit",
      ruleId: `fr_state_${st.toLowerCase()}_tax_eitc_agi_ceiling`,
      effectiveTo: "2025-12-31",
      pass: {
        adjustedGrossIncome: 6155499,
        filingStatus: "single",
        qualifyingChildCount: 3,
      },
      fail: {
        adjustedGrossIncome: 6155500,
        filingStatus: "single",
        qualifyingChildCount: 3,
      },
    })),
    ...(["CA", "DC", "IN", "MD", "NM", "PA", "VA"] as const).map((st) => ({
      jurisdiction: st,
      program: "Earned Income Tax Credit",
      ruleId: `fr_state_${st.toLowerCase()}_tax_eitc_earned_income`,
      effectiveTo: "2025-12-31",
      pass: { earnedIncome: 1 },
      fail: { earnedIncome: 0 },
    })),

    // Multi-version expiring education-credit rules (TY2024 rolls to TY2025; TY2025 expires completely)
    ...(
      [
        ["American Opportunity Tax Credit", "aotc"],
        ["Lifetime Learning Credit", "llc"],
      ] as const
    ).flatMap(([program, prefix]) => [
      {
        jurisdiction: "US",
        program,
        ruleId: `${prefix}.income_within_limit`,
        effectiveTo: "2024-12-31",
        nextEffectiveTo: "2025-12-31",
        pass: { filingStatus: "married_joint", annualMAGI: 17999999 },
        fail: { filingStatus: "married_joint", annualMAGI: 18000000 },
      },
      {
        jurisdiction: "US",
        program,
        ruleId: `${prefix}.income_within_limit`,
        effectiveTo: "2025-12-31",
        pass: { filingStatus: "married_joint", annualMAGI: 17999999 },
        fail: { filingStatus: "married_joint", annualMAGI: 18000000 },
      },
      {
        jurisdiction: "US",
        program,
        ruleId: `${prefix}.in_phaseout_range`,
        effectiveTo: "2024-12-31",
        nextEffectiveTo: "2025-12-31",
        pass: { filingStatus: "single", annualMAGI: 8000001 },
        fail: { filingStatus: "single", annualMAGI: 8000000 },
      },
      {
        jurisdiction: "US",
        program,
        ruleId: `${prefix}.in_phaseout_range`,
        effectiveTo: "2025-12-31",
        pass: { filingStatus: "single", annualMAGI: 8000001 },
        fail: { filingStatus: "single", annualMAGI: 8000000 },
      },
    ]),
  ];

  // Confirm 100% of active expiring test rules in the captured package are covered
  const activeExpiringTests = pkg.rules.filter(
    (rule) =>
      rule.status === "active" &&
      rule.kind === "test" &&
      rule.effective.to !== undefined,
  );
  const testedKeys = new Set(
    testCases.map(
      (item) => `${item.ruleId}@${item.jurisdiction}@${item.effectiveTo}`,
    ),
  );
  const actualTestKeys = new Set(
    activeExpiringTests.map(
      (rule) => `${rule.id}@${rule.jurisdiction}@${rule.effective.to}`,
    ),
  );
  assert.deepEqual(
    testedKeys,
    actualTestKeys,
    "every active captured test rule with effective.to must have a post-expiration boundary check",
  );

  for (const item of testCases) {
    const resolvedEnd = set.resolve(item.ruleId, {
      jurisdiction: item.jurisdiction,
      rulesInForceOn: item.effectiveTo,
    });
    assert.equal(
      resolvedEnd.rule.effective.to,
      item.effectiveTo,
      `${item.ruleId} resolves on final active day ${item.effectiveTo}`,
    );

    const passRun = await calculateProgramRules(
      {
        rules: set,
        scope: {
          jurisdiction: item.jurisdiction,
          rulesInForceOn: item.effectiveTo,
        },
        solverTimeoutMs: 2000,
      },
      item.program,
      confirmedFacts(item.pass),
    );
    const passCheck = passRun.result.sourceAxioms.find(
      (axiom) =>
        axiom.ruleId === item.ruleId && axiom.effective.to === item.effectiveTo,
    );
    assert.equal(
      passCheck?.status,
      "verified",
      `${item.ruleId} pass verified on ${item.effectiveTo}`,
    );
    assert.equal(
      passCheck?.result,
      true,
      `${item.ruleId} pass result on ${item.effectiveTo}`,
    );
    assert.ok(
      passCheck?.proof?.scriptSha256,
      `${item.ruleId} Z3 proof script hash on ${item.effectiveTo}`,
    );
    assert.ok(
      passCheck?.proof?.ruleSetHash,
      `${item.ruleId} Z3 proof ruleset hash on ${item.effectiveTo}`,
    );
    assert.ok(
      passCheck?.proof?.rulesUsed.includes(item.ruleId),
      `${item.ruleId} recorded in Z3 proof rulesUsed on ${item.effectiveTo}`,
    );

    const failRun = await calculateProgramRules(
      {
        rules: set,
        scope: {
          jurisdiction: item.jurisdiction,
          rulesInForceOn: item.effectiveTo,
        },
        solverTimeoutMs: 2000,
      },
      item.program,
      confirmedFacts(item.fail),
    );
    const failCheck = failRun.result.sourceAxioms.find(
      (axiom) =>
        axiom.ruleId === item.ruleId && axiom.effective.to === item.effectiveTo,
    );
    assert.equal(
      failCheck?.status,
      "verified",
      `${item.ruleId} fail verified on ${item.effectiveTo}`,
    );
    assert.equal(
      failCheck?.result,
      false,
      `${item.ruleId} fail result on ${item.effectiveTo}`,
    );
    assert.ok(
      failCheck?.proof?.scriptSha256,
      `${item.ruleId} Z3 fail proof script hash on ${item.effectiveTo}`,
    );
    assert.ok(
      failCheck?.proof?.rulesUsed.includes(item.ruleId),
      `${item.ruleId} recorded in Z3 fail proof rulesUsed on ${item.effectiveTo}`,
    );

    const expiredDate = dayAfter(item.effectiveTo);
    const afterRun = await calculateProgramRules(
      {
        rules: set,
        scope: {
          jurisdiction: item.jurisdiction,
          rulesInForceOn: expiredDate,
        },
        solverTimeoutMs: 2000,
      },
      item.program,
      confirmedFacts(item.pass),
    );
    assert.equal(
      afterRun.result.sourceAxioms.find(
        (axiom) =>
          axiom.ruleId === item.ruleId &&
          axiom.effective.to === item.effectiveTo,
      ),
      undefined,
      `${item.ruleId} (ending ${item.effectiveTo}) excluded on ${expiredDate}`,
    );

    if (item.nextEffectiveTo) {
      const nextResolved = set.resolve(item.ruleId, {
        jurisdiction: item.jurisdiction,
        rulesInForceOn: expiredDate,
      });
      assert.equal(
        nextResolved.rule.effective.to,
        item.nextEffectiveTo,
        `${item.ruleId} rolls over to ${item.nextEffectiveTo} version on ${expiredDate}`,
      );
    } else {
      assert.equal(
        afterRun.result.sourceAxioms.find(
          (axiom) => axiom.ruleId === item.ruleId,
        ),
        undefined,
        `${item.ruleId} has no active version on ${expiredDate}`,
      );
      assert.throws(
        () =>
          set.resolve(item.ruleId, {
            jurisdiction: item.jurisdiction,
            rulesInForceOn: expiredDate,
          }),
        (error: unknown) =>
          error instanceof RuleError && error.code === "no_rule",
        `${item.ruleId} RuleSet.resolve rejects expired date ${expiredDate}`,
      );
    }
  }

  // Also verify every active expiring parameter rule (e.g. education_credit phaseout parameters)
  const activeExpiringParams = pkg.rules.filter(
    (rule) =>
      rule.status === "active" &&
      rule.kind === "parameter" &&
      rule.effective.to !== undefined,
  );
  assert.ok(
    activeExpiringParams.length > 0,
    "expected active expiring parameter rules in captured package",
  );
  for (const param of activeExpiringParams) {
    const endDate = param.effective.to!;
    const resolvedEnd = set.resolve(param.id, {
      jurisdiction: param.jurisdiction,
      rulesInForceOn: endDate,
    });
    assert.equal(
      resolvedEnd.rule.effective.to,
      endDate,
      `${param.id} parameter resolves on final active day ${endDate}`,
    );

    const expiredDate = dayAfter(endDate);
    const hasSuccessor = activeExpiringParams.some(
      (other) =>
        other.id === param.id &&
        other.jurisdiction === param.jurisdiction &&
        other.effective.from <= expiredDate &&
        (!other.effective.to || other.effective.to >= expiredDate),
    );
    if (hasSuccessor) {
      const nextResolved = set.resolve(param.id, {
        jurisdiction: param.jurisdiction,
        rulesInForceOn: expiredDate,
      });
      assert.notEqual(
        nextResolved.rule.effective.to,
        endDate,
        `${param.id} (ending ${endDate}) is replaced on ${expiredDate}`,
      );
    } else {
      assert.throws(
        () =>
          set.resolve(param.id, {
            jurisdiction: param.jurisdiction,
            rulesInForceOn: expiredDate,
          }),
        (error: unknown) =>
          error instanceof RuleError && error.code === "no_rule",
        `${param.id} parameter excluded after ${endDate}`,
      );
    }
  }
});

test("saved program-rule eligibility calculations replay cleanly after their governing rules expire", async () => {
  const pkg = jawnarchPolicyPackage();
  const set = new RuleSet(pkg.rules);

  const scenarios: {
    jurisdiction: string;
    program: string;
    ruleId: string;
    effectiveTo: string;
    nextEffectiveTo?: string;
    facts: Facts;
  }[] = [
    {
      jurisdiction: "US",
      program: "American Opportunity Tax Credit",
      ruleId: "fr_fed_aotc_income_phaseout",
      effectiveTo: "2024-12-31",
      facts: { filingStatus: "single", annualMAGI: 8999999 },
    },
    {
      jurisdiction: "CA",
      program: "Child Tax Credit",
      ruleId: "fr_state_ca_tax_ctc_yctc_agi_ceiling",
      effectiveTo: "2025-12-31",
      facts: { adjustedGrossIncome: 3290000 },
    },
    {
      jurisdiction: "MD",
      program: "Earned Income Tax Credit",
      ruleId: "fr_state_md_tax_eitc_agi_ceiling",
      effectiveTo: "2025-12-31",
      facts: {
        adjustedGrossIncome: 6155499,
        filingStatus: "single",
        qualifyingChildCount: 3,
      },
    },
    {
      jurisdiction: "US",
      program: "American Opportunity Tax Credit",
      ruleId: "aotc.income_within_limit",
      effectiveTo: "2024-12-31",
      nextEffectiveTo: "2025-12-31",
      facts: { filingStatus: "married_joint", annualMAGI: 17999999 },
    },
    {
      jurisdiction: "US",
      program: "American Opportunity Tax Credit",
      ruleId: "aotc.income_within_limit",
      effectiveTo: "2025-12-31",
      facts: { filingStatus: "married_joint", annualMAGI: 17999999 },
    },
  ];

  for (const item of scenarios) {
    const inputs = confirmedFacts(item.facts);
    const calculation = await calculateProgramRules(
      {
        rules: set,
        scope: {
          jurisdiction: item.jurisdiction,
          rulesInForceOn: item.effectiveTo,
        },
        solverTimeoutMs: 2000,
      },
      item.program,
      inputs,
    );
    const activeCheck = calculation.result.sourceAxioms.find(
      (axiom) =>
        axiom.ruleId === item.ruleId && axiom.effective.to === item.effectiveTo,
    );
    assert.equal(
      activeCheck?.status,
      "verified",
      `${item.ruleId} verified on final active day ${item.effectiveTo}`,
    );
    assert.equal(
      activeCheck?.result,
      true,
      `${item.ruleId} satisfied on final active day ${item.effectiveTo}`,
    );
    assert.ok(
      activeCheck?.proof?.scriptSha256,
      `${item.ruleId} Z3 proof recorded on ${item.effectiveTo}`,
    );

    const advice: EligibilityAdvice = JSON.parse(
      JSON.stringify({
        format: 1,
        caseVersion: 1,
        verification: {
          id: `verify-${item.ruleId}-${item.effectiveTo}`,
          caseVersion: 1,
          inputHash: eligibilityDigest(inputs),
          verifiedBy: "reviewer-1",
          verifiedAt: `${item.effectiveTo}T18:00:00.000Z`,
          evidenceReference: `Confirmed facts on ${item.effectiveTo}`,
        },
        calculation,
        calculationHash: eligibilityDigest(calculation),
      }),
    ) as EligibilityAdvice;
    const savedBytes = JSON.stringify(advice);

    const expiredDate = dayAfter(item.effectiveTo);
    const afterRun = await calculateProgramRules(
      {
        rules: set,
        scope: {
          jurisdiction: item.jurisdiction,
          rulesInForceOn: expiredDate,
        },
        solverTimeoutMs: 2000,
      },
      item.program,
      inputs,
    );
    assert.equal(
      afterRun.result.sourceAxioms.find(
        (axiom) =>
          axiom.ruleId === item.ruleId &&
          axiom.effective.to === item.effectiveTo,
      ),
      undefined,
      `${item.ruleId} (ending ${item.effectiveTo}) excluded on ${expiredDate}`,
    );
    if (item.nextEffectiveTo) {
      const successor = afterRun.result.sourceAxioms.find(
        (axiom) =>
          axiom.ruleId === item.ruleId &&
          axiom.effective.to === item.nextEffectiveTo,
      );
      assert.equal(
        successor?.status,
        "verified",
        `${item.ruleId} rolls over to ${item.nextEffectiveTo} version on ${expiredDate}`,
      );
    } else {
      assert.equal(
        afterRun.result.sourceAxioms.find(
          (axiom) => axiom.ruleId === item.ruleId,
        ),
        undefined,
        `${item.ruleId} has no active version on ${expiredDate}`,
      );
    }

    assert.equal(
      await replayEligibility(advice, 2000),
      true,
      `${item.ruleId} saved on ${item.effectiveTo} replays cleanly after expiration on ${expiredDate}`,
    );
    assert.equal(
      JSON.stringify(advice),
      savedBytes,
      `${item.ruleId} replay does not mutate the archived calculation`,
    );
  }

  // Tampering with an archived program-rule calculation must fail integrity verification.
  const sample = scenarios[0];
  const sampleInputs = confirmedFacts(sample.facts);
  const sampleCalc = await calculateProgramRules(
    {
      rules: set,
      scope: {
        jurisdiction: sample.jurisdiction,
        rulesInForceOn: sample.effectiveTo,
      },
      solverTimeoutMs: 2000,
    },
    sample.program,
    sampleInputs,
  );
  const tampered: EligibilityAdvice = {
    format: 1,
    caseVersion: 1,
    verification: {
      id: "verify-tamper-check",
      caseVersion: 1,
      inputHash: eligibilityDigest(sampleInputs),
      verifiedBy: "reviewer-1",
      verifiedAt: `${sample.effectiveTo}T18:00:00.000Z`,
      evidenceReference: "Tamper check fixture",
    },
    calculation: structuredClone(sampleCalc),
    calculationHash: eligibilityDigest(sampleCalc),
  };
  const targetCheck = tampered.calculation.result.sourceAxioms?.find(
    (axiom) =>
      axiom.ruleId === sample.ruleId &&
      axiom.effective.to === sample.effectiveTo,
  );
  assert.ok(targetCheck);
  targetCheck.result = false;
  await assert.rejects(
    () => replayEligibility(tampered, 2000),
    { code: "eligibility_replay_invalid" },
    "altered program-rule archive with original hash is rejected",
  );
  tampered.calculationHash = eligibilityDigest(tampered.calculation);
  assert.equal(
    await replayEligibility(tampered, 2000),
    false,
    "recomputed hash cannot disguise a falsified program-rule replay result",
  );
});
