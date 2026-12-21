// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests installed rule counts on the signed-in coverage page across screen sizes.
 * @module jawnarch_installed_coverage.browser
 * @remarks
 * Data handled: public policy captures and isolated test owner credentials.
 * Access: test-only application and database with a server-created owner session.
 */
import assert from "node:assert/strict";
import { cpSync, mkdirSync } from "node:fs";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { createTestActor } from "./actor_fixture.js";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import { installRuleFixture } from "./rule_fixture.js";
import { readRuleFiles } from "../server/rules/store.js";
import { readJurisdictionFile } from "../server/rules/jurisdictions.js";
import { jawnarchPolicyPackage } from "../server/rules/jawnarch_policy_package.js";
import { installPolicyPackage } from "../server/domain/policy_package.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";

test("installed axioms are counted on the existing coverage page at phone, tablet, and desktop widths", async () => {
  const e = await apiEnv((cfg) => {
    cfg.softwareOwnership.soloApproval = true;
    cfg.softwareOwnership.localSignIn = true;
  });
  await installRuleFixture(
    e,
    readRuleFiles().map(({ rule }) => rule),
    readJurisdictionFile().map((jurisdiction) => jurisdiction.id),
  );
  const pkg = jawnarchPolicyPackage();
  const installed = await e.db.transaction((tx) =>
    installPolicyPackage(tx, e.audit, {}, pkg.digest, "deployment", pkg),
  );
  installed.notify();
  await e.qc.reload(e.db);
  const owner = await createTestActor(e, {
    name: "Coverage verification owner",
    roles: ["system_admin"],
  });
  await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, owner.email);
  const jar = await owner.signIn();
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  mkdirSync("generated-artifacts/reports/verification", { recursive: true });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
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
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${BASE_URL}/#/rules?tab=coverage`);
    await page.getByText("Imported rule coverage", { exact: true }).waitFor();
    assert.equal(
      await page
        .getByRole("heading", { name: /captured policy rules/i })
        .count(),
      0,
    );
    const stat = page.getByText("Active imported rule versions", {
      exact: true,
    });
    await stat.waitFor();
    assert.match(
      await stat.locator("..").innerText(),
      new RegExp(`\\b${pkg.accounting.active}\\b`),
    );
    const program = page.getByLabel("Captured source program", { exact: true });
    for (const value of ["CHIP", "Medicaid", "TANF"]) {
      await program.selectOption(value);
      assert.equal(await program.inputValue(), value);
    }
    for (const label of [
      "American Opportunity Tax Credit",
      "Lifetime Learning Credit",
      "Tax Credits",
    ]) {
      await program.selectOption({ label });
      assert.equal(await program.inputValue(), label);
    }
    const educationFamily = page.getByRole("row").filter({
      hasText: "education credit rules",
    });
    assert.match(await educationFamily.innerText(), /16\s+16/);
    await page
      .getByText(
        new RegExp(
          `${pkg.rules.length} source versions are installed in this database`,
        ),
      )
      .waitFor();
    assert.ok(
      (await page
        .getByRole("cell", {
          name: "program rule review available",
          exact: true,
        })
        .count()) > 0,
    );
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await stat.scrollIntoViewIfNeeded();
      assert.ok(
        await page.evaluate<boolean>(
          "document.documentElement.scrollWidth <= window.innerWidth + 1",
        ),
        `Overflow at ${width}px`,
      );
      await page.screenshot({
        path: `generated-artifacts/reports/verification/installed-axioms-${width}.png`,
      });
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await e.app.close();
  }
});
