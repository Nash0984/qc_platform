// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Clip 8: the QC director checks whether there are enough closed reviews to train a draft list.
 * @module platform_video_clips/training
 * @remarks
 * Data handled: invented people and households from the recording fixture; narration text.
 * Access: test-only; acts through the application's own screens and permission checks.
 */
import type { ClipData } from "./scene.js";

export const training: ClipData = {
  id: "08-training",
  title: "A director checks training",
  why: "Your agency can train a draft list from its own reviews. Watch Priya check.",
  gain: "Priya knows what training needs.",
  person: "director",
  steps: [
    {
      title: "Training",
      detail: "Priya opens Draft new flagging rules.",
      before: async ({ menu, page, click }) => {
        await menu("second-look");
        await click(
          page.getByRole("tab", { name: "Draft new flagging rules" }),
        );
      },
      shows: (page) =>
        page.getByRole("tab", { name: "Draft new flagging rules" }),
    },
    {
      title: "Can you train now?",
      detail: "The screen counts the closed reviews that can be used.",
      shows: (page) =>
        page
          .locator("section")
          .filter({
            has: page.getByRole("heading", { name: "Can you train now?" }),
          })
          .last(),
    },
    {
      title: "Your own reviews",
      detail: "Training uses only your agency's closed, random reviews.",
      shows: (page) =>
        page.getByText("Training uses only your agency’s closed", {
          exact: false,
        }),
    },
    {
      title: "Stays off",
      detail: "A new list stays off until a person approves it.",
      shows: (page) =>
        page.getByText("never turns on a new list", { exact: false }),
    },
  ],
};
