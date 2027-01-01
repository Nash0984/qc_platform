// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Produces an HMAC-authenticated SHA-256 aggregate digest of confirmed FNS-380-1 error clusters for intake document-verification thresholds.
 * @module domain/qc_calibration_digest
 * @remarks
 * Data handled: aggregate closed-QC counts by FNS-380-1 element code only; no case IDs, household names, or raw rows leave this module.
 * Access: callers enforce state-level analytics or model configuration permissions; strictly agency-scoped.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { QcRules } from "./qc_rules.js";
import { todayYmd } from "./deadlines.js";
import { loadLabelledCases } from "./labelled_cases.js";
import {
  ELEMENT_CODES,
  elementLabel,
  isElementCode,
} from "./second_look_elements.js";
import type { LabelledCase } from "./second_look_backtest.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

/** One-sided 99% normal quantile matching the intake document-verification specification. */
export const WILSON_Z_99 = 2.326;
/** Hard rejection floor and human-review confidence ratchet bounds in basis points. */
export const DOC010_HARD_FLOOR_BPS = 4000;
export const DOC011_BASE_FLOOR_BPS = 7000;
export const DOC011_MAX_CEILING_BPS = 9500;
export const DEFAULT_TOLERANCE_CENTS = 5900;
export const DEFAULT_CLIFF_BUFFER_BPS = 500;
export const QC_DIGEST_SOURCE_SYSTEM = "snap-qc-platform";

/** FNS-380-1 resource element codes (211, 222, 225) consolidated with Handbook 310 code 330. */
const RESOURCE_VEHICLE_ACCOUNT_CODES = new Set(["211", "222", "225", "330"]);

function digestOutcomeKnown(c: LabelledCase): boolean {
  return (
    !c.error ||
    (Boolean(c.elements?.length) &&
      (c.elements ?? []).every((code) => isElementCode(code) || code === "330"))
  );
}

interface ElementCalibrationSpec {
  rule_id: string;
  field_name: string;
  corroborating_subfields: readonly string[];
  matrix_floor_bps: number;
  cliff_buffer_bps: number;
}

/** Field-level review-threshold matrix keyed by FNS-380-1 / Handbook 310 element code. */
const ELEMENT_CALIBRATION_SPECS: Record<string, ElementCalibrationSpec> = {
  "311": {
    rule_id: "snap.income.earned_conversion",
    field_name: "gross_pay_cents",
    corroborating_subfields: [
      "pay_period_start_date",
      "pay_period_end_date",
      "pay_frequency",
      "ytd_gross_cents",
    ],
    matrix_floor_bps: 8800,
    cliff_buffer_bps: 500,
  },
  "363": {
    rule_id: "snap.deductions.shelter_sua",
    field_name: "utility_allowance_tier",
    corroborating_subfields: [
      "utility_obligation_type",
      "heating_cooling_indicator",
      "lease_base_rent_cents",
    ],
    matrix_floor_bps: 8500,
    cliff_buffer_bps: 500,
  },
  "161": {
    rule_id: "snap.work.abawd_hours",
    field_name: "monthly_work_hours",
    corroborating_subfields: [
      "hours_worked",
      "activity_period_month",
      "partner_certification_id",
      "exemption_code_evidence",
    ],
    matrix_floor_bps: 9000,
    cliff_buffer_bps: 1000,
  },
  "365": {
    rule_id: "snap.deductions.medical_dependent_care",
    field_name: "medical_deduction_cents",
    corroborating_subfields: [
      "expense_recurring_flag",
      "out_of_pocket_net_of_reimbursement_cents",
    ],
    matrix_floor_bps: 8500,
    cliff_buffer_bps: 500,
  },
  "130": {
    rule_id: "snap.non_financial.mixed_status_proration",
    field_name: "eligible_household_member_status",
    corroborating_subfields: [
      "immigration_entry_or_grant_date",
      "student_work_study_indicator",
    ],
    matrix_floor_bps: 8800,
    cliff_buffer_bps: 1000,
  },
  "330": {
    rule_id: "snap.resources.vehicles_and_accounts",
    field_name: "countable_resources_cents",
    corroborating_subfields: [
      "vehicle_fair_market_value_cents",
      "account_balance_cents",
    ],
    matrix_floor_bps: 8800,
    cliff_buffer_bps: 1000,
  },
};

export const QcDigestAttestationClusterSchema = z
  .object({
    agency_id: z.string(),
    jurisdiction_code: z.string().regex(/^[a-z]{2,4}$/),
    office_id: z.string(),
    fns_element_code: z.string(),
    rule_id: z.string(),
    field_name: z.string(),
    corroborating_subfields: z.array(z.string()),
    sample_count: z.number().int().min(1),
    error_count_over_tolerance: z.number().int().min(0),
    tolerance_cents: z.number().int().min(0),
    window_start: z.iso.date(),
    window_end: z.iso.date(),
  })
  .strict();

export const SignedQcDigestAttestationSchema = z
  .object({
    agency_id: z.string(),
    jurisdiction_code: z.string().regex(/^[a-z]{2,4}$/),
    source_system: z.literal(QC_DIGEST_SOURCE_SYSTEM),
    window_start: z.iso.date(),
    window_end: z.iso.date(),
    clusters: z.array(QcDigestAttestationClusterSchema),
    clusters_sha256: z.string().regex(/^[0-9a-f]{64}$/),
    hmac_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();

export const QcErrorClusterSchema = QcDigestAttestationClusterSchema.extend({
  element_code: z.string(),
  element_name: z.string(),
  error_rate_bps: z.number().int().min(0).max(10_000),
  wilson_lcb_bps: z.number().int().min(0).max(10_000),
  doc010_floor_bps: z.literal(DOC010_HARD_FLOOR_BPS),
  doc011_threshold_bps: z
    .number()
    .int()
    .min(DOC011_BASE_FLOOR_BPS)
    .max(DOC011_MAX_CEILING_BPS),
  cliff_buffer_bps: z.number().int().min(0).max(1500),
}).strict();

export const SignedQcCalibrationDigestSchema = z
  .object({
    schema_version: z.literal(2),
    agency_id: z.string(),
    jurisdiction_code: z.string().regex(/^[a-z]{2,4}$/),
    source_system: z.literal(QC_DIGEST_SOURCE_SYSTEM),
    generated_at: z.string(),
    window_start: z.iso.date().nullable(),
    window_end: z.iso.date().nullable(),
    total_closed_reviews: z.number().int().min(0),
    unknown_element_reviews: z.number().int().min(0),
    clusters: z.array(QcErrorClusterSchema),
    clusters_sha256: z.string().regex(/^[0-9a-f]{64}$/),
    signed: z.boolean(),
    signature_algorithm: z.literal("hmac-sha256").nullable(),
    hmac_sha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .nullable(),
    note: z.string(),
  })
  .strict();

export type QcDigestAttestationCluster = z.infer<
  typeof QcDigestAttestationClusterSchema
>;
export type SignedQcDigestAttestation = z.infer<
  typeof SignedQcDigestAttestationSchema
>;
export type QcErrorCluster = z.infer<typeof QcErrorClusterSchema>;
export type SignedQcCalibrationDigest = z.infer<
  typeof SignedQcCalibrationDigestSchema
>;

function normalizeJurisdictionCode(raw?: string | null): string {
  const normalized = (raw ?? "us").trim().toLowerCase();
  return /^[a-z]{2,4}$/.test(normalized) ? normalized : "us";
}

function lastDayOfMonth(ym: string): string {
  const [year, month] = ym.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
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
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total);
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
  clusters: readonly (QcErrorCluster | QcDigestAttestationCluster)[],
): string {
  return createHash("sha256").update(stableJson(clusters)).digest("hex");
}

type DigestEnvelope = Pick<
  SignedQcCalibrationDigest,
  | "schema_version"
  | "agency_id"
  | "jurisdiction_code"
  | "source_system"
  | "generated_at"
  | "window_start"
  | "window_end"
  | "total_closed_reviews"
  | "unknown_element_reviews"
  | "clusters_sha256"
>;

function digestSigningPayload(envelope: DigestEnvelope): string {
  return stableJson({
    schema_version: envelope.schema_version,
    agency_id: envelope.agency_id,
    jurisdiction_code: envelope.jurisdiction_code,
    source_system: envelope.source_system,
    generated_at: envelope.generated_at,
    window_start: envelope.window_start,
    window_end: envelope.window_end,
    total_closed_reviews: envelope.total_closed_reviews,
    unknown_element_reviews: envelope.unknown_element_reviews,
    clusters_sha256: envelope.clusters_sha256,
  });
}

function strictAttestationPayload(
  envelope: Pick<
    SignedQcDigestAttestation,
    | "agency_id"
    | "jurisdiction_code"
    | "source_system"
    | "window_start"
    | "window_end"
    | "clusters_sha256"
  >,
): string {
  return stableJson({
    agency_id: envelope.agency_id,
    jurisdiction_code: envelope.jurisdiction_code,
    source_system: envelope.source_system,
    window_start: envelope.window_start,
    window_end: envelope.window_end,
    clusters_sha256: envelope.clusters_sha256,
  });
}

function equalHex(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, "utf8");
  const b = Buffer.from(bHex, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Verifies an HMAC-SHA256 calibration digest signature in constant time. */
export function verifyQcCalibrationDigest(
  digest: DigestEnvelope &
    Pick<SignedQcCalibrationDigest, "clusters" | "hmac_sha256">,
  signingKey: string,
): boolean {
  const expectedHash = clustersDigestSha256(digest.clusters);
  if (expectedHash !== digest.clusters_sha256 || !digest.hmac_sha256)
    return false;
  const expectedSig = createHmac("sha256", signingKey.trim())
    .update(digestSigningPayload({ ...digest, clusters_sha256: expectedHash }))
    .digest("hex");
  return equalHex(digest.hmac_sha256, expectedSig);
}

/** Projects a calibration digest into the exact 8-field SignedQCDigestAttestation payload. */
export function toSignedQcDigestAttestation(
  digest: SignedQcCalibrationDigest,
  signingKey: string,
): SignedQcDigestAttestation {
  if (!digest.window_start || !digest.window_end)
    throw new RangeError(
      "Signed QC digest attestation requires non-null window_start and window_end dates.",
    );
  const key = signingKey.trim();
  if (!key)
    throw new RangeError(
      "Signed QC digest attestation requires a non-empty signing key.",
    );
  const clusters: QcDigestAttestationCluster[] = digest.clusters.map((c) => ({
    agency_id: c.agency_id,
    jurisdiction_code: c.jurisdiction_code,
    office_id: c.office_id,
    fns_element_code: c.fns_element_code,
    rule_id: c.rule_id,
    field_name: c.field_name,
    corroborating_subfields: [...c.corroborating_subfields],
    sample_count: c.sample_count,
    error_count_over_tolerance: c.error_count_over_tolerance,
    tolerance_cents: c.tolerance_cents,
    window_start: c.window_start,
    window_end: c.window_end,
  }));
  const clusters_sha256 = clustersDigestSha256(clusters);
  const hmac_sha256 = createHmac("sha256", key)
    .update(
      strictAttestationPayload({
        agency_id: digest.agency_id,
        jurisdiction_code: digest.jurisdiction_code,
        source_system: digest.source_system,
        window_start: digest.window_start,
        window_end: digest.window_end,
        clusters_sha256,
      }),
    )
    .digest("hex");
  return {
    agency_id: digest.agency_id,
    jurisdiction_code: digest.jurisdiction_code,
    source_system: digest.source_system,
    window_start: digest.window_start,
    window_end: digest.window_end,
    clusters,
    clusters_sha256,
    hmac_sha256,
  };
}

/** Verifies a strict 8-field SignedQCDigestAttestation in constant time. */
export function verifySignedQcDigestAttestation(
  attestation: SignedQcDigestAttestation,
  signingKey: string,
): boolean {
  const expectedHash = clustersDigestSha256(attestation.clusters);
  if (expectedHash !== attestation.clusters_sha256) return false;
  const expectedSig = createHmac("sha256", signingKey.trim())
    .update(
      strictAttestationPayload({
        agency_id: attestation.agency_id,
        jurisdiction_code: attestation.jurisdiction_code,
        source_system: attestation.source_system,
        window_start: attestation.window_start,
        window_end: attestation.window_end,
        clusters_sha256: expectedHash,
      }),
    )
    .digest("hex");
  return equalHex(attestation.hmac_sha256, expectedSig);
}

function buildClusterEntry(params: {
  code: string;
  name: string;
  errorCount: number;
  sampleCount: number;
  agencyId: string;
  jurisdictionCode: string;
  officeId: string;
  toleranceCents: number;
  windowStart: string;
  windowEnd: string;
}): QcErrorCluster {
  const spec: ElementCalibrationSpec = ELEMENT_CALIBRATION_SPECS[
    params.code
  ] ?? {
    rule_id: `snap.qc.element_${params.code}`,
    field_name: `element_${params.code}`,
    corroborating_subfields: [],
    matrix_floor_bps: DOC011_BASE_FLOOR_BPS,
    cliff_buffer_bps: DEFAULT_CLIFF_BUFFER_BPS,
  };
  const error_rate_bps = Math.round(
    (params.errorCount / params.sampleCount) * 10_000,
  );
  const wilson_lcb_bps = computeWilsonLcbBps(
    params.errorCount,
    params.sampleCount,
  );
  const doc011_threshold_bps = Math.min(
    DOC011_MAX_CEILING_BPS,
    Math.max(
      spec.matrix_floor_bps,
      DOC011_BASE_FLOOR_BPS + Math.round(wilson_lcb_bps * 2),
    ),
  );
  return {
    agency_id: params.agencyId,
    jurisdiction_code: params.jurisdictionCode,
    office_id: params.officeId,
    element_code: params.code,
    fns_element_code: `FNS-310-${params.code}`,
    element_name: params.name,
    rule_id: spec.rule_id,
    field_name: spec.field_name,
    corroborating_subfields: [...spec.corroborating_subfields],
    sample_count: params.sampleCount,
    error_count_over_tolerance: params.errorCount,
    tolerance_cents: params.toleranceCents,
    window_start: params.windowStart,
    window_end: params.windowEnd,
    error_rate_bps,
    wilson_lcb_bps,
    doc010_floor_bps: DOC010_HARD_FLOOR_BPS,
    doc011_threshold_bps,
    cliff_buffer_bps: spec.cliff_buffer_bps,
  };
}

/** Builds an aggregate FNS-380-1 error-cluster digest with strict attestation support. */
export function buildQcCalibrationDigest(input: {
  agencyId: string;
  jurisdictionCode?: string | null;
  cases: readonly LabelledCase[];
  toleranceCents?: number;
  officeId?: string;
  signingKey?: string | null;
  now?: Date;
}): SignedQcCalibrationDigest {
  const jurisdiction_code = normalizeJurisdictionCode(input.jurisdictionCode);
  const trimmedOffice = input.officeId?.trim();
  const office_id =
    trimmedOffice !== undefined && trimmedOffice.length > 0
      ? trimmedOffice
      : "statewide";
  const tolerance_cents =
    input.toleranceCents !== undefined &&
    Number.isInteger(input.toleranceCents) &&
    input.toleranceCents >= 0
      ? input.toleranceCents
      : DEFAULT_TOLERANCE_CENTS;

  const known = input.cases.filter(digestOutcomeKnown);
  const unknown_element_reviews = input.cases.length - known.length;
  const months = known.map((c) => c.month).sort(comparePaths);
  const startMonth = months[0] ?? null;
  const endMonth = months.at(-1) ?? null;
  const window_start = startMonth ? `${startMonth}-01` : null;
  const window_end = endMonth ? lastDayOfMonth(endMonth) : null;

  const clusters: QcErrorCluster[] = [];
  if (known.length > 0 && window_start && window_end) {
    for (const el of ELEMENT_CODES) {
      if (RESOURCE_VEHICLE_ACCOUNT_CODES.has(el.code)) continue;
      const errorCount = known.filter(
        (c) => elementLabel(c, el.code).error,
      ).length;
      if (errorCount === 0) continue;
      clusters.push(
        buildClusterEntry({
          code: el.code,
          name: el.name,
          errorCount,
          sampleCount: known.length,
          agencyId: input.agencyId,
          jurisdictionCode: jurisdiction_code,
          officeId: office_id,
          toleranceCents: tolerance_cents,
          windowStart: window_start,
          windowEnd: window_end,
        }),
      );
    }
    const resourceErrorCount = known.filter(
      (c) =>
        c.error &&
        (c.elements ?? []).some((code) =>
          RESOURCE_VEHICLE_ACCOUNT_CODES.has(code),
        ),
    ).length;
    if (resourceErrorCount > 0) {
      clusters.push(
        buildClusterEntry({
          code: "330",
          name: "Vehicles and Account Resources",
          errorCount: resourceErrorCount,
          sampleCount: known.length,
          agencyId: input.agencyId,
          jurisdictionCode: jurisdiction_code,
          officeId: office_id,
          toleranceCents: tolerance_cents,
          windowStart: window_start,
          windowEnd: window_end,
        }),
      );
    }
  }
  clusters.sort((a, b) => a.element_code.localeCompare(b.element_code));

  const generated_at = (input.now ?? new Date()).toISOString();
  const clusters_sha256 = clustersDigestSha256(clusters);
  const trimmedKey = input.signingKey?.trim() ?? "";
  const key = trimmedKey.length > 0 ? trimmedKey : null;
  const envelope: DigestEnvelope = {
    schema_version: 2,
    agency_id: input.agencyId,
    jurisdiction_code,
    source_system: QC_DIGEST_SOURCE_SYSTEM,
    generated_at,
    window_start,
    window_end,
    total_closed_reviews: known.length,
    unknown_element_reviews,
    clusters_sha256,
  };
  const hmac_sha256 = key
    ? createHmac("sha256", key)
        .update(digestSigningPayload(envelope))
        .digest("hex")
    : null;

  return {
    ...envelope,
    clusters,
    signed: hmac_sha256 !== null,
    signature_algorithm: hmac_sha256 !== null ? "hmac-sha256" : null,
    hmac_sha256,
    note:
      hmac_sha256 !== null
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
    // This digest attests to federal tolerance, never the agency's optional any_variance safeguard.
    errorLabel: "fns",
    releasedOnly: opts.releasedOnly,
  });
  const latestMonth =
    labelled.cases
      .filter(digestOutcomeKnown)
      .map((c) => c.month)
      .sort(comparePaths)
      .at(-1) ?? todayYmd(cfg.accountManagement.workHours.timeZone).slice(0, 7);
  const toleranceCents =
    qc.toleranceCentsOrNull(latestMonth) ?? DEFAULT_TOLERANCE_CENTS;
  return buildQcCalibrationDigest({
    agencyId: cfg.agencyId,
    jurisdictionCode: cfg.brand.jurisdictionId ?? "us",
    cases: labelled.cases,
    toleranceCents,
    signingKey:
      opts.signingKey !== undefined
        ? opts.signingKey
        : (process.env.QC_CALIBRATION_SIGNING_KEY ?? null),
  });
}
