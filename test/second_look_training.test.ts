// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the per-agency training request, chronological split, guarded evidence path, and non-activation behavior using synthetic cases.
 * @module second_look_training.test
 * @remarks
 * Data handled: synthetic SNAP QC labels and test users only; no real records.
 * Access: test-only agency database and temporary rule-list directory.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import {
  FEATURE_NAMES,
  type FeatureSet,
} from "../server/domain/second_look_features.js";
import type { LabelledCase } from "../server/domain/second_look_backtest.js";
import {
  splitConformalCohorts,
  splitTrainingYears,
  SecondLookTrainingService,
  trainingInputSha256,
  trainingPipelineSha256,
} from "../server/domain/second_look_training.js";
import { SecondLookSettingsService } from "../server/domain/second_look_settings.js";
import { SECOND_LOOK_DIR } from "../server/domain/second_look_rules.js";
import type { LabelledSet } from "../server/domain/labelled_cases.js";

function labelledCases(): LabelledCase[] {
  let state = 20261119;
  const random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const out: LabelledCase[] = [];
  for (const year of ["2023", "2024", "2025"]) {
    for (let i = 0; i < 600; i++) {
      const householdSize = [1, 2, 4][i % 3];
      const earned = random() < 0.4 ? Math.round(200 + random() * 1200) : 0;
      const error = random() < (earned > 0 ? 0.45 : 0.05);
      const features = Object.fromEntries(
        FEATURE_NAMES.map((name) => [
          name,
          name === "HH_size_n"
            ? { ok: true, value: householdSize }
            : name === "earned_by_hh_size"
              ? { ok: true, value: earned }
              : { ok: false, needs: [`synthetic.${name}`] },
        ]),
      ) as FeatureSet;
      out.push({
        key: `synthetic-${year}-${i}`,
        month: `${year}-${String((i % 12) + 1).padStart(2, "0")}`,
        features,
        error,
        errorDollars: error ? Math.round(25 + random() * 300) : 0,
        ...(error
          ? {
              errorDirection: (["over", "under", "ineligible"] as const)[i % 3],
            }
          : {}),
        groups: {
          household:
            householdSize === 1 ? "1" : householdSize <= 3 ? "2-3" : "4+",
        },
      });
    }
  }
  return out;
}

test("training years separate earlier learning, later validation, and the final evaluation", () => {
  const all = labelledCases();
  const split = splitTrainingYears(all);
  assert.equal(split.reason, null);
  assert.deepEqual(split.trainYears, ["2023"]);
  assert.equal(split.validationYear, "2024");
  assert.equal(split.evaluationYear, "2025");
  assert.ok(split.evaluation.every((c) => c.month.startsWith("2025-")));
  assert.ok(split.train.every((c) => c.month.startsWith("2023-")));
  assert.ok(split.validation.every((c) => c.month.startsWith("2024-")));
  const tooShort = splitTrainingYears(
    all.filter((c) => c.month.startsWith("2025-")),
  );
  assert.match(tooShort.reason ?? "", /At least three distinct sample years/);
});

test("conformal cohorts are deterministic, label-blind, and balanced within each month", () => {
  const all = labelledCases();
  const evaluationYear = splitTrainingYears(all).evaluation;
  const cases = evaluationYear.filter((c) =>
    ["2025-01", "2025-02"].includes(c.month),
  );
  const split = splitConformalCohorts(cases);
  const reversed = splitConformalCohorts([...cases].reverse());
  assert.deepEqual(
    split.calibration.map((c) => c.key).sort(),
    reversed.calibration.map((c) => c.key).sort(),
  );
  assert.deepEqual(
    split.evaluation.map((c) => c.key).sort(),
    reversed.evaluation.map((c) => c.key).sort(),
  );

  const allKeys = new Set(cases.map((c) => c.key));
  const calibrationKeys = new Set(split.calibration.map((c) => c.key));
  const evaluationKeys = new Set(split.evaluation.map((c) => c.key));
  assert.equal(calibrationKeys.size + evaluationKeys.size, allKeys.size);
  assert.ok([...calibrationKeys].every((key) => !evaluationKeys.has(key)));
  assert.ok(
    [...allKeys].every(
      (key) => calibrationKeys.has(key) || evaluationKeys.has(key),
    ),
  );

  for (const month of ["2025-01", "2025-02"]) {
    const calibrationCount = split.calibration.filter(
      (c) => c.month === month,
    ).length;
    const evaluationCount = split.evaluation.filter(
      (c) => c.month === month,
    ).length;
    assert.ok(Math.abs(calibrationCount - evaluationCount) <= 1);
  }

  const flipped = splitConformalCohorts(
    cases.map((c) => ({ ...c, error: !c.error })),
  );
  assert.deepEqual(
    flipped.calibration.map((c) => c.key).sort(),
    [...calibrationKeys].sort(),
  );
  assert.deepEqual(
    flipped.evaluation.map((c) => c.key).sort(),
    [...evaluationKeys].sort(),
  );
});

test("training fingerprints are stable and cover the feature-label input", () => {
  const cases = labelledCases();
  const digest = trainingInputSha256(cases, "fns");
  assert.match(digest, /^[0-9a-f]{64}$/);
  assert.equal(trainingInputSha256([...cases].reverse(), "fns"), digest);
  assert.notEqual(trainingInputSha256(cases, "any_variance"), digest);
  assert.match(trainingPipelineSha256(), /^[0-9a-f]{64}$/);
});

test("an agency QC director can train a candidate and prepare evidence without activating it", async () => {
  const e = await apiEnv();
  const dir = mkdtempSync(join(tmpdir(), "second-look-agency-"));
  try {
    mkdirSync(join(dir, "lists"), { recursive: true });
    mkdirSync(join(dir, "cards"), { recursive: true });
    cpSync(join(SECOND_LOOK_DIR, "lists"), join(dir, "lists"), {
      recursive: true,
    });
    cpSync(join(SECOND_LOOK_DIR, "MANIFEST.json"), join(dir, "MANIFEST.json"));
    const settings = new SecondLookSettingsService(e.db, e.cfg, e.audit, dir);
    const director = await createTestActor(e, {
      name: "Test QC director",
      roles: ["qc_director"],
    });
    const actor = director.principal;
    const source = labelledCases();
    let requestedAgency = "";
    const load = (_db: typeof e.db, agencyId: string): Promise<LabelledSet> => {
      requestedAgency = agencyId;
      return Promise.resolve({
        cases: source,
        skipped: {
          no_authorized_allotment: 0,
          calculation_failed: 0,
          not_snap: 0,
          no_tolerance: 0,
        },
      });
    };
    const service = new SecondLookTrainingService(
      e.db,
      e.cfg,
      e.audit,
      e.qc,
      settings,
      dir,
      load,
    );
    const result = await service.request(actor);
    assert.equal(requestedAgency, e.cfg.agencyId);
    assert.ok(
      result.candidateFile,
      result.noResultReason ?? "candidate expected",
    );
    assert.match(result.inputSha256 ?? "", /^[0-9a-f]{64}$/);
    assert.match(result.trainingCodeSha256 ?? "", /^[0-9a-f]{64}$/);
    assert.match(result.scoringCodeSha256 ?? "", /^[0-9a-f]{64}$/);
    assert.ok(result.evidenceId);
    assert.ok(result.evaluation.candidate);
    assert.equal(
      result.evaluation.candidate.errorDirections.over.errors > 0,
      true,
    );
    assert.equal(
      await settings.current(),
      null,
      "training must not activate the candidate",
    );
    assert.equal((await service.list(actor)).length, 1);

    const otherCfg = { ...e.cfg, agencyId: "a-different-agency" };
    const otherSettings = new SecondLookSettingsService(
      e.db,
      otherCfg,
      e.audit,
      dir,
    );
    const other = new SecondLookTrainingService(
      e.db,
      otherCfg,
      e.audit,
      e.qc,
      otherSettings,
      dir,
      load,
    );
    assert.deepEqual(await other.list(actor), []);

    const persisted = await e.db.query<{
      data: string;
      input_sha256: string;
      training_code_sha256: string;
      scoring_code_sha256: string;
    }>(
      "SELECT training::text || validation::text || evaluation::text || skipped::text || model_card::text AS data, input_sha256, training_code_sha256, scoring_code_sha256 FROM second_look_training_runs WHERE agency_id=$1",
      [e.cfg.agencyId],
    );
    assert.equal(persisted.rows.length, 1);
    assert.equal(persisted.rows[0].data.includes("synthetic-2023-"), false);
    assert.equal(persisted.rows[0].input_sha256, result.inputSha256);
    assert.equal(
      persisted.rows[0].training_code_sha256,
      result.trainingCodeSha256,
    );
    assert.equal(
      persisted.rows[0].scoring_code_sha256,
      result.scoringCodeSha256,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
