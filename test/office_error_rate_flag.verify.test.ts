// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves X-18.3: an office whose error rate over released sampled cases passes the State's line is flagged, the rate is the analytics rate, an office on the line is not flagged, and a rule can start a draft corrective action plan.
 * @module office_error_rate_flag.verify.test
 * @see X-18.3; X-15.1
 * @remarks
 * Data handled: four test-created cases assigned to made-up offices and error amounts.
 * Access: the tests run as an administrator who defines the alert rules and a director who reads the analytics.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { AlertService } from "../server/domain/alerts.js";
import { stageMarks } from "../server/domain/stages.js";

/** Four synthetic released reviews in two offices. Summit County has one error in two cases (50.0%); Riverside County has none in two (0.0%). */
async function world() {
  const env = await apiEnv();
  const { db, cfg, audit, auth, svc } = env;
  const released = stageMarks(cfg).released;
  const scenario = await createCaseEligibilityScenario(env, {
    caseCount: 4,
    sampleMonth: "2026-05",
  });
  const ids = scenario.caseIds;
  assert.equal(ids.length, 4);
  // item8=4 (ineligible) makes the whole error amount count; item8=2 with no amount is a clean review.
  const set = (id: string, office: string, item8: number, amount: number) =>
    db.query(
      "UPDATE cases SET disposition='1', sample_month='2026-05', office=$2, item8=$3, error_amount=$4, case_type='Active', stage=$5 WHERE id=$1",
      [id, office, item8, amount, released],
    );
  await set(ids[0], "Summit County", 4, 5000);
  await set(ids[1], "Summit County", 2, 0);
  await set(ids[2], "Riverside County", 2, 0);
  await set(ids[3], "Riverside County", 2, 0);
  const adminActor = await createTestActor(env, {
    email: "office-alert-admin@example.test",
    name: "Test office alert administrator",
    roles: ["system_admin"],
  });
  const admin = adminActor.principal;
  const director = await auth.principalOf(scenario.ids.director, 2, new Date());
  // The same wiring the running application uses: the alert service reads the office rates from the case service.
  const alerts = new AlertService(db, cfg, audit, () => svc.officeRates());
  const officeAlerts = async () =>
    (
      await db.query(
        "SELECT message, case_ref FROM alerts WHERE subject_kind='office' AND resolved_at IS NULL",
      )
    ).rows as { message: string; case_ref: string }[];
  return { ...env, ids, admin, director, alerts, officeAlerts, set };
}

test("X-18.3: an office over the State line gets a flag, an office under it gets none, and the rate is the analytics rate", async () => {
  const w = await world();
  // The rate the alert uses is the rate in the analytics report (X-15.1): cases with an error over cases reviewed.
  const rates = await w.svc.officeRates();
  const summit = rates.find((r) => r.office === "Summit County")!;
  const riverside = rates.find((r) => r.office === "Riverside County")!;
  assert.equal(summit.caseRate, 0.5);
  assert.equal(riverside.caseRate, 0);
  const a = await w.svc.analytics(w.director, { releasedOnly: true });
  assert.equal(
    rates.reduce((t, r) => t + r.cases, 0),
    a.cases,
    "the office rates cover the same cases as the analytics report",
  );
  assert.equal(
    rates.reduce((t, r) => t + r.errors, 0),
    a.errors,
    "and count the same errors",
  );

  // The line is in tenths of a percent: 400 is 40.0%.
  await w.alerts.createRule(w.admin, {
    name: "Office case error rate over 40%",
    trigger: "office_case_error_rate",
    threshold: 400,
    recipients: ["supervisor", "manager"],
    channels: ["in_app"],
  });
  const r = await w.alerts.evaluate(new Date());
  assert.ok(r.created > 0, "the office over the line is flagged");
  const flagged = await w.officeAlerts();
  assert.deepEqual(
    [...new Set(flagged.map((f) => f.case_ref))],
    ["Summit County"],
  );
  assert.equal(
    flagged[0].message,
    "Office Summit County: case error rate is 50.0% over 2 sampled case(s), above the 40.0% line.",
  );
});

test("X-18.3: an office exactly on the line is not flagged, and one a tenth of a percent over it is", async () => {
  const w = await world();
  // One error in four cases is 25.0%, which is 250 in tenths of a percent.
  await w.set(w.ids[1], "Summit County", 2, 0);
  await w.set(w.ids[2], "Summit County", 2, 0);
  await w.set(w.ids[3], "Summit County", 2, 0);
  const { id } = await w.alerts.createRule(w.admin, {
    name: "Office case error rate at the line",
    trigger: "office_case_error_rate",
    threshold: 250,
    recipients: ["supervisor", "manager"],
    channels: ["in_app"],
  });
  await w.alerts.evaluate(new Date());
  assert.deepEqual(
    await w.officeAlerts(),
    [],
    "Summit County is at 25.0%, which is not over a 25.0% line",
  );
  await w.alerts.setRule(w.admin, id, { threshold: 249 });
  await w.alerts.evaluate(new Date(Date.now() + 3600_000));
  assert.equal((await w.officeAlerts()).length, 1, "it is over a 24.9% line");
});

test("X-18.3: a rule that drafts a plan starts one plan for the office, and the flag clears when the office is back under the line", async () => {
  const w = await world();
  const { id: ruleId } = await w.alerts.createRule(w.admin, {
    name: "Office case error rate over 40% with a plan",
    trigger: "office_case_error_rate",
    threshold: 400,
    recipients: ["supervisor", "manager"],
    channels: ["in_app"],
    draftsPlan: true,
  });
  await w.alerts.evaluate(new Date());
  await w.alerts.evaluate(new Date(Date.now() + 3600_000));
  const plans = (
    await w.db.query(
      "SELECT office, title, status FROM corrective_actions WHERE office='Summit County'",
    )
  ).rows;
  assert.equal(plans.length, 1, "a second run does not start a second plan");
  assert.equal(plans[0].status, "draft");
  assert.equal(plans[0].title, "Summit County: case error rate over 40.0%");
  assert.equal((await w.officeAlerts()).length, 1);

  // The State moves the line above the office's rate: the open flag is resolved. (A released case cannot be edited, so the line moves, not the case.)
  await w.alerts.setRule(w.admin, ruleId, { threshold: 600 });
  await w.alerts.evaluate(new Date(Date.now() + 2 * 3600_000));
  assert.deepEqual(await w.officeAlerts(), []);
});
