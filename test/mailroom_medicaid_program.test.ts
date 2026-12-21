// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that the mailroom accepts Medicaid as a program on a delivery manifest and a screening, and applies no SNAP filing clock to it.
 * @module mailroom_medicaid_program.test
 * @remarks Data handled: fabricated manifests only, in memory.
 * Access: none - pure computation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as form from "../server/domain/mailroom/manifest.js";
import { recordScreening } from "../server/domain/mailroom/snap_timing.js";
import type { AgencyConfig } from "../server/config.js";
import { DomainError } from "../server/domain/errors.js";
import { filing, mailManifest, RESCAN } from "./mailroom_fixture.js";

const cfg = {
  accountManagement: { workHours: { timeZone: "America/New_York" } },
} as AgencyConfig;
const reviewBody = (over: Record<string, unknown>) => ({
  revision: 1,
  program: "Medicaid",
  kind: "application",
  outcome: "no_urgency_identified",
  screenedAt: RESCAN,
  reason: "Readable Medicaid application; no urgency stated",
  ...over,
});
const doc = form.manifest.parse(mailManifest("x")).documents[0];

test("a manifest accepts Medicaid as the reported program and rejects other spellings", () => {
  const draft = mailManifest("x");
  const withProgram = (program: string) => ({
    ...draft,
    documents: [{ ...draft.documents[0], program }],
  });
  assert.equal(
    form.manifest.parse(withProgram("Medicaid")).documents[0].program,
    "Medicaid",
  );
  for (const program of ["medicaid", "MEDICAID", "CHIP"])
    assert.equal(form.manifest.safeParse(withProgram(program)).success, false);
});

test("a screening accepts Medicaid and records no SNAP timeline", async () => {
  const body = form.review.parse(reviewBody({}));
  const out = await recordScreening(
    {} as never,
    cfg,
    doc,
    body,
    null,
    new Date("2026-10-14T00:00:00Z"),
  );
  assert.equal(out.review.program, "Medicaid");
  assert.equal(out.timing, null);
  assert.equal(out.firstScreen, null);
});

test("SNAP filing entries are refused for a Medicaid application", async () => {
  const body = form.review.parse(
    reviewBody({
      filing: { ...filing, date: "2026-10-13", controllingEventAt: RESCAN },
    }),
  );
  await assert.rejects(
    recordScreening({} as never, cfg, doc, body, null, new Date()),
    (e: unknown) =>
      e instanceof DomainError &&
      e.message.includes("only for SNAP applications"),
  );
});
