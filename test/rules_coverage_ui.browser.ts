// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies the signed-in rule coverage inventory in Chromium using an isolated test account and database.
 * @module rules_coverage_ui.browser
 * @remarks
 * Data handled: test rule records and test account only; screenshots are ignored generated output.
 * Access: a normal test session; refuses external database configuration.
 */
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { z } from "zod";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { createTestActor } from "./actor_fixture.js";
import { installRuleFixture } from "./rule_fixture.js";
import { readRuleFiles } from "../server/rules/store.js";
import { readJurisdictionFile } from "../server/rules/jurisdictions.js";

import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";

const coverageReply = z.object({
  jurisdictionCount: z.number(),
  rows: z.array(z.object({ jurisdiction: z.string() })),
});

test("rule coverage inventory is understandable, navigable, and responsive", async () => {
  assert.ok(
    [
      "DATABASE_URL",
      "DATABASE_URL_DIRECT",
      "TEST_DATABASE_URL",
      "TEST_DATABASE_URL_DIRECT",
    ].every((key) => !process.env[key]),
    "Browser checks require isolated test storage.",
  );

  const out = "generated-artifacts/reports/verification";
  mkdirSync(out, { recursive: true });
  const e = await apiEnv();
  const jurisdictionIds = readJurisdictionFile().map(
    (jurisdiction) => jurisdiction.id,
  );
  await installRuleFixture(
    e,
    readRuleFiles().map(({ rule }) => rule),
    jurisdictionIds,
  );
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  const errors: string[] = [];
  const results: object[] = [];
  try {
    const director = await createTestActor(e, {
      name: "Test Director",
      roles: ["qc_director"],
    });
    const jar = await director.signIn();
    const coverage = await e.call(
      jar,
      "GET",
      "/api/rules/coverage?asOf=2026-10-01",
    );
    assert.equal(coverage.status, 200);
    const coverageBody = coverageReply.parse(coverage.json);
    assert.equal(coverageBody.jurisdictionCount, jurisdictionIds.length);
    const configuredIds = new Set(
      coverageBody.rows.map((row) => row.jurisdiction),
    );
    assert.deepEqual([...configuredIds].sort(), [...jurisdictionIds].sort());
    assert.ok(
      ["AS", "GU", "MP", "PR", "VI"].every((id) => configuredIds.has(id)),
      "the configured tree includes every Census island area",
    );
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
    page.on("pageerror", (error) => {
      errors.push(error.message);
    });

    for (const [label, width, height] of [
      ["phone", 390, 844],
      ["tablet", 768, 1024],
      ["desktop", 1280, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`${BASE_URL}/#/rules`);
      await page
        .getByRole("heading", { name: "Rules and sources" })
        .waitFor({ timeout: 30_000 });
      const coverageTab = page.getByRole("tab", { name: "Coverage and gaps" });
      await coverageTab.click();
      await page
        .getByText(
          "This is a rule-record inventory, not a completeness certification.",
        )
        .waitFor();
      await page
        .getByRole("heading", { name: "Source inventory", exact: true })
        .waitFor();
      await page
        .getByRole("heading", {
          name: "Source rule records",
          exact: true,
        })
        .waitFor();
      const glossary = page.getByText(/Shared glossary \(/);
      await glossary.click();
      await page
        .getByText(/one stable shared key and one plain-language explanation/i)
        .waitFor();
      for (const name of [
        "Captured portfolio contents",
        "Captured records by source program code",
        "Supplemental database and decision assets",
        "Workbook extraction",
        "Upstream repository captures",
        "Historical Replit / Helium CSV schema capture",
      ]) {
        await page.getByRole("heading", { name, exact: true }).waitFor();
      }
      const sourceSearch = page.getByLabel(
        "Search sources and external catalog",
      );
      await sourceSearch.fill("neon-catalog");
      await page
        .getByRole("heading", {
          name: "research/rules-mining/neon-catalog.json",
          exact: true,
        })
        .waitFor();
      await sourceSearch.fill("synthetic-no-match-zz");
      await page
        .getByText("No sources match this search.", { exact: true })
        .waitFor();
      await page
        .getByText("No supplemental assets match this search.", { exact: true })
        .waitFor();
      await sourceSearch.fill("parameter_value");
      await page
        .getByLabel("Supplemental asset type")
        .selectOption("parameter_value");
      const supplements = page.locator(
        'section[aria-labelledby="supplemental-heading"]',
      );
      await supplements
        .getByText(/parameter value snapshot/)
        .first()
        .waitFor();
      assert.match(await supplements.innerText(), /not current approval/);
      if (label === "phone") {
        await page.route(
          "**/api/rules/inventory/assets/*",
          (route) =>
            route.fulfill({
              status: 503,
              contentType: "application/json",
              body: JSON.stringify({
                error: "synthetic_temporary_failure",
                message: "Synthetic temporary source failure.",
              }),
            }),
          { times: 1 },
        );
      }
      await supplements
        .getByText("Inspect original asset", { exact: true })
        .first()
        .click();
      if (label === "phone") {
        await supplements.getByRole("alert").waitFor();
        await supplements
          .getByRole("button", { name: "Try again", exact: true })
          .click();
      }
      const originalAsset = supplements
        .getByLabel("Original source asset content")
        .first();
      await originalAsset.waitFor();
      assert.match(await originalAsset.innerText(), /jurisdiction_code/);
      await supplements
        .getByText("Enclosing source record and provenance", { exact: true })
        .first()
        .click();
      await supplements
        .getByLabel("Original asset source context")
        .first()
        .waitFor();
      assert.match(
        await supplements
          .getByLabel("Original asset source context")
          .first()
          .innerText(),
        /description/,
      );
      assert.ok(
        await page.evaluate(
          "document.documentElement.scrollWidth <= window.innerWidth + 1",
        ),
        `${label}: opening source content must not create horizontal page overflow`,
      );
      await originalAsset.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${out}/source-asset-${label}.png` });
      await page.getByLabel("Supplemental asset type").selectOption("all");
      await sourceSearch.fill("Complete parameter YAML");
      await page
        .locator('section[aria-labelledby="workbooks-heading"]')
        .getByRole("heading", { name: /\/ Complete parameter YAML$/ })
        .waitFor();
      await sourceSearch.fill("");
      const assetPages = page.getByRole("navigation", {
        name: "Supplemental assets pages",
      });
      await assetPages
        .getByRole("button", { name: "Next", exact: true })
        .click();
      await assetPages.getByText(/Showing 21–40 of/).waitFor();
      await assetPages
        .getByRole("button", { name: "Previous", exact: true })
        .click();
      const upstream = page.locator(
        'section[aria-labelledby="upstream-captures-heading"]',
      );
      const anchor = upstream.getByRole("link").first();
      const url = new URL((await anchor.getAttribute("href"))!);
      assert.equal(url.origin, "https://github.com");
      assert.match(url.pathname, /^\/Nash0984\/jawnarch\/blob\/[a-f0-9]{40}\//);
      assert.match((await anchor.getAttribute("rel"))!, /noopener/);
      const exportButton = page.getByRole("button", {
        name: "Download source register JSON",
        exact: true,
      });
      // The API suite verifies every byte of the streamed export. This browser
      // transport buffers responses, so keep this check focused on the download
      // control and filename instead of buffering the full source register.
      await page.route("**/api/rules/inventory/export", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: "{}",
        }),
      );
      const downloaded = page.waitForEvent("download");
      await exportButton.click();
      const download = await downloaded;
      assert.equal(download.suggestedFilename(), "rules-inventory.json");
      assert.equal(readFileSync(await download.path(), "utf8"), "{}");
      await page
        .getByText("Canonical program coverage and installation", {
          exact: true,
        })
        .click();
      const canonicalGroups = page.getByRole("region", {
        name: "Canonical program coverage groups",
      });
      const firstProgram = canonicalGroups.getByRole("button").first();
      const firstProgramLabel = await firstProgram.getAttribute("aria-label");
      if (!firstProgramLabel?.startsWith("Show source records for "))
        throw new Error("The source record button has no program label.");
      const firstProgramName = firstProgramLabel.slice(
        "Show source records for ".length,
      );
      await firstProgram.click();
      assert.equal(
        await page.getByLabel("Canonical program family").inputValue(),
        firstProgramName,
      );
      await page.getByLabel("Canonical program family").selectOption("");
      const glossaryDownload = page.waitForEvent("download");
      await page
        .getByRole("button", { name: "Download projection glossary CSV" })
        .click();
      const glossaryFile = await glossaryDownload;
      assert.equal(
        glossaryFile.suggestedFilename(),
        "rules-inventory-glossary.csv",
      );
      const glossaryCsv = readFileSync(await glossaryFile.path(), "utf8");
      assert.match(glossaryCsv, /shared_term_key/);
      assert.match(glossaryCsv, /plain_language_definition/);
      assert.match(
        await page.locator("body").innerText(),
        /neither list is the complete U\.S\. program or jurisdiction universe/i,
      );
      await page
        .getByText("All five reference areas are in the tree.")
        .waitFor();
      await page.getByLabel("Program", { exact: true }).selectOption("SNAP");
      await page.getByLabel("As-of date").fill("2026-10-01");
      await page.getByRole("heading", { name: "California" }).waitFor();
      await page.getByLabel("Find a jurisdiction").fill("Guam");
      await page.getByRole("heading", { name: "Guam" }).waitFor();
      assert.equal(
        await page.getByRole("heading", { name: "California" }).count(),
        0,
        "jurisdiction search filters the grid",
      );
      const noOverflow = await page.evaluate<boolean>(
        "document.documentElement.scrollWidth <= innerWidth + 1",
      );
      assert.ok(noOverflow, `${label} layout has no horizontal overflow`);
      await page.locator("#supplemental-heading").scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `${out}/rule-coverage-${label}.png`,
        fullPage: false,
      });
      results.push({ viewport: label, noOverflow, program: "SNAP" });
    }

    await page.getByRole("tab", { name: /^Rules \(/ }).focus();
    await page.keyboard.press("ArrowRight");
    // Radix schedules arrow-key focus on the next task; wait for focus and activation.
    await page.waitForFunction(
      "document.activeElement?.getAttribute('role') === 'tab' && document.activeElement.getAttribute('aria-selected') === 'true' && document.activeElement.textContent.includes('Coverage and gaps')",
      undefined,
      { timeout: 5_000 },
    );
    assert.match(
      await page.locator(":focus").innerText(),
      /Coverage and gaps/,
      "keyboard arrow navigation reaches the new tab",
    );
    assert.deepEqual(errors, [], "the browser reported no page errors");
    writeFileSync(
      `${out}/rule-coverage-browser.json`,
      JSON.stringify(
        {
          data: "isolated test fixtures",
          results,
          pageErrors: errors,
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
