// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises the Medicaid and CHIP renewal review and proposal interface in a browser.
 * @module renewal_review.browser
 * @remarks
 * Data handled: synthetic review facts, bundled public policy examples, and local test sessions.
 * Access: signed-in fixture staff against the isolated test application.
 */
import assert from "node:assert/strict";
import { cpSync, mkdirSync } from "node:fs";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { attachApplication } from "./browser_transport.js";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { installRuleFixture } from "./rule_fixture.js";
import { loadRuleFiles } from "../server/rules/load.js";
import { readJurisdictionFile } from "../server/rules/jurisdictions.js";

test("a signed-in director sees cited Medicaid and CHIP discrepancies and can recheck corrected records", async (t) => {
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
    cfg.brand.jurisdictionId = "AL";
    cfg.auth.localSignIn = "demo";
  });
  const browserRules = loadRuleFiles();
  assert.ok(browserRules.length > 0);
  await installRuleFixture(
    e,
    browserRules,
    readJurisdictionFile().map((item) => item.id),
  );
  const director = await createTestActor(e, {
    name: "Test Medicaid reviewer",
    roles: ["qc_director"],
  });
  assert.ok(director.password);
  t.after(async () => {
    await e.app.close();
    await e.db.close();
  });
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  t.after(() => browser.close());
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  await attachApplication(context, e.app);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await page.goto(BASE_URL);
  await page.getByLabel("Email", { exact: true }).fill(director.email);
  await page.getByLabel("Password", { exact: true }).fill(director.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("button", {
      name: /^(Register a passkey or security key|Set up a security key or passkey)$/,
    })
    .click();
  await page.getByRole("button", { name: "Open menu", exact: true }).waitFor();
  const session = (await page.evaluate(async () =>
    (await fetch("/api/auth/me")).json(),
  )) as {
    authenticated: boolean;
    stage: string;
    csrf?: string;
    user: { roles: string[] };
  };
  assert.equal(session.authenticated, true);
  assert.equal(session.stage, "full");
  assert.ok(session.user.roles.includes("qc_director") && session.csrf);
  const cookie = (await context.cookies(BASE_URL)).find(
    (item) => item.name === e.cfg.auth.session.cookie,
  );
  assert.ok(cookie?.httpOnly);
  await page.goto(`${BASE_URL}/#/eligibility-system`);
  await page
    .getByRole("heading", { name: "Medicaid and CHIP renewal review" })
    .waitFor();
  await page
    .getByRole("link", { name: "income parameter proposals" })
    .waitFor();
  await page
    .getByLabel("Jurisdiction", { exact: true })
    .first()
    .selectOption("AL");
  await page.getByLabel("Renewal date", { exact: true }).fill("2026-02-01");
  const coverage = page.getByText("Rule coverage and governing jurisdictions", {
    exact: true,
  });
  await coverage.focus();
  await page.keyboard.press("Enter");
  await page.getByText("Alabama · United States.").waitFor();
  await page
    .getByText("Separate CHIP statewide reviewer authority", { exact: true })
    .waitFor();
  await page
    .getByRole("link", { name: "Official CMS jurisdiction profile" })
    .waitFor();
  const jurisdiction = page.getByLabel("Jurisdiction", { exact: true }).first();
  await jurisdiction.selectOption("GA");
  const peachCare = page.getByRole("link", {
    name: "Download Georgia PeachCare for Kids income check proposal",
  });
  await peachCare.waitFor();
  const payload = await peachCare.getAttribute("href");
  const prefix = "data:application/json;charset=utf-8,";
  assert.ok(payload?.startsWith(prefix));
  const download = JSON.parse(
    decodeURIComponent(payload!.slice(prefix.length)),
  ) as { rules: { id: string }[] };
  assert.equal(
    download.rules[0].id,
    "chip.qc.renewal.income.peachcare_children",
  );
  await jurisdiction.selectOption("MN");
  await page
    .getByRole("link", {
      name: "Download Minnesota separate CHIP pregnancy coverage income check proposal",
    })
    .waitFor();
  assert.equal(await peachCare.count(), 0);
  await jurisdiction.selectOption("AL");
  await page
    .getByRole("link", {
      name: "Download Alabama ALL Kids review process and request checks",
    })
    .waitFor();
  await coverage.click();
  const child = page.getByRole("group", { name: "Member 1", exact: true });
  await child.getByLabel("Coverage group code").fill("children");
  await child.getByLabel("Medicaid income basis").selectOption("magi");
  await child.getByLabel("Verified household size").fill("2");
  await child.getByLabel("Verified countable monthly income").fill("2633");
  await child
    .getByLabel("Agency found that the income criterion was met")
    .selectOption("no");
  await child
    .getByLabel("Recorded renewal action")
    .selectOption("form_requested");
  const supplyMedicaidRenewalEvidence = async () => {
    await child
      .getByLabel("Agency that made the Medicaid eligibility decision")
      .selectOption("state_agency");
    await child
      .getByLabel("Agency checked reliable available data")
      .selectOption("yes");
    await child
      .getByLabel(
        "Available data supported continued eligibility without contact",
      )
      .selectOption("yes");
  };
  await supplyMedicaidRenewalEvidence();

  await page.getByRole("button", { name: "Add household member" }).click();
  const other = page.getByRole("group", { name: "Member 2", exact: true });
  await other.getByLabel("Program", { exact: true }).selectOption("chip");
  await other.getByLabel("Coverage group code").fill("children");
  await other.getByLabel("Verified household size").fill("2");
  await other.getByLabel("Verified countable monthly income").fill("5717");
  await other
    .getByLabel("Agency found that the income criterion was met")
    .selectOption("no");
  await other
    .getByLabel("Recorded renewal action")
    .selectOption("coverage_ended");
  await other.getByLabel("Reason coverage ended").selectOption("other");
  await other.getByLabel("Date adverse notice was sent").fill("2026-02-10");
  await other.getByLabel("Effective date of the action").fill("2026-02-12");
  await other
    .getByLabel("Notice states the action, reason, and effective date")
    .selectOption("yes");
  await other
    .getByLabel("Notice explains the separate CHIP review process")
    .selectOption("yes");
  await other.getByLabel("Separate CHIP review status").selectOption("pending");
  await other
    .getByLabel("Review process recorded in the separate CHIP state plan")
    .selectOption("program_specific");
  await other
    .getByLabel("Separate CHIP review request stage")
    .selectOption("administrative");
  await other
    .getByLabel("Date of the final informal review decision")
    .fill("2026-02-10");
  await other
    .getByLabel("Date the administrative request was received")
    .fill("2026-02-11");
  await other
    .getByLabel("The review request was made in writing")
    .selectOption("yes");
  await other
    .getByLabel("Opportunity to continue coverage during review was offered")
    .selectOption("no");
  const submit = page.getByRole("button", { name: "Check renewal evidence" });
  await submit.click();
  const result = page.getByRole("region", { name: "Renewal evidence results" });
  await result.getByText("Member 1 · Medicaid", { exact: true }).waitFor();
  await result.getByText("Member 2 · Separate CHIP", { exact: true }).waitFor();
  const finding = (label: string, citation: RegExp) =>
    result
      .getByRole("listitem")
      .filter({ has: page.getByText(label, { exact: true }) })
      .filter({ hasText: citation });
  const incomeFindings = [
    finding("Published income screen", /Alabama Medicaid Agency/).filter({
      hasText: "Alabama Medicaid children’s published income screen",
    }),
    finding(
      "Published income screen",
      /ADPH ALL Kids Monthly Income Guidelines/,
    ).filter({
      hasText: "Alabama ALL Kids published income screen",
    }),
  ];
  const procedureFindings = [
    finding("Renewal using available records", /42 CFR § 435\.916\(a\)\(2\)/),
    finding(
      "Continuation during a pending hearing or review",
      /457\.1170 \(June 2, 2024 edition\)/,
    ),
  ];
  for (const row of [...incomeFindings, ...procedureFindings])
    await row.getByText("Discrepancy to review", { exact: true }).waitFor();
  for (const row of incomeFindings)
    await row.getByText("Income criterion: met.", { exact: true }).waitFor();
  await result
    .getByText(/Written administrative review request received within 10 days/)
    .waitFor();
  await result
    .getByText("Separate CHIP review request requirements", { exact: true })
    .waitFor();
  const reviewPathRule = browserRules.find(
    (rule) =>
      rule.id === "chip.qc.renewal.review_path" && rule.jurisdiction === "AL",
  );
  assert.ok(reviewPathRule?.source.verifiedAt);
  await result
    .getByText(
      `effective ${reviewPathRule.effective.from} · Source checked ${reviewPathRule.source.verifiedAt}`,
      { exact: false },
    )
    .first()
    .waitFor();
  assert.ok(
    (await result.getByText("Not verified", { exact: true }).count()) >= 1,
  );
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(
        "document.documentElement.scrollWidth <= innerWidth + 1",
      ),
      `Renewal results overflow at ${width}px`,
    );
  }
  const screenshots = "generated-artifacts/reports/verification";
  mkdirSync(screenshots, { recursive: true });
  await result.screenshot({
    path: `${screenshots}/alabama-renewal-review.png`,
  });

  await child
    .getByLabel("Recorded renewal action")
    .selectOption("renewed_ex_parte");
  await result.waitFor({ state: "hidden" });
  await supplyMedicaidRenewalEvidence();
  for (const member of [child, other])
    await member
      .getByLabel("Agency found that the income criterion was met")
      .selectOption("yes");
  await other
    .getByLabel("Opportunity to continue coverage during review was offered")
    .selectOption("yes");
  await submit.click();
  for (const row of [...incomeFindings, ...procedureFindings])
    await row.getByText("Consistent", { exact: true }).waitFor();
  for (const row of incomeFindings)
    await row.getByText("Income criterion: met.", { exact: true }).waitFor();
  await result.screenshot({
    path: `${screenshots}/alabama-renewal-correction-recheck.png`,
  });
  await page.getByRole("button", { name: "Remove member 2" }).click();
  await result.waitFor({ state: "hidden" });
  assert.deepEqual(errors, []);
});
