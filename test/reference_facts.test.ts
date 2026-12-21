// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that screens get the due-soon window, the processing period and the rule-figure counts from the server, so no page types them in.
 * @module reference_facts.test
 * @remarks
 * Data handled: invented users; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { apiEnv } from "./support.js";

test("the reference data carries the due-soon window, the 30-day period and the figure counts", async () => {
  const e = await apiEnv();
  await createCaseEligibilityScenario(e);
  const actor = await createTestActor(e, {
    name: "Test policy reviewer",
    roles: ["qc_reviewer"],
  });
  const jar = await actor.signIn();
  const r = (await e.call(jar, "GET", "/api/reference")).json;
  assert.equal(r.dueSoonDays, 14);
  assert.equal(r.processingDays, 30);
  assert.ok(
    r.figures.inForce > 0 &&
      r.figures.unchecked >= 0 &&
      r.figures.unchecked <= r.figures.inForce,
  );
  assert.ok(Number.isInteger(r.dispositionDays));
});
