// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Runs a captured Medicaid/CHIP source rule in the in-app source tester
 * and checks its visible evidence at phone, tablet, and desktop widths.
 * @module captured_rule_ui.browser
 * @remarks
 * Data handled: isolated test facts and captured public rule sources.
 * Access: isolated signed-in test session; not a live agency identity-provider test.
 */
import { cpSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import { createTestActor } from "./actor_fixture.js";
import { jawnarchPolicyPackage } from "../server/rules/jawnarch_policy_package.js";

test("a captured CHIP rule can be tested and proposed without immediate installation", async () => {
  assert.ok(
    [
      "DATABASE_URL",
      "DATABASE_URL_DIRECT",
      "TEST_DATABASE_URL",
      "TEST_DATABASE_URL_DIRECT",
    ].every((key) => !process.env[key]),
    "Browser checks require isolated test storage.",
  );
  const e = await apiEnv((cfg) => {
    cfg.softwareOwnership.soloApproval = true;
  });
  const ownerActor = await createTestActor(e, {
    email: "owner@example.test",
    name: "Test software owner",
    roles: ["system_admin"],
  });
  await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, ownerActor.email);
  const ownerId = ownerActor.id;
  await e.db.query("DELETE FROM user_roles WHERE user_id=$1 AND role_id<>$2", [
    ownerId,
    "software_owner",
  ]);
  const owner = await ownerActor.signIn();
  const packagePreview = await e.call(owner, "GET", "/api/policy-package");
  assert.equal(packagePreview.status, 200);
  const imported = await e.call(owner, "POST", "/api/policy-package/import", {
    digest: (packagePreview.json as { digest: string }).digest,
  });
  assert.equal(imported.status, 200);
  const inventory = await e.call(owner, "GET", "/api/rules/inventory");
  assert.equal(inventory.status, 200);
  const source = (
    inventory.json as {
      captured: { records: { id: string; occurrenceId: string }[] };
    }
  ).captured.records.find((record) => record.id === "fr_ga_chip_income_247fpl");
  assert.ok(source, "the existing captured register contains the GA CHIP rule");
  const { accounting } = jawnarchPolicyPackage();

  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  mkdirSync("generated-artifacts/reports/verification", { recursive: true });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    const context = await browser.newContext();
    await attachApplication(context, e.app);
    const cut = owner.cookie!.indexOf("=");
    await context.addCookies([
      {
        name: owner.cookie!.slice(0, cut),
        value: owner.cookie!.slice(cut + 1),
        url: BASE_URL,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1440, height: 1100 });
    await page.goto(`${BASE_URL}/#/rules`);
    await page.getByRole("heading", { name: "Rules and sources" }).waitFor();
    await page.getByText("Captured rules corpus", { exact: true }).click();
    await page
      .getByText(`${accounting.active} rules would be active after import.`, {
        exact: true,
      })
      .waitFor();
    await page
      .getByText(`${accounting.draft} rules would remain drafts.`, {
        exact: true,
      })
      .waitFor();
    await page
      .getByText(
        `${accounting.unresolved.length} unresolved source versions are withheld from this package.`,
        { exact: true },
      )
      .waitFor();
    await page
      .getByText(
        `${accounting.reusedEducationRules} packaged education-credit rules are also included.`,
        {
          exact: true,
        },
      )
      .waitFor();
    await page
      .locator("details")
      .filter({
        has: page.getByText("Captured rules corpus", { exact: true }),
      })
      .screenshot({
        path: "generated-artifacts/reports/verification/captured-package-import.png",
      });
    await page.getByRole("tab", { name: "Coverage and gaps" }).click();
    await page
      .getByLabel("Search sources and external catalog")
      .fill("fr_ga_chip_income_247fpl");
    await page
      .getByRole("heading", { name: "fr_ga_chip_income_247fpl" })
      .first()
      .waitFor();
    const showSource = page.locator(
      `button[aria-controls=${JSON.stringify(`source-record-${source.occurrenceId}`)}]`,
    );
    await showSource.focus();
    await page.keyboard.press("Enter");
    await page
      .getByRole("heading", { name: "Try this captured rule" })
      .waitFor();
    await page.getByLabel("Rules in force on").waitFor();
    await page.getByLabel("Rules in force on").fill("2026-01-01");
    await page.getByLabel("monthlyGrossIncome (number)").fill("4000");
    await page.getByLabel("federalPovertyLevel (number)").fill("1775");
    const runTest = page.getByRole("button", { name: "Run test only" });
    await runTest.focus();
    await page.keyboard.press("Enter");
    await page
      .getByText("expression_evaluator_and_z3", { exact: true })
      .waitFor();
    await page
      .getByText("Test only · not installed", { exact: true })
      .waitFor();
    await page
      .getByLabel("Why propose this rule?")
      .fill("Propose captured CHIP predicate for QC testing");

    const testPanel = page.locator('section[aria-labelledby$="-test-heading"]');
    await testPanel.screenshot({
      path: "generated-artifacts/reports/verification/captured-chip-source-test.png",
    });
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 1050 });
      assert.ok(
        await page.evaluate<boolean>(`(() => {
          const panel = document.querySelector('section[aria-labelledby$="-test-heading"]');
          return panel !== null &&
            panel.scrollWidth <= panel.clientWidth + 1 &&
            document.documentElement.scrollWidth <= window.innerWidth + 1;
        })()`),
        `source-rule test panel overflows at ${width}px`,
      );
      assert.ok(
        await page.evaluate<boolean>(`(() => {
          return document.documentElement.scrollWidth <= window.innerWidth + 1;
        })()`),
        `page overflows at ${width}px`,
      );
    }
    const proposalResponse = page.waitForResponse(
      (response) =>
        response.url().includes("/api/rule-changes") &&
        response.request().method() === "POST",
    );
    const createProposal = page.getByRole("button", {
      name: "Create rule proposal",
    });
    await createProposal.focus();
    await page.keyboard.press("Enter");
    const proposalHttp = await proposalResponse;
    assert.equal(
      proposalHttp.status(),
      200,
      `proposal API response: ${await proposalHttp.text()}`,
    );
    await page
      .getByRole("status")
      .filter({ hasText: "Proposal created" })
      .waitFor();
    const proposed = await e.db.query(
      `SELECT status, proposed FROM rule_changes
        WHERE proposed->>'id' = $1 AND status = 'proposed'`,
      ["fr_ga_chip_income_247fpl"],
    );
    assert.equal(proposed.rows.length, 1);
    const proposedRecord = proposed.rows[0] as {
      proposed: { program: string; kind: string; effective: { from: string } };
    };
    assert.deepEqual(
      [
        proposedRecord.proposed.program,
        proposedRecord.proposed.kind,
        proposedRecord.proposed.effective.from,
      ],
      ["CHIP", "test", "2025-10-01"],
    );
    const installed = await e.db.query(
      "SELECT id FROM rule_records WHERE id = $1",
      ["fr_ga_chip_income_247fpl"],
    );
    assert.equal(
      installed.rows.length,
      0,
      "a proposal is not an installed rule",
    );
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
    await e.app.close();
  }
});
