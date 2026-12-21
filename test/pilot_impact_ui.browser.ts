// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies the agency impact screen through a real local sign-in, keyboard navigation, and narrow, tablet, and desktop layouts.
 * @module pilot_impact_ui.browser
 * @remarks Data handled: no study or agency records; the screen is checked with an isolated test account.
 * Access: uses the product's local sign-in flow and server-created session.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { attachApplication } from "./browser_transport.js";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import { installRuleFixture } from "./rule_fixture.js";
import { readRuleFiles } from "../server/rules/store.js";
import { cpSync } from "node:fs";

const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");

test("impact screen is accessible through a signed-in session and fits common screen widths", async () => {
  const e = await apiEnv((c) => {
    c.softwareOwnership.soloApproval = true;
    c.softwareOwnership.localSignIn = true;
    c.roles.system_admin.permissions = [
      ...new Set([
        ...c.roles.system_admin.permissions,
        "second_look:configure",
        "second_look:read",
      ]),
    ];
  });
  await installRuleFixture(
    e,
    readRuleFiles().map(({ rule }) => rule),
  );
  const admin = await createTestActor(e, {
    name: "Impact screen director",
    roles: ["system_admin"],
  });
  await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, admin.email);
  const session = await admin.signIn();
  const preparer = await createTestActor(e, {
    name: "Impact study preparer",
    roles: ["system_admin"],
  });
  const approver = await createTestActor(e, {
    name: "Impact study approver",
    roles: ["qc_director"],
  });
  const allocationVerifier = await createTestActor(e, {
    name: "Impact assignment verifier",
    roles: ["system_admin"],
  });
  const qcAttester = await createTestActor(e, {
    name: "Impact QC attester",
    roles: ["system_admin"],
  });
  const [preparerSession, approverSession, allocationSession, qcSession] =
    await Promise.all([
      preparer.signIn(),
      approver.signIn(),
      allocationVerifier.signIn(),
      qcAttester.signIn(),
    ]);
  const protocol = {
    title: "Browser-verified cluster impact trial",
    workflow: "Compare advisory availability with usual practice.",
    eligiblePopulation: "Closed eligible cases in the approved trial months.",
    originalInputSnapshotReference: "BROWSER-IMPACT-INPUT",
    comparison: "advisory_available_vs_usual_practice",
    analysisMethod: "cluster_permutation_complete_randomization",
    assignmentUnit: "worker_team",
    randomizationMethod: "randomized",
    spilloverPlan: "Record any sharing across team assignments.",
    primaryOutcome: "independent_counted_qc_error",
    outcomeDefinition: "Any counted error found in blinded random QC.",
    blindedQcAssessment: true,
    baseline: { start: "2026-01", end: "2026-02" },
    followup: { start: "2026-03", end: "2026-04" },
    power: {
      baselineErrorRate: 0.1,
      minimumDetectableReduction: 0.02,
      alpha: 0.05,
      targetPower: 0.8,
      plannedOutcomeCountPerArm: 4,
      minimumClustersPerArm: 2,
      method: "Pre-registered two-proportion calculation",
    },
    reviewCapacity: {
      plannedCasesPerWeek: 40,
      plannedReviewerHoursPerWeek: 8,
    },
    measures: {
      burdenDefinition: "Additional staff review time per eligible case.",
      burdenUnit: "minutes per case",
      processingDelayDefinition: "Calendar days from intake to disposition.",
      reviewTimeDefinition: "Minutes of additional advisory review.",
      missingOutcomePlan: "Retain assigned cases and report missing bounds.",
    },
    subgroupPlans: [],
    preserveFederalQcSample: true,
    preserveRequiredAssistance: true,
  };
  const created = await e.call(
    preparerSession,
    "POST",
    "/api/second-look/pilot-impact/studies",
    protocol,
  );
  assert.equal(created.status, 200, JSON.stringify(created.json));
  const studyId = (created.json as { id: string }).id;
  assert.equal(
    (
      await e.call(
        preparerSession,
        "POST",
        `/api/second-look/pilot-impact/studies/${studyId}/submit`,
        {},
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await e.call(
        approverSession,
        "POST",
        `/api/second-look/pilot-impact/studies/${studyId}/decision`,
        {
          approve: true,
          authorizationReference: "BROWSER-IMPACT-AUTH",
          note: "Approved for the isolated browser fixture.",
        },
      )
    ).status,
    200,
  );
  const records = [];
  for (const arm of ["advisory_available", "usual_practice"] as const) {
    for (let team = 0; team < 2; team++) {
      const unitKey = hash(`${arm}-team-${team}`);
      for (let caseNumber = 0; caseNumber < 2; caseNumber++) {
        records.push({
          caseKey: hash(`${arm}-team-${team}-case-${caseNumber}`),
          assignmentUnitKey: unitKey,
          arm,
          period: "followup",
          caseMonth: "2026-03",
          qcError: arm === "usual_practice",
          advisoryFlag: "not_flagged",
          reviewMinutes: 5,
          processingDelayDays: 1,
          burdenValue: 1,
          requiredAssistanceAvailable: true,
          subgroupValues: {},
        });
      }
    }
  }
  const allocation = await e.call(
    allocationSession,
    "POST",
    `/api/second-look/pilot-impact/studies/${studyId}/attest-allocation`,
    {
      sourceReference: "BROWSER-IMPACT-ALLOCATION",
      randomizationVerified: true,
      records: records.map(({ caseKey, assignmentUnitKey, arm }) => ({
        caseKey,
        assignmentUnitKey,
        arm,
      })),
    },
  );
  assert.equal(allocation.status, 200, JSON.stringify(allocation.json));
  const attested = await e.call(
    qcSession,
    "POST",
    `/api/second-look/pilot-impact/studies/${studyId}/attest`,
    {
      sourceReference: "BROWSER-IMPACT-QC",
      blindedClosedQc: true,
      records: records.map(({ caseKey, caseMonth, qcError }) => ({
        caseKey,
        caseMonth,
        qcError,
      })),
    },
  );
  assert.equal(attested.status, 200, JSON.stringify(attested.json));
  const analyzed = await e.call(
    session,
    "POST",
    `/api/second-look/pilot-impact/studies/${studyId}/analyze`,
    {
      attestationId: (attested.json as { id: string }).id,
      allocationAttestationId: (allocation.json as { id: string }).id,
      records,
    },
  );
  assert.equal(analyzed.status, 200, JSON.stringify(analyzed.json));
  const analysisResult = (
    analyzed.json as {
      result: {
        comparison: {
          advisoryAvailable: { qcOutcomes: number };
          usualPractice: { qcOutcomes: number };
        };
      };
    }
  ).result;
  assert.equal(analysisResult.comparison.advisoryAvailable.qcOutcomes, 4);
  assert.equal(analysisResult.comparison.usualPractice.qcOutcomes, 4);
  const plannedOutcomeCount = protocol.power.plannedOutcomeCountPerArm;
  const armOutcomeCounts = [
    {
      term: "Advisory access arm",
      observed: analysisResult.comparison.advisoryAvailable.qcOutcomes,
    },
    {
      term: "Usual practice arm",
      observed: analysisResult.comparison.usualPractice.qcOutcomes,
    },
  ];
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    const context = await browser.newContext();
    await attachApplication(context, e.app);
    const split = session.cookie!.indexOf("=");
    await context.addCookies([
      {
        name: session.cookie!.slice(0, split),
        value: session.cookie!.slice(split + 1),
        url: BASE_URL,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.goto(`${BASE_URL}/#/second-look`);
    const impactTab = page.getByRole("tab", { name: "Pilot impact studies" });
    await impactTab
      .waitFor({ timeout: 10_000 })
      .catch(async (error: unknown) => {
        const auth = await page.evaluate(async () => {
          const response = await fetch("/api/auth/me");
          return { status: response.status, body: await response.text() };
        });
        throw new Error(
          JSON.stringify({
            error: error instanceof Error ? error.message : String(error),
            auth,
            body: await page.locator("body").innerText(),
            pageErrors,
          }),
        );
      });
    await impactTab.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("heading", { name: "Pilot impact" }).waitFor();
    const resultSummary = page.getByLabel("Impact result summary");
    await resultSummary.waitFor();
    await resultSummary.getByText("Inconclusive", { exact: true }).waitFor();
    const renderedSummary = await resultSummary.innerText();
    assert.ok(
      renderedSummary.includes("-100 percentage points"),
      renderedSummary,
    );
    await resultSummary.getByText("0.333").waitFor();
    await resultSummary.getByText("Exact cluster permutation").waitFor();
    await resultSummary.getByText("2 worker teams").first().waitFor();
    await resultSummary.getByText("Outcome count: passed").waitFor();
    await resultSummary.getByText("Minimum units per arm: passed").waitFor();
    await page
      .getByText(/not the probability that an effect is real/)
      .waitFor();
    for (const arm of armOutcomeCounts) {
      const countText = resultSummary
        .getByText(arm.term, { exact: true })
        .locator("xpath=following-sibling::dd[1]")
        .getByText(
          `Closed QC outcomes: ${arm.observed.toLocaleString("en-US")} of ${plannedOutcomeCount.toLocaleString("en-US")} planned`,
          { exact: true },
        );
      assert.equal(await countText.count(), 1, arm.term);
    }
    assert.equal(
      await page
        .getByRole("button", { name: "Save preregistered protocol" })
        .isDisabled(),
      true,
      "incomplete study plans cannot be saved",
    );
    await page.getByLabel("Random assignment unit (required)").focus();
    assert.equal(
      await page.evaluate<string>("document.activeElement?.id"),
      "impact-unit",
      "form controls can receive keyboard focus",
    );
    let forcedStatus:
      "reduction_supported" | "increase_supported" | "not_measured" | null =
      null;
    await page.route(
      "**/api/second-look/pilot-impact/studies",
      async (route) => {
        const response = await e.app.inject({
          method: "GET",
          url: "/api/second-look/pilot-impact/studies",
          headers: await route.request().allHeaders(),
        });
        assert.equal(response.statusCode, 200, response.body);
        const studies = response.json<
          {
            latestRun?: { result?: { status: string } };
          }[]
        >();
        if (forcedStatus) {
          for (const study of studies) {
            if (study.latestRun?.result)
              study.latestRun.result.status = forcedStatus;
          }
        }
        await route.fulfill({
          status: response.statusCode,
          contentType: "application/json",
          body: JSON.stringify(studies),
        });
      },
    );
    const statusCases = [
      {
        status: null,
        label: "Inconclusive",
        explanation:
          "The analysis did not establish whether advisory access changed counted error risk. This does not mean there was no effect.",
      },
      {
        status: "reduction_supported" as const,
        label: "Reduction supported",
        explanation:
          "The pre-registered analysis supports lower counted error risk with advisory access. This is evidence about direction, not proof or an estimate of effect size.",
      },
      {
        status: "increase_supported" as const,
        label: "Increase supported",
        explanation:
          "The pre-registered analysis supports higher counted error risk with advisory access. This is evidence about direction, not proof or an estimate of effect size.",
      },
      {
        status: "not_measured" as const,
        label: "Not measured",
        explanation:
          "The study did not meet the pre-registered requirements for a directional analysis. This is not evidence that there was no effect.",
      },
    ];
    for (const testCase of statusCases) {
      forcedStatus = testCase.status;
      await page.reload();
      await resultSummary.getByText(testCase.label, { exact: true }).waitFor();
      await resultSummary
        .getByText(testCase.explanation, { exact: true })
        .waitFor();
      for (const width of [390, 768, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        const expectedColumns = width < 640 ? 1 : width < 1280 ? 2 : 3;
        assert.equal(
          await resultSummary.evaluate((element) => {
            const el = element as {
              ownerDocument: {
                defaultView: {
                  getComputedStyle: (target: unknown) => {
                    gridTemplateColumns: string;
                  };
                } | null;
              };
            };
            return el.ownerDocument.defaultView
              ?.getComputedStyle(el)
              .gridTemplateColumns.split(" ").length;
          }),
          expectedColumns,
          `impact summary should use ${expectedColumns} columns at ${width}px`,
        );
        assert.ok(
          await page.evaluate<boolean>(
            "document.documentElement.scrollWidth <= innerWidth + 1",
          ),
          `impact screen should fit ${width}px without horizontal scrolling`,
        );
        for (const arm of armOutcomeCounts) {
          const countText = resultSummary
            .getByText(arm.term, { exact: true })
            .locator("xpath=following-sibling::dd[1]")
            .getByText(
              `Closed QC outcomes: ${arm.observed.toLocaleString("en-US")} of ${plannedOutcomeCount.toLocaleString("en-US")} planned`,
              { exact: true },
            );
          assert.ok(
            await countText.isVisible(),
            `${arm.term} counts at ${width}px`,
          );
          const bounds = await countText.boundingBox();
          assert.ok(
            bounds,
            `${arm.term} counts have a visible box at ${width}px`,
          );
          assert.ok(
            bounds.x + bounds.width <= width + 1,
            `${arm.term} counts fit within ${width}px`,
          );
          assert.ok(
            await countText.evaluate((element) => {
              const el = element as {
                scrollWidth: number;
                clientWidth: number;
              };
              return el.scrollWidth <= el.clientWidth + 1;
            }),
            `${arm.term} counts are not clipped at ${width}px`,
          );
        }
      }
    }
    assert.deepEqual(pageErrors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});
