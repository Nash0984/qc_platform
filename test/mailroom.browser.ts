// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Drives signed-in mailroom work from a batch upload to the handed-off case scan.
 * @module mailroom.browser
 * @remarks Data handled: fabricated files, accounts and agency receipt data only.
 * Access: signs in through the running application's native password and passkey flow.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { createTestActor } from "./actor_fixture.js";
import {
  mailManifest,
  mailPdf,
  mixedMailPdfWithSnapHeading,
  type MailAcknowledgment,
  type MailHandoff,
} from "./mailroom_fixture.js";

test(
  "signed-in staff process a mixed delivery and correct a wrong-case filing without another upload",
  { timeout: 120_000 },
  async () => {
    assert.ok(
      [
        "DATABASE_URL",
        "DATABASE_URL_DIRECT",
        "TEST_DATABASE_URL",
        "TEST_DATABASE_URL_DIRECT",
      ].every((k) => !process.env[k]),
    );
    const e = await apiEnv();
    const scenario = await createCaseEligibilityScenario(e, { caseCount: 2 });
    const admin = await createTestActor(e, {
      email: "mailroom-admin@example.test",
      name: "Test Administrator",
      roles: ["system_admin"],
    });
    const adminSession = await admin.signIn();
    cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
      recursive: true,
    });
    const browser = await chromium.launch(pdfBrowserOptions());
    try {
      // First set-up: with nothing saved yet, the administrator gets an empty form instead of an error.
      const setupContext = await browser.newContext();
      await attachApplication(setupContext, e.app);
      const setupCut = adminSession.cookie!.indexOf("=");
      await setupContext.addCookies([
        {
          name: adminSession.cookie!.slice(0, setupCut),
          value: adminSession.cookie!.slice(setupCut + 1),
          url: BASE_URL,
        },
      ]);
      const setupPage = await setupContext.newPage();
      await setupPage.goto(`${BASE_URL}/#/mailroom`);
      for (const [label, value] of [
        ["Urgent screening destination", "Priority team"],
        ["Uncertain match destination", "Matching team"],
        ["General review destination", "General queue"],
        ["Overdue escalation destination", "Operations lead"],
        ["Minutes to escalate urgent screening", "30"],
        ["Minutes to escalate unresolved matching", "120"],
        [
          "Reason for the settings change",
          "Set the test agency work destinations.",
        ],
      ])
        await setupPage.getByLabel(label).fill(value);
      await setupPage
        .getByRole("button", { name: "Save queue settings" })
        .click();
      await setupPage.getByText("Operational queue settings saved.").waitFor();
      await setupContext.close();
      const session = await e.signin(
        scenario.emails.supervisor,
        scenario.password,
      );
      const context = await browser.newContext();
      await attachApplication(context, e.app);
      const cut = session.cookie!.indexOf("=");
      await context.addCookies([
        {
          name: session.cookie!.slice(0, cut),
          value: session.cookie!.slice(cut + 1),
          url: BASE_URL,
        },
      ]);
      const page = await context.newPage();
      const pageErrors: string[] = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));
      const check = async <T = unknown>(
        pathname: string,
        action: () => Promise<unknown>,
        method = "POST",
      ) => {
        const result = page.waitForResponse(
          (r) =>
            new URL(r.url()).pathname.startsWith(pathname) &&
            r.request().method() === method,
        );
        await action();
        const r = await result;
        assert.equal(r.status(), 200, await r.text());
        return (await r.json()) as T;
      };
      const record = (
        await e.db.query<{ id: string; review_no: string }>(
          "SELECT id,review_no FROM cases WHERE agency_id=$1 AND reviewer_id=$2 LIMIT 1",
          [e.cfg.agencyId, scenario.ids.reviewerOne],
        )
      ).rows[0];
      assert.ok(record);
      await page.goto(`${BASE_URL}/#/mailroom`);
      await page.getByRole("heading", { name: "Benefits mailroom" }).waitFor();
      await page
        .getByRole("button", { name: "Receive scanned mail", exact: true })
        .click();
      await page.getByRole("button", { name: "Bulk manifest" }).click();
      await page.getByLabel("Batch manifest (JSON)").setInputFiles({
        name: "manifest.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(mailManifest("wrong-lead"))),
      });
      await page.getByLabel("Batch PDF files").setInputFiles({
        name: "mixed.pdf",
        mimeType: "application/pdf",
        buffer: await mixedMailPdfWithSnapHeading(),
      });
      const ack = await check<MailAcknowledgment>("/api/mailroom/batches", () =>
        page
          .getByRole("button", { name: "Receive scans", exact: true })
          .click(),
      );
      await page.getByText("mixed.pdf: accepted (6 pages)").waitFor();
      await page
        .getByText("Expected 2 document pages; 1 are assigned.")
        .waitFor();
      await page
        .getByRole("button", {
          name: "Unmatched unreadable SNAP application",
          exact: true,
        })
        .click();
      await page
        .getByRole("heading", { name: "Human urgency screening" })
        .waitFor();
      await page.getByText("Possible urgency", { exact: true }).waitFor();
      await page.getByText("Uncertain match", { exact: true }).waitFor();
      const snap = ack.documents.find((d) => d.key === "snap")!.id;
      const wages = ack.documents.find((d) => d.key === "wages")!.id;
      if (process.env.QCP_MAILROOM_TEST_OCR) {
        await check(`/api/mailroom/work/${snap}/read-scan`, () =>
          page
            .getByRole("button", { name: "Read selected scan pages" })
            .click(),
        );
        await page
          .getByText(/Possible SNAP application heading on mixed.pdf:1/)
          .waitFor();
        await page
          .getByRole("link", { name: "7 CFR 273.2(i)(2)" })
          .last()
          .waitFor();
      }
      await page.getByLabel("Screening event time").fill("2026-10-12T17:00");
      await page
        .getByLabel("Screening or override reason")
        .fill("Unreadable evidence: keep urgent human screening open.");
      await check(`/api/mailroom/work/${snap}/screen`, () =>
        page
          .getByRole("button", { name: "Record screening", exact: true })
          .click(),
      );
      await page
        .getByLabel("Destination", { exact: true })
        .selectOption("escalation");
      await page
        .getByLabel("Routing reason")
        .fill("Escalate to the on-duty program supervisor.");
      await check(`/api/mailroom/work/${snap}/route`, () =>
        page.getByRole("button", { name: "Save routing" }).click(),
      );
      const snapRow = (
        await e.db.query<{
          urgent: boolean;
          uncertain: boolean;
          match_case_id: string | null;
          assigned_to: string;
          queue_kind: string;
        }>(
          "SELECT urgent,uncertain,match_case_id,assigned_to,queue_kind FROM mailroom_work WHERE agency_id=$1 AND id=$2",
          [e.cfg.agencyId, snap],
        )
      ).rows[0];
      assert.deepEqual(snapRow, {
        urgent: true,
        uncertain: true,
        match_case_id: null,
        assigned_to: scenario.ids.supervisor,
        queue_kind: "escalation",
      });

      await page
        .getByRole("button", { name: "Back to mailroom worklist" })
        .click();
      await page
        .getByRole("button", {
          name: "Mismatched payroll evidence",
          exact: true,
        })
        .click();
      await page
        .getByLabel("Ordered document page references")
        .fill("mixed.pdf:5\nmixed.pdf:4");
      await page
        .getByLabel("Page correction reason")
        .fill("Reconciled and reordered the two pages against the source.");
      await check(`/api/mailroom/work/${wages}/pages`, () =>
        page.getByRole("button", { name: "Save corrected grouping" }).click(),
      );
      await page
        .getByLabel("Confirmed case or review number")
        .fill(record.review_no);
      await page
        .getByLabel("Match review reason")
        .fill("Compared receiving record and pages to this case.");
      await check(`/api/mailroom/work/${wages}/match`, () =>
        page.getByRole("button", { name: "Record match review" }).click(),
      );
      await page
        .getByRole("combobox", { name: /Case document type/ })
        .selectOption("PAYSTUB");
      await page
        .getByText(
          "I checked correct grouping, order, legibility, and any required envelope evidence.",
        )
        .click();
      await page
        .getByLabel("Evidence handoff reason")
        .fill("Confirmed page order and correct case for verification.");
      const handoff = await check<MailHandoff>(
        `/api/mailroom/work/${wages}/handoff`,
        () =>
          page
            .getByRole("button", { name: "Send to case Evidence Review" })
            .click(),
      );
      assert.equal(handoff.documentId, wages);
      await page
        .getByRole("button", { name: "Open this scan in Evidence Review" })
        .click();
      await page
        .getByRole("heading", { name: "Evidence Review: mailroom scans" })
        .waitFor();
      await page
        .getByRole("heading", {
          name: "Mismatched payroll evidence — selected scan",
        })
        .waitFor();
      const download = page.waitForResponse(
        (r) => new URL(r.url()).pathname === `/api/documents/${wages}/content`,
      );
      await page
        .getByRole("button", { name: "Download the handed-off scan" })
        .click();
      const file = await download;
      assert.equal(file.status(), 200);
      assert.ok(
        ((await file.json()) as { contentBase64: string }).contentBase64,
      );
      assert.equal(
        (
          await e.db.query(
            "SELECT id FROM case_documents WHERE id=$1 AND case_id=$2",
            [wages, record.id],
          )
        ).rows.length,
        1,
      );
      assert.equal(
        (
          await e.db.query(
            "SELECT seq FROM audit_log WHERE action='mailroom.handoff' AND resource_id=$1",
            [wages],
          )
        ).rows.length,
        1,
      );
      const destination = (
        await e.db.query<{ id: string; review_no: string }>(
          "SELECT id,review_no FROM cases WHERE agency_id=$1 AND reviewer_id=$2 LIMIT 1",
          [e.cfg.agencyId, scenario.ids.reviewerTwo],
        )
      ).rows[0];
      assert.ok(destination);
      const reviewer = await e.signin(
        scenario.emails.reviewerOne,
        scenario.password,
      );
      const reviewerContext = await browser.newContext();
      await attachApplication(reviewerContext, e.app);
      const reviewerCut = reviewer.cookie!.indexOf("=");
      await reviewerContext.addCookies([
        {
          name: reviewer.cookie!.slice(0, reviewerCut),
          value: reviewer.cookie!.slice(reviewerCut + 1),
          url: BASE_URL,
        },
      ]);
      const reviewerPage = await reviewerContext.newPage();
      await reviewerPage.goto(`${BASE_URL}/#/case/${record.id}?tab=docs`);
      await reviewerPage
        .getByRole("button", { name: "Withdraw wrong-case scan" })
        .click();
      await reviewerPage
        .getByRole("button", { name: "Keep scan on this case", exact: true })
        .click();
      await reviewerPage
        .getByRole("button", { name: "Download the handed-off scan" })
        .waitFor();
      await reviewerPage
        .getByRole("button", { name: "Withdraw wrong-case scan" })
        .click();
      await reviewerPage
        .getByLabel("Wrong-case filing reason")
        .fill("Staff confirmed the scan was filed on the wrong case.");
      const withdrawal = reviewerPage.waitForResponse(
        (r) =>
          new URL(r.url()).pathname ===
          `/api/cases/${record.id}/mailroom-evidence/${wages}/withdraw`,
      );
      await reviewerPage
        .getByRole("button", { name: "Confirm withdrawal" })
        .click();
      assert.equal((await withdrawal).status(), 200);
      await reviewerPage
        .getByText("Scan withdrawn from this case", { exact: true })
        .waitFor();
      await reviewerPage
        .getByRole("button", { name: "Download the handed-off scan" })
        .waitFor({ state: "detached" });
      await page.goto(`${BASE_URL}/#/mailroom`);
      await page
        .getByRole("button", {
          name: "Mismatched payroll evidence",
          exact: true,
        })
        .click();
      await page
        .getByRole("heading", { name: "Correct a wrong-case filing" })
        .waitFor();
      await page
        .getByLabel("Correct case or review number")
        .fill(destination.review_no);
      await page
        .getByLabel(
          "I compared the original and exact handed-off pages with the destination case.",
        )
        .check();
      await page
        .getByLabel("Reassignment reason")
        .fill("Reviewed original pages and confirmed the destination case.");
      const corrected = await check<MailHandoff>(
        `/api/mailroom/work/${wages}/filing-reassignment`,
        () =>
          page.getByRole("button", { name: "Refile to verified case" }).click(),
      );
      assert.equal(corrected.caseId, destination.id);
      assert.notEqual(corrected.documentId, wages);
      await page
        .getByRole("button", { name: "Open this scan in Evidence Review" })
        .click();
      await page
        .getByText(
          "Refiled from verified mailroom pages. Review it as new evidence for this case.",
        )
        .waitFor();
      await reviewerPage.reload();
      await reviewerPage
        .getByText("Mailroom correction is complete.", { exact: false })
        .waitFor();
      assert.equal(
        await reviewerPage
          .getByText(destination.review_no, { exact: true })
          .count(),
        0,
      );
      await reviewerContext.close();
      assert.deepEqual(pageErrors, []);
      await page.goto(`${BASE_URL}/#/mailroom`);
      await page
        .getByRole("button", { name: "Receive scanned mail", exact: true })
        .click();
      const delivery = page.getByLabel("Delivery ID");
      const firstDeliveryId = await delivery.inputValue();
      await page
        .getByLabel("Sender or authorized source")
        .fill("Sample receiving desk");
      await page.getByLabel("Receiving site").fill("Main receiving office");
      await page
        .getByLabel("Document title")
        .fill("Single two-page submission");
      await page
        .getByLabel("Source receipt event time")
        .fill("2026-10-07T15:30");
      await page
        .getByLabel("Receipt evidence or reference")
        .fill("Receiving log entry 111");
      await page.getByLabel("Scan time").fill("2026-10-12T16:30");
      await page.getByLabel("Expected document pages").fill("2");
      await page.getByLabel("Scan PDF", { exact: true }).setInputFiles({
        name: "single.pdf",
        mimeType: "application/pdf",
        buffer: await mailPdf(611, 612),
      });
      const uploaded = await check<MailAcknowledgment>(
        "/api/mailroom/batches/",
        () =>
          page
            .getByRole("button", { name: "Receive scans", exact: true })
            .click(),
        "PUT",
      );
      assert.equal(uploaded.documents.length, 1);
      assert.equal(uploaded.documents[0].status, "accepted");
      await page.getByText("scan.pdf: accepted (2 pages)").waitFor();
      await page.getByRole("button", { name: "Start a new delivery" }).click();
      assert.notEqual(await delivery.inputValue(), firstDeliveryId);
      assert.equal(await page.getByLabel("Document title").inputValue(), "");
      await context.close();

      const adminContext = await browser.newContext();
      await attachApplication(adminContext, e.app);
      const adminCut = adminSession.cookie!.indexOf("=");
      await adminContext.addCookies([
        {
          name: adminSession.cookie!.slice(0, adminCut),
          value: adminSession.cookie!.slice(adminCut + 1),
          url: BASE_URL,
        },
      ]);
      const adminPage = await adminContext.newPage();
      await adminPage.goto(`${BASE_URL}/#/mailroom`);
      await adminPage
        .getByRole("heading", { name: "Mailroom queue settings" })
        .waitFor();
      await adminPage
        .getByText("Urgent screening destination: Not set → Priority team")
        .waitFor();
      await adminPage
        .getByLabel("Overdue escalation destination")
        .fill("Mail duty lead");
      await adminPage
        .getByLabel("Minutes to escalate urgent screening")
        .fill("15");
      await adminPage
        .getByLabel("Reason for the settings change")
        .fill("Cover the receiving desk during the day.");
      const saved = adminPage.waitForResponse(
        (r) =>
          new URL(r.url()).pathname === "/api/mailroom/settings" &&
          r.request().method() === "PUT",
      );
      await adminPage
        .getByRole("button", { name: "Save queue settings" })
        .click();
      assert.equal((await saved).status(), 200);
      await adminPage.getByText("Operational queue settings saved.").waitFor();
      await adminPage
        .getByText(/Overdue escalation destination: .* → Mail duty lead/)
        .waitFor();
      assert.equal(
        await adminPage
          .getByRole("heading", { name: "Staff worklist" })
          .count(),
        0,
      );
    } finally {
      await browser.close();
    }
  },
);
