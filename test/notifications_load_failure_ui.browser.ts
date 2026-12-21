// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises the notifications page in the built app when the hearing list does not load: the page says it did not load and offers Try again, instead of showing an empty list that reads as "nothing is due".
 * @module notifications_load_failure_ui.browser
 * @remarks
 * Data handled: isolated test records only.
 * Access: normal test sign-in as a QC supervisor; never bypasses application authentication.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";

test("a hearing list that does not load shows an error with Try again, not an empty notifications list", async () => {
  assert.ok(
    [
      "DATABASE_URL",
      "DATABASE_URL_DIRECT",
      "TEST_DATABASE_URL",
      "TEST_DATABASE_URL_DIRECT",
    ].every((key) => !process.env[key]),
    "Browser checks require isolated test storage.",
  );
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 1 });
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    const jar = await e.signin(scenario.emails.supervisor, scenario.password);
    const context = await browser.newContext();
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
    await page.route("**/api/hearings", (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "Temporary hearing list failure" }),
      }),
    );
    await page.goto(`${BASE_URL}/#/notifications`);
    await page.reload();
    await page
      .getByRole("heading", { name: "This page did not load", exact: true })
      .waitFor();
    await page.getByRole("button", { name: "Try again" }).waitFor();
  } finally {
    await browser.close();
    await e.app.close();
  }
});
