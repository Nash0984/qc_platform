# Conventions

## Top matter on every source file

Every source file (`src/`, `test/`, `web/src/`, `scripts/`, `tools/`) starts with the same block. It follows the published [REUSE specification](https://reuse.software/spec/) for the license lines and [JSDoc/TSDoc](https://tsdoc.org/) tags for the rest.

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

SQL files use `-- ` lines, and Python and shell files use `# ` lines, in the same order. A shebang stays on line 1.

Rules:

- `@module` is the path below its source root with no extension: `src/domain/identity.ts` is `domain/identity`, `test/headers.test.ts` is `headers.test`, `scripts/scan-secrets.ts` is `scripts/scan-secrets`.
- `@file` says what the file is for today. When what a file does changes, change its header in the same commit.
- `Access:` must name every permission the file checks. The checker compares it with the permission ids in `config/policy/base.json` and fails if the code uses one the header does not mention.
- Never invent an `@see`. No reference is better than a wrong one. The checker fails any `@see` spec id (prefixes DB, DE, DO, DQ, S, X) that is not a row or section in `config/spec/row-ids.json`, and any `HG-` gate id not in `config/policy/base.json`. Other codes (NIST controls such as AC-2, forms such as FNS-380) are not checked. `config/spec/row-ids.json` is a snapshot of the spec's first-cell row ids: refresh it when rows are added or renumbered.
- `Data handled:` must name every kind of personal data the code touches. The checker reads the code's syntax tree (comments, JSX text and sentence strings do not count) and fails a file that uses SSN, date-of-birth, address, name or income fields without naming that kind. Tests use synthetic data and are not checked. Whether `@file` still describes the code can only be judged by a reader.
- `web/src/components/ui/` is copied shadcn/ui code. It keeps its own MIT license (see `REUSE.toml`) and has no top matter.
- Files that cannot hold a comment (JSON, Markdown, CSS) and project assets are covered by `REUSE.toml`.

## How it is enforced

| Where | What runs |
|---|---|
| `npm test` | `test/headers.test.ts` fails on any missing, wrong or stale `@file`, `@module`, `@see`, `Data handled` or `Access` line |
| `npm run verify` | the same check, then `reuse lint` for the license lines. `reuse lint` is the only license-line check, so verify fails when the `reuse` tool is missing (`pipx install reuse`) |
| `git commit` | `.githooks/pre-commit` runs the check (turn on once with `npm run hooks`) |

For a new file, run `npm run headers:fix -- path/to/file`. It adds the license lines and the correct `@module`, and a stub whose `TODO` lines fail the check until a person fills them in with what the file really does.

## Copy standard

Everything a person reads follows [COPY_STANDARD.md](COPY_STANDARD.md). Review new and changed text against it in the same change.
