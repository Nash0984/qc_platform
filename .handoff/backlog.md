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
- `README.md` line 11: `cd web && pnpm install` names a folder that no longer exists; the web app is in `portal/`.
- Portal styling overlap (known, decided visually later): USWDS classes appear 339 times in 45 files; Tailwind 3.4.1 with Radix and shadcn appears in 11 files. Other design systems are likely in other places (old `web/` screens on the 2026-10-16 branches, `design/`, docs) and need an inventory before a choice.
- "this state" in staff error messages, which the copy standard replaces with "agency": `server/auth/break_glass.ts:38`, `server/domain/staff.ts:63`, `server/domain/letters.ts:160`, `server/domain/callcenter.ts:57`.
- `npm run lint:dead` (knip 6.38.0) prints a configuration hint: `.css` in `portal` is excluded by the project pattern in `knip.json`, so imports inside CSS files are not followed.
- `package.json:81` pins `eslint` 9.39.5. `npm ci` (2026-10-23) warns: "This version is no longer supported." The npm registry lists 10.13.0. The lint rules in `code_style_guide.js` import `gts`, and gts 7.0.0 (latest) needs `eslint ^9.37.0`. The upgrade waits for a gts release that supports ESLint 10.
- `docs/ARCHITECTURE.md:11` describes the audit chain (`server/audit/chain.ts`) but names no SNAP QC integrity case. DOJ settled False Claims Act cases over SNAP QC with Texas ($15M, 2019), Mississippi ($5M, 2020, DOJ Office of Public Affairs), Louisiana ($3,984,254, 2020), Florida ($17.5M, 2021), Tennessee ($6,854,416, 2021) and a consultant ($751,571, 2019). 7 U.S.C. 2025(c)(1)(B)(ii) requires debarment for knowingly false QC information. Check that the audit trail and supervisory review screens show every change to a finding with who and when, and cite these cases there.
- `portal/lib/api.ts:269` `fmtD` formats with `timeZone: 'UTC'` and is called on both date-only values and timestamps (about 25 places, such as `portal/pages/alerts.tsx:207`, `portal/pages/access_reviews.tsx:141`). A timestamp from the evening shows the next day. Split into a date-only formatter and a timestamp formatter in the computer's zone.
- `server/domain/hearings.ts:301` `Number(h.frozen_benefit)` turns a null into 0, which would read as "hold the benefit at $0". Only the insert code (`hearings.ts:230`) stops a null today. Add a database CHECK that `aid_pending <> 'active' OR frozen_benefit IS NOT NULL`.
- `server/domain/hearings.ts` refusal messages ("no permission to view hearings" and the other `deny` reasons) do not say what to do, which `docs/COPY_STANDARD.md` requires for errors. Rewrite them together.
- `test/error_rate_data.test.ts` compares rate values with the stored FNS and FNA tables without the jurisdiction name, so a swap between two jurisdictions (other than Pennsylvania) passes. Comparing by name needs a code-to-name list. `reference_data/jurisdictions.json` holds 14 of the 53 SNAP QC jurisdictions, and `portal/pages/eligibility_system.tsx:105` keeps its own `STATES` list. Add the other 39 to `reference_data/jurisdictions.json`, read the names from it in the page and the test, and compare name-and-value pairs.
- 26 places in `test/*.ts` use "State" as the general idea in test titles and comments (for example `test/api_docs.test.ts:37`, `test/cost_share.verify.test.ts:97`, `test/notify.verify.test.ts:222`, `test/ops.verify.test.ts:134`). Change each to "jurisdiction" or "agency".
