// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Unit and route tests for the HMAC-signed FNS-380-1 QC calibration digest export.
 * @module qc_calibration_digest.test
 * @remarks Data handled: deterministic fabricated closed-QC records only.
 * Access: route tests use isolated test actors and exercise application authorization.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildQcCalibrationDigest,
  computeWilsonLcbBps,
  DOC011_BASE_FLOOR_BPS,
  DOC011_MAX_CEILING_BPS,
  verifyQcCalibrationDigest,
} from "../server/domain/qc_calibration_digest.js";
import type { LabelledCase } from "../server/domain/second_look_backtest.js";
import {
  FEATURE_NAMES,
  type FeatureSet,
} from "../server/domain/second_look_features.js";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";

function makeCase(i: number, elements: string[]): LabelledCase {
  const features: Record<string, { ok: true; value: number }> = {};
  for (const name of FEATURE_NAMES) features[name] = { ok: true, value: 1 };
  return {
    key: `d-${i}`,
    month: "2026-05",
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

test("buildQcCalibrationDigest produces verifiable HMAC-SHA256 digest and respects ratchet bounds", () => {
  const cases = Array.from({ length: 100 }, (_, i) =>
    makeCase(i, i < 20 ? ["311"] : i < 30 ? ["363"] : []),
  );
  const key = "test-signing-key-not-production";
  const signed = buildQcCalibrationDigest({
    agencyId: "demo",
    cases,
    signingKey: key,
    now: new Date("2026-06-01T00:00:00Z"),
  });

  assert.equal(signed.signed, true);
  assert.equal(signed.signatureAlgorithm, "hmac-sha256");
  assert.equal(signed.totalClosedReviews, 100);
  assert.equal(signed.clusters.length, 2);
  assert.equal(signed.clusters[0].elementCode, "311");
  assert.equal(signed.clusters[0].fnsElementId, "FNS-310-311");
  assert.ok(
    signed.clusters[0].recommendedTargetSubfields.includes("pay_frequency"),
  );
  assert.ok(
    signed.clusters[0].recommendedThresholdBps >= DOC011_BASE_FLOOR_BPS &&
      signed.clusters[0].recommendedThresholdBps <= DOC011_MAX_CEILING_BPS,
  );
  assert.equal(verifyQcCalibrationDigest(signed, key), true);
  assert.equal(verifyQcCalibrationDigest(signed, "wrong-key"), false);

  const unsigned = buildQcCalibrationDigest({
    agencyId: "demo",
    cases,
    signingKey: null,
  });
  assert.equal(unsigned.signed, false);
  assert.equal(unsigned.signatureHex, null);
  assert.equal(unsigned.clustersSha256, signed.clustersSha256);

  // Envelope metadata tampering must fail verification.
  assert.equal(
    verifyQcCalibrationDigest(
      { ...signed, agencyId: "other-agency" },
      "test-signing-key",
    ),
    false,
  );
  assert.equal(
    verifyQcCalibrationDigest(
      { ...signed, samplePeriodStart: "2020-01" },
      "test-signing-key",
    ),
    false,
  );
  assert.equal(
    verifyQcCalibrationDigest(
      { ...signed, generatedAt: "2020-01-01T00:00:00.000Z" },
      "test-signing-key",
    ),
    false,
  );
});

test("GET /api/reports/qc-calibration-digest enforces authentication and state-level permission", async () => {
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
    const body = res.json as { schemaVersion: number; clustersSha256: string };
    assert.equal(body.schemaVersion, 1);
    assert.equal(body.clustersSha256.length, 64);
  } finally {
    await e.app.close();
  }
});
