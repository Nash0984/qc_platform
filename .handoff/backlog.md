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
- Found while reading the Better Government Lab sources and the JAWN repos (2026-10-23):
  - `server/domain/second_look_features.ts:146-189`: five more gaps against upstream feature code. No CPI step to 2026 dollars; total deductions leave out the standard and homeless deductions; `rawben_rel_max` uses the certified allotment, upstream the recomputed benefit; excess shelter is taken after the homeless deduction; no utility allowance swap at tier 2 and no standard medical deduction bump.
  - `settings/screening/giannella-snap-qc/`: lists come from snap_qc main `eedb3f5`. The v2.7.0 workbooks use branch `staging-v2.7` (`6e15d84`, later `b53f340`), which drops rules resting on reconstructed income and fixes the homeless and child-support deduction columns.
  - `server/domain/costshare.ts:14` and `settings/rules/snap-qc-liability.json:251`: the delay in 7 U.S.C. 2013(a)(2)(B)(iii) is not modelled (FY2025 rate times 1.5 at 20 or more moves the start to FY2029; FY2026 to FY2030), nor the choice of the FY2025 or FY2026 rate for FY2028. Delaware's FY2025 rate is 16.00 percent (FNA, June 24, 2026).
  - `server/domain/pre_approval.ts`: no exclusion rules (benefit under $100 cut reviews 25 percent and lost about 15 percent of errors in one jurisdiction), no ranking by expected error dollars, no review cap, no case stage, no time spent recorded.
  - `server/domain/second_look_service.ts:922-937`: the run report counts the share corrected. The Connecticut trial (AEA RCT 19325) measures dollars changed and the share changed above the tolerance.
  - `server/domain/second_look_fairness.ts`: no calibration check by group (observed error rate at the same score).
  - No error rate for denials and closures (CAPER, 7 CFR 275) anywhere in the platform.
  - Neon project `qc-platform` holds 971 rule records seeded 2026-10-16; the repo has 997. Reload from the repo.
  - Full check of `jawn-iee` (jawnarch main 5282692eb, 1,768 TypeScript files) as a neurosymbolic rules engine against `server/rules/` and `server/iee/`. Start from `research/rules-mining/replit-jawn-iee-findings.md`.
- `npm audit` (2026-10-23) reports 8 findings in existing dependencies, none from the link checker: zod below 4.6.6 (high, memory exhaustion; `package.json` pins ^4.6.5), fastify 5.12.2 to 5.12.5 (low, header validation), fast-uri and ip-address (moderate, transitive), and tmp, inquirer and external-editor through gts (no fix available). Upgrade zod and fastify, then rerun `npm audit`.
- `settings/screening/giannella-snap-qc/` is left out of `npm run check:links` because its files are copied unchanged from snap_qc; its 3 broken links are upstream's.
- Workflow walk of review 260001 (2026-10-23, all 7 stages, browser). Fixed on branch `workflow-defect-fixes-2026-10-25`: the finding form (nothing starts chosen, every item required), the computation sheet (cents shown, lines add up), `$1183` (shared `usd` with commas), document kind names, names in the work log, the upload file id in the Transmitted reason. Still open:
  - `server/domain/cases.ts:1053`: "Verification documents filed by element number" reads only the reviewer's own Filed or Missing marks in `d.docs`, not the documents uploaded on the case. A case with every mark on Filed and no uploaded document passes. An uploaded document carries no element number (`documents` table: kind, title, checklist item, period), so the check cannot match them. Decide: link an uploaded document to an element number (new column, needs an approved name), then require one per finding element.
  - `server/export/snapqcs.ts:121` and `:1897` in `server/domain/cases.ts` (line numbers as of 2026-10-23): the upload file holds the reviewer and supervisor as raw user ids (UUIDs), and no row carries the finding items 12 to 19 (element, nature, cause, discovery, verified, occurrence). Check both against the SNAP-QCS layout.
  - To-do tasks are fixed at intake, so a reviewer who finds earned income gets no employer or wage verification task. A client interview task can be marked Done with no contact logged.
  - Raw fact keys appear in the "Which fact?" list ("lives in state", "single game cash prize share cents").
  - Households of 18 or more (fixed on branch `snap-max-allotment-18-plus-2026-10-25`): FY2027 line 32 now caps at the flat $3,887 (`snap.param.tfp_18_plus`, 48 states and DC; the stored FY2027 page, 18+ row). The new figure is tier 2: no person has signed it off (`verifiedBy` is empty and the governing source says so), so the banner counts it among the figures not yet checked. When Graham signs it off, set tier 0 and fill `verifiedBy` and `verifiedAt`. The cap is a new `snap.l32` version from 2026-10-01 (a seeded database keeps old rows under their own keys). Still open: the flat 18+ figures for Alaska ($4,965 urban, $6,331 rural 1, $7,705 rural 2), Hawaii ($6,289), Guam ($5,729) and the Virgin Islands ($4,997) wait until the engine holds those jurisdictions' tables.
  - The Supervisory review panel says the app asks for the second sign-in step. It did not ask when sign-in was under a few minutes old.
- From a full read of snap_qc main `eedb3f5` and branch `staging-v2.7` (`b53f340`), 2026-10-24:
  - CPI step correction: upstream converts only the 6 dollar features to 2026 dollars (`floor(x × cpi2026 / cpiFY)`, CPI from `additional_data/year_data.csv`) and recomputes deductions with 2026 tables (standard, homeless $199, shelter cap $744). The two benefit ratios and the utility tier stay in review-year dollars (`features.R` lines 99-127, munging lines 845-882).
  - `server/domain/second_look_features.ts:191`: `bbce_state_i` reads the case's own `cert.bbce`. Upstream sets it per jurisdiction and year (share of cases with categorical eligibility at 0.5 or more, munging lines 991-994). Use `settings/rules/snap-state-bbce.json`.
  - `server/domain/second_look_features.ts:212-216`: `count_divisible_by_100` counts the certified amounts; upstream counts 28 QC-final fields (munging lines 1045-1050). The v2.6.0 and v2.7.0 workbooks drop rules that test it; drop them here too.
  - `server/domain/second_look_rules.ts` and `second_look_service.ts`: a case is flagged when any active rule fires. Upstream walks the rules in rank order until the review budget (`floor(budget × caseload)`) is full, with a fresh-share floor of 0.50 and a buffer up to 3 times the budget. Report precision at the matched workload.
  - `server/domain/second_look_train.ts:23-32,184-190,221-222`: the learner keeps rules on validation lift of 1.3 or more. Upstream admits rules with one Benjamini-Hochberg pass at a 10 percent false discovery rate plus at least 30 flagged cases, ranks on the training 99 percent Wilson lower bound, and never selects on hold-out data (findings section 1, winner's curse: rules picked at 0.20 delivered about 0.10).
  - Element lists report precision against one element; upstream findings section 6 says that reads about 2 times low. Show any-error precision beside it.
  - `docs/SECOND_LOOK_DESIGN.md`: name the national-only list as Delaware's default. Upstream `selection_v270.csv` shows national-only at or above blended for Delaware in both test windows (0.378 at 5 percent, 0.311 at 10 percent).
  - Exclusion rules: upstream settings to port are a 95 percent clean-rate bound, at least 25 cases, 5 times safer than the base, tested on held-out 2023 (findings section 23: a 0.98 clean-rate floor cuts 17.2 percent of the pile and keeps 95.6 percent of error dollars).
  - Upstream defects to report to the authors, not fix here: `DATA_DICTIONARY.md` is out of date on total deductions, `percent_abawd` and `total_error_amount`; `EXCL_..._v2.R` line 2 says 99 percent but uses z 1.645 (95 percent); `year_data.csv` labels FY2026 CPI 325.604 as October 2025, a month BLS did not publish.
- Policy chat passage ids are positions (`src:<document>#<number>` from `sourceChunks` in `server/domain/policy_chat/retrieval.ts`), and a stored exchange keeps only each passage's id and label (`server/domain/policy_chat/service.ts:429`), not its text or a hash. Any change to the chunker (this branch changed it) makes an old exchange's id point to different text. Nothing is live yet, so no real record is affected. Before go-live, store a hash of each passage text with the exchange, or put a short hash of the text in the id.
- "What counts as an active case in the QC sample?" does not find the 7 CFR 271 definition in the top 6 passages (it says "means"; the question says "counts as"). Marked as a todo in `test/policy_chat_retrieval.test.ts`. Measure more questions before changing the ranking.
- Source documents are lower-cased before chunking (`normalizeText` in `server/rules/sources.ts:70`), so the model and the reader see regulation text in lower case. Keep the stored case for display and match on the lower-cased copy.
- Audit trail gaps found by reading the code (2026-10-24, neurosymbolic and audit review):
  - `server/domain/cases.ts:1672` writes `case.clearance` with only `{decision, amendments}`. `freezeResult` (`cases.ts:1807`, called at `cases.ts:1653`) stores `input_hash`, `rule_trace` and `rule_set_hash` in `case_results`, but the audit chain does not commit to them. Put the frozen result's hashes in the clearance row's detail so the chain proves which inputs and rule set the cleared result used.
  - `server/domain/policy_chat/service.ts:441` records the provider and model name, passage ids and a hash of the computed values, but not a hash of the text sent to the model or the model's response id. A reviewer cannot prove which exact prompt produced an answer.
  - `server/domain/cases.ts:1212` writes `case.update` with the field names only (`{fields: keys}`), not the old and new values. Changes to findings, income and the authorized allotment cannot be rebuilt from the audit chain. See the DOJ settlement note above.
  - Z3 runs only in `test/smt_proof.test.ts`. The app writes the proof script (`server/rules/smt.ts`) but does not run Z3 on a case, so no audit row says a case's computation was proven.
- Portal `money()` (`portal/lib/api.ts`) and server `usd()` (`server/domain/lines.ts`) are two copies that must match. No test compares them: `api.ts` needs the browser's types, so the server's type check refuses a test that imports it. Put `money` in a plain module with no browser types (the name needs approval), then add a test that both give the same text for the same cents. Also open: `server/domain/case_file_pdf.ts:56` keeps its own `usd` that always prints two decimals ($1,183.00), so the printed case file reads differently from the screen ($1,183).
- 2026-10-25: the pre-commit hook on Node 22.22.0 prints "[SYNCKIT_GUARD_ORDERING] Warning: synckit: this Node rejected the worker environment" while Prettier or ESLint runs (`.githooks/pre-commit`). The repo pins Node 24 (`.nvmrc`); check whether the warning also appears on Node 24 and, if so, find which preload in `NODE_OPTIONS` causes it.
- 2026-10-30, PR #74 corrective action triggers (7 CFR 275.16(b)). Rule record fields that do not exist yet, each needs Graham's approval before it is added:
  - `server/domain/qc_rules.ts:82` (`BELOW_NEEDS_PERSON`) names `qc.cap.negative_error_trigger_pct` in code, because 275.16(b)(2) also covers "the causes of other errors/deficiencies detected through quality control", so a rate under 1 percent goes to a person. Move this to a field on the threshold record (for example a below-threshold outcome) and read it from there.
  - `server/domain/corrective_actions.ts:175`: the (b)(3) and (b)(5) items are bare facts in `qc.cap.state_level_action_required` (`settings/rules/snap-qc-procedure.json:2726-2729`). Facts carry no title or citation, so the result shows `label: null` and the test record's citation `7 CFR 275.16(b)`, not `(b)(3)` or `(b)(5)`. The (b)(3) label (FNA reviews, Government Accountability Office (GAO) audits, contract audits, major-change reports under 272.15, U.S. Department of Agriculture (USDA) audits) needs a record field to live in.
  - The (b)(4) active and negative items share one threshold record, so both show the same label; only the fact id tells them apart.
  - The fact `v.deficiency_identified_by_fns_gao_or_audit_not_isolated` uses "fns"; the agency name is now FNA. Renaming a fact id changes the record's input contract.
- 2026-10-30, found while fixing Codacy findings on PR #74:
  - `server/rules/evaluate.ts:82` builds `values` as a plain object, and `ref` checks `id in values` at `:87`. A rule id such as "constructor" or "toString" returns the Object.prototype value instead of evaluating the rule. Fix: make `values` a null-prototype object (`Object.create(null)`) or a Map. `server/domain/qc_rules.ts` already reads results through own properties only (`ownValue`).
  - `scripts/browser_check.py:24` and `scripts/role_sweep.py:41` hold two copies of `totp`. Keep one in a shared module both scripts import (the name needs approval).
