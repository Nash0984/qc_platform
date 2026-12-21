// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks full source-capture accounting and preserves original rule bodies.
 * @module jawnarch_capture.test
 * @remarks
 * Data handled: captured public source records only.
 * Access: none; tests do not write rule records.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  jawnarchCapturedAxiom,
  jawnarchCapturedAxioms,
} from "../server/rules/jawnarch_capture.js";

test("the complete captured registry keeps every source rule accounted", () => {
  const capture = jawnarchCapturedAxioms();
  assert.equal(capture.branchCount, 47);
  assert.equal(capture.revisionCount, 46);
  assert.equal(capture.rules.length, 584);
  assert.equal(new Set(capture.rules.map((rule) => rule.captureId)).size, 584);
  assert.ok(capture.rules.some((rule) => rule.proposal.available));
  assert.ok(capture.rules.some((rule) => !rule.proposal.available));
  assert.ok(
    capture.rules.some(
      (rule) =>
        capture.rules.filter((other) => other.sourceKey === rule.sourceKey)
          .length > 1,
    ),
    "meaningful bodies with the same source key remain separate versions",
  );
});

test("a prepared SNAP rule retains its body and branch-level provenance", () => {
  const capture = jawnarchCapturedAxioms();
  const occurrence = capture.rules.find(
    (rule) => rule.sourceKey === "seeds/tx-fl-oh-il:fr_il_snap_bbce_165fpl",
  );
  assert.ok(occurrence);
  const source = jawnarchCapturedAxiom(occurrence.captureId);
  assert.ok(source?.proposal.available);
  const record = source.proposal.record;
  assert.equal(record.program, "SNAP");
  assert.equal(record.jurisdiction, "IL");
  assert.equal(record.source.tier, 3);
  assert.equal(record.origin?.versionSha256, source.versionSha256);
  assert.match(record.origin?.versionSha256 ?? "", /^[a-f0-9]{64}$/);
  assert.ok((record.origin?.sourceOccurrences?.length ?? 0) > 1);
  assert.equal(
    record.origin?.sourceOccurrences?.length,
    source.sourceOccurrenceCount,
  );

  const original = JSON.parse(record.origin?.sourceRecordJson ?? "null") as {
    z3Logic?: string;
    effectiveDate?: string;
  };
  assert.equal(
    original.z3Logic,
    "(assert (<= (* 100 monthlyGrossIncome) (* 165 federalPovertyLevel)))",
  );
  assert.equal(original.effectiveDate, "2025-10-01T00:00:00.000Z");
});

test("a source rule without an effective date remains blocked", () => {
  const source = jawnarchCapturedAxioms().rules.find(
    (rule) => rule.ruleId === "fr_fed_medicaid_magi_138",
  );
  assert.ok(source);
  assert.equal(source.proposal.available, false);
  if (!source.proposal.available)
    assert.match(source.proposal.reason, /no effective start date/i);
});

test("comments and constant declarations do not hide a source rule missing its date", () => {
  const source = jawnarchCapturedAxioms().rules.find(
    (rule) => rule.ruleId === "fr_us_wic_adjunct_eligible_categorical",
  );
  assert.ok(source);
  assert.equal(source.proposal.available, false);
  if (!source.proposal.available)
    assert.match(source.proposal.reason, /no effective start date/i);
});

test("different captured bodies with one source key keep separate versions", () => {
  const variants = jawnarchCapturedAxioms().rules.filter(
    (rule) => rule.sourceKey === "axiomData/ia:fr_ia_snap_resource_waived_bbce",
  );
  assert.ok(variants.length > 1);
  assert.equal(
    new Set(variants.map((rule) => rule.contentSha256)).size,
    variants.length,
  );
});
