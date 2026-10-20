// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The code style rules for every TypeScript and JavaScript file: Google's gts rules, unchanged, run by ESLint with Prettier, for the server, tests, scripts and web app.
 * @module code_style_guide
 * @remarks
 * Data handled: none; it reads code files only.
 * Access: run by a developer or the commit hook through npm run lint and npm run format; no credentials.
 * Departures from gts, each needed by this repo and nothing else: the type information comes from the project service instead of one tsconfig.json, because the web app and scripts have their own compiler files; the ignore list adds this repo's generated and data folders; no-floating-promises accepts the node:test calls (test, it, describe and the hooks), because the test runner collects their promises; no-explicit-any is a warning until stages 2 and 3 of the gts adoption remove the last uses of any, and then goes back to an error. no-unused-vars ignores names that start with an underscore, the typescript-eslint option for a place that must exist but is not read, such as the first parameters of a callback.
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
      'portal/public/',
      'portal/dist/',
      'data/',
      'test/data/',
      'research/',
      'settings/sources/raw/',
      'settings/screening/giannella-snap-qc/',
      'coverage/',
    ],
  },
  ...gts,
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parserOptions: {
        project: null,
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': [
        'error',
        {
          allowForKnownSafeCalls: [
            {
              from: 'package',
              package: 'node:test',
              name: [
                'test',
                'it',
                'describe',
                'suite',
                'before',
                'after',
                'beforeEach',
                'afterEach',
              ],
            },
          ],
        },
      ],
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
        },
      ],
    },
  },
]);
