// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises the signed-in practice visitor journey in a real browser: auto-populated 6-case real QC Platform, role switching in the Practice agency bar, navigating cases and letters, and resetting the sandbox.
 * @module practice_sandbox_ui.browser
 * @remarks
 * Data handled: isolated test records only; no real agency data or external mail.
 * Access: normal practice visitor sign-in; never bypasses application authentication.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { randomPassword } from "./actor_fixture.js";

test(
  "signed-in practice visitor uses the real QC Platform with 6 pre-populated cases, role switching, and sandbox reset",
  { timeout: 120_000 },
  async () => {
    assert.ok(
      [
        "DATABASE_URL",
        "DATABASE_URL_DIRECT",
        "TEST_DATABASE_URL",
        "TEST_DATABASE_URL_DIRECT",
      ].every((key) => !process.env[key]),
      "Browser checks require isolated test storage.",
    );

    const messages: { email: string; code: string }[] = [];
    const e = await apiEnv(
      (cfg) => {
        cfg.auth.practiceRegistration = true;
        cfg.auth.localSignIn = "demo";
      },
      undefined,
      undefined,
      {
        send: (email, code) => {
          messages.push({ email, code });
          return Promise.resolve();
        },
      },
    );
    const agency = await createCaseEligibilityScenario(e, { caseCount: 2 });
    cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
      recursive: true,
    });

    const browser = await chromium.launch(pdfBrowserOptions());
    try {
      const email = "browser-practice@example.test";
      const password = randomPassword(email);
      assert.equal(
        (await e.call({}, "POST", "/api/auth/practice/request", { email }))
          .status,
        200,
      );
      assert.equal(
        (
          await e.call({}, "POST", "/api/auth/practice/verify", {
            token: messages[0].code,
            password,
          })
        ).status,
        200,
      );
      const jar = await e.signin(email, password);

      const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
      });
      await attachApplication(context, e.app);
      const cut = jar.cookie!.indexOf("=");
      await context.addCookies([
        {
          name: jar.cookie!.slice(0, cut),
          value: jar.cookie!.slice(cut + 1),
          url: BASE_URL,
          httpOnly: true,
          sameSite: "Lax",
        },
      ]);

      const page = await context.newPage();
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });

      // 1. Land directly on the real QC Platform (no toy Practice guide page) with Practice agency utility bar.
      await page.goto(`${BASE_URL}/#/`, { waitUntil: "networkidle" });
      const banner = page.getByRole("region", {
        name: "Practice sandbox",
      });
      await banner.waitFor({ state: "visible", timeout: 15_000 });
      assert.ok(
        await banner.getByText("Practice agency").isVisible(),
        "Practice agency badge should be visible",
      );
      assert.equal(
        await page.getByRole("link", { name: "Practice guide" }).count(),
        0,
        "Retired Practice guide link must not appear",
      );

      // 2. Open Cases and verify all 6 auto-seeded practice cases appear, with zero real agency cases.
      await page.goto(`${BASE_URL}/#/cases`, { waitUntil: "networkidle" });
      for (const reviewNo of [
        "PRAC-2601",
        "PRAC-2602",
        "PRAC-2603",
        "PRAC-2604",
        "PRAC-2605",
        "PRAC-2606",
      ]) {
        await page
          .getByText(reviewNo, { exact: false })
          .first()
          .waitFor({ state: "visible", timeout: 15_000 });
      }
      const bodyText = await page.locator("main").innerText();
      // The page shows review numbers, so those are what a real case would leak.
      const real = (
        await e.db.query<{ review_no: string }>(
          "SELECT review_no FROM cases WHERE id = ANY($1::text[])",
          [agency.caseIds],
        )
      ).rows;
      assert.equal(real.length, agency.caseIds.length);
      for (const { review_no } of real)
        assert.ok(
          !bodyText.includes(review_no),
          `Real agency case ${review_no} must never appear in practice UI`,
        );

      // A cleared case is closed for changes and shows its result.
      await page.getByText("PRAC-2606", { exact: false }).first().click();
      await page
        .getByRole("heading", { name: /Practice Household F/ })
        .waitFor({ state: "visible", timeout: 15_000 });
      const clearedCaseText = await page.locator("main").innerText();
      assert.match(clearedCaseText, /6\s+of\s+7\s*Cleared/);
      assert.ok(
        clearedCaseText.includes("Cleared. The case is closed for changes."),
      );
      assert.doesNotMatch(
        clearedCaseText,
        /Waiting for a supervisor to clear it/,
      );
      // 3. Switch simulated role perspective in the Practice agency bar.
      const roleSelect = page.getByLabel("Simulated role perspective");
      await page.goto(`${BASE_URL}/#/cases`, { waitUntil: "networkidle" });
      await roleSelect.selectOption("qc_supervisor");
      await page
        .getByText("Switched role perspective to QC supervisor.", {
          exact: false,
        })
        .waitFor({ state: "visible", timeout: 15_000 });
      assert.equal(await roleSelect.inputValue(), "qc_supervisor");

      // 4. Open Letters inside the sandbox to confirm local letter workflows render cleanly.
      await page.goto(`${BASE_URL}/#/letters`, { waitUntil: "networkidle" });
      await page
        .locator("main")
        .getByRole("heading")
        .first()
        .waitFor({ state: "visible", timeout: 15_000 });

      // 5. Click Reset sandbox and confirm the refreshed 6 cases load cleanly.
      await page.goto(`${BASE_URL}/#/cases`, { waitUntil: "networkidle" });
      await banner.getByRole("button", { name: "Reset sandbox" }).click();
      await page
        .getByText("PRAC-2601", { exact: false })
        .first()
        .waitFor({ state: "visible", timeout: 15_000 });

      assert.deepEqual(
        pageErrors,
        [],
        `Uncaught page errors: ${pageErrors.join("; ")}`,
      );
      assert.deepEqual(
        consoleErrors,
        [],
        `Console errors: ${consoleErrors.join("; ")}`,
      );
    } finally {
      await browser.close();
      await e.app.close();
      await e.db.close();
    }
  },
);
