// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The code style rules for every TypeScript and JavaScript file: Google's gts rules, unchanged, run by ESLint with Prettier, for the server, tests, scripts and web app.
 * @module code_style_guide
 * @remarks
 * Data handled: none; it reads code files only.
 * Access: run by a developer or the commit hook through npm run lint and npm run format; no credentials.
 * Departures from gts, each needed by this repo and nothing else: the type information comes from the project service instead of one tsconfig.json, because the web app and scripts have their own compiler files; the ignore list adds this repo's generated and data folders.
 */
import gts from 'gts';
import {defineConfig} from 'eslint/config';

export default defineConfig([
  {
    ignores: [
      'build/',
      '**/node_modules/',
      'template/',
      'test/fixtures/',
      'public/',
      'web/public/',
      'web/dist/',
      'data/',
      'test/data/',
      'research/',
      'config/sources/raw/',
      'config/screening/giannella-snap-qc/',
      'coverage/',
    ],
  },
  ...gts,
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parserOptions: {
        project: null,
        projectService: {allowDefaultProject: ['scripts/*.ts']},
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
]);
