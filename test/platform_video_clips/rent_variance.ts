// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Clip 1: a QC reviewer finds that the rent receipt differs from the budgeted rent, and sends the review to the supervisor.
 * @module platform_video_clips/rent_variance
 * @remarks
 * Data handled: invented people and households from the recording fixture; narration text.
 * Access: test-only; acts through the application's own screens and permission checks.
 */
import {
  BUDGETED_RENT,
  NARRATIVE,
  RECEIPT_RENT,
  emailOf,
} from "../platform_video_fixture.js";
import type { ClipData } from "./scene.js";

const usd = (dollars: number) => `$${dollars.toLocaleString("en-US")}`;

export const rentVariance: ClipData = {
  id: "01-rent-variance",
  title: "A reviewer finds a rent variance",
  why: "A wrong rent figure can hide in a case. Watch Dana find it and record it.",
  gain: "The $200 rent difference is on record, and a supervisor checks it next.",
  person: "reviewer",
  fromSignIn: true,
  // The reviewer has already confirmed every figure except rent.
  prepare: async (fx) => {
    const g = await fx.e.svc.get(fx.reviewer, fx.d);
    await fx.e.svc.update(
      fx.reviewer,
      fx.d,
      { sqCopied: (g.data.sqCopied ?? []).filter((k) => k === "rent") },
      g.summary.version,
    );
  },
  steps: [
    {
      title: "Meet Dana, a QC reviewer",
      detail:
        "Dana signs in with a password and a passkey to start the day's reviews.",
      shows: (page) =>
        page.getByRole("button", { name: "Sign in", exact: true }),
      during: async ({ page, click, type, password }) => {
        await type(
          page.getByLabel("Email", { exact: true }),
          emailOf("reviewer"),
        );
        await type(page.getByLabel("Password", { exact: true }), password);
        await click(page.getByRole("button", { name: "Sign in", exact: true }));
        await click(
          page.getByRole("button", {
            name: /^Use a (passkey or security key|security key or passkey)$/,
          }),
        );
        await page
          .getByRole("navigation", { name: "Main", exact: true })
          .waitFor();
      },
    },
    {
      title: "Today's work is on My tasks",
      detail: "Practice Household D is waiting. Dana opens that review.",
      before: async ({ menu }) => menu("my-tasks"),
      shows: (page) =>
        page
          .locator("article > header")
          .filter({ hasText: "Practice Household D" }),
    },
    {
      title: "The budgeted rent",
      detail: `The agency budgeted ${usd(BUDGETED_RENT)} for rent. Dana checks that against the rent receipt.`,
      before: async ({ page, fx, click }) => {
        await click(page.locator(`main a[href*="#/case/${fx.d}"]`).first());
        await click(page.getByRole("tab", { name: /^Documents and income/ }));
      },
      shows: (page) =>
        page
          .getByText("Rent receipt, October 2026")
          .filter({ visible: true })
          .first(),
      during: async ({ page, click, look }) => {
        await look(
          page
            .getByText("Rent receipt, October 2026")
            .filter({ visible: true })
            .first(),
        );
        await page.waitForTimeout(3000);
        await click(page.getByRole("tab", { name: /^Computation/ }));
        await look(page.getByRole("row", { name: /Rent/ }));
      },
    },
    {
      title: "Dana enters the verified rent",
      detail: `${usd(RECEIPT_RENT)} goes in as the QC figure, from the receipt.`,
      shows: (page) =>
        page.getByRole("spinbutton", { name: "Rent / mortgage" }),
      during: async ({ page, type }) => {
        await type(
          page.getByRole("spinbutton", { name: "Rent / mortgage" }),
          String(RECEIPT_RENT),
        );
        await page.keyboard.press("Tab");
      },
    },
    {
      title: "The allotment stays at $509",
      detail:
        "The shelter deduction is at its $769 limit. The benefit does not change, and the variance is still recorded.",
      shows: (page) => page.getByText("−$769").first(),
      during: async ({ page, look }) => {
        await look(page.getByText("−$769").first());
        await page.waitForTimeout(3500);
        await look(
          page
            .getByRole("heading", { name: "What that does to the allotment" })
            .locator("xpath=../.."),
        );
      },
    },
    {
      title: "Dana accepts the computation",
      detail: "Then Dana records the review as complete.",
      shows: (page) =>
        page.getByText("I have reviewed this computation and accept it"),
      during: async ({ page, click }) => {
        await click(
          page.getByText("I have reviewed this computation and accept it"),
        );
        await page.getByLabel(/Disposition/).selectOption({ index: 1 });
      },
    },
    {
      title: "Dana files the rent receipt",
      detail: "The receipt is on the case, so shelter verification is filed.",
      before: async ({ page, click, reveal }) => {
        await click(page.getByRole("tab", { name: /^Field investigation/ }));
        await reveal(
          page.getByRole("table", {
            name: "Verification documents by element number",
          }),
        );
      },
      shows: (page) =>
        page.getByRole("combobox", { name: "Shelter verification" }),
      during: async ({ page }) => {
        await page
          .getByRole("combobox", { name: "Shelter verification" })
          .selectOption("Filed");
      },
    },
    {
      title: "Dana writes what was found",
      detail: "The narrative says what was checked and what differs.",
      before: async ({ page, click }) => {
        await click(page.getByRole("tab", { name: "Narrative" }));
      },
      shows: (page) =>
        page.getByRole("textbox", { name: /Case narrative/ }).first(),
      during: async ({ page, type }) => {
        await type(
          page.getByRole("textbox", { name: /Case narrative/ }).first(),
          NARRATIVE,
        );
        await page.keyboard.press("Tab");
      },
    },
    {
      title: "Dana finishes the determination",
      detail: "The review moves to reporting.",
      shows: (page) =>
        page.getByRole("button", { name: "Complete determination" }),
      during: async ({ page, click }) => {
        await click(
          page.getByRole("button", { name: "Complete determination" }),
        );
        await page
          .getByRole("button", { name: "Send to supervisory review" })
          .waitFor();
      },
    },
    {
      title: "Dana sends the review",
      detail: "A supervisor now checks the work.",
      shows: (page) =>
        page.getByRole("button", { name: "Send to supervisory review" }),
      during: async ({ page, click }) => {
        await click(
          page.getByRole("button", { name: "Send to supervisory review" }),
        );
        await page.getByText("Waiting for a supervisor").first().waitFor();
      },
    },
    {
      title: "Sent to supervisory review",
      detail: "Dana's part is done. The review is waiting for the supervisor.",
      shows: (page) => page.getByText("Waiting for a supervisor").first(),
    },
  ],
};
