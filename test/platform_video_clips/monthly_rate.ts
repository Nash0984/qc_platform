// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Clip 4: the director enters November's active case count and reads the jurisdiction's own payment error rate.
 * @module platform_video_clips/monthly_rate
 * @remarks
 * Data handled: invented people and households from the recording fixture; narration text.
 * Access: test-only; acts through the application's own screens and permission checks.
 */
import { NOVEMBER_CASES } from "../platform_video_fixture.js";
import type { ClipData } from "./scene.js";

/** The rate the fixture's reviews give once November's count is saved. */
const RATE = "8.08";

export const monthlyRate: ClipData = {
  id: "04-monthly-rate",
  title: "A director gets the month's rate",
  why: "The payment error rate can raise costs in a later year. Watch Priya check it.",
  gain: "Priya has an estimated rate and can see what it could cost in 2030.",
  person: "director",
  steps: [
    {
      title: "Priya directs quality control",
      detail: "Priya wants this year's payment error rate.",
      shows: (page) =>
        page.getByRole("button", { name: "Open payment error rate" }),
    },
    {
      title: "One number is missing",
      detail:
        "November 2026 has finished reviews and no count of active cases.",
      before: async ({ menu }) => menu("payment-error-rate"),
      shows: (page) => page.getByText(/November 2026 has finished reviews/),
    },
    {
      title: "Priya enters November's count",
      detail: "The count tells the system how much each review stands for.",
      shows: (page) => page.getByRole("button", { name: "Save the count" }),
      during: async ({ page, type, click }) => {
        await type(
          page.getByLabel(/Active cases that month/),
          String(NOVEMBER_CASES),
        );
        await click(page.getByRole("button", { name: "Save the count" }));
        await page
          .getByText("No rate yet")
          .first()
          .waitFor({ state: "hidden" });
      },
    },
    {
      title: "The payment error rate",
      detail: "Over and under payments are added together.",
      before: async ({ page, reveal }) => {
        await reveal(page.getByText(/own rate/i).first());
      },
      shows: (page) => page.getByText(/own rate/i).first(),
      during: async ({ page, look }) => {
        await look(page.getByText(`${RATE}%`).first());
      },
    },
    {
      title: "This is an estimate",
      detail: "The Food and Nutrition Administration sets the official rate.",
      before: async ({ page, reveal }) => {
        await reveal(
          page.getByText("Not the official rate", { exact: true }).first(),
        );
      },
      shows: (page) =>
        page.getByText("Not the official rate", { exact: true }).first(),
    },
    {
      title: "Cost-share tier",
      detail: "Sharing of benefit costs is not in force for fiscal year 2027.",
      before: async ({ page, reveal }) => {
        await reveal(page.getByText(/^Not in force for fiscal year/));
      },
      shows: (page) => page.getByText(/^Not in force for fiscal year/),
    },
    {
      title: "A look at 2030",
      detail: `Fiscal year 2030 uses the fiscal year 2027 rate. Priya tries ${RATE}%, the rate so far, with example costs.`,
      shows: (page) =>
        page.getByRole("table", { name: "What-if scenarios to work out" }),
      during: async ({ page, type, click }) => {
        await type(page.getByLabel("Error rate in percent, scenario 1"), RATE);
        await type(
          page.getByLabel("Benefit costs in dollars, scenario 1"),
          "96000000",
        );
        await type(
          page.getByLabel("Administrative costs in dollars, scenario 1"),
          "9000000",
        );
        await click(page.getByRole("button", { name: "Remove scenario 2" }));
        await click(page.getByRole("button", { name: "Work it out" }));
        await page.getByRole("table", { name: "What-if results" }).waitFor();
      },
    },
    {
      title: "What the law would charge",
      detail:
        "A 2027 rate from 8% to less than 10% means a 10% share of 2030 benefit costs.",
      before: async ({ page, reveal }) => {
        await reveal(page.getByRole("table", { name: "What-if results" }));
      },
      shows: (page) => page.getByRole("table", { name: "What-if results" }),
    },
  ],
};
