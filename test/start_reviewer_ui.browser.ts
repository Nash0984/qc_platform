// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises the QC reviewer start page in the built app: next step, "My cases" with only the reviewer's own open cases and the returned flag, "More pages", and no horizontal scroll on a phone, in the QC Standard and Harbor designs.
 * @module start_reviewer_ui.browser
 * @remarks
 * Data handled: isolated test records only.
 * Access: normal test sign-in as a QC reviewer; never bypasses application authentication.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import type { CaseData } from "../server/domain/cases.js";

interface ListedCase {
  id: string;
  head: string;
  reviewNo: string;
  stage: number;
  returnComment?: string | null;
}

test("the reviewer start page lists own open cases, flags a returned case and keeps every page reachable", async () => {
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
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 4 });
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    const jar = await e.signin(scenario.emails.reviewerOne, scenario.password);
    const other = await e.signin(
      scenario.emails.reviewerTwo,
      scenario.password,
    );
    const list = async (cookie: string) =>
      (
        await e.app.inject({
          method: "GET",
          url: "/api/cases",
          headers: { cookie },
        })
      ).json<ListedCase[]>();
    const mine = await list(jar.cookie!);
    const theirs = await list(other.cookie!);
    assert.equal(mine.length, 2, "reviewer one is assigned two cases");
    assert.ok(theirs.length >= 1);

    const returned = mine[0];
    const comment = "Add the missing wage stub.";
    const row = (
      await e.db.query<{ data: string }>("SELECT data FROM cases WHERE id=$1", [
        returned.id,
      ])
    ).rows[0];
    const data = JSON.parse(row.data) as CaseData;
    data.returnComment = comment;
    await e.db.query("UPDATE cases SET data=$2 WHERE id=$1", [
      returned.id,
      JSON.stringify(data),
    ]);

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
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    const screenshots = "generated-artifacts/reports/verification";
    mkdirSync(screenshots, { recursive: true });

    const me = (
      await e.app.inject({
        method: "GET",
        url: "/api/auth/me",
        headers: { cookie: jar.cookie! },
      })
    ).json<{ menu: { start: string } | null }>();
    assert.equal(me.menu?.start, "reviewer");

    for (const design of ["qc-standard", "harbor"]) {
      await e.db.query(
        `INSERT INTO agency_design_system (agency_id, design_system_id) VALUES ($1, $2)
         ON CONFLICT (agency_id) DO UPDATE SET design_system_id = EXCLUDED.design_system_id`,
        [e.cfg.agencyId, design],
      );
      for (const [width, height] of [
        [1280, 900],
        [390, 844],
      ]) {
        await page.setViewportSize({ width, height });
        await page.goto(`${BASE_URL}/#/`);
        await page.reload();
        await page.locator(`html[data-design-system="${design}"]`).waitFor();
        await page
          .getByRole("heading", { name: "Your next step", exact: true })
          .waitFor();
        const cases = page.locator("section.workspace-panel", {
          has: page.getByRole("heading", { name: "My cases", exact: true }),
        });
        await cases.waitFor();
        for (const c of mine)
          await cases.getByText(c.reviewNo, { exact: false }).first().waitFor();
        for (const c of theirs.filter((t) => !mine.some((m) => m.id === t.id)))
          assert.equal(
            await page.getByText(c.reviewNo).count(),
            0,
            "another reviewer’s case is not listed",
          );
        assert.equal(
          await cases.getByText("Returned", { exact: true }).count(),
          1,
        );
        await cases
          .getByText(`Supervisor comment: ${comment}`, { exact: true })
          .waitFor();
        await page
          .getByRole("button", { name: "See all cases", exact: true })
          .waitFor();
        const more = page.getByRole("region", { name: "More pages" });
        await more.getByRole("link", { name: "My tasks" }).waitFor();
        assert.equal(
          await page.evaluate(
            "document.documentElement.scrollWidth <= innerWidth + 1",
          ),
          true,
          `no horizontal overflow at ${width}px in ${design}`,
        );
        await page.screenshot({
          path: `${screenshots}/start-reviewer-${design}-${width}.png`,
          fullPage: true,
        });
      }
    }

    await page
      .getByRole("button", { name: "See all cases", exact: true })
      .click();
    await page.getByRole("heading", { name: "Cases", exact: true }).waitFor();
    const expectedOpenCases = mine.filter(
      (c) =>
        c.stage <
        e.cfg.workflow.stages.indexOf(e.cfg.workflow.stageKinds.cleared),
    ).length;
    const urgency = page.getByRole("group", {
      name: "Quick urgency filter",
    });
    await urgency.getByRole("button", { name: /^Open\b/ }).click();
    await page
      .getByText(`Showing ${expectedOpenCases} of ${mine.length} cases`, {
        exact: true,
      })
      .waitFor();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await page
      .getByText(`Showing ${mine.length} of ${mine.length} cases`, {
        exact: true,
      })
      .waitFor();
    const screenshotPath = "generated-artifacts/reports/verification";
    for (const [width, height] of [
      [390, 844],
      [768, 1024],
      [1280, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      assert.equal(
        await page.evaluate(
          "document.documentElement.scrollWidth <= innerWidth + 1",
        ),
        true,
        `Cases page has no horizontal overflow at ${width}px`,
      );
      await page.screenshot({
        path: `${screenshotPath}/cases-queue-${width}.png`,
        fullPage: true,
      });
    }
    await page.goto(`${BASE_URL}/#/rules`);
    const ruleStatuses = page.getByRole("group", {
      name: "Quick status filter",
    });
    await ruleStatuses.waitFor();
    const noApprover = ruleStatuses.getByRole("button", {
      name: /^No approver\b/,
    });
    await noApprover.click();
    assert.equal(await noApprover.getAttribute("aria-pressed"), "true");
    await page.getByRole("button", { name: "Clear filters" }).click();
    assert.equal(
      await ruleStatuses
        .getByRole("button", { name: /^All rules\b/ })
        .getAttribute("aria-pressed"),
      "true",
    );
    for (const [width, height] of [
      [390, 844],
      [768, 1024],
      [1280, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      assert.equal(
        await page.evaluate(
          "document.documentElement.scrollWidth <= innerWidth + 1",
        ),
        true,
        `Rules page has no horizontal overflow at ${width}px`,
      );
      await page.screenshot({
        path: `${screenshotPath}/rules-list-${width}.png`,
        fullPage: true,
      });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE_URL}/#/cases`);
    await page.getByRole("link", { name: mine[0].reviewNo }).click();
    await page
      .getByRole("heading", { name: mine[0].head, exact: true })
      .waitFor();
    await page
      .getByRole("progressbar", { name: "Step requirements completed" })
      .waitFor();
    assert.equal(
      await page.evaluate(
        "document.documentElement.scrollWidth <= innerWidth + 1",
      ),
      true,
      "Case detail has no horizontal overflow at 390px",
    );
    await page.screenshot({
      path: `${screenshotPath}/reviewer-case-390.png`,
      fullPage: true,
    });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await e.app.close();
  }
});
