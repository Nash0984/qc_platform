// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the second-look accuracy monitor, including its scheduled run as the system: it measures the share of flagged cases with a QC error in their final result (the back-test's measure, not the recheck decision) for the approved list digest only; month classes (thin, ok, warning, alert), a seeded bad month that raises one alert for QA leads and no repeat on a second run, a thin month that is never judged, and the refusal of people without permission.
 * @module model_monitoring.test
 * @see X-16.2; HG-10
 * @remarks
 * Data handled: demo-agency cases and test users; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { SecondLookSettingsService } from "../server/domain/second_look_settings.js";
import { AlertService } from "../server/domain/alerts.js";
import {
  ModelMonitoringService,
  classifyMonth,
} from "../server/domain/model_monitoring.js";
import { insertEvidence } from "./second_look_evidence_fixture.js";

const FILE = "blended_delivery_Delaware_2022_2024_budget05.csv";

test("classifyMonth: thin, ok, warning and alert", () => {
  assert.equal(classifyMonth(5, 10, 0.5).level, "thin");
  assert.equal(classifyMonth(20, 40, 0.5).level, "ok");
  assert.equal(classifyMonth(14, 40, 0.5).level, "warning");
  assert.equal(classifyMonth(4, 40, 0.5).level, "alert");
});

test("a bad month raises one alert for QA leads; a thin month is never judged; no permission is refused", async () => {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 1 });
  const agency = e.cfg.agencyId;
  const caseId = scenario.caseIds[0];
  const mk = (role: "system_admin" | "qc_director") =>
    createTestActor(e, { name: `Test ${role}`, roles: [role] }).then(
      (actor) => actor.principal,
    );
  const admin = await mk("system_admin"),
    director = await mk("qc_director");
  const settings = new SecondLookSettingsService(e.db, e.cfg, e.audit);
  const { id } = await settings.propose(admin, {
    enabled: true,
    listFile: FILE,
    roles: "core",
    reason: "Turn the screen on for the pilot",
    evidenceId: await insertEvidence(e.db, agency, FILE, "core", admin.id),
  });
  await settings.decide(director, id, {
    approve: true,
    note: "Approved for the pilot",
  });

  const sha = (
    await e.db.query<{ rules_sha256: string }>(
      "SELECT rules_sha256 FROM second_look_evidence LIMIT 1",
    )
  ).rows[0].rules_sha256;
  const t = (
    await e.db.query<{ office: string; data: string; due_date: unknown }>(
      "SELECT office, data, due_date FROM cases WHERE id=$1",
      [caseId],
    )
  ).rows[0];
  /** One run of `judged` flagged cases with a final QC result, `errors` of them ineligible; `list` is the digest the run used. */
  const seed = async (
    month: string,
    judged: number,
    errors: number,
    list = sha,
  ) => {
    const run = randomUUID();
    await e.db.query(
      "INSERT INTO second_look_runs (id,agency_id,sample_month,model_id,model_version,list_file,list_sha256,budget,roles,comparison_seed,n_cases,n_flagged,n_not_flagged,n_unavailable,n_comparison,run_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,0,0,0,$13)",
      [
        run,
        agency,
        month,
        "m",
        "1",
        FILE,
        list,
        "05",
        "core",
        "s",
        judged,
        judged,
        admin.id,
      ],
    );
    for (let i = 0; i < judged; i++) {
      const cid = randomUUID();
      await e.db.query(
        "INSERT INTO cases (id, agency_id, review_no, case_number, case_type, sample_month, office, stage, due_date, data) VALUES ($1,$2,$3,$4,'Active',$5,$6,stage_mark('cleared'),$7,$8)",
        [
          cid,
          agency,
          `M-${run}-${i}`,
          `M${month}${i}${list[0]}`,
          month,
          t.office,
          t.due_date,
          t.data,
        ],
      );
      const pid = randomUUID();
      await e.db.query(
        "INSERT INTO second_look_predictions (id,agency_id,case_id,run_kind,sample_month,model_id,model_version,list_file,list_sha256,budget,roles,result,run_by) VALUES ($1,$2,$3,'file_run',$4,'m','1',$5,$6,'05','core','flagged',$7)",
        [pid, agency, cid, month, FILE, list, admin.id],
      );
      // PostgreSQL timestamps and the fixture clock can share a millisecond.
      // A final outcome must be strictly later than the prediction.
      await setTimeout(5);
      await e.db.query(
        "INSERT INTO case_results (case_id,round,agency_id,item8,allotment_cents,error_amount_cents,below_tier,input_hash,rule_trace,rule_set_hash,frozen_by,frozen_at) VALUES ($1,1,$2,$3,30000,$4,false,$5,'[]',$5,'test',clock_timestamp())",
        [
          cid,
          agency,
          i < errors ? 4 : 1,
          i < errors ? 30000 : 0,
          "a".repeat(64),
        ],
      );
      await e.db.query(
        "INSERT INTO second_look_worklist (run_id,prediction_id,agency_id,case_id,position,arm) VALUES ($1,$2,$3,$4,$5,'flagged')",
        [run, pid, agency, cid, i + 1],
      );
      // A supervisor's recheck says "corrected" for every case: the measure ignores it and reads the QC result.
      await e.db.query(
        "INSERT INTO second_look_dispositions (id,agency_id,run_id,prediction_id,disposition,decided_by) VALUES ($1,$2,$3,$4,'reviewed_corrected',$5)",
        [randomUUID(), agency, run, pid, admin.id],
      );
    }
  };
  // Cases scored by another file under the same name do not count.
  await seed("2026-07", 30, 30, "b".repeat(64));
  await seed("2026-08", 40, 6);
  await seed("2026-09", 5, 0);

  const alerts = new AlertService(e.db, e.cfg, e.audit);
  await alerts.createRule(admin, {
    name: "Model accuracy monitoring",
    trigger: "model_accuracy",
    threshold: null,
    recipients: ["manager"],
    channels: ["in_app"],
  });
  const mon = new ModelMonitoringService(e.db, e.cfg, e.audit, alerts);
  await assert.rejects(
    () => mon.check({ ...director, roles: ["reviewer"] }),
    (x: { status?: number; code?: string; message?: string }) =>
      x.status === 403 || x.code === "forbidden",
  );
  const r1 = await mon.check(admin);
  assert.equal(
    r1.months.find((m) => m.month === "2026-07"),
    undefined,
    "another digest is not this list",
  );
  assert.deepEqual(
    [r1.latest?.reviewed, r1.latest?.corrected],
    [40, 6],
    "six of forty flagged cases had a QC error",
  );
  assert.equal(r1.months.find((m) => m.month === "2026-09")!.level, "thin");
  assert.equal(r1.latest!.month, "2026-08");
  assert.equal(r1.latest!.level, "alert");
  assert.ok(r1.alertsRaised >= 1);
  const r2 = await mon.check(admin);
  assert.equal(r2.alertsRaised, 0, "a second run must not repeat the alert");
  const scheduled = await mon.runScheduled();
  assert.equal(
    scheduled.alertsRaised,
    0,
    "the scheduled run reads the same alerts and repeats none",
  );
  assert.equal(scheduled.latest!.level, "alert");
  const systemRuns = (
    await e.db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM audit_log WHERE action='second_look.monitoring.check' AND actor_id='system'",
    )
  ).rows[0].n;
  assert.equal(systemRuns, 1, "the scheduled run is audited as the system");
  const n = (
    await e.db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM alerts WHERE subject_kind='model'",
    )
  ).rows[0].n;
  assert.equal(n, r1.alertsRaised);
});
