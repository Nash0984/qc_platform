// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the QA Reviews workflow at common widths through an isolated local sign-in.
 * @module qa_reviews_ui.browser
 * @remarks Data handled: throwaway staff accounts and QA review rows in the test database only.
 * Access: the app's local sign-in flow creates a server session; no authentication bypass.
 */
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { todayYmd } from "../server/domain/deadlines.js";
import { readRuleFiles } from "../server/rules/store.js";
import { q } from "../server/db/client.js";
import { attachApplication } from "./browser_transport.js";
import { createTestActor } from "./actor_fixture.js";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { installRuleFixture } from "./rule_fixture.js";

test("QA Reviews saves the program selected from its in-force suggestions", async () => {
  process.env.QCP_DATA_KEY ??= randomBytes(32).toString("hex");
  const e = await apiEnv((cfg) => {
    cfg.auth.localSignIn = "demo";
  });
  const programName = "P".repeat(80);
  const overLimitProgramName = "P".repeat(81);
  const ruleDate = todayYmd(e.cfg.accountManagement.workHours.timeZone);
  const rules = readRuleFiles().map(({ rule }) => rule);
  const sourceRule = rules.find(
    (rule) =>
      rule.status === "active" &&
      rule.effective.from <= ruleDate &&
      (!rule.effective.to || rule.effective.to >= ruleDate),
  );
  assert.ok(sourceRule, "the browser fixture needs an in-force rule record");
  await installRuleFixture(
    e,
    rules.map((rule) =>
      rule === sourceRule ? { ...rule, program: programName } : rule,
    ),
  );
  const manager = await createTestActor(e, {
    name: "QA review visual check",
    roles: ["qc_supervisor"],
  });
  const reviewer = await createTestActor(e, {
    name: "QA review staff member",
    roles: ["qc_reviewer"],
    supervisorId: manager.id,
  });
  const session = await manager.signIn();
  const period = todayYmd(e.cfg.accountManagement.workHours.timeZone).slice(
    0,
    7,
  );

  for (const [method, path, body] of [
    ["PUT", "/api/qa/settings", { perWorkerCount: 2 }],
    [
      "POST",
      "/api/qa/pool",
      {
        period,
        rows: [
          {
            caseNumber: "QA1001",
            workerRef: "TEST-WORKER-1",
            office: "North",
          },
          {
            caseNumber: "QA1002",
            workerRef: "TEST-WORKER-1",
            office: "North",
          },
        ],
      },
    ],
    ["POST", "/api/qa/draws", { period, source: "upload" }],
  ] as const) {
    const response = await e.call(session, method, path, body);
    assert.equal(
      response.status,
      200,
      `${method} ${path}: ${JSON.stringify(response.json)}`,
    );
  }
  assert.equal(
    (await e.call(session, "GET", "/api/coaching")).status,
    200,
    "the reviewer list must load",
  );
  assert.ok(reviewer.id);

  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 900 },
    });
    await attachApplication(context, e.app);
    const split = session.cookie!.indexOf("=");
    await context.addCookies([
      {
        name: session.cookie!.slice(0, split),
        value: session.cookie!.slice(split + 1),
        url: BASE_URL,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    const page = await context.newPage();
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    await page.goto(`${BASE_URL}/#/qa-reviews`);
    await page
      .getByRole("heading", { name: "QA reviews", level: 1 })
      .waitFor({ timeout: 10_000 })
      .catch(async (error) => {
        const auth = await page.evaluate(async () => {
          const response = await fetch("/api/auth/me");
          return { status: response.status, body: await response.text() };
        });
        throw new Error(
          JSON.stringify({
            error: error instanceof Error ? error.message : String(error),
            auth,
            body: await page.locator("body").innerText(),
            pageErrors,
            consoleErrors,
          }),
        );
      });
    await page.getByRole("heading", { name: "Past QA draws" }).waitFor();
    await page.getByRole("button", { name: "View workers" }).click();
    await page.getByRole("heading", { name: /^Worker results for / }).waitFor();
    await page
      .getByRole("button", { name: "Start this review" })
      .first()
      .click();
    const programField = page.getByRole("combobox", { name: "Program" });
    await programField.waitFor();
    await page
      .getByLabel("Reviewer", { exact: true })
      .selectOption(reviewer.id);
    const suggestedPrograms = await Promise.all(
      (await page.locator("#qa-program-options option").all()).map((option) =>
        option.getAttribute("value"),
      ),
    );
    assert.ok(
      suggestedPrograms.includes(programName),
      "the municipal program is suggested from an in-force rule record",
    );
    assert.equal(await programField.getAttribute("required"), "");
    assert.equal(await programField.getAttribute("maxlength"), "80");
    await programField.focus();
    assert.equal(
      await page.locator("input:focus").getAttribute("id"),
      await programField.getAttribute("id"),
      "the Program field must be keyboard focusable",
    );
    await page.getByText(/Up to 80 characters/).waitFor();

    for (const width of [390, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(
        await page.evaluate<boolean>(
          "document.documentElement.scrollWidth <= innerWidth + 1",
        ),
        `QA Reviews must not scroll sideways at ${width}px`,
      );
    }
    const startRequests: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (
        request.method() === "POST" &&
        url.pathname.startsWith("/api/qa/reviews/") &&
        url.pathname.endsWith("/start")
      ) {
        startRequests.push(url.pathname);
      }
    });
    await programField.evaluate<void, string>((input, value) => {
      const element = input as unknown as {
        dispatchEvent(event: Event): boolean;
      };
      const setValue = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(element),
        "value",
      )?.set?.bind(element);
      if (!setValue) throw new Error("Could not set the program field value");
      setValue(value);
      element.dispatchEvent(new Event("input", { bubbles: true }));
    }, overLimitProgramName);
    assert.equal(await programField.inputValue(), overLimitProgramName);
    await page
      .getByRole("button", { name: "Start and assign QA review" })
      .click();
    await page
      .getByRole("alert")
      .getByText("Program name must be 80 characters or fewer")
      .waitFor();
    assert.deepEqual(
      startRequests,
      [],
      "an over-limit program name must not start a QA review",
    );

    const startResponse = page.waitForResponse((response) => {
      const request = response.request();
      return (
        request.method() === "POST" &&
        new URL(response.url()).pathname.startsWith("/api/qa/reviews/") &&
        new URL(response.url()).pathname.endsWith("/start")
      );
    });
    await programField.fill(programName);
    assert.equal(await programField.inputValue(), programName);
    await page
      .getByLabel("Head of household", { exact: true })
      .fill("QA Browser Household");
    await page
      .getByRole("button", { name: "Start and assign QA review" })
      .click();
    const response = await startResponse;
    const responseBody = (await response.json()) as { caseId?: string };
    assert.equal(response.status(), 200, JSON.stringify(responseBody));
    const requestBody = response.request().postDataJSON() as {
      program?: string;
    };
    assert.equal(requestBody.program, programName);
    assert.ok(responseBody.caseId, "starting the review returns a case id");
    const { caseId } = responseBody;
    const [saved] = await q<{ data: string }>(
      e.db,
      "SELECT data FROM cases WHERE id=$1",
      [caseId],
    );
    assert.ok(saved, "starting the review creates a saved QA case");
    assert.equal(
      (JSON.parse(saved.data) as { face: { program: string } }).face.program,
      programName,
      "the selected program reaches the saved QA case",
    );
    assert.deepEqual(pageErrors, []);
    await context.close();
  } finally {
    await browser.close();
    await e.app.close();
  }
});
