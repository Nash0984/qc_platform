// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Clip 2: a QC reviewer looks up the excess shelter deduction in the policy reader.
 * @module platform_video_clips/rule_check
 * @remarks
 * Data handled: invented people and households from the recording fixture; narration text.
 * Access: test-only; acts through the application's own screens and permission checks.
 */
import type { Page } from "playwright-core";
import type { ClipData } from "./scene.js";

/** The count of linked rules under section 273.9's text. */
const linkedRules = (page: Page) =>
  page
    .locator(".pm-section-source-text")
    .filter({ hasText: "(ii) Excess shelter deduction" })
    .locator("xpath=..")
    .getByText(/^\d+ linked rules?$/)
    .first();

export const ruleCheck: ClipData = {
  id: "02-rule-check",
  title: "A reviewer checks the rule",
  why: "A reviewer has to apply the right rule. Watch Dana find it without leaving the system.",
  gain: "Dana found the shelter rule and the rules linked to it.",
  person: "reviewer",
  steps: [
    {
      title: "Dana has a question about shelter costs",
      detail: "The answer is in the federal rules, inside the system.",
      before: async ({ menu }) => menu("manual"),
      shows: (page) =>
        page
          .getByRole("heading", { name: "Living policy manual" })
          .locator("xpath=.."),
    },
    {
      title: "The living policy manual",
      detail: "Dana opens the policy reader.",
      shows: (page) => page.getByRole("button", { name: "Open policy reader" }),
      during: async ({ page, click }) => {
        await click(page.getByRole("button", { name: "Open policy reader" }));
        await page.getByPlaceholder("Search sections and rules").waitFor();
      },
    },
    {
      title: "Search for shelter",
      detail: "The search finds each section that mentions shelter.",
      shows: (page) => page.getByPlaceholder("Search sections and rules"),
      during: async ({ page, type }) => {
        await type(
          page.getByPlaceholder("Search sections and rules"),
          "shelter",
        );
      },
    },
    {
      title: "Income and deductions, 7 CFR 273.9",
      detail:
        "Paragraph (d)(6)(ii) gives the shelter rule. This year's dollar limit is published separately.",
      before: async ({ page, click, find }) => {
        await click(page.getByRole("button", { name: /^273\.9\b/ }).first());
        await find(".pm-section-source-text", "(ii) Excess shelter deduction");
      },
    },
    {
      title: "Rules linked to this section",
      detail: "Each linked rule shows how the text is applied to a case.",
      before: async ({ page, reveal }) => {
        await reveal(linkedRules(page));
      },
      shows: (page) => linkedRules(page),
    },
  ],
};
