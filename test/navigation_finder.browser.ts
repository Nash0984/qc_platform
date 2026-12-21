// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies complete authorized-case search, closed-record discovery and clear failure feedback.
 * @module navigation_finder.browser
 * @remarks Data handled: isolated staff accounts, case records and browser sessions only.
 * Access: signs in through the application login route; application authorization and case filtering remain active.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import { stageMarks } from "../server/domain/stages.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { createTestActor } from "./actor_fixture.js";

test("the finder searches the full authorized case list and reports failures", async () => {
  assert.ok(
    [
      "DATABASE_URL",
      "DATABASE_URL_DIRECT",
      "TEST_DATABASE_URL",
      "TEST_DATABASE_URL_DIRECT",
    ].every((key) => !process.env[key]),
    "Use isolated test storage for browser checks.",
  );
  const e = await apiEnv((cfg) => {
    cfg.auth.localSignIn = "demo";
    cfg.softwareOwnership.localSignIn = true;
    cfg.softwareOwnership.soloApproval = true;
  });
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 256 });
  const caseReader = await createTestActor(e, {
    email: "case-search-reviewer@example.test",
    name: "Test Assigned Case Reviewer",
    roles: ["qc_reviewer"],
    mustChange: false,
  });
  await e.db.query("UPDATE cases SET reviewer_id=$1 WHERE id=$2", [
    caseReader.id,
    scenario.caseIds[0],
  ]);
  const owner = await createTestActor(e, {
    email: "case-search-owner@example.test",
    name: "Test Case Search Owner",
    roles: ["system_admin"],
  });
  await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, owner.email);
  await e.db.query("DELETE FROM user_roles WHERE user_id=$1 AND role_id<>$2", [
    owner.id,
    "software_owner",
  ]);
  const closedId = scenario.caseIds[scenario.caseIds.length - 1];
  await e.db.query("UPDATE cases SET stage=$2 WHERE id=$1", [
    closedId,
    stageMarks(e.cfg).released,
  ]);
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    const jar = await e.signin(owner.email, owner.password!);
    const visible = (await e.call(jar, "GET", "/api/cases")).json as {
      id: string;
      head: string;
      reviewNo: string;
      stage: number;
      stageName: string;
      office: string;
    }[];
    assert.equal(
      visible.length,
      scenario.caseIds.length,
      "the server returns the full authorized set",
    );
    const closedCase = visible.find((item) => item.id === closedId);
    assert.ok(
      closedCase,
      "the released case remains in the authorized result set",
    );
    assert.equal(
      closedCase.stageName,
      e.cfg.workflow.stages[stageMarks(e.cfg).released],
      "the case finder uses the configured released-stage label",
    );
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    await attachApplication(context, e.app);
    const cookieBoundary = jar.cookie!.indexOf("=");
    await context.addCookies([
      {
        name: jar.cookie!.slice(0, cookieBoundary),
        value: jar.cookie!.slice(cookieBoundary + 1),
        url: BASE_URL,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${BASE_URL}/#/`);
    await page
      .getByRole("button", { name: "Find a page, section or case" })
      .click();
    const finder = page.getByRole("combobox", {
      name: "Find a page, section or case",
    });
    await page
      .getByText(
        `${scenario.caseIds.length} authorized cases available, including closed cases.`,
      )
      .waitFor();
    await finder.fill(closedCase.reviewNo);
    const closedOption = page.getByRole("option", {
      name: new RegExp(`${closedCase.reviewNo}.*${closedCase.stageName}`),
    });
    await closedOption.waitFor();
    await closedOption.click();
    await page.waitForURL((url) => url.hash.includes(`/case/${closedId}`));
    assert.deepEqual(errors, []);

    const firstCase = visible[0];
    assert.ok(firstCase);
    await page.goto(`${BASE_URL}/#/cases`);
    await page.getByLabel("Stage").selectOption(String(firstCase.stage));
    await page.getByLabel("Office").selectOption(firstCase.office);
    const caseSearch = page.getByRole("textbox", { name: "Find a case" });
    await caseSearch.fill(firstCase.head);
    assert.equal(
      await page.evaluate<string | undefined>(
        "history.state?.qcpCaseList?.filters?.q",
      ),
      undefined,
      "free-text searches are not copied into browser history",
    );
    assert.equal(
      new URL(page.url()).hash,
      "#/cases",
      "free-text searches are not placed in the address",
    );
    await page.reload();
    const reloadedSearch = page.getByRole("textbox", { name: "Find a case" });
    await reloadedSearch.waitFor();
    assert.equal(
      await reloadedSearch.inputValue(),
      "",
      "free-text case searches are not retained in browser history",
    );
    assert.equal(
      await page.getByLabel("Stage").inputValue(),
      String(firstCase.stage),
      "the stage filter returns after reload",
    );
    assert.equal(
      await page.getByLabel("Office").inputValue(),
      firstCase.office,
      "the office filter returns after reload",
    );
    await reloadedSearch.fill(firstCase.head);
    const firstCaseLink = () =>
      page.getByRole("link", { name: firstCase.reviewNo, exact: true });
    await firstCaseLink().click();
    await page.waitForURL((url) => url.hash.includes(`/case/${firstCase.id}`));
    const backToFilteredList = page.waitForURL((url) =>
      url.hash.startsWith("#/cases"),
    );
    await page.goBack();
    await backToFilteredList;
    assert.equal(
      await page.getByRole("textbox", { name: "Find a case" }).inputValue(),
      firstCase.head,
      "browser Back restores the case-list context",
    );
    await page.goForward();
    await page.waitForURL((url) => url.hash.includes(`/case/${firstCase.id}`));
    await page.goBack();
    await page.waitForURL((url) => url.hash.startsWith("#/cases"));
    await firstCaseLink().click();
    await page.waitForURL((url) => url.hash.includes(`/case/${firstCase.id}`));
    await page.getByRole("button", { name: "Back to all cases" }).click();
    await page.waitForURL((url) => url.hash.startsWith("#/cases"));
    assert.equal(
      await page.getByRole("textbox", { name: "Find a case" }).inputValue(),
      firstCase.head,
      "the case return button restores the originating filters",
    );

    await page.route("**/api/cases", (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "Temporary case-list failure" }),
      }),
    );
    await page
      .getByRole("button", { name: "Find a page, section or case" })
      .click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Authorized cases could not be loaded" })
      .waitFor();
    assert.equal(
      await page.getByRole("option", { name: "Browse all cases" }).count(),
      1,
      "the finder provides a route to the complete case list",
    );
    assert.deepEqual(errors, []);

    const reviewerContext = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    await attachApplication(reviewerContext, e.app);
    const reviewerPage = await reviewerContext.newPage();
    const authenticatorSession =
      await reviewerContext.newCDPSession(reviewerPage);
    await authenticatorSession.send("WebAuthn.enable");
    await authenticatorSession.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    await reviewerPage.goto(BASE_URL);
    await reviewerPage
      .getByRole("textbox", { name: "Email", exact: true })
      .fill(caseReader.email);
    await reviewerPage
      .getByLabel("Password", { exact: true })
      .fill(caseReader.password!);
    const [reviewerLogin] = await Promise.all([
      reviewerPage.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === "/api/auth/login" &&
          response.request().method() === "POST",
      ),
      reviewerPage
        .getByRole("button", { name: "Sign in", exact: true })
        .click(),
    ]);
    assert.equal(reviewerLogin.status(), 200);
    await reviewerPage
      .getByRole("button", {
        name: /^(Register a passkey or security key|Set up a security key or passkey)$/,
      })
      .click();
    await reviewerPage
      .getByRole("navigation", { name: "Main", exact: true })
      .waitFor();
    await reviewerPage.goto(`${BASE_URL}/#/cases`);
    await reviewerPage.evaluate(
      `history.replaceState({qcpCaseList:{userId:${JSON.stringify(owner.id)},filters:{stage:'',office:'',q:${JSON.stringify(firstCase.head)}},view:'list'}},'',location.href)`,
    );
    await reviewerPage.reload();
    await reviewerPage.getByRole("textbox", { name: "Find a case" }).waitFor();
    assert.equal(
      await reviewerPage
        .getByRole("textbox", { name: "Find a case" })
        .inputValue(),
      "",
      "browser history search text is not reused for another signed-in person",
    );
    await reviewerContext.close();
    await context.close();
  } finally {
    await browser.close();
    await e.app.close();
    await e.db.close();
  }
});
