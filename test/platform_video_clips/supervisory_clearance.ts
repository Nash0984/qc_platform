// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Clip 3: a QC supervisor checks the reviewer's rent finding and clears the review.
 * @module platform_video_clips/supervisory_clearance
 * @remarks
 * Data handled: invented people and households from the recording fixture; narration text.
 * Access: test-only; acts through the application's own screens and permission checks.
 */
import { NARRATIVE, RECEIPT_RENT } from "../platform_video_fixture.js";
import type { ClipData } from "./scene.js";

export const supervisoryClearance: ClipData = {
  id: "03-supervisory-clearance",
  title: "A supervisor clears the review",
  why: "A second person checks the review. Watch Marcus check one.",
  gain: "The rent finding is checked, and the review is cleared.",
  person: "supervisor",
  // Where clip 1 ends: the reviewer has sent Household D.
  prepare: async (fx) => {
    const { svc } = fx.e;
    let g = await svc.get(fx.reviewer, fx.d);
    await svc.update(
      fx.reviewer,
      fx.d,
      {
        sq: { ...g.data.sq, rent: RECEIPT_RENT * 100 },
        sqCopied: [],
        compReviewed: true,
        disposition: "1",
        narrE: NARRATIVE,
      },
      g.summary.version,
    );
    for (let i = 0; i < 2; i++) {
      g = await svc.get(fx.reviewer, fx.d);
      await svc.advance(fx.reviewer, fx.d, g.summary.version);
    }
  },
  steps: [
    {
      title: "Marcus supervises the reviewers",
      detail: "One review is waiting for Marcus to check.",
      shows: (page) =>
        page.getByText("1 case is waiting for supervisory review").first(),
    },
    {
      title: "Supervisory review",
      detail: "Marcus opens Dana's review for Practice Household D.",
      before: async ({ menu }) => menu("review"),
      shows: (page) =>
        page
          .getByRole("button", { name: "Review case" })
          .or(page.getByRole("link", { name: "Review case" })),
      during: async ({ page, click }) => {
        await click(
          page
            .getByRole("button", { name: "Review case" })
            .or(page.getByRole("link", { name: "Review case" })),
        );
        await page.getByRole("tab", { name: /^Computation/ }).waitFor();
      },
    },
    {
      title: "The rent, side by side",
      detail: "The agency used $1,350. Dana verified $1,150.",
      before: async ({ page, click, reveal }) => {
        await click(page.getByRole("tab", { name: /^Computation/ }));
        await reveal(page.getByRole("row", { name: /Rent/ }));
      },
      shows: (page) => page.getByRole("row", { name: /Rent/ }),
    },
    {
      title: "Dana's narrative",
      detail: "Marcus reads what Dana checked and found.",
      before: async ({ page, click }) => {
        await click(page.getByRole("tab", { name: "Narrative" }));
      },
      shows: (page) => page.getByText(NARRATIVE).first(),
    },
    {
      title: "Marcus clears the case",
      detail: "The finding is sound, so Marcus clears the case.",
      shows: (page) => page.getByRole("button", { name: "Clear the case" }),
      during: async ({ page, click }) => {
        await click(page.getByRole("button", { name: "Clear the case" }));
        await page.getByText("Case cleared").first().waitFor();
      },
    },
    {
      title: "Cleared",
      detail: "The review is ready for the Federal upload file.",
      before: async ({ page, fx }) => {
        await page.goto(`${new URL(page.url()).origin}/#/case/${fx.d}`);
        // The queue stays drawn until the case page arrives, so wait for it.
        await page.getByRole("tab", { name: /^Computation/ }).waitFor();
      },
      shows: (page) =>
        page
          .getByText("6 of 7")
          .or(page.getByText("Cleared", { exact: true }))
          .first(),
    },
  ],
};
