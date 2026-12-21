// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies the shared account warning button and audit filters through signed-in browser sessions.
 * @module administration_ui_controls.browser
 * @remarks
 * Data handled: temporary staff accounts and audit entries in a disposable database.
 * Access: normal password and passkey sign-in; no authentication or permission bypass.
 */
import assert from "node:assert/strict";
import { cpSync, mkdirSync } from "node:fs";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { installRuleFixture } from "./rule_fixture.js";
import { readRuleFiles } from "../server/rules/store.js";

test("account warning and audit filters retain their behavior with shared controls", async () => {
  assert.equal(process.env.TEST_DATABASE_URL, undefined);
  assert.equal(process.env.TEST_DATABASE_URL_DIRECT, undefined);
  const e = await apiEnv();
  const requiredRuleIds = new Set([
    "qc.disposition_days",
    "snap.app.processing_days",
  ]);
  const rules = readRuleFiles()
    .filter(({ rule }) => requiredRuleIds.has(rule.id))
    .map(({ rule }) => rule);
  assert.equal(rules.length, requiredRuleIds.size);
  await installRuleFixture(e, rules);
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  const errors: string[] = [];
  try {
    const admin = await createTestActor(e, {
      name: "Account controls reviewer",
      roles: ["system_admin"],
    });
    const auditor = await createTestActor(e, {
      name: "Audit controls reviewer",
      roles: ["security_auditor"],
    });
    for (const [actor, route, heading] of [
      [admin, "accounts", "Accounts"],
      [auditor, "audit", "Audit log"],
    ] as const) {
      const jar = await actor.signIn();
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
      page.on("pageerror", (error) => errors.push(error.message));
      for (const width of [390, 820, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${BASE_URL}/#/${route}`);
        await page
          .getByRole("heading", { name: heading, exact: true })
          .waitFor();
        if (route === "accounts") {
          const onlyMissing = page.getByRole("checkbox", {
            name: "Only accounts with no second sign-in step",
          });
          const warningButton = page.getByRole("button", {
            name: "Show only these people",
          });
          await warningButton.focus();
          await page.keyboard.press("Enter");
          assert.equal(await onlyMissing.isChecked(), true);
          await page
            .getByRole("row")
            .filter({ hasText: auditor.email })
            .waitFor();
          assert.equal(
            await page
              .getByRole("row")
              .filter({ hasText: admin.email })
              .count(),
            0,
          );
          await onlyMissing.uncheck();
          await page
            .getByRole("row")
            .filter({ hasText: admin.email })
            .waitFor();
        } else {
          for (const label of ["Who", "Action", "Result"]) {
            const select = page.getByRole("combobox", {
              name: label,
              exact: true,
            });
            assert.equal(await select.inputValue(), "all");
            assert.equal(await select.locator('option[value=""]').count(), 0);
          }
          const result = page.getByRole("combobox", {
            name: "Result",
            exact: true,
          });
          await result.selectOption("problem");
          await page.getByText(/No entries match these filters/).waitFor();
          await result.selectOption("all");
          await page.getByRole("table", { name: "Audit log" }).waitFor();
        }
        assert.equal(
          await page.evaluate(
            "document.documentElement.scrollWidth <= innerWidth + 1",
          ),
          true,
          `${route} fits the ${width}px viewport`,
        );
        mkdirSync("generated-artifacts/reports/verification", {
          recursive: true,
        });
        await page.screenshot({
          path: `generated-artifacts/reports/verification/portal-ui-${route}-${width}.png`,
          fullPage: true,
        });
      }
      await context.close();
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await e.app.close();
  }
});
