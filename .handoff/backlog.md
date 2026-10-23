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
- Portal styling overlap (known, decided visually later): USWDS classes appear 339 times in 45 files; Tailwind 3.4.1 with Radix and shadcn appears in 11 files. Other design systems are likely in other places (old `web/` screens on the 2026-10-16 branches, `design/`, docs) and need an inventory before a choice.
- "this state" in staff error messages, which the copy standard replaces with "agency": `server/auth/break_glass.ts:38`, `server/domain/staff.ts:63`, `server/domain/letters.ts:160`, `server/domain/callcenter.ts:57`.
- `npm run lint:dead` (knip 6.38.0) prints a configuration hint: `.css` in `portal` is excluded by the project pattern in `knip.json`, so imports inside CSS files are not followed.
- `package.json:81` pins `eslint` 9.39.5. `npm ci` (2026-10-23) warns: "This version is no longer supported." The npm registry lists 10.13.0. The lint rules in `code_style_guide.js` import `gts`, and gts 7.0.0 (latest) needs `eslint ^9.37.0`. The upgrade waits for a gts release that supports ESLint 10.
- `docs/ARCHITECTURE.md:11` describes the audit chain (`server/audit/chain.ts`) but names no SNAP QC integrity case. DOJ settled False Claims Act cases over SNAP QC with Texas ($15M, 2019), Mississippi ($5M, 2020, DOJ Office of Public Affairs), Louisiana ($3,984,254, 2020), Florida ($17.5M, 2021), Tennessee ($6,854,416, 2021) and a consultant ($751,571, 2019). 7 U.S.C. 2025(c)(1)(B)(ii) requires debarment for knowingly false QC information. Check that the audit trail and supervisory review screens show every change to a finding with who and when, and cite these cases there.
- 26 places in `test/*.ts` use "State" as the general idea in test titles and comments (for example `test/api_docs.test.ts:37`, `test/cost_share.verify.test.ts:97`, `test/notify.verify.test.ts:222`, `test/ops.verify.test.ts:134`). Change each to "jurisdiction" or "agency".
- `npm run build` (2026-10-23) warns "Some chunks are larger than 500 kB after minification": `public/assets/index-*.js` is 935.51 kB and `pdf_viewer-*.js` 632.57 kB. Split the pages with dynamic `import()` per route (Vite code splitting) and keep the PDF viewer in its own chunk.
- The portal's jurisdiction pickers (`portal/pages/eligibility_system.tsx`, `portal/components/app/iee_schedules.tsx`) read `reference_data/jurisdictions.json` at build time, so a jurisdiction added in the app (the `jurisdictions` table) does not show there. A read route over `server/rules/store.ts:193` would serve both; its path needs a name.
- `portal/pages/rules/try_it.tsx:100` takes the jurisdiction as a 2-letter free-text box, so NYC cannot be entered; `portal/pages/rules/rule_display.ts:162` shows "State NYC" for the city; `portal/pages/rules/rules_list.tsx:202` filters only federal, state and office layers. All three read the rule `layer` values; make them pick from the jurisdiction list.
- Found while rewriting the docs (2026-10-23):
  - `server/routes/gate.ts:154`: the `/scim/v2/` check is dead because line 150 returns first.
  - `server/auth/federation.ts:692`: `trustIdpMfa` with `amr` skips the passkey rule for `phishingResistantRoles`.
  - `server/domain/account_watch.ts:816`: `locked_out` fires only for `auth.login` failures, not wrong authenticator or recovery codes; the `transferred` notice says "State's sign-in system" for admin changes.
  - `server/config.ts:160`: typo "A agency".
  - "State" used as the general idea in copy: `gate.ts:10,198`, `routes/scim.ts:115`, `provisioning.ts:99,214,335`, `scim.ts:580,1019`, `federation.ts:299`, `service.ts:124,246,336`.
  - `server/domain/second_look_service.ts:242,464`: reads `cases` with no `kind='qc'` filter, so QA reviews can be scored and listed.
  - `second_look_service.ts:229`: `scoreSampledCase` has no caller outside tests, so no HG-2 suggestion opens.
  - `server/domain/second_look_features.ts:196-199`: `homeless` reads `ew.homeless` directly, coding unverified. No dollar-year adjustment of the 2026-dollar thresholds, and no guard on `unc_rawben_rel_max` for ineligible households.
  - `server/domain/labelled_cases.ts`: `loadLabelledCases` has no caller. The scoring job (`runJob`) and `POST /monitoring/check` have no timer.
  - `server/iee/readers.ts`: the fixed-width and JSON-lines readers skip the header and trailer checks the delimited reader runs.
  - `docs/DATABASE.md:53`: the 7 CFR 272.8 wording needs the owner's check (rule says "shall maintain and use" a verification system, "may request" wage data; eCFR 2026-10-23).
  - `server/policy/permissions.ts:7`: `@see` says HG-1 to HG-11 and SOD-1 to SOD-6; settings hold HG-1 to HG-12 and SOD-1 to SOD-7.
  - `portal/pages/policy_chat.tsx:534`: `rounded-2xl` (16px) breaks the 0/2/4/8/pill radius rule.
  - `server/config.ts:109-117`: `brand.accent` checks USWDS membership only, not contrast. `portal/index.css` says contrast pairs are rechecked on a brand change; no script or test does it.
  - `server/domain/cases.ts`: a rule below the minimum evidence tier is listed (`provisional`) but not blocked at transmission.
  - `code_style_guide.js:10,65`: says `no-explicit-any` is a warning, but explicit `any` was removed on 2026-10-22 (54 grep matches remain).
  - `test/delaware.access.test.ts:5,7,9`: header describes a masked copy; the masking code was removed.
  - `docs/SECOND_LOOK_DESIGN.md:61` says M-25-21 treats the extra check list as high-impact; `docs/M-25-21_DETERMINATION.md` proposes it is not. The owner decides.
  - `server/domain/alerts.ts:39,62`: the hearing alert rules have no test.
  - `docs/LOAD_TEST.md`: list cases 95th percentile ran 2286, 1946 and 2087 ms against the 2000 ms line on a 2-core machine (2026-10-15: 1622 ms). Rerun on the target host before claiming a pass.
  - 3 broken links in vendored files under `settings/screening/giannella-snap-qc/` (`DATA_DICTIONARY.md`, `UPSTREAM_LISTS_README.md`), found by the doc link checker.
