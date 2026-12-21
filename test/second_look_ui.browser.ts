// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the built extra-check work list in a real browser with isolated fixtures.
 * @module second_look_ui.browser
 * @remarks
 * Data handled: one test reviewer, required policy rules and browser screenshots.
 * Access: refuses external test databases; the fixture signs in with the normal password/passkey test helper, never an application authentication bypass.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { attachApplication } from "./browser_transport.js";
import { installRuleFixture } from "./rule_fixture.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { readRuleFiles } from "../server/rules/store.js";

test("reviewer guidance is source-neutral and preserves safeguards on desktop and phone", async (t) => {
  assert.equal(process.env.TEST_DATABASE_URL, undefined);
  assert.equal(process.env.TEST_DATABASE_URL_DIRECT, undefined);
  const out = "generated-artifacts/reports/verification";
  mkdirSync(out, { recursive: true });
  const e = await apiEnv();
  const requiredRuleIds = new Set([
    "qc.disposition_days",
    "snap.app.processing_days",
  ]);
  const rules = readRuleFiles()
    .filter(({ rule }) => requiredRuleIds.has(rule.id))
    .map(({ rule }) => rule);
  const missingRules = [...requiredRuleIds].filter(
    (id) => !rules.some((rule) => rule.id === id),
  );
  assert.deepEqual(missingRules, []);
  await installRuleFixture(e, rules);
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  const results: object[] = [];
  const errors: string[] = [];
  try {
    const reviewer = await createTestActor(e, {
      name: "Test Reviewer",
      roles: ["qc_reviewer"],
    });
    const jar = await reviewer.signIn();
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
    page.on("pageerror", (e) => errors.push(e.message));
    for (const [label, width, height] of [
      ["desktop", 1280, 900],
      ["phone", 390, 844],
    ] as const) {
      await t.test(label, async () => {
        await page.setViewportSize({ width, height });
        await page.goto(BASE_URL + "/#/second-look");
        await page
          .getByText("Reviewer guidance.", { exact: true })
          .waitFor({ timeout: 30_000 });
        const body = await page.locator("body").innerText();
        assert.match(body, /Consult the evidence for the list used/i);
        assert.match(body, /flag is a prompt for extra review, not a finding/i);
        assert.match(body, /does not change which cases are sampled/i);
        assert.match(body, /until you record your decision/i);
        assert.doesNotMatch(
          body,
          /has not yet been checked in this jurisdiction/i,
        );
        // This expression runs in Chromium, not the Node-only test runtime.
        const noOverflow = await page.evaluate<boolean>(
          "document.documentElement.scrollWidth <= innerWidth + 1",
        );
        assert.ok(noOverflow, "no horizontal page overflow");
        await page.screenshot({
          path: `${out}/reviewer-guidance-${label}.png`,
          fullPage: true,
        });
        results.push({ viewport: label, safeguards: true, noOverflow });
      });
    }
    assert.deepEqual(errors, []);
    writeFileSync(
      `${out}/reviewer-guidance-browser.json`,
      JSON.stringify(
        { data: "isolated test fixtures", results, pageErrors: errors },
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
    await e.app.close();
  }
});
