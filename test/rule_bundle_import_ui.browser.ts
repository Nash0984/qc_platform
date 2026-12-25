// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies rule-bundle preview and proposal creation in the authenticated Rules workspace.
 * @module rule_bundle_import_ui.browser
 * @remarks
 * Data handled: synthetic rule bodies and proposal results; no live policy data.
 * Access: server-created test session, not a live agency identity.
 */
import { cpSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { installRuleFixture } from "./rule_fixture.js";
import { readRuleFiles } from "../server/rules/store.js";

const bundle = {
  $comment: "Synthetic UI fixture; not legal authority",
  rules: [
    {
      id: "test.medicaid.magi_fpl_pct",
      jurisdiction: "US",
      program: "MEDICAID",
      kind: "parameter",
      title: "Synthetic Medicaid MAGI threshold",
      status: "active",
      effective: { from: "2026-01-01" },
      unit: "percent",
      value: 138,
      source: {
        citation: "Synthetic browser verification fixture; not a legal source",
        tier: 2,
      },
      notes: "Synthetic test data only.",
    },
    {
      id: "test.chip.income_fpl_pct",
      jurisdiction: "US",
      program: "CHIP",
      kind: "parameter",
      title: "Synthetic CHIP income threshold",
      status: "active",
      effective: { from: "2026-01-01" },
      unit: "percent",
      value: 200,
      source: {
        citation: "Synthetic browser verification fixture; not a legal source",
        tier: 2,
      },
      notes: "Synthetic test data only.",
    },
  ],
};

test("the Rules workspace previews a JSON rule bundle and stores proposals as inactive data", async () => {
  assert.ok(
    [
      "DATABASE_URL",
      "DATABASE_URL_DIRECT",
      "TEST_DATABASE_URL",
      "TEST_DATABASE_URL_DIRECT",
    ].every((key) => !process.env[key]),
    "Browser checks require isolated synthetic storage.",
  );
  const e = await apiEnv((cfg) => {
    cfg.brand.jurisdictionId = "CA";
  });
  await installRuleFixture(
    e,
    readRuleFiles().map(({ rule }) => rule),
  );
  const policy = await createTestActor(e, {
    name: "Test Policy Staff",
    roles: ["policy_staff"],
  });
  const policyStaff = await policy.signIn();
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  mkdirSync("generated-artifacts/reports/verification", { recursive: true });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    const context = await browser.newContext();
    await attachApplication(context, e.app);
    const cut = policyStaff.cookie!.indexOf("=");
    await context.addCookies([
      {
        name: policyStaff.cookie!.slice(0, cut),
        value: policyStaff.cookie!.slice(cut + 1),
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
    await page.getByRole("tab", { name: /Changes/ }).click();
    const uploadButton = page.getByRole("button", {
      name: "Upload rule bundle",
    });
    await uploadButton.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("heading", { name: "Upload rule data" }).waitFor();
    await page.getByLabel("Rule bundle (.json)").setInputFiles({
      name: "medicaid-chip-test.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(bundle)),
    });
    await page.getByText("medicaid-chip-test.json: 2 rules").waitFor();
    await page
      .getByRole("textbox", { name: "Why are these rules being proposed?" })
      .fill("Synthetic UI test; no policy data");
    await page.getByRole("button", { name: "Create 2 proposals" }).waitFor();

    const dialog = page.getByRole("dialog");
    await dialog.screenshot({
      path: "generated-artifacts/reports/verification/rule-bundle-import.png",
    });
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 1050 });
      assert.ok(
        await page.evaluate<boolean>(
          "document.documentElement.scrollWidth <= window.innerWidth + 1",
        ),
        `rule bundle dialog overflows at ${width}px`,
      );
      assert.ok(
        await page.evaluate<boolean>(
          '(() => { const dialog = document.querySelector("[role=dialog]"); return dialog !== null && dialog.scrollWidth <= dialog.clientWidth + 1; })()',
        ),
        `rule bundle dialog content overflows at ${width}px`,
      );
    }
    const createProposals = page.getByRole("button", {
      name: "Create 2 proposals",
    });
    await createProposals.focus();
    await page.keyboard.press("Enter");
    await page.getByText("2 proposals created.").waitFor();
    assert.deepEqual(errors, []);

    const proposed = await e.db.query(
      [
        "SELECT proposed->>'id' AS id FROM rule_changes",
        "WHERE proposed->>'id' = ANY($1::text[]) ORDER BY proposed->>'id'",
      ].join(" "),
      [["test.medicaid.magi_fpl_pct", "test.chip.income_fpl_pct"]],
    );
    assert.deepEqual(
      proposed.rows.map((row) => String(row.id)),
      ["test.chip.income_fpl_pct", "test.medicaid.magi_fpl_pct"],
    );
    const installed = await e.db.query(
      "SELECT id FROM rule_records WHERE id = ANY($1::text[])",
      [["test.medicaid.magi_fpl_pct", "test.chip.income_fpl_pct"]],
    );
    assert.equal(
      installed.rows.length,
      0,
      "upload alone does not activate rules",
    );

    const taxCorrectionsResponse = page.waitForResponse(
      (response) =>
        response.request().method() === "GET" &&
        new URL(response.url()).pathname ===
          "/api/rules/inventory/tax-corrections",
    );
    await page
      .getByRole("button", { name: "Load reviewed tax corrections" })
      .click();
    const taxCorrections = (await (await taxCorrectionsResponse).json()) as {
      rules: {
        id: string;
        jurisdiction: string;
        effective: { from: string };
        origin?: { versionSha256?: string };
      }[];
    };
    const taxCorrectionCount = taxCorrections.rules.length;
    assert.ok(taxCorrectionCount > 0, "reviewed tax corrections are available");
    await page
      .getByText(
        `Reviewed federal and state tax corrections: ${taxCorrectionCount} rules`,
      )
      .waitFor();
    await page
      .getByRole("button", {
        name: `Create ${taxCorrectionCount} proposals`,
      })
      .click();
    await page
      .getByRole("status")
      .filter({ hasText: /proposals? created\./ })
      .waitFor();
    await page.getByText("Submitting…", { exact: true }).waitFor({
      state: "hidden",
    });
    const correctionStatus = (
      await page
        .getByRole("status")
        .filter({ hasText: /proposals? created\./ })
        .last()
        .innerText()
    ).trim();
    const proposalsCreated = Number(/^(\d+)/.exec(correctionStatus)?.[1]);
    assert.equal(
      proposalsCreated,
      taxCorrectionCount,
      `All ${taxCorrectionCount} reviewed tax corrections should create proposals. ${await page.getByRole("dialog").innerText()}`,
    );
    const expectedRuleKeys = taxCorrections.rules
      .map((rule) =>
        [
          rule.id,
          rule.jurisdiction,
          rule.effective.from,
          rule.origin?.versionSha256 ?? "",
        ].join("|"),
      )
      .sort();
    assert.equal(
      new Set(expectedRuleKeys).size,
      taxCorrectionCount,
      "each reviewed correction has a distinct rule-version identity",
    );
    const taxProposals = await e.db.query<{ rule_key: string }>(
      `SELECT rule_key FROM rule_changes
       WHERE status='proposed' AND rule_key=ANY($1::text[])
       ORDER BY rule_key`,
      [expectedRuleKeys],
    );
    assert.deepEqual(
      taxProposals.rows.map((row) => row.rule_key),
      expectedRuleKeys,
      "the authenticated import saved every reviewed tax correction as a proposal",
    );
    await context.close();
  } finally {
    await browser.close();
    await e.app.close();
  }
});
