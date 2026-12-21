// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises the intake forecast screen, data scope, and audit entries.
 * @module review_intake_forecast_ui.browser
 * @remarks Data handled: isolated test agency, test accounts and test review rows only.
 * Access: authenticates as test director and supervisor accounts.
 */
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { todayYmd } from "../server/domain/deadlines.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import type { ReviewIntakeForecast } from "../server/domain/review_intake_forecast.js";
import { attachApplication } from "./browser_transport.js";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";

test("the director can view the forecast on Unit workload; a supervisor cannot", async () => {
  assert.equal(process.env.TEST_DATABASE_URL, undefined);
  const e = await apiEnv((cfg) => {
    cfg.accountManagement.workHours.timeZone = "America/New_York";
  });
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 1 });
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    const [year, month] = todayYmd("America/New_York").split("-").map(Number);
    const date = (offset: number, day = 15) =>
      new Date(Date.UTC(year, month - 1 + offset, day, 1)).toISOString();
    const { rows: fixtures } = await e.db.query<{ data: string }>(
      "SELECT data FROM cases WHERE agency_id=$1 LIMIT 1",
      [e.cfg.agencyId],
    );
    const insert = (
      id: string,
      at: string,
      agency = e.cfg.agencyId,
      kind = "qc",
      type = "Active",
    ) =>
      e.db.query(
        `INSERT INTO cases
          (id, agency_id, review_no, case_number, case_type, sample_month, office, due_date, data, kind, created_at)
         VALUES ($1, $2, $1, $1, $5, '2025-01', 'Demo', '2026-12-01', $6, $4, $3)`,
        [id, agency, at, kind, type, fixtures[0].data],
      );
    for (let offset = -8; offset < 0; offset++) {
      await insert(`intake-${offset}-active`, date(offset));
      await insert(
        `intake-${offset}-negative`,
        offset === -1 ? date(0, 1) : date(offset),
        e.cfg.agencyId,
        "qc",
        "Negative",
      );
    }
    await insert("intake-other-agency", date(-1), "other-agency");
    await insert("intake-qa", date(-1), e.cfg.agencyId, "qa");
    await insert("intake-partial", date(0));

    const url = "/api/reports/review-intake-forecast";
    const director = await e.signin(
      scenario.emails.director,
      scenario.password,
    );
    const supervisor = await e.signin(
      scenario.emails.supervisor,
      scenario.password,
    );
    assert.equal((await e.call(director, "GET", "/api/cases")).status, 200);
    assert.equal((await e.call(supervisor, "GET", url)).status, 403);
    assert.equal((await e.call({}, "GET", url)).status, 401);
    const report = await e.call(director, "GET", url);
    assert.equal(report.status, 200);
    const forecast = report.json as ReviewIntakeForecast;
    assert.equal(forecast.status, "forecast");
    assert.equal(forecast.estimate, 2);
    assert.equal(forecast.meanAbsoluteError, 0);
    assert.equal(forecast.history.length, 7);
    assert.ok(forecast.history.every((row) => row.count === 2));
    assert.ok(!JSON.stringify(forecast).includes("intake-"));
    const { rows: audit } = await e.db.query<{ outcome: string }>(
      "SELECT outcome FROM audit_log WHERE action='report.review_intake_forecast' ORDER BY seq",
    );
    assert.deepEqual(
      audit.map((row) => row.outcome),
      ["deny", "success"],
    );

    const openAs = async (session: string) => {
      const context = await browser.newContext();
      await attachApplication(context, e.app);
      const cut = session.indexOf("=");
      await context.addCookies([
        {
          name: session.slice(0, cut),
          value: session.slice(cut + 1),
          url: BASE_URL,
          httpOnly: true,
          sameSite: "Lax",
        },
      ]);
      return context.newPage();
    };
    const page = await openAs(director.cookie!);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${BASE_URL}/#/unit-workload`);
    await page.getByText("2 new QC reviews", { exact: true }).waitFor();
    const details = page.locator("summary").filter({
      hasText: "What goes into this estimate?",
    });
    await details.focus();
    await page.keyboard.press("Enter");
    await page.getByText(/Pre-sample QA reviews are excluded/).waitFor();
    for (const width of [390, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(
        await page.evaluate<boolean>(
          "document.documentElement.scrollWidth <= innerWidth + 1",
        ),
        `page must fit at ${width}px`,
      );
    }
    assert.deepEqual(errors, []);

    const unit = await openAs(supervisor.cookie!);
    await unit.goto(`${BASE_URL}/#/unit-workload`);
    await unit.getByRole("heading", { name: "Unit workload" }).waitFor();
    assert.equal(
      await unit.getByText("Review intake forecast", { exact: true }).count(),
      0,
    );
  } finally {
    await browser.close();
    await e.app.close();
  }
});
