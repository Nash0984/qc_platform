// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Vite settings for the web app: the React and Tailwind CSS plugins, the @ import alias for the portal folder, the build output in ../public with the oldest browsers Tailwind CSS 4 supports as the build target, and the /api proxy to the local server.
 * @see https://tailwindcss.com/docs/compatibility (Chrome 111, Safari 16.4, Firefox 128; read 2026-10-31)
 * @module portal/vite.config
 * @remarks
 * Data handled: none.
 * Access: none - build configuration.
 */
import path from 'path';
import {existsSync} from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {defineConfig} from 'vite';
import {
  DEFAULT_DESIGN_SYSTEM,
  DESIGN_SYSTEMS,
} from '../shared/design_systems.js';

for (const {id} of DESIGN_SYSTEMS) {
  if (
    id !== DEFAULT_DESIGN_SYSTEM &&
    !existsSync(new URL(`./design-systems/${id}.css`, import.meta.url))
  ) {
    throw new Error(
      `Missing stylesheet for the installed design system "${id}"`,
    );
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss({optimize: false})],
  resolve: {
    alias: {'@': path.resolve(import.meta.dirname, '.')},
    dedupe: ['react', 'react-dom'],
  },
  // The oldest browsers Tailwind CSS 4 is built for. Vite's own default allows Firefox 114, which renders rings, shadows and colors wrongly.
  build: {
    outDir: '../public',
    emptyOutDir: true,
    target: ['chrome111', 'edge111', 'firefox128', 'safari16.4'],
  },
  server: {proxy: {'/api': 'http://localhost:3000'}},
});
