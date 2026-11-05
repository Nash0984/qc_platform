// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-FileCopyrightText: 2019 Google LLC
// SPDX-License-Identifier: LicenseRef-Proprietary AND Apache-2.0

/**
 * @file The code style rules for every TypeScript and JavaScript file: Google's gts rules, unchanged, run by ESLint with Prettier, for the server, tests, scripts and web app. The web app's .tsx files also run React's hooks rules (eslint-plugin-react-hooks) and the accessibility rules of eslint-plugin-jsx-a11y-x, the ESLint 10 fork of eslint-plugin-jsx-a11y. The gts rules are copied from gts 7.0.0 (build/src/index.js, Apache-2.0, Google LLC), because gts 7.0.0 declares ESLint 9, which reached end of life on 2026-08-06, and its ESLint 10 update (google/gts PR #959) is not released. Go back to `import gts from 'gts'` once a gts release supports ESLint 10.
 * @module eslint.config
 * @see https://github.com/google/gts (7.0.0); https://react.dev/reference/rules/rules-of-hooks; https://github.com/es-tooling/eslint-plugin-jsx-a11y-x (0.2.0); https://github.com/jsx-eslint/eslint-plugin-jsx-a11y/issues/1075; https://eslint.org/version-support/ (read 2026-10-31)
 * @remarks
 * Data handled: none; it reads code files only.
 * Access: run by a developer or the commit hook through npm run lint and npm run format; no credentials.
 * Departures from gts, each needed by this repo and nothing else: the file has ESLint's default name, eslint.config.js, and is an ES module, so it is left out of the CommonJS block gts gives that name; the type information comes from the project service instead of one tsconfig.json, because the web app and scripts have their own compiler files; the ignore list adds this repo's generated and data folders; no-floating-promises accepts the node:test calls (test, it, describe and the hooks), because the test runner collects their promises; no-explicit-any is a warning until stages 2 and 3 of the gts adoption remove the last uses of any, and then goes back to an error. no-unused-vars ignores names that start with an underscore, the typescript-eslint option for a place that must exist but is not read, such as the first parameters of a callback.
 */
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettierConfig from 'eslint-config-prettier';
import pluginN from 'eslint-plugin-n';
import pluginPrettier from 'eslint-plugin-prettier';
import globals from 'globals';
import pluginReactHooks from 'eslint-plugin-react-hooks';
import pluginJsxA11y from 'eslint-plugin-jsx-a11y-x';
import {defineConfig} from 'eslint/config';

/** gts 7.0.0's rules (build/src/index.js), as published. */
const gts = [
  eslint.configs.recommended,
  prettierConfig,
  {
    plugins: {n: pluginN, prettier: pluginPrettier},
    rules: {
      'prettier/prettier': 'error',
      'block-scoped-var': 'error',
      eqeqeq: 'error',
      'no-var': 'error',
      'prefer-const': 'error',
      'eol-last': 'error',
      'prefer-arrow-callback': 'error',
      'no-trailing-spaces': 'error',
      quotes: ['warn', 'single', {avoidEscape: true}],
      'no-restricted-properties': [
        'error',
        {object: 'describe', property: 'only'},
        {object: 'it', property: 'only'},
      ],
    },
  },
  {
    // gts lists eslint.config.js here as CommonJS; this repo's eslint.config.js is an ES module ("type": "module" in package.json), so it is left out.
    files: ['**/.prettierrc.js', '**/eslint.ignores.js'],
    languageOptions: {sourceType: 'commonjs', globals: globals.node},
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    extends: [tseslint.configs.recommended],
  },
  {
    // Owner's choice, 2026-10-31: typescript-eslint's stable type-checked presets on top of the gts rules, because gts has had no release since 2025-12-15 and typescript-eslint releases weekly.
    files: ['**/*.ts', '**/*.tsx'],
    extends: [
      tseslint.configs.recommendedTypeChecked,
      tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        ecmaVersion: 2018,
        sourceType: 'module',
        project: './tsconfig.json',
      },
    },
    rules: {
      '@typescript-eslint/ban-ts-comment': 'warn',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-use-before-define': 'off',
      '@typescript-eslint/no-warning-comments': 'off',
      '@typescript-eslint/no-empty-function': 'off',
      '@typescript-eslint/no-var-requires': 'off',
      '@typescript-eslint/no-require-imports': 'off',
      '@typescript-eslint/no-empty-object-type': 'off',
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/ban-types': 'off',
      '@typescript-eslint/camelcase': 'off',
      'n/no-missing-import': 'off',
      'n/no-empty-function': 'off',
      'n/no-unsupported-features/es-syntax': 'off',
      'n/no-missing-require': 'off',
      'n/shebang': 'off',
      'no-dupe-class-members': 'off',
      'require-atomic-updates': 'off',
    },
  },
];

export default defineConfig([
  {
    ignores: [
      'build/',
      '**/node_modules/',
      '.venv/',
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
    // The web app's React rules: React's own hooks rules (react.dev, "Rules of Hooks") and the accessibility checks for WCAG 2.1 AA. jsx-a11y-x is the es-tooling fork of eslint-plugin-jsx-a11y, because jsx-a11y 6.10.2 declares ESLint 9 at most and its ESLint 10 support (jsx-eslint/eslint-plugin-jsx-a11y issue #1075) is not released. Go back to eslint-plugin-jsx-a11y when a release supports ESLint 10.
    files: ['portal/**/*.tsx'],
    extends: [
      pluginReactHooks.configs.flat.recommended,
      pluginJsxA11y.configs.recommended,
    ],
    rules: {
      // A box that scrolls takes tabIndex 0 with role="region" and a name, so keyboard users can scroll it (axe rule scrollable-region-focusable, WCAG 2.1.1).
      'jsx-a11y-x/no-noninteractive-tabindex': [
        'error',
        {tags: [], roles: ['tabpanel', 'region'], allowExpressionValues: true},
      ],
      // These components in portal/components/ui render a native input, textarea, button or Radix control, so a label that wraps one names it.
      'jsx-a11y-x/label-has-associated-control': [
        'error',
        {
          controlComponents: [
            'Input',
            'Textarea',
            'RadioGroupItem',
            'Checkbox',
            'Switch',
            'SelectTrigger',
          ],
        },
      ],
    },
  },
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
