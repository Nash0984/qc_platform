// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Drives case verification, advisory chat, and supervisory replay in Chromium with real staff sign-ins.
 * @module case_eligibility_replay.browser
 * @remarks
 * Data handled: fabricated case facts in a disposable test database.
 * Access: application-created sessions for the reviewer and supervisor.
 */
import assert from "node:assert/strict";
import { cpSync, mkdirSync } from "node:fs";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { installEligibilityExample } from "./case_eligibility_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { workCase } from "./case_work_fixture.js";

test("the reviewer can verify and replay the chat calculation, then the supervisor can link it when clearing the case", async () => {
  assert.ok(
    [
      "DATABASE_URL",
      "DATABASE_URL_DIRECT",
      "TEST_DATABASE_URL",
      "TEST_DATABASE_URL_DIRECT",
    ].every((key) => !process.env[key]),
    "Browser checks require a disposable local database.",
  );
  const e = await apiEnv((cfg) => {
    cfg.auth.localSignIn = "demo";
  });
  const scenario = await createCaseEligibilityScenario(e);
  const id = scenario.caseIds[0];
  await installEligibilityExample(e.db, [{ id }]);
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  const pageErrors: string[] = [];
  const reviewer = scenario.emails.reviewerOne;
  try {
    const login = async (email: string) => {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 900 },
      });
      await attachApplication(context, e.app);
      const session = await e.signin(email, scenario.password);
      assert.ok(session.cookie);
      const separator = session.cookie.indexOf("=");
      assert.notEqual(separator, -1);
      await context.addCookies([
        {
          name: session.cookie.slice(0, separator),
          value: session.cookie.slice(separator + 1),
          url: BASE_URL,
          httpOnly: true,
          sameSite: "Strict",
        },
      ]);
      const page = await context.newPage();
      page.on("pageerror", (error) => pageErrors.push(error.message));
      await page.goto(BASE_URL);
      await page.waitForFunction(async () => {
        const response = await fetch("/api/auth/me");
        const session = (await response.json()) as { stage?: string };
        return response.ok && session.stage === "full";
      });
      return page;
    };
    const page = await login(reviewer);
    const screenshots = "generated-artifacts/reports/verification";
    mkdirSync(screenshots, { recursive: true });
    const workAreas = page.getByRole("navigation", {
      name: "Available work areas",
      exact: true,
    });
    for (const [width, height] of [
      [1280, 900],
      [768, 900],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto(`${BASE_URL}/#/`);
      await page
        .getByRole("heading", { name: "More pages", exact: true })
        .waitFor();
      if (width === 1280) {
        await page
          .getByRole("heading", {
            name: "Responsibilities configured for your roles",
            exact: true,
          })
          .waitFor();
        await page
          .getByText(/FNS Handbook 310/)
          .first()
          .waitFor();
      }
      const links = workAreas.getByRole("link");
      const linkCount = await links.count();
      assert.ok(linkCount > 0, "authorized destinations are visible");
      for (const link of await links.all()) {
        assert.ok(await link.isVisible(), "work-area links are not collapsed");
        const box = await link.boundingBox();
        assert.ok(box && box.height >= 44, "links meet touch-target height");
      }
      assert.equal(
        await page.evaluate(
          "document.documentElement.scrollWidth <= window.innerWidth + 1",
        ),
        true,
        `no horizontal overflow at ${width}px`,
      );
      if (width === 1280 || width === 390) {
        await page.screenshot({
          path: `${screenshots}/role-work-areas-${width}.png`,
        });
        await workAreas.scrollIntoViewIfNeeded();
        await page.screenshot({
          path: `${screenshots}/role-work-areas-links-${width}.png`,
        });
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await workAreas
      .getByRole("link", { name: "My tasks", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "My tasks", exact: true })
      .waitFor();
    await page.goto(`${BASE_URL}/#/case/${id}`);
    await page
      .getByText("Verify the current case inputs", { exact: true })
      .click();
    await page
      .getByLabel("Evidence reference")
      .fill("Reviewed the October case evidence.");
    await page.getByRole("button", { name: "I verified these inputs" }).click();
    await page.getByText("Verification recorded.", { exact: true }).waitFor();
    await page
      .getByRole("link", { name: "Open case chat to calculate" })
      .click();
    const calculate = page.getByRole("button", {
      name: "Calculate SNAP eligibility",
    });
    // isVisible() answers at once, before the chat page has drawn after the link click; waitFor() waits for the button, which sits outside the collapsed context.
    await calculate.waitFor({ state: "visible", timeout: 10_000 });
    await calculate.click();
    // The values sit under the "Calculation details" disclosure, closed until opened.
    await page.getByText("Calculation details").click();
    await page
      .getByText("Advisory SNAP calculation — not a decision", { exact: true })
      .waitFor();
    await page.screenshot({
      path: `${screenshots}/case-linked-snap-advisory.png`,
      animations: "disabled",
    });
    const link = page.getByRole("link", {
      name: "Replay this calculation on the case",
    });
    const replayUrl = await link.getAttribute("href");
    assert.ok(replayUrl);
    await link.click();
    await page
      .getByText("The archived rules reproduced the saved result.")
      .waitFor();
    await page
      .getByText("Rule versions and citations", { exact: true })
      .click();
    await page
      .getByRole("region", { name: "Rule versions and citations" })
      .getByText(/273\./)
      .waitFor();
    await page.screenshot({
      path: `${screenshots}/case-linked-snap-rules-and-citations.png`,
      animations: "disabled",
    });
    assert.equal(
      await page
        .getByRole("button", {
          name: "Link this calculation to my QC decision",
        })
        .count(),
      0,
    );

    const actor = await e.auth.principalOf(
      scenario.ids.reviewerOne,
      2,
      new Date(),
    );
    await workCase(e.svc, actor, id);
    const supervisor = await login(scenario.emails.supervisor);
    await supervisor.goto(`${BASE_URL}/${replayUrl}`);
    await supervisor
      .getByRole("button", { name: "Link this calculation to my QC decision" })
      .click();
    await supervisor
      .getByText(/will be linked when you clear or return the review/)
      .waitFor();
    await supervisor
      .getByRole("button", { name: "Clear the case", exact: true })
      .click();
    await supervisor.waitForURL("**/#/review");
    assert.equal(
      (
        await e.db.query(
          "SELECT clearance_id FROM case_clearance_eligibility_evidence WHERE case_id=$1",
          [id],
        )
      ).rows.length,
      1,
      "the browser decision filed the calculation",
    );
    await supervisor.goto(`${BASE_URL}/${replayUrl}`);
    await supervisor.reload();
    await supervisor
      .getByText(/Test Supervisor\s+cleared\s+the\s+QC review/)
      .waitFor();
    await supervisor.screenshot({
      path: `${screenshots}/case-linked-snap-supervisor-clearance.png`,
      animations: "disabled",
    });
    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
  }
});
