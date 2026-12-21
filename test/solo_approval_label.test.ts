// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the on-screen label for the software owner's approval mode: the hosted demonstration says outright that the owner can approve their own requests and that a production agency does not, and the label matches the demonstration's real settings.
 * @module solo_approval_label.test
 * @see portal/lib/solo_approval.ts; settings/agencies/hosted-demonstration/deployment.json
 * @remarks
 * Data handled: none - words and the checked-in demonstration settings only.
 * Access: none - pure computation.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { soloApprovalLabel } from "../portal/lib/solo_approval.js";

const demo = JSON.parse(
  readFileSync(
    new URL(
      "../settings/agencies/hosted-demonstration/deployment.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as { environment: string; softwareOwnership: { soloApproval: boolean } };

test("the hosted demonstration runs with solo approval on in the training environment, so the demonstration label applies to it", () => {
  assert.equal(demo.softwareOwnership.soloApproval, true);
  const label = soloApprovalLabel(true, demo.environment);
  assert.match(label.heading, /^Demonstration setting/);
  assert.match(label.short, /^demonstration setting/);
  assert.match(label.body, /hosted demonstration/);
  assert.match(label.body, /approve a request they made themselves/);
  assert.match(label.body, /production agency turns this off/);
});

test("outside the demonstration the label keeps its earlier words, and an agency with solo approval off says independent approval is required", () => {
  assert.equal(
    soloApprovalLabel(true, "production").heading,
    "Explicitly authorized solo approval",
  );
  assert.equal(
    soloApprovalLabel(true, undefined).heading,
    "Explicitly authorized solo approval",
  );
  for (const environment of ["training", "production", undefined])
    assert.equal(
      soloApprovalLabel(false, environment).heading,
      "Independent approval required",
    );
});

test("the label words follow the copy rules: jurisdiction and agency, never tenant, and no state used as an example", () => {
  for (const environment of ["training", "production"])
    for (const solo of [true, false]) {
      const { short, heading, body } = soloApprovalLabel(solo, environment);
      assert.doesNotMatch(`${short} ${heading} ${body}`, /tenant|maryland/i);
    }
});
