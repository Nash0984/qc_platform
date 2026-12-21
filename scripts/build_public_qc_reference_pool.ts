// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds a non-deployable national SNAP hypothesis pool from a verified public reference release.
 * @module scripts/build_public_qc_reference_pool
 * @remarks Public covariates and labels stay in memory. Only predicates, aggregate evidence and provenance are written.
 * Data handled: verified public SNAP record fields, labels, learned predicates, aggregate evaluation results, and source hashes.
 * Access: local analysis command; never connects to an agency database or activates a model.
 */
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { loadPublicReference } from "../server/domain/public_qc_reference.js";
import { learnRules } from "../server/domain/second_look_train.js";
import {
  backtest,
  type LabelledCase,
} from "../server/domain/second_look_backtest.js";
import { capacityAnalysis } from "../server/domain/second_look_capacity.js";
import { fairnessReport } from "../server/domain/second_look_fairness.js";
import { indexRules, packageRoot } from "../server/domain/second_look_rules.js";

const protocolSchema = z
  .object({
    schema_version: z.literal(1),
    id: z.string().min(1),
    target: z
      .object({
        id: z.literal("usda-status-any-reported-variance"),
        positive: z.tuple([z.literal("2"), z.literal("3")]),
        negative: z.tuple([z.literal("1")]),
        source_column: z.literal("STATUS"),
        tolerance_applied: z.literal(false),
      })
      .passthrough(),
    features: z
      .object({
        HH_size_n: z.object({ column: z.literal("CERTHHSZ") }).passthrough(),
        months_since_cert_n: z
          .object({ column: z.literal("LASTCERT") })
          .passthrough(),
      })
      .strict(),
    split: z
      .object({
        training_fiscal_years: z.array(z.number().int()).min(1),
        validation_fiscal_years: z.array(z.number().int()).min(1),
        untouched_evaluation_fiscal_years: z.array(z.number().int()).min(1),
      })
      .passthrough(),
    workload: z
      .object({
        review_capacity_shares: z.array(z.number().positive().max(1)).min(1),
      })
      .passthrough(),
  })
  .passthrough();
const sha = (bytes: string | Buffer) =>
  createHash("sha256").update(bytes).digest("hex");

/** Freeze selection before final scoring and publish aggregate hypotheses only. */
export async function buildPublicReferencePool(
  releaseDir: string,
  output: string,
) {
  if (existsSync(output))
    throw new Error(
      "Choose a new pool output file; existing reference versions are immutable",
    );
  const protocolBytes = readFileSync(
    join(packageRoot(), "ml_pipeline/public_reference_protocol.json"),
  );
  const protocol = protocolSchema.parse(
    JSON.parse(protocolBytes.toString()) as unknown,
  );
  const {
    training_fiscal_years: trainingYears,
    validation_fiscal_years: validationYears,
    untouched_evaluation_fiscal_years: evaluationYears,
  } = protocol.split;
  const allYears = [...trainingYears, ...validationYears, ...evaluationYears];
  if (
    new Set(allYears).size !== allYears.length ||
    Math.max(...trainingYears) >= Math.min(...validationYears) ||
    Math.max(...validationYears) >= Math.min(...evaluationYears)
  )
    throw new Error(
      "Reference cohorts must be disjoint and strictly chronological",
    );
  const { header, years } = await loadPublicReference(releaseDir);
  if (
    years.size !== allYears.length ||
    allYears.some((year) => !years.has(year))
  )
    throw new Error(
      "Reference source years do not match the predeclared protocol",
    );
  const cohort = (selected: number[]): LabelledCase[] =>
    selected.flatMap((year) => years.get(year)!);
  const trained = await learnRules({
    train: cohort(trainingYears),
    validation: cohort(validationYears),
    provenance: "public_reference",
  });
  // All vocabulary, admission and ranking decisions are finished before any
  // performance calculation on the reserved latest source year.
  const evaluation = cohort(evaluationYears);
  const evaluationIndex = indexRules(trained.list);
  const benchmark = {
    population:
      "Edited USDA SNAP public-use QC reference records; not agency validation",
    target: protocol.target,
    finalEvaluationYears: evaluationYears,
    results: backtest(evaluation, evaluationIndex),
    capacity: capacityAnalysis(
      evaluation,
      trained.list,
      protocol.workload.review_capacity_shares,
      "public_reference",
    ),
    subgroups: ["household", "public_state_fips"].map((group) =>
      fairnessReport(evaluation, evaluationIndex, group),
    ),
    impactMeasured: false,
  };
  const result = {
    schemaVersion: 1,
    kind: "snap_public_reference_hypothesis_pool",
    id: header.receipt.id,
    program: "SNAP",
    deployable: false,
    agencyValidation: false,
    tenantRecords: 0,
    source: header,
    protocol: { ...protocol, sha256: sha(protocolBytes) },
    modelCard: trained.card,
    templates: trained.list.rules.map((rule) => ({
      rank: rule.rank,
      stratum: rule.stratum,
      conditions: rule.conditions,
      text: rule.text,
    })),
    predicateSetSha256: trained.list.fileSha256,
    benchmark,
  };
  const bytes = JSON.stringify(result, null, 2) + "\n";
  const parent = dirname(resolve(output));
  mkdirSync(parent, { recursive: true });
  const lock = `${resolve(output)}.building`;
  mkdirSync(lock);
  try {
    if (existsSync(output))
      throw new Error(
        "Reference output appeared during analysis; it was not replaced",
      );
    const staged = join(lock, "pool.json");
    writeFileSync(staged, bytes, { flag: "wx" });
    renameSync(staged, output);
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
  return {
    id: result.id,
    poolSha256: sha(bytes),
    output,
    candidates: result.templates.length,
    sourceRows: header.receipt.rows,
    finalEvaluationCases: evaluation.length,
    deployable: false,
  };
}

/** Resolves the new pool path and keeps it inside the directory the command was started from. */
function safeOutputPath(requested: string): string {
  const base = realpathSync(process.cwd());
  let existing = resolve(base, requested);
  const missing: string[] = [];
  while (!existsSync(existing)) {
    missing.unshift(basename(existing));
    existing = dirname(existing);
  }
  const canonical = join(realpathSync(existing), ...missing);
  if (canonical !== base && !canonical.startsWith(base + sep))
    throw new Error(
      `Output path ${requested} is outside the current directory ${base}`,
    );
  return canonical;
}

async function main() {
  const { values } = parseArgs({
    options: {
      "release-dir": { type: "string" },
      output: { type: "string" },
    },
  });
  if (!values["release-dir"] || !values.output)
    throw new Error(
      "Use --release-dir VERIFIED_RELEASE_DIRECTORY --output NEW_POOL_JSON",
    );
  console.log(
    JSON.stringify(
      await buildPublicReferencePool(
        values["release-dir"],
        safeOutputPath(values.output),
      ),
    ),
  );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await main();
