// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that work-only roles cannot open or fetch governed second-look settings from the browser.
 * @module second_look_permissions_ui.browser
 * @remarks Data handled: isolated synthetic accounts, sessions and settings counts only.
 * Access: normal password/passkey fixture sign-in; forbidden API requests must still be refused.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { attachApplication } from "./browser_transport.js";
import { installRuleFixture } from "./rule_fixture.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { readRuleFiles } from "../server/rules/store.js";

test("reviewers and supervisors cannot navigate into governed settings, including stale tab links", async () => {
  assert.ok(
    [
      "DATABASE_URL",
      "DATABASE_URL_DIRECT",
      "TEST_DATABASE_URL",
      "TEST_DATABASE_URL_DIRECT",
    ].every((key) => !process.env[key]),
  );
  const e = await apiEnv();
  const requiredRuleIds = new Set([
    "qc.disposition_days",
    "snap.app.processing_days",
  ]);
  const rules = readRuleFiles()
    .filter(({ rule }) => requiredRuleIds.has(rule.id))
    .map(({ rule }) => rule);
  assert.deepEqual(
    [...requiredRuleIds].filter((id) => !rules.some((rule) => rule.id === id)),
    [],
  );
  await installRuleFixture(e, rules);
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    const actors = [
      await createTestActor(e, {
        name: "Test Reviewer",
        roles: ["qc_reviewer"],
      }),
      await createTestActor(e, {
        name: "Test Supervisor",
        roles: ["qc_supervisor"],
      }),
    ];
    for (const actor of actors) {
      const jar = await actor.signIn();
      const context = await browser.newContext();
      await attachApplication(context, e.app);
      const cut = jar.cookie!.indexOf("=");
      await context.addCookies([
        {
          name: jar.cookie!.slice(0, cut),
          value: jar.cookie!.slice(cut + 1),
          url: BASE_URL,
        },
      ]);
      const page = await context.newPage();
      const forbiddenFetches: string[] = [];
      page.on("request", (request) => {
        const path = new URL(request.url()).pathname;
        if (
          ["/api/second-look/settings", "/api/second-look/evidence"].includes(
            path,
          )
        )
          forbiddenFetches.push(path);
      });
      for (const width of [390, 768, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(
          `${BASE_URL}/?width=${width}#/second-look?tab=settings`,
        );
        await page
          .getByRole("heading", {
            name: "SNAP QC Review Prioritization",
            exact: true,
          })
          .waitFor();
        await page.waitForLoadState("networkidle");
        assert.equal(
          await page
            .getByRole("tab", { name: "Settings and evidence", exact: true })
            .count(),
          0,
        );
        assert.equal(
          await page
            .getByRole("tab", { name: "Work list", exact: true })
            .getAttribute("aria-selected"),
          "true",
        );
        assert.ok(
          await page.evaluate<boolean>(
            "document.documentElement.scrollWidth <= innerWidth + 1",
          ),
        );
        await page.getByRole("tab", { name: "Work list", exact: true }).focus();
        await page.keyboard.press("ArrowRight");
        assert.equal(
          await page.locator('[role="tab"]:focus').innerText(),
          "Work list",
        );
      }
      assert.deepEqual(
        forbiddenFetches,
        [],
        "the UI must not request unauthorized settings or evidence",
      );
      const status = await page.evaluate(async () =>
        Promise.all(
          ["/api/second-look/settings", "/api/second-look/evidence"].map(
            async (path) => (await fetch(path)).status,
          ),
        ),
      );
      assert.deepEqual(
        status,
        [403, 403],
        "server protections remain in place for forged direct requests",
      );
      await context.close();
    }
  } finally {
    await browser.close();
    await e.app.close();
    await e.db.close();
  }
});
