<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: MIT
-->

# Contributing to QC Platform

This guide explains how to set up, test, cite policy sources, and propose changes to QC Platform ([qc.appliedpolicysystems.com](https://qc.appliedpolicysystems.com)).

Before you open an issue or pull request, review these project documents:

- [README.md](README.md) for the repository layout and overview
- [GOVERNANCE.md](GOVERNANCE.md) for decision authority, review gates, and AI assistant limits
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community expectations and private reporting
- [SECURITY.md](SECURITY.md) for private security vulnerability reports
- [docs/CONVENTIONS.md](docs/CONVENTIONS.md) for code rules, naming, headers, and testing
- [docs/COPY_STANDARD.md](docs/COPY_STANDARD.md) for plain-language writing rules

## Zero household PII and synthetic data only

Never include real household or case data anywhere in this repository. That rule covers issues, pull requests, commit messages, logs, screenshots, fixtures, and tests.

- Do not submit real names, Social Security numbers, dates of birth, street addresses, case numbers, income records, or federal tax information.
- Do not commit credentials, API keys, tokens, passwords, or production database dumps.
- Use synthetic records only for development, reproduction steps, and automated tests.
- Never point local development or tests at an agency database. Follow [docs/DATABASE.md](docs/DATABASE.md).
- Report security problems privately through [SECURITY.md](SECURITY.md). Do not open a public issue or pull request for a security flaw.

If you accidentally post real case data or personal data, report it privately right away through the channels listed in [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) so the maintainer can remove it.

## Set up a local environment

QC Platform pins Node `26.13.1` in `.nvmrc` (requiring `>=26.13.0` in `package.json`), uses `npm` for the root package, and uses `pnpm@12.16.1` for `portal/`.

1. Switch to the pinned Node version:

   ```bash
   nvm use
   ```

2. Install root JavaScript dependencies:

   ```bash
   npm ci
   ```

3. Install web application dependencies in `portal/`:

   ```bash
   pnpm --dir portal install --frozen-lockfile
   ```

4. Install the hash-pinned Python verification tools into `.venv/`:

   ```bash
   npm run tools:python
   ```

5. Install Chromium for letter PDF generation and browser tests:

   ```bash
   npx playwright-core install chromium
   ```

6. Build the web application into `public/`:

   ```bash
   npm run build
   ```

7. Start the local server with embedded PostgreSQL (PGlite) under `./data`:

   ```bash
   npm run dev
   ```

To run tests against a PostgreSQL server instead of embedded PGlite, set `TEST_DATABASE_URL` to a local or throwaway server where the login can create databases.

## Verify your changes

Run the full check and test gate before opening a pull request ready for review.

- Full merge gate (checks, full test suite, `c8` coverage, and 90 percent changed-line `diff-cover` against `origin/main`): `npm run verify`
- Static checks without the full test suite: `npm run verify -- checks`
- Fast test tier: `npm run test:fast`
- Full test suite: `npm test`
- Server TypeScript check: `npm run typecheck`
- Web application build and typecheck: `npm run build`
- Format all files: `npm run format`
- Check formatting and ESLint rules: `npm run format:check`
- Run combined lint checks: `npm run lint`
- Check source file headers and top matter: `npm run check:headers`
- Add stub header lines to a new source file: `npm run headers:fix -- <file>`
- Verify REUSE 3.3 license compliance: `.venv/bin/reuse lint` (or `reuse lint` with `.venv/bin` on `PATH`)
- Check Markdown links: `npm run check:links`
- Check plain-language copy limits: `npm run check:copy`
- Check portal UI component and color guardrails: `npm run check:ui`
- Regenerate or verify the OpenAPI contract after route changes: `npm run api:spec` and `npm run check:api`
- Scan for accidental secrets: `npm run scan:secrets`

When a change alters a screen or who may open it, run the matching page browser test script (such as `test:reviewer-ui`, `test:manager-ui`, `test:director-ui`, or `test:policy-ui`) or `npm run test:all-roles-ui`.

## Policy and regulatory citations

SNAP Quality Control logic affects compliance, benefit accuracy, and agency review workflows. Ground policy-related changes in primary federal sources.

- Cite Title 7 of the Code of Federal Regulations (especially 7 CFR Part 275, plus 7 CFR Parts 271, 272, and 273 where applicable) and USDA FNS Handbook 310 sections accurately.
- Note that USDA renamed the Food and Nutrition Service (FNS) to the Food and Nutrition Administration (FNA) on June 1, 2026. Keep printed titles verbatim when citing existing regulations and handbooks, following [docs/COPY_STANDARD.md](docs/COPY_STANDARD.md).
- Keep jurisdiction-tunable rules in `server/config.ts` and `settings/*.json` with federally safe defaults and legal floors. Name the CFR or Handbook 310 section in the doc comment for each field (`docs/CONVENTIONS.md`).
- Never fabricate `@see` requirement IDs (`settings/spec/row-ids.json`), human gate IDs (`HG-*` in `settings/policy/base.json`), or policy citations. Leave `@see` out when no real reference exists.
- Do not claim federal certification, agency approval, or production readiness without documented evidence. Development verification is not production certification.

## Headers, licensing, and immutable migrations

All first-party code and documentation use the MIT License (`LICENSE` and `LICENSES/MIT.txt`).

- Source files carry inline SPDX license lines and TSDoc top matter, as documented in [docs/CONVENTIONS.md](docs/CONVENTIONS.md).
- Non-source files carry inline SPDX license headers or entries in `REUSE.toml`. Third-party files keep their original copyright holders and license terms in `REUSE.toml` and `LICENSES/`.
- Never edit applied SQL migration files (`server/db/schema.sql` or already-applied numbered files in `server/db/`). Put every schema change in a new numbered migration registered in `server/db/client.ts`. See [docs/DATABASE.md](docs/DATABASE.md) for checksum rules.

## Pull requests and review gates

1. Create a focused branch off `main`.
2. Run relevant checks and tests locally.
3. Get owner approval before adding or renaming user-facing names, files, folders, database tables, settings, routes, scripts, or permission IDs (`docs/CONVENTIONS.md`).
4. Disclose any AI coding assistant help in your pull request description, and confirm that a human verified the diff, tests, citations, and zero-PII compliance.
5. Open the pull request against `main`. Note that draft pull requests skip `.github/workflows/verify.yml` to save Actions minutes until you mark them ready for review.

Before a pull request can merge into `main`, branch protection requires:

- Passing GitHub Actions `verify` check (`.github/workflows/verify.yml`), including `checks`, 4 sharded PostgreSQL `tests` jobs, `changes`, 3 conditional `browser` jobs when screens or access rules change, and 90 percent changed-line `diff-cover`
- Branch up to date with `main`
- At least 1 approving review, including code owner approval from `@Nash0984` (`.github/CODEOWNERS`)
- Dismissal of stale approvals after new commits
- Resolution of all review conversations

Do not mark tool findings as ignored or false positives to force a check to pass. Fix the cause or document an approved exception through the maintainer.
