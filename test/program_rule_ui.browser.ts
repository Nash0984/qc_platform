// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests program-rule fact entry and review with an isolated TANF case.
 * @module program_rule_ui.browser
 * @remarks
 * Data handled: fictional TANF case facts and isolated staff credentials.
 * Access: test-only application and database with server-created staff sessions.
 */
import { cpSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { jawnarchCapturedAxioms } from "../server/rules/jawnarch_capture.js";

test("the existing QC panel saves, verifies, and checks TANF facts on three screen widths", async () => {
  const e = await apiEnv((cfg) => {
    cfg.brand.jurisdictionId = "WA";
  });
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 1 });
  const caseId = scenario.caseIds[0];
  const row = (
    await e.db.query<{ data: string }>("SELECT data FROM cases WHERE id=$1", [
      caseId,
    ])
  ).rows[0];
  const data = JSON.parse(row.data) as { face: { program: string } };
  data.face.program = "TANF";
  await e.db.query("UPDATE cases SET data=$2 WHERE id=$1", [
    caseId,
    JSON.stringify(data),
  ]);
  const policy = await createTestActor(e, {
    name: "Browser Policy Staff",
    roles: ["policy_staff"],
  });
  const policyJar = await policy.signIn();
  const director = await e.signin(scenario.emails.director, scenario.password);
  const reviewer = await e.signin(
    scenario.emails.reviewerOne,
    scenario.password,
  );
  const source = jawnarchCapturedAxioms().rules.find(
    (rule) =>
      rule.sourceKey ===
      "governed/ga-wa-co-nj-de-ma-nc-tn-az:fr_wa_tanf_60_month_limit",
  );
  assert.ok(source?.proposal.available);
  const proposed = await e.call(policyJar, "POST", "/api/rule-changes", {
    record: source.proposal.record,
    reason: "Verify non-SNAP QC browser execution",
  });
  assert.equal(proposed.status, 200);
  await e.stepUp(scenario.emails.director, director);
  const approved = await e.call(
    director,
    "POST",
    `/api/rule-changes/${(proposed.json as { id: string }).id}/decide`,
    { approve: true, note: "Browser workflow fixture approval" },
  );
  assert.equal(approved.status, 200);
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  mkdirSync("generated-artifacts/reports/verification", { recursive: true });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    const context = await browser.newContext();
    await attachApplication(context, e.app);
    const cut = reviewer.cookie!.indexOf("=");
    await context.addCookies([
      {
        name: reviewer.cookie!.slice(0, cut),
        value: reviewer.cookie!.slice(cut + 1),
        url: BASE_URL,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(`${BASE_URL}/#/case/${caseId}`);
    await page
      .getByRole("heading", { name: "TANF QC rule review", exact: true })
      .waitFor();
    const form = page.locator("details").filter({
      has: page
        .locator("summary")
        .filter({ hasText: /^Enter program rule facts$/ }),
    });
    await form.locator("summary").click();
    await form.getByLabel("Value type", { exact: true }).selectOption("number");
    await form.getByLabel("Verified value", { exact: true }).fill("60");
    await form
      .getByLabel("Unit or meaning from the source", { exact: true })
      .fill("countable TANF months");
    const saved = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/cases/${caseId}`) &&
        response.request().method() === "PATCH",
    );
    const save = form.getByRole("button", { name: "Save program facts" });
    await save.focus();
    await page.keyboard.press("Enter");
    assert.equal((await saved).status(), 200);
    await page
      .getByText("Verify the current case inputs", { exact: true })
      .click();
    await page
      .getByLabel("Evidence reference", { exact: true })
      .fill("Fabricated TANF month history verified");
    const verified = page.waitForResponse((response) =>
      response.url().endsWith("/eligibility-verification"),
    );
    await page.getByRole("button", { name: "I verified these inputs" }).click();
    assert.equal((await verified).status(), 200);
    await page.getByText("Verification recorded.", { exact: true }).waitFor();
    const detail = page.locator("details").filter({
      has: page
        .locator("summary")
        .filter({ hasText: /^Current program rule checks$/ }),
    });
    await detail.locator("summary").click();
    await detail
      .getByRole("region", { name: "Current program rule checks" })
      .filter({ hasText: '"status": "verified"' })
      .waitFor();
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      const heading = page.getByRole("heading", {
        name: "TANF QC rule review",
        exact: true,
      });
      await heading.scrollIntoViewIfNeeded();
      assert.ok(
        await page.evaluate<boolean>(
          "document.documentElement.scrollWidth <= window.innerWidth + 1",
        ),
        `Overflow at ${width}px`,
      );
      await page.screenshot({
        path: `generated-artifacts/reports/verification/tanf-qc-${width}.png`,
      });
    }
    assert.deepEqual(errors, []);
    const stored = await e.db.query<{ data: string }>(
      "SELECT data FROM cases WHERE id=$1",
      [caseId],
    );
    assert.deepEqual(
      (JSON.parse(stored.rows[0].data) as { ruleFacts: unknown }).ruleFacts,
      {
        workFirstCountableMonths: { value: 60, unit: "countable TANF months" },
      },
    );
  } finally {
    await browser.close();
    await e.app.close();
  }
});
