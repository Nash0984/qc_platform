---
description: 'The code rules for qc-platform: file headers, scripts, formatting, names, the API contract, jurisdiction settings, outbound calls, dependencies and tests, and the check that enforces each.'
---

# Conventions

This page holds the code rules. Each rule names the check that enforces it, or the person who reviews it. `CLAUDE.md` in the repo root points here and does not repeat them.

## Top matter on every source file

Every source file that git tracks starts with the same block. This covers TypeScript, JavaScript, SQL, Python, shell, CSS and HTML. It also covers a git hook with no extension but a shebang. The license lines follow the [REUSE specification](https://reuse.software/spec/). The other tags follow [TSDoc](https://tsdoc.org/).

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

| Where            | What runs                                                                                                                                                                                                                         |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`       | `test/headers.test.ts` fails on any missing, wrong or stale `@file`, `@module`, `@see`, `Data handled` or `Access` line.                                                                                                          |
| `npm run verify` | `scripts/verify.sh` runs the header check, the script list, the markdown link check, Prettier and ESLint, Ruff, ShellCheck and shfmt, knip, Redocly, `reuse lint`, the secrets scan, the type check, the web build and the tests. |
| `git commit`     | `.githooks/pre-commit` runs the header check, the script list, the markdown link check, `check:api`, Prettier, ESLint, Ruff, ShellCheck, shfmt, `reuse lint` and the secrets scan. Turn it on once with `npm run hooks`.          |

`reuse lint` is the only license-line check. `npm run verify` fails when the `reuse` tool is missing. The commit hook refuses a commit when `reuse`, Ruff, ShellCheck or shfmt is missing. Install them, and `diff-cover` for a full `npm run verify`, with `npm run tools:python`. It makes a `.venv` and installs `requirements-dev.txt` with `pip --require-hashes`; that file pins each tool and every dependency by hash. Raise a pin with the `uv pip compile` command in its header. The cloud session hook `.claude/hooks/session-start.sh` installs from it.

To add top matter to a new file:

1. Run `npm run headers:fix -- path/to/file`. It adds the license lines, the correct `@module` and a stub.
2. Replace each `TODO` line with what the file really does. The check fails until you do.

## Scripts

`package.json` is the one list of scripts. A shell, Python, TypeScript or JavaScript file under `scripts/`, `tools/`, `design/`, `ml_pipeline/` or `analysis/` must meet one of three tests. A `package.json` script runs it, a file that one runs imports it, or `HELPERS` in `scripts/check_scripts.ts` names it with the program that imports it.

To add a script:

1. Put a checks or admin script in `scripts/`. Put a developer tool in `tools/`. Give it top matter like any source file.
2. Add a `package.json` script for it, named `area:action` (`db:check`, `perf:load`). Pass arguments after `--`, as in `npm run perf:check -- 80`.
3. Delete a one-off job after it runs. Git history keeps it, and [the changelog](CHANGELOG.md) says what it did.
4. Keep scripts written during analysis or a chat session out of the repo, unless they get a `package.json` script.
5. Run a new `check:*` script from `scripts/verify.sh` with `npm run --silent check:<name>`. If the gate runs it another way (`check:api` runs as a test in `npm test`), list it in `NOT_IN_VERIFY` in `scripts/check_scripts.ts` with where it runs. `npm run check:scripts` fails on a `check:*` script that is in neither place, and on an entry the gate already runs.

| Check                                                                                | Command                                 | Runs in                                                                                          |
| ------------------------------------------------------------------------------------ | --------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Every script file is listed                                                          | `npm run check:scripts`                 | `npm run verify`, `git commit`                                                                   |
| Every link and heading anchor in the markdown files resolves (remark-validate-links) | `npm run check:links`                   | `npm run verify`, `git commit`                                                                   |
| Format: Prettier for all of those, ESLint (gts) for TypeScript and JavaScript        | `npm run format:check`                  | `npm run verify`, `git commit`                                                                   |
| Python lint and format (Ruff, `ruff.toml`)                                           | `npm run lint:py`                       | `npm run verify`, `git commit`                                                                   |
| Shell lint and format (ShellCheck, shfmt)                                            | `npm run lint:sh`                       | `npm run verify`, `git commit`                                                                   |
| Unused files, exports and dependencies (knip, `knip.json`)                           | `npm run lint:dead`                     | `npm run verify`                                                                                 |
| API contract is current and passes Redocly (`openapi.json`, `redocly.yaml`)          | `npm run check:api`, `npm run lint:api` | `npm test` (`test/api_contract.test.ts`), `npm run verify` (Redocly), `git commit` (`check:api`) |
| All of the above                                                                     | `npm run lint`                          | by hand                                                                                          |

## Formatting

TypeScript and JavaScript follow Google's style guide through [gts](https://github.com/google/gts) 7.0.0, with every gts rule on. `eslint.config.js` holds the gts 7.0.0 rules, copied from gts's `build/src/index.js` under its Apache-2.0 license, and runs them on ESLint 10 with Prettier. gts 7.0.0 declares ESLint 9, which reached end of life on 2026-08-06 (eslint.org/version-support, read 2026-10-31), and its ESLint 10 update (google/gts PR #959) is not released. When a gts release supports ESLint 10, go back to `import gts from 'gts'` and delete the copy. It covers the server, tests, scripts and the web app. Each other language has one formatter on its default settings. To fix every file, run `npm run format`. To report what is left, run `npm run format:check`.

- **ESLint:** it runs the gts rules plus typescript-eslint's stable `recommended-type-checked` and `stylistic-type-checked` presets (recorded as the owner's choice on 2026-10-31, because typescript-eslint releases every week and gts has had no release since 2025-12-15; the strict tier is still open), and the commit hook runs them. The web app's `.tsx` files also run `eslint-plugin-react-hooks` 7.1.1's recommended rules and `eslint-plugin-jsx-a11y-x` 0.2.0's recommended accessibility rules (the es-tooling fork, because `eslint-plugin-jsx-a11y` 6.10.2 declares ESLint 9 at most; go back to it once a release supports ESLint 10, jsx-eslint/eslint-plugin-jsx-a11y issue #1075). A box that scrolls takes `tabIndex={0}` with `role="region"` and a name, and the label rule knows the `portal/components/ui` controls. `eslint.config.js` lists each departure from gts and why: type information from the project service, this repo's ignore list, node:test calls allowed without `await`, underscore names allowed unused, and `no-explicit-any` as a warning until stage 3 of the gts adoption. Errors that existed when the presets were turned on are listed in `eslint-suppressions.json` (ESLint's bulk suppressions, `eslint --suppress-all`), so they do not block a commit and every new line must pass. A change that fixes listed errors runs `npx eslint --prune-suppressions .` in the same commit, so the list only shrinks. Never add to it by hand or with `--suppress-all`.
- **Prettier:** it formats every TypeScript, JavaScript, JSON, CSS, Markdown and YAML file. `.prettierrc.json` holds the four gts values: single quotes, no spaces inside braces, trailing commas everywhere and no parentheses around a single arrow parameter. `package-lock.json` holds the exact Prettier version, because its patch releases can change output; an upgrade that changes output is formatted in the same commit. `.prettierignore` lists the generated, vendored and data files that keep their own layout.
- **Compiler flags:** `tsconfig.json` uses the gts flags, except `module: commonjs`, `composite` and `outDir`. This repo runs on ES modules (`NodeNext`), and the gts `commonjs` setting would stop the build.
- **TypeScript versions:** `typescript` in `package.json` points at TypeScript 6 (`@typescript/typescript6`), because typescript-eslint (which the gts rules need) accepts TypeScript below 6.1 only (typescript-eslint 8.72.1 peer range, npm registry 2026-10-30). `scripts/check_headers.ts` reads its syntax trees from the same package, because the TypeScript 7.0 package exports no compiler API outside `unstable/` paths (typescript-go README: "API: not ready", read 2026-10-30). `@typescript/native` holds TypeScript 7, and `npm run typecheck` calls it directly. Remove both aliases when typescript-eslint supports TypeScript 7 and TypeScript 7 ships a stable compiler API.
- **Python and shell:** Ruff formats Python at 80 columns (`ruff.toml`), to match Prettier's width. shfmt formats shell scripts.
- **Web app browsers and focus:** the web app is built for the oldest browsers Tailwind CSS 4 supports, Chrome and Edge 111, Safari 16.4 and Firefox 128 (tailwindcss.com/docs/compatibility, read 2026-10-31). `portal/vite.config.ts` sets that as the build target. Every focusable control shows the USWDS focus outline from `portal/index.css` (0.25rem in the focus color), so no control uses `outline-hidden`; the page body `#main` is the one exception, because it is not a control. Placeholder text uses the muted text color (9.6:1 on white; WCAG 2.1 SC 1.4.3 asks 4.5:1). Hover styles apply only on devices that can hover, Tailwind 4's default.
- **Blame:** the commits that formatted or renamed the whole repo are in `.git-blame-ignore-revs`. Run `git config blame.ignoreRevsFile .git-blame-ignore-revs` once so `git blame` skips them.

## Names

- Name files and folders in snake_case with plain words, such as `access_settings.ts` or `policy_chat/`. Name a test file after the file it tests, then add `.test.ts`.
- Get the owner's approval before you make or rename a name a person reads: a file, folder, table, column, setting, permission id, audit action, route, `package.json` script, business rule prefix or source file. Ask while the work is under way, not later through the backlog. The owner decided this split on 2026-11-08.
- Internal code names (functions, types, local constants, test names) follow these rules without asking.

## API contract

`openapi.json` is the platform's OpenAPI 3.2.1 contract, built from the routes. The GSA API Standards ask for public documentation and an OpenAPI file. NIST SP 800-228 asks for a spec in a standard language (REC-API-2), request and reply schemas with field rules (REC-API-3, REC-API-5), and validation of every request and reply before business logic (REC-API-13).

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
- `.github/workflows/verify.yml` runs `npm run verify` only when started by hand (GitHub Actions `workflow_dispatch`, owner decision 2026-11-09: no job had started since the billing stop of 2026-11-07, and push runs that never start only added red checks; older runs on the same branch are cancelled), split into `npm run verify -- checks`, three `npm run verify -- tests <part>/3` jobs on Postgres 18.6 with coverage, and a job that sends the three lcov reports to Codacy and then runs the changed-line check on them. `.circleci/config.yml` runs the same jobs on CircleCI on each push (CircleCI's GitHub app, the same `npm run verify` steps, the same Postgres image digest, tool versions read from the same files). Both coverage jobs send coverage with `npm run ci:codacy-coverage` (`scripts/codacy_coverage.sh`), which pins the Codacy coverage reporter by version and SHA-512 and does nothing when `CODACY_PROJECT_TOKEN` is unset; the token is a repository secret on GitHub and a project environment variable on CircleCI. Codacy's official CircleCI orb (codacy/coverage-reporter 14.1.3, read 2026-11-08) is not used: it runs an unpinned `get.sh` with no checksum, and its `cut -d',' -f1` sends only the first report. Codacy's pull request gate fails on any new issue at Info or above and on changed-line coverage under 90 percent, the same limit as the changed-line check (set on Codacy on 2026-11-08). A pull request merges when either service's run is green on its head commit and neither is red; a run that GitHub or CircleCI did not start (billing, spending limit, credits) is no result. Two services run because each has stopped for billing: GitHub Actions on 2026-10-25 and again on 2026-11-07 ("recent account payments have failed or your spending limit needs to be increased", run 42394381667), CircleCI when its credits ran out on 2026-11-01. Only when neither can run does a Claude Code session run the gate on the head commit: it starts Docker (`dockerd`), runs the pgvector Postgres image at the digest both configs pin with `POSTGRES_HOST_AUTH_METHOD=trust` on port 5432, runs `npm run verify -- checks` and then `npm run verify -- tests 1/3`, `2/3` and `3/3` one after another with `TEST_DATABASE_URL=postgres://postgres@localhost:5432/postgres` (one full run at once ran out of memory in a session on 2026-11-07), and posts one PR comment with the head commit, the runner and the test counts. A failed check or test is never a reason to change runners. Codacy's review of the pull request runs on every path. `npm run verify -- tests 1/3` still runs one part of the tests with Node's `--test-shard`, and `npm run verify -- checks` runs every step but the tests.
- `npm run test:coverage` runs the tests under c8 (test files left out), which reads V8's coverage through the source maps tsx writes, so lines are TypeScript lines. A full `npm run verify` always runs it and writes `coverage/lcov.info`, then its `coverage-check` step runs diff-cover and fails when the lines a branch adds or changes, compared with `origin/main`, are under 90 percent covered. The gate is on changed lines because a project-wide number hides untested new code; 90 percent is the lower limit per change in the Google Testing Blog post "Code coverage best practices" (August 2020). It needs `diff-cover` (`pipx install diff-cover`) and no outside service or secret. `npm run verify -- tests 2/3 coverage/part-2.lcov` runs one part and writes its report there.
- `test/pg.contract.test.ts` also runs against this server, in the database named in the URL.
- `test/agency_separation.test.ts`, `test/db.migrations.test.ts` and `test/restart.test.ts` use the embedded database on purpose and ignore the variable.

### Self-hosted runner

GitHub does not bill self-hosted runner minutes ([GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions), read 2026-11-08). `scripts/ci_runner_setup.sh` turns one Ubuntu 24.04 machine into the runner for every `verify.yml` job. The repository variable `QCP_RUNNER` picks the runner: empty or unset runs the jobs on GitHub's `ubuntu-24.04`, and `qcp-ci` runs them on the machine with that label. One runner takes one job at a time, so the 5 jobs run one after another.

To set it up:

1. In Oracle Cloud, create an Always Free virtual machine: image Ubuntu 24.04, shape VM.Standard.A1.Flex (Ampere A1). Add your SSH key.
2. In GitHub, open the repository's Settings, then Actions, then Runners, then New self-hosted runner. Copy the token from the `--token` line. It works for one hour.
3. Copy the script to the machine and run it with the token:

   ```sh
   scp scripts/ci_runner_setup.sh ubuntu@<machine address>:
   ssh ubuntu@<machine address> sudo bash ci_runner_setup.sh <token>
   ```

   It installs Docker and the runner, then starts the runner as a service. The runner shows as Idle on the Runners page. Running the script again skips the steps that are done.

4. In GitHub, open Settings, then Secrets and variables, then Actions, then Variables. Add the repository variable `QCP_RUNNER` with the value `qcp-ci`.
5. Push a commit. The run shows whether the billing stop also blocks self-hosted jobs. If the jobs wait or fail to start, delete the variable to go back to hosted runners.

The runner updates itself. The machine's runner user `qcp-ci` is in the docker group. Through sudo it may run only `apt-get` as root, set in `/etc/sudoers.d/qcp-ci` (mode 0440, checked with `visudo -cf`). On this runner the Chromium step in `verify.yml` asks Playwright for the missing system packages (`install-deps --dry-run`) and installs them with `sudo apt-get`. It does not use `--with-deps`, which runs `sudo -- sh -c`. Both the docker group and `apt-get` as root can still be used to gain full root on the machine, so the runner serves this private repository only.
