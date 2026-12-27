// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Clip 6: the agency administrator gives a new hire the QC reviewer role and sees the change listed.
 * @module platform_video_clips/reviewer_access
 * @remarks
 * Data handled: invented people and households from the recording fixture; narration text.
 * Access: test-only; acts through the application's own screens and permission checks.
 */
import { STAFF } from "../platform_video_fixture.js";
import type { ClipData } from "./scene.js";

const hire = STAFF.hire.name;

export const reviewerAccess: ClipData = {
  id: "06-reviewer-access",
  title: "An administrator gives a new reviewer access",
  why: "A new reviewer needs access on day one. Watch Elena give it.",
  gain: "Jordan has the right access, and the change is on record.",
  person: "admin",
  registered: ["reviewer", "supervisor", "director", "policy"],
  steps: [
    {
      title: "Elena runs the accounts",
      detail: "A new reviewer starts today and needs access.",
      before: async ({ menu }) => menu("accounts"),
      shows: (page) => page.getByLabel(/Find an account/),
    },
    {
      title: "Find the new hire",
      detail: "Jordan Avery has an account and no role yet.",
      before: async ({ page, type }) => {
        await type(page.getByLabel(/Find an account/), "Jordan");
      },
      shows: (page) =>
        page.getByRole("button", { name: `Change role or grade for ${hire}` }),
    },
    {
      title: "Choose the QC reviewer role",
      detail: "The role decides what Jordan can see and do.",
      shows: (page) =>
        page.getByRole("button", { name: `Change role or grade for ${hire}` }),
      during: async ({ page, click }) => {
        await click(
          page.getByRole("button", {
            name: `Change role or grade for ${hire}`,
          }),
        );
        await page
          .getByRole("dialog")
          .locator("select")
          .first()
          .selectOption("qc_reviewer");
      },
    },
    {
      title: "Save the change",
      detail: "Jordan now has the access a QC reviewer needs.",
      shows: (page) => page.getByRole("dialog"),
      during: async ({ page, click }) => {
        const dialog = page.getByRole("dialog");
        await click(dialog.getByRole("button", { name: /Save|Change/ }));
        await dialog.waitFor({ state: "hidden" });
      },
    },
    {
      title: "The change is recorded",
      detail: "Role changes shows what changed, when, and who did it.",
      before: async ({ page, reveal }) => {
        await reveal(page.getByRole("table", { name: "Role changes" }));
      },
      shows: (page) => page.getByRole("table", { name: "Role changes" }),
    },
  ],
};
