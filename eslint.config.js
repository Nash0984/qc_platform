// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-FileCopyrightText: 2019 Google LLC
// SPDX-License-Identifier: LicenseRef-Proprietary AND Apache-2.0

/**
 * @file The code style rules for every TypeScript and JavaScript file: Google's gts rules, unchanged, run by ESLint with Prettier, for the server, tests, scripts and web app. The web app's .tsx files also run React's hooks rules (eslint-plugin-react-hooks) and the accessibility rules of eslint-plugin-jsx-a11y-x, the ESLint 10 fork of eslint-plugin-jsx-a11y, and ESLint's no-restricted-syntax rule fails the words docs/COPY_STANDARD.md bans from the web app's shown text. The gts rules are copied from gts 7.0.0 (build/src/index.js, Apache-2.0, Google LLC), because gts 7.0.0 declares ESLint 9, which reached end of life on 2026-08-06, and its ESLint 10 update (google/gts PR #959) is not released. Go back to `import gts from 'gts'` once a gts release supports ESLint 10.
 * @module eslint.config
 * @see https://github.com/google/gts (7.0.0); https://www.rfc-editor.org/rfc/rfc2606 (section 2, the .example top-level name); https://react.dev/reference/rules/rules-of-hooks; https://github.com/es-tooling/eslint-plugin-jsx-a11y-x (0.2.0); https://github.com/jsx-eslint/eslint-plugin-jsx-a11y/issues/1075; https://eslint.org/version-support/ (read 2026-10-31)
 * @remarks
 * Data handled: none; it reads code files only.
 * Access: run by a developer or the commit hook through npm run lint and npm run format; no credentials.
 * Departures from gts, each needed by this repo and nothing else: the file has ESLint's default name, eslint.config.js, and is an ES module, so it is left out of the CommonJS block gts gives that name; the type information comes from the project service instead of one tsconfig.json, because the web app and scripts have their own compiler files; the ignore list adds this repo's generated and data folders; no-floating-promises accepts the node:test calls (test, it, describe and the hooks), because the test runner collects their promises; no-explicit-any is a warning until stages 2 and 3 of the gts adoption remove the last uses of any, and then goes back to an error. no-unused-vars ignores names that start with an underscore, the typescript-eslint option for a place that must exist but is not read, such as the first parameters of a callback.
 */
import eslint from "@eslint/js";
import tseslint from "typescript-eslint";
import prettierConfig from "eslint-config-prettier";
import pluginN from "eslint-plugin-n";
import pluginPrettier from "eslint-plugin-prettier";
import globals from "globals";
import pluginReactHooks from "eslint-plugin-react-hooks";
import pluginJsxA11y from "eslint-plugin-jsx-a11y-x";
import { defineConfig } from "eslint/config";

/** gts 7.0.0's rules (build/src/index.js), as published. */
const gts = [
  eslint.configs.recommended,
  prettierConfig,
  {
    plugins: { n: pluginN, prettier: pluginPrettier },
    rules: {
      "prettier/prettier": "error",
      "block-scoped-var": "error",
      eqeqeq: "error",
      "no-var": "error",
      "prefer-const": "error",
      "eol-last": "error",
      "prefer-arrow-callback": "error",
      "no-trailing-spaces": "error",
      "no-restricted-properties": [
        "error",
        { object: "describe", property: "only" },
        { object: "it", property: "only" },
      ],
    },
  },
  {
    // gts lists eslint.config.js here as CommonJS; this repo's eslint.config.js is an ES module ("type": "module" in package.json), so it is left out.
    files: ["**/.prettierrc.js", "**/eslint.ignores.js"],
    languageOptions: { sourceType: "commonjs", globals: globals.node },
  },
  {
    files: ["**/*.ts", "**/*.tsx"],
    extends: [tseslint.configs.recommended],
  },
  {
    // Owner's choice, 2026-10-31: typescript-eslint's stable type-checked presets on top of the gts rules, because gts has had no release since 2025-12-15 and typescript-eslint releases weekly.
    files: ["**/*.ts", "**/*.tsx"],
    extends: [
      tseslint.configs.recommendedTypeChecked,
      tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        ecmaVersion: 2018,
        sourceType: "module",
        project: "./tsconfig.json",
      },
    },
    rules: {
      "@typescript-eslint/ban-ts-comment": "warn",
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-non-null-assertion": "off",
      "@typescript-eslint/no-use-before-define": "off",
      "@typescript-eslint/no-warning-comments": "off",
      "@typescript-eslint/no-empty-function": "off",
      "@typescript-eslint/no-var-requires": "off",
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/no-empty-object-type": "off",
      "@typescript-eslint/explicit-function-return-type": "off",
      "@typescript-eslint/explicit-module-boundary-types": "off",
      "@typescript-eslint/ban-types": "off",
      "@typescript-eslint/camelcase": "off",
      "n/no-missing-import": "off",
      "n/no-empty-function": "off",
      "n/no-unsupported-features/es-syntax": "off",
      "n/no-missing-require": "off",
      "n/shebang": "off",
      "no-dupe-class-members": "off",
      "require-atomic-updates": "off",
    },
  },
];

/**
 * Words docs/COPY_STANDARD.md bans from text a person reads, each with the words to use. Each regular expression is matched against the web app's JSX text, string literals and template text, so a comment or a name in code never trips it. A rule is here only when a pattern decides it with no false hits; the rules that need a reader's judgment are listed in COPY_STANDARD.md "How we check". The selector syntax (esquery) cannot hold a "/" inside a pattern, so a slash is written \x2F.
 */
const bannedCopy = [
  [
    String.raw`\be\.g\.`,
    '"e.g.": write "for example" (Copy standard, "Words to avoid").',
  ],
  [
    String.raw`\bi\.e\.`,
    '"i.e.": write "that is" (Copy standard, "Words to avoid").',
  ],
  [
    String.raw`\betc\.`,
    '"etc.": write "and so on" (Copy standard, "Words to avoid").',
  ],
  [
    String.raw`\bvia\b`,
    '"via": write "through" (Copy standard, "Words to avoid").',
  ],
  [
    String.raw`\b(utiliz|utilis|leverag|facilitat|commenc|aforementioned|pursuant to|in the event that|with regard to)`,
    'Jargon: write "use", "help", "start", "under", "if" or "about" (Copy standard, "Words to avoid").',
  ],
  [
    String.raw`(?<!\b(?:not|never|no|isn't) )\b(?:(?:fns|fna|usda)[- ](?:certified|approved|endorsed|validated)|market-ready|calibrated|mathematically (?:proven|provable|verified)|formally verified)\b`,
    'Claim: a screen says only what the list does and has measured. Do not call it "calibrated", "FNS-certified", "FNA-approved", "market-ready" or "proven" (Copy standard, "Words to avoid", claims).',
  ],
  [
    String.raw`\bclick here\b`,
    '"click here": write link text that says where the link goes (Copy standard, "Names and labels").',
  ],
  [
    String.raw`\b(please note|it is important to)\b`,
    'Put the point or the action first, with no "Please note" or "It is important to" (Copy standard, "Reading level and sentences").',
  ],
  [
    String.raw`\bsecond factor\b`,
    '"second factor": write "second sign-in step" (Copy standard, "Names decided").',
  ],
  [
    String.raw`\bswitched off\b`,
    '"switched off": write "turned off" (Copy standard, "Names decided").',
  ],
  [
    String.raw`\bsystem admin(istrator)?\b`,
    'Name who to ask by job: "agency administrator" for settings, roles and wording the agency controls, "platform team" for a fault in the system (Copy standard, "Names decided").',
  ],
  [
    String.raw`\b(multi-?)?tenant`,
    '"tenant": write "agency" for the body that runs the platform or "jurisdiction" for a governing unit (Copy standard, the "State" open question).',
  ],
  [
    String.raw`[\w.+-]+@[\w-]+(\.[\w-]+)*\.gov\b`,
    "An example email address on a .gov domain belongs to a real agency: use a name under .example (RFC 2606), such as name@agency.example.",
  ],
];

/** One selector for each kind of shown text, for each banned pattern. */
const bannedCopySelectors = bannedCopy.flatMap(([pattern, message]) => [
  { selector: `JSXText[value=/${pattern}/i]`, message },
  { selector: `Literal[value=/${pattern}/i]`, message },
  { selector: `TemplateElement[value.raw=/${pattern}/i]`, message },
]);

/** A web address on a .gov domain, other than the target of a link (href), which cites a real Federal or agency page. */
const govUrl = String.raw`https?:\x2F\x2F([\w-]+\.)+gov\b`;
const govUrlMessage =
  "An example web address on a .gov domain belongs to a real agency: use a host under .example (RFC 2606). A real page you cite goes in a link (href).";
bannedCopySelectors.push(
  { selector: `JSXText[value=/${govUrl}/i]`, message: govUrlMessage },
  {
    selector: `:not(JSXAttribute[name.name="href"]) > Literal[value=/${govUrl}/i]`,
    message: govUrlMessage,
  },
  {
    selector: `TemplateElement[value.raw=/${govUrl}/i]`,
    message: govUrlMessage,
  },
  {
    selector: String.raw`JSXElement[openingElement.name.name="Button"] > JSXText[value=/^\s*(Submit|OK|Cancel)\s*$/i]`,
    message:
      'A button names its result: write "Save changes" or "Close without saving", not "Submit", "OK" or a bare "Cancel" (Copy standard, "Buttons and actions").',
  },
);

export default defineConfig([
  {
    ignores: [
      "build/",
      "**/node_modules/",
      ".cache/",
      ".config/",
      ".venv/",
      ".venv-video/",
      ".pythonlibs/",
      ".ruff_cache/",
      ".upm/",
      "template/",
      "test/fixtures/",
      "test-results/",
      "public/",
      "portal/public/",
      "portal/dist/",
      "attached_assets/",
      "data/",
      "test/data/",
      "research/",
      ".local/",
      "settings/sources/raw/",
      "settings/screening/giannella-snap-qc/",
      "coverage/",
      ".claude/handoff/",
      "generated-artifacts/",
      // Git worktrees that Claude Code agents make (git-ignored); each is a full second copy of the repo.
      ".claude/worktrees/",
    ],
  },
  ...gts,
  {
    // The web app's React rules: React's own hooks rules (react.dev, "Rules of Hooks") and the accessibility checks for WCAG 2.1 AA. jsx-a11y-x is the es-tooling fork of eslint-plugin-jsx-a11y, because jsx-a11y 6.10.2 declares ESLint 9 at most and its ESLint 10 support (jsx-eslint/eslint-plugin-jsx-a11y issue #1075) is not released. Go back to eslint-plugin-jsx-a11y when a release supports ESLint 10.
    files: ["portal/**/*.tsx"],
    extends: [
      pluginReactHooks.configs.flat.recommended,
      pluginJsxA11y.configs.recommended,
    ],
    rules: {
      // A box that scrolls takes tabIndex 0 with role="region" and a name, so keyboard users can scroll it (axe rule scrollable-region-focusable, WCAG 2.1.1).
      "jsx-a11y-x/no-noninteractive-tabindex": [
        "error",
        {
          tags: [],
          roles: ["tabpanel", "region"],
          allowExpressionValues: true,
        },
      ],
      // These components in portal/components/ui render a native input, textarea, button or Radix control, so a label that wraps one names it.
      "jsx-a11y-x/label-has-associated-control": [
        "error",
        {
          controlComponents: [
            "Input",
            "Textarea",
            "RadioGroupItem",
            "Checkbox",
            "Switch",
            "SelectTrigger",
          ],
        },
      ],
    },
  },
  {
    // The copy standard's banned words in the web app's shown text. shadcn/ui (portal/components/ui/) keeps its authors' text (REUSE.toml).
    files: ["portal/**/*.ts", "portal/**/*.tsx"],
    ignores: ["portal/components/ui/**"],
    rules: { "no-restricted-syntax": ["error", ...bannedCopySelectors] },
  },
  {
    // A sort that feeds a digest, an API reply or a stored list must not follow the host's language setting: `localeCompare` puts "a1" before "B2", code unit order does not. Use comparePaths (server/reference_data_storage/reference_manifest.ts), the order of the default Array.sort.
    files: ["server/**/*.ts", "scripts/**/*.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.property.name='sort'] > ArrowFunctionExpression[params.length=2][params.0.type='Identifier'][params.1.type='Identifier'][body.type='CallExpression'][body.callee.property.name='localeCompare'][body.callee.object.name='a'][body.arguments.0.name='b']",
          message:
            "Sort with comparePaths, not localeCompare. localeCompare follows the host language setting, so the order and any digest built from it change from host to host.",
        },
      ],
    },
  },
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parserOptions: {
        project: null,
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": [
        "error",
        {
          allowForKnownSafeCalls: [
            {
              from: "package",
              package: "node:test",
              name: [
                "test",
                "it",
                "describe",
                "suite",
                "before",
                "after",
                "beforeEach",
                "afterEach",
              ],
            },
          ],
        },
      ],
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
        },
      ],
    },
  },
]);
