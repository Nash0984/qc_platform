// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies captured source predicates use the shared evaluator and Z3 path.
 * @module captured_axioms.test
 * @remarks
 * Data handled: captured public rules and fabricated case facts only.
 * Access: none; tests do not write rule records.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { jawnarchCapturedAxioms } from "../server/rules/jawnarch_capture.js";
import { executeCapturedAxioms } from "../server/rules/captured_axioms.js";
import { currentJurisdictions } from "../server/rules/jurisdictions.js";
import { stopSolver } from "../server/rules/solve.js";

const scope = {
  rulesInForceOn: "2026-01-01",
  jurisdiction: "IL",
};

const captured = jawnarchCapturedAxioms().rules.find(
  (rule) => rule.sourceKey === "seeds/tx-fl-oh-il:fr_il_snap_bbce_165fpl",
);

after(async () => {
  await stopSolver();
});

test("a captured predicate records matching evaluator and Z3 evidence", async () => {
  assert.ok(captured?.proposal.available);
  const record = captured.proposal.record;
  const execution = await executeCapturedAxioms({
    rules: [record],
    tree: currentJurisdictions(),
    program: "SNAP",
    scope,
    timeoutMs: 2_000,
    factsFor: () => ({
      facts: { monthlyGrossIncome: 16_500, federalPovertyLevel: 10_000 },
      units: {
        monthlyGrossIncome: "whole cents per month",
        federalPovertyLevel: "whole cents per month",
      },
    }),
  });
  assert.equal(execution.checks.length, 1);
  assert.equal(execution.checks[0].status, "verified");
  assert.equal(execution.checks[0].result, true);
  assert.equal(
    execution.checks[0].source.versionSha256,
    record.origin?.versionSha256,
  );
  assert.deepEqual(execution.checks[0].proof?.rulesUsed, [record.id]);
  assert.deepEqual(execution.consideredRules, [record]);
});

test("a one-cent boundary change is evaluated exactly, not rounded", async () => {
  assert.ok(captured?.proposal.available);
  const record = captured.proposal.record;
  const execute = (gross: number) =>
    executeCapturedAxioms({
      rules: [record],
      tree: currentJurisdictions(),
      program: "SNAP",
      scope,
      timeoutMs: 2_000,
      factsFor: () => ({
        facts: { monthlyGrossIncome: gross, federalPovertyLevel: 10_000 },
        units: {
          monthlyGrossIncome: "whole cents per month",
          federalPovertyLevel: "whole cents per month",
        },
      }),
    });
  const atLimit = await execute(16_500);
  const overLimit = await execute(16_501);
  assert.equal(atLimit.checks[0].result, true);
  assert.equal(overLimit.checks[0].result, false);
});

test("a missing source fact is distinct from a false predicate", async () => {
  assert.ok(captured?.proposal.available);
  const execution = await executeCapturedAxioms({
    rules: [captured.proposal.record],
    tree: currentJurisdictions(),
    program: "SNAP",
    scope,
    timeoutMs: 2_000,
    factsFor: () => ({
      facts: { monthlyGrossIncome: 16_500 },
      units: { monthlyGrossIncome: "whole cents per month" },
    }),
  });
  assert.equal(execution.checks[0].status, "facts_missing");
  assert.deepEqual(execution.checks[0].missingFacts, ["federalPovertyLevel"]);
  assert.equal(execution.checks[0].result, undefined);
});

test("a predicate outside the case date is not executed", async () => {
  assert.ok(captured?.proposal.available);
  const execution = await executeCapturedAxioms({
    rules: [captured.proposal.record],
    tree: currentJurisdictions(),
    program: "SNAP",
    scope: { ...scope, rulesInForceOn: "2025-09-30" },
    timeoutMs: 2_000,
    factsFor: () => ({ facts: {}, units: {} }),
  });
  assert.deepEqual(execution.checks, []);
  assert.deepEqual(execution.consideredRules, []);
});
