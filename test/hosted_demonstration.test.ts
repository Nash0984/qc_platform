// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies hosted demonstration policy parity while retaining the existing database identity.
 * @module hosted_demonstration.test
 * @remarks Data handled: deployment configuration only; no accounts or cases.
 * Access: local configuration checks.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadStateConfig } from "../server/config.js";

test("hosted demonstration uses the platform roles without reassigning retained records", () => {
  const hosted = loadStateConfig("hosted-demonstration");
  const demo = loadStateConfig("demo");
  const original = loadStateConfig("training");
  assert.equal(hosted.agencyId, original.agencyId);
  assert.equal(hosted.environment, original.environment);
  assert.equal(hosted.brand.jurisdictionFips, original.brand.jurisdictionFips);
  assert.deepEqual(hosted.roles, demo.roles);
  assert.deepEqual(hosted.humanGates, demo.humanGates);
  assert.deepEqual(hosted.workflow, demo.workflow);
  assert.equal(hosted.brand.agency, demo.brand.agency);
  assert.equal(hosted.brand.jurisdictionName, demo.brand.jurisdictionName);
  assert.equal(hosted.brand.accent, demo.brand.accent);
  assert.equal(
    hosted.brand.emailSender,
    "no-reply@mail.appliedpolicysystems.com",
  );
  assert.deepEqual(hosted.documents.virusScan, {
    url: "tcp://clamav.railway.internal:3310",
    timeoutMs: 30_000,
  });
  assert.deepEqual(hosted.outboundHosts, [
    "api.resend.com:443",
    "clamav.railway.internal:3310",
  ]);
  assert.equal(hosted.brand.helpPhone, undefined);
  assert.equal(hosted.brand.helpEmail, undefined);
  assert.equal(hosted.brand.privacyUrl, undefined);
  assert.equal(hosted.brand.accessibilityUrl, undefined);
  assert.equal(hosted.softwareOwnership.localSignIn, true);
  assert.equal(hosted.softwareOwnership.soloApproval, true);
  assert.equal(hosted.deploymentProfile?.dataBoundary, "agency_dedicated");
  assert.deepEqual(
    hosted.deploymentProfile?.allowedDesignSystems,
    demo.deploymentProfile?.allowedDesignSystems,
  );
});
