## 2026-10-21 letters: every letter and batch as a PDF, with a viewer

- Each letter is now a PDF. The PDF is made when the print batch is made and saved with a SHA-256 fingerprint in the new `letter_pdfs` table. It cannot be changed or deleted.
- New routes `GET /api/letters/:id/letter.pdf` and `GET /api/letter-batches/:id/letters.pdf`. Both need `letter:send` and access to the case. A letter not yet in a batch gets a fresh PDF that is not saved.
- Buttons: View letter (PDF) on each prepared letter and on each Mailed letters row, and View all letters in this batch (PDF) once a batch is made.
- The viewer opens as a dialog on the same page. It has page, zoom, download and print controls.
- Each saved letter PDF is a tagged PDF (Section 508) with title, language and the PDF/UA-1 marker. veraPDF 1.28.2 passes it in English, Spanish, Chinese and Arabic. The joined batch PDF loses the tags, so it is a printing copy only.
- The server needs the Playwright Chromium browser and Noto fonts. Without the browser, the routes answer 503 with a message to ask the administrator. See README, "Run it".
- Libraries: playwright-core 1.64.1 (makes the PDF), pdf-lib 1.17.1 (joins PDFs, adds the PDF/UA marker), react-pdf 11.0.0 with pdfjs-dist 6.3.289 (the viewer and its worker file).
- The extra test is in `test/delaware.letters.test.ts`.

## 2026-10-20 letters: Mailed letters tab, and open tabs stay in the address

- Letters has a new tab, Mailed letters. It lists letters that went out in a print batch, with the certified mail tracking number, the receipt date and any return.
- Each mailed letter has two buttons: Record certified mail and Mark as returned. Both open a short form. They need `letter:send`.
- New route `GET /api/letters/mailed`. It lists at most 200 letters, newest first, and only for cases the person may read.
- The open tab now shows in the address, for example `#/letters?tab=templates`. A refresh, a shared link and the Back button all return to the same tab.
- This applies to every page with tabs: Alerts, Case, Document checks, Fair hearings, Language access, Letters, Policy manual, System health, Payment error rate, Post-QA audits, QA follow-up, Reports, Rules and sources, Extra check list, Staff and Training.
- A tab the person is not allowed to see, or that does not exist, opens the first tab instead.
- The case page no longer remembers its tab in the browser session. The address does that now.
- The extra test is in `test/delaware.letters.test.ts`.

## 2026-10-20 letters: certified mail record

- Each letter can now hold a certified mail tracking number and the date on the return receipt.
- 7 CFR 275.12(g)(1)(ii) counts only certified mail with a return receipt toward a finding that a household refused to cooperate with a QC review.
- New route `POST /api/letters/:id/certified-mail`. It needs the `letter:send` permission and a letter that has been mailed.
- A return receipt date needs the tracking number first, and cannot be before the mailing date.
- Letters still go by mail only. Text and email reminders already follow each household's consent through the notification service.
- The Mailed letters tab (same date, below) now records it on screen.
- The extra test is in `test/delaware.letters.test.ts`.

## 2026-10-19 working rules: JAWN code may be copied in

- CLAUDE.md now allows copying JAWN code (the owner's own code). Before, JAWN was background reading only.
- Only the parts that work come across. Broken parts are cut. Each piece is fixed to this repo's names, headers and tests, with equivalence tests for carried-over behavior.
- Each commit names the JAWN source file and commit.
- Owner decision D-66, 2026-10-19.

## 2026-10-19 rules: proposing a change keeps the governing sources

- The rule change form now sends the governing sources of the version it started from. Before, every tier 0 and 1 proposal from the screen was refused (tracker item 110).
- The form shows those sources as a read-only list under "Governing sources". It cannot add or edit them yet.
- If a tier 0 or 1 rule has no governing sources, the form asks for a lower tier before sending.
- The server message for missing sources now says what is wrong and what to do. The code `governing_sources_required` is unchanged.
- The citation field error now shows beside the field. The dialog no longer reads the `layer` and `office` fields, which rules no longer have.
- The web build config uses `import.meta.dirname`, which removes a Vite warning about its future config loader.
- 2 new tests in `test/rulechanges.test.ts`. 18 focused rule change and source tests pass.

## 2026-10-19 Hearings: days to carry out a decision

- The default days to carry out a reversed or remanded hearing decision is now 10, down from 30.
- 7 CFR 273.15(c)(1) says an increase "shall be reflected in the household's EBT account within 10 days of the receipt of the hearing decision".
- An agency may still set more days in the hearing settings. The rule allows more days only to use the household's normal issuance cycle.
- The default of 3 continuances a hearing may get stays. It is an agency choice. 7 CFR 273.15 sets no federal limit on the number of postponements.
- A new test, `test/hearings.test.ts`, checks the 10-day default, the due date set when a reversed or remanded decision is approved, and an agency's own saved number. It runs through the API as the supervisor and the director.
- Not fixed yet: a postponement still moves the final action date in every case. 7 CFR 273.15(c)(4) allows that only for a household request, up to 30 days.

## 2026-10-19 prediction: labels come only from closed reviews, and flags stay out of per-person reports

- Training labels: `loadLabelledCases` keeps only cases at or past the cleared stage.
- A case the Regional Office returned waits until it is cleared again. It then gives the result frozen in its newest round.
- A case with a Federal disagreement gives a label only when the arbitrator upheld the agency's finding (decision D-63, Handbook 310 section 1440).
- Open disputes wait. Closed disputes and the other two arbitration results wait too, because the regional finding then replaces the frozen result.
- Those cases come back once the Federal finding is stored beside the agency finding (spec row X-16.52).
- The label query reads the cleared stage from the database function `stage_mark('cleared')`. Callers no longer pass a stage number.
- The label query reads frozen results and disputes of the same agency only. Another agency's cases never give labels.
- A cleared case with no frozen result now stops the load with `no_frozen_result`. The export already did the same.
- New tests cover a released case, a returned case cleared again, each dispute ending, a second agency and a missing frozen result.
- Per-person reports: a test checks that reviewer reports, quality assurance (QA) reports and their routes never read extra-check or pre-approval flags.
- That test reads the flag table names from the schema. It also follows every local file those reports import.
- The analytics routes are now in that test. QA findings used for coaching stay in the QA reports.
- Element 110 (Age) is no longer an error element. FNS-380-1 lists error elements from 111, so it cannot carry 110.
- Handbook 310 section 811 is headed "Age - 110". The FNS-380 worksheet has a "110 AGE" line with result codes 1 to 3.
- Findings, Regional Office outcomes and training records refuse 110, because each checks the element code list. Tests cover all three.
- No saved data holds element 110, because no database holds live data yet (decision D-36 on the project dashboard).
- A test checks that the element codes in `codes.json` match the FNS-380-1 code file.
- Docs: the eligibility-system design now says what is built, and that no federal tax information loads today.
- Docs: the 7 CFR 277.18 note says the product owner asks each jurisdiction about funding at contract time.
- The source list no longer says the FNS-380-1 file supplies element 110.

## 2026-10-19 rules: October 2026 amounts for Illinois, Maine and California

- Illinois: 10 rules get an October 2026 amount from IDHS Manual Release #26.26 (read online, no stored copy). Utility allowances are $565 heating/cooling, $472 limited, $80 single and $69 telephone. Standard deduction $213/$225/$264/$304, shelter cap $769, homeless shelter $206, net income limit for 1 person $1,330, most for 1 person $306, least for 1 or 2 people $25.
- Maine: the household-of-4 standard deduction is $229 from October 2026, a draft rule from proposed Rule #248P (stored copy). It becomes active when Maine adopts the rule.
- California: the $185 verified medical expense ceiling and the $4 utility allowance reduction now run from October 2025 to September 2029, from CDSS ACL 26-04 (stored copy).
- All 13 are tier 1 and wait for sign-off.
- Not added: New York and New York City (9 rules), Maryland (3) and Virginia (4). New York GIS 26DC045 (2026-09-21) exists but no tool could open the PDF. Maryland has posted no October 2026 notice. Virginia's own SNAP manual for October 2026 was not found.

## 2026-10-19 rules: FY2027 error tolerance is $59

- New rule version `snap.param.tolerance` = $59 for 2026-10-01 to 2027-09-30 (FNS Policy Memo 26-05, from the FNA error tolerance page read 2026-10-19). It is tier 1: no person has signed it off yet. Before this, a review in October 2026 or later failed with "tolerance not published".
- A copy of the page is stored as `settings/sources/fna-snap-qc-ett-2026-10.txt` and listed in the source manifest next to the November 2025 copy.
- Tests that assumed $58 for October 2026 now use $59. The test-only stand-in tolerance in `test/support.ts` is removed. A month after FY2027 still fails with "tolerance not published", and tests for that case now remove the FY2027 rule instead.

## 2026-10-18 database: migration login setting names

- The setting `allowOwner` is now `allowMigrationLogin`, and the result `owner-mapped` is now `migration-mapped`, to match the migration login. The word "owner" no longer appears in the database login code.

## 2026-10-18 database: the jurisdiction list is a table

- New table `jurisdictions` (id, name, type, parents, effective_from, created_at, and `agency_id` like every table). `reference_data/jurisdictions.json` now only supplies the starting rows: at start the app adds any missing row and never changes one that is there, including one added in the app.
- The app reads the jurisdiction tree from the table at start (rule lookups, rule change checks, policy chat, the rules screens). Settings validation at load time still reads the starting file, because it runs before the database opens.
- Not built yet: the screen where a platform_owner adds a jurisdiction, and refreshing the tree after an add.

## 2026-10-18 Folders: config is now settings

- `config/` is now `settings/`. `config/states/` is now `settings/agencies/`, one folder per agency. The jurisdiction list moved out of the settings: `config/jurisdictions/jurisdictions.json` is now `reference_data/jurisdictions.json`, because it is data the platform reads, not a setting an agency tunes.
- 72 files of path references, the license annotations (`REUSE.toml`) and the NIST control map use the new paths. The `/api/config/...` routes keep their names. The `src/config.ts` module keeps its name for now.
- Unused re-exports in `src/rules/index.ts` removed so the dead-code check passes. 496 focused tests pass.

## 2026-10-18 State names in settings and rules say jurisdiction

- Rule authority labels: `state_only` is now `jurisdiction_only` and `state_set_fns_approved` is now `jurisdiction_set_fns_approved`. The 3 New York City utility allowance rules carry the second label (NY OTDA GIS 25DC059).
- Agency settings: `brand.stateCode` is now `brand.jurisdictionId`, `brand.stateName` is `brand.jurisdictionName`, and `brand.stateFips` is `brand.jurisdictionFips`. The SNAPQCS export error reads "Jurisdiction FIPS code must be two digits".
- Not yet renamed: the `settings/agencies` folder, `federalOnly`, and the `stateCode` and `state_code` names in the eligibility system pages, routes and tables.

## 2026-10-18 database: the schema file is `schema.sql`

- `src/db/001_baseline.sql` is now `src/db/schema.sql`, the only schema file. Nothing is deployed, so there is no later file to number it against. Every reference (code, tests, docs, the NIST control map) uses the new name.
- Migration 004 is folded into it: `rule_records` is keyed `id | jurisdiction | effective.from`, with no `layer` or `office` columns.
- The rule change and rules store tests now insert that shape. The test that checked a made-up jurisdiction `XX` uses `MD` and `PA`. The federal-layer case is gone because the layer no longer exists.

## 2026-10-17 File and folder names in snake_case

- 271 files and 1 folder renamed to snake_case with plain words (`accessSettings.ts` is now `access_settings.ts`; `policyChat/` is now `policy_chat/`). The owner approved every name, folder by folder. Nine got new plain names: `saved_extracts.ts`, `load_extract.ts`, `field_mapping_approvals.ts`, `case_for_recompute.ts` (src/iee), `read_lower_grade_cases.ts`, `fixed_permission_limits.ts` (src/policy), `rule_expression_check.ts` (src/rules), `list_manual_links.ts` and `dev_sign_in_setup.ts` (tools).
- 471 import paths, the `@module` line of 251 files, package.json, the commit hook and the docs now use the new names. Old names in earlier entries below were changed to match so the links still work. Identifiers inside code (`accessSettings`, `gradeReads`) keep their camelCase, which is how TypeScript names variables and functions.
- Commit is listed in `.git-blame-ignore-revs`.

## 2026-10-17 Google's TypeScript style guide (gts 7.0.0)

- New `code_style_guide.js` loads the gts rules for ESLint and Prettier over the server, tests, scripts and web app (465 files). `.prettierrc.json` now holds the gts values (single quotes, no brace spaces, trailing commas, no parentheses around a single arrow parameter). 473 files were reformatted; the mechanical commit is listed in `.git-blame-ignore-revs`.
- `tsconfig.json` takes the gts compiler flags except `module: commonjs`, `composite` and `outDir`, which this ES module repo cannot use. `noImplicitReturns` found 5 functions with a missing return (3 guards, 2 test servers); each now returns explicitly, with no change in behavior.
- `typescript` now points at TypeScript 6 (`@typescript/typescript6`) because typescript-eslint cannot run on TypeScript 7. `@typescript/native` holds TypeScript 7 and `npm run typecheck` calls it directly (source: Microsoft's TypeScript 7.0 announcement, "Running side-by-side with TypeScript 6.0"). Remove both aliases once typescript-eslint supports TypeScript 7.1.
- Stage 1 of 3 fixes the 1,343 non-`any` errors: unawaited promises (`void` in front of fire-and-forget calls), unused variables, `==` (now `=== null || === undefined`, same behavior), and 15 single cases. `no-explicit-any` stays a warning (1,854 uses) until stage 2 (server code) and stage 3 (tests and web app) remove them, then becomes an error. `scripts/` and `tools/` are now in `tsconfig.json`, so they are type-checked. The commit hook now runs ESLint.
- `docs/CONVENTIONS.md` "Formatting" replaces the earlier rule that every formatter stays on its defaults.

## 2026-10-17 Outbound host list and release package manifest (X-21.1, X-21.3)

- X-21.1: new `outboundHosts` in `deployment.json` (`src/config.ts`), a list of host names or host:port. The default is empty, so nothing leaves a deployment until the State lists a host. Entries with a scheme, path or wildcard are refused.
- Start-up refuses a configuration whose sign-in provider issuer or hosted AI provider (`policyChat.provider`) is not on the list. The mail server, text gateway and security log collector are checked when they start.
- One shared check, `src/outbound.ts` (`checkOutbound`, `guardFetch`), sits in front of every outbound call: AI providers, the open-source mail and text provider, the security log export, OIDC discovery, token and signing-key calls (openid-client and jose `customFetch`), extract loads, and interpreter booking (a provider now receives a guarded `fetch`). A refused call returns `OUTBOUND_HOST_BLOCKED`.
- `settings/agencies/dev-keycloak` lists `localhost:8080`, its Keycloak.
- X-21.3: `npm run release:manifest` (`scripts/release_manifest.ts`, `src/domain/release_package.ts`) writes the release package manifest: app version, commit, change notes hash, each rule file hash, and every rule edition in `settings/rules` with its effective dates, source hash and record hash. 971 editions in 19 files at this commit. The system has no self-update path; the State applies a package on its own schedule.
- Checked: `test/not_yet_built.verify.test.ts` X-21.1 (full review cycle through release with every host blocked except the State's list) and X-21.3 now pass.

## 2026-10-14 Extra checks before approval (task 246)

- New advice-only note on a case: when a learned pattern for one element (FNS 380-1 code) matches a pending case, the worker and supervisor see it before approval. It never blocks an approval and never touches the 30-day clock (7 CFR 273.2). Service `src/domain/pre_approval.ts`, routes `GET /api/pre-approval`, `POST /api/pre-approval/lookup`, `POST /api/pre-approval/respond`, hourly job when the scheduler runs.
- Workers record one of three answers: Checked, no change needed / Checked and fixed / Not needed (a reason of at least 10 characters). Answers are append-only.
- New role `call_center_staff` (read only, office scoped). New permissions `preapproval:read`, `preapproval:record`. Only the checked case's digest is stored, never the case number. No per-worker counts or ranking.
- Web: page "Extra checks before approval" (`/pre-approval`), menu entry under My work. New shared parts `SummaryBox` and `Disclosure` in `components/app/bits.tsx`, documented in `DESIGN_TOKENS.md`.
- Evidence is seeded practice data only, so no accuracy claim is made. 4 of 53 element codes have a rule.
- Checked: `test/pre_approval.test.ts` (9), policy, route, static tests (71 pass), web typecheck, lint and build.

## 2026-10-14 Interpreter booking through the State's service (X-13.5)

- When a State names a booking service (`interpreters` in the tenant config), a new interpreter request is saved first and then sent to it (`src/domain/interpreter_vendor.ts`). Only the language, type of help, place and date are sent; no household details. A booking sets the request to confirmed and keeps the reference and time. A refusal or an outage leaves the request open and says why.
- Each attempt writes a line on the case's contact log (kind "Interpreter request") with the language, type of help, place, date and result. Requests with no case are not logged there.
- New: "Try to book again" for an open request (`POST /api/language-access/interpreter-requests/:id/book`, same access as changing a request's step). It refuses when the State has no service set up, and when the request is already booked.
- No real vendor ships; only a test provider ('test-interpreters': language `xx` is declined, `yy` fails), refused in production. The State picks the vendor.
- Checked by script: booked, declined, outage, retry after outage (still outage), already-booked refusal, no-case request. No tests added.

## 2026-10-14 Change-of-address check on letters (X-13.3)

- When letters are prepared, each mailing address goes to the State's change-of-address provider (`src/domain/address_check.ts`, set under `letters.addressCheck` in the tenant config). Results: ok, moved (with a suggested address), undeliverable, or unavailable. An outage or timeout never blocks the mailing; the letter is marked "unavailable" and goes out as before.
- Moved and undeliverable letters are held: a print batch is refused (409) until a person decides for each one: use the corrected address, keep the old one with a reason, or type a new one (`POST /api/letters/:id/address-review`, needs letter:send). Each decision is audited. The Letters page shows the held letters with these three choices and unlocks "Put in a print batch" when all are decided.
- No real USPS provider ships. Only a test provider ('test-addresses', markers `[MOVED: ...]`, `[UNDELIVERABLE]`, `[OUTAGE]`) is included, and it is refused in production. The State chooses a vendor and one is registered in code.
- Also fixed: the Letters page read `id` from the batch reply but the server sends `batchId`, so the file list link was wrong.
- Checked by script: the four outcomes, batch refused while two letters wait, short-note and missing-address refusals, a second decision refused, batch allowed after both decided. No tests added.

## 2026-10-14 review fixes

- IRS and SSA wage rows are now hidden, and left out of the wage comparison, while the State's IRS and SSA switch is off, even if they were loaded earlier (X-6.5). The case page says how many rows are hidden. Checked by script: wage total went from $1,500 to $1,000 when the switch was turned off.
- The Regional Office agreement report no longer counts a returned case as "not decided". A new column, "Returned, no arbitration", holds differences that never go to arbitration. The spreadsheet header is now quoted so the extra column cannot shift the others.

## 2026-10-14 State review results report and Regional Office agreement report (X-15.1, X-15.2)

- X-15.1: finished Active reviews by sample month and county office, with a State total and a spreadsheet file (`state_review_report.ts`, `GET /api/reports/review-results`). It adds no numbers of its own: rows come from the analytics buckets and the total is the analytics total, with the same access rules (most roles see only released cases). On the Payment error rate page, first tab.
- Checked against the federal text first: 7 CFR 275.21 asks for case-level forms and a monthly status report through SNAPQCS, not a statistical summary, so the page says these are the State's own sample results and not the official payment error rate (275.23). Negative cases have their own rate (275.3(d)(3)) and are not in this report.
- Decision (Graham, 2026-10-14): the report counts released cases only, the same cases the office error-rate alerts use (X-18.3), so the two rates match. Checked by script with a cleared-but-unreleased case present: all offices match on cases, errors, dollars issued and error dollars. The report total therefore equals the analytics total for roles limited to released results, and can be lower than the analytics page for State-level readers while cleared cases wait for release.
- X-15.2: how often State findings match Regional Office results, by sample month and element, with arbitration decisions (`federal_agreement.ts`, `GET /api/reports/federal-agreement`, State-level readers only). Second tab on the same page.
- Compared means a released Active case with a recorded Regional Office result. Agreed means approved; differed means returned or disagreement. Released cases with no result are listed apart and never counted as agreeing, because federal re-review covers a subsample (275.3(d)(1)).
- New field `regional_outcomes.elements`: the Regional Office result form now asks which elements differed (required for a return or disagreement, refused on an approval; codes checked against the element list).
- Checked by script: totals and rows, element validation, a disagreement with a decided arbitration. The return path was not exercised because the demo State has no return stage set. No tests added.

## 2026-10-14 rule note

- `snap.hearing.state_level_days` (60 days, 7 CFR 273.15(c)(1)): dated note that Graham confirmed the figure on 2026-10-14. Source and sign-off unchanged. The 10- or 15-day notice period is still unconfirmed. Spec row O-8 records both.

## 2026-10-14 employer verification, wage data, IRS and SSA switch, editable interpreter lists (X-6.3, X-6.4, X-6.5)

- X-6.3: new consent, request-letter and answer log on the case page (`employer_verification.ts`). Needs the State to turn it on; the letter wording is the State's own and starts empty. Nothing is sent from the system.
- X-6.4: wage data by file, electronic feed or typed amount (`wage_data.ts`, `POST /api/wage-data/load`); reject report per load; comparison against earned income with a State dollar threshold. New permissions: `wage:load` (supervisor, director) and `intake:wage` (service adapter; service roles may only hold `intake:` permissions).
- X-6.5: switch in `income_settings`, off by default, changed only with a written reason, logged. Blocks IRS or SSA income lines and wage rows.
- Income conflict flag now also compares an employer's answer, not only a data match.
- Interpreter request types, places and steps are now State-editable (`interpreter_options`, Interpreters tab). The table CHECKs on those three columns were dropped. Choices are never deleted; "requested" and "hearing" cannot be switched off.
- Checked by script on the new endpoints (consent, draft, request, answer, withdrawn-consent refusal, wage load with rejects, comparison flag, switch, lists). Not tested otherwise; no tests added. Feed route not tried with a service account.

## 2026-10-14 document upload and document intelligence on the case page (X-5.1, X-6.1)

- The case page tab "Documents and income" now has: an upload form (kind, title, period covered, checklist item it supports, or a new version of an existing document); the checklist of items with and without documents and a verify or "not acceptable" choice; the documents with versions, download, retention date, legal hold and release, and proposed disposal with a second person approving.
- Every upload is now checked on its own and the result is shown at once in plain words. Until a measurement is on file the result says "not yet measured" (before, uploads were not checked until a measurement existed).
- `POST /api/cases/:id/documents` takes an optional `requirementCode` (must be approved) and returns `checks`. New `GET /api/document-types`. Document list now also returns `retentionCategory` and `legalHoldReason`.
- Built from the existing document store. Replit was used for ideas only: its Gemini classification, per-state age limits kept in code, and file-name guessing were not adopted (outside AI service conflicts with the self-contained design; limits live in the State's editable standards). Its nightly retention job only logs; ours marks, proposes and needs a second person.
- Not tested beyond type checks and the header check.

## 2026-10-14 document screening and income verification review (X-5.1, X-5.2, X-5.4, X-6.1, X-6.2)

- New tables in the baseline schema: `document_screenings`, `screening_measurements`, `income_sources`, `income_verifications`, `income_settings`.
- Document checks use only the file's own bytes (nothing leaves the system): damaged or cut off, blank, too small to read, blurry (PNG sharpness is measured; for JPEG only the amount of detail per pixel, and the reason says so), almost no words, wrong kind of document for the item, out of date, and no dates entered. Each flag has a plain reason.
- A flag is advice. A person with `doc:verify` confirms or dismisses it; a dismissal needs a reason; who and when are kept. The uploader cannot decide on their own upload.
- The State measures the checks by uploading labelled sample files (at least 5); agreement per flag is recorded. Until a measurement is on file, checks do not run on their own at upload, and manual runs are marked "not yet measured".
- Income: a case's income lines are typed by a reviewer or read from the extract (the extract holds only an earned and an unearned total, so that is what is read). Each verification records method, date, and the income standard it meets. Flags: not verified, out of date (the standard's age limit, else the State's default), conflicts with a data match (State tolerance), household statement only (when the State turns that off).
- New "Documents and income" tab on the case page and a "Document checks" page for measuring and income settings (`doc:requirements:approve`).
- Not built: X-6.3 (consent and employer/payroll requests), X-6.4 (wage-data comparison), X-6.5 (IRS/SSA handling switch). Left open at Graham's request.
- No page uploads documents yet, so the tab lists and checks documents added through the API. Checked by script, not tested.

## 2026-10-14 post-QA audits and reviewer feedback (X-14.1 to X-14.3)

- X-14.1 already worked through alert rules and plan due dates. Decided: an overdue plan escalates to managers by role, not to a named person. No code change.
- New tables in the baseline schema: `qa_audit_settings`, `qa_audits`, `qa_feedback`. New "Post-QA audits" page and `/api/qa/audit*`, `/api/qa/auditors`, `/api/qa/feedback*` routes.
- The State sets a monthly share for each auditor type: State QA lead, independent vendor, federal reviewer, peer. A draw takes that share of the month's finished QC reviews for each type. A new share applies to the next draw only.
- A QA lead names the auditor. Nobody audits a review they did. The auditor records a score (0 to 100), a result and any escalation; an escalation needs a reason.
- Federal reviewers stay read-only (Memo 17-01), so a QA lead types the federal reviewer's name and enters the result.
- New permission `audit:work:assigned` (QC reviewers, for peer audits) and new role `qa_vendor`, which sees only the audits assigned to it.
- Reviewer feedback has a 0 to 100 score and an escalation flag. It may be tied to an audit or stand alone. The report groups by reviewer and month and lists the rows behind each total.
- X-14.4 stays open until the State sends EBT files.
- Checked by script, not tested. A vendor sees review number, month and office only, not the case itself.

## 2026-10-14 QA error rates, corrections, causes, flagged list, accountability (X-2.3 to X-2.7)

- New tables in the baseline schema: `qa_causes`, `qa_errors`, `qa_flag_rules`, `qa_flag_lists`, `qa_flag_items`. The alert rule trigger list now includes `qa_correction_due` and `qa_flag_list`.
- Cause list is set by the State in the admin screen (starts with Policy, Process, Technology, Worker). A reviewer records each QA finding with a cause and a due date. The worker, supervisor or a QA manager enters the correction (at least 5 characters).
- "QA follow-up" page: error rates by month, office (stands in for locality), unit, worker and cause; accountability view of open and late corrections.
- "Flagged cases" page: a daily list made from the latest recompute differences plus rules the State sets (fixed field list). "Make today's list now" button. The daily job runs only when notifications are on and `QCP_SCHEDULER=1`.
- Alerts: a late correction alerts the owner and supervisor and resolves when corrected; a new list alerts QA leads.
- Rows show a case digest and worker, not the case number, because the platform does not hold extract case numbers.
- QA cases stay out of reviewer reports. Checked by script, not tested.

## 2026-10-14 pre-sample QA (X-2.1, X-2.2)

- New "QA reviews" page and `/api/qa/*` routes (`sample:manage`). The State sets the number of reviews per worker per month; a monthly draw picks that many cases for each worker from the latest extract or an uploaded list, leaving out QC-sample cases.
- Own tables (`qa_settings`, `qa_pool_rows`, `qa_draws`, `qa_reviews`); QC counts and exports do not read them. A draw stores its seed and count, so it can be repeated; a new count applies to the next draw only.
- Extract records and mappings take an optional worker (`workerRef`, `workerCol`).
- A supervisor starts a drawn review (the case number must be the drawn case, checked by keyed digest for extract cases). It becomes a case of kind "qa" (`cases.kind`) that runs through the same stages and rules, ends at second-party review, and is left out of the sample list, QC totals, error rates, reviewer reports, training analysis and transmittals; a database trigger refuses to mark it sent to the Federal office.
- Spec rows DB-1, DB-7, DB-9, DB-10 corrected in the live spec. No tests added.

## 2026-10-14 reviewer task list, contact source and date, volume check (DB-9, DB-7, DB-1)

- New page "My tasks" (menu: My work). One list of everything still open across the reviewer's cases: review tasks not done, verification documents missing or requested, and model suggestions waiting for a decision. Each row has a due date (the task's own date, otherwise the case deadline), a Late mark, and a link to the case. Nothing is stored: the list is read from the cases. Route `GET /api/my-tasks`; needs `case:work:assigned`; each read is audited (`tasks.list`).
- Contact log: each contact can now say where the information came from ("Source") and the day it is from ("Information is from"). Two new contact types: "Household document" and "State system record". New columns `source` and `info_date` on contacts. A bad date is refused. The first run returned dates one day early (a time zone shift); the date is now read as text and the rerun matched.
- New script `scripts/load_check.ts` (not a test; it prints timings and passes or fails nothing). One run at 320 cases: case list about 17 ms, open one case 9 ms, task list 13 ms, analytics 4 ms. One user, in-memory database; many users at once and a real Postgres were not measured. The spec's response target is still "TBD".
- Not done: import of information from State systems (DB-7 import part; out of the first release). Source and date are not yet on the printed case file.

## 2026-10-14 alerts for late hearing decisions and orders to carry out

- Two new alert rules on the Alerts page, switched off until the State sets the days: "Hearing decision due soon or late" (to the case reviewer and supervisor) and "Hearing order to carry out due soon or late" (to supervisor and manager). A decision alert stops when the hearing is decided or withdrawn.
- Hearings page: new button "Mark the order as carried out" on a decided hearing that has an order date. It records the day, ends the compliance alert and removes the Late mark. New hearing column `complied_on`; new route `POST /api/hearings/:id/compliance`; audited as `hearing.compliance`. Alerts have a new subject, "Hearing".
- Checked once by script on a demo database: an order one day late raised one alert; marking it carried out resolved it. The decision-due rule was not run by script. A join between the alert and hearing ids failed on the first run (text against uuid) and was fixed. No test was added.

## 2026-10-14 chat facts the reviewer confirms; tests and screens linked to manual sections (X-19.1, X-19.3)

- Case page: new panel "Facts from the case chat". The reviewer writes down a fact (a household fact, a fact about one household member, a contact, or a note) with the words used in the chat. It waits as a proposal. "Confirm and add to the case" saves it: a contact goes to the contact log, a household or member fact goes into the case's eligibility facts. "Reject" saves nothing. A decided fact cannot be changed, and each step is audited (`case.chat_fact.*`). Only the reviewer who works the case can confirm; the case service checks that, so its version and permission rules apply.
- The fact list is read from the stored eligibility rules (99 names today), so a new fact the rules read appears without a code change. A fact needs the case to have eligibility facts already; if not, confirm says so and the proposal stays open.
- The chat itself still only gives advice. It does not change findings, computations or stages (X-19.6). No model reads the chat to suggest facts yet; the reviewer proposes them.
- Policy manual: each section can list the tests and screens built from it. People who may change manual set-up add or remove links ("Link a test or a screen"). Links are kept by manual and section number, so they carry over to the next edition. Nothing is linked yet.
- X-19.3 checked once by script: a copy of a federal parameter given a later start date (a memo) returned the old value on the day before and the new value from the start date, and 2026 dates kept the old value. The frozen-result guard (a trigger) was read but not exercised, because no cleared case existed in the script's database.
- New table: case_chat_facts, manual_links. New files: `src/domain/case_chat_facts.ts`, `src/routes/case_chat_facts.ts`, `web/src/components/app/case_chat_facts.tsx`. Removed the two test files added earlier (language access, hearings), at Graham's request. No tests were added.
- Not done: confirming a household fact was not run end to end, because the demo case has no eligibility facts and the demo rule set cannot evaluate them; the contact path and the refusals were run by script. Model-suggested facts; embeddings.

## 2026-10-14 manual changes alert the directors (X-19.2)

- Loading a new edition of a manual now compares it with the edition it replaces, at once. Each rule built from a changed section gets an "edition change" flag on the director's list, and one alert goes to everyone who holds the director step (HG-7). Registering a new memo or other policy document raises the same alert.
- The alert rule "Policy manual or memo changed (directors)" is installed on and sent to the new recipient "decider". It can be edited or switched off on the Alerts page like any other rule. Alerts have a new subject, "Policy manual".
- Flags show whether the signed-in person can decide them, and if not, why (they raised it, or they do not hold the director step).
- Checked once by script on a demo database: a changed section 190 gave one changed section, one flag and one alert; a change to a section no rule cites gave no flag and still one alert. The memo path was not run by script. No test was added.

## 2026-10-14 printable case file (DB-10)

- Case page: "Print case file (PDF)". The PDF holds the case summary and result, findings (with code names), contacts, second-party review decisions, both narratives and the document list (title, type, state, period, content hash). Document contents are not included. A case that is not cleared prints with "NOT COMPLETE" at the top. Page numbers and the print date are on every page.
- New route `GET /api/cases/:id/file.pdf`. It uses the case service's and document service's own read checks, so no new permission. Each print is audited (`case.file.print`). The file is returned, never stored.
- New files: `src/domain/case_file_pdf.ts` (drawing), `src/domain/case_file.ts` (assembly), `src/routes/case_file.ts`. New dependency: `pdfkit` (MIT) with `@types/pdfkit`.
- Checked once by script on an empty demo case; the page was read by eye. Not yet checked with a case that has findings, contacts and documents, and no test was added.

## 2026-10-14 living policy manual (X-19.1, X-19.2, X-19.4; X-19.5 to X-19.7 extended)

- New Policy manual page (menu: Policy manual). Any policy document is cut into pages by a split profile kept in the database and edited on the Set up tab (by numbered headings, XML sections, size, or one page). No document type is in the code. Pages read as a book with a contents list; under each section are the rules built from it, shown as the rule records themselves (value or formula, dates, evidence level). Rules no loaded manual names are listed at the end.
- Loading an edition keeps the older one. Compare lists changed, added and removed sections, the rules built from them and the open cases they apply to; "Send for review" puts each rule on the director's list.
- Any signed-in reader can flag a section as unclear or wrong. The flag carries the case when the person came from a case page ("Open the policy manual for this case"). A director decides flags and edition changes under HG-7, never the person who raised one.
- Policy chat now also searches manual passages and cites the section. Each section has an "Ask about this section" box that uses the same chat, so the advice-only, off-switch and exchange-record rules still apply.
- New tables: manual_profiles, manual_books, manual_pages, manual_passages, manual_flags. New files: `src/manual/pages.ts`, `src/domain/manual.ts`, `src/routes/manual.ts`, `web/src/pages/manual.tsx`, `web/src/components/app/manual_setup.tsx`; design in docs/ARCHITECTURE.md (Policy manual). No new permissions (uses case:read:assigned, config:read, param:propose and the HG-7 gate).
- Checked once by script on a demo database: Handbook 310 split into 478 sections and 7 CFR 275 into 24; a search for the field investigation returned sections 213 and 440; a flag was recorded; comparing an edition with itself shows no changes. No new tests were added.
- Not done: the tests and screens built from a section are not yet linked (rules are); embeddings (keyword search only); caseworker-mode chat that records confirmed facts in the case record; automatic notification when a memo is registered; X-19.3 has no new code (dated rules and frozen case results already keep the earlier value) and still needs the check against a memo-changed rule.

## 2026-10-14 what-if budget scenarios and spreadsheet download (X-7.4, X-7.5)

- Payment error rate page: new What-if scenarios panel. Enter up to 8 scenarios (name, fiscal year, error rate, benefit costs, administrative costs, all typed by the user) and see the State's benefit share, its administrative share and the total, with the change from the first scenario. Benefit tiers and the federal share of administrative costs are read from the dated rules, not set in the code. Benefit sharing starts with fiscal year 2028 and the administrative share is recorded from fiscal year 2027; an earlier year gets a message saying so.
- "Download spreadsheet file" saves a CSV for budget staff. Cells that start with a formula character are neutralised. Each calculation is written to the audit log (`costshare.scenarios`). New route `POST /api/cost-share/scenarios` (analytics scope required).
- Checked once by hand: 7% on $1,000,000,000 of benefits gives a 5% share ($50,000,000); $100,000,000 of administrative costs at a 75% State share gives $75,000,000; total $125,000,000. 5.9% gives no benefit share. No test file was added for this.
- Not done: the State's own current figures are not loaded, so a scenario starts blank. The tier cutoffs (6, 8, 10 percent) still need checking against P.L. 119-21 (see X-7.2).

## 2026-10-14 language access module and fair hearing workflow (X-11.1, X-13.1, X-13.2, X-13.5 in part, 7 CFR 273.13 and 273.15)

- New Language access page (menu: Language access). Languages and their language-help lines; fair hearing wording as titled sections, each with a source the State must enter; a reading-grade limit (warn only, default 8); an editable list of words to replace; household written and spoken language with where the choice came from; interpreter requests (recorded only, no vendor is called); and a short report. Whether a language reads right to left is a setting on the language. Nothing is built into the code: the word list and legal wording are rows the State edits (the demo seed adds a sample word list).
- Letters: a translated template needs a review by someone other than its author before it can be approved. A household that asked for a language that is not turned on is stopped with a message, never given English. Each letter records the language it went out in and a saved check (a fingerprint of the wording, grade, limit then, flagged words, translation status). Print files set the page direction for right-to-left languages. The old Languages tab and `/api/letter-languages` routes are gone; `letter_languages.fair_hearing` is replaced by `letter_legal_sections`.
- One home for notice day counts (`notice_settings`, Fair hearings > Day counts): 90 days to ask for a hearing, 10 days to keep the benefit the same, 10 days of notice before a change, 60 days to decide, 30 days to carry out a reversal, 3 continuances. These are the federal numbers; the State edits them.
- New letter kind, "Notice of change to benefits". Making one checks the advance-notice floor, sets the answer-by date to the last day to ask for a hearing, and records the notice (once) so the clocks start from its date. Notices from the State's system or typed by a worker use the same record.
- Fair hearings page: take a request (late requests are refused with the end date; a second request for the same notice is refused); a request in time holds the benefit at the earlier amount (aid paid pending) until the decision, a withdrawal, or the household's recorded written agreement to give it up; schedule; continuances capped by the State's number and decided by someone other than the scheduler (the decision date moves with the hearing); free interpreter request; record of the hearing; findings, conclusions and order written by one person and approved by another; a reversal or remand starts the carry-out clock. `GET /api/hearings/guard/:caseId` tells other code whether a benefit cut is blocked. (2026-10-23: it now needs `hearing:manage` or `hearing:decide`; before, any signed-in caller could read the frozen benefit.)
- New permissions: `language:manage`, `hearing:manage`, `hearing:configure`, `hearing:decide`. New tests: language.access (1), hearings (1); letters tests updated.
- Not yet done: automatic alerts for late decisions and carry-out dates (they show as Late on the page), reminder milestones and text, email and voice channel rules, a live interpreter vendor, the State-system import adapter (notices are entered or come from letters), and the portal translation files.

## 2026-10-14 letter languages, State-entered legal text, summary and reading grade (X-11.1, X-13.1, X-13.2)

Each State picks its letter languages from a names-and-codes list and types its own language-help line and fair hearing text for each one on the Language access page. Nothing legal ships. A template cannot be approved, and a letter cannot be prepared, in a language whose text is blank. Every letter now opens with a summary and closes with the fair hearing text and the language-help lines. English text is scored for reading grade; a letter above the State's limit (default 8, editable) gets a warning only. The demo State starts with English and Spanish and blank text.

## 2026-10-14 corrective action plan alerts and office error-rate flags (X-18.2, X-18.3)

- Alert rules have four new kinds: a plan nearly due (days before its due date), a plan past its due date, and an office whose error rate passes a line, measured two ways (dollars, or cases with an error). Plan alerts go to the plan's owner, the owner's supervisor and managers, as each rule names. Office alerts go to the office's plan writers and managers. An alert is raised once, and clears when the plan closes or the office drops back under the line.
- Every number here is set in the Alerts screen, not in code: the days before a due date, the "due soon" window shown on the plan list (the widest switched-on plan-due-soon rule, else 7 days), and each error-rate line. Rules ship switched off. Three dollar-rate lines come ready at 6%, 8% and 10% (the cost-share bands, 7 USC 2013(a)(2)(B) as changed by P.L. 119-21). 6% is the line where a State starts to pay part of the benefit cost; it is not the only line, so the State can add or change lines. The "105% of the national measure" liability test is relative, not a fixed number, and is not wired in yet.
- An error-rate rule can also draft a corrective action plan for the office. The draft has no owner and no due date (people set those), is made once per office and line while a plan for it stays open, and is recorded as made by the system. Alerting and drafting are separate switches on the same rule.
- The office rate counts only transmitted Active reviews and uses the same counting as the analytics report.
- Alerts screen: new rule names in plain words, an owner choice, and percent entry for rate lines. The inbox says Plan or Office instead of Case. Checked on screen with demo data. The shipped-defaults test now expects 9 rules. No new tests were added.

## 2026-10-14 demo seed: every role has a demo user

- The demo seed had no user for the trainer, IEE supervisor or IEE worker roles. It now has all three. The two eligibility-system roles are created the way that system's sign-in creates them (with a staff id and a manager id), because nobody may grant them by hand. `npm run demo:seed` now loads 13 users and 24 cases. The second-look "seed" is a recorded random-draw seed, not seed data, so nothing changed there. All 65 test files pass (831 tests).

## 2026-10-14 app.ts split into route modules

- `src/app.ts` held 71 route handlers beside the set-up code (436 lines). It is now 144 lines and only builds the services and registers modules. The handlers moved, unchanged, into `routes/authRoutes`, `reference`, `cases`, `disputes` (with regional outcomes), `breakGlass`, `transmittals`, `analytics` and `admin`; the web app and 404 handling into `routes/web`; the request gate (headers, error handler, session, CSRF, sign-in stage, who is calling) into `routes/gate`; the timers and security-log export into `background`. `routes/hub` holds the shared types.
- No behaviour changed. All 65 test files pass (831 tests), run file by file.

## 2026-10-14 rules at start: one insert instead of one per rule

- Loading the delivered rules at start now stops early when the database already holds every delivered rule, and otherwise adds the missing ones in a single set-based insert. Before, every start read and checked each rule one at a time (about 1.6 seconds). Same rows, same start-date correction path. The rule store and hardening tests pass (20 of 20).

## 2026-10-14 database: 38 migration files become one baseline

- Nothing has shipped, so the 38 numbered files are now one `src/db/001_baseline.sql`. The schema is identical, checked by comparing both databases' catalogs (every column, constraint, index, trigger and function). The one difference is deliberate: `rule_records_governing_check` is now a validated constraint instead of "not valid" (the table is empty on a new database, and new rows were already checked).
- Folded in: the 14 later column and constraint changes now sit in their `CREATE TABLE`; three functions that were redefined (`rule_governing_valid`, `cases_protect_findings`, `second_look_settings_guard`) appear once, in their final form; `second_look_evidence` moved ahead of the table that points at it.
- New `schema_migrations` table records which files have run, so a file runs once. The baseline is still safe to run again, so an existing database starts cleanly. Changes after the first release go in new numbered files.
- Three tests that read old migration file names now read the database's foreign keys instead (the iee and second-look "never touches the sample tables" proofs). No test was added or removed.
- An existing database (the shared Neon one, or a local data folder) keeps its old shape: the only difference is the unvalidated constraint above. It was not touched.
- Seeds (rules loaded at start, demo users and cases) are a separate piece of work and are unchanged.

## 2026-10-14 X-1.1, X-1.2 confirmed; production needs QCP_STATE

- X-1.1 is built: a State is `deployment.json` plus `policy.json` under `settings/agencies/<state>`. X-1.2 is built: production refuses to start without `brand.jurisdictionId` unless `brand.federalOnly` is set. Gap closed: production also refuses to start when `QCP_STATE` is not set, so it can no longer fall back to the demonstration State. Every State folder we ship now passes the rule: `de` has `stateCode` DE; `demo` has no real State, so it is marked `federalOnly` on purpose (its behaviour is unchanged, since it never had a code).

## 2026-10-14 security and operations: DE-6.5, DE-6.7, DE-6.8, DE-10.5

- Targets now have provisional stand-in values until the State agrees its own, shown as "Provisional" on System health and in every status line ("meets target (provisional target)"). Values: uptime 99.5 percent, backup every 24 hours, most data lost 1,440 minutes, longest time to recover 480 minutes, restore test every 90 days, scan fixes within 15 (critical), 30 (high), 90 (moderate) and 180 (low) days, outside security test every 365 days, **State told of an incident within 24 hours (decided)**, practice incident every 365 days. Recording an agreed target replaces the stand-in. `scan_fix_days` is split into four targets by severity.
- Scan checks list open problems by severity with the date the oldest was found; status says which severities are past their fix time. A backup record kind was added; status checks backup, restore test (time and age) and practice incident (time and age).
- New incident register (`ops_incidents`, `ops_incident_updates`, append-only): the 24-hour clock to tell the State starts when the incident is found; a list shows due, overdue, told in time and told late. Routes: `GET/POST /api/ops/incidents`, `POST /api/ops/incidents/:id/updates`. New tab "Incidents" on System health.
- Not done: this system does not take database backups itself; it records them and times restores. Taking the backup stays with the host (for example Neon or RDS point-in-time recovery). The values above are from memory of common practice and have not been checked against a source.
- Migration 018 was edited in place (greenfield); an existing local database must be recreated.

## 2026-10-14 X-18 corrective action plans

- A plan now moves draft, submitted, approved, in progress, closed, or withdrawn, and every move is recorded with who, when and why (`corrective_action_events`). Return to draft and withdraw need a reason. Submitting needs a due date, which can be set in the submit step. Nobody approves a plan they wrote.
- Plans past the due date are marked overdue, and plans due within 7 days are marked. A plan can name a training module; it cannot close until its owner (a user) has passed that module (X-18.4). Setting the module and owner user is through the API only for now.
- Not done from X-18: alerts to supervisors as the due date nears (alerts are tied to a case today), and the automatic flag when an office's error rate passes a threshold (X-18.3).
- The corrective action routes moved out of `app.ts` into `src/routes/corrective_actions.ts`; the page is `web/src/pages/corrective_actions.tsx`.

## 2026-10-14 spec work: returned-mail alert and open-source email and text provider

- DE-4.6: marking a letter returned now raises an alert to the people who own the case. New alert type `returned_mail`, which a rule can switch on or off.
- DE-5.1, X-13.4: `notifications.reminders` in the State's policy lists letter kinds, the days before the response due date (for example 14, 7, 3), and the wording. An hourly job queues one message per point, per letter, per channel, only where the client gave consent, and never sends a point that has already passed. Ships empty; the State sets it.
- DE-5.6: a provider named `open-source` sends email through any SMTP server (Nodemailer) and text through a self-hosted HTTP gateway, so the State's own servers carry the messages. Set `SMTP_URL`, `SMTP_FROM`, `SMS_GATEWAY_URL` and (optional) `SMS_GATEWAY_TOKEN`; it registers only when one is present. Choose it in the State's notification settings.

## 2026-10-14 new roles: trainer, eligibility supervisor, eligibility worker

- Added the three roles, 24 exclusion pairs, the `finding:read:own` and `finding:read:team` permissions, and `GET /api/findings/mine` with the page "Findings for my work". Findings show only after transmission and never rank or score a person (Memo 16-02).
- Eligibility roles come only from the eligibility system sign-in or SCIM. SCIM now creates users (enterprise extension: staff id, office, manager) and accepts `application/scim+json`, which identity providers send and the server had been rejecting with 415.
- Case intake takes `ewRef` (the worker's staff id).
- Test suite: each test now closes its database when it ends. One test file had reached 3.5 GB and was killed by the memory limit when files ran side by side; it now peaks near 1.1 GB. The exclusion count test was updated to 35.

## 2026-10-14 rule changes approved by Graham: the 21 State drafts, Kansas page cites

- Approved by graham.oneill@gmail.com in session. Active now: VA medical standard deduction FFY2026 ($200), CA SMD ($150, 2025-10-01 to 2029-09-30, from the CDSS ACL 26-04 PDF, now stored), ME household-of-4 standard deduction FFY2026 ($223), MD ABAWD exemption age 65 from 2025-11-01 (tier 2), NY resource limits FFY2026 ($3,000 / $4,500, tier 2, OTDA GIS 25DC059), and Pennsylvania's heating/cooling, non-heating and telephone standards under the shared ids the resolver reads (the 2001 figures printed in 55 Pa. Code 501.7, the only PA primary source held; flagged in the title and notes as probably out of date).
- Retired: NY vehicle threshold (correct, not a conflict), PA homeless allowance (federal deduction applies), the three PA-specific allowance ids (same figures now under shared ids).
- Dates fixed: Delaware homeless deduction 2010-05-10; Delaware resource limits 2008-10-01 as a divergence date only (no adoption date proven); New Jersey 2012-02-06. Still draft: Maine FFY2027 allowances (Rule #248P is only proposed), CA SUAS, PA claim lookback.
- Kansas file page cites now match the plan's printed footers. research/jawn-rule-cards/qc-lifecycle.md now says the 275.11 cite for the 115-day window is wrong (275.21).
- test/utility.test.ts updated: Pennsylvania now resolves; the stale-LIHEAP test checks the 2025-07-03 end date.

## 2026-10-14 rule sources research (21 draft State rules) and 275.11 recheck

- Research report: State SNAP rule sources 2026 (five researchers, one writer). Verdict table for all 21 drafts; nothing in the rule files changed except below. Needs Graham's go-ahead per rule (HG-7).
- snap-qc-sampling.json: four 275.11(b) formula snippets now write the caseload as N, as the regulation does (they had a lowercase n). All other 275.11 to 275.13 citations match the staged eCFR text (unchanged since 86 FR 44586, 2021-08-13).
- Found, not yet fixed: Kansas file page cites are off against the printed footers (sample size is p. 6, strata and 115 days p. 2, repeat selection p. 3, random start and FR300/301 p. 5); research/jawn-rule-cards/qc-lifecycle.md cites 275.11 for the 115-day window, which is 275.21.
- Delaware: the 2004-07-01 start date is wrong for all three rules. Homeless shelter deduction took effect 2010-05-10 (Final Order 10-12, 13 DE Reg 1464); the resource limits have no provable date. Maine: Rule #248P (FFY2027 allowances) is still proposed, comments close 2026-11-02; Maine's printed $233 for 4 people is a typo for $223.

## 2026-10-14 decisions by Graham (not yet built unless noted)

- "(formerly FNS)" stays for 12 months, then FNA only except form numbers and citations.
- Household letter languages follow the State's language-access plan; the list lives in settings, filled from that plan.
- New Trainer role: writes and publishes lessons. Corrective action plans stay a specific QC procedure and format, not a Trainer task.
- IEE supervisors and IEE eligibility workers get access to Training and Corrective actions: supervisors see items tied to their own and their team's work; workers see items about their own work and aggregate data. Needs a check against QC Policy Memo 16-02 before any per-worker error figures are shown.
- FY2027: use only values published for the year; block the result and name the missing value when one is missing (same as the error tolerance today).
- "Usability" means: does the whole workflow work end to end in a browser. Accessibility was a separate check.

## 2026-10-14 copy standard and plain-language pass

- Added docs/COPY_STANDARD.md, built from the Federal Plain Language Guidelines, 18F, USWDS, GOV.UK, UK Analysis Function, NY State, WCAG 2.2 AA and the ADA Title II web rule.
- Menu names (Graham): Transmittal is "Send to Federal office", QC dashboard is "QC summary", Live board is "Case board", Operations is "System health". Routes and permissions unchanged.
- Agency name: "FNA (formerly FNS)" on first use. Form numbers such as FNS-380-1 keep their printed name.
- Rewrote text on sign-in, Home, Cases, Review, the case page, How it works (no gate or rule codes shown), Manage, Admin and Extra check list; fixed leftover "the screen" wording in messages, docs and one database error.
- Casing rule: State, Federal and acronyms are capitalized the same way everywhere.

## 2026-10-14 renamed everywhere: "Risk screen" is now "Extra check list"

- Decided by Graham 2026-10-14: plain-language name, applied once and in place (greenfield, no rename migration). Renamed: menu, page titles, messages, files (`secondLook*`), routes (`/second-look`, `/api/second-look/*`), code names, permissions (`second_look:work`, `:read`, `:run`, `:configure`), audit actions (`second_look.*`), tables and migrations (edited in place), and docs (docs/SECOND_LOOK_DESIGN.md). Say "the list" for the screen, never "the screen". Fairness table on the page is now keyboard-scrollable with a region label (axe fix).

## 2026-10-14 extra check list: gaps from slice 8 closed

- Health for the gate is now computed on the server (reviewed flagged cases under the live list, newest decision per case) and any caller figure is ignored while a list is live; with nothing reviewed it is null, not zero.
- Approval with evidence that no longer passes now answers 409 evidence_failing (audited as a denial); the stale check is repeated inside the approval transaction.
- Names, not user ids, on proposals and evidence (proposedByName, preparedByName).
- Supervisor screen: assign each case to one of their own reviewers (GET /api/second-look/reviewers). Case page: Extra check list panel for second_look:read holders only (GET /api/second-look/cases/:id; feature values never sent). The reviewer working the list cannot call it.
- Emergency switch-off (decided by Graham 2026-10-14): one QC Director, fresh second factor, written reason, no evidence or second person; POST /api/second-look/settings/emergency-off. Migration 038 adds second_look_settings.emergency (an emergency row can only turn the screen off). Audited as second_look.settings.emergency_off; turning back on needs the full path.
- Fairness table no longer breaks words at 375 (scrolls inside its box). Checked at 375, 768, 900, 1280 with no sideways scroll.

## 2026-10-14 extra check list slice 8: routes and Extra check list page

- Routes (src/routes/screen.ts): runs and run report, work list, decision and assignment, delivered lists, settings (propose, decide, withdraw), evidence (prepare, list). The run list never returns the comparison seed.
- Page web/src/pages/second_look_list.tsx (#/second-look): Work list tab (run picker, run report, decide each case, training note) and Settings and evidence tab (prepare evidence from a labelled JSON file, propose, approve with step-up, back-test and fairness on file). Checked at 375, 768, 900 and 1280 with no sideways scroll.
- (The case-page panel, assigning and names were added later the same day; see the entry above.)

## 2026-10-14 extra check list slices 6 and 7: back-test, fairness, promotion gates wired into settings (HG-10)

- second_look_backtest.ts and second_look_fairness.ts (pure): Wilson intervals, lift and its lower bound, dollar recall, latest-year hold-out, two-list comparison; group fairness with minimum group size 30, Bonferroni-corrected two-proportion tests and an insufficient_data state; seven promotion gates (sample, accuracy, availability, hold-out, fairness, health, separation).
- Migration 037 adds second_look_evidence (append-only: counts, rates, group names, a digest of the labelled file, the policy used; never a case key) and second_look_settings.evidence_id (fixed once proposed).
- Turning the screen on now needs evidence that passes every gate, checked at proposal and again at approval with the approver in place. The approver must differ from the proposer (existing rule) and from whoever prepared the evidence. Replacing a live list also needs a health record from labelled production results. Evidence older than 180 days, or for another list or roles, is refused. Turning the screen off needs none.
- The policy minimum flagged sample (253) is computed from a stated basis: detect precision 1.5 times a 10 percent error rate, 5 percent one-sided, 80 percent power. Health figures are supplied by the caller for now; nothing yet computes them from production results.
- Labels must come from random-sample cases (caller attests). Check unc_rawben_rel_max for ineligible households before the first real back-test.

## 2026-10-14 extra check list: docs corrected, Georgetown file retired

- ARCHITECTURE.md, NORTH_STAR_TECHNICAL.md, COMPETITOR_PARITY.md and test/README.rule-engine.md no longer say the extra check list is Built. They now say slices 1 to 5 exist as services only (no routes or screens), untrained and not back-tested; slices 6 to 9 are not built. The README lists the screen tests instead of the deleted test/risk.test.ts.
- settings/screening/georgetown-trees.json and tools/trees (the scripts that built it) are removed; the hand-transcribed trees had errors and no licence text. The Giannella snap_qc v2.7.0 lists replace them. Both stay in git history.

## 2026-10-14 Kansas sampling plan rules, start-date corrections reach existing databases, LIHEAP rules bounded

- settings/rules/snap-state-sampling-ks.json: 13 Kansas rules from the FFY2025 sampling plan (reduced active option and 1,020 minimum, 680 negative minimum, precision waivers, strata, systematic random selection, random-start source, KEES frame, repeat selections, 115-day completion, 36-month retention, 10-day FR300/FR301 report). Quotes checked against the PDF text on 2026-10-13; tier 2; start 2024-07-01 (the plan header date, earliest proven). Delaware and Pennsylvania have no plan on file, so no rules were made for them.
- The seed now corrects the start date of a rule already in the database when it was seeded from a file, was never edited in the app, and differs from the file only in start date and notes. Each correction is recorded in rule_start_corrections (migration 036, append-only). Any other existing row is still never changed.
- The six LIHEAP State rules (DE, IL, MD, NJ, NY, PA) are active but end 2025-07-03, the day before P.L. 119-21 s. 10103 took effect, so they describe the past and can never override the current federal rule. A database seeded earlier keeps them as drafts until the change is approved through the rule-change queue (HG-7).

## 2026-10-14 DE and ME approximate start dates

- DE (8 rules) now start 2004-07-01 and ME (5 rules) 2020-01-01. Both are approximate, set on instruction because the stored text gives no date; each rule's notes say START DATE APPROXIMATE and not proven. DE and ME runs for months from those dates on are no longer refused for missing State rules.

## 2026-10-14 State rule start dates

- PA 501.7 (2001-10-01), IL 121.63 (2020-02-05), NY 387.12 (2025-01-15) and NJ 10:87-5.10 (2024-05-20): the LIHEAP rule now starts on the section's latest amendment date. This is the earliest date proven from the stored text, not the adoption date, and each rule's notes say so. Snippets and hashes are unchanged.
- DE (8 rules) and ME (5 rules) have no amendment date in the stored text, so their start dates stay as the date the source was read and the notes now say START DATE UNCONFIRMED. A DE or ME run for an earlier month is still refused until a real date is found. DE 9068 (2004-07-01 from the 9068.1 history) was not used: it is a different section.

## 2026-10-14 sampling-plan rules from the stored federal text

- 10 federal rules added to settings/rules/snap-qc-sampling.json from 7 CFR 275.11 and 272.2(e)(4): monthly draws, no substitution, reselected cases reviewed each time, under- and oversampling corrections, the reduced-sample statement, FNS approval of alternative designs, and the 60-day (initial or major change) and 30-day (minor change) plan submission deadlines. Each quote was checked against the stored text. Tier 2, effective date set to the earliest and to be confirmed, as for the existing sample-size rules.
- State sampling plans are not public for most States (trial: Kansas FY2025 found; Delaware and Pennsylvania not published). FNS Handbook 311 (March 1990) full text not located.

## 2026-10-14 IEE recompute of every loaded case

- A run is refused (409 no_rules_in_force, audited, nothing computed, no run recorded) when there are no federal benefit rules, or no State-layer rules of any kind, in force for the State and sample month; the page shows it as a persistent alert.
- New append-only tables (in the baseline schema) and `IeeRecompute`: each run recomputes every case in an extract with the platform's engine and the State's own rules, compares with the agency's allotment (match, variance, unavailable or error), can be resumed, and a rerun adds a new run. iee:load runs it, iee:read reads it. Routes: POST /api/iee/extracts/:id/recompute, POST /api/iee/runs/:id/resume, GET /api/iee/extracts/:id/runs, GET /api/iee/runs/:id/results.
- Eligibility system page: "Recompute every case" with a required State and sample month (no default: 7 CFR 275.12(a) puts the review date inside the sample month, and the month sets the tables and allowances), run history with match, variance, unavailable and error counts, and the cases that need a look. Checked at 375, 768, 900 and 1280.

## 2026-10-14 eligibility-system routes and screen

- IEE: routes under /api/iee (mappings in force, propose, approve/reject with QC-director step-up, withdraw; load extract; list extracts and rejects), a loader that reads both files under the State's approved mapping and loads nothing if either is damaged, and the Eligibility system page (Administration for propose, QC director for approve and load). Screens checked at 375, 768, 900 and 1280.
- Administrator has no iee:read, so the page hides the Extracts panel rather than show an empty list.

## 2026-10-07

- calc.ts: no change to the homeless treatment. An earlier edit that moved the standard into the 50% shelter test was wrong and was reverted after checking 7 CFR 273.9(d)(6)(i) (the standard is subtracted from net income; excess shelter cannot also apply). Not modelled: the household's option to use actual costs (Handbook 310 s.1157.1).
- Verified: error tolerance FY2026 $58, counted only when strictly greater (FNS ETT page); 7 CFR 273.10(e)(2)(ii)(A) rounding options give identical allotments; minimum benefit $25 per the FY2027 memo.
- config: FY2027 SNAP parameters (USDA FNS COLA memo, effective 2026-10-01) loaded and marked verified. The error tolerance is still unverified.
- test/calc.test.ts: 16 hand-computed golden and boundary cases. Suite: 31 of 31 pass; typecheck clean.
- Shell banner no longer says the benefit tables are placeholders.
- Rule engine (from the test-engineer run, each checked against Handbook 310 text): Item 8 is now recorded as code 1-4 even when the difference is at or below the error threshold (s.621.3, s.1231); nature codes 97, 98, 99 are valid with any element (Appendix C); with more than one variance, findings need not equal Item 8 (Appendix C item 15); code-table lookups use Object.hasOwn so inherited property names cannot pass or crash validation.
- New tests: calc.edge, variance, findings, risk, policy (see test/README.rule-engine.md). Open: element 110 (Age) codability is a to-do; extra check list adds a medical driver for non-elderly households.

## 2026-10-09 merge of prototypes into qc-platform

- Analytics: error rate is now dollar based (error dollars / issued dollars), Active reviews only, completed (stage 4+) only; below-tolerance variances no longer counted as errors (regression from the Item 8 change); month series, over/under split, cause totals by agency/client.
- Added: contact log and draft letters (case field work tab), case record preview tab (layout unverified), state cost share calculator (H.R.1 s.10105 tiers, tested at 5.99/6/7.99/8/9.99/10).
- Tenant filters added: transmittal read, coaching list, user disable, user roles, API key creation, reviewer assignment.
- tenant-core copied to research/tenant-core (not wired in: app still uses PGlite and application-level tenant filters; the Neon deployment layer is a later step).
- Not ported on purpose: the prototype liability simulator formula (flat penalty per point above 6%, wrong), prototype risk engine (JAWN-style hand weights), embedded launch simulator (demo prop), Hub (research/project notes, not product features).
- Prototype dispute panel is a static mockup (hard-coded date and element); real dispute workflow still not built. Needs the Handbook Ch.14 start event for the 20-day clock.

## 2026-10-09 deadline calculator and disputes and arbitration

- Added `src/domain/deadlines.ts` (deadline calculator): 115-day disposition date, days late, federal holidays, next work day, and the 20-day arbitration window from Handbook 310 ch.14 (s.1410, 1420, 1423, 1433). 11 tests.
- Added `src/domain/disputes.ts` and the `disputes` table: open from the regional findings letter, revised letters restart the 20 days, document packet checklist (s.1421), arbitration request (director, step-up, reason, postmark or email basis, regional office copied), recorded decision (final), close. Gate HG-6. 9 tests.
- Added web page "Disputes and arbitration" and nav item (needs dispute:respond or dispute:decide).
- Renamed `src/policy/engine.ts` to `src/policy/permissions.ts`.
- Added `stateHolidays` to the workflow config.
- Unverified interpretations, to confirm with the program: (1) the weekend/holiday extension is applied after the late-disposition reduction; (2) the reduction also applies to a revised letter's new 20 days; (3) the Handbook's own Aug 3 example for an April sample month disagrees with the 115-day arithmetic (Aug 23) and was not used; (4) edition read is Oct 2021 Change 1, not Oct 2025 + PM26-04/06.
- Verification: tsc clean, web build clean, 273 tests (272 pass, 1 todo, 0 fail).

## 2026-10-10 rule engine hardening and Rules workspace

- Rule engine: unknown operators and wrong operand counts throw; and/or/not/if accept only booleans; percent rates limited to 4 decimals; cents, bool, count, days and months results are type-checked; lint checks real ISO dates, office/layer/jurisdiction agreement, Federal-only gates/permissions/transitions, and overlapping versions; quoted-source hashes are verified when rules are seeded and loaded.
- API: GET /api/rules (list + health), GET /api/rules/:id (versions with lint and hash status), POST /api/rules/evaluate (what-if with trace). Routes live in src/routes/rules.ts.
- UI: Rules and sources page rebuilt as a workspace (rule table with filters and health, version detail drawer, Try it evaluator, code lists). Proposing and approving rule changes is in the next entry.
- Open: 58 rules have a quoted source but no hash; backfill for tier 0/1 pending.

## 2026-10-10 rule proposals and approval (HG-7)

- Rule changes are proposed, reviewed and applied instead of edited in place. Table `rule_changes` (in the baseline schema), one open proposal per rule, service `src/domain/rule_changes.ts`, routes `src/routes/rule_changes.ts`.
- Proposing needs `param:propose` (QC director, policy staff). Server computes the quote hash, requires source, checker and date for tier 0/1, requires a new check date when a checked rule's value changes, and rejects anything that fails lint or overlaps another version (422 with problem list). State/office-layer proposals need `brand.jurisdictionId` (unset in the demo, so only Federal is proposable there).
- Deciding is gate HG-7 (QC director, step-up). SOD-4: the decider cannot be the proposer. Rejection needs a note. Approval re-lints, refuses if the rule changed since the proposal (stale), applies in one statement, audits, and reloads the live rules.
- UI: Rules page has a Changes tab, a Propose change form, and a review panel with a before/after table. Verified in Chromium: policy proposes, director approves, rule live. 8 new tests.
- Known limits: audit is appended after the apply statement, not inside it; a new version of an open-ended rule needs the end-date change approved first; approving a revision of a past version changes results for cases already reviewed.
- Hash backfill: 58 checked (tier 0/1) rules now carry `snippetHash` (script `scripts/backfill_snippet_hashes.ts`; a test fails if a checked rule ships without one). Tier 2/3 quotes are deliberately not hashed. Databases seeded earlier keep their old rows (seeding only fills missing rows), so existing deployments need the rules re-proposed or a one-off update.

## 2026-10-11 accessibility pass (USWDS and Section 508 alignment)

- Automated scan (axe-core, WCAG 2.0/2.1 A and AA plus best practice) of 17 screens at 1360 and 360 pixels wide, as five demo roles. First run found: a skip link pointing at a missing target; low-contrast sidebar labels; panel headings that skipped a level; scroll areas a keyboard could not reach; empty table headers; an empty sign-in heading; pages that scrolled sideways at 360 pixels (rules tabs, long rule ids on How it works); content outside landmarks. All fixed; the rerun reports none.
- Touch targets: buttons, tabs, selects and text fields are at least 44 pixels tall on small or touch screens. The "In force today only" switch is 36x20, but its label is part of the target.
- Not done, by choice: the USWDS "official government website" banner and identifier are not added, because this white-label product cannot claim .gov status; a state can add them in its own deployment. The site still uses its own components, not the USWDS component library.
- Not covered by a scanner: screen-reader behavior, zoom to 200 percent, and a full keyboard walkthrough of every dialog. These still need a person.

## 2026-10-11 USWDS tokens and fonts

Web UI colors, radius and focus ring now use USWDS tokens (primary #005ea2, ink #1b1b1b, focus #2491ff). Fonts at that point were Source Sans Pro (body), Merriweather (headings), Roboto Mono (code); body is 16px. Superseded on 2026-10-12: the interface is Public Sans everywhere (see below). Rebuilt and rescanned with axe on 17 screens at 2 widths: 0 violations, no reflow overflow. The only target under 44px is a switch control, which is exempt. Figma Foundations were updated to match; the Figma screens were not restyled (Starter plan call limit).

## 2026-10-12 Public Sans everywhere in the running app

USWDS's precompiled CSS still named Source Sans Pro Web in 61 rules and Merriweather Web in 138, so buttons, inputs, tables and component headings were not using Public Sans. Those two family names now point at the Public Sans files from the USWDS package (web/src/index.css). The "→" arrow is not in those files and fell back to a system font, so it is now the word "to". Fixed four TypeScript errors that had blocked `npm run build` (a missing Textarea import on the case narrative, a wrong field key on the rule citation error, unused imports). Also fixed from looking at the rendered screens: default submit buttons (Continue, Create account, Add rule, Save, Verify) were white text on a transparent background because Tailwind's reset overrode the USWDS button colour; toast pop-ups used a system font; arrows, tick marks and the warning symbol were not in Public Sans and are now words or CSS shapes; the sign-in page footer lost the agency name and now loads it. Checked per element in Chromium (CSS.getPlatformFontsForNode) on 24 routes for each of 9 roles: only Public Sans and Roboto Mono (code and numbers).

## 2026-10-12 USWDS and accessibility rebuild of the interface

- The interface now uses USWDS 3.14.0 components and Public Sans for all text. The earlier note that the app uses its own components and Source Sans / Merriweather is out of date.
- Side navigation follows the USWDS side navigation pattern. On a phone the bar is a labelled header landmark.
- Two-layer colour tokens (raw USWDS values, then meaning). See docs/DESIGN_TOKENS.md. Figma mirroring and the dark theme are not part of this change; dark comes last.
- One shared form pattern (`web/src/components/app/form.tsx`): visible labels, hint and error text tied to each field, an error summary at the top of the form, and checks that run when the person submits instead of greyed-out buttons. Converted: sign in and enrolment, change proposal, Try it, change review, corrective actions, disputes, contact log, clearance amendments. Server-side checks are unchanged.
- Fixed: the error screens crashed with React error 310 on four pages (Users, Alerts rules, Targets, Training team) because a form hook ran after an early return. Hooks are now linted in the build harness.
- Error screens now have a level-one heading and readable text. Scrollable tables are keyboard focusable and labelled.
- Board cards say "Here 3 days" instead of an abbreviation. Case page shows "Step n of N" on a phone. The board stacks into one column on a phone.
- Not yet checked on screen: the phone changes, the token change and the converted forms. Accessibility scans are paused until the whole system is built. Checks run for this entry: typecheck, hooks lint and the web build.

## 2026-10-13 extra check list slices 4 and 5 (service layer)

- Whole-file scoring, blind supervisor work list with an equal-count random comparison group, append-only dispositions, supervisor delegation to own reviewers. New permissions second_look:run, second_look:work, second_look:read, second_look:configure.
- Screen settings are governed: System admin proposes, State QC Director approves (new gate HG-10, step-up, SOD-5). Off until approved. No routes or screens yet (slice 8).

## 2026-10-13 eligibility-system (IEE) adapter layer, first increment

- Added `src/iee/`: canonical case model v1 (every fact a value or unavailable with a reason; whole cents; per-field provenance S/J/R), delimited / fixed-width / JSON-lines readers (bad header, wrong trailer, empty or binary file refuse the whole file; bad rows are rejected by line number alone), a declarative per-State mapper (money needs a declared unit; unmapped code is unavailable; duplicates and orphans rejected; case number kept only as a keyed digest), `toEngine` (calc inputs, screen facts, agency figures, independent recompute and variance), and an append-only extract store (in the baseline schema) that recognises a repeat load of the same bytes and audits every load and refusal.
- Permissions: `iee:read` (director, policy staff, FNS reviewer), `iee:load` (director), `iee:configure` (system admin; not yet used).
- The extra check list's `certFacts()` now reads the case's canonical IEE record when it has one; a case without one still reads unavailable for the facts only that record carries.
- Example IEE: `settings/iee/composite-test.json` (test-only mapping, refused in production) with a deterministic generator in `test/iee/composite.ts`.
- Not yet: connector kinds beyond an uploaded file, the parameter resolver, `iee:configure` publication gate, routes and screens, a hand-worked golden set, failure-injection conformance suite.

## 2026-10-13 IEE mapping registry, State parameters, connectors

- Mapping registry (in the baseline schema): each State's mapping is proposed by a system administrator and approved by the State QC director (new gate HG-11, step-up, SOD-6). A State with none approved has none; a real extract can only be loaded under the mapping approved for its State.
- `src/iee/parameters.ts`: the State utility standard is read from the platform's own State rules for the State and sample month (no new parameter store), never from the extract; unavailable with the reason when no rule is in force.
- `src/iee/connector.ts`: read-only connectors (upload, folder path, https GET, SFTP through a read-only client interface) with timeout, size limit, fail-closed settings, credential redaction and a circuit breaker. Failure-injection tests cover refused, 5xx, no body, slow start, stalled or oversize body, path escape, symlink, truncated and wrongly encoded files. A real SFTP client is not bundled; the interface is tested with doubles.
- Still to build: routes and screens for mappings, loads and extracts (with screenshots at four widths).

## 2026-10-14 accessibility fixes

- Review results and agreement reports: month errors tied to their fields, row headers, status line for screen readers.
- Case Documents tab: focus moves into the verification form and back; repeated row buttons now name their row.
- Regional Office panel: element remove buttons say which element, and focus returns to the picker.
- Findings 3 and 9: empty income cells say "None"; forms check on submit with errors beside the field (no greyed-out buttons) in the Documents and income tab. Fixed a hooks-order bug in the employer panel (withdraw state sat after an early return).

## 2026-10-15

- Policy chat rebuilt as a conversation: threads, follow-ups read in context, sources first then the answer, citation side panel, case in view, a recorded decision on each answer (used, not useful, wrong). Sources now carry a State tag so a State sees federal material and its own only. Hosted model providers (Anthropic, OpenAI, Gemini, any OpenAI-compatible server) are registered and stay off until named in config with a key in the environment.
- S-19: `/api/ops/security-review` builds the biennial security review evidence package (JSON, or `?format=md`), mapped to 7 CFR 277.18(m).
- S-9: `settings/compliance/nist-800-53-moderate.json` (53 controls with evidence pointers) and the generated `docs/NIST_800_53_MAP.md`, with a GovRAMP gap list.
- S-16, S-18: `docs/OWNERSHIP_AND_LICENSING_277_18.md`, draft contract clauses for counsel.
- DQ-6: `scripts/load_test.ts` and `docs/LOAD_TEST.md`; `scripts/browser_check.py` saves real-browser screenshots to `docs/browser-evidence`.
