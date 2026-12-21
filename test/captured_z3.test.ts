// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies captured Medicaid and CHIP Z3 bodies can be tested through
 * the existing expression evaluator and Z3 solver without installation.
 * @module captured_z3.test
 * @remarks
 * Data handled: synthetic facts and saved public source snapshots only.
 * Access: none; tests use local captured sources.
 */
import { readFile } from "node:fs/promises";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { CapturedRuleSourceDetail } from "../server/rules/inventory.js";
import {
  compileCapturedZ3Rule,
  inspectCapturedZ3Rule,
  prepareCapturedZ3RuleProposal,
} from "../server/rules/captured_z3.js";
import { evaluate } from "../server/rules/evaluate.js";
import { RuleSet } from "../server/rules/ruleset.js";
import { lintRule } from "../server/rules/lint.js";
import { solve, stopSolver } from "../server/rules/solve.js";
import { jsonObject } from "./support.js";

const files = {
  federal: new URL(
    "../research/rules-mining/recovered-jawnarch/jawn-iee/rules-001.json",
    import.meta.url,
  ),
  state: new URL(
    "../research/rules-mining/recovered-jawnarch/jawn-iee/rules-005.json",
    import.meta.url,
  ),
};

async function capturedDetail(
  file: URL,
  ruleId: string,
): Promise<CapturedRuleSourceDetail> {
  const document = JSON.parse(await readFile(file, "utf8")) as {
    rules: Record<string, unknown>[];
  };
  const wrapper = document.rules.find((record) => record.id === ruleId);
  assert.ok(wrapper, `source snapshot contains ${ruleId}`);
  const payload = wrapper.payload;
  assert.equal(typeof payload, "object");
  return {
    occurrenceId: "a".repeat(64),
    sourceId: String(wrapper.sourceId),
    locator: file.pathname,
    sourceSha256: "b".repeat(64),
    jsonPointer: "/rules/0",
    capturedValueJsonPointer: "/rules/0",
    contentSha256: String(wrapper.sourceDigest).replace(/^sha256:/, ""),
    capturedValueSha256: "c".repeat(64),
    capturedValueIsSourceRecord: true,
    policyPayloadIsCapturedValue: false,
    sourceDocumentMetadata: null,
    sourceRecord: wrapper,
    capturedValue: wrapper,
    policyPayload: payload,
    citationFields: [],
    logicFields: [],
  };
}

after(async () => {
  await stopSolver();
});

test("rule identifier casing is normalized without changing the original captured body", async () => {
  const detail = await capturedDetail(files.state, "fr_ga_chip_income_247fpl");
  const originalId = "FR_GA_CHIP_INCOME_247FPL";
  const upper = {
    ...detail,
    capturedValue: {
      ...(detail.capturedValue as Record<string, unknown>),
      id: originalId,
    },
    policyPayload: {
      ...(detail.policyPayload as Record<string, unknown>),
      id: originalId,
    },
  };
  const compiled = compileCapturedZ3Rule(upper, "2026-01-01");
  assert.equal(compiled.ruleId, originalId.toLowerCase());
  assert.equal(compiled.rule.id, originalId.toLowerCase());
  assert.equal(
    jsonObject(JSON.parse(compiled.rule.origin!.sourceRecordJson!)).id,
    originalId,
  );
  assert.deepEqual(
    compiled.rule.expr,
    compileCapturedZ3Rule(detail, "2026-01-01").rule.expr,
  );
  const invalid = {
    ...upper,
    capturedValue: { ...upper.capturedValue, id: "TAX; DROP TABLE rules" },
    policyPayload: { ...upper.policyPayload, id: "TAX; DROP TABLE rules" },
  };
  assert.throws(
    () => inspectCapturedZ3Rule(invalid),
    /identifier does not match/,
  );
});

test("captured CHIP expression runs through the existing evaluator and Z3", async () => {
  const detail = await capturedDetail(files.state, "fr_ga_chip_income_247fpl");
  const preview = inspectCapturedZ3Rule(detail);
  assert.equal(preview.program, "ga_chip");
  assert.equal(preview.jurisdiction, "GA");
  assert.deepEqual(preview.inputTypes, {
    federalPovertyLevel: "number",
    monthlyGrossIncome: "number",
  });
  assert.equal(preview.sourceEffectiveFrom, "2025-10-01");

  const compiled = compileCapturedZ3Rule(detail, "2026-01-01");
  const rules = new RuleSet([compiled.rule]);
  const scope = {
    rulesInForceOn: "2026-01-01",
    jurisdiction: "GA",
  };
  const facts = { monthlyGrossIncome: 4_000, federalPovertyLevel: 1_775 };
  const stepped = evaluate(rules, facts, scope, [compiled.ruleId]);
  const symbolic = await solve(rules, facts, scope, [compiled.ruleId], {
    timeoutMs: 2_000,
  });
  assert.equal(stepped.values[compiled.ruleId], true);
  assert.deepEqual(
    symbolic.values[compiled.ruleId],
    stepped.values[compiled.ruleId],
  );
  assert.equal(compiled.testDateBasis, "source_effective_date");

  const over = { monthlyGrossIncome: 5_000, federalPovertyLevel: 1_775 };
  const overStep = evaluate(rules, over, scope, [compiled.ruleId]);
  const overProof = await solve(rules, over, scope, [compiled.ruleId], {
    timeoutMs: 2_000,
  });
  assert.equal(overStep.values[compiled.ruleId], false);
  assert.deepEqual(
    overProof.values[compiled.ruleId],
    overStep.values[compiled.ruleId],
  );
});

test("a missing source effective date remains an explicit user test date", async () => {
  const detail = await capturedDetail(
    files.federal,
    "fr_fed_medicaid_magi_138",
  );
  const compiled = compileCapturedZ3Rule(detail, "2026-11-19");
  assert.equal(compiled.sourceEffectiveFrom, null);
  assert.equal(compiled.rule.effective.from, "2026-11-19");
  assert.equal(compiled.testDateBasis, "user_selected_test_date");
  assert.match(
    compiled.rule.notes ?? "",
    /does not establish legal applicability/,
  );
});

test("an explicit tax year creates a tax-year-scoped rule version", async () => {
  const detail = await capturedDetail(
    files.federal,
    "fr_fed_medicaid_magi_138",
  );
  const captured = detail.capturedValue as Record<string, unknown>;
  const payload = detail.policyPayload as Record<string, unknown>;
  const taxRule = {
    ...detail,
    capturedValue: {
      ...captured,
      programCode: "TAX_EITC",
      ruleName: "Federal EITC income limit",
      description: "This tax rule applies for tax year 2025.",
      effectiveDate: null,
    },
    policyPayload: {
      ...payload,
      programCode: "TAX_EITC",
      ruleName: "Federal EITC income limit",
      description: "This tax rule applies for tax year 2025.",
      effectiveDate: null,
    },
  };
  const prepared = prepareCapturedZ3RuleProposal(taxRule);
  assert.equal(prepared.available, true);
  if (!prepared.available) return;
  assert.equal(prepared.record.effective.from, "2025-01-01");
  assert.equal(prepared.record.effective.to, "2025-12-31");
  assert.equal(prepared.record.origin?.sourceTaxYear, 2025);
  assert.equal(prepared.record.origin?.effectiveDateBasis, "source_tax_year");
  assert.match(prepared.record.notes ?? "", /limited to that tax year/);
});

test("a tax-credit program alias can use its explicit source tax year", async () => {
  const detail = await capturedDetail(
    files.federal,
    "fr_fed_medicaid_magi_138",
  );
  const captured = detail.capturedValue as Record<string, unknown>;
  const payload = detail.policyPayload as Record<string, unknown>;
  const childCareCredit = {
    ...detail,
    capturedValue: {
      ...captured,
      programCode: "CDCC",
      ruleName: "Child and Dependent Care Credit — TY2024",
      description: "Qualifying expense limit for TY2024.",
      effectiveDate: null,
    },
    policyPayload: {
      ...payload,
      programCode: "CDCC",
      ruleName: "Child and Dependent Care Credit — TY2024",
      description: "Qualifying expense limit for TY2024.",
      effectiveDate: null,
    },
  };
  const prepared = prepareCapturedZ3RuleProposal(childCareCredit);
  assert.equal(prepared.available, true);
  if (!prepared.available) return;
  assert.equal(prepared.record.program, "Child and Dependent Care Credit");
  assert.equal(prepared.record.effective.from, "2024-01-01");
  assert.equal(prepared.record.effective.to, "2024-12-31");
  assert.equal(prepared.record.origin?.sourceTaxYear, 2024);
});

test("a source mentioning competing tax years stays unresolved", async () => {
  const detail = await capturedDetail(
    files.federal,
    "fr_fed_medicaid_magi_138",
  );
  const captured = detail.capturedValue as Record<string, unknown>;
  const payload = detail.policyPayload as Record<string, unknown>;
  const conflictingYears = {
    ...detail,
    capturedValue: {
      ...captured,
      programCode: "TAX_EITC",
      ruleName: "EITC limit",
      description: "TY2024 source differs from TY2025.",
      effectiveDate: null,
    },
    policyPayload: {
      ...payload,
      programCode: "TAX_EITC",
      ruleName: "EITC limit",
      description: "TY2024 source differs from TY2025.",
      effectiveDate: null,
    },
  };
  const preview = inspectCapturedZ3Rule(conflictingYears);
  assert.equal(preview.sourceTaxYear, null);
  const prepared = prepareCapturedZ3RuleProposal(conflictingYears);
  assert.equal(prepared.available, false);
  if (!prepared.available)
    assert.match(prepared.reason, /no effective start date/);
});

test("a dated captured predicate becomes a database proposal; an undated one stays test-only", async () => {
  const chip = await capturedDetail(files.state, "fr_ga_chip_income_247fpl");
  const prepared = prepareCapturedZ3RuleProposal(chip);
  assert.equal(prepared.available, true);
  if (!prepared.available) return;
  assert.equal(prepared.record.program, "CHIP");
  assert.equal(
    prepared.record.origin?.versionSha256,
    inspectCapturedZ3Rule(chip).contentSha256,
  );
  assert.equal(prepared.record.jurisdiction, "GA");
  assert.equal(prepared.record.kind, "test");
  assert.equal(prepared.record.effective.from, "2025-10-01");
  assert.deepEqual(prepared.record.inputs, [
    "fact:federalPovertyLevel",
    "fact:monthlyGrossIncome",
  ]);
  assert.equal(prepared.record.source.tier, 3);
  assert.match(
    prepared.record.notes ?? "",
    /not a complete program eligibility decision/,
  );
  assert.equal(
    prepared.programMapping.mappingBasis,
    "jurisdiction-prefixed alias (ga)",
  );
  assert.deepEqual(
    lintRule(prepared.record, new RuleSet([prepared.record])),
    [],
    "the compiled predicate matches the database rule schema and lint rules",
  );

  const medicaid = await capturedDetail(
    files.federal,
    "fr_fed_medicaid_magi_138",
  );
  const undated = prepareCapturedZ3RuleProposal(medicaid);
  assert.equal(undated.available, false);
  if (!undated.available)
    assert.match(undated.reason, /no effective start date/);

  const exParte = await capturedDetail(
    files.federal,
    "fr_fed_medicaid_ex_parte_dual_condition",
  );
  const undatedRenewal = prepareCapturedZ3RuleProposal(exParte);
  assert.equal(undatedRenewal.available, false);
  if (!undatedRenewal.available)
    assert.match(undatedRenewal.reason, /no effective start date/);
});

test("malformed calendar dates are rejected without runtime date errors", async () => {
  const detail = await capturedDetail(files.state, "fr_ga_chip_income_247fpl");
  const capturedValue = detail.capturedValue as Record<string, unknown>;
  const policyPayload = detail.policyPayload as Record<string, unknown>;
  const malformed = {
    ...detail,
    capturedValue: { ...capturedValue, effectiveDate: "2026-02-31" },
    policyPayload: { ...policyPayload, effectiveDate: "2026-02-31" },
  };
  assert.throws(
    () => inspectCapturedZ3Rule(malformed),
    /effectiveDate is not a valid date/,
  );
  assert.throws(
    () => compileCapturedZ3Rule(detail, "2026-02-31"),
    /Choose a valid test date/,
  );
});

test("captured implication is tested as written and does not infer its converse", async () => {
  const detail = await capturedDetail(
    files.federal,
    "fr_fed_medicaid_ex_parte_dual_condition",
  );
  const compiled = compileCapturedZ3Rule(detail, "2026-11-19");
  const rules = new RuleSet([compiled.rule]);
  const scope = {
    rulesInForceOn: "2026-11-19",
    jurisdiction: "US",
  };
  const facts = {
    incomeVerificationPassed: false,
    householdCompositionUnchanged: true,
    exParteRenewalApproved: true,
  };
  const stepped = evaluate(rules, facts, scope, [compiled.ruleId]);
  const symbolic = await solve(rules, facts, scope, [compiled.ruleId], {
    timeoutMs: 2_000,
  });
  assert.equal(stepped.values[compiled.ruleId], true);
  assert.equal(symbolic.values[compiled.ruleId], true);
  assert.match(
    compiled.rule.description ?? "",
    /If either condition fails the case must enter the standard renewal workflow/,
  );
});

test("comments, typed declarations and min/max preserve evaluator and solver agreement", async () => {
  const detail = await capturedDetail(files.state, "fr_ga_chip_income_247fpl");
  const payload = detail.policyPayload as Record<string, unknown>;
  const logic = [
    "; Declarative source data, never executable JavaScript",
    "(declare-const amount Int)",
    "(declare-const permitted Bool)",
    "(assert (= permitted (<= (min amount 300) (max 100 200)))) ; trailing comment",
  ].join("\n");
  const changed = {
    ...detail,
    capturedValue: { ...(detail.capturedValue as object), z3Logic: logic },
    policyPayload: { ...payload, z3Logic: logic },
  };
  const compiled = compileCapturedZ3Rule(changed, "2026-01-01");
  assert.deepEqual(compiled.inputTypes, {
    amount: "number",
    permitted: "boolean",
  });
  const rules = new RuleSet([compiled.rule]);
  const scope = { rulesInForceOn: "2026-01-01", jurisdiction: "GA" };
  for (const [amount, permitted, expected] of [
    [200, true, true],
    [201, true, false],
    [201, false, true],
  ] as const) {
    const facts = { amount, permitted };
    assert.equal(
      evaluate(rules, facts, scope, [compiled.ruleId]).values[compiled.ruleId],
      expected,
    );
    assert.equal(
      (await solve(rules, facts, scope, [compiled.ruleId], { timeoutMs: 2000 }))
        .values[compiled.ruleId],
      expected,
    );
  }
  for (const invalid of [
    "(declare-const amount Bool) (assert (> amount 1))",
    "(declare-const amount Real) (assert true)",
    "(declare-const amount Int) (declare-const amount Int) (assert true)",
    "(assert true) (check-sat)",
    "; no assertions",
  ]) {
    assert.throws(() =>
      inspectCapturedZ3Rule({
        ...changed,
        capturedValue: { ...changed.capturedValue, z3Logic: invalid },
        policyPayload: { ...changed.policyPayload, z3Logic: invalid },
      }),
    );
  }
});

test("integer division preserves Z3 floor semantics and evaluator agreement", async () => {
  const detail = await capturedDetail(files.state, "fr_ga_chip_income_247fpl");
  const captured = detail.capturedValue as Record<string, unknown>;
  const payload = captured.payload as Record<string, unknown>;
  const division = {
    ...detail,
    capturedValue: {
      ...captured,
      z3Logic: "(assert (= (div monthlyGrossIncome 12) 10))",
    },
    policyPayload: {
      ...payload,
      z3Logic: "(assert (= (div monthlyGrossIncome 12) 10))",
    },
  };
  const compiled = compileCapturedZ3Rule(division, "2026-01-01");
  const rules = new RuleSet([compiled.rule]);
  for (const [monthlyGrossIncome, expected] of [
    [120, true],
    [131, true],
    [119, false],
    [-5, false],
  ] as const) {
    const facts = { monthlyGrossIncome };
    const stepped = evaluate(
      rules,
      facts,
      {
        rulesInForceOn: "2026-01-01",
        jurisdiction: "GA",
      },
      [compiled.ruleId],
    );
    const symbolic = await solve(
      rules,
      facts,
      { rulesInForceOn: "2026-01-01", jurisdiction: "GA" },
      [compiled.ruleId],
      { timeoutMs: 2_000 },
    );
    assert.equal(stepped.values[compiled.ruleId], expected);
    assert.equal(symbolic.values[compiled.ruleId], expected);
  }
  const zeroDivisor = {
    ...division,
    capturedValue: {
      ...captured,
      z3Logic: "(assert (= (div monthlyGrossIncome divisor) 10))",
    },
    policyPayload: {
      ...payload,
      z3Logic: "(assert (= (div monthlyGrossIncome divisor) 10))",
    },
  };
  const zeroCompiled = compileCapturedZ3Rule(zeroDivisor, "2026-01-01");
  const zeroRules = new RuleSet([zeroCompiled.rule]);
  assert.throws(
    () =>
      evaluate(
        zeroRules,
        { monthlyGrossIncome: 120, divisor: 0 },
        { rulesInForceOn: "2026-01-01", jurisdiction: "GA" },
        [zeroCompiled.ruleId],
      ),
    /div divisor must not be zero/,
  );
});

test("multiple source assertions are combined without changing their direction", async () => {
  const detail = await capturedDetail(files.state, "fr_ga_chip_income_247fpl");
  const captured = detail.capturedValue as Record<string, unknown>;
  const payload = captured.payload as Record<string, unknown>;
  const multiAssertion = {
    ...detail,
    capturedValue: {
      ...captured,
      z3Logic: [
        "(assert (<= monthlyGrossIncome 100))",
        "(assert (>= monthlyGrossIncome 0))",
      ],
    },
    policyPayload: {
      ...payload,
      z3Logic: [
        "(assert (<= monthlyGrossIncome 100))",
        "(assert (>= monthlyGrossIncome 0))",
      ],
    },
  };
  const compiled = compileCapturedZ3Rule(multiAssertion, "2026-01-01");
  const rules = new RuleSet([compiled.rule]);
  for (const [monthlyGrossIncome, expected] of [
    [0, true],
    [100, true],
    [101, false],
    [-1, false],
  ] as const) {
    const facts = { monthlyGrossIncome };
    const scope = { rulesInForceOn: "2026-01-01", jurisdiction: "GA" };
    const stepped = evaluate(rules, facts, scope, [compiled.ruleId]);
    const symbolic = await solve(rules, facts, scope, [compiled.ruleId], {
      timeoutMs: 2_000,
    });
    assert.equal(stepped.values[compiled.ruleId], expected);
    assert.equal(symbolic.values[compiled.ruleId], expected);
  }
});
