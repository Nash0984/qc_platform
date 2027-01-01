// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Unit and route tests for the HMAC-signed FNS-380-1 closed-QC error-cluster calibration digest export.
 * @module qc_calibration_digest.test
 * @remarks Data handled: deterministic fabricated closed-QC records only.
 * Access: route tests use isolated test actors and exercise application authorization.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildQcCalibrationDigest,
  computeWilsonLcbBps,
  DEFAULT_TOLERANCE_CENTS,
  DOC010_HARD_FLOOR_BPS,
  DOC011_BASE_FLOOR_BPS,
  DOC011_MAX_CEILING_BPS,
  QC_DIGEST_SOURCE_SYSTEM,
  SignedQcDigestAttestationSchema,
  toSignedQcDigestAttestation,
  verifyQcCalibrationDigest,
  verifySignedQcDigestAttestation,
} from "../server/domain/qc_calibration_digest.js";
import type { LabelledCase } from "../server/domain/second_look_backtest.js";
import {
  FEATURE_NAMES,
  type FeatureSet,
} from "../server/domain/second_look_features.js";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";

function makeCase(
  i: number,
  elements: string[],
  month = "2026-05",
): LabelledCase {
  const features: Record<string, { ok: true; value: number }> = {};
  for (const name of FEATURE_NAMES) features[name] = { ok: true, value: 1 };
  return {
    key: `d-${i}`,
    month,
    features: features as unknown as FeatureSet,
    error: elements.length > 0,
    errorDollars: elements.length > 0 ? 100 : 0,
    elements,
  };
}

test("computeWilsonLcbBps computes conservative 99% lower bound in basis points", () => {
  assert.equal(computeWilsonLcbBps(0, 100), 0);
  assert.equal(computeWilsonLcbBps(10, 0), 0);
  const lcb = computeWilsonLcbBps(20, 100);
  assert.ok(
    lcb > 1000 && lcb < 1500,
    `expected 99% Wilson LCB around 12.3%, got ${lcb} bps`,
  );
});

test("buildQcCalibrationDigest covers all 6 review-threshold matrix elements, consolidates resource codes, signs snake_case payloads, and projects strict attestations", () => {
  const cases = Array.from({ length: 120 }, (_, i) => {
    if (i < 20) return makeCase(i, ["311"], "2026-02");
    if (i < 35) return makeCase(i, ["363"], "2026-03");
    if (i < 45) return makeCase(i, ["161"], "2026-04");
    if (i < 55) return makeCase(i, ["365"], "2026-04");
    if (i < 65) return makeCase(i, ["130"], "2026-05");
    if (i < 68) return makeCase(i, ["330"], "2026-05");
    if (i < 71) return makeCase(i, ["211"], "2026-05");
    if (i < 75) return makeCase(i, ["211", "222"], "2026-05");
    return makeCase(i, [], "2026-05");
  });
  const key = "test-signing-key-not-production";
  const signed = buildQcCalibrationDigest({
    agencyId: "demo",
    jurisdictionCode: "DE",
    cases,
    signingKey: key,
    now: new Date("2026-06-01T00:00:00Z"),
  });

  assert.equal(signed.schema_version, 2);
  assert.equal(signed.signed, true);
  assert.equal(signed.signature_algorithm, "hmac-sha256");
  assert.equal(signed.source_system, QC_DIGEST_SOURCE_SYSTEM);
  assert.equal(signed.jurisdiction_code, "de");
  assert.equal(signed.window_start, "2026-02-01");
  assert.equal(signed.window_end, "2026-05-31");
  assert.equal(signed.total_closed_reviews, 120);
  assert.equal(signed.clusters.length, 6);

  const byCode = new Map(signed.clusters.map((c) => [c.element_code, c]));
  assert.equal(byCode.get("311")?.fns_element_code, "FNS-310-311");
  assert.equal(byCode.get("311")?.rule_id, "snap.income.earned_conversion");
  assert.equal(byCode.get("311")?.field_name, "gross_pay_cents");
  assert.ok(
    byCode.get("311")?.corroborating_subfields.includes("pay_frequency"),
  );
  assert.equal(byCode.get("161")?.doc011_threshold_bps, 9000);
  assert.equal(byCode.get("365")?.doc011_threshold_bps, 8500);
  assert.ok(
    byCode
      .get("365")
      ?.corroborating_subfields.includes(
        "out_of_pocket_net_of_reimbursement_cents",
      ),
  );
  assert.equal(byCode.get("130")?.fns_element_code, "FNS-310-130");
  assert.ok(
    byCode
      .get("130")
      ?.corroborating_subfields.includes("immigration_entry_or_grant_date"),
  );
  assert.equal(byCode.get("330")?.fns_element_code, "FNS-310-330");
  assert.equal(byCode.get("330")?.error_count_over_tolerance, 10);
  assert.ok(
    byCode
      .get("330")
      ?.corroborating_subfields.includes("account_balance_cents"),
  );

  for (const cluster of signed.clusters) {
    assert.equal(cluster.doc010_floor_bps, DOC010_HARD_FLOOR_BPS);
    assert.equal(cluster.tolerance_cents, DEFAULT_TOLERANCE_CENTS);
    assert.ok(
      cluster.doc011_threshold_bps >= DOC011_BASE_FLOOR_BPS &&
        cluster.doc011_threshold_bps <= DOC011_MAX_CEILING_BPS,
    );
  }

  assert.equal(verifyQcCalibrationDigest(signed, key), true);
  assert.equal(verifyQcCalibrationDigest(signed, "wrong-key"), false);
  assert.equal(verifyQcCalibrationDigest(signed, `  ${key}\n`), true);

  const strict = toSignedQcDigestAttestation(signed, key);
  assert.deepEqual(Object.keys(strict).sort(), [
    "agency_id",
    "clusters",
    "clusters_sha256",
    "hmac_sha256",
    "jurisdiction_code",
    "source_system",
    "window_end",
    "window_start",
  ]);
  assert.deepEqual(Object.keys(strict.clusters[0]).sort(), [
    "agency_id",
    "corroborating_subfields",
    "error_count_over_tolerance",
    "field_name",
    "fns_element_code",
    "jurisdiction_code",
    "office_id",
    "rule_id",
    "sample_count",
    "tolerance_cents",
    "window_end",
    "window_start",
  ]);
  assert.equal(SignedQcDigestAttestationSchema.safeParse(strict).success, true);
  assert.equal(verifySignedQcDigestAttestation(strict, key), true);
  assert.equal(verifySignedQcDigestAttestation(strict, "wrong-key"), false);
  assert.equal(verifySignedQcDigestAttestation(strict, `  ${key}\n`), true);
  assert.equal(
    verifySignedQcDigestAttestation(
      { ...strict, clusters_sha256: "0".repeat(64) },
      key,
    ),
    false,
  );

  const empty = buildQcCalibrationDigest({
    agencyId: "demo",
    cases: [],
    signingKey: key,
  });
  assert.equal(empty.total_closed_reviews, 0);
  assert.equal(empty.window_start, null);
  assert.equal(empty.window_end, null);
  assert.equal(empty.clusters.length, 0);
  assert.throws(() => toSignedQcDigestAttestation(empty, key), RangeError);
  assert.throws(() => toSignedQcDigestAttestation(signed, "   "), RangeError);

  const fallback = buildQcCalibrationDigest({
    agencyId: "demo",
    cases: [makeCase(0, ["140"], "2026-05")],
    officeId: "  county-north  ",
    toleranceCents: 6500,
  });
  assert.equal(fallback.clusters[0]?.rule_id, "snap.qc.element_140");
  assert.equal(fallback.clusters[0]?.field_name, "element_140");
  assert.equal(fallback.clusters[0]?.office_id, "county-north");
  assert.equal(fallback.clusters[0]?.tolerance_cents, 6500);

  const unsigned = buildQcCalibrationDigest({
    agencyId: "demo",
    jurisdictionCode: "DE",
    cases,
    signingKey: null,
  });
  assert.equal(unsigned.signed, false);
  assert.equal(unsigned.hmac_sha256, null);
  assert.equal(unsigned.clusters_sha256, signed.clusters_sha256);

  // Envelope metadata tampering must fail verification.
  assert.equal(
    verifyQcCalibrationDigest({ ...signed, agency_id: "other-agency" }, key),
    false,
  );
  assert.equal(
    verifyQcCalibrationDigest({ ...signed, window_start: "2020-01-01" }, key),
    false,
  );
  assert.equal(
    verifyQcCalibrationDigest(
      { ...signed, generated_at: "2020-01-01T00:00:00.000Z" },
      key,
    ),
    false,
  );
  assert.equal(
    verifyQcCalibrationDigest({ ...signed, hmac_sha256: null }, key),
    false,
  );
});

test("GET /api/reports/qc-calibration-digest enforces authentication, state-level permission, and strict attestation gate", async () => {
  const e = await apiEnv();
  try {
    assert.equal(
      (await e.call({}, "GET", "/api/reports/qc-calibration-digest")).status,
      401,
    );
    const reviewer = await createTestActor(e, {
      name: "Digest Reviewer",
      roles: ["qc_reviewer"],
    });
    const revJar = await reviewer.signIn();
    assert.equal(
      (await e.call(revJar, "GET", "/api/reports/qc-calibration-digest"))
        .status,
      403,
    );

    const director = await createTestActor(e, {
      name: "Digest Director",
      roles: ["qc_director"],
    });
    const dirJar = await director.signIn();
    const res = await e.call(
      dirJar,
      "GET",
      "/api/reports/qc-calibration-digest",
    );
    assert.equal(res.status, 200, JSON.stringify(res.json));
    const body = res.json as {
      schema_version: number;
      source_system: string;
      clusters_sha256: string;
    };
    assert.equal(body.schema_version, 2);
    assert.equal(body.source_system, QC_DIGEST_SOURCE_SYSTEM);
    assert.equal(body.clusters_sha256.length, 64);

    const strictRes = await e.call(
      dirJar,
      "GET",
      "/api/reports/qc-calibration-digest?strict=true",
    );
    assert.equal(strictRes.status, 409, JSON.stringify(strictRes.json));
  } finally {
    await e.app.close();
  }
});

test("a malformed month does not skip the denied-access audit entry", async () => {
  const e = await apiEnv();
  try {
    const reviewer = await createTestActor(e, {
      name: "Digest Reviewer Malformed",
      roles: ["qc_reviewer"],
    });
    const revJar = await reviewer.signIn();
    const res = await e.call(
      revJar,
      "GET",
      "/api/reports/qc-calibration-digest?from=not-a-month",
    );
    assert.equal(res.status, 403, JSON.stringify(res.json));
    const { rows } = await e.db.query<{ n: number }>(
      "SELECT count(*)::int n FROM audit_log WHERE action='report.qc_calibration_digest' AND outcome='deny'",
    );
    assert.equal(rows[0].n, 1);
  } finally {
    await e.app.close();
  }
});
