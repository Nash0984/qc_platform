<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# Backlog

Defects found outside the file being changed. Each entry names the file and line.

- `server/domain/model_sources.ts`, `record()`: rejects a name after its record ended, and the message tells the user to end the old record first. Found 2026-10-21.
- `Nash0984/JAWNmono1` (retired repo), remote branches `dependabot/docker/node-26-alpine`, `dependabot/npm_and_yarn/esbuild-0.28.2`, `dependabot/npm_and_yarn/postcss-8.5.15`, `dependabot/npm_and_yarn/radix-ui/react-navigation-menu-1.2.15`, `dependabot/npm_and_yarn/radix-ui/react-tabs-1.1.14`, `dependabot/npm_and_yarn/testing-library/react-16.3.3`: Dependabot ran in this repo. The owner allows no automatic jobs in his repos. Repo is retired, no action needed. Found 2026-10-21.

## Security findings not yet fixed (2026-10-21)

- SEC-002 `gts` pulls `tmp` (dev only). Update or drop `gts`.
- SEC-003 `tailwindcss` pulls `braces` (portal build only).
- SEC-006 `server/routes/gate.ts`: no global rate limit. 4 of 387 routes are limited. Needs a new setting name in `server/config.ts`.
- SEC-007 `server/domain/notify/providers.ts:56-66`: webhook signature has no replay window.
- SEC-009 `server/routes/gate.ts:38`: CSP `style-src 'unsafe-inline'`.
- SEC-010 `server/auth/service.ts` near line 922: API keys have no expiry.
- SEC-012 `scripts/scan_secrets.ts:36-39`: the file list skips `.htm`. The allow pattern skips any line holding example, placeholder, changeme, demo or dummy. `gate.ts:148` holds dead code.
- SBOMs lack supplier and hashes (CISA 2026 Minimum Elements).

## Docs and copy

- `docs/NIST_800_53_MAP.md`: 9 control titles differ from the OSCAL 5.2.0 catalog (AC-11, AT-2, AU-6, CP-10, IA-2, IA-8, SC-5 shortened; AU-10 and CA-8 are not in the Moderate baseline).
- `server/domain/security_review.ts` header and `server/auth/service.ts` `localSignInRefusal` still say "State" where the copy standard wants "jurisdiction".
- "tenant" appears in `docs/AUTH0.md`, `AUTH_DESIGN.md`, `CHANGELOG.md`, `DATABASE.md`, `OKTA.md`, `PROVISIONING.md`, `TEST_MAP.md` and 7 research files.
- Proposed rule 91 FR 37837 (SNAP admin cost share 50 to 25 percent from FY2027) is unverified.
- `server/config.ts` near line 388 cites a FedRAMP baseline workbook that could not be read.
- A-67: no id found in the repo. 7 CFR 272.1(f) 3-year retention is confirmed; `settings/rules/snap-procedure.json` holds 36 months.
- `test/letters.verify.test.ts`: all 6 tests pass but the process does not exit (an open handle keeps it alive), also on main db248fb. Runs need `--test-force-exit` until the handle is closed.
- `README.md` line 11: `cd web && pnpm install` names a folder that no longer exists; the web app is in `portal/`.
- Portal styling overlap (known, decided visually later): USWDS classes appear 339 times in 45 files; Tailwind 3.4.1 with Radix and shadcn appears in 11 files. Other design systems are likely in other places (old `web/` screens on the 2026-10-16 branches, `design/`, docs) and need an inventory before a choice.
- "this state" in staff error messages, which the copy standard replaces with "agency": `server/auth/break_glass.ts:38`, `server/domain/staff.ts:63`, `server/domain/letters.ts:160`, `server/domain/callcenter.ts:57`.
- `npm run lint:dead` (knip 6.38.0) prints a configuration hint: `.css` in `portal` is excluded by the project pattern in `knip.json`, so imports inside CSS files are not followed.
- `package.json:81` pins `eslint` 9.39.5. `npm ci` (2026-10-23) warns: "This version is no longer supported." The npm registry lists 10.13.0 as current. Upgrade and check `eslint.config` against the ESLint 10 migration guide.
- No file names the DOJ False Claims Act settlements over SNAP QC (Texas $15M 2019, Florida $17.5M 2021, Tennessee $6.85M 2021, Mississippi $5M 2020, Louisiana $3.9M 2020, a consultant $751,571 2019; justice.gov/usao-edwa press releases). They describe QC results changed to lower error rates. Check that the audit trail and supervisory review screens show every change to a finding, with who and when, and cite these cases in `docs/` where the audit trail is explained.
