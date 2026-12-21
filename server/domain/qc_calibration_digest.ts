// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Produces an HMAC-authenticated SHA-256 aggregate digest of confirmed FNS-380-1 error clusters for closed-loop intake/document-review calibration (PercepLog contract).
 * @module domain/qc_calibration_digest
 * @remarks
 * Data handled: aggregate closed-QC counts by FNS-380-1 element code only; no case IDs, household names, or raw rows leave this module.
 * Access: callers enforce state-level analytics or model configuration permissions; strictly agency-scoped.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Db } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { QcRules } from "./qc_rules.js";
import { loadLabelledCases } from "./labelled_cases.js";
import {
  ELEMENT_CODES,
  elementLabel,
  elementOutcomeKnown,
} from "./second_look_elements.js";
import type { LabelledCase } from "./second_look_backtest.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

/** One-sided 99% normal quantile matching PercepLog calibration specification. */
export const WILSON_Z_99 = 2.3263478740408408;
/** Minimum and maximum human-review confidence ratchet bounds in basis points (70.00% to 95.00%). */
export const DOC011_BASE_FLOOR_BPS = 7000;
export const DOC011_MAX_CEILING_BPS = 9500;

/** Known intake verification subfields keyed by FNS-310 element code (aligned with Tax & Benefits Policy Navigator). */
const ELEMENT_SUBFIELDS: Record<string, readonly string[]> = {
  "311": [
    "pay_period_start_date",
    "pay_period_end_date",
    "pay_frequency",
    "ytd_gross_cents",
  ],
  "363": [
    "utility_obligation_type",
    "heating_cooling_indicator",
    "lease_base_rent_cents",
  ],
  "170": [
    "hours_worked",
    "activity_period_month",
    "partner_certification_id",
    "exemption_code_evidence",
  ],
  "365": ["expense_recurring_flag", "medical_expense_receipt_date"],
};

export interface QcErrorCluster {
  elementCode: string;
  fnsElementId: string;
  elementName: string;
  errorCount: number;
  totalReviews: number;
  errorRateBps: number;
  wilsonLcbBps: number;
  recommendedThresholdBps: number;
  recommendedTargetSubfields: string[];
}

export interface SignedQcCalibrationDigest {
  schemaVersion: 1;
  agencyId: string;
  generatedAt: string;
  samplePeriodStart: string | null;
  samplePeriodEnd: string | null;
  totalClosedReviews: number;
  unknownElementReviews: number;
  clusters: QcErrorCluster[];
  clustersSha256: string;
  signed: boolean;
  signatureAlgorithm: "hmac-sha256" | null;
  signatureHex: string | null;
  note: string;
}

/** One-sided 99% Wilson lower confidence bound in integer basis points [0, 10000]. */
export function computeWilsonLcbBps(
  errors: number,
  total: number,
  z = WILSON_Z_99,
): number {
  if (!Number.isInteger(errors) || !Number.isInteger(total) || total <= 0)
    return 0;
  if (errors <= 0) return 0;
  const clamped = Math.min(errors, total);
  const p = clamped / total;
  const z2 = z * z;
  const denom = 1 + z2 / total;
  const center = p + z2 / (2 * total);
  const margin =
    z * Math.sqrt((p * (1 - p)) / total + z2 / (4 * total * total));
  const lcb = Math.max(0, (center - margin) / denom);
  return Math.min(10_000, Math.round(lcb * 10_000));
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const rec = value as Record<string, unknown>;
    return `{${Object.keys(rec)
      .sort(comparePaths)
      .map((k) => `${JSON.stringify(k)}:${stableJson(rec[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** Computes the deterministic SHA-256 digest of the sorted error clusters. */
export function clustersDigestSha256(
  clusters: readonly QcErrorCluster[],
): string {
  return createHash("sha256").update(stableJson(clusters)).digest("hex");
}

type DigestEnvelope = Pick<
  SignedQcCalibrationDigest,
  | "schemaVersion"
  | "agencyId"
  | "generatedAt"
  | "samplePeriodStart"
  | "samplePeriodEnd"
  | "totalClosedReviews"
  | "unknownElementReviews"
  | "clustersSha256"
>;

function digestSigningPayload(envelope: DigestEnvelope): string {
  return stableJson({
    schemaVersion: envelope.schemaVersion,
    agencyId: envelope.agencyId,
    generatedAt: envelope.generatedAt,
    samplePeriodStart: envelope.samplePeriodStart,
    samplePeriodEnd: envelope.samplePeriodEnd,
    totalClosedReviews: envelope.totalClosedReviews,
    unknownElementReviews: envelope.unknownElementReviews,
    clustersSha256: envelope.clustersSha256,
  });
}

/** Verifies an HMAC-SHA256 calibration digest signature in constant time. */
export function verifyQcCalibrationDigest(
  digest: DigestEnvelope &
    Pick<SignedQcCalibrationDigest, "clusters" | "signatureHex">,
  signingKey: string,
): boolean {
  const expectedHash = clustersDigestSha256(digest.clusters);
  if (expectedHash !== digest.clustersSha256 || !digest.signatureHex)
    return false;
  const expectedSig = createHmac("sha256", signingKey)
    .update(digestSigningPayload({ ...digest, clustersSha256: expectedHash }))
    .digest("hex");
  const a = Buffer.from(digest.signatureHex, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Builds an aggregate FNS-380-1 error-cluster digest from labelled closed QC cases. */
export function buildQcCalibrationDigest(input: {
  agencyId: string;
  cases: readonly LabelledCase[];
  signingKey?: string | null;
  now?: Date;
}): SignedQcCalibrationDigest {
  const known = input.cases.filter(elementOutcomeKnown);
  const unknownElementReviews = input.cases.length - known.length;
  const months = known.map((c) => c.month).sort(comparePaths);
  const samplePeriodStart = months[0] ?? null;
  const samplePeriodEnd = months.at(-1) ?? null;

  const clusters: QcErrorCluster[] = [];
  if (known.length > 0) {
    for (const el of ELEMENT_CODES) {
      const errorCount = known.filter(
        (c) => elementLabel(c, el.code).error,
      ).length;
      if (errorCount === 0) continue;
      const errorRateBps = Math.round((errorCount / known.length) * 10_000);
      const wilsonLcbBps = computeWilsonLcbBps(errorCount, known.length);
      const recommendedThresholdBps = Math.min(
        DOC011_MAX_CEILING_BPS,
        Math.max(
          DOC011_BASE_FLOOR_BPS,
          DOC011_BASE_FLOOR_BPS + Math.round(wilsonLcbBps * 2),
        ),
      );
      clusters.push({
        elementCode: el.code,
        fnsElementId: `FNS-310-${el.code}`,
        elementName: el.name,
        errorCount,
        totalReviews: known.length,
        errorRateBps,
        wilsonLcbBps,
        recommendedThresholdBps,
        recommendedTargetSubfields: [...(ELEMENT_SUBFIELDS[el.code] ?? [])],
      });
    }
  }
  clusters.sort((a, b) => a.elementCode.localeCompare(b.elementCode));

  const generatedAt = (input.now ?? new Date()).toISOString();
  const clustersSha256 = clustersDigestSha256(clusters);
  const trimmedKey = input.signingKey?.trim() ?? "";
  const key = trimmedKey.length > 0 ? trimmedKey : null;
  const envelope: DigestEnvelope = {
    schemaVersion: 1,
    agencyId: input.agencyId,
    generatedAt,
    samplePeriodStart,
    samplePeriodEnd,
    totalClosedReviews: known.length,
    unknownElementReviews,
    clustersSha256,
  };
  const signatureHex = key
    ? createHmac("sha256", key)
        .update(digestSigningPayload(envelope))
        .digest("hex")
    : null;

  return {
    ...envelope,
    clusters,
    signed: signatureHex !== null,
    signatureAlgorithm: signatureHex !== null ? "hmac-sha256" : null,
    signatureHex,
    note: signatureHex
      ? "HMAC-SHA256 signed aggregate FNS-380-1 error-cluster digest from closed random SNAP QC reviews. Contains aggregate counts only."
      : "Unsigned aggregate digest: set QC_CALIBRATION_SIGNING_KEY to enable HMAC-SHA256 attestation for downstream intake systems.",
  };
}

/** Loads the agency's eligible closed random SNAP QC reviews and builds the signed calibration digest. */
export async function generateAgencyQcCalibrationDigest(
  db: Db,
  cfg: AgencyConfig,
  qc: QcRules,
  opts: {
    fromMonth?: string;
    toMonth?: string;
    signingKey?: string | null;
    releasedOnly?: boolean;
  } = {},
): Promise<SignedQcCalibrationDigest> {
  const labelled = await loadLabelledCases(db, cfg.agencyId, qc, {
    fromMonth: opts.fromMonth,
    toMonth: opts.toMonth,
    errorLabel: cfg.qcSafeguards?.errorLabel ?? "fns",
    releasedOnly: opts.releasedOnly,
  });
  return buildQcCalibrationDigest({
    agencyId: cfg.agencyId,
    cases: labelled.cases,
    signingKey:
      opts.signingKey !== undefined
        ? opts.signingKey
        : (process.env.QC_CALIBRATION_SIGNING_KEY ?? null),
  });
}
