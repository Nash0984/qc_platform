// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies reference provenance, source separation and independent local admission of public hypotheses.
 * @module public_qc_hypotheses.test
 * @remarks
 * Data handled: public aggregate predicates and invented local review fixtures; no household records.
 * Access: isolated test runner; no external calls, tenant database or model activation.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import {
  loadPublicHypotheses,
  publicHypothesisFile,
  PUBLIC_REFERENCE_RECEIPT,
} from "../server/domain/public_qc_hypotheses.js";
import {
  FEATURE_NAMES,
  type FeatureSet,
} from "../server/domain/second_look_features.js";
import { learnRules } from "../server/domain/second_look_train.js";
import { trainingInputSha256 } from "../server/domain/second_look_training.js";
import type { LabelledCase } from "../server/domain/second_look_backtest.js";

function asRecord(value: unknown): Record<string, unknown> {
  assert.ok(
    value !== null && typeof value === "object" && !Array.isArray(value),
  );
  return value as Record<string, unknown>;
}

test("the national release supplies only versioned SNAP predicates, not public cases or performance weights", () => {
  const loaded = loadPublicHypotheses();
  const bytes = readFileSync(loaded.source.file);
  assert.equal(
    loaded.source.sha256,
    createHash("sha256").update(bytes).digest("hex"),
  );
  assert.equal(loaded.source.nTemplates, loaded.templates.length);
  assert.ok(loaded.templates.length > 0);
  assert.deepEqual(loaded.source.features.sort(), [
    "HH_size_n",
    "months_since_cert_n",
  ]);
  for (const template of loaded.templates) {
    assert.deepEqual(Object.keys(template).sort(), ["conditions", "stratum"]);
    assert.ok(
      template.conditions.every((condition) =>
        loaded.source.features.includes(condition.feature),
      ),
    );
  }
});

test("a changed reference program or dataset identity is refused before local analysis", () => {
  const root = mkdtempSync(join(tmpdir(), "qc-reference-integrity-"));
  const file = publicHypothesisFile();
  try {
    for (const name of [
      file,
      PUBLIC_REFERENCE_RECEIPT,
      "ml_pipeline/public_reference_protocol.json",
    ]) {
      mkdirSync(dirname(join(root, name)), { recursive: true });
      copyFileSync(name, join(root, name));
    }
    const original = readFileSync(file, "utf8");
    const wrongProgram = asRecord(JSON.parse(original));
    wrongProgram.program = "Medicaid";
    writeFileSync(join(root, file), JSON.stringify(wrongProgram));
    assert.throws(() => loadPublicHypotheses(root));
    const wrongDataset = asRecord(JSON.parse(original));
    const source = asRecord(wrongDataset.source);
    const receipt = asRecord(source.receipt);
    receipt.dataset_sha256 = "0".repeat(64);
    writeFileSync(join(root, file), JSON.stringify(wrongDataset));
    assert.throws(() => loadPublicHypotheses(root), /provenance/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("public predicates cannot bypass local support, validation or false-discovery checks", async () => {
  const reference = loadPublicHypotheses();
  const cases = (year: number): LabelledCase[] =>
    Array.from({ length: 60 }, (_, i) => {
      const features = Object.fromEntries(
        FEATURE_NAMES.map((name) => [
          name,
          { ok: false, needs: ["Not present in this isolated fixture"] },
        ]),
      ) as FeatureSet;
      features.HH_size_n = { ok: true, value: 1 };
      return {
        key: `agency-fixture-${year}-${i}`,
        month: `${year}-01`,
        features,
        error: i % 2 === 0,
        errorDollars: i % 2 === 0 ? 10 : 0,
      };
    });
  const train = cases(2022);
  const validation = cases(2023);
  const result = await learnRules({
    train,
    validation,
    provenance: "seeded",
    additionalCandidates: reference.templates,
    referencePool: reference.source,
  });
  assert.equal(result.list.rules.length, 0);
  assert.equal(result.card.trainedOn.n, train.length);
  assert.equal(result.card.validatedOn.n, validation.length);
  assert.equal(result.card.referencePool?.sha256, reference.source.sha256);
  assert.equal(result.card.claimAllowed, false);
  assert.ok(!JSON.stringify(result.card).includes("agency-fixture-"));
  assert.notEqual(
    trainingInputSha256(train, "fns"),
    trainingInputSha256(train, "fns", reference.source.sha256),
  );
});
