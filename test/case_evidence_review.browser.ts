// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises manual and scan-assisted evidence on the signed-in case screen.
 * @module case_evidence_review.browser
 * @remarks
 * Data handled: fabricated wage records and cookies created by isolated test sign-ins.
 * Access: authenticated case review with isolated staff accounts.
 */
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { attachApplication } from "./browser_transport.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import {
  caseEvidenceFixture,
  payImage,
  proposeWageRule,
  type CaseReply,
  type EvidenceSheet,
  type UploadReply,
} from "./case_evidence_fixture.js";
import { apiEnv, BASE_URL, WEB_ROOT, type Jar } from "./support.js";

test(
  "staff carry forward unchanged wages, inspect a replacement and corrected contact, and re-confirm the monthly total",
  { timeout: 120_000 },
  async (t) => {
    const e = await apiEnv();
    const cleanup: { closeBrowser?: () => Promise<void> } = {};
    t.after(async () => {
      await cleanup.closeBrowser?.();
      await e.app.close();
      await e.db.close();
    });
    const scenario = await createCaseEligibilityScenario(e);
    const { caseId, path, okay, reviewer, supervisor } =
      await caseEvidenceFixture(e, scenario);
    const approval = await proposeWageRule(e, scenario);
    cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
      recursive: true,
    });
    const browser = await chromium.launch(pdfBrowserOptions());
    cleanup.closeBrowser = () => browser.close();
    const errors: string[] = [];
    async function staff(jar: Jar) {
      const ctx = await browser.newContext({
        viewport: { width: 390, height: 844 },
      });
      await attachApplication(ctx, e.app);
      const cut = jar.cookie!.indexOf("=");
      await ctx.addCookies([
        {
          name: jar.cookie!.slice(0, cut),
          value: jar.cookie!.slice(cut + 1),
          url: BASE_URL,
        },
      ]);
      const p = await ctx.newPage();
      p.on("pageerror", (error) => errors.push(error.message));
      await p.goto(`${BASE_URL}/#/case/${caseId}?tab=docs`);
      return p;
    }
    const verifier = await staff(supervisor);
    const worker = await staff(reviewer);
    await worker
      .getByText(/Unresolved: no supported, approved evidence requirement/)
      .waitFor();
    await approval();
    await worker.reload();
    await verifier.reload();
    const standard = verifier.getByRole("heading", {
      name: "Verify reported wages and salaries",
    });
    await standard.waitFor();
    await verifier
      .getByText(/FNA Handbook 310.*1021\.1.*Effective 2026-10-01/)
      .waitFor();
    const sourceRow = (n: number) =>
      verifier.getByRole("group", { name: `Source ${n}`, exact: true });
    const startRevision = verifier.getByRole("button", {
      name: "Start revised decision from latest evidence",
    });
    const documentReviewed = (row: number) =>
      sourceRow(row).getByRole("checkbox", {
        name: /I inspected the original or replacement document/,
      });
    const employerReviewed = (row: number) =>
      sourceRow(row).getByRole("checkbox", {
        name: /I reviewed this employer contact/,
      });
    const choose = async (label: string, value: string, row = 1) => {
      const select = sourceRow(row).getByRole("combobox", { name: label });
      await select.focus();
      await select.selectOption({ label: value });
    };
    const employer = async (
      row: number,
      name: string,
      frequency: string,
      reference: string,
      gross: string,
    ) => {
      const group = sourceRow(row);
      await choose("Evidence source", "Employer verification", row);
      await group.getByLabel("Employer name").fill(name);
      await choose("Pay frequency", frequency, row);
      await group.getByLabel("Employer verification reference").fill(reference);
      await group.getByLabel("Employer contact date").fill("2026-11-03");
      await choose("Amount shown by this source", "Gross monthly amount", row);
      await group.getByLabel("Source gross monthly amount ($)").fill(gross);
      await group.getByLabel("Source period start").fill("2026-10-01");
      await group.getByLabel("Source period end").fill("2026-10-31");
    };
    await employer(
      1,
      "Harbor Grocery",
      "Monthly",
      "Test payroll record 101",
      "660",
    );
    await verifier
      .getByLabel("Confirmed monthly gross earned income ($)")
      .fill("660");
    await verifier
      .getByLabel("Reason for the evidence decision")
      .fill("Verified amount and frequency from the employer payroll record.");
    await verifier
      .getByRole("button", { name: "Record evidence decision" })
      .click();
    await verifier
      .getByText("Decision recorded. The case calculation has not changed.")
      .waitFor();
    await worker.reload();
    await worker
      .getByRole("button", { name: "Review change to calculation" })
      .click();
    await worker.getByText(/Replace the current QC wage figure/).waitFor();
    await worker
      .getByRole("button", { name: "Apply confirmed figure" })
      .click();
    await worker.getByText(/Confirmed figure applied/).waitFor();
    assert.equal(
      (await okay<CaseReply>(reviewer, "GET", `/api/cases/${caseId}`)).variance
        ?.b.L[1],
      66000,
    );

    const png = payImage();
    await worker
      .getByRole("combobox", { name: "Kind of document" })
      .selectOption("PAYSTUB");
    await worker.getByLabel("Title", { exact: true }).fill("Case pay image");
    await worker.getByLabel("File", { exact: true }).setInputFiles({
      name: "case-pay.png",
      mimeType: "image/png",
      buffer: png,
    });
    await worker
      .getByRole("button", { name: "Upload the document", exact: true })
      .click();
    await worker.getByText("Document added", { exact: true }).waitFor();
    const uploadPath = `/api/cases/${caseId}/documents`;
    const previousPay = payImage([
      "Gross Pay: $238.00",
      "Pay Date: 10/03/2026",
    ]);
    const previous = await okay<UploadReply>(reviewer, "POST", uploadPath, {
      docType: "PAYSTUB",
      title: "Previous pay record",
      fileName: "previous.png",
      mediaType: "image/png",
      periodStart: "2026-09-13",
      periodEnd: "2026-09-26",
      contentBase64: previousPay.toString("base64"),
    });
    await verifier.reload();
    await standard.waitFor();
    await startRevision.click();
    await verifier
      .getByRole("button", { name: "Leave out of this revision" })
      .click();
    const add = verifier.getByRole("button", { name: "Add evidence source" });
    await add.click();
    await choose("Document reviewed", "Case pay image (version 1)");
    await verifier
      .getByRole("button", { name: "View original page 1" })
      .click();
    const image = verifier.getByRole("img", {
      name: "Original page 1, version 1 of Case pay image",
    });
    await image.waitFor();
    await verifier.waitForFunction(
      "document.querySelector('img[alt^=\"Original page 1\"]')?.naturalWidth > 0",
    );
    await verifier
      .getByRole("button", { name: "Suggest payment facts" })
      .click();
    await verifier
      .getByText(/Unconfirmed suggestion from page 1, version 1/)
      .waitFor();
    assert.equal(
      await verifier.getByLabel("Reviewed gross payment ($)").inputValue(),
      "240.00",
    );
    assert.equal(
      await verifier
        .getByLabel("Confirmed monthly gross earned income ($)")
        .inputValue(),
      "",
    );
    await verifier.getByLabel("Reviewed gross payment ($)").fill("242.00");
    await verifier.getByLabel("Reviewed pay date").fill("2026-10-17");
    await sourceRow(1).getByLabel("Employer name").fill("Harbor Grocery");
    await choose("Pay frequency", "Every two weeks");
    await sourceRow(1).getByLabel("Source period start").fill("2026-09-27");
    await sourceRow(1).getByLabel("Source period end").fill("2026-10-10");
    await documentReviewed(1).check();
    await add.click();
    await choose("Document reviewed", "Previous pay record (version 1)", 2);
    await sourceRow(2).getByLabel("Employer name").fill("Harbor Grocery");
    await choose("Pay frequency", "Every two weeks", 2);
    await choose(
      "Amount shown by this source",
      "Gross amount for one payment",
      2,
    );
    await sourceRow(2).getByLabel("Reviewed gross payment ($)").fill("238");
    await sourceRow(2).getByLabel("Reviewed pay date").fill("2026-10-03");
    await sourceRow(2)
      .getByRole("button", { name: "View original page 1" })
      .click();
    await documentReviewed(2).check();
    await add.click();
    await sourceRow(3).getByRole("button", { name: "Remove source 3" }).click();
    assert.equal(await sourceRow(3).count(), 0);
    await add.click();
    await employer(
      3,
      "Maple Studio",
      "Weekly",
      "Weekly payroll summary 41",
      "240",
    );
    await employerReviewed(3).check();
    await verifier
      .getByLabel("Confirmed monthly gross earned income ($)")
      .fill("720.00");
    await verifier
      .getByLabel("Reason for the evidence decision")
      .fill(
        "Corrected the scanned amount. The two grocery payments make up the verified October total for that employer; the studio confirmed its full October total separately.",
      );
    await verifier
      .getByRole("button", { name: "Record evidence decision" })
      .click();
    await verifier
      .getByText("Decision recorded. The case calculation has not changed.")
      .waitFor();
    await worker.reload();
    await worker
      .getByRole("button", { name: "Review change to calculation" })
      .click();
    await worker
      .getByRole("button", { name: "Apply confirmed figure" })
      .click();
    await worker.getByText(/Confirmed figure applied/).waitFor();
    await worker
      .getByText(/Evidence decisions and calculation history/)
      .click();
    await worker.getByText(/Reviewed payment: \$242.*2026-10-17/).waitFor();
    await worker
      .getByText(/Pay period: 2026-09-27 through 2026-10-10/)
      .waitFor();
    await worker.getByText("Maple Studio · Weekly").waitFor();
    await worker
      .getByText(/Source monthly amount: \$240.*2026-10-01/)
      .waitFor();
    await worker
      .getByText(/Calculation saved at case version/)
      .first()
      .click();
    await worker
      .getByText(/QC calculation: gross earned income \$720/)
      .waitFor();
    const review = await okay<EvidenceSheet>(reviewer, "GET", path);
    const recorded = review.reviews[0];
    assert.equal(recorded.sources.length, 3);
    const [scanned, prior, weekly] = recorded.sources;
    assert.equal(scanned.kind, "document");
    assert.equal(scanned.extraction?.suggestion.paidOn, "2026-10-16");
    assert.equal(scanned.observation?.unit, "cents/payment");
    assert.equal(scanned.observation.paidOn, "2026-10-17");
    assert.equal(prior.kind, "document");
    assert.equal(prior.documentId, previous.documentId);
    assert.equal(weekly.kind, "employer");
    for (const width of [390, 768, 1280]) {
      await worker.setViewportSize({ width, height: 900 });
      const overflow =
        await worker.evaluate<string>(`JSON.stringify([...document.querySelectorAll('main *')]
        .filter(el => { const box = el.getBoundingClientRect(); return box.width && box.right > innerWidth + 1 && !el.closest('.overflow-x-auto'); })
        .slice(0, 12).map(el => ({tag: el.tagName, class: el.getAttribute('class'), width: el.getBoundingClientRect().width})))`);
      assert.equal(
        await worker.evaluate(
          "document.documentElement.scrollWidth <= innerWidth + 1",
        ),
        true,
        `case sheet overflows at ${width}px: ${overflow}`,
      );
    }
    await okay(reviewer, "POST", uploadPath, {
      documentId: previous.documentId,
      mediaType: "image/png",
      fileName: "replacement.png",
      contentBase64: payImage([
        "Gross Pay: $258.00",
        "Pay Date: 10/03/2026",
      ]).toString("base64"),
    });
    await worker.reload();
    await worker.getByText(/Re-verification required: the evidence/).waitFor();
    await worker.goto(`${BASE_URL}/#/case/${caseId}?tab=comp`);
    await worker
      .getByRole("heading", { name: "Computation needs re-verification" })
      .waitFor();

    await verifier.reload();
    await startRevision.click();
    const carried = verifier.getByRole("region", {
      name: "Carried-forward evidence",
    });
    await carried.getByText("Case pay image · Version 1 · Page 1").waitFor();
    await carried.getByText(/Reviewed payment: \$242.*2026-10-17/).waitFor();
    const excluded = verifier.getByRole("region", {
      name: "Sources not carried forward",
    });
    await excluded.getByText("Previous pay record · Version 1").waitFor();
    await excluded.getByText(/Replaced by version 2/).waitFor();
    await excluded
      .getByText(/Maple Studio · Weekly payroll summary 41/)
      .waitFor();
    assert.equal(
      await carried.getByText(/Previous pay record|Maple Studio/).count(),
      0,
    );
    const monthly = verifier.getByLabel(
      "Confirmed monthly gross earned income ($)",
    );
    const reason = verifier.getByLabel("Reason for the evidence decision");
    assert.equal(await monthly.inputValue(), "");
    assert.equal(await reason.inputValue(), "");
    assert.equal(
      await sourceRow(1)
        .getByRole("combobox", { name: "Document reviewed" })
        .locator("option:checked")
        .textContent(),
      "Previous pay record (version 2)",
    );
    assert.equal(
      await sourceRow(1).getByLabel("Employer name").inputValue(),
      "",
    );
    assert.equal(await documentReviewed(1).isDisabled(), true);
    await sourceRow(1)
      .getByRole("button", { name: "View original page 1" })
      .click();
    await sourceRow(1)
      .getByRole("img", {
        name: "Original page 1, version 2 of Previous pay record",
      })
      .waitFor();
    await sourceRow(1).getByLabel("Employer name").fill("Harbor Grocery");
    await choose("Pay frequency", "Every two weeks");
    await choose("Amount shown by this source", "Gross amount for one payment");
    await sourceRow(1).getByLabel("Reviewed gross payment ($)").fill("258");
    await sourceRow(1).getByLabel("Reviewed pay date").fill("2026-10-03");
    await documentReviewed(1).check();
    await excluded
      .getByRole("button", { name: "Review corrected contact" })
      .click();
    assert.equal(
      await sourceRow(2)
        .getByLabel("Employer verification reference")
        .inputValue(),
      "",
    );
    await employer(
      2,
      "Maple Studio",
      "Weekly",
      "Corrected weekly payroll summary 42",
      "260",
    );
    await sourceRow(2).getByLabel("Employer contact date").fill("2026-11-06");
    await reason.fill(
      "The replacement shows $258 for the earlier grocery payment. The studio corrected its October total to $260.",
    );
    const recordButton = verifier.getByRole("button", {
      name: "Record evidence decision",
    });
    await monthly.fill("760");
    await recordButton.click();
    assert.equal(
      await employerReviewed(2).and(verifier.locator("input:invalid")).count(),
      1,
    );
    await employerReviewed(2).check();
    await monthly.clear();
    await recordButton.click();
    assert.equal(
      await monthly.and(verifier.locator("input:invalid")).count(),
      1,
    );
    assert.equal(
      (await okay<EvidenceSheet>(reviewer, "GET", path)).reviews[0].id,
      recorded.id,
    );
    await monthly.fill("760");
    await recordButton.click();
    await verifier
      .getByText("Decision recorded. The case calculation has not changed.")
      .waitFor();

    const updated = await okay<EvidenceSheet>(reviewer, "GET", path);
    const [revision, original] = updated.reviews;
    assert.equal(original.id, recorded.id);
    assert.deepEqual(original.sources, recorded.sources);
    assert.equal(revision.fact?.amountCents, 76000);
    assert.equal(revision.sources.length, 3);
    const [carriedSource, replacementSource, correctedContact] =
      revision.sources;
    assert.deepEqual(carriedSource, {
      ...scanned,
      carriedFrom: { reviewId: recorded.id, sourceIndex: 0 },
    });
    assert.equal(replacementSource.kind, "document");
    assert.equal(replacementSource.version, 2);
    assert.equal(replacementSource.carriedFrom, undefined);
    assert.equal(replacementSource.observation?.unit, "cents/payment");
    assert.equal(replacementSource.observation.grossPayCents, 25800);
    assert.equal(correctedContact.kind, "employer");
    assert.equal(
      correctedContact.reference,
      "Corrected weekly payroll summary 42",
    );
    assert.equal(correctedContact.observedOn, "2026-11-06");
    assert.equal(correctedContact.carriedFrom, undefined);
    await worker.goto(`${BASE_URL}/#/case/${caseId}?tab=docs`);
    await worker
      .getByRole("button", { name: "Review change to calculation" })
      .click();
    await worker
      .getByText(/Replace the current QC wage figure of \$720 with \$760/)
      .waitFor();
    await worker
      .getByRole("button", { name: "Apply confirmed figure" })
      .click();
    await worker.getByText(/Confirmed figure applied/).waitFor();
    const applied = await okay<CaseReply>(
      reviewer,
      "GET",
      `/api/cases/${caseId}`,
    );
    assert.equal(applied.data.wageEvidenceReviewId, revision.id);
    assert.equal(applied.variance?.b.L[1], 76000);
    assert.deepEqual(errors, []);
  },
);
