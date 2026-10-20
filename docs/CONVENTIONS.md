# Conventions

## Top matter on every source file

Every source file git tracks starts with the same block, wherever it sits: TypeScript, JavaScript, SQL, Python, shell (including a git hook with no extension but a shebang), CSS and HTML. It follows the published [REUSE specification](https://reuse.software/spec/) for the license lines and [JSDoc/TSDoc](https://tsdoc.org/) tags for the rest.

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

SQL files use `-- ` lines, and Python and shell files use `# ` lines, in the same order. CSS uses one `/* ... */` block and HTML one `<!-- ... -->` block holding the license lines and the tags, with `*` before each line. A shebang stays on line 1.

Rules:

- `@module` is the path below its source root with no extension: `server/domain/identity.ts` is `domain/identity`, `test/headers.test.ts` is `headers.test`, `scripts/scan_secrets.ts` is `scripts/scan_secrets`.
- `@file` says what the file is for today. When what a file does changes, change its header in the same commit.
- `Access:` must name every permission the file checks. The checker compares it with the permission ids in `settings/policy/base.json` and fails if the code uses one the header does not mention.
- Never invent an `@see`. No reference is better than a wrong one. The checker fails any `@see` spec id (prefixes DB, DE, DO, DQ, S, X) that is not a row or section in `settings/spec/row-ids.json`, and any `HG-` gate id not in `settings/policy/base.json`. Other codes (NIST controls such as AC-2, forms such as FNS-380) are not checked. `settings/spec/row-ids.json` is a snapshot of the spec's first-cell row ids: refresh it when rows are added or renumbered.
- `Data handled:` must name every kind of personal data the code touches. The checker reads the code's syntax tree (comments, JSX text and sentence strings do not count) and fails a file that uses SSN, date-of-birth, address, name or income fields without naming that kind. Tests use synthetic data and are not checked. Whether `@file` still describes the code can only be judged by a reader.
- Third-party files keep their own authors and license and get no top matter. `REUSE.toml` is the one list of them: shadcn/ui (`portal/src/components/ui/`), the ml-pipeline guard (`ml_pipeline/guard.py`) and the snap_qc delivery lists (`settings/screening/giannella-snap-qc/`). The checker reads that list through `reuse lint --json`, so it never keeps a copy.
- Files that are not source code (data, documentation, images, JSON and project configuration) get their license lines from `REUSE.toml`. The checker fails a source file that `REUSE.toml` also covers, so each file has one place to keep current.
- Build output (`public/`) is not committed. `npm run build` writes it.

## How it is enforced

| Where            | What runs                                                                                                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`       | `test/headers.test.ts` fails on any missing, wrong or stale `@file`, `@module`, `@see`, `Data handled` or `Access` line                                                       |
| `npm run verify` | the same check, then `reuse lint` for the license lines. `reuse lint` is the only license-line check, so verify fails when the `reuse` tool is missing (`pipx install reuse`) |
| `git commit`     | `.githooks/pre-commit` runs the check (turn on once with `npm run hooks`)                                                                                                     |

For a new file, run `npm run headers:fix -- path/to/file`. It adds the license lines and the correct `@module`, and a stub whose `TODO` lines fail the check until a person fills them in with what the file really does.

## Scripts

`package.json` is the one list of scripts. Every shell, Python, TypeScript or JavaScript file under `scripts/`, `tools/`, `design/` or `ml_pipeline/` is run by a `package.json` script, imported by one that is, or named in `HELPERS` in `scripts/check_scripts.ts` with the program that imports it.

1. Put a new script in `scripts/` (checks and admin jobs) or `tools/` (developer tools). Give it top matter like any source file.
2. Add a `package.json` script for it, named `area:action` (`db:check`, `perf:load`). Pass arguments after `--`: `npm run perf:check -- 80`.
3. A one-off job is deleted after it runs. Git history keeps it, and `docs/CHANGELOG.md` says what it did.
4. Scripts written during analysis or a chat session stay out of the repo unless they get a `package.json` script.

| Check                                                                         | Command                                 | Runs in                                                                                          |
| ----------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Every script file is listed                                                   | `npm run check:scripts`                 | `npm run verify`, `git commit`                                                                   |
| Format: Prettier for all of those, ESLint (gts) for TypeScript and JavaScript | `npm run format:check`                  | `npm run verify`, `git commit`                                                                   |
| Python lint and format (Ruff, `ruff.toml`)                                    | `npm run lint:py`                       | `npm run verify`, `git commit`                                                                   |
| Shell lint and format (ShellCheck, shfmt)                                     | `npm run lint:sh`                       | `npm run verify`, `git commit`                                                                   |
| Unused files, exports and dependencies (knip, `knip.json`)                    | `npm run lint:dead`                     | `npm run verify`                                                                                 |
| API contract is current and passes Redocly (`openapi.json`, `redocly.yaml`)   | `npm run check:api`, `npm run lint:api` | `npm test` (`test/api_contract.test.ts`), `npm run verify` (Redocly), `git commit` (`check:api`) |
| All of the above                                                              | `npm run lint`                          | by hand                                                                                          |

Ruff, ShellCheck and shfmt are Python-packaged tools, installed like `reuse`: `pipx install ruff shellcheck-py shfmt-py`. knip and Prettier are dev dependencies. The commit hook refuses a commit when any of Ruff, ShellCheck, shfmt or `reuse` is missing, so no check is skipped.

## Formatting

TypeScript and JavaScript follow Google's style guide through gts 7.0.0 (https://github.com/google/gts), with every gts rule on. `code_style_guide.js` loads the gts rules for ESLint and Prettier and covers the server, tests, scripts and the web app. Each other language has one formatter on its default settings.

- ESLint runs the gts rules, and the commit hook runs them. `code_style_guide.js` lists the departures from gts and why: type information from the project service, this repo's ignore list, node:test calls allowed without `await`, underscore names allowed unused, and `no-explicit-any` as a warning until stage 3. `npm run format` fixes what can be fixed automatically and `npm run format:check` reports the rest. The rules include strict equality, `const` where a value never changes, no unawaited promises and no `any`.
- Prettier formats every TypeScript, JavaScript, JSON, CSS, Markdown and YAML file. `.prettierrc.json` holds the four gts values: single quotes, no spaces inside braces, trailing commas everywhere and no parentheses around a single arrow parameter. Prettier is pinned to an exact version in `package.json`, because its patch releases can change output.
- The compiler flags in `tsconfig.json` are gts's, except `module: commonjs`, `composite` and `outDir`. This repo runs on ES modules (`NodeNext`), and gts's `commonjs` setting would stop it building.
- `typescript` in `package.json` points at TypeScript 6 because typescript-eslint, which gts needs, cannot run on TypeScript 7. `@typescript/native` holds TypeScript 7, and `npm run typecheck` calls it directly. Remove both aliases once typescript-eslint supports TypeScript 7.1.
- Ruff formats Python at 80 columns (`ruff.toml`), to match Prettier's width. shfmt formats shell scripts.
- `.editorconfig` sets UTF-8, LF line endings, a final newline and two-space indents (four for Python) for editors and for files no formatter covers.
- `.prettierignore` lists generated, vendored and data files that keep their own layout: lock files, `public/`, `data/`, `test/data/`, the copied upstream screening lists, `research/` and the SQL migrations.
- Run `npm run format` to fix every file. The commit that applied the formats to the whole repo is listed in `.git-blame-ignore-revs`, so `git blame` skips it (`git config blame.ignoreRevsFile .git-blame-ignore-revs`).

## Names

- Files and folders use snake_case made of plain words: `access_settings.ts`, `policy_chat/`. A test file keeps the name of the file it tests, then `.test.ts`.
- Variables and functions use camelCase, types and classes use PascalCase, constants use UPPER_SNAKE_CASE. gts has no rule for names, so a person checks them in review.
- The owner approves every new or renamed file, folder, permission id, table and setting name before it is made.

## API contract

`openapi.json` is the platform's OpenAPI 3.2.1 contract, built from the routes. The GSA API Standards ask for public documentation and an OpenAPI file; NIST SP 800-228 asks for a spec in a standard language (REC-API-2), request and reply schemas with field rules (REC-API-3, REC-API-5), and validation of every request and reply before business logic (REC-API-13).

1. A route declares `schema` with zod: `params`, `querystring`, `body`, and `response` by status code. The same schemas validate the request and the reply at runtime and build the contract, so the two cannot differ.
2. Each operation has an `operationId` named `area.action` (`cases.assign`), a one-line `summary` in plain words, and the tag of its area. A route with no `tags` gets its area's tag from its path (`server/api/openapi.ts`).
3. Errors use the shared `Error` schema and responses in `server/api/openapi.ts`: `{error, message}`, where `error` is a stable code.
4. Security follows the gate: the public list lives once in `isPublicPath` (`server/api/openapi.ts`), and the gate reads it.
5. After a route change, run `npm run api:spec` and commit `openapi.json`. `npm run check:api` and `test/api_contract.test.ts` fail when the file is out of date, and `npm run lint:api` runs Redocly CLI with the rules in `redocly.yaml`.
6. The checked-in file names no State. A deployment fills in its own name, contact and address when it serves `/api/openapi.json` and `/api/docs`. A State turns both off with `apiDocs.public: false`.

## State settings

A behaviour a State may tune is a setting, never a constant. The first example is the `qcSafeguards` block in `server/config.ts` (sample wall, rule bound, error label).

1. Add the field to the right block of `AgencyConfig` in `server/config.ts`, with a zod default that is the FNS-safe choice and bounds that stop a value below the legal floor.
2. Read it as `cfg.<block>.<field>` where it is used. Do not copy it into a constant.
3. Record the value a run used in its audit entry `detail` or its model card, so a reviewer can rebuild the run.
4. Name the rule the default comes from (CFR section, Handbook 310 section, or the published source) in the doc comment on the field.
5. Test three things: the default, a State override, and a refused value.
6. Before launch, schema changes for a setting go in `schema.sql`, which is edited in place and rebuilt (`docs/DATABASE.md`, "Schema files"). After the first database holds data that must be kept, they go in a new numbered migration and an applied file is never edited.

## Outbound calls

A deployment calls only the hosts in `outboundHosts` in its `deployment.json` (X-21.1). The default list is empty.

1. Send every outbound HTTP call through `guardFetch(cfg.outboundHosts)` in `server/outbound.ts`. A client that is not fetch (the SMTP mail server) calls `checkOutbound(url, cfg.outboundHosts)` first.
2. A library that takes its own fetch gets the same wrapper: openid-client `customFetch`, jose `customFetch`.
3. A host the deployment file itself names (an identity provider issuer, a hosted AI provider) is checked at start-up in `validateInvariants`. A host from the environment (SMTP_URL, SMS_GATEWAY_URL, SIEM_URL) is checked when its client starts.

## Copy standard

Everything a person reads follows [COPY_STANDARD.md](COPY_STANDARD.md). Review new and changed text against it in the same change.

## Running the tests

- `npm test` runs every test file on an embedded database (PGlite). Each file starts and migrates its own, about 4 seconds.
- Set `TEST_DATABASE_URL` to a Postgres server where the login may create databases (a local or throwaway server, never a hosted agency database). The tests then migrate one template database per schema version and give each test a copy made with `CREATE DATABASE ... TEMPLATE` (about 0.1 second). The copy is dropped when the test ends.
- The template (`qcp_tpl_` plus the schema fingerprint) stays on the server between runs. Templates for older schemas and copies left by crashed runs are dropped the next time a template is built.
- A full run takes about 567 seconds with `TEST_DATABASE_URL` set and about 992 seconds without it (2 CPUs). `npm run verify` allows 720 seconds with the variable and 1240 without.
- `test/pg.contract.test.ts` already used the same variable and also runs against this server, in the database named in the URL.
- To remove the template, run `DROP DATABASE` on the `qcp_tpl_` database on the test server. It is rebuilt on the next run.
- `test/agency_separation.test.ts`, `test/db.migrations.test.ts` and `test/restart.test.ts` use the embedded database on purpose and ignore the variable.
