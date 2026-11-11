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
