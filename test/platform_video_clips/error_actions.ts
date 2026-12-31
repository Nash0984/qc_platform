// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Clip 5: the director sees the most common error, checks the dispute deadline on it and opens its corrective action plan.
 * @module platform_video_clips/error_actions
 * @remarks
 * Data handled: invented people and households from the recording fixture; narration text.
 * Access: test-only; acts through the application's own screens and permission checks.
 */
import type { ClipData } from "./scene.js";

export const errorActions: ClipData = {
  id: "05-error-actions",
  title: "A director acts on the errors",
  why: "Errors cost money, and disputes have deadlines. Watch a director act.",
  gain: "Priya knows the dispute deadline and who owns the fix.",
  person: "director",
  steps: [
    {
      title: "What goes wrong most often",
      detail: "Home shows that wages and salaries lead the errors.",
      before: async ({ page, reveal }) => {
        // Scroll past the trend chart, so the error list sits in the middle of the screen.
        await reveal(page.getByText("Draft", { exact: true }).first());
      },
      shows: (page) =>
        page
          .getByRole("figure")
          .filter({ hasText: "311 Wages and salaries" })
          .first(),
    },
    {
      title: "One finding is open to dispute",
      detail: "Review 262606 has a findings letter from the Regional Office.",
      before: async ({ menu }) => menu("disputes"),
      shows: (page) => page.getByRole("cell", { name: "262606" }),
    },
    {
      title: "The amount and the deadline",
      detail:
        "The agency found $84 overissued. The Regional Office found $126. The screen shows the days left to ask for arbitration.",
      before: async ({ page, click }) => {
        await click(page.getByRole("button", { name: "Open", exact: true }));
      },
      shows: (page) => page.getByText(/\$126 overissuance/).first(),
      during: async ({ page, look }) => {
        await look(page.getByText(/\$126 overissuance/).first());
        await page.waitForTimeout(5000);
        await look(
          page
            .getByRole("dialog")
            .getByText(/days left to request/i)
            .first(),
        );
      },
    },
    {
      title: "Fixing the cause",
      detail: "Priya opens Corrective actions.",
      before: async ({ page, menu }) => {
        await page.keyboard.press("Escape");
        await menu("corrective-actions");
      },
      shows: (page) =>
        page
          .getByRole("cell", {
            name: /Refresh wage-averaging verification checklist/,
          })
          .first(),
    },
    {
      title: "An owner and a due date",
      detail: "Marcus Bell owns the plan, and it is in progress.",
      shows: (page) => page.getByRole("row", { name: /Marcus Bell/ }),
    },
  ],
};
