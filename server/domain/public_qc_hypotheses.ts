// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Loads versioned public SNAP predicates as optional vocabulary, never agency evidence or an approved model.
 * @module domain/public_qc_hypotheses
 * @remarks
 * Data handled: versioned public aggregate predicates, source metadata and checksums; no record-level household data.
 * Access: optional reference during authorized model training; agency training data and approval remain separate.
 */
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { FEATURE_NAMES } from "./second_look_features.js";
import { referenceDataRoot } from "../reference_data_storage/reference_data_location.js";

export const PUBLIC_REFERENCE_RECEIPT =
  "ml_pipeline/public_qc_reference_release.json";
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const receiptSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  program: z.literal("SNAP"),
  dataset_sha256: digest,
  build_manifest_sha256: digest,
  input_manifest_sha256: digest,
});
const templateSchema = z.object({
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
});
const poolSchema = z.object({
  schemaVersion: z.literal(1),
  kind: z.literal("snap_public_reference_hypothesis_pool"),
  id: z.string(),
  program: z.literal("SNAP"),
  deployable: z.literal(false),
  agencyValidation: z.literal(false),
  tenantRecords: z.literal(0),
  source: z.object({ receipt: receiptSchema }),
  protocol: z.object({
    id: z.string(),
    sha256: digest,
    features: z.record(z.string(), z.unknown()),
    target: z.object({ limitations: z.string() }),
  }),
  modelCard: z.object({
    provenance: z.literal("public_reference"),
    claimAllowed: z.literal(false),
  }),
  templates: z.array(templateSchema).max(100_000),
  benchmark: z.object({ impactMeasured: z.literal(false) }),
});

export function publicHypothesisFile(root = referenceDataRoot()): string {
  const receipt = receiptSchema.parse(
    JSON.parse(readFileSync(join(root, PUBLIC_REFERENCE_RECEIPT), "utf8")),
  );
  return join("settings/screening/snap-public-reference", `${receipt.id}.json`);
}

/** Validate provenance and return predicates without public training rows or performance weights. */
export function loadPublicHypotheses(root = referenceDataRoot()) {
  const receipt = receiptSchema.parse(
    JSON.parse(readFileSync(join(root, PUBLIC_REFERENCE_RECEIPT), "utf8")),
  );
  const file = publicHypothesisFile(root);
  if (statSync(join(root, file)).size > 64 * 1024 * 1024)
    throw new Error("Public hypothesis artifact exceeds its supported size");
  const bytes = readFileSync(join(root, file));
  const pool = poolSchema.parse(JSON.parse(bytes.toString("utf8")));
  const protocolSha256 = createHash("sha256")
    .update(
      readFileSync(join(root, "ml_pipeline/public_reference_protocol.json")),
    )
    .digest("hex");
  if (
    pool.id !== receipt.id ||
    JSON.stringify(pool.source.receipt) !== JSON.stringify(receipt) ||
    pool.protocol.sha256 !== protocolSha256
  )
    throw new Error(
      "Public hypothesis provenance differs from the verified reference receipt",
    );
  const features = Object.keys(pool.protocol.features);
  if (
    pool.templates.some((template) =>
      template.conditions.some(
        (condition) => !features.includes(condition.feature),
      ),
    )
  )
    throw new Error(
      "Public hypothesis uses a feature outside its declared source mapping",
    );
  return {
    templates: pool.templates,
    source: {
      id: pool.id,
      file,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      datasetSha256: receipt.dataset_sha256,
      protocolSha256: pool.protocol.sha256,
      nTemplates: pool.templates.length,
      features,
      scope:
        "SNAP public-reference predicate hypotheses only; not agency validation" as const,
      targetLimitations: pool.protocol.target.limitations,
      use: "Predicate vocabulary only. All support, screening, ranking and final evaluation use agency-local closed random QC reviews." as const,
    },
  };
}
export type PublicHypothesisSource = ReturnType<
  typeof loadPublicHypotheses
>["source"];
export type PublicHypothesisTemplate = z.infer<typeof templateSchema>;
