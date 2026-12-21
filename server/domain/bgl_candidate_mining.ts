// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Runs local-only SNAP ensemble mining; validates exported predicates before evaluation.
 * @module domain/bgl_candidate_mining
 * @remarks Data handled: numeric training features and labels over stdin only; no case keys, files, logs or network requests.
 * Access: internal; training services enforce human permission and agency-local scope.
 */
import { execFile } from "node:child_process";
import { join } from "node:path";
import { z } from "zod";
import type { LabelledCase } from "./second_look_backtest.js";
import { FEATURE_NAMES } from "./second_look_features.js";
import { PROTECTED_INPUTS } from "./second_look_rules.js";

/** The features sent for mining: every feature except the protected inputs, so a mined rule can never read one. */
const MINED_FEATURES = FEATURE_NAMES.filter(
  (f) => !PROTECTED_INPUTS.includes(f),
);
import { packageRoot } from "./second_look_rules.js";
import { DomainError } from "./errors.js";

const candidateSchema = z
  .object({
    stratum: z.enum(["1", "2-3", "4+"]),
    conditions: z
      .array(
        z
          .object({
            feature: z.enum(FEATURE_NAMES),
            op: z.enum(["<", "<=", ">", ">="]),
            value: z.number().finite(),
          })
          .strict(),
      )
      .min(1)
      .max(4),
    engines: z.array(z.enum(["xgboost", "sklearn_random_forest"])).min(1),
  })
  .strict();
const resultSchema = z
  .object({
    schemaVersion: z.literal(1),
    upstream: z.literal("snap_qc@2.7.0"),
    upstreamCommit: z.literal("eedb3f5027d1e22905c69734a96635c46d031033"),
    adaptation: z.literal("qc-python-ensemble-v1"),
    libraries: z.record(z.string(), z.string()),
    parameters: z.record(z.string(), z.number()),
    groups: z.array(
      z
        .object({
          stratum: z.enum(["1", "2-3", "4+"]),
          eligible: z.number().int().nonnegative(),
          excluded: z.number().int().nonnegative(),
          features: z.array(z.enum(FEATURE_NAMES)).optional(),
        })
        .strict(),
    ),
    candidates: z.array(candidateSchema),
  })
  .strict();
export type MiningResult = z.infer<typeof resultSchema>;

// Serialize memory-heavy training across concurrent HTTP requests in this
// process, without retaining case rows in a job store or accepting queued work.
let mining = false;
export async function mineBglCandidates(
  cases: readonly LabelledCase[],
  limits: { maxDepth: number; minSupport: number; maxExcludedShare: number },
): Promise<MiningResult> {
  if (mining)
    throw new DomainError(
      "training_busy",
      "Another SNAP candidate analysis is running. Try again after it finishes.",
      409,
    );
  mining = true;
  try {
    let unstratified = 0;
    const rows = cases.flatMap((c) => {
      const hh = c.features.HH_size_n;
      if (!hh.ok || !Number.isInteger(hh.value) || hh.value < 1) {
        unstratified += 1;
        return [];
      }
      return [
        {
          stratum: hh.value === 1 ? "1" : hh.value <= 3 ? "2-3" : "4+",
          error: Number(c.error),
          values: MINED_FEATURES.map((f) => {
            const value = c.features[f];
            if (!value?.ok) return null;
            if (!Number.isFinite(value.value))
              throw new DomainError(
                "invalid_training_feature",
                "Training features must be finite numbers or explicitly unavailable.",
                400,
              );
            return value.value;
          }),
        },
      ];
    });
    // Cases with no usable household size fit no stratum. A few are set aside; many stop the run.
    if (cases.length && unstratified / cases.length > limits.maxExcludedShare)
      throw new DomainError(
        "too_many_cases_excluded",
        `${unstratified} of ${cases.length} training cases have no usable household size, which is more than the ${Math.round(limits.maxExcludedShare * 100)} percent allowed. Fix the household size on those cases and run the analysis again.`,
        400,
      );
    const configuredPython = process.env.ML_PYTHON?.trim();
    const pythonBin =
      configuredPython && configuredPython.length > 0
        ? configuredPython
        : "python3";
    const output = await new Promise<string>((resolve, reject) => {
      const child = execFile(
        pythonBin,
        ["-I", join(packageRoot(), "ml_pipeline/bgl_candidate_mining.py")],
        {
          timeout: 300_000,
          killSignal: "SIGKILL",
          maxBuffer: 64 * 1024 * 1024,
          env: {
            PATH: process.env.PATH,
            OMP_NUM_THREADS: "1",
            OPENBLAS_NUM_THREADS: "1",
          },
        },
        (error, stdout) =>
          error
            ? reject(
                new DomainError(
                  "candidate_mining_failed",
                  "Local SNAP ensemble analysis failed. Verify the Python runtime and locked ML dependencies. No model was activated.",
                  503,
                ),
              )
            : resolve(stdout),
      );
      child.stdin?.on("error", () => {});
      child.stdin?.end(
        JSON.stringify({
          features: MINED_FEATURES,
          rows,
          maxDepth: limits.maxDepth,
          minSupport: limits.minSupport,
          maxExcludedShare: limits.maxExcludedShare,
        }),
      );
    });
    return resultSchema.parse(JSON.parse(output));
  } finally {
    mining = false;
  }
}
