// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises stored-review labels, fitting, evidence, solo approval, scoring, reruns and later outcome monitoring through authenticated routes.
 * @module predictive_workflows.test
 * @remarks Data handled: isolated fabricated QC reviews only; no model/evidence response substitution.
 * Access: real password/passkey sessions and application permission checks.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { appendFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { join } from "node:path";
import { z } from "zod";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import { loadLabelledCases } from "../server/domain/labelled_cases.js";
import type { TrainingRun } from "../server/domain/second_look_training.js";
import type { MonitoringReport } from "../server/domain/model_monitoring.js";
import type { SecondLookSettingsService } from "../server/domain/second_look_settings.js";
import {
  appendPredictiveReviewYear,
  storePredictiveReviews,
} from "./predictive_review_fixture.js";
import { ELEMENT_CODES } from "../server/domain/second_look_elements.js";
import { PreApprovalService } from "../server/domain/pre_approval.js";
import { emptyCase, has, lack } from "../server/iee/canonical.js";
import { caseKeyOf } from "../server/iee/mapping.js";
import { loadPublicHypotheses } from "../server/domain/public_qc_hypotheses.js";

type SettingsReply = Awaited<ReturnType<SecondLookSettingsService["list"]>>;
const manifestSchema = z.object({
  sha256: z.record(z.string(), z.string()),
  elementCandidates: z.record(z.string(), z.string()),
});

test("stored random QC reviews train independent element candidates, require approval and monitor later outcomes", async () => {
  const e = await apiEnv((c) => {
    c.softwareOwnership.soloApproval = true;
    c.softwareOwnership.localSignIn = true;
    c.brand.jurisdictionId = "DE";
    c.preApproval = { enabled: true, sourceLabel: "predictive-test-pending" };
  });
  try {
    await storePredictiveReviews(e);
    const owner = await createTestActor(e, {
      name: "Test model owner",
      roles: ["system_admin"],
    });
    await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, owner.email);
    const jar = await owner.signIn();
    const trends = await e.call(
      jar,
      "GET",
      "/api/training/error-trends?endMonth=2025-12&months=12",
    );
    assert.equal(trends.status, 200, JSON.stringify(trends.json));
    const trend = trends.json as {
      window: { current: string[]; previous: string[] };
      population: {
        reviews: { current: number; previous: number };
        unit: string;
        limitation: string;
      };
    };
    assert.deepEqual(trend.window, {
      current: ["2025-01", "2025-12"],
      previous: ["2024-01", "2024-12"],
    });
    assert.deepEqual(trend.population.reviews, {
      current: 1200,
      previous: 1200,
    });
    assert.match(trend.population.unit, /findings, not unique cases/);
    assert.match(trend.population.limitation, /do not measure model accuracy/);
    const url = "/api/second-look";
    assert.equal((await e.call({}, "POST", `${url}/training`, {})).status, 401);
    assert.equal(
      (await e.call({}, "GET", `${url}/training/reference`)).status,
      401,
    );
    const reader = await createTestActor(e, {
      name: "Test ordinary reviewer",
      roles: ["qc_reviewer"],
    });
    assert.equal(
      (await e.call(await reader.signIn(), "POST", `${url}/training`, {}))
        .status,
      403,
    );
    const catalog = await e.db.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_name='second_look_training_runs'",
    );
    assert.ok(catalog.rows.some((r) => r.column_name === "elements"));
    const labelled = await loadLabelledCases(e.db, e.cfg.agencyId, e.qc);
    assert.equal(labelled.cases.length, 3600, JSON.stringify(labelled.skipped));
    assert.equal(labelled.cases.filter((c) => c.error).length, 1620);
    assert.equal(
      labelled.cases.filter((c) => c.elements?.includes("311")).length,
      1260,
    );
    assert.equal(
      (await e.call(await reader.signIn(), "GET", `${url}/training/reference`))
        .status,
      403,
    );
    const reference = loadPublicHypotheses().source;
    const referenceReply = await e.call(
      jar,
      "GET",
      `${url}/training/reference`,
    );
    assert.equal(referenceReply.status, 200);
    assert.deepEqual(referenceReply.json, reference);
    const response = await e.call(jar, "POST", `${url}/training`, {
      includePublicReference: true,
    });
    assert.equal(response.status, 200, JSON.stringify(response.json));
    const run = response.json as TrainingRun;
    assert.equal(run.status, "candidate", JSON.stringify(run));
    assert.equal(run.modelCard?.referencePool?.sha256, reference.sha256);
    assert.equal(run.modelCard?.trainedOn.n, 1200);
    assert.equal(run.modelCard?.validatedOn.n, 1200);
    assert.equal(run.modelCard?.targetDefinition?.id, "fns");
    assert.equal(run.evaluation.capacity?.denominator, 1200);
    assert.equal(run.evaluation.capacity?.impact.measured, false);
    assert.deepEqual(
      run.evaluation.capacity?.sweeps.map((sweep) => sweep.capacity),
      [60, 120],
    );
    assert.equal(run.evaluation.candidate?.confusion.truePositive, 420);
    assert.equal(run.evaluation.candidate?.confusion.falsePositive, 180);
    assert.equal(run.elements.length, ELEMENT_CODES.length);
    const wages = run.elements.find((r) => r.code === "311")!;
    assert.equal(wages.status, "candidate", wages.reason);
    assert.equal(wages.evaluation?.confusion.truePositive, 360);
    assert.equal(wages.evaluation?.confusion.falsePositive, 240);
    assert.equal(wages.nEvaluationErrors, 420);
    assert.equal(
      run.elements.find((r) => r.code === "363")?.status,
      "no_result",
    );
    assert.ok(
      run.elements
        .filter((r) => r.status === "no_result")
        .every((r) => r.reason.length > 10),
    );
    const history = (await e.call(jar, "GET", `${url}/training`))
      .json as TrainingRun[];
    assert.deepEqual(history[0].elements, run.elements);
    const evidence = (await e.call(jar, "GET", `${url}/evidence`)).json as {
      id: string;
      backtest: { nCases: number; confusion: { truePositive: number } };
      holdout: { nCases: number };
    }[];
    const ev = evidence.find((r) => r.id === wages.evidenceId)!;
    assert.equal(
      ev.backtest.nCases,
      1200,
      "only untouched evaluation entered approval evidence",
    );
    assert.equal(ev.backtest.confusion.truePositive, 360);
    assert.equal(ev.holdout.nCases, 1200);
    const initialSettings = (await e.call(jar, "GET", `${url}/settings`))
      .json as SettingsReply;
    assert.equal(initialSettings.current, null);
    const approve = async (
      file: string,
      evidenceId: string,
      elementCode?: string,
    ) => {
      const proposal = await e.call(jar, "POST", `${url}/settings/changes`, {
        enabled: true,
        listFile: file,
        evidenceId,
        roles: elementCode ? "core,buffer" : "core",
        reason: "Review untouched agency-local candidate evidence",
        elementCode: elementCode ?? null,
      });
      assert.equal(proposal.status, 200, JSON.stringify(proposal.json));
      const proposed = proposal.json as { id: string };
      assert.equal(typeof proposed.id, "string");
      const decision = await e.call(
        jar,
        "POST",
        `${url}/settings/changes/${proposed.id}/decision`,
        {
          approve: true,
          note: "Owner reviewed held-out counts and approves this version",
        },
      );
      assert.equal(decision.status, 200, JSON.stringify(decision.json));
    };
    await approve(run.candidateFile!, run.evidenceId!);
    await approve(wages.candidateFile!, wages.evidenceId!, "311");
    await assert.rejects(
      () =>
        createTestActor(e, {
          name: "Refused local eligibility role",
          roles: ["iee_worker"],
          staffRef: "refused-worker",
        }),
      (error: { code?: string }) => error.code === "iee_role_from_idp",
    );
    // Staff roles are provider-owned, so this service-level fixture is
    // provisioned as such. It is not a claimed external SSO/browser test.
    const worker = await createTestActor(e, {
      name: "Predictive test worker",
      roles: ["iee_worker"],
      staffRef: "predictive-worker",
      viaIdp: true,
      provisionedBy: "sign_in",
    });
    const key = randomBytes(32).toString("hex");
    const extract = randomUUID();
    await e.db.query(
      "INSERT INTO iee_extracts (id,agency_id,source_label,mapping_id,mapping_version,files_sha256,n_cases,n_rejects,loaded_by) VALUES ($1,$2,'predictive-test-pending','test',1,$3,4,0,$4)",
      [
        extract,
        e.cfg.agencyId,
        createHash("sha256").update(extract).digest("hex"),
        owner.id,
      ],
    );
    for (const [number, earned, missing] of [
      ["pending-high", 200000, false],
      ["pending-low", 0, false],
      ["pending-missing", 0, true],
      ["sampled-high", 200000, false],
    ] as const) {
      const canon = {
        ...emptyCase(caseKeyOf(key, number), "SNAP"),
        workerRef: "predictive-worker",
        householdSize: missing ? lack<number>("Test input absent") : has(2),
        members: [1, 2].map((seq) => ({
          seq,
          ageYears: has(30),
          disabled: has(false),
          abawd: has(false),
        })),
        earnedCents: has(earned),
        unearnedCents: has(0),
        medicalCents: has(0),
        dependentCareCents: has(0),
        childSupportCents: has(0),
        rentCents: has(0),
        utilityCents: has(0),
        homeless: has(false),
        homelessActual: has(false),
        categorical: has(false),
        bbce: has(false),
        expedited: has(false),
        initialMonth: has(false),
        monthsSinceCert: has(3),
        married: has(false),
        children: has(false),
        utilityFacts: has({
          heatCool: false,
          energyAssistance: false,
          otherUtility: false,
          phone: false,
        }),
        suaAnchorCents: has(null),
        reportedAmountsCents: has([earned]),
        agencyAllotmentCents: has(30000),
        agencyMonthlyIncomeCents: has(earned),
      };
      await e.db.query(
        "INSERT INTO iee_cases (id,extract_id,agency_id,case_key,canonical) VALUES ($1,$2,$3,$4,$5)",
        [
          randomUUID(),
          extract,
          e.cfg.agencyId,
          canon.caseKey,
          JSON.stringify(canon),
        ],
      );
    }
    await e.db.query(
      "INSERT INTO sample_list (agency_id,sample_month,case_type,review_no,case_number,loaded_by) VALUES ($1,'2026-06','Active','Test sampled review','sampled-high',$2)",
      [e.cfg.agencyId, owner.id],
    );
    const preapproval = new PreApprovalService(
      e.db,
      e.cfg,
      e.audit,
      () => key,
      e.secondLookDir,
    );
    const pending = await preapproval.generate();
    assert.equal(
      pending?.flags,
      1,
      "the actual trained and approved element scores an unsampled high-wage case only",
    );
    assert.equal(
      pending?.unchecked,
      1,
      "missing certified facts are unavailable, not clear",
    );
    const workerList = await preapproval.list(worker.principal);
    assert.equal(workerList.items.length, 1);
    assert.equal(workerList.items[0].flags[0].element.code, "311");
    const correction = await preapproval.respond(worker.principal, {
      flagId: workerList.items[0].flags[0].id,
      outcome: "checked_fixed",
    });
    assert.equal(correction.outcome, "checked_fixed");
    const empty = await e.call(jar, "GET", `${url}/monitoring`);
    assert.equal(empty.status, 200);
    const emptyReport = empty.json as MonitoringReport;
    assert.ok(emptyReport.models.every((m) => !m.measured));
    assert.equal(
      emptyReport.models.find((m) => m.elementCode === "311")!
        .unlinkedPreapprovalFlags,
      1,
      "a worker correction has no independent closed-QC label or supported link",
    );
    const before = readFileSync(
      join(e.secondLookDir, "lists", wages.candidateFile!),
    );
    const [rerunResponse, concurrentResponse] = await Promise.all([
      e.call(jar, "POST", `${url}/training`, {}),
      e.call(jar, "POST", `${url}/training`, {}),
    ]);
    assert.deepEqual(
      [rerunResponse.status, concurrentResponse.status].sort(),
      [200, 409],
      "memory-heavy ensemble analyses are not queued concurrently",
    );
    const accepted = [rerunResponse, concurrentResponse].find(
      (reply) => reply.status === 200,
    )!;
    const busy = [rerunResponse, concurrentResponse].find(
      (reply) => reply.status === 409,
    )!;
    assert.equal((busy.json as { error: string }).error, "training_busy");
    const retry = await e.call(jar, "POST", `${url}/training`, {});
    assert.equal(retry.status, 200, JSON.stringify(retry.json));
    const rerun = accepted.json as TrainingRun;
    const concurrent = retry.json as TrainingRun;
    assert.notEqual(concurrent.candidateFile, rerun.candidateFile);
    assert.notEqual(rerun.candidateFile, run.candidateFile);
    assert.deepEqual(
      readFileSync(join(e.secondLookDir, "lists", wages.candidateFile!)),
      before,
    );
    const manifest = manifestSchema.parse(
      JSON.parse(readFileSync(join(e.secondLookDir, "MANIFEST.json"), "utf8")),
    );
    for (const trained of [run, rerun, concurrent]) {
      assert.ok(manifest.sha256[trained.candidateFile!]);
      assert.ok(
        manifest.elementCandidates[
          trained.elements.find((r) => r.code === "311")!.candidateFile!
        ],
      );
    }
    const activeSettings = (await e.call(jar, "GET", `${url}/settings`))
      .json as SettingsReply;
    assert.equal(activeSettings.elements["311"].listFile, wages.candidateFile);
    const manifestBefore = readFileSync(join(e.secondLookDir, "MANIFEST.json"));
    mkdirSync(join(e.secondLookDir, ".publish.lock"));
    try {
      const failed = await e.call(jar, "POST", `${url}/training`, {});
      assert.equal(failed.status, 200, JSON.stringify(failed.json));
      const failedRun = failed.json as TrainingRun;
      assert.equal(failedRun.status, "evidence_failed");
      assert.equal(failedRun.candidateFile, null);
      assert.equal(failedRun.elements.length, ELEMENT_CODES.length);
      assert.ok(failedRun.noResultReason);
      assert.match(failedRun.noResultReason, /publication/);
      assert.deepEqual(
        readFileSync(join(e.secondLookDir, "MANIFEST.json")),
        manifestBefore,
      );
      const saved = (await e.call(jar, "GET", `${url}/training`))
        .json as TrainingRun[];
      assert.equal(
        saved.find((r) => r.id === failedRun.id)?.status,
        "evidence_failed",
      );
    } finally {
      rmSync(join(e.secondLookDir, ".publish.lock"), { recursive: true });
    }
    await appendPredictiveReviewYear(e, 2026, new Date().toISOString());
    const measured = await e.call(jar, "GET", `${url}/monitoring`);
    assert.equal(measured.status, 200, JSON.stringify(measured.json));
    const { models } = measured.json as MonitoringReport;
    assert.equal(models.length, 2);
    assert.equal(
      models.find((m) => m.elementCode === null)?.metrics?.confusion
        .truePositive,
      420,
    );
    assert.equal(
      models.find((m) => m.elementCode === "311")?.metrics?.confusion
        .truePositive,
      360,
    );
    assert.ok(models.every((m) => m.measured && m.metrics?.nCases === 1200));
    const scored = await e.call(jar, "POST", `${url}/runs`, {
      sampleMonth: "2026-06",
    });
    assert.equal(scored.status, 200, JSON.stringify(scored.json));
    const predictions = await e.db.query<{ n: number; flagged: number }>(
      "SELECT count(*)::int AS n, count(*) FILTER (WHERE result='flagged')::int AS flagged FROM second_look_predictions WHERE agency_id=$1",
      [e.cfg.agencyId],
    );
    assert.deepEqual(predictions.rows[0], { n: 1200, flagged: 600 });
    appendFileSync(
      join(e.secondLookDir, "lists", wages.candidateFile!),
      "\ncorruption",
    );
    const alteredReport = (await e.call(jar, "GET", `${url}/monitoring`))
      .json as MonitoringReport;
    const altered = alteredReport.models;
    assert.equal(altered.find((m) => m.elementCode === "311")?.measured, false);
    assert.equal(altered.find((m) => m.elementCode === null)?.measured, true);
    const off = await e.call(jar, "POST", `${url}/settings/emergency-off`, {
      elementCode: "311",
      reason: "Owner turns off the element model for maintenance",
    });
    assert.equal(off.status, 200, JSON.stringify(off.json));
    const disabledSettings = (await e.call(jar, "GET", `${url}/settings`))
      .json as SettingsReply;
    assert.equal(disabledSettings.elements["311"].enabled, false);
  } finally {
    await e.app.close();
  }
});
