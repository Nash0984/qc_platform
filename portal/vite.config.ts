// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Vite settings for the web app: the React plugin, the @ import alias for src/, the build output in ../public, and the /api proxy to the local server.
 * @module portal/vite.config
 * @remarks
 * Data handled: none.
 * Access: none - build configuration.
 */
import path from 'path';
import react from '@vitejs/plugin-react';
import {defineConfig} from 'vite';

export default defineConfig({
  plugins: [react()],
  resolve: {alias: {'@': path.resolve(import.meta.dirname, './src')}},
  build: {outDir: '../public', emptyOutDir: true},
  server: {proxy: {'/api': 'http://localhost:3000'}},
});
