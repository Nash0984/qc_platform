// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises the QC supervisor start page in the built app: next step, "Unit work" with the unit's unassigned, assigned and returned cases (earliest due date first, a short list with a "more cases not shown" line), the cases waiting for supervisory review, "More pages", only the supervisor's own unit, and no horizontal scroll on a phone, in the QC Standard and Harbor designs.
 * @module start_manager_ui.browser
 * @remarks
 * Data handled: isolated test records only.
 * Access: normal test sign-in as a QC supervisor; never bypasses application authentication.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { chromium, type Locator } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { stageMarks } from "../server/domain/stages.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import type { CaseData } from "../server/domain/cases.js";

interface ListedCase {
  id: string;
  head: string;
  reviewNo: string;
}

const FAR = "2999-01-01";
const PAST = "2000-01-01";
const EXTRA_UNASSIGNED = 6;

test("the manager start page lists the unit work by group, the cases waiting for review and keeps every page reachable", async () => {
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
  const adapter = await e.auth.principalOf(scenario.adapterId);
  const marks = stageMarks(e.cfg);
  let serial = 0;
  /** A new case that no one is assigned to yet. */
  const intake = async (due: string) => {
    serial += 1;
    const id = await e.svc.intake(adapter, {
      reviewNo: String(990100 + serial),
      caseNumber: `TST-MGR-${serial}`,
      type: "Active",
      sampleMonth: "2026-10",
      office: "Test County",
      face: {
        head: `Manager test household ${serial}`,
        program: "SNAP",
        hh: 1,
        participation: "Participating",
        address: `${200 + serial} Test Avenue, Test City`,
      },
      ew: {
        hh: 1,
        ed: false,
        cat: false,
        earned: 0,
        unearned: 0,
        medical: 0,
        depcare: 0,
        child: 0,
        rent: 0,
        util: 0,
        homeless: false,
      },
      authorized: { cents: 0 },
    });
    await e.db.query("UPDATE cases SET due_date=$2 WHERE id=$1", [id, due]);
    return id;
  };
  const setDue = (id: string, due: string) =>
    e.db.query("UPDATE cases SET due_date=$2 WHERE id=$1", [id, due]);
  const reviewNoOf = async (id: string) =>
    (
      await e.db.query<{ review_no: string }>(
        "SELECT review_no FROM cases WHERE id=$1",
        [id],
      )
    ).rows[0].review_no;

  // The scenario assigns cases 0 and 2 to reviewer one and cases 1 and 3 to reviewer two, both in the supervisor's unit.
  const [returnedId, waitingId, assignedSoonId, assignedLateId] =
    scenario.caseIds;
  const returnedRow = (
    await e.db.query<{ data: string }>("SELECT data FROM cases WHERE id=$1", [
      returnedId,
    ])
  ).rows[0];
  const comment = "Add the missing wage stub.";
  const returnedData = JSON.parse(returnedRow.data) as CaseData;
  returnedData.returnComment = comment;
  await e.db.query("UPDATE cases SET data=$2 WHERE id=$1", [
    returnedId,
    JSON.stringify(returnedData),
  ]);
  await setDue(returnedId, "2999-02-01");
  await setDue(assignedSoonId, "2999-01-15");
  await setDue(assignedLateId, PAST);
  await e.db.query("UPDATE cases SET stage=$2, due_date=$3 WHERE id=$1", [
    waitingId,
    marks.supervisory_review,
    FAR,
  ]);
  const reviewTask = (caseId: string) =>
    e.db.query(
      "INSERT INTO hitl_tasks (id,agency_id,gate_id,kind,case_id,required_role,payload) VALUES ($1,$2,'HG-3','supervisory-review',$3,'qc_supervisor',$4)",
      [
        randomUUID(),
        e.cfg.agencyId,
        caseId,
        JSON.stringify({ item8: 1, amount: 0 }),
      ],
    );
  await reviewTask(waitingId);

  const unassigned: string[] = [];
  for (let i = 0; i <= EXTRA_UNASSIGNED; i++)
    unassigned.push(await intake(`2999-03-0${EXTRA_UNASSIGNED + 1 - i}`)); // later cases are due earlier

  // A second supervisor with their own reviewer, one working case and one case waiting for review.
  const otherBoss = await e.auth.createUser({
    email: "other.supervisor@example.test",
    name: "Other Supervisor",
    password: scenario.password,
    roles: ["qc_supervisor"],
    office: "Other QC Unit",
  });
  const otherReviewer = await e.auth.createUser({
    email: "other.reviewer@example.test",
    name: "Other Reviewer",
    password: scenario.password,
    roles: ["qc_reviewer"],
    office: "Test County",
    supervisorId: otherBoss,
  });
  const otherBossPrincipal = await e.auth.principalOf(otherBoss, 2, new Date());
  const otherWorking = await intake("2999-04-01");
  const otherWaiting = await intake("2999-04-02");
  await e.svc.assign(otherBossPrincipal, otherWorking, otherReviewer);
  await e.svc.assign(otherBossPrincipal, otherWaiting, otherReviewer);
  await e.db.query("UPDATE cases SET stage=$2 WHERE id=$1", [
    otherWaiting,
    marks.supervisory_review,
  ]);
  await reviewTask(otherWaiting);
  const otherNumbers = [
    await reviewNoOf(otherWorking),
    await reviewNoOf(otherWaiting),
  ];

  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    const jar = await e.signin(scenario.emails.supervisor, scenario.password);
    const visible = (
      await e.app.inject({
        method: "GET",
        url: "/api/cases",
        headers: { cookie: jar.cookie! },
      })
    ).json<ListedCase[]>();
    // The fixture is only a test of the filter if the server really leaves the other unit out.
    assert.equal(visible.length, 4 + unassigned.length);
    for (const n of otherNumbers)
      assert.ok(!visible.some((c) => c.reviewNo === n));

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

    const me = (
      await e.app.inject({
        method: "GET",
        url: "/api/auth/me",
        headers: { cookie: jar.cookie! },
      })
    ).json<{ menu: { start: string } | null }>();
    assert.equal(me.menu?.start, "manager");

    const numbers = async (region: Locator) =>
      (await region.locator("ul button").allInnerTexts()).map(
        (t) => /\d{6}/.exec(t)?.[0],
      );
    const unassignedNumbers = await Promise.all(unassigned.map(reviewNoOf));
    const review = e.cfg.workflow.stages[marks.supervisory_review];
    const reviewLower = review[0].toLowerCase() + review.slice(1);

    for (const design of ["qc-standard", "harbor"]) {
      await e.db.query(
        `INSERT INTO agency_design_system (agency_id, design_system_id) VALUES ($1, $2)
         ON CONFLICT (agency_id) DO UPDATE SET design_system_id = EXCLUDED.design_system_id`,
        [e.cfg.agencyId, design],
      );
      for (const [width, height] of [
        [1280, 900],
        [390, 844],
      ]) {
        await page.setViewportSize({ width, height });
        await page.goto(`${BASE_URL}/#/`);
        await page.reload();
        await page.locator(`html[data-design-system="${design}"]`).waitFor();
        await page
          .getByRole("heading", { name: "More pages", exact: true })
          .waitFor();
        // The headings come in the owner's order.
        const headings = await page
          .getByRole("heading", { level: 2 })
          .allInnerTexts();
        const order = [
          "Your next step",
          "Unit work",
          `Waiting for ${reviewLower}`,
          "More pages",
        ].map((h) => headings.indexOf(h));
        assert.ok(
          order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])),
          `sections in order, found: ${headings.join(" | ")}`,
        );
        await page
          .getByText(`1 case is waiting for ${reviewLower}`, { exact: true })
          .first()
          .waitFor();

        const work = page.locator("section.workspace-panel", {
          has: page.getByRole("heading", { name: "Unit work", exact: true }),
        });
        await work.waitFor();
        await work.getByText("Open cases", { exact: true }).first().waitFor();
        const open = 4 + unassigned.length;
        const tile = async (label: RegExp) =>
          (
            await work
              .locator(".workspace-stat", { hasText: label })
              .innerText()
          ).replace(/\s+/g, " ");
        // The open count adds up: the cases listed below plus the cases at review.
        assert.equal(
          await tile(/^Open cases/),
          `Open cases ${open} ${open - 1} cases listed below, 1 case at ${reviewLower}`,
        );
        assert.match(
          await tile(/Due within/),
          new RegExp(`^Due within \\d+ days 0 of ${open} open cases$`),
        );
        assert.match(
          await tile(/Past the \d+-day limit/),
          new RegExp(`limit 1 of ${open} open cases$`),
        );

        const free = work.getByRole("region", {
          name: `Unassigned (${unassigned.length} cases)`,
        });
        const assigned = work.getByRole("region", {
          name: "Assigned (2 cases)",
        });
        const back = work.getByRole("region", { name: "Returned (1 case)" });
        // The first five by due date, then the count of the rest.
        assert.deepEqual(
          await numbers(free),
          [...unassignedNumbers].reverse().slice(0, 5),
          "unassigned cases: earliest due date first, five shown",
        );
        await free
          .getByText(`${unassigned.length - 5} more cases not shown.`, {
            exact: true,
          })
          .waitFor();
        // A case no one holds shows no stage name; a case a reviewer holds does.
        assert.equal(await free.locator("ul").getByText("Assigned").count(), 0);
        assert.equal(
          await assigned.locator("ul").getByText("Assigned").count(),
          2,
        );
        assert.deepEqual(await numbers(assigned), [
          await reviewNoOf(assignedLateId),
          await reviewNoOf(assignedSoonId),
        ]);
        assert.deepEqual(await numbers(back), [await reviewNoOf(returnedId)]);
        await back
          .getByText(`Supervisor comment: ${comment}`, { exact: true })
          .waitFor();
        assert.equal(
          await work.getByText("Returned", { exact: true }).count(),
          1,
        );
        for (const n of otherNumbers)
          assert.equal(
            await page.getByText(n).count(),
            0,
            "a case from another unit is not listed",
          );

        const waiting = page.locator("section.workspace-panel", {
          has: page.getByRole("heading", {
            name: `Waiting for ${reviewLower}`,
            exact: true,
          }),
        });
        await waiting.getByText("1 case waiting", { exact: true }).waitFor();
        assert.deepEqual(await numbers(waiting), [await reviewNoOf(waitingId)]);
        await waiting
          .getByRole("button", { name: `Open ${reviewLower}`, exact: true })
          .waitFor();
        await page
          .getByRole("button", { name: "See all cases", exact: true })
          .waitFor();
        const more = page.getByRole("region", { name: "More pages" });
        await more.getByRole("link", { name: "Unit workload" }).waitFor();
        await more.getByRole("link", { name: "Case board" }).waitFor();
        assert.equal(
          await page.evaluate(
            "document.documentElement.scrollWidth <= innerWidth + 1",
          ),
          true,
          `no horizontal overflow at ${width}px in ${design}`,
        );
        await page.screenshot({
          path: `${screenshots}/start-manager-${design}-${width}.png`,
          fullPage: true,
        });
      }
    }

    // Verify the upgraded Supervisory review queue before marking the task decided.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${BASE_URL}/#/review`);
    await page.getByRole("group", { name: "Quick queue filter" }).waitFor();
    await page.getByRole("button", { name: /^Reopened\b/ }).click();
    await page
      .getByText("No waiting cases match these filters.", { exact: true })
      .waitFor();
    await page.getByRole("button", { name: "Clear all filters" }).click();
    await page.getByText("Showing 1 of 1 case", { exact: true }).waitFor();
    await page.screenshot({
      path: `${screenshots}/supervisor-review-1280.png`,
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(
        "document.documentElement.scrollWidth <= innerWidth + 1",
      ),
      true,
      "Supervisory review has no horizontal overflow at 390px",
    );

    // Verify Unit workload summary cards and stage bars.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${BASE_URL}/#/unit-workload`);
    await page
      .getByRole("heading", { name: "Unit workload", exact: true })
      .waitFor();
    await page
      .getByRole("heading", { name: "Workload by reviewer", exact: true })
      .waitFor();
    await page.screenshot({
      path: `${screenshots}/supervisor-unit-1280.png`,
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(
        "document.documentElement.scrollWidth <= innerWidth + 1",
      ),
      true,
      "Unit workload has no horizontal overflow at 390px",
    );

    // With nothing waiting for review, the next step is to assign the cases that have no reviewer.
    await e.db.query(
      "UPDATE hitl_tasks SET status='decided' WHERE case_id=$1 AND gate_id='HG-3'",
      [waitingId],
    );
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${BASE_URL}/#/`);
    await page.reload();
    await page
      .getByText(`${unassigned.length} cases have no reviewer`, { exact: true })
      .waitFor();
    const nextStep = page.getByRole("region", { name: "Your next step" });
    await nextStep
      .getByRole("button", { name: "Assign cases", exact: true })
      .waitFor();
    await page
      .getByText("Nothing is waiting for you.", { exact: false })
      .waitFor();

    await page
      .getByRole("button", { name: "See all cases", exact: true })
      .click();
    await page.getByRole("heading", { name: "Cases", exact: true }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await e.app.close();
  }
});
