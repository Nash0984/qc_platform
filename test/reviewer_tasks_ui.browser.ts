// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises task-first guidance and case handoffs in the built app.
 * @module reviewer_tasks_ui.browser
 * @remarks
 * Data handled: isolated test records only.
 * Access: normal test sign-in; never bypasses application authentication.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import type { CaseData } from "../server/domain/cases.js";
import {
  prioritizeReviewerTasks,
  reviewerTaskAction,
  type ReviewerTask,
} from "../portal/lib/reviewer_tasks.js";

test("a reviewer opens the next task and returns to the worklist across screen sizes", async () => {
  assert.ok(
    [
      "DATABASE_URL",
      "DATABASE_URL_DIRECT",
      "TEST_DATABASE_URL",
      "TEST_DATABASE_URL_DIRECT",
    ].every((key) => !process.env[key]),
    "Browser checks require isolated test storage.",
  );
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 4 });
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    const jar = await e.signin(scenario.emails.reviewerOne, scenario.password);
    const reviewer = scenario.ids.reviewerOne;
    const fixtures = (
      await e.db.query<{ id: string; data: string }>(
        "SELECT id, data FROM cases WHERE reviewer_id=$1 ORDER BY review_no",
        [reviewer],
      )
    ).rows;
    assert.ok(fixtures.length >= 2);
    for (const [i, row] of fixtures.entries()) {
      const data = JSON.parse(row.data) as CaseData;
      delete data.returnComment;
      for (const task of data.tasks)
        task.due = i === 1 ? "2026-01-01" : "2027-01-20";
      await e.db.query("UPDATE cases SET data=$2, due_date=$3 WHERE id=$1", [
        row.id,
        JSON.stringify(data),
        i === 1 ? "2027-02-28" : "2027-01-30",
      ]);
    }
    await e.db.query(
      "INSERT INTO hitl_tasks (id,agency_id,gate_id,kind,case_id,required_role,assignee_id,payload) VALUES ($1,$2,'HG-2','suggestion',$3,'qc_reviewer',$4,$5)",
      [
        "test-reviewer-decision",
        e.cfg.agencyId,
        fixtures[1].id,
        reviewer,
        JSON.stringify({
          note: "Test suggestion: verify income evidence.",
          rules: ["Check the test source before deciding."],
        }),
      ],
    );
    const r = await e.app.inject({
      method: "GET",
      url: "/api/my-tasks",
      headers: { cookie: jar.cookie! },
    });
    assert.equal(r.statusCode, 200);
    const next = prioritizeReviewerTasks(r.json<ReviewerTask[]>())[0];
    assert.ok(next);
    assert.equal(
      next.caseId,
      fixtures[1].id,
      "earlier task wins despite later case deadline",
    );
    const action = reviewerTaskAction(next);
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
    page.on("pageerror", (err) => errors.push(err.message));
    const screenshots = "generated-artifacts/reports/verification";
    mkdirSync(screenshots, { recursive: true });
    for (const [width, height] of [
      [1280, 900],
      [768, 900],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto(`${BASE_URL}/#/`);
      await page
        .getByText(`${next.label} — ${next.head}`, { exact: true })
        .waitFor();
      assert.ok(
        await page.locator(".workspace-page-head.is-featured").isVisible(),
      );
      if (width === 1280) {
        await page.getByRole("navigation", { name: "Location" }).waitFor();
        await page.screenshot({ path: `${screenshots}/workspace-home.png` });
      } else {
        await page.getByRole("button", { name: "Open menu" }).click();
        await page.getByRole("dialog", { name: "Menu", exact: true }).waitFor();
        await page.keyboard.press("Escape");
        await page
          .getByRole("dialog", { name: "Menu", exact: true })
          .waitFor({ state: "hidden" });
        if (width === 390)
          await page.screenshot({
            path: `${screenshots}/workspace-home-phone.png`,
          });
      }
      await page
        .getByRole("button", { name: action.label, exact: true })
        .click();
      // The count of open tasks is part of the tab's name, so a screen reader says it.
      await page
        .getByRole("tab", { name: /^Field investigation ?, ?\d+ to do$/ })
        .waitFor();
      await page.getByRole("tablist", { name: "Case sections" }).waitFor();
      if (width === 1280) {
        await page
          .getByRole("navigation", { name: "Location" })
          .getByText("Case details", { exact: true })
          .waitFor();
        await page.screenshot({ path: `${screenshots}/workspace-case.png` });
      }
      assert.equal(
        await page
          .getByRole("tab", { name: /^Field investigation/ })
          .getAttribute("aria-selected"),
        "true",
      );
      await page
        .getByRole("button", { name: "Back to Home", exact: true })
        .click();
      const workAreas = page.getByRole("region", {
        name: "More pages",
        exact: true,
      });
      await workAreas.getByRole("link", { name: "My tasks" }).waitFor();
      assert.equal(
        await workAreas
          .getByRole("link", { name: "Supervisory review" })
          .count(),
        0,
      );
      assert.equal(
        await workAreas
          .getByRole("link", { name: "Federal upload file" })
          .count(),
        0,
      );
      await workAreas.getByRole("link", { name: "My tasks" }).click();
      await page
        .getByRole("heading", { name: "My tasks", exact: true })
        .waitFor();
      const link = page
        .getByRole("link", {
          name: `${action.label}: ${next.label}, review ${next.reviewNo}`,
          exact: true,
        })
        .first();
      await link.waitFor();
      assert.equal(
        await link.getAttribute("href"),
        `#${action.to}&from=my-tasks`,
      );
      assert.equal(
        await page.evaluate<boolean>(
          "document.documentElement.scrollWidth <= innerWidth + 1",
        ),
        true,
      );
      mkdirSync("generated-artifacts/reports/verification", {
        recursive: true,
      });
      await page.screenshot({
        path: `generated-artifacts/reports/verification/reviewer-tasks-${width}.png`,
        fullPage: true,
      });
      await link.focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      assert.equal(await link.and(page.locator(":focus")).count(), 1);
      await page.keyboard.press("Enter");
      await page.getByRole("tab", { name: /^Field investigation/ }).waitFor();
      assert.equal(
        await page
          .getByRole("tab", { name: /^Field investigation/ })
          .getAttribute("aria-selected"),
        "true",
      );
      const back = page.getByRole("button", { name: "Back to My tasks" });
      await back.waitFor();
      await page.getByRole("tab", { name: "Overview", exact: true }).click();
      assert.equal(
        new URLSearchParams(new URL(page.url()).hash.split("?")[1]).get("from"),
        "my-tasks",
      );
      await back.click();
      await page.waitForURL("**/#/my-tasks");
      await page
        .getByRole("heading", { name: "My tasks", exact: true })
        .waitFor();
    }
    // A stale deep link must explain role denial instead of silently showing
    // the home screen, while keeping an explicit path back to authorized work.
    await page.setViewportSize({ width: 768, height: 900 });
    await page.goto(`${BASE_URL}/#/`);
    await page
      .getByText(`${next.label} — ${next.head}`, { exact: true })
      .waitFor();
    assert.equal(
      await page.evaluate<boolean>(
        "document.documentElement.scrollWidth <= innerWidth + 1",
      ),
      true,
      "the tablet dashboard does not overflow",
    );
    for (const [width, height] of [
      [390, 844],
      [768, 900],
      [1280, 900],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto(`${BASE_URL}/#/access`);
      await page
        .getByRole("heading", {
          name: "You don’t have access to this page",
          exact: true,
        })
        .waitFor();
      await page
        .getByText(
          "Your account is not allowed to open this page. Your access has not changed. Contact your agency administrator if you think you need access.",
          { exact: true },
        )
        .waitFor();
      assert.equal(
        await page
          .getByRole("link", { name: "Return to Home", exact: true })
          .count(),
        1,
      );
      assert.equal(
        await page.evaluate<boolean>(
          "document.documentElement.scrollWidth <= innerWidth + 1",
        ),
        true,
        `the access explanation fits ${width}px`,
      );
    }
    const returnHome = page.getByRole("link", {
      name: "Return to Home",
      exact: true,
    });
    await returnHome.focus();
    await page.keyboard.press("Enter");
    await page
      .getByText(`${next.label} — ${next.head}`, { exact: true })
      .waitFor();
    await page.goto(`${BASE_URL}/#/not-a-real-page`);
    await page
      .getByRole("heading", { name: "Page not found", exact: true })
      .waitFor();
    assert.equal(
      await page.getByRole("link", { name: "Return to Home" }).count(),
      1,
    );
    // A waiting decision now leads to actual, authorized controls.
    await page.goto(`${BASE_URL}/#/my-tasks`);
    await page
      .getByRole("link", { name: /Review the case suggestion:/ })
      .click();
    await page
      .getByRole("button", { name: "Reject model suggestion", exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: "Reject model suggestion", exact: true })
      .click();
    await page
      .getByText("Enter the reason for your decision.", { exact: true })
      .first()
      .waitFor();
    const other = await e.signin(
      scenario.emails.reviewerTwo,
      scenario.password,
    );
    const denied = await e.call(
      other,
      "POST",
      "/api/hitl/test-reviewer-decision/decide",
      { accept: true, reason: "Test cross-user attempt" },
    );
    assert.equal(denied.status, 403);
    await page
      .getByLabel("Reason for this model suggestion decision", { exact: true })
      .fill("Test source reviewed; suggestion rejected after evidence check.");
    await page
      .getByRole("button", { name: "Reject model suggestion", exact: true })
      .click();
    await page
      .getByText("Model suggestion rejected", { exact: true })
      .waitFor();
    const decided = (
      await e.db.query<{ status: string; decision: string }>(
        "SELECT status,decision FROM hitl_tasks WHERE id=$1",
        ["test-reviewer-decision"],
      )
    ).rows[0];
    assert.deepEqual(decided, { status: "decided", decision: "rejected" });
    const remaining = await e.call(jar, "GET", "/api/my-tasks");
    assert.ok(
      !(remaining.json as ReviewerTask[]).some((task) =>
        task.key.includes("test-reviewer-decision"),
      ),
    );
    await e.db.query(
      "INSERT INTO hitl_tasks (id,agency_id,gate_id,kind,case_id,required_role,assignee_id,payload) VALUES ($1,$2,'HG-4','intake-exception',$3,'qc_reviewer',$4,$5)",
      [
        "test-intake-decision",
        e.cfg.agencyId,
        fixtures[1].id,
        reviewer,
        JSON.stringify({ note: "Test incoming record requires review." }),
      ],
    );
    await page.goto(`${BASE_URL}/#/case/${fixtures[1].id}?tab=overview`);
    await page
      .getByLabel("Reason for this intake exception decision", { exact: true })
      .fill("Test incoming record verified against its source.");
    await page
      .getByRole("button", { name: "Accept intake exception", exact: true })
      .click();
    await page
      .getByText("Intake exception accepted", { exact: true })
      .waitFor();
    const intake = (
      await e.db.query<{ status: string; decision: string }>(
        "SELECT status,decision FROM hitl_tasks WHERE id=$1",
        ["test-intake-decision"],
      )
    ).rows[0];
    assert.deepEqual(intake, { status: "decided", decision: "accepted" });
    // A supervisor return remains more important than either task deadline.
    const returned = fixtures[0];
    const data = JSON.parse(returned.data) as CaseData;
    data.returnComment = "Verify test income evidence before resubmitting.";
    await e.db.query("UPDATE cases SET data=$2 WHERE id=$1", [
      returned.id,
      JSON.stringify(data),
    ]);
    await page.goto(`${BASE_URL}/#/`);
    await page
      .getByText(`A supervisor returned ${data.face.head} to you`, {
        exact: true,
      })
      .waitFor();
    await page
      .getByRole("button", { name: "Open the case", exact: true })
      .click();
    assert.ok(page.url().includes(`/case/${returned.id}`));
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await e.app.close();
  }
});
