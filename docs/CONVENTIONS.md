---
description: 'The code rules for qc-platform: file headers, scripts, formatting, names, the API contract, jurisdiction settings, outbound calls, dependencies and tests, and the check that enforces each.'
---

# Conventions

This page holds the code rules. Each rule names the check that enforces it, or the person who reviews it. `CLAUDE.md` in the repo root points here and does not repeat them.

## Top matter on every source file

Every source file that git tracks starts with the same block. This covers TypeScript, JavaScript, SQL, Python, shell, CSS and HTML. It also covers an extensionless script with a shebang. The license lines follow the [REUSE specification](https://reuse.software/spec/). The other tags follow [TSDoc](https://tsdoc.org/).

```ts
// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file One or two plain-language sentences on what the file is for.
 * @module domain/identity
 * @see DE-4.6   (only a real spec or policy reference; leave the line out if there is none)
 * @remarks
 * Data handled: personal data touched (names, SSN, date of birth, addresses, income) and how it is protected, or "none".
 * Access: the permission or role required, or "none - pure computation".
 */
```

SQL files use lines that start with `--` and a space. Python and shell files use lines that start with `#` and a space. Both keep the same order. CSS uses one `/* ... */` block. HTML uses one `<!-- ... -->` block. Both hold the license lines and the tags, with `*` before each line. A shebang stays on line 1.

Follow these rules:

- Write `@module` as the path below its source root, with no extension. `server/domain/identity.ts` is `domain/identity`. `test/headers.test.ts` is `headers.test`. `scripts/scan_secrets.ts` is `scripts/scan_secrets`. For files under `portal/`, the root is `portal/`, so `portal/pages/people.tsx` is `pages/people`.
- Write `@file` to say what the file is for today. When what a file does changes, change its header in the same commit.
- Name every permission the file checks in `Access:`. The checker compares it with the permission ids in `settings/policy/base.json`. It fails when the code uses an id the header leaves out.
- Never invent an `@see`. No reference is better than a wrong one. The checker fails any `@see` spec id (prefixes DB, DE, DO, DQ, S, X) that is not a row or section in `settings/spec/row-ids.json`. It also fails any `HG-` gate id that is not in `settings/policy/base.json`. It does not check other codes, such as NIST controls (AC-2) or forms (FNS-380). Refresh `settings/spec/row-ids.json` when spec rows are added or renumbered. It is a snapshot of the first-cell row ids.
- Name every kind of personal data the code touches in `Data handled:`. The checker reads the code's syntax tree. Comments, JSX text and sentence strings do not count. It fails a file that uses SSN, date-of-birth, address, name or income fields without naming that kind. It skips tests, which use synthetic data. Only a reader can judge whether `@file` still describes the code.
- Leave third-party files with their own authors and license, and give them no top matter. `REUSE.toml` is the one list of them: shadcn/ui (`portal/components/ui/`), the ml-pipeline guard (`ml_pipeline/guard.py`) and the snap_qc delivery lists (`settings/screening/giannella-snap-qc/`). The checker reads that list through `reuse lint --json`, so it keeps no copy.
- Get license lines for files that are not source code (data, documentation, images, JSON and project configuration) from `REUSE.toml`. The checker fails a source file that `REUSE.toml` also covers, so each file has one place to keep current.

`npm run build` writes the build output to `public/`. Git does not track it.

## How it is enforced

| Where            | What runs                                                                                                                                                                                                                                                              |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`       | `test/headers.test.ts` fails on any missing, wrong or stale `@file`, `@module`, `@see`, `Data handled` or `Access` line.                                                                                                                                               |
| `npm run verify` | `scripts/verify.sh` runs the header check, the script list, the portal UI guard, the copy check, the markdown link check, Prettier and ESLint, Ruff, ShellCheck and shfmt, knip, Redocly, `reuse lint`, the secrets scan, the type check, the web build and the tests. |
| CircleCI         | `.circleci/config.yml` runs the checks, three Postgres test shards, two policy browser tests (manual and public glossary), the workspace performance budgets and changed-line coverage. Run the same verification locally with `npm run verify`.                       |

`reuse lint` is the only license-line check. `npm run verify` fails when the `reuse` tool, Ruff, ShellCheck, shfmt or `diff-cover` is missing. Install them with `npm run tools:python`. It makes a `.venv` and installs `requirements-dev.txt` with `pip --require-hashes`; that file pins each tool and every dependency by hash. Raise a pin with the `uv pip compile` command in its header. The cloud session hook `.claude/hooks/session-start.sh` installs from it. The hook also installs `tesseract-ocr` (English and Spanish) and `poppler-utils` with `apt-get`, the same packages as the `Dockerfile`. When the Postgres server software is installed, it also installs that version's pgvector package, which `test/hosted_postgres_setup.test.ts` needs. They are not pinned by version or hash, and a failed install is noted in the hook's summary line. Git commits do not run a repository-managed hook.

The portal UI guard (`npm run check:ui`, `scripts/check_portal_ui.ts`) counts places where the portal builds its own button, table, alert, form field or color. The one design system is USWDS 3, used through `portal/components/ui`. It parses `portal/**/*.ts` and `*.tsx` and reads `portal/**/*.css` outside `portal/index.css` and `portal/design-systems/`. It counts raw `button`, `table`, `input`, `select`, `textarea` and `label` tags. It counts the `usa-button` and `usa-alert` classes and `bg-*-soft` boxes. It counts hex colors and palette classes such as `bg-white` in code, and color values in the other style files. `portal/components/ui` is the allowed home for buttons, tables and form fields (so is `portal/components/app/form.tsx` for fields), but its colors are counted. The check fails when a count is above `scripts/portal_ui_baseline.json`, and the message names the file and line and the component to use. When a count falls, the check passes and says so. Then run `npm run check:ui -- --write-baseline` and commit the lower baseline, so the next change cannot raise it again. Never raise a count in the baseline without the owner's approval.

The three color categories (`hexInTsx`, `namedPaletteClass`, `colorLiteralInCss`) are at zero. `test/portal_color_tokens.test.ts` fails on any new hex color, palette class or `rgb(` value outside the token files. Tailwind's own color palette is switched off (`--color-*: initial` in `portal/index.css`), so `bg-slate-50` and `text-white` are not classes.

Tokens: every color is a CSS variable in `portal/index.css`. Layer 1 holds the raw USWDS values. Layer 2 holds the meanings (`--color-surface`, `--color-action`). Layer 2b holds fixed colors for the workspace chrome, overlays and brand block (`--color-scrim`, `--color-rail-hover`). To add a color, add `--color-<job>` to layer 2b with the QC Standard value and a one-line comment. If TSX needs a class for it, add `--paper`-style alias names in the shadcn block and a `--color-<job>: var(--<job>)` line in `@theme inline`. Add the same name to `THEME_TOKENS` in `shared/design_systems.ts`. Add it with a value to each theme file in `portal/design-systems/`, `qc-standard.css` included (`test/design_theme_contract.test.ts` checks this, and the portal build fails without it). Then use `var(--color-<job>)` in CSS, `color-mix()` for a see-through version, or the utility class in TSX. Contrast math lives in `shared/contrast.ts`.

To add top matter to a new file:

1. Run `npm run headers:fix -- path/to/file`. It adds the license lines, the correct `@module` and a stub.
2. Replace each `TODO` line with what the file really does. The check fails until you do.

## Scripts

`package.json` is the one list of scripts. A shell, Python, TypeScript or JavaScript file under `scripts/`, `tools/`, `design/`, `ml_pipeline/` or `analysis/` must meet one of three tests. A `package.json` script runs it, a file that one runs imports it, or `HELPERS` in `scripts/check_scripts.ts` names it with the program that imports it.

To add a script:

1. Put a checks or admin script in `scripts/`. Put a developer tool in `tools/`. Give it top matter like any source file.
2. Add a `package.json` script for it, named `area:action` (for example, `db:check`). Pass arguments after `--` when the command accepts them.
3. Delete a one-off job after it runs. Git history keeps it, and [the changelog](CHANGELOG.md) says what it did.
4. Keep scripts written during analysis or a chat session out of the repo, unless they get a `package.json` script.
5. Run a new `check:*` script from `scripts/verify.sh` with `npm run --silent check:<name>`. If the gate runs it another way (`check:api` runs as a test in `npm test`), list it in `NOT_IN_VERIFY` in `scripts/check_scripts.ts` with where it runs. `npm run check:scripts` fails on a `check:*` script that is in neither place, and on an entry the gate already runs.

| Check                                                                                                   | Command                                 | Runs in                                                              |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------- |
| Every script file is listed                                                                             | `npm run check:scripts`                 | `npm run verify`                                                     |
| Project documentation links and heading anchors resolve; upstream source snapshots are excluded         | `npm run check:links`                   | `npm run verify`                                                     |
| Portal buttons, tables, alerts, form fields and colors stay at or below the committed counts            | `npm run check:ui`                      | `npm run verify`                                                     |
| Long screen sentences, long docs sentences and avoided docs words stay at or below the committed counts | `npm run check:copy`                    | `npm run verify`                                                     |
| Format: Prettier for all of those, ESLint (gts) for TypeScript and JavaScript                           | `npm run format:check`                  | `npm run verify`                                                     |
| Python lint and format (Ruff, `ruff.toml`)                                                              | `npm run lint:py`                       | `npm run verify`                                                     |
| Shell lint and format (ShellCheck, shfmt)                                                               | `npm run lint:sh`                       | `npm run verify`                                                     |
| Unused files, exports and dependencies (knip, `knip.json`)                                              | `npm run lint:dead`                     | `npm run verify`                                                     |
| API contract is current and passes Redocly (`openapi.json`, `redocly.yaml`)                             | `npm run check:api`, `npm run lint:api` | `npm test` (`test/api_contract.test.ts`), `npm run verify` (Redocly) |
| All of the above                                                                                        | `npm run lint`                          | by hand                                                              |

## Formatting

TypeScript and JavaScript follow Google's style guide through [gts](https://github.com/google/gts) 7.0.0, with every gts rule on. `eslint.config.js` holds the gts 7.0.0 rules, copied from gts's `build/src/index.js` under its Apache-2.0 license. It runs them on ESLint 10 with Prettier. gts 7.0.0 declares ESLint 9, which reached end of life on 2026-08-06 (eslint.org/version-support, read 2026-10-31). Its ESLint 10 update (google/gts PR #959) is not released. When a gts release supports ESLint 10, go back to `import gts from 'gts'` and delete the copy. It covers the server, tests, scripts and the web app. Each other language has one formatter on its default settings. To fix every file, run `npm run format`. To report what is left, run `npm run format:check`.

- **ESLint:** it runs the gts rules plus typescript-eslint's stable `recommended-type-checked` and `stylistic-type-checked` presets, as part of `npm run verify`. The owner chose this on 2026-10-31, because typescript-eslint releases every week and gts has had no release since 2025-12-15. The strict tier is still open. The web app's `.tsx` files also run `eslint-plugin-react-hooks` 7.1.1's recommended rules. They run `eslint-plugin-jsx-a11y-x` 0.2.0's recommended accessibility rules too. That is the es-tooling fork, because `eslint-plugin-jsx-a11y` 6.10.2 declares ESLint 9 at most. Go back to it once a release supports ESLint 10 (jsx-eslint/eslint-plugin-jsx-a11y issue #1075). A box that scrolls takes `tabIndex={0}` with `role="region"` and a name, and the label rule knows the `portal/components/ui` controls. `eslint.config.js` lists each departure from gts and why. They are type information from the project service, this repo's ignore list, node:test calls allowed without `await`, and underscore names allowed unused. The last is `no-explicit-any` as a warning until stage 3 of the gts adoption. Errors that existed when the presets were turned on are listed in `eslint-suppressions.json` (ESLint's bulk suppressions, `eslint --suppress-all`). They do not block the verification gate, and every new line must pass. A change that fixes listed errors runs `npx eslint --prune-suppressions .` in the same change, so the list only shrinks. Never add to it by hand or with `--suppress-all`.
- **Prettier:** it formats every TypeScript, JavaScript, JSON, CSS, Markdown and YAML file. `.prettierrc.json` holds the four gts values: single quotes, no spaces inside braces, trailing commas everywhere and no parentheses around a single arrow parameter. `package-lock.json` holds the exact Prettier version, because its patch releases can change output; an upgrade that changes output is formatted in the same commit. `.prettierignore` lists the generated, vendored and data files that keep their own layout.
- **Compiler flags:** `tsconfig.json` uses the gts flags, except `module: commonjs`, `composite` and `outDir`. This repo runs on ES modules (`NodeNext`), and the gts `commonjs` setting would stop the build.
- **TypeScript versions:** `typescript` in `package.json` points at TypeScript 6 (`@typescript/typescript6`). The package typescript-eslint, which the gts rules need, accepts TypeScript below 6.1 only (typescript-eslint 8.72.1 peer range, npm registry 2026-10-30). `scripts/check_headers.ts` reads its syntax trees from the same package. The TypeScript 7.0 package exports no compiler API outside `unstable/` paths (typescript-go README: "API: not ready", read 2026-10-30). `@typescript/native` holds TypeScript 7, and `npm run typecheck` calls it directly. Remove both aliases when typescript-eslint supports TypeScript 7 and TypeScript 7 ships a stable compiler API.
- **Python and shell:** Ruff formats Python at 80 columns (`ruff.toml`), to match Prettier's width. shfmt formats shell scripts.
- **Web app browsers and focus:** the web app is built for the oldest browsers Tailwind CSS 4 supports. They are Chrome and Edge 111, Safari 16.4 and Firefox 128 (tailwindcss.com/docs/compatibility, read 2026-10-31). `portal/vite.config.ts` sets that as the build target. Every focusable control shows the USWDS focus outline from `portal/index.css` (0.25rem in the focus color), so no control uses `outline-hidden`. The page body `#main` is the one exception, because it is not a control. Placeholder text uses the muted text color (9.6:1 on white; WCAG 2.1 SC 1.4.3 asks 4.5:1). Hover styles apply only on devices that can hover, Tailwind 4's default.
- **Blame:** the commits that formatted or renamed the whole repo are in `.git-blame-ignore-revs`. Run `git config blame.ignoreRevsFile .git-blame-ignore-revs` once so `git blame` skips them.

## Names

- Name files and folders in snake_case with plain words, such as `access_settings.ts` or `policy_chat/`. Name a test file after the file it tests, then add `.test.ts`.
- Get the owner's approval before you make or rename a name a person reads. That means a file, folder, table, column, setting, permission id, audit action, route, `package.json` script, business rule prefix or source file. Ask while the work is under way, not later through the backlog. The owner decided this split on 2026-11-08.
- Internal code names (functions, types, local constants, test names) follow these rules without asking.

## API contract

`openapi.json` is the platform's OpenAPI 3.2.1 contract, built from the routes. The GSA API Standards ask for public documentation and an OpenAPI file. NIST SP 800-228 asks for three things. One is a spec in a standard language (REC-API-2). Another is request and reply schemas with field rules (REC-API-3, REC-API-5). The third is validation of every request and reply before business logic (REC-API-13).

1. Declare `schema` on a route with zod: `params`, `querystring`, `body`, and `response` by status code. The same schemas validate the request and the reply at runtime and build the contract, so the two cannot differ.
2. Give each operation an `operationId` named `area.action` (`cases.assign`), a one-line `summary` in plain words, and the tag of its area. A route with no `tags` gets its area's tag from its path (`server/api/openapi.ts`).
3. Return errors in the shared `Error` schema and responses from `server/api/openapi.ts`: `{error, message}`, where `error` is a stable code.
4. Mark a route that answers without sign-in with `config: { public: true }`. The sign-in gate (`server/routes/gate.ts`) and the contract both read that flag, so the public list lives in one place.
5. After a route change, run `npm run api:spec` and commit `openapi.json`. `npm run check:api` and `test/api_contract.test.ts` fail when the file is out of date. `npm run lint:api` runs Redocly CLI with the rules in `redocly.yaml`.
6. Keep any jurisdiction name out of the checked-in file. A deployment fills in its own name, contact and address when it serves `/api/openapi.json` and `/api/docs`. A jurisdiction turns both off with `apiDocs.public: false`.

## State settings

A behavior that a jurisdiction may tune is a setting, never a constant. The first example is the `qcSafeguards` block in `server/config.ts` (sample wall, rule bound, error label).

{% hint style="info" %}
The heading says "State" because `CLAUDE.md` cites it by that name. Open question for Graham: rename the heading and the citation to "Jurisdiction settings".
{% endhint %}

To add a setting:

1. Add the field to the right block of `AgencyConfig` in `server/config.ts`. Give it a zod default that is the FNA-safe choice, and bounds that stop a value below the legal floor.
2. Read it as `cfg.<block>.<field>` where it is used. Do not copy it into a constant.
3. Record the value a run used in its audit entry `detail` or its model card, so a reviewer can rebuild the run.
4. Name the rule the default comes from (CFR section, Handbook 310 section or the published source) in the doc comment on the field.
5. Test three things: the default, a jurisdiction override and a refused value.
6. Before launch, put schema changes for a setting in `server/db/schema.sql`. Edit it in place and rebuild (see [Database](DATABASE.md), "Schema files"). After the first database holds data that you must keep, put each change in a new numbered migration. Never edit an applied file.

## Outbound calls

A deployment calls only the hosts in `outboundHosts` in its `deployment.json` (X-21.1). The default list is empty.

1. Send every outbound HTTP call through `guardFetch(cfg.outboundHosts)` in `server/outbound.ts`. A client that is not fetch (the SMTP mail server) calls `checkOutbound(url, cfg.outboundHosts)` first.
2. Give a library that takes its own fetch the same wrapper: openid-client `customFetch`, jose `customFetch`.
3. Check a host that the deployment file names (an identity provider issuer, a hosted AI provider, the ClamAV server in `documents.virusScan`) at start-up in `validateInvariants`. Check a host that comes from the environment (`SMTP_URL`, `SMS_GATEWAY_URL`, `SIEM_URL`) when its client starts.

## Dependencies

The `dependency-check` step in `scripts/verify.sh` runs osv-scanner on `package-lock.json` and `portal/pnpm-lock.yaml`. It downloads the pinned osv-scanner once into `~/.cache/qc-platform` and checks its SHA-256. It fails when a locked package has a known vulnerability or a license outside the allow-list.

1. Keep the license allow-list in `ALLOWED_LICENSES` in that script. It holds permissive licenses only, as SPDX ids.
2. Put each exception in `osv-scanner.toml` with its reason. Give an ignored vulnerability an `ignoreUntil` date. Allow a copyleft license only for named packages, never for all packages.
3. Use the npm version in `devEngines` in `package.json`. npm 12 runs no package install script unless `allowScripts` in `package.json` approves that package and version. Approve with `npm approve-scripts <package>` only when the package fails without its script. The web app's pnpm already skips install scripts.
4. Pin a downloaded tool to its version and SHA-256, and a container image to its digest.
5. Run `npm run sbom` for each release. It writes a CycloneDX 1.5 bill of materials of production packages to `sbom/qc-platform.cdx.json`, which git ignores. It lists each package with hashes, license and version, and names npm as the maker. It has no generation context field. The web app in `portal/` is not covered yet.

## Security headers

`@fastify/helmet`, registered in `server/routes/gate.ts`, sets the security headers on every reply. Change them there, in its options. Do not set a security header by hand in a route. `test/routes.guard.test.ts` checks each header.

## Copy standard

Everything a person reads follows the [Copy standard](COPY_STANDARD.md). Review new and changed text against it in the same change.

## Running the tests

`npm test` runs every test file in `test/`, three at a time, on an embedded database (PGlite). Each file starts and migrates its own database, which takes about 4 seconds.

To run the tests on a Postgres server instead:

1. Choose a local or throwaway server where the login may create databases. Never use a hosted agency database.
2. Set `TEST_DATABASE_URL` to that server.
3. Run `npm test`. The tests migrate one template database per schema version. Each test gets a copy made with `CREATE DATABASE ... TEMPLATE`, which takes about 0.1 second. The copy is dropped when the test ends.

Know these facts about the templates and timing:

- The template (`qcp_tpl_` plus the schema fingerprint) stays on the server between runs. The next template build drops templates for older schemas and copies that crashed runs left behind.
- To remove the template, run `DROP DATABASE` on the `qcp_tpl_` database on the test server. The next run rebuilds it.
- A full run takes about 567 seconds with `TEST_DATABASE_URL` set and about 992 seconds without it (2 CPUs). `npm run verify` allows 720 seconds with the variable and 1240 without (`scripts/verify.sh`).
- `.circleci/config.yml` is the repository-owned CI definition. It runs the `npm run verify -- checks` gate, three concurrent `npm run verify -- tests <part>/3` jobs on the pinned pgvector/Postgres image, and the policy manual and public glossary browser tests. It also runs the workspace performance budget test (`npm run test:workspace-performance:ci`) and a final changed-line coverage check. The browser and performance jobs run in CircleCI, not inside `npm run verify`. Each job restores the npm, pnpm and pip caches keyed by their lock files. The checks job stores them after a passing run. Each job selects Node from `.nvmrc` and installs the active npm and portal pnpm versions from their package metadata. It uses the lockfiles and installs hash-pinned Python tools from `requirements-dev.txt`. The test jobs use disposable local Postgres and fabricated fixtures. The optional Codacy uploader is not needed for the required changed-line gate; `diff-cover` remains the gate. GitHub Actions and Semaphore CI files are retired; CI status is reported by CircleCI.
- `npm run test:coverage` runs the tests under c8 (test files left out), which reads V8's coverage through the source maps tsx writes, so lines are TypeScript lines. A full `npm run verify` always runs it and writes `coverage/lcov.info`. Its `coverage-check` step then runs diff-cover. It fails when the lines a branch adds or changes, compared with `origin/main`, are under 90 percent covered. The gate is on changed lines because a project-wide number hides untested new code. The Google Testing Blog post "Code coverage best practices" (August 2020) sets 90 percent as the lower limit per change. It needs `diff-cover` (`pipx install diff-cover`) and no outside service or secret. `npm run verify -- tests 2/3 coverage/part-2.lcov` runs one part and writes its report there.
- `test/pg.contract.test.ts` also runs against this server, in the database named in the URL.
- `test/agency_separation.test.ts`, `test/db.migrations.test.ts` and `test/restart.test.ts` use the embedded database on purpose and ignore the variable.
