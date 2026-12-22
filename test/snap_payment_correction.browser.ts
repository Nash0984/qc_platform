// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies signed-in staff can reconcile a supplemental payment or a posted SNAP recovery.
 * @module snap_payment_correction.browser
 * @remarks Data handled: generated test-case data, sessions and payment references only.
 * Access: actual policy staff and director fixture sign-ins with step-up where required.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { chromium } from "playwright-core";
import { apiEnv, agencyDay, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import {
  clearedSnapPaymentCase,
  overpaymentScenario,
  reviewNo as underpaymentReviewNo,
  sampleMonth,
} from "./snap_payment_case_fixture.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";

for (const recovery of [undefined, overpaymentScenario]) {
  test(
    recovery
      ? "staff can verify a posted SNAP recovery but not an unverified or mismatched record"
      : "staff can confirm a SNAP supplemental payment from the corrective action screen",
    { timeout: 90_000 },
    async () => {
      const env = await apiEnv();
      const { caseId, author, dir, okay, release } =
        await clearedSnapPaymentCase(env, recovery);
      const reviewNo = recovery?.reviewNo ?? underpaymentReviewNo;
      await release();
      cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
        recursive: true,
      });
      const browser = await chromium.launch(pdfBrowserOptions());
      try {
        const context = await browser.newContext({
          viewport: { width: 390, height: 844 },
        });
        await attachApplication(context, env.app);
        const cut = author.cookie!.indexOf("=");
        await context.addCookies([
          {
            name: author.cookie!.slice(0, cut),
            value: author.cookie!.slice(cut + 1),
            url: BASE_URL,
          },
        ]);
        const page = await context.newPage();
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        await page.goto(`${BASE_URL}/#/corrective-actions`);
        await page
          .getByRole("button", { name: "New plan", exact: true })
          .click();
        const title = recovery
          ? "Verify the posted offset"
          : "Reconcile the SNAP test-fixture payment";
        await page.getByLabel("Title", { exact: true }).fill(title);
        await page
          .getByRole("checkbox", {
            name: "Verify a SNAP payment correction or recovery",
          })
          .check();
        await page.getByLabel("Review number", { exact: false }).fill(reviewNo);
        await page
          .getByLabel("Owner", { exact: false })
          .fill("Test-fixture plan owner");
        await page.getByLabel("Due date", { exact: false }).fill(agencyDay(5));
        const created = page.waitForResponse(
          (r) =>
            new URL(r.url()).pathname === "/api/corrective-actions" &&
            r.request().method() === "POST",
        );
        await page.getByRole("button", { name: "Add plan" }).click();
        const createResponse = await created;
        assert.equal(createResponse.status(), 200, await createResponse.text());
        const { id } = (await createResponse.json()) as { id: string };
        const move = `/api/corrective-actions/${id}/move`;
        await okay(author, "POST", move, { to: "submitted" });
        await okay(dir, "POST", move, { to: "approved" });
        await okay(author, "POST", move, { to: "in_progress" });

        await page.reload();
        const row = page.getByRole("row").filter({ hasText: title });
        assert.equal(
          await row
            .getByRole("link", { name: `Review ${reviewNo}` })
            .getAttribute("href"),
          `#/case/${caseId}`,
        );
        await row
          .getByRole("button", {
            name: recovery ? /Verify recovery/ : /Verify payment/,
          })
          .click();
        const dialog = page.getByRole("dialog");
        const original = recovery ? "398" : "198";
        await dialog
          .getByText(`Original agency authorization: $${original}`)
          .waitFor();
        await dialog.getByText("Expected QC amount: $298").waitFor();
        await dialog.getByText(/FNS-380-1.*Item 10/).waitFor();
        await dialog.getByLabel("Original payment ($)").fill(`${original}.00`);
        const adjustment = dialog.getByLabel(
          recovery ? "Amount recovered ($)" : "Supplemental payment ($)",
        );
        await adjustment.fill("99.99");
        await dialog
          .getByLabel(
            recovery
              ? "Posted recovery record reference"
              : "Agency payment record reference",
          )
          .fill(recovery ? "POSTED-OFFSET-9991" : "FIX-ISSUANCE-9990");
        const confirm = dialog.getByRole("button", {
          name: recovery
            ? "Confirm recovery and close"
            : "Confirm payment and close",
        });
        const confirmed = row.getByText(
          recovery
            ? "Agency recovery verified for sampled month"
            : "Payment correction confirmed",
          { exact: true },
        );
        if (recovery) {
          await dialog.getByLabel("Recovery method").selectOption("offset");
          await dialog
            .getByLabel("Case number on agency record")
            .fill(recovery.caseNumber);
          await dialog
            .getByLabel("Benefit month the recovery applies to")
            .fill(sampleMonth);
          await dialog.getByLabel("Agency claim reference").fill("CLAIM-9991");
          await confirm.click();
          await dialog
            .getByText("Confirm that the recovery was posted", { exact: true })
            .last()
            .waitFor();
          assert.equal(await confirmed.count(), 0);
          await dialog
            .getByRole("checkbox", {
              name: "I verified that the agency posted this recovery",
            })
            .check();
        }
        await confirm.click();
        await dialog
          .getByRole("alert")
          .filter({
            hasText: recovery
              ? "does not match the frozen QC overissuance"
              : "do not add up",
          })
          .waitFor();
        assert.equal(await confirmed.count(), 0);
        await adjustment.fill("100.00");
        await confirm.click();
        await confirmed.waitFor();
        await page.reload();
        await row.getByRole("button", { name: /History/ }).click();
        if (recovery) {
          await dialog.getByText("Posted benefit offset: $100").waitFor();
          await dialog.getByText("Agency claim: CLAIM-9991").waitFor();
          await dialog
            .getByText("Posted recovery record: POSTED-OFFSET-9991")
            .waitFor();
        } else {
          await dialog.getByText("Confirmed total: $298").waitFor();
          await dialog
            .getByText("Agency payment record: FIX-ISSUANCE-9990")
            .waitFor();
        }
        await dialog.getByText(/from in progress/).waitFor();
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    },
  );
}
