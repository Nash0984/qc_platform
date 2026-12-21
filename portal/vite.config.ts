// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Vite settings for the web app: React and Tailwind plugins, USWDS Sass package resolution, the @ import alias, installed theme validation, browser targets, build output and local API proxy.
 * @see https://tailwindcss.com/docs/compatibility (Chrome 111, Safari 16.4, Firefox 128; read 2026-10-31)
 * @module portal/vite.config
 * @remarks
 * Data handled: none.
 * Access: none - build configuration.
 */
import path from "path";
import { existsSync, readFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { DESIGN_SYSTEMS } from "../shared/design_systems.js";
import { themeContractProblem } from "../shared/theme_css.js";

// The build fails when an installed design has no theme file, or its theme file does not define every token in THEME_TOKENS.
for (const { id } of DESIGN_SYSTEMS) {
  const file = new URL(`./design-systems/${id}.css`, import.meta.url);
  if (!existsSync(file))
    throw new Error(
      `Missing stylesheet for the installed design system "${id}"`,
    );
  const problem = themeContractProblem(readFileSync(file, "utf8"), id);
  if (problem) throw new Error(problem);
}

export default defineConfig({
  plugins: [react(), tailwindcss({ optimize: false })],
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, ".") },
    dedupe: ["react", "react-dom"],
  },
  css: {
    preprocessorOptions: {
      scss: {
        loadPaths: [
          path.resolve(
            import.meta.dirname,
            "node_modules/@uswds/uswds/packages",
          ),
        ],
      },
    },
  },
  // The oldest browsers Tailwind CSS 4 is built for. Vite's own default allows Firefox 114, which renders rings, shadows and colors wrongly.
  build: {
    outDir: "../public",
    emptyOutDir: true,
    target: ["chrome111", "edge111", "firefox128", "safari16.4"],
  },
  // Where `pnpm dev` sends /api calls. The `dev` script in portal/package.json sets it; with none set, the dev server has no API to call.
  server: {
    proxy: process.env.QCP_API_ORIGIN
      ? { "/api": process.env.QCP_API_ORIGIN }
      : undefined,
  },
});
