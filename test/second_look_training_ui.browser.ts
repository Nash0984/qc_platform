// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the authorized model-training tab at desktop, tablet, and phone widths with the normal sign-in flow.
 * @module second_look_training_ui.browser
 * @remarks
 * Data handled: synthetic demo account and cases only.
 * Access: signs in as the seeded QC Director; no auth bypass or real records.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { installRuleFixture } from "./rule_fixture.js";
import { readRuleFiles } from "../server/rules/store.js";

test("QC Director training tab is reachable and responsive", async (t) => {
  assert.equal(process.env.TEST_DATABASE_URL, undefined);
  const out = "generated-artifacts/reports/verification";
  mkdirSync(out, { recursive: true });
  const e = await apiEnv();
  await installRuleFixture(
    e,
    readRuleFiles().map(({ rule }) => rule),
  );
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  const pageErrors: string[] = [];
  let trainingRequestStatus: string;
  try {
    const director = await createTestActor(e, {
      name: "Test Training Director",
      roles: ["qc_director"],
    });
    const jar = await director.signIn();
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
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.goto(BASE_URL + "/#/second-look");
    const trainingTab = page.getByRole("tab", {
      name: "Extra check model training",
    });
    await trainingTab
      .waitFor({ timeout: 30_000 })
      .catch(async (error: unknown) => {
        await page.screenshot({ path: `${out}/training-unavailable.png` });
        throw new Error(
          JSON.stringify({
            message: error instanceof Error ? error.message : String(error),
            pageErrors,
            screen: await page.locator("body").innerText(),
          }),
        );
      });
    const sessionBefore = await page.evaluate(async () => {
      const response = await fetch("/api/auth/me");
      const me = (await response.json()) as {
        authenticated: boolean;
        stage?: string;
        csrf?: string;
      };
      return {
        status: response.status,
        authenticated: me.authenticated,
        stage: me.stage,
        hasCsrf: Boolean(me.csrf),
      };
    });
    assert.equal(sessionBefore.status, 200);
    assert.equal(sessionBefore.authenticated, true);
    assert.equal(sessionBefore.stage, "full");
    assert.equal(sessionBefore.hasCsrf, true);
    await trainingTab.click();
    await page
      .getByText(
        /Training uses only your agency’s closed, random SNAP QC reviews/,
      )
      .waitFor({ timeout: 30_000 });
    const requested = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/api/second-look/training",
    );
    await page
      .getByRole("button", { name: "Train a draft list", exact: true })
      .click();
    const response = await requested;
    const responseBody = await response.text();
    assert.equal(response.status(), 200, responseBody);
    const run = JSON.parse(responseBody) as {
      id: string;
      status: string;
      candidateFile: string | null;
      noResultReason: string | null;
      training: { nCases: number };
    };
    trainingRequestStatus = run.status;
    assert.equal(run.status, "no_result");
    assert.equal(run.candidateFile, null);
    assert.equal(run.training.nCases, 0);
    assert.match(run.noResultReason ?? "", /three distinct sample years/);
    await page
      .getByRole("heading", { name: "No draft list was made", exact: true })
      .waitFor();
    const saved = (
      await e.db.query<{
        status: string;
        candidate_file: string | null;
        no_result_reason: string;
      }>(
        "SELECT status,candidate_file,no_result_reason FROM second_look_training_runs WHERE id=$1 AND agency_id=$2",
        [run.id, e.cfg.agencyId],
      )
    ).rows[0];
    assert.equal(saved.status, "no_result");
    assert.equal(saved.candidate_file, null);
    assert.equal(saved.no_result_reason, run.noResultReason);
    const auditCount = (
      await e.db.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM audit_log WHERE resource_id=$1 AND action='second_look.training.request' AND outcome='success'",
        [run.id],
      )
    ).rows[0].count;
    assert.equal(auditCount, 1);
    for (const [label, width, height] of [
      ["phone", 390, 844],
      ["tablet", 768, 1024],
      ["desktop", 1280, 900],
    ] as const) {
      await t.test(label, async () => {
        await page.setViewportSize({ width, height });
        await trainingTab.focus();
        await page.keyboard.press("Enter");
        await page
          .getByText(
            /Training uses only your agency’s closed, random SNAP QC reviews/,
          )
          .waitFor({ timeout: 30_000 });
        await page
          .getByRole("button", { name: "Train a draft list" })
          .waitFor();
        const noOverflow = await page.evaluate<boolean>(
          "document.documentElement.scrollWidth <= innerWidth + 1",
        );
        assert.ok(noOverflow, "no horizontal page overflow");
        await page.screenshot({
          path: `${out}/training-${label}.png`,
          fullPage: true,
        });
      });
    }
    assert.deepEqual(pageErrors, []);
    writeFileSync(
      `${out}/training-browser.json`,
      JSON.stringify(
        {
          data: "synthetic demo account",
          trainingRequestStatus,
          pageErrors,
        },
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
    await e.app.close();
  }
});
