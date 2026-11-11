// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Builds the separate written-report preview, not the product application.
 * @module research/competitive_report_vite.config
 * @remarks
 * Data handled: static report files only; no household records or credentials.
 * Access: local build files only; no application sessions or databases.
 */
import { resolve } from "node:path";

const workspace = process.cwd();
const portalModules = resolve(workspace, "portal/node_modules");

export default {
  root: resolve(workspace, "research"),
  base: "./",
  resolve: {
    alias: [
      { find: /^react$/, replacement: resolve(portalModules, "react/index.js") },
      { find: /^react\/jsx-runtime$/, replacement: resolve(portalModules, "react/jsx-runtime.js") },
      { find: /^react-dom\/client$/, replacement: resolve(portalModules, "react-dom/client.js") },
    ],
  },
  build: {
    outDir: resolve(workspace, "generated-artifacts/reports/site"),
    emptyOutDir: true,
    cssCodeSplit: false,
    rollupOptions: { input: resolve(workspace, "research/competitive_report_preview.html") },
  },
};
