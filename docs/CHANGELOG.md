---
description: "Dated list of what changed in qc-platform, newest first, with the commit that made each change."
---

# Changelog

Each entry starts with `## date title`. `scripts/release_manifest.ts` reads the first `##` heading as the latest change note, so keep that format and keep the newest entry first.

How to read an entry:

- The date is the day of the commit that the entry names. One large commit can carry several days of work. Git holds work before 2026-10-11 in the baseline commit `803ed08`, so those entries name no commit.
- Folders before 2026-10-20 use the old names `src/` and `web/`. They are now `server/` and `portal/`. The rename commit `e371214` left this file alone on purpose.
- Rule ids such as X-19.1 name rows in the spec. `HG-` ids name human decision gates.

## 2027-01-01 A shorter menu and a simpler Home for every role

- The side menu has six sections in place of up to 34 links. The pages of a section are tabs at the top of the page. On a phone, one button opens them.
- Home shows the next step and the person's own work. The list of every page, the role duties and the charts are gone from Home. The duties are on My account. Each chart is on the page it is about.
- When two or more cases need the same document, Home offers to write all the request letters at once.
- When a month has no count of active cases, the director can enter it on Home.
- An administrator can now set up the mailroom for the first time on screen. The settings page used to show an error in place of the form.
- The Case board no longer makes the page wider than the screen.

## 2026-12-26 Court notes on rules

The Rules page names the court case on a rule that a case could change, where the case stands, and the day someone last checked it. The three 2025 law exclusion rules have one. No result changes.

## 2026-12-26 The 2025 law's variance exclusions run to April 2, 2027

- USDA reissued three memos on November 19, 2026 after a court order. The exclusion for the work rule and noncitizen changes now ends on April 2, 2027, not November 1, 2025. A third record covers the energy assistance change (section 10103).
- The case screen no longer asks when the agency put these changes in effect.
- The exclusion applies unless the order is overturned on appeal.
- New stored copies `settings/sources/fna-snap-obbb-abawd-exceptions-memo-2026-11-19.txt`, `fna-snap-obbb-alien-eligibility-memo-2026-11-19.txt` and `fna-snap-obbb-energy-assistance-memo-2026-11-19.txt`.
- The two older records are no longer pinned to rules jawn, which still carries the 2025 date.

## 2026-12-25 Stronger tests where a planted fault went unnoticed

- 57 faults were put into a copy of the product, one at a time. The nearest tests missed 35 of them. The product itself was right each time, so these were gaps in the tests.
- 17 new tests and 7 corrected checks now catch 32 of those faults. They cover consent and quiet hours at send time, the checks before a case is decided, uploads, the audit log, rule packages and who may approve their own work.
- 8 of the old checks could not fail. Most stopped at an earlier refusal than the one they named.

## 2026-12-25 The Coverage and gaps tab opens on a server with little processor time

- **Rules, Coverage and gaps.** On a server with 0.15 of a processor, opening the tab took 102 seconds and `/api/health` went unanswered for 38 seconds. Render restarts a site after 5 seconds without an answer. The tab now opens in 6 seconds there, and `/api/health` answers within 1.1 seconds.
- The image build now runs `npm run build:source-reports`, which builds the reports made from the rule source files once. The server reads them from the folder in `QCP_SOURCE_REPORTS`. Each request adds only what depends on the database. Leave the setting empty on a developer machine, so an edited rule file shows at once.
- The stored files cover the inventory, its download, source coverage and the captured rules package. They also cover single source records, tax corrections and the list of captured rules. `test/source_reports.test.ts` compares each one with a fresh build, byte by byte.
- `/api/rules/coverage` was part of the wait. It worked out the same jurisdictions and checked the same quotes again for every rule. It now does each once.
- Rule lists and counts no longer load the source copies kept inside captured rules. With all captured rules imported, a 512 MB server ran out of memory on the second open. It now stays up.
- `test/income.verify.test.ts` used a consent date that would have made three tests fail from 2027-09-02. `test/captured_rule_activation.test.ts` ran longer than a confirmed sign-in lasts on GitHub. Both are corrected.

## 2026-12-25 GitHub runs the browser tests when a screen can change

- No check ran the 46 browser test files, so the phone fault below went live although one of them catches it. 42 files now run in three GitHub jobs when a change can alter a screen or who may open it. The other 4 are the video files and the two speed tests.
- `test/manual_ui.browser.ts` expected trainers to open the Policy manual page. The page list leaves it out for them since commit `1941159`, so the test now expects the plain notice and no menu link.
- `test/predictive_workflows_ui.browser.ts` gave a real model training 30 seconds and failed on a busy machine. It now gives 90. `test/pdf_preview_performance.browser.ts` read a letter's text before it was in place. It now waits for the text.
- `test/rbac_ui.browser.ts` opens every page as each of the 16 staff roles. It needs about 16 minutes and had a limit of 15, so the last roles were never checked. The limit is now 25 minutes.

## 2026-12-25 The case page fits a phone again, and three skipped tests run on GitHub

- **Case tabs.** The case page scrolled sideways on a phone. The hidden "to do" words for screen readers, added earlier today, sat outside the scrolling tab row. They now stay inside it.
- **Tests that never ran.** GitHub skipped 3 tests. One reads scanned mail. Two send a harmless test file to a real virus scanner. All 3 now run on every pull request.
- The mailroom scanner test had an old step. Its supervisor had no unit, and the product rightly refuses to match mail to a case outside the supervisor's unit. The test now signs in the supervisor of that unit.
- **Tests that failed by chance.** Tests that wait for background work now use one shared `until` in `test/support.ts`, which waits up to 10 seconds by the clock.
- The last GitHub job has another name on a draft. A skipped `verify` counts as passed, so a draft's commit could have merged before its tests ran.

## 2026-12-25 The Coverage and gaps tab no longer runs a small server out of memory

- **Rules, Coverage and gaps.** Opening the tab could use more than 512 MB and restart the site. The two source reports now read one file at a time, drop what they do not need and send the inventory in parts. A 60 MB workbook export is no longer unzipped to look for code it cannot hold. In a container limited to 512 MB, the old code was stopped on the first open. The new code opened the tab three times and peaked at 412 MB. The reports show the same content as before.
- `npm start` runs Node directly and limits its memory for data to 45 percent of what the server has. The Dockerfile sets `MALLOC_ARENA_MAX=2`.
- **Who approved a rule.** An entry that names only software (Claude or the Replit Agent), or says sign-off is pending, no longer counts as an approver. In the rule files that is 7 rules, which now show "No approver recorded". They are the cost share tiers and the `liheap_route_without_elderly_disabled` rules for Delaware, Illinois, Maryland, New Jersey, New York and Pennsylvania. No rule was turned on or off. One helper, `personApproval` in `server/rules/provenance.ts`, decides this for every screen, the case clearing check and the renewal review.
- **Uploads.** A phone picture that is cut off before its end is marked damaged again. The check had accepted the end marker of the small preview inside the file.
- **Case steps.** A step about SAVE facts opens Computation, not Findings. A step about verification items links to Field investigation, where their status is set.
- **Case tabs.** The count on a tab is now read out by screen readers, with "to do" when tasks are open.
- `test/practice_sandbox_ui.browser.ts` checks a cleared, locked practice case again.

## 2026-12-25 Every pull request runs the checks on GitHub

- `.github/workflows/verify.yml` runs `npm run verify` on each pull request that is not a draft, with GitHub Actions: one checks job, 4 test parts on Postgres 18, and a last `verify` job that passes only when all of them pass and changed lines are covered. The owner approved it on 2026-12-25.
- `npm run tools:python` installs ShellCheck 0.11.0.1 and shfmt 4.2.0 again. Both were dropped from the pinned tools on 2026-12-23, so `npm run verify` stopped on a new machine.
- The full test step may run for 2110 seconds on the embedded database, up from 1550. A run on 4 CPUs took 1689 seconds. A test part with coverage on Postgres may run for 1800 seconds, up from 560, because the GitHub runners have 2 CPUs.

## 2026-12-25 Replace a changed rule, and no message sender by default

- `npm run agency:configure -- --check-rules=<rule names>` lists the stored versions and what a replacement would do. It changes nothing.
- `--install-policy --replace-rules=<rule names>` marks the old version retired, loads the new one, and keeps the old record in the audit log.
- `messageProvider` has no default now. Only the training settings name `console`, which records messages and sends none.
- With no sender set up, household notices stay queued. The delivery job no longer logs an error every minute.

## 2026-12-25 The SNAP cost share starts in fiscal year 2030

- Section 4102 of H.R. 11270, signed December 23, 2026, moved the start from October 1, 2027 to October 1, 2029. The tiers stay 0, 5, 10 and 15 percent.
- Each year uses the error rate of the third fiscal year before. Fiscal year 2030 uses fiscal year 2027.
- The fiscal year 2028 choice of rate years and the delay for high error rates are gone.
- The rules jawn pin moved to commit `94234a52`. No other pinned figure changed.

## 2026-12-20 Rule figures come from rules jawn at a pinned commit

- Rules jawn is the shared rules repository. The pin is commit `9d2c97c9` in `settings/rules-jawn/release-lock.json`.
- 855 of the 865 parameter figures in `settings/rules/` now come from rules jawn. They were already equal, so none changed.
- 22 dated figures that `settings/rules/` lacked now come from rules jawn. 12 are the utility allowances for federal fiscal year 2027 in New York, New York City, Nassau-Suffolk and Maryland. Before, a review for a sample month after September 2026 there found no allowance.
- The other 10 are earlier federal figures: the elderly or disabled resource limit for 2018 to 2025 and two older error tolerances.
- 10 figures stay in `settings/rules/` only, because rules jawn has no record with the same dates.
- `npm run rules:jawn:pin` pins the commit checked out in `../rules-jawn`.
- Owner's choice (Graham O'Neill, 2026-12-20), step 3 of the JAWN suite council plan.

## 2026-12-19 Demonstration sites show the name Benefits Quality Control System

- The demonstration, hosted demonstration and training agencies now show "Benefits Quality Control System" as the product name (`brand.product` in `settings/agencies/demo`, `hosted-demonstration` and `training` `deployment.json`). That is the name on grahamoneill.com. The sign-in heading, page titles and the passkey issuer read this value.
- Agency folders such as `de` and `dev-keycloak` keep their own names. The code fallback stays "QC Platform" for a deployment with no name set.
- Owner's choice (Graham O'Neill, 2026-12-19), for the product videos.

## 2026-12-19 Minimum password length is 8, and the platform owner can change it

- The starting minimum password length falls from 14 to 8 (`auth.password.minLength` in `settings/policy/base.json`). The setting now allows only whole numbers from 6 to 64.
- New table `agency_security_settings` (migration `043_password_minimum_length.sql`) holds the owner's saved length. `server/auth/password_minimum.ts` reads it at every password check: account creation, password change, practice sign-up and password reset. The server floor is 6 and the ceiling is 64.
- New `GET /api/auth/password-rules` (public) returns the length in force for form hints. New `GET` and `PUT /api/admin/password-minimum-length` need `software:own`; anyone else gets 403 and a logged refusal. Each save is audited as `config.password_minimum_length` with the old value, the new value and the account.
- The Configuration page shows "Minimum password length" to the owner. The emergency-account screen reads the same length instead of a fixed 14.
- A change applies only to new or changed passwords. Sign-in does not check length, so existing accounts keep working.
- NIST SP 800-63B-4 asks for 15 characters for password-only sign-in and 8 with a second factor. 8 is the owner's choice (Graham O'Neill, 2026-12-19).

## 2026-12-12 Copy check holds screens to the 25 word sentence limit

- New `npm run check:copy` (`scripts/check_copy.ts`), a step of `npm run verify`. It fails any new screen sentence over 25 words (docs/COPY_STANDARD.md, "Reading level and sentences"). It reads JSX text, the attributes `title`, `aria-label`, `alt`, `placeholder`, `label`, `description` and `hint`, and strings that read as a sentence, in `portal/` outside `portal/components/ui/`.
- The same check counts sentences over 25 words and the words "e.g.", "i.e.", "etc.", "simply", "just" and "click here" in the pages of `docs/`. The counts start at the numbers in `scripts/copy_baseline.json` (7, 105 and 2) and may only fall. A screen sentence counts when it ends in a full stop, question mark or exclamation mark, and an expression or an inline element such as `<b>` does not split it. The changelog and `docs/task-history/` are skipped.
- Seven screen sentences are already over the limit (`longSentenceShown` in the baseline). They stay as they are, because changing them makes 4 recorded platform videos stale and `npm run verify` checks that they are fresh. Shorten them when the videos are next recorded. The 9 long sentences in `docs/COPY_STANDARD.md` and the 25 in `docs/CONVENTIONS.md` that the check found are shortened.
- `server/domain/reading_level.ts` gains `sentences`, `wordCount` and `MAX_SENTENCE_WORDS`. A web address no longer counts toward the grade, so the length of a configured address cannot change a letter's result.
- ESLint (`eslint.config.js`) now fails the claim words "calibrated", "FNS-certified", "FNA-approved", "market-ready" and "proven" in portal text. The portal has none today. `docs/COPY_STANDARD.md` adds the rule under "Words to avoid".
- Built on the idea of `scripts/ci/check-screen-wording.ts` in jawnarch at `7540418`. The rules there (tenant, jawn.gov, Z3 proof) are JAWN's, and the first was already in ESLint here. The web address rule comes from `artifacts/jawn-iee/source/engine/policy/research/readability.service.ts` in the same commit.
- `scripts/ratchet.ts` is new: the command line that `scripts/check_portal_ui.ts` and `scripts/check_copy.ts` share (`--root`, `--baseline`, `--write-baseline`), so the two guards do not repeat it. `test/support/script_tree.ts` holds the temporary tree and script runner that `test/portal_ui_guard.test.ts` and `test/copy_guard.test.ts` share. Output and messages of `check:ui` are unchanged.
- `test/copy_guard.test.ts` is new.

## 2026-12-12 Agencies start with a federal default for how old income proof may be

- New setting `documents.requirementDefaults` (`server/config.ts`, values in `settings/policy/base.json`). Each default carries a code, title, plain words, accepted document types, `maxAgeDays`, a citation and a quote from a stored source. The first one is `INCOME.RECENT_30`: pay stubs and other income proof go stale after 30 days, from 7 CFR 273.10(c)(1)(ii) ("Income received during the past 30 days shall be used as an indicator of the income that is and will be available to the household").
- `DocumentRequirementService.seedDefaults` (`server/domain/documents/requirements.ts`) runs at start-up. It adds each default the agency lacks as an unapproved candidate with origin `default`, and writes `document.requirement.seed` as the system. A code the agency already holds is left alone. A second person still approves it, and approval checks the quote against the stored source again.
- No other window is a federal default. 7 CFR 273 sets no age limit for utility bills, identity or residence documents, so those stay agency choices. The utility windows of 30, 60 and 90 days in the earlier JAWN IEE engine are state policy, not federal.
- `test/document_requirement_defaults.test.ts` is new. `test/documents.test.ts` now counts only its own requirement, because every agency starts with the seeded default.

## 2026-12-11 Checkboxes, radios, dialogs and segmented choices use USWDS markup

- `portal/components/ui/checkbox.tsx`, `radio_group.tsx`, `dialog.tsx`, `toggle.tsx` and `toggle_group.tsx` now render USWDS 3.14.0 `usa-checkbox`, `usa-radio`, `usa-modal` and `usa-button-group--segmented` markup. Props, exports, the `checkbox` and `radio` roles, `data-state`, the dialog role and the button names are unchanged. `portal/uswds_bridge.css` gets rules for the new classes, and `portal/uswds-components.scss` adds the `usa-modal` package.
- `portal/components/app/form.tsx`: `PickField` and `FileField` can be read from the form when it is sent (`name`, `defaultValue`, `required`), `CheckRow` takes `name`, `required` and `disabled`, and `RadioRow` is new. `Banner` takes `heading`, `slim`, `className` and `actions`, and `ErrorBox` is built on it.
- Casework, My queue and Quality control pages: the Benefits mailroom screens, Letters, Fair hearings, Alerts, Extra checks before approval, Supervisory review, Document checks, Payment error rate, Flagged cases, Corrective actions and Language access use the shared fields, check rows, radio rows, banners and buttons in place of raw `label`, `input`, `select` and alert markup.
- Dead style rules removed: the unused accordion keyframes, the `usa-focus` selector, the old `[role='checkbox']` override in `portal/pages/ai_governance.css` and the unused `pm-section-source` rule in `portal/pages/manual.css`. `scripts/portal_ui_baseline.json` is lowered to the new counts.

## 2026-12-05 Audit log can be keyed with HMAC-SHA-256

- `server/audit/chain.ts`: with `QCP_AUDIT_KEY` (64 hex characters) set, each new audit row is hashed with HMAC-SHA-256 (Node `crypto.createHmac`). `server/db/039_audit_hash_algorithm.sql` adds `audit_log.hash_alg` (`sha256` or `hmac-sha256`; every existing row is `sha256`). A log can start using the key at any point: the first keyed row commits to the last plain row, so the old rows are covered from then on. Once a keyed row exists, an instance with no key refuses to write, and `GET /api/audit/verify` fails on an unkeyed row after a keyed one, on a missing key and on a wrong key.
- `server/config.ts`: new setting `audit.requireKey` (default off). When on, the server refuses to start without `QCP_AUDIT_KEY`.
- Tests: `test/audit.chain.test.ts` (keyed write and verify, wrong and missing key, plain log that starts using a key, no downgrade, key format).

## 2026-12-01 The training server saves household messages and sends none

- `npm run training:start` sets `NOTIFY_ALLOW_CONSOLE=1`. Since it also sets `QCP_SCHEDULER=1`, the household notice timer runs, and the shared settings name the `console` provider, which records messages only. Without the switch, the timer logged an error every minute that the `console` provider is not registered.

## 2026-12-01 The training agency skips the passkey for its sample sign-ins

- `settings/agencies/training/deployment.json` turns on `auth.sampleSignInsSkipSecondFactor`, so visitors of the public sandbox reach the QC supervisor, QC reviewer and policy staff screens without a passkey.
- While the skip is on, the sign-in page leaves the QC director out of the sample list, because that sign-in still asks for a passkey (owner decision 2026-12-01: remove the public director).

## 2026-12-01 Sample sign-ins may skip the passkey in training

- Added `auth.sampleSignInsSkipSecondFactor` (off by default). In a training deployment with `auth.localSignIn` `demo` and `auth.showSampleSignIns` on, the public QC supervisor, QC reviewer and policy staff sign-ins reach a full session after the password, with no passkey. The QC director keeps the passkey rule (owner decision 2026-12-01).
- The session has assurance level 1 and no second-factor time, so step-up and human gates still refuse it. New audit action `auth.sample_second_factor_skipped`.

## 2026-11-30 Optional second-party review

- Added `workflow.secondPartyReview` (off by default; FNS Handbook 310 section 154.6 makes the review optional). An agency covers every case or a fixed percent. A draw from the case id and the agency seed picks the cases as they enter Determination, so no finding, disposition or error amount can reach it.
- A chosen case needs a second-party review record before it goes to supervisory review. The reviewer holds the new permission `case:second_party_review` (QC supervisor and State QC director), is not the case reviewer, and cannot clear the case. A change is applied to the case after the Determination checks and the evaluator and Z3 agreement run again, and is written to the review record, the case history and the audit log.
- New tables `second_party_selections` and `second_party_reviews` (migration 024), routes under `/api/cases/:id/second-party-review`, `GET /api/reports/second-party-reviews`, and a case page panel. The report sets the error split of reviewed cases beside the split of all cases and names no reviewer.

## 2026-11-11 BGL rule normalization adapted under Apache-2.0

- Added a typed adaptation of Better Government Lab `snap_qc` v2.7.0 rule canonicalization and wired it into the existing candidate trainer. Candidates are scored after threshold rounding; binary predicates are normalized without dynamic rule-string evaluation.
- Synthetic learner tests now mark generated labels as seeded, so they cannot claim real accuracy.
- Recorded the upstream source, release, license, modification scope, and exclusions. No R runtime, external package, model file, dataset, or household record was added.

## 2026-11-09 Case review walkthrough fixes and review findings, branch build/case

- QC figures start as copies of the agency figure and must each be entered or confirmed. Until then no result shows, the computation cannot be accepted and the case cannot leave Determination.
- A verification item can be marked Filed only with a document on the case.
- A supervisor's return comment error shows at the comment box. Home and notifications name a returned case, with the comment.
- Case chat facts show plain names, and money facts are typed in dollars.
- Timeliness lists cases finished late, with the days late. The Case record tab shows named fields and the clearer's name.
- The Federal upload file names the reviewer and supervisor by staff reference number, and refuses when one is missing.
- Income rounds to the whole dollar by default (7 CFR 273.10(e)(1)(ii)(A)); line 11 follows the option.
- Error counts use complete reviews (disposition 1) only, and codes 2 to 4 store no item 8 or item 10.
- Clearing checks every earlier step again. Assign, suggestion decisions and the supervisory review task use version checks or one transaction. Quick edits on the case page merge into the newest record.
- An initial-month case cannot be finished until proration is built (backlog).

## 2026-11-09 Four gaps found by using the screens: upload file save, household language, plan approver, Turn on

Staff walked through 4 workflows on the training copy (case review to the Federal upload file, letters and language access, disputes and hearings, accounts). These 4 stopped a task outright.

- The Federal upload file: an approved file's View file dialog has "Save the file". A file waiting for approval cannot be saved.
- The case page has a Language panel. Staff who send letters or take calls record the language the household speaks, the language for letters and an interpreter need. "Household's choice" letters now have a choice to read.
- Corrective action plans: the State QC director holds `ca:read` and `ca:write`, so a plan written by the only policy staff member can be approved (X-18.1).
- Accounts: a turned-off account has a Turn on button. One with a privileged role opens the request to the role of gate HG-14.

## 2026-11-09 Staff web app design pass: 44px buttons, readable field hints, plain passkey errors

- A browser sweep signed in as 15 roles and opened 45 screens at 1280px and 390px wide. axe-core 4.14.0 (WCAG 2.0 and 2.1, A and AA) found 0 problems, and no screen scrolled sideways on a phone.
- Buttons reach the 44px minimum in `docs/DESIGN_TOKENS.md`: Sign out was 39px, the Cases "By stage" and "List" toggles 36px, "All notices" 39px, and the page buttons 40px.
- A short form box no longer squeezes its hint: the Disputes date hint was 192px wide and now reads at full line length.
- "Help and contacts" in the menu is the same size as "My account".
- A passkey error from the browser, such as "This is an invalid domain.", is shown as plain words that say what to do.

## 2026-11-08 Policy chat meaning search, part 1: pgvector, sections, embedder and loader

- New table `policy_chunks`, keyed by `(agency_id, id)`: one row per section of policy text, with a `vector(1024)` embedding and an HNSW cosine index. The embedded database loads pgvector through `@electric-sql/pglite-pgvector` 0.0.16; CI and the session gate run `pgvector/pgvector:0.8.7-pg18-bookworm` (Postgres 18.6) at a pinned digest. `server/db/schema.sql` changed in place under the rule for work before launch, so rebuild development databases.
- The migration login creates the pgvector extension before it switches to `qcp_owner`. A login without that right, or pgvector in a schema other than `public`, stops start-up with the command the administrator must run.
- `server/domain/policy_chat/sections.ts` cuts the 15,118 stored passages into 2,165 sections at regulation headings. `embedder.ts` calls any server that speaks the OpenAI embeddings API, in batches of 32, through `guardFetch`.
- `npm run chunks:ingest` embeds only text with no stored match, keeps unchanged sections and changes nothing when a source file cannot be read.
- Search stays off: `policyChat.search.enabled` defaults to false. Part 2 blends the results into `retrieve()`.

## 2026-11-08 Codacy gets coverage from both CI services, and its pull request gate checks it

- `scripts/codacy_coverage.sh` (`npm run ci:codacy-coverage`) downloads Codacy coverage reporter 14.1.3, checks its SHA-512 and sends the three lcov parts. GitHub Actions and CircleCI both run it before the changed-line check. It does nothing until the owner adds `CODACY_PROJECT_TOKEN` to both services.
- Codacy's pull request gate fails on any new issue at Info or above and on changed-line coverage under 90 percent, set on Codacy through its API.
- `eslint.config.js` ignores `.claude/worktrees/`, where the commit hook's ESLint ran out of memory.
- Commits: `19cce8f`, `c114113`, merged as `c26437e`.

## 2026-11-08 Case review: fixes from the independent review of the exclusion work

- Clearing is one transaction. A recorded exclusion that fails its test is checked before anything is written; the refusal is audited (outcome deny, with the failing items) and leaves no clearance row and the HG-3 task open.
- Each variance exclusion test is checked part by part: making any one part fail leaves the variance in the error.
- 7 CFR 275.12(d)(2)(vii): the 120-day exclusion ends once the case is due for recertification or acted on for another reason. New fact `v.recertified_or_acted_on_since` in record `qc.variance_excl.new_provision_120_days`, asked on the finding dialog for (vii) and both OBBB exclusions.
- Exclusion dates must be real calendar days: 2025-02-30 is refused.
- The cause excluded from the error determination is read from the FNS-380-1 code list, not written into the code.
- Copy: the case page spells out Systematic Alien Verification for Entitlements (SAVE) and the Food and Nutrition Administration (FNA, formerly FNS) where the new questions and messages use them, and the message for a refused not-complete reason names no rule id.

## 2026-11-08 Negative cases: the SAVE exclusion and the reasons for not complete (REV-27, REV-28)

- New field `negativeReview.saveExclusion` and column `negative_case_results.save_exclusion` (approved 2026-11-08): the 7 CFR 275.13(c)(2) SAVE facts. When the test in `qc.negative.save_variance_excluded` is true, the action counts as valid (a notice that broke the rules still makes it invalid), and clearing freezes the facts and the result. Facts that fail the test stop the case with what to fix. `server/db/schema.sql` changed in place under the rule for work before launch, so rebuild development databases.
- New field `negativeReview.notCompleteReason` (approved 2026-11-08): a negative case coded FNS-245 item N code 3 needs one of the two reasons in 7 CFR 275.13(e)(1), the case record not found after all reasonable efforts or late with prior FNA approval. "Unable to process the case" is refused when saved, with a message that says to finish the review.
- A case update refused by a field rule now returns that rule's plain message in place of the field path.
- The case page asks the SAVE facts on a complete negative review and the reason on a review coded not complete.
- REV-27 and REV-28 in `analysis/qc_platform/BUSINESS_RULES.md` are High. Counts: 85 High, 4 Medium, 88 Low.

## 2026-11-08 Case review: the 7 CFR 275.12(d)(2) variance exclusions are checked (REV-06, 07, 10, 12 to 21)

- New finding field `exclusion`: the 7 CFR 275.12(d)(2) exclusion the reviewer applied to a variance (its rule record) and its facts. Graham O'Neill approved the name on 2026-11-08. The reviewer still builds Comparison II (Handbook 310 s.622.1). An excluded finding is recorded but does not count toward the threshold, the single-finding amount or the Item 8 match.
- `QcRules.exclusionTest()` runs the exclusion's test record on the facts. A recorded exclusion that fails stops the case at Determination with a message that says what to do, and a supervisor's clearing checks it again and refuses (`exclusion_not_met`, 409). A cause 8 finding (FNS-380-1 Item 14, "excluded from the error determination") must record the Federal source exclusion.
- 7 CFR 275.12(d)(2)(vii): the 120-day window starts on the required implementation date and ends `qc.variance_exclusion.new_provision_days` days later; a late State gets the time left and one after the window gets none. New agency setting `qcVarianceExclusion.earlyImplementation` (approved 2026-11-08) records a State's early start with its earlier written notice to the FNA Regional Office ((vii)(A)); the default is none. The two OBBB memos' exclusions run to the end date in their records, November 1, 2025.
- Record `qc.variance_excl.expedited_postponed_verification` now also excludes the second month when the household applied after the 15th (Handbook 310 s.753.2, owner's decision 2026-11-08).
- `/api/reference` sends `EXCLUSIONS`, and the finding dialog on the case page asks the exclusion and its questions.
- REV-06, REV-07, REV-10 and REV-12 to REV-21 in `analysis/qc_platform/BUSINESS_RULES.md` are High. Counts: 83 High, 4 Medium, 90 Low.

## 2026-11-08 Sources: the two OBBB implementation memos are stored

- New stored copies `settings/sources/fna-snap-obbb-abawd-exceptions-memo-2025-10-03.txt` (FNA memo of October 3, 2025, ABAWD exceptions) and `settings/sources/fna-snap-obbb-alien-eligibility-memo-2025-10-31.txt` (FNA memo of October 31, 2025, noncitizen eligibility), each with its `settings/sources/manifest.json` entry (address, retrieved date, digest, note). Graham O'Neill approved both names on 2026-11-08.
- usda.gov refused curl (HTTP 403), so no raw PDF is kept. The text was read with the Tavily extract connector on 2026-11-08, as for the advanced automation memo. The fna.usda.gov pages (updated November 04, 2026) link only to these usda.gov copies.
- The four rule records that quote the memos (`snap.qc.obbb_abawd_misapplication_exclusion_end`, `snap.qc.obbb_alien_misapplication_exclusion_end`, `snap.abawd.age_under_exempt`, `snap.abawd.age_over_exempt`) now name the stored copies, and `test/sources.test.ts` finds each quoted passage in them.

## 2026-11-08 Negative cases: REV-26 and REV-29 proved

- A test reads 7 CFR 275.13(c)(1) from the stored eCFR file and checks the three outcomes: valid from the case record, valid after a contact beyond the record, and invalid when the reason given is not verified.
- A test takes a negative case coded FNS-245 item N code 2 (listed in error) and code 4 (correction for oversampling) through Determination with no FNS-245 findings, through supervisory review and clearing, and checks that it is frozen with no valid or invalid result (7 CFR 275.13(e)(2)).
- REV-26 and REV-29 in `analysis/qc_platform/BUSINESS_RULES.md` are High. Counts: 70 High, 4 Medium, 103 Low.

## 2026-11-08 Case review: an active case the agency issued nothing for is not subject to review

- An active case coded complete (Form FNS-380-1 item 7 code 1) whose authorized allotment is $0 once restored or back benefits are left out cannot leave Determination. The check tells the reviewer to code it 2 not subject to review (Handbook 310 s.130, s.332).
- REV-05, REV-22 and REV-23 in `analysis/qc_platform/BUSINESS_RULES.md` are High, with tests in `test/authorized_allotment.test.ts` and `test/workflow.test.ts`. Counts: 68 High, 4 Medium, 105 Low.
- `analysis/qc_platform/MODERNIZATION_BRIEF.md` section 5 now points to the rule list in `BUSINESS_RULES.md` in place of its own stale copy.

## 2026-11-08 Second Look: the approval records the scoring code digest

- New column `second_look_evidence.code_sha256`, NOT NULL: the SHA-256 of the scoring code that scored the evidence. Graham O'Neill approved the name on 2026-11-08. `server/db/schema.sql` changed in place under the rule for work before launch, so rebuild development databases.
- Evidence prepare stores the running code's digest. Proposal, approval and each month run refuse evidence scored by other code (`list_changed`, 409) and say to prepare new evidence and approve again. A refused run records every case as unavailable with that reason.
- The case page shows why a case was not scored in plain words that say what to do, in place of codes such as `bad_list` and `list_changed`.
- GRD-08 and GRD-09 in `analysis/qc_platform/BUSINESS_RULES.md` are High. Counts: 65 High, 5 Medium, 107 Low.

## 2026-11-08 Second Look: delivered lists carry a scoring code digest, and a refused run records unavailable scores

- `settings/screening/giannella-snap-qc/MANIFEST.json` has a top-level `codeSha256`: the scoring code the delivered lists were last checked against. Load, proposal and approval refuse a delivered list when it is missing or differs from the running code. A change to `second_look_features.ts` or `second_look_rules.ts` now needs the new digest there, after `test/second_look_rules.independent.test.ts` passes.
- A month run that is refused because its list does not load (`bad_list`) or is not the file the approval scored (`list_changed`) writes one `unavailable` row per case with that code as the reason, a run row with every case unavailable, and an audit entry with outcome `failure`. Then it returns the refusal (409). A list that does not load was a 500 before.
- GRD-08 and GRD-09 stay Medium: the approval holds no code digest, so a code change that comes with a new manifest digest keeps its old approval.

## 2026-11-08 Second Look: the scoring code digest and the scored list digest are checked

- Publish writes `codeSha256` into each learned list's manifest entry: the SHA-256 of the scoring code named in `SCORING_CODE_FILES` (`server/domain/second_look_rules.ts`), `second_look_features.ts` then `second_look_rules.ts`. Load, proposal and approval compare it with the running code. A missing or different digest is refused with what to do: publish the list again and approve it again. Owner decision 2026-11-08.
- New column `second_look_evidence.rules_sha256`: the SHA-256 of the list file the evidence scored. Proposal, approval and each month run refuse a list with other bytes (`list_changed`). `server/db/schema.sql` changed in place under the rule for work before launch, so rebuild development databases.
- GRD-08 and GRD-09 in `analysis/qc_platform/BUSINESS_RULES.md` are Medium, up from Low. They stay below High because the delivered lists carry no code digest and a refused run shows no "unavailable" scores. Counts: 63 High, 7 Medium, 107 Low.

## 2026-11-08 A supervisor can reopen a cleared case before release

- New `POST /api/cases/:id/reopen` (`cases.reopen`) sends a cleared case that is not yet released to FNA back to supervisory review. It needs the new permission `case:reopen`, a reason of at least 5 characters, a person at AAL2 with a fresh second step (the HG-3 checks), and someone other than the case reviewer (new rule SOD-8). Graham O'Neill approved the names on 2026-11-08.
- `case:reopen` goes to `qc_supervisor`, the role that holds `case:clear`. The reviewer role can never hold it (`server/policy/fixed_permission_limits.ts`).
- A released case is refused (409 `already_released`). It goes back only through the Regional Office return.
- The trigger `cases_protect_findings` lets a cleared case past its lock only when the session value `qcp.case_reopen` names that case. Even then, the case can only move to supervisory review, with `cleared_by` and `cleared_at` emptied and its findings unchanged.
- The next clearing freezes a new round in `case_results` or `negative_case_results`. `frozenRound` now counts a reopen like a Regional Office return, so rounds never collide.
- A draft upload file that holds the case becomes `withdrawn`, because its file text came from the old round. The REP-18 refusal now says "Reopen each case, clear it again in supervisory review, then make a new Federal upload file."
- Each reopen writes a `case_events` row with `how = 'reopen'` and an audit row `case.reopen`. Each refused reopen writes a `deny` audit row with the reason given.
- The case page shows a Reopen button with a reason box on a cleared, unreleased case to holders of `case:reopen`.
- `schema.sql` changed in place: `case_events.how` allows `reopen`, and `transmittals.status` allows `withdrawn`. Rebuild development databases.

## 2026-11-08 Consents: use and disclose kept apart, with the wording agreed to saved on each consent

- Owner decisions of 2026-11-08 (Graham O'Neill). `income_consents` gains `kind` (`use` or `disclose`; 26 CFR 301.7216-3(c)(1) needs separate consents for each), `purpose`, `recipient` (required for `disclose`, empty for `use`) and `wording`, the exact consent text the person agreed to, copied in when the consent is recorded. A consent must run out after the day it was given (database check and a 422 that says what to do); the same day was allowed before.
- `income_settings` gains `consent_use_wording` and `consent_disclose_wording`. Empty means the IRS mandatory statements of Rev. Proc. 2013-14 section 5.04(1)(c) and 5.04(1)(a), read word for word at run time from `settings/sources/irs-rev-proc-2013-14.txt` after its digest is checked. `GET /api/income-settings` returns both fields and `consentWordingDefaults`; `PUT /api/income-settings` takes both. Document checks lets the agency set its own text and shows the IRS wording while a box is empty.
- A request to an employer (draft and log) needs an active consent to disclose that has not run out. A consent to use gets 409 `no_consent` with what to do. The case panel asks for the kind, purpose and recipient, shows the wording that will be saved, and lists each consent's kind and purpose. The `employer.consent` audit entry names the kind.
- A consent with no end date ends one year after the date given (Rev. Proc. 2013-14 section 5.04(1); 26 CFR 301.7216-3(b)(5)). The date is stored when the consent is recorded, so `income_consents.expires_on` is NOT NULL. Staff may still set an earlier date. The consent list always shows the end date.
- A request is refused with 409 `no_consent` when the employer named on it is not the consent's recipient, compared ignoring case and extra spaces. The message says to record a consent to disclose that names that employer.
- The "not turned on" error says "agency" in place of "State" (docs/COPY_STANDARD.md).
- `server/db/schema.sql` changed in place under the rule for work before launch, so rebuild development databases ([Rebuild a database](DATABASE.md#rebuild-a-database-before-launch-only)).

## 2026-11-08 Business rules: duplicates merged, ended bonus rules removed, 10 rules added

- `analysis/qc_platform/BUSINESS_RULES.md` lists 177 rules, down from 192: 123 P0, 41 P1, 13 P2; 63 High, 5 Medium, 109 Low. 73 P0 rules are below High (3 Medium, 70 Low). The counts are recounted from the rule cards.
- Merged, each old id kept as a short card that names where it went: CAP-12 into CAP-11 (7 CFR 275.17(a) gives both dates in one sentence); LIA-11 and LIA-12 into LIA-26; LIA-13 and LIA-14 into LIA-27 (all four values are in 7 CFR 275.23(d)(2)); LIA-15 into LIA-31 and LIA-32 (its text is in 275.23(e)(1)(i), not 275.23(d)); LIA-19 into LIA-18; LIA-37 and LIA-38 into LIA-40.
- CAP-10 stays its own rule. `qc.cap.state_level_action_required` checks six items, including 7 CFR 275.16(b)(3) and (b)(5), which CAP-07 to CAP-09 do not hold. Its title now names all six.
- Two record gaps are noted on the cards. `qc.liability.established` never reads `snap.qc.liability.trigger_pct_of_national`; the 105 percent comparison is folded into the input `v.probability_over_trigger_pct` (LIA-26). `qc.goodcause.caseload_growth_considered` never reads `qc.goodcause.caseload_growth_excluded_final_months`; the three months is fixed in the input name `v.growth_in_final_three_months` (LIA-40).
- Bonuses ended. P.L. 115-334 section 4013(d) limits the 7 U.S.C. 2025(d)(2) bonus payments to "through fiscal year 2017" and bars a fiscal year 2019 award for fiscal year 2018 (congress.gov and govinfo, read 2026-11-08). 7 CFR 275.24 is still in the eCFR, last amended 2016-12-22. On the owner's choice, OTH-12 to OTH-26 become one card, and the 15 `qc.bonus.*` records are removed from `settings/rules/snap-qc-liability.json`. No code or test read them.
- New P0 rules: GRD-08 and GRD-09 (a model approval binds the model version and code digest; a model that differs is not loaded), CON-01 to CON-06 in the new group "Consent and disclosure of income data" (7 CFR 272.1(c); 26 CFR 301.7216-3; Rev. Proc. 2013-14 section 5.04), and REP-18 (release to FNA is refused when findings no longer match their frozen hash). All are Low except CON-05 (Medium) and CON-06 (High).

## 2026-11-08 The tables belong to qcp_owner; the migration login takes it only by SET ROLE

- New role `qcp_owner` owns every table and function. The migration login holds it `WITH INHERIT FALSE, SET TRUE` (PostgreSQL 16 and later), so a session on that login reads and changes nothing until `SET ROLE qcp_owner` (NIST AC-6). The migration runner does that for the schema files. Graham O'Neill approved the name on 2026-11-08.
- The runner (`server/db/client.ts`) now makes `qcp_owner` and the group roles and revokes TEMPORARY on the database before the schema runs, since those need CREATEROLE or the database owner. It refuses a role with extra rights and a migration login that inherits `qcp_owner`.
- `test/pg.contract.test.ts` installs the schema as an operator with no superuser rights and checks the owner and the missing default rights. Rebuild development databases.

## 2026-11-08 Database role check, safer error logs, and 409 for duplicates

- `server/db/schema.sql` refuses to finish when `qcp_app`, `qcp_reporting` or `qcp_audit_read` already exists with LOGIN, SUPERUSER, BYPASSRLS, CREATEROLE, CREATEDB or REPLICATION (NIST AC-6). A `qcp_app` with BYPASSRLS would skip every agency row policy. The schema changed in place under the rule for work before launch, so rebuild development databases.
- Error logs keep each error's stack and remove the row values, query and parameters a Postgres error carries (pino `redact`, AU-3, SI-11). The gate's unexpected-fault path logs through the app logger in place of `console.error`.
- A duplicate of a unique value (Postgres 23505) answers 409 `already_exists` with what to do (RFC 9110 15.5.10). The 500 message says to try again and to tell the platform team if it keeps failing.
- The portal's `api()` takes only GET, POST, PUT, PATCH or DELETE. The add-user form's example address is `name@agency.example` (RFC 2606).

## 2026-11-08 Sampling: the plan read flags undersampling that must be made up in the fiscal year

- SAM-14 in `analysis/qc_platform/BUSINESS_RULES.md` is High. Graham O'Neill confirmed the rule as subject expert on 2026-11-08.
- Undersampling (7 CFR 275.11(c)(2): "Excessive undersampling must be corrected during the annual review period"). `GET /api/sample/plan` returns `drawnToDate`, the rows on the sample list for the year and type, and `undersampledBy`, the whole cases the list is short of the plan's share for October through the latest month with a list. While `qc.sample.undersampling_correction_required` is true and the shortfall is more than the agency's limit, `undersampleNotice` says how many cases to draw before the fiscal year ends; otherwise it is null.
- New agency setting `sampling.undersampleLimitPct` in `server/config.ts`: percent of the plan's share, default 5, from 0 to 50. 7 CFR 275 and Handbook 310 do not say what "excessive" is, so each agency sets it. The `sampling` block now always exists, with its defaults, when a deployment file leaves it out.
- The Sample plan panel on the payment error rate page shows the notice as a warning.
- `BUSINESS_RULES.md` line references into `test/sampling.test.ts`, `server/domain/sample_service.ts` and `server/domain/qc_rules.ts` point at the current lines again; the SAM-12 to SAM-16 change had moved them.

## 2026-11-08 Sampling: no substitution, a reselected case reviewed each time, and an alternative design with FNA approval

- SAM-12, SAM-13 and SAM-16 in `analysis/qc_platform/BUSINESS_RULES.md` are High. Graham O'Neill confirmed each rule and plan as subject expert on 2026-11-08.
- No substitution (7 CFR 275.11(c)(1)). `POST /api/sample/list` reads `qc.sample.substitution_allowed` for the sample month. A file that puts another month, type or case number behind a loaded review number gets 409 `conflict`, cites the regulation, says nothing was loaded and says what to do. The audit entry names the rule.
- A reselected case is reviewed each time (7 CFR 275.11(c)(1)). `POST /api/intake` reads `qc.sample.reselected_case_reviewed_each_time` and names it in the audit entry. Each review number on the list becomes its own review; nothing joins reviews by case number. A test loads one case number in two months, and one negative case twice in one month, and gets four reviews.
- Alternative design (7 CFR 275.11(b)(4)). `PUT /api/sample/plan` takes formula `alternative`. While `qc.sample.alternative_design_requires_fns_approval` is true it needs `fnaApprovalRef` (1 to 200 characters), and it always needs `requiredAnnual`, the size FNA approved, because the regulation gives no formula. `GET /api/sample/plan` returns `fnaApprovalRef`. A rule record that says what the regulation forbids stops the work with a 409 `bad_value` that says how to fix it.
- `server/db/schema.sql`: `sample_plans.formula` allows `alternative`, and `sample_plans.fna_approval_ref` is new. The schema changed in place (the pre-launch rule, `server/db/client.ts:31`), so rebuild existing development databases ([Rebuild a database](DATABASE.md#rebuild-a-database-before-launch-only)).
- `BUSINESS_RULES.md` counts are recounted from the rule entries: the corrective action row and total had not counted CAP-07 to CAP-10 as High, and those four now name their test file.
- `server/domain/sampling.ts` comments say "agency-computed" in place of "State-computed" (docs/COPY_STANDARD.md; Codacy review of PR #115).

## 2026-11-08 Four internal ids say FNA: role, help contact, policy document type and rule authority

- Owner decision, 2026-11-08: the role `fns_reviewer` is now `fna_reviewer`, the help contact `fns_regional_office` is `fna_regional_office`, the policy document type `fns_memo` is `fna_memo`, and the rule authority `jurisdiction_set_fns_approved` is `jurisdiction_set_fna_approved`. The Keycloak demo group `qcp-fns_reviewer` is now `qcp-fna_reviewer`. The demo reviewer's office reads "FNA Regional Office"; its sign-in `fns@demo.example` is unchanged.
- `server/db/schema.sql` changed in place (the pre-launch rule): the `doc_type` check on policy documents lists `fna_memo`. Rebuild existing development databases (docs/DATABASE.md, "Rebuild a database"). A database that still holds `fns_memo` or an account with the role `fns_reviewer` does not match the new code.
- `validateInvariants` refuses a settings file that still uses `fns_reviewer` in `roles`, `roleExclusions` or `auth.idpRoleMapping`. The message names `fna_reviewer`. Role names built from ids now show "FNA" in capitals.
- The `fixed_permission_limits.ts` message says "an agency may not restrict federal reviewer access" in place of "a State".
- Unchanged on purpose: the rule id `qc.sample.alternative_design_requires_fns_approval`, the other `fns` ids (listed in `.handoff/backlog.md`), and every FNS citation.

## 2026-11-08 The agency is named FNA in the code and screens; FNS stays only in citations

- Text, comments, API tag descriptions and two database messages now name the federal agency the Food and Nutrition Administration (FNA). The Phase 2 exit in the brief asks that `git grep -w FNS` return only citations and history.
- FNS stays where it names a document or quotes one: Forms FNS-380-1 and FNS-245, FNS memos, FNS Handbook 310, the FNS State Options Report, the published FNS tables and data, and 7 CFR text. 34 server and portal files still say FNS, all of that kind; before this change 42 files did, many naming the agency.
- `server/db/schema.sql`: the two cleared-case messages say "released to FNA". The schema changed in place (the pre-launch rule), so rebuild existing development databases (docs/DATABASE.md, "Rebuild a database").
- Comments in `server/domain/sample_service.ts` say "agency-computed" in place of "State-computed" (docs/COPY_STANDARD.md).

## 2026-11-07 A security manager decides privileged role requests (gate HG-14)

- Gate HG-14 "Privileged role grant" is new in `settings/policy/base.json`: the security manager, a fresh second factor and a reason. `POST /api/admin/role-grants/:id/decide` now checks it with `Policy.canDecide`, and refuses a decider who holds `user:admin` (NIST SP 800-53 AC-5). Before, any second administrator decided.
- `qc_director` joins `accountManagement.privilegedRoles` (owner decision, 2026-11-06). `validateInvariants` refuses settings with no HG-14, with HG-14 and no step-up, with a `user:admin` role or an HG-13 or HG-14 decider outside `privilegedRoles`, or with an HG-14 role that holds `user:admin`.
- `role_grant_requests.roles_at_request` keeps the account's roles when the request was sent. Approval compares them with the roles now, before and inside the transaction under the account row lock, and answers 409 when they differ. Approval also refuses the break-glass account and a requester who is no longer an active administrator.
- `POST /api/admin/users/:id/enable` refuses a turned-off account that holds a privileged role (403 `role_grant_required`, deny row). The administrator sends its roles through the roles route while it is off, and approval turns it on in the same transaction. Turning an account on, by hand or through the identity provider, and turning it off through the identity provider, close its waiting requests.
- `npm run admin:create -- ... --security-manager` creates the agency's first security manager while nobody holds the role.
- The same role sent twice counts once. The break-glass account is created turned off in one INSERT. A request id is checked after sign-in. The step-up and sign-in reset messages name the decider's role from the settings and an app code where `auth.mfa.appCodeRoles` allows one.
- Review fixes: `admin:create --security-manager` counts only active holders, needs no administrator first (so an agency whose administrators and security managers were all turned off can recover), and counts and creates in one transaction under an advisory lock (audit `via: create_admin`). `roles_at_request` is `NOT NULL` in `CREATE TABLE`, and the unique index `role_grant_requests_one_waiting` keeps one waiting request per account; a role change closes a request it makes stale. A hand role change that removes HG-14's role from its last active holder gets 409 `last_decider`, under a per-agency advisory lock. Turning that account off is always allowed (NIST SP 800-53 AC-2(3), AC-2(h)); its audit row says `lastDecider: true`, the security role's notice names the recovery step, and `admin:create --security-manager` makes a new holder. An account made with only privileged roles is created turned off until approval. Only the break-glass service makes the `breakGlass.email` account. Approval re-reads the break-glass, identity provider and sender checks under the account row lock, and `enableAccount` checks the privileged-role rule under the lock.
- PR #109 review fixes: every turn-off of the last active HG-14 holder takes the per-agency lock after the account row lock (hand, sweep and provider paths), so the `lastDecider` marker is always written. `admin:create` makes an administrator while no active account holds a `user:admin` role, and a security manager while no active account holds HG-14's role, in either order, so it also recovers an agency whose holders were all turned off; `scripts/first_admin.sh` prints the security manager step. The SIEM export (`server/audit/siem.ts`) now forwards `role_grant.*` and `breakglass.*` rows, refusals too. The inactivity email to a privileged account says it comes back through a role request.
- Rebuild existing development databases: this change edits `role_grant_requests` in place in `server/db/schema.sql` (the pre-launch rule, `server/db/client.ts:31`), so a database built from main stops with `MigrationChangedError`. Delete the local PGlite folder (`./data`, or `QCP_DB_DIR`) and start again, or follow [Rebuild a database](DATABASE.md#rebuild-a-database-before-launch-only) for a hosted one.
- The Security notices page lists waiting requests for the security manager, who approves or refuses with a reason. The Accounts page names the decider from the settings and sends the request for a turned-off privileged account. `/api/how-it-works` marks each role `privileged`.

## 2026-11-07 CircleCI runs the merge gate beside GitHub Actions

- `.circleci/config.yml` is back. It runs the same jobs as `.github/workflows/verify.yml`: `npm run verify -- checks`, 3 test parts on Postgres 18.6 with coverage, and the changed-line coverage check. Tool versions come from the same files (`.nvmrc`, `package.json` devEngines, `portal/package.json`, `requirements-dev.txt`). It compiled clean with the CircleCI connector's `validate_config`; orb `circleci/node` 7.2.1 is the newest release (read 2026-11-07).
- A pull request merges when either service is green on its head commit and neither is red. GitHub stopped starting Actions jobs on 2026-11-07 for billing (run 42394381667); CircleCI's credits ran out on 2026-11-01. Each service posts its own check, so the one with minutes left records the result.
- A Claude Code session runs the gate only when neither service can run, with the test parts one after another (`docs/CONVENTIONS.md`, "Running the tests"). PR #110, which made the session the only gate, is closed: the owner's rule of 2026-11-07 is to rely on outside tools.

## 2026-11-07 Fixes from a browser walk of the four staff flows

- `PATCH /api/cases/:id` (`cases.update`) now answers `{ok: true, version}`: the case version after the change. The case screen runs its saves one at a time, each on the version the previous save returned. Before, leaving one narrative box and then switching tabs sent two saves on the same version; the server refused the second (409) and what was typed in it was lost.
- Letter fields `{{sent_on}}`, `{{response_due}}`, `{{effective_date}}` and `{{appeal_deadline}}` are written out in the letter's language ("November 17, 2026"; "17 de noviembre de 2026"). `{{sample_month}}` uses the letter's language too. Before, the dates read 2026-11-17.
- A letter with no approved template names the language and says where to write and approve it. The Templates tab's empty message fits who reads it.
- The screen label "State figure" is now "Agency figure" (`portal/lib/terms.ts`, `docs/COPY_STANDARD.md`), and the case checklist says "the allotment the agency authorized".
- The income chart on the Computation tab uses round axis steps, and says in a sentence that there is no income when gross income is $0 on both sides.
- `npm run e2e:roles` (`scripts/role_sweep.py`) registers each role's passkey on Chromium's virtual authenticator, since every role needs one by default (`auth.mfa.appCodeRoles` is empty).

## 2026-11-07 A negative QC case records its FNS-245 findings and can be cleared

- `settings/data/fns-245-codes.json` adds FNS-245 items H (action type), J (notice), L (validity of the recorded reason) and M (expanded review), from `settings/sources/fns-245-with-instructions.txt`, and the recorded reason codes 1 to 33 and 99 from Handbook 310 (2026) s.1360 Figure 3. The 2006 instructions list only 1 to 30; the owner chose the newer handbook list (2026-11-07). `test/negative_review.test.ts` checks every code against the stored sources.
- `server/domain/negative_review.ts` decides whether the sampled action was valid under Handbook 310 (2026) s.1350.2: invalid when the notice broke the rules (item J code 2) or the recorded reason is invalid, unless a review beyond the record found that reason correct (item M code 1). Item M code 2, valid for a reason the agency did not give, counts as invalid because the notice must match the reason (owner's decision, 2026-11-07).
- A negative case coded complete (item N code 1) must carry items H, J, K and L, and M(b) with M code 2, before it leaves Determination. It has no benefit computation, so it skips the variance and tolerance checks. It moves through file assembly and supervisory review like an active case.
- Clearing a negative case freezes its findings in the new table `negative_case_results` (disposition, valid or invalid, items H to M(b), input hash), which refuses any change or removal.
- The case screen shows the FNS-245 findings form on a negative case coded complete; `GET /api/reference` adds `FNS245`.
- Still not built: the negative transmittal (no stored SNAP-QCS layout for FNS-245) and a computed negative case error rate.

## 2026-11-07 Negative QC cases store their disposition from Form FNS-245

- `settings/data/fns-245-codes.json` holds the FNS-245 item N disposition codes, read from `settings/sources/fns-245-with-instructions.txt` (Handbook 310 Appendix D, OMB 0584-0034): 1 Review completed, 2 Not subject to Review/Listed in Error, 3 Incomplete/Review Not Processed, 4 Case deselected/correction for oversampling (7 CFR 275.13(e)). `test/findings.test.ts` reads the codes from the source text and checks the code file against them.
- A reviewer records the disposition of a negative case through `PATCH /api/cases/:id` (`cases.update`), as for an active case. A negative case cannot leave Determination without one. An unknown code is refused with a message that lists the FNS-245 codes. The database rule that kept negative cases without a disposition is dropped (`cases_check`). `GET /api/reference` adds `NEGATIVE_DISP`.
- The trigger check counts the 7 CFR 275.16(b)(4) negative "not complete" share from the stored codes, the same way as the active share: code 3 out of the cases coded 1 or 3, and unavailable while any negative case of the year has no code. Typed negative counts are refused, so a caller that sent `negative` must leave it out. The reply and the audit row add `negativeSample`.
- Not built: a transmittal for negative cases. `draftTransmittal` takes active cases only, and the SNAP-QCS upload layout for FNS-245 is not stored (`.handoff/backlog.md`).

## 2026-11-02 Each active QC case stores its disposition

- `cases.disposition` holds the FNS-380-1 item 7 code of an active case: 1 Complete, 2 Not subject to review, 3 Incomplete or 4 Case deselected (`settings/sources/fns-380-1-with-instructions.txt`, item 7; 7 CFR 275.12(g)). The codes come from `settings/data/fns-380-1-codes.json`, and the database refuses any other code. It is null until the reviewer records it. A cleared or released case cannot change it.
- A reviewer records it through `PATCH /api/cases/:id` (`cases.update`) with the same per-case check as the other work fields, and on the case screen under the computation. An active case cannot leave Determination without one. An unknown code is refused with a message that lists the codes.
- The Federal upload file sends each case's stored code in `380.D.Disposition`, in place of a fixed `1`. A case coded 2, 3 or 4 carries no finding (item 8) or error amount (item 10). A cleared case with no disposition stops the file and is named in the message.
- The trigger check counts the 7 CFR 275.16(b)(4) active "not complete" share from the stored codes: code 3 out of the cases coded 1 or 3. It reports the share as unavailable while any case of the year has no code. Typed active counts are refused. Negative counts are still typed in, because the Form FNS-245 codes are not stored.

## 2026-11-01 CircleCI is removed; npm run verify is the merge gate

- `.circleci/config.yml` is deleted. CircleCI's usage ran out on 2026-11-01 at 18:31 UTC, and the owner decided not to rely on it. A pull request merges on a full `npm run verify`, run in a Claude Code session or locally, with the result posted on the pull request.
- `scripts/verify.sh` now runs the 2 checks that lived only in CircleCI. `dependency-check` runs osv-scanner 2.7.0 on both lockfiles, downloaded once into `~/.cache/qc-platform` and checked against its SHA-256, with the license allow-list in `ALLOWED_LICENSES`. `coverage-check` runs after a full run, which now always writes `coverage/lcov.info` with c8, and fails when changed lines are under 90 percent covered (diff-cover against `origin/main`).
- `README.md`, `docs/CONVENTIONS.md`, `docs/agent_engineering.md`, `osv-scanner.toml` and 2 backlog items are updated. The coverage paragraph in `docs/CONVENTIONS.md` now names c8; it still described Node's built-in coverage.

## 2026-11-01 CircleCI spends fewer credits

- `dependency-check` runs on CircleCI's small base image, `cimg/base:2026.11-24.04` pinned by digest, in place of a medium machine VM. It needs only curl and sha256sum.
- The tests and coverage-check jobs stop at once, as passed, when a branch changes only `.handoff/`, `analysis/` or `research/`. No test reads those folders. `docs/` is not on the list, because tests read `docs/CHANGELOG.md` and `docs/NIST_800_53_MAP.md`. The checks job still runs on every commit, and main always runs everything. The stop uses `circleci-agent step halt` (CircleCI configuration reference, "Ending a job from within a step", read 2026-11-01).
- Working rule: one green run per pull request. Main is merged into a branch only when GitHub reports a conflict.

## 2026-11-01 The ESLint config has ESLint's default name, eslint.config.js

- `code_style_guide.js` is now `eslint.config.js`, the file ESLint looks for by default (eslint.org, "Configuration Files"). The commit hook and the `format` and `format:check` scripts run `eslint` with no `--config` flag. Codacy Cloud finds an ESLint config only by this name, so it can run the repo's own rules.
- The gts block that treats `eslint.config.js` as CommonJS no longer lists it, because this repo's file is an ES module (`"type": "module"`).

## 2026-11-01 The web app is linted for React hooks and accessibility

- `code_style_guide.js` runs `eslint-plugin-react-hooks` 7.1.1 and `eslint-plugin-jsx-a11y-x` 0.2.0 (recommended rules) on `portal/**/*.tsx`. `eslint-plugin-jsx-a11y` 6.10.2 declares ESLint 9 at most, so the es-tooling fork is used until a release supports ESLint 10.
- The 27 hits they found are fixed in the code, so `eslint-suppressions.json` did not grow. Scroll boxes now carry `role="region"`; `usePages`, the menu and `useApi` set state during render when their input changes (react.dev, "You Might Not Need an Effect"); app start-up and `useApi` set state only when a request settles; the sign-in page reads its session with `useEffectEvent`; the Timeliness page builds its groups with a plain function; the sign-in notice and Reports read the clock outside render; 2 `autoFocus` props are removed.
- `osv-scanner.toml` allows axe-core (MPL-2.0) and caniuse-lite (CC-BY-4.0) by name, as lint-only packages that are not shipped.

## 2026-11-01 The 7 CFR 275.16(b) trigger check runs on Z3 and makes the year's draft plan

- `POST /api/corrective-actions/trigger-check` (permission `ca:write`): a person enters the fiscal year's FNA-published payment and negative error rates, the FNA notice date, and the active and negative sample counts. The check tests them against the `qc.cap.state_level_action_required` record on the rule engine and on Z3. A different answer from the two stops the check (`EngineMismatch`).
- When an item is met and the year has no open plan, a draft plan named for the fiscal year is made for a person to complete. Each check writes the audit action `ca.trigger_check` with the figures, results and Z3 hashes.
- Adapted from JAWN `jawn-iee/source/quality-control/cap/correctiveActionPlan.service.ts` (`checkThresholdAndAutoFlag`, `b75fbe6cf`). Its rolling 6-month count of open error reports, its fixed 6% and its fiscal year from the clock were not carried over.
- `server/rules/smt.ts`: `lt`, `le`, `gt` and `ge` now compare percents as Real values. Before this, Z3 could not read percent thresholds.
- Phase 1 of `analysis/qc_platform/MODERNIZATION_BRIEF.md`; the recipe is in `analysis/qc_platform/HARVEST_PLAYBOOK.md`.

## 2026-11-01 Every upload is scanned for viruses before it is saved

- New setting `documents.virusScan` (`url`, `timeoutMs`, default 30,000 ms) in `server/config.ts` names the jurisdiction's ClamAV server. `server/domain/documents/virus_scan.ts` sends each upload there with the clamd INSTREAM command (clamd(8)) after the file-type check and before anything is saved. It uses Node's `net` and `tls`, sends the host name (SNI) over TLS, and ends the scan at `timeoutMs`. clamscan 2.4.0, the most used npm client, was tried and dropped: its timeout does not end a scan that has started, so a scanner that never answers holds the upload, sends no SNI, and runs a local clamdscan binary on each call.
- A file with a virus is refused with 422 `virus_found`, and the audit trail gets `document.virus_found` with the virus names, size and hash. If the scanner does not answer, the upload is refused with 503 `scan_unavailable`. Nothing unscanned is stored. The OWASP File Upload Cheat Sheet (read 2026-11-01) says to run each file through an antivirus.
- A production deployment must set `documents.virusScan`, use a `tls://` address (a TLS proxy in front of clamd; put the agency's own certificate authority in `NODE_EXTRA_CA_CERTS`) and list its host in `outboundHosts`, or it refuses to start. Test and training copies without it print a warning at start-up.
- Tests in `test/virus_scan.test.ts` run a stand-in ClamAV server on a local port with the EICAR test file.

## 2026-10-30 Security headers come from helmet; changes sent by another site are refused

- `server/routes/gate.ts` sets the security headers with @fastify/helmet 13.2.0 (helmet 8.3.0) in place of hand-written headers. The Content-Security-Policy is the same as before. New: `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin` and `Origin-Agent-Cluster: ?1`, plus helmet's other defaults. `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` and HSTS only over https are kept. `Cache-Control: no-store` is unchanged.
- `style-src 'unsafe-inline'` stays. Without it, the built app loaded in Playwright had 2 CSP violations on each of the sign-in page, Home, Letters, Policy chat and My account. sonner 2 (`portal/components/ui/sonner.tsx`) adds a `<style>` element at load; react-remove-scroll (under `portal/components/ui/dialog.tsx` and `sheet.tsx`) adds one when a dialog opens.
- Fetch Metadata resource isolation (OWASP CSRF Prevention Cheat Sheet): a request that changes data and carries `Sec-Fetch-Site: cross-site` is refused with 403 `cross_site`. No header, `same-origin`, `same-site` and `none` pass. The SAML return is exempt. The CSRF token check is unchanged.
- Removed a dead `/scim/v2/` check in the gate (backlog item).
- Docs: `docs/AUTH_DESIGN.md` (Sessions), `docs/CONVENTIONS.md` (Security headers). Tests in `test/routes.guard.test.ts`.

## 2026-10-30 The letter PDF browser is shut in

- `server/domain/letters_pdf.ts`: Chromium starts with only the environment it needs (`PATH`, `HOME`, `TMPDIR`, locale, `TZ`, fontconfig and XDG folders). It no longer gets the server's whole environment, so `QCP_DATA_KEY`, `DATABASE_URL` and tokens stay out of the browser process. playwright-core 1.64.1 `launch({env})`.
- Each letter context is offline (`offline: true`), JavaScript stays off, and `context.route('**/*')` aborts every request except the page's own content (`about:` and `data:`). A letter that names an outside picture, style sheet or font still prints, without it.
- `printHtmlPdfs` prints whole HTML documents in these contexts; `makeLetterPdfs` uses it and adds the PDF/UA-1 metadata as before.
- Tests (`test/letters.verify.test.ts`): a letter with an outside picture, style sheet and font prints and the test server gets no request (the same page in a plain context asks for 2); the browser processes, read from `/proc`, hold none of `QCP_DATA_KEY`, the SCIM token variable named in `server/config.ts`, `DATABASE_URL`, `SIEM_TOKEN`, `NOTIFY_INBOUND_SECRET` or `CALL_HASH_KEY`.

## 2026-10-30 Pictures are checked with sharp, under a pixel limit

- `server/domain/documents/screen_file.ts` opens every picture with sharp 0.35.5 (libvips 8.18.7) in place of the hand-written PNG reader and JPEG size reader. The old PNG reader inflated the whole image with no size limit. The blank, blurry, too-small and damaged checks now run on PNG, JPEG, WebP, TIFF and HEIC/HEIF. A JPEG is measured directly, so the `low_detail` guess from bytes per pixel is no longer raised; the code stays in the list so stored flags still read. Flag codes and reasons are unchanged.
- New setting `documents.maxImagePixels` (default 100,000,000; floor 360,000; ceiling 268,402,689, sharp's own default). It is passed to sharp's `limitInputPixels`. A picture over it is read from its header only. Screening flags it as damaged, and an upload is refused (413), with words that ask for a scan at a lower resolution.
- Uploads may now declare `image/webp`, `image/tiff`, `image/heic` and `image/heif`. A picture upload is checked by sharp's reading of the header, which must name the declared format. PDF and text checks are unchanged.
- `screenFile` is async; `server/domain/documents/screening.ts` awaits it. The `documents` settings block now always exists (`prefault`), so `documents.maxUploadBytes` is read without a second default in `service.ts`.
- Upload errors say what to do next (`docs/COPY_STANDARD.md`).

## 2026-10-30 Every staff role signs in with a passkey; recovery codes are gone

- Default: every staff account needs a phishing-resistant second factor. That is a passkey or security key (WebAuthn; a synced passkey is fine at AAL2), or an agency OIDC sign-in whose ID token says `acr` is `phr` or `phrh`. Authenticator app codes are refused. Sources: NIST SP 800-63B-4 (July 2025) sec. 2.2.2; OMB M-22-09; OpenID Connect EAP ACR Values 1.0. AAL3 is not added; QC systems are Moderate impact (SP 800-63-4 sec. 3.3).
- Settings: `auth.mfa.phishingResistantRoles` and `auth.mfa.recoveryCodes` are removed. `auth.mfa.appCodeRoles` (default empty) lists roles that may use app codes, and `auth.mfa.appCodeReason` says why. The settings check fails on listed roles with no reason and on unknown roles. The break-glass administrator never may use app codes.
- Recovery codes are removed: the `recovery_codes` table, the `recoveryCode` field on `POST /api/auth/mfa/verify`, the recovery screens and the `recovery_code_used` notice.
- Lost key: `POST /api/admin/users/{id}/reset-sign-in` (`admin.resetSignIn`). It needs the new permission `user:reset_sign_in` (security manager only) and the new gate HG-13 (fresh second factor, reason). It removes the person's passkeys and app, ends their sessions, writes `auth.mfa.reset` and tells the person and the security role. Nobody can reset their own sign-in.
- Agency sign-in: a provider with `trustIdpMfa` is asked for `acr_values=phr`. Only `acr` `phr` or `phrh` skips the local key. `amr` `mfa` alone counts only for roles in `appCodeRoles`. SAML never counts.
- `locked_out` notices now also fire on a lock from wrong app codes.
- Tests sign in with a software passkey (`test/support.ts`).

## 2026-10-30 Coverage is checked on changed lines, in the repository

- `.circleci/config.yml`: the `coverage-upload` job, which sent coverage to Codacy and waited on a `CODACY_PROJECT_TOKEN` that was never added, is replaced by `coverage-check`. It merges the 3 lcov parts with diff-cover 11.0.0 and fails when lines a branch adds or changes are under 90 percent covered. No job reads a secret now. Codacy's pull request check for code issues is unchanged; it needs no token.
- `npm run test:coverage` adds `--enable-source-maps`. Without it, a function that never ran counted as covered.
- `docs/CONVENTIONS.md` (Running the tests) gives the rule, the source and the local command.

## 2026-10-27 Codacy configuration file

- `.codacy.yaml` is new, at the repository root where Codacy reads it (from the default branch). It leaves `research/**` out of Codacy's analysis: the research notes are Markdown working papers, and a local scan on 2026-10-27 found their style warnings made up about half of the 560 Markdown findings. Per Codacy's docs the file's excluded paths replace the "Ignored files" list in the Codacy app, and the file cannot turn tools or patterns on or off; that stays in the Codacy app and the Codacy CLI.

## 2026-10-27 Test coverage reports go to Codacy (PR #71)

- `npm run test:coverage` is new. `scripts/verify.sh tests <part> <file>` writes an lcov report for one part of the tests (Node's built-in coverage, paths relative to the repository). `.gitignore` lists `/coverage`.
- `.circleci/config.yml`: the 3 test parts on the pinned Node write an lcov report and hand it on. A new `coverage-upload` job, the only one that receives the `CODACY_PROJECT_TOKEN` secret (from a CircleCI context named `codacy`, once `context: codacy` is added to the job; the line is left out until the context exists because CircleCI's docs do not say what happens otherwise) and the only one that runs none of the branch's package code, sends the 3 reports to Codacy as partial reports and then closes the report. It stops before any download while the token is missing, checks Codacy's `get.sh` against a pinned SHA-256 and pins the reporter to 14.1.3 (the script checks the reporter's own SHA-512); updating either is one deliberate edit in that job. The config compiles with the CircleCI connector (org gh/Nash0984). Two independent reviews of the pull request led to the separate job, the token guard and the `coverage/` folder creation in `verify.sh`.

## 2026-10-27 One list of CI tool versions

- `dev/ci/Dockerfile` is removed. It was the recipe for the old GitHub CI image, nothing built it after GitHub Actions went off, and `.circleci/config.yml` repeated its versions. `.circleci/config.yml` is now the only place that pins ruff, ShellCheck, shfmt and reuse. `docs/CONVENTIONS.md` points there, and the README no longer names the file.

## 2026-10-27 second look: the learner keeps a rule only after a false-discovery check

- Problem: the second-look learner kept a rule when its error rate on later cases was at least 1.3 times the group's rate. That cutoff did not account for how many rules a run tried, so some kept rules could be chance.
- Fix: `learnRules()` in `server/domain/second_look_train.ts` tests every rule a run tries on the earlier cases. Each rule needs at least 30 earlier cases and gets an exact one-sided binomial p value against the group's base rate. One Benjamini-Hochberg pass at 10 percent admits rules across the whole run. An admitted rule is kept only if the 99 percent Wilson lower bound on the later cases is at least the later cases' base rate. Kept rules are ranked by their lower bound on the earlier cases. Later cases confirm a rule and never choose between rules.
- The binomial tail and the Benjamini-Hochberg step are short custom code, because the repo has no statistics package. `docs/SECOND_LOOK_DESIGN.md` describes the new check.
- Test: `test/second_look_train.test.ts` has 3 new cases (a planted pattern passes the check and kept rules are in lower-bound order, the binomial tail matches hand-worked values, Benjamini-Hochberg admits the right prefix). All 338 second-look tests pass.
- Commits: `9ba9646`.

## 2026-10-26 The uncapped benefit feature can go above 1.0

- `unc_rawben_rel_max` in `server/domain/second_look_features.ts` now lets net income go below zero, as the Better Government Lab defines it (brief of May 22, 2026, Table 1). Before, it reused FNS-380 line 33, which is built from net income floored at zero, so the ratio never passed 1.0 and every delivered rule that needs more than 1.0 could never fire (6, 11, 8 and 11 rules in the four Delaware lists). The share of net income is read from the rate line 33 used, not typed in the feature.
- Below zero the share is exact; upstream rounds it to the dollar, a difference under $1 on a maximum allotment of hundreds. The FNS-380 lines in `calc.ts` are unchanged.
- Rerun the back-test and evidence before the screen is turned on: earlier numbers were computed with the floored feature.

## 2026-10-25 CI runs on CircleCI, GitHub Actions is off

- `.circleci/config.yml` runs `npm run verify` on each push and pull request, with the same jobs as the GitHub Actions workflow it replaces: one `checks` job (`npm run verify -- checks`) and 3 test parts (`npm run verify -- tests <part>/3`) on Node from `.nvmrc` and on Node 26. Postgres 18 runs in a Docker container behind `TEST_DATABASE_URL`. Each job is a Linux virtual machine (Ubuntu 24.04) that installs its own tools at the versions pinned in `dev/ci/Dockerfile`, so the setup needs no registry login and no secret. It uses the `circleci/node` orb 7.2.1, read through the CircleCI connector on 2026-10-25, and compiled clean with the connector's `validate_config`.
- `.github/workflows/check-every-pull-request.yml` is removed, so GitHub Actions no longer runs and no longer builds or pushes the CI image or uses the repository's app tokens. `dev/ci/Dockerfile` stays as the list of tools and versions. The owner chose, on 2026-10-25, to install the tools in each job instead of keeping a prebuilt image.
- Not yet run: CircleCI cannot see the repository until it is connected as a project. The first run proves the machine image name, `sudo`, the PDF browser install and the Node 26 install.

## 2026-10-25 CI runs the tests in 3 parts at once

- `.github/workflows/check-every-pull-request.yml` has one checks job on the pinned Node and 6 test jobs: parts 1 to 3 on Node 24 and Node 26. Each test job has its own Postgres 18. A pull request finishes in about 7.5 minutes, down from about 10.5.
- `scripts/verify.sh` takes `checks` (every step but the tests) or `tests <index>/<total>` (one part, Node's `--test-shard`). With no argument it runs everything, as before. A part on Postgres gets 460 seconds (560 with the coverage report, which added about 79 seconds on CircleCI: 367 s without, 445 s with); the slowest measured part took 369.
- Every CI job runs inside one image, `dev/ci/Dockerfile` (`ghcr.io/nash0984/qc-platform-ci`): Chromium from the `playwright-core` version in `package.json`, the Noto Sans, Noto Sans CJK and Noto Naskh Arabic fonts the letters use, and ruff, ShellCheck, shfmt and reuse at pinned versions. No job calls `apt-get`, so a slow Ubuntu mirror (about 40 KB/s on 2026-10-25, two jobs stopped at the 5-minute install limit) no longer stops a run. The first job builds the image only when `package.json`'s Playwright version or the Dockerfile changes.

## 2026-10-25 sign-in: the role claim can be a path, and a Clerk setup page

- Problem: Clerk's ID token has no `groups` claim and no `groups` scope. It sends custom data as the object claim `public_metadata`. The platform read only top-level claims, so a person signing in through Clerk always got `no_role`.
- Fix: `claimAt()` in `server/auth/federation.ts` reads a claim by its exact key, or by a path of keys joined by dots, such as `public_metadata.groups`. The role claim (`auth.idpRoleMapping.claim`) and the staff id claim (`auth.idpStaffRefClaim`) use it. A claim whose name contains dots still works as written. No library was added.
- Test: `test/api.test.ts`, "OIDC: the role claim can be a path inside an object claim". It fails without the change.
- New page: `docs/CLERK.md` (set up Clerk as an OIDC provider, what differs from Okta, the limits). Clerk's own page says it has no FedRAMP authorization, so the page limits it to development, demos, training and agencies with no provider of their own.
- Not checked: a live Clerk application. Creating an OAuth application needs the Clerk dashboard.
- The owner chose "one more OIDC provider" on 2026-10-25 and approved the name `CLERK.md` with that choice.
- Commits: `d148cda`.

## 2026-10-25 stages: the default stage names use the regulation's words

- Problem: two default stage names were not regulation terms. 7 CFR 275.12(c) calls the interview step "field investigation". 275.12(f) calls the findings step "Reporting of review findings".
- Fix: `workflow.stages` and `workflow.stageKinds` in `settings/policy/base.json` now read "Field investigation" and "Reporting of review findings". The case page tab and its button read "Field investigation" and "Complete field investigation". The architecture diagram and 3 tests use the new names.
- Kept: the stage kind ids `field_work` and `file_assembly`, the stage "Determination" (275.12(e)), "Supervisory review" (275.10(c)(3)), and "Transmitted" (275.10(c)(4) says "transmission"). "Cleared" has no regulation term and is undecided.
- An agency can still set its own stage names in its settings.
- The owner chose both new names on 2026-10-24, and the JAWN and QC design systems use them.
- Commits: `6c2fefb`.

## 2026-10-23 dates: every screen and service counts dates in the agency's time zone

- Problem: the server and the portal took the calendar date from the UTC clock. From 8 pm in New York, "today" read as tomorrow. Deadlines, late checks, report periods, month buckets and the QC sample wall window moved a day or a month early.
- Fix: `todayYmd(timeZone, now)` and `timeHm(timeZone, now)` in `server/domain/deadlines.ts` give the agency's date and clock time. They use `Intl.DateTimeFormat` (ECMA-402, built into Node), so no date library was added. The zone comes from `accountManagement.workHours.timeZone`.
- Services that now use the agency date: cases, corrective actions, regional, rule changes, notifications, background jobs, QA follow-up, analytics, reference data, account watch, reviewer reports, sample wall, pre-approval checks, QA flags, hearings, letters, disputes, training, ops, alerts and eligibility-system runs (including the run day and the HH:MM run time).
- The setting must be an IANA zone name (Area/City) or UTC. An offset such as `+05:00` is refused, because JavaScript and Postgres read it in opposite directions. All four agency settings use America/New_York.
- Cycle days count whole calendar days from the assigned date. Only a difference of -1 (the old next-UTC-day date) counts as 0 days. A lower value stays visible in the report as a wrong date.
- Screens: `/api/config/public` adds `agencyTimeZone`. `portal/lib/api.ts` `todayYmd()` formats in that zone, so today, days left and the fiscal year match the server. The owner approved the field name on 2026-10-23.
- One fiscal-year function: `fiscalYearOf` in `sampling.ts` replaces two private copies in `cases.ts` (2026-10-22, `16d320d`).
- Commits: `7f1e71e`, `2d1f5e8`, `264743a`, `1b0e0c5`, `a57bbf5`, `ec04388`, `4459eab`, `2b50f4e`, `d27b1f4`.

## 2026-10-23 hearings: the benefit-cut check needs a hearing permission

- `GET /api/hearings/guard/:caseId` told any signed-in user or API key whether a hearing held a household's benefit at the earlier amount, with the frozen amount (SEC-015). It now needs `hearing:manage` or `hearing:decide`, the same permission as the hearing list. A refused call is logged as `hearing.guard` with the case id.
- A case id that is not in the agency now answers 404 "Case not found". Before, it answered "not blocked", which reads as "the cut may go ahead".
- The check cites 7 CFR 273.15(k)(2): once benefits continue pending a hearing, the agency must not cut them before the decision.
- A database check, `hearings_frozen_benefit_when_held`, refuses a held benefit with no amount (7 CFR 273.15(k)(1)).
- The 15 hearing refusal messages now say what to do, for example "You do not have permission to do this. Ask your administrator." The two separation-of-duties refusals name who can act (Copy standard, "Errors and empty states").
- Staff only for now (owner decision, 2026-10-23). An eligibility-system key gets access when such a connection exists.
- Four test gaps from the review of pull requests 33 to 35 now have tests: the author of a hearing decision cannot approve it, the person who scheduled a hearing cannot decide its continuance, a request with no earlier amount holds nothing, and the zone switch in the date test.
- Commits: `97fd46f`, `87de42c`, `ade9822`, `9b91fb0`, `1769fd0`, `4a9a8f0`.

## 2026-10-23 rates: all 53 SNAP QC jurisdictions, and rate data checked against stored tables

- `reference_data/jurisdictions.json` grows from 14 to 53 rows: 50 States, DC, Guam and the U.S. Virgin Islands. Names and codes follow the Census ANSI/USPS list (read 2026-10-23). At start the app adds missing rows to the `jurisdictions` table and changes none.
- `portal/lib/terms.ts` gives `jurisdictionName()`. The eligibility system page and the schedule picker show names in place of codes.
- FY2024 national row: 9.26 percent over, 1.67 percent under, 10.93 percent, tolerance $56 (FNS "SNAP Payment Error Rates FY2024", June 30, 2025). FY2025 national row: 9.28 percent over, 1.33 percent under, 10.62 percent, tolerance $57 (FNA "SNAP Payment Error Rates FY2025", June 24, 2026). All 53 FY2025 jurisdiction rows match the same table.
- The error tolerance now lives only in `settings/rules/snap.json` (`snap.param.tolerance`). The unused copy in the national rates file is removed.
- `test/error_rate_data.test.ts` compares each FY2022 to FY2025 row by jurisdiction name plus over, under and rate, and reads the stored FNS and FNA tables. A swap between two jurisdictions now fails.
- Commits: `3d8abf8`, `c9314f5`, `808cce2`, `ca8c3a6`, `2424b4b`, `35c34a3`.

## 2026-10-23 repo checks: verify on every pull request, Node 24, GitBook sync

- `.github/workflows/check-every-pull-request.yml` runs `npm run verify` on every pull request and on main. It uses Node 24 (`.nvmrc`) and Node 26, Postgres 18 behind `TEST_DATABASE_URL`, the PDF browser, Noto fonts and the four lint tools. Actions are pinned to commit SHAs. The token is read-only. The install step stops after 5 minutes and the job after 20.
- `.env.example` lists the 33 environment settings that the server, scripts and tests read, with no values.
- `scripts/verify.sh` prints every failed test in full, opens with the count of failed tests and suites, and says when a step hit its time limit. TAP counts are read on Node 23 and later (`e479930`).
- README "Run it" lists every setup step and starts with `nvm use`.
- GitBook Git Sync: `gitbook-docs.yaml` points GitBook at `docs/`. GitHub stays the only place docs are edited.
- Commits: `fd945e7`, `96093f2`, `e6cfc6c`, `fa91a6d`, `2a1e40b`, `b32b36f`, `de82428`.

## 2026-10-22 messages and database: one sender, one Postgres driver, one daily summary time

- Staff alerts, security notices and household notifications read one sender setting, `messageProvider` (moved from `notifications.provider`). Household rules (consent, quiet hours, STOP) stay in `notifications` and never touch staff email.
- New `alerts` settings block with `alerts.dailySummaryTime` (default "08:00"), read in `accountManagement.workHours.timeZone`. It replaces a 12:00 UTC time fixed in code. "Digest" is now "summary" in code, schema and API.
- Staff emails carry their own subjects: "New alert: <rule>", "Escalated alert", "Your daily alert summary" and "Security notice". Staff timers run whenever `QCP_SCHEDULER=1`.
- The sender address comes from `brand.emailSender` in the agency settings. `SMTP_FROM` is gone. Nodemailer 10.1.7 pools its connection.
- The database uses node-postgres over TCP only. Removed: `@neondatabase/serverless`, `ws`, `@types/ws`, the `DATABASE_TRANSPORT` switch and its test. Neon's connection guide says a long-running server uses node-postgres.
- Commits: `cb54cfb`, `5b30b9c`.

## 2026-10-22 supervisory review: the stage uses the regulation's name

- The step where a supervisor clears or returns a finished review is "Supervisory review", the name in 7 CFR 275.10(c)(3). The decision words stay "clear" and "cleared" (FNS-380 item 21, "Date Cleared"). "Second-party review" no longer labels this step, because Handbook 310 section 154.6 makes it an optional extra pass.
- Renamed: stage kind `clearance` to `supervisory_review`, default stage name, settings block `workflow.clearance` to `workflow.supervisoryReview`, gate HG-3's name and task kind, and the portal names and copy.
- Kept: the `clearances` table, `POST /api/cases/:id/clearance` and the audit action names.
- Commit: `cb48b8b`.

## 2026-10-22 code quality: no explicit any, error replies on every API operation, money in dollars

- Tracker item 97: explicit `any` is replaced with real types in `server/`, `portal/`, `scripts/` and `test/`. `no-explicit-any` stays a warning in `code_style_guide.js` until the last uses are gone.
- Every operation in `openapi.json` lists the gate's error replies (400, 401, 403, 429 and 500) as references to the shared replies. Redocly warnings fall from 1,202 to 816. Fifteen SCIM operations and 5 public routes are left out on purpose. Library: `@fastify/swagger` 9.9.2 `transformObject`; Redocly CLI 2.64.1.
- The case file PDF and "My findings" printed cents as dollars ($123.45 showed as $12,345.00). Both now convert, and `usd` in `portal/lib/api.ts` replaces six local copies.
- A rule source name must now match the stored document's id. 144 records used a different name from the manifest and passed because the check compared only the digest.
- `docs/rules-layout.md` now matches the 20 files in `settings/rules`.
- Commits: `32e445c`, `83d721a`, `8e51e07`, `1bbb614`, `9147189`, `c4be21f`, `4be7849`, `69c5cc9`, `2eb007e`, `59a1a9a`, `7c590f3`, `a75fffe`.

## 2026-10-21 letters: every letter and batch as a PDF, with a viewer

- Each letter is now a PDF. The PDF is made when the print batch is made and saved with a SHA-256 fingerprint in the new `letter_pdfs` table. Nobody can change or delete it.
- New routes: `GET /api/letters/:id/letter.pdf` and `GET /api/letter-batches/:id/letters.pdf`. Both need `letter:send` and access to the case. A letter not yet in a batch gets a fresh PDF that is not saved.
- New buttons: "View letter (PDF)" on each prepared letter and on each Mailed letters row, and "View all letters in this batch (PDF)" once a batch exists.
- The viewer opens as a dialog on the same page. It has page, zoom, download and print controls.
- Each saved letter PDF is a tagged PDF (Section 508) with a title, a language and the PDF/UA-1 marker. veraPDF 1.28.2 passes it in English, Spanish, Chinese and Arabic. The joined batch PDF loses the tags, so use it for printing only.
- The server needs the Playwright Chromium browser and Noto fonts. Without the browser, the routes answer 503 with a message to ask the administrator (README, "Run it").
- Libraries: playwright-core 1.64.1 (makes the PDF), pdf-lib 1.17.1 (joins PDFs and adds the PDF/UA marker), react-pdf 11.0.0 with pdfjs-dist 6.3.289 (the viewer and its worker file). pdfkit moved from 0.17.2 to 0.20.2 on 2026-10-22, which drops two deprecated packages (`e5d6cb7`).
- The extra test is in `test/delaware.letters.test.ts`.
- Commit: `ad0cfff`.

## 2026-10-21 folders: the portal sits directly in portal/

- `portal/src/` moved up into `portal/`, so no `src` folder is left in the repo (owner approval, 2026-10-21). The `@` import path points at `portal/`. `@module` for portal files is the path below `portal/`.
- Commit: `f37082c`.

## 2026-10-21 sign-in: second-factor lockout gaps closed

- Wrong authenticator codes and wrong recovery codes count toward the same lockout. Both are refused with `locked` (423) while the account is locked. A right code clears the count only through one `UPDATE` that matches when no lock is active.
- A code is claimed in one conditional `UPDATE ... RETURNING`, so two requests with the same right code cannot both sign in (RFC 6238 section 5.2). Recovery codes are 40 bits, below the 64 bits that NIST SP 800-63B-4 section 3.1.3.2 treats as safe without rate limiting.
- Also fixed: the password lockout counts atomically (SEC-004), a password sign-in no longer resets the count for users with a confirmed authenticator (SEC-005), and the CSRF token is compared in constant time (SEC-008). Nodemailer moved from 6.10.1 to 10.1.7.
- Tests read `auth.lockout.maxFailures` in place of a fixed 5. `docs/AUTH_DESIGN.md` describes the lockout.
- Commits: `4d251e0`, `3599ee6`, `49ce8fb`.

## 2026-10-20 folders: src is now server, web is now portal

- `src/` is now `server/` and `web/` is now `portal/` (322 renames, owner approval 2026-10-20). Path text changed in 164 files: imports, `package.json` scripts, `tsconfig.json`, knip, ESLint ignores, docs and `CLAUDE.md`. Skipped on purpose: `settings/sources`, `research`, this file and `reference_data`.
- Commit: `e371214`.

## 2026-10-20 tests: one Postgres template copy per test

- With `TEST_DATABASE_URL` set, each test gets `CREATE DATABASE ... TEMPLATE` (about 0.1 second) from one migrated template per schema fingerprint. PGlite stays the fallback. A Postgres advisory lock (7261027) serializes template builds across test processes. The next template build drops old templates and copies left by crashed runs.
- `PgDb.close()` is safe to call twice. The test step limit depends on the database (`scripts/verify.sh`). A full run takes about 567 seconds on Postgres and 992 seconds on the embedded database.
- The database masking code (`server/db/mask.ts`) and its test are removed at the owner's request. Requirement DE-6.9 stays in the spec and `docs/TEST_MAP.md` marks it "Not built".
- Commits: `a4d2aad`, `a1f7cba`, `a6f9914`, `7d20f9f`, `95be283`, `e231f43`.

## 2026-10-20 letters: Mailed letters tab, and open tabs stay in the address

- Letters has a new tab, Mailed letters. It lists letters that went out in a print batch, with the certified mail tracking number, the receipt date and any return.
- Each mailed letter has two buttons: "Record certified mail" and "Mark as returned". Both open a short form. Both need `letter:send`.
- New route `GET /api/letters/mailed`. It lists at most 200 letters, newest first, and only for cases the person may read.
- The open tab now shows in the address, for example `#/letters?tab=templates`. A refresh, a shared link and the Back button all return to the same tab.
- This applies to every page with tabs: Alerts, Case, Document checks, Fair hearings, Language access, Letters, Policy manual, System health, Payment error rate, Post-QA audits, QA follow-up, Reports, Rules and sources, Extra check list, Staff and Training.
- A tab the person may not see, or that does not exist, opens the first tab instead. The case page no longer remembers its tab in the browser session.
- The extra test is in `test/delaware.letters.test.ts`.
- Commit: `60c08e7`.

## 2026-10-20 letters: certified mail record

- Each letter can now hold a certified mail tracking number and the date on the return receipt.
- 7 CFR 275.12(g)(1)(ii) counts only certified mail with a return receipt toward a finding that a household refused to cooperate with a QC review.
- New route `POST /api/letters/:id/certified-mail`. It needs `letter:send` and a letter that has been mailed.
- A return receipt date needs the tracking number first, and it cannot be before the mailing date.
- Letters still go by mail only. Text and email reminders follow each household's consent through the notification service.
- The Mailed letters tab (above) records it on screen.
- The extra test is in `test/delaware.letters.test.ts`.
- Commit: `d89ea83`.

## 2026-10-19 working rules: JAWN code may be copied in

- `CLAUDE.md` now allows copying JAWN code (the owner's own code). Before, JAWN was background reading only.
- Only the parts that work come across. Cut the broken parts. Fix each piece to this repo's names, headers and tests, with equivalence tests for carried-over behavior.
- Each commit names the JAWN source file and commit.
- Owner decision D-66, 2026-10-19.
- Commit: `e20ca00`.

## 2026-10-19 rules: proposing a change keeps the governing sources

- The rule change form now sends the governing sources of the version it started from. Before, the server refused every tier 0 and 1 proposal from the screen (tracker item 110).
- The form shows those sources as a read-only list under "Governing sources". You cannot add or edit them there yet.
- If a tier 0 or 1 rule has no governing sources, the form asks for a lower tier before it sends.
- The server message for missing sources says what is wrong and what to do. The code `governing_sources_required` is unchanged.
- The citation field error shows beside the field. The dialog no longer reads the `layer` and `office` fields, which rules no longer have.
- The web build config uses `import.meta.dirname`, which removes a Vite warning about its future config loader.
- 2 new tests in `test/rulechanges.test.ts`. 18 focused rule change and source tests pass.
- Commit: `7ac53c5`.

## 2026-10-19 hearings: days to carry out a decision

- The default days to carry out a reversed or remanded hearing decision is now 10, down from 30.
- 7 CFR 273.15(c)(1) says an increase "shall be reflected in the household's EBT account within 10 days of the receipt of the hearing decision".
- An agency may still set more days in the hearing settings. The rule allows more days only to use the household's normal issuance cycle.
- The default of 3 continuances a hearing may get stays. It is an agency choice. 7 CFR 273.15 sets no federal limit on postponements.
- New `test/hearings.test.ts` checks the 10-day default, the due date set when a reversed or remanded decision is approved, and an agency's own saved number. It runs through the API as the supervisor and the director.
- Not fixed yet: a postponement still moves the final action date in every case. 7 CFR 273.15(c)(4) allows that only for a household request, up to 30 days.
- Commits: `2adf29f`, `40affce`.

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
- Docs: the eligibility-system design says what is built and that no federal tax information loads today. The 7 CFR 277.18 note says the product owner asks each jurisdiction about funding at contract time.
- The source list no longer says the FNS-380-1 file supplies element 110.
- Commits: `ff6cb61`, `f7694e5`, `fe67e59`.

## 2026-10-19 rules: October 2026 amounts for Illinois, Maine and California

- Illinois: 10 rules get an October 2026 amount from IDHS Manual Release #26.26 (read online, no stored copy). Utility allowances are $565 heating/cooling, $472 limited, $80 single and $69 telephone. The standard deduction is $213/$225/$264/$304. The shelter cap is $769 and the homeless shelter amount is $206. The net income limit for 1 person is $1,330, the most for 1 person is $306, and the least for 1 or 2 people is $25.
- Maine: the household-of-4 standard deduction is $229 from October 2026. It is a draft rule from proposed Rule #248P (stored copy) and becomes active when Maine adopts the rule.
- California: the $185 verified medical expense ceiling and the $4 utility allowance reduction now run from October 2025 to September 2029, from CDSS ACL 26-04 (stored copy).
- All 13 are tier 1 and wait for sign-off.
- Not added: New York and New York City (9 rules), Maryland (3) and Virginia (4). New York GIS 26DC045 (2026-09-21) exists, but no tool could open the PDF. Maryland has posted no October 2026 notice. Virginia's SNAP manual for October 2026 was not found.
- Commit: `2cd1ab2`.

## 2026-10-19 rules: FY2027 error tolerance is $59

- New rule version `snap.param.tolerance` = $59 for 2026-10-01 to 2027-09-30 (FNS Policy Memo 26-05, from the FNA error tolerance page read 2026-10-19). It is tier 1, and no person has signed it off yet. Before this, a review in October 2026 or later failed with "tolerance not published".
- A copy of the page is stored as `settings/sources/fna-snap-qc-ett-2026-10.txt` and listed in the source manifest next to the November 2025 copy.
- Tests that assumed $58 for October 2026 now use $59. The test-only stand-in tolerance in `test/support.ts` is removed. A month after FY2027 still fails with "tolerance not published", and tests for that case now remove the FY2027 rule.
- Z3 proof tests now run inside Node with `z3-solver` 5.2.0 (MIT, official WebAssembly bindings) and no longer skip when Python is missing. CI runs `npm run verify` on every pull request and push to main.
- Commits: `3cfadc4`, `5e65083`, `5e47b28`, `73f72a9`, `3342a79`.

## 2026-10-18 database: migration login setting names

- The setting `allowOwner` is now `allowMigrationLogin`, and the result `owner-mapped` is now `migration-mapped`, to match the migration login. The word "owner" no longer appears in the database login code.
- Commits: `505fa35`, `9be9d87`.

## 2026-10-18 database: no row-level security

- Row-level security is dropped (owner decision D-28). Each agency has its own database, so a login reaches one database and the row policies had nothing to separate. `agency_id` stays on every table, and so do the login map, the group roles with their grants, and the audit log protections.
- Four database script defects that weakened agency separation are fixed.
- Commits: `5d08445`, `5e13a6c`.

## 2026-10-18 database: the jurisdiction list is a table

- New table `jurisdictions` (id, name, type, parents, effective_from, created_at, and `agency_id` like every table). `reference_data/jurisdictions.json` now only supplies the starting rows: at start the app adds any missing row and never changes one that is there, including one added in the app.
- A jurisdiction is any governing unit (federal, State, territory, tribal nation, county, city). A jurisdiction may have several parents, and `chain()` lists the jurisdictions above one, nearest first. Rule lookups, rule change checks, policy chat and the rules screens read the tree from the table at start. Settings validation at load time still reads the starting file, because it runs before the database opens.
- Not built yet: the screen where a platform owner adds a jurisdiction, and refreshing the tree after an add.
- Commits: `75a327e`, `088ebaf`, `a71cc41`.

## 2026-10-18 folders: config is now settings

- `config/` is now `settings/`. `config/states/` is now `settings/agencies/`, one folder per agency. The jurisdiction list moved out of the settings: `config/jurisdictions/jurisdictions.json` is now `reference_data/jurisdictions.json`, because the platform reads it as data and an agency does not tune it.
- 72 files of path references, the license annotations (`REUSE.toml`) and the NIST control map use the new paths. The `/api/config/...` routes keep their names. The `src/config.ts` module keeps its name for now.
- Unused re-exports in `src/rules/index.ts` are removed so the dead-code check passes. 496 focused tests pass.
- Commit: `825b475`.

## 2026-10-18 jurisdiction names replace State names in settings and rules

- Rule authority labels: `state_only` is now `jurisdiction_only` and `state_set_fns_approved` is now `jurisdiction_set_fns_approved`. The 3 New York City utility allowance rules carry the second label (NY OTDA GIS 25DC059).
- Agency settings: `brand.stateCode` is now `brand.jurisdictionId`, `brand.stateName` is `brand.jurisdictionName`, and `brand.stateFips` is `brand.jurisdictionFips`. The SNAP-QCS export error reads "Jurisdiction FIPS code must be two digits".
- Not yet renamed: `federalOnly`, and the `stateCode` and `state_code` names in the eligibility system pages, routes and tables.
- Commits: `371fa5a`, `3a49b3a`.

## 2026-10-18 database: the schema file is schema.sql

- `src/db/001_baseline.sql` is now `src/db/schema.sql`, the only schema file. Nothing is deployed, so no later file needs a number. Every reference (code, tests, docs, the NIST control map) uses the new name.
- Migrations 002 to 004 are folded into it. `rule_records` is keyed `id | jurisdiction | effective.from`, with no `layer` or `office` columns.
- The rule change and rules store tests insert that shape. The test that checked a made-up jurisdiction `XX` uses `MD` and `PA`. The federal-layer case is gone because the layer no longer exists.
- Commits: `ff51ae3`, `341722a`, `fcd30d9`.

## 2026-10-17 file and folder names in snake_case

- 271 files and 1 folder are renamed to snake_case with plain words (`accessSettings.ts` is now `access_settings.ts`; `policyChat/` is now `policy_chat/`). The owner approved every name, folder by folder. Nine got new plain names: `saved_extracts.ts`, `load_extract.ts`, `field_mapping_approvals.ts`, `case_for_recompute.ts` (src/iee), `read_lower_grade_cases.ts`, `fixed_permission_limits.ts` (src/policy), `rule_expression_check.ts` (src/rules), `list_manual_links.ts` and `dev_sign_in_setup.ts` (tools).
- 471 import paths, the `@module` line of 251 files, `package.json`, the commit hook and the docs use the new names. Names inside code (`accessSettings`, `gradeReads`) keep their camelCase.
- The commit is listed in `.git-blame-ignore-revs`.
- Commits: `47cb04a`, `2c6db45`.

## 2026-10-17 Google's TypeScript style guide (gts 7.0.0)

- New `code_style_guide.js` loads the gts rules for ESLint and Prettier over the server, tests, scripts and web app (465 files). `.prettierrc.json` holds the gts values (single quotes, no brace spaces, trailing commas, no parentheses around a single arrow parameter). 473 files were reformatted. The mechanical commit is listed in `.git-blame-ignore-revs`.
- `tsconfig.json` takes the gts compiler flags except `module: commonjs`, `composite` and `outDir`, which this ES module repo cannot use. `noImplicitReturns` found 5 functions with a missing return (3 guards, 2 test servers). Each now returns explicitly, with no change in behavior.
- `typescript` points at TypeScript 6 (`@typescript/typescript6`) because typescript-eslint cannot run on TypeScript 7. `@typescript/native` holds TypeScript 7 and `npm run typecheck` calls it directly (source: Microsoft's TypeScript 7.0 announcement, "Running side-by-side with TypeScript 6.0"). Remove both aliases when typescript-eslint supports TypeScript 7.1.
- Stage 1 of 3 fixes the 1,343 errors that are not `any`: unawaited promises (`void` in front of fire-and-forget calls), unused variables, `==` (now `=== null || === undefined`, same behavior) and 15 single cases. `no-explicit-any` stays a warning (1,854 uses then) until stage 2 (server code) and stage 3 (tests and web app) remove them. `scripts/` and `tools/` are now in `tsconfig.json`, so the compiler checks them. The commit hook now runs ESLint.
- [Conventions](CONVENTIONS.md), "Formatting", replaces the earlier rule that every formatter stays on its defaults.
- Commits: `2e9e083`, `f8632ee`, `b7e9c1d`.

## 2026-10-17 repo checks: top matter on every source file, OpenAPI contract, working rules

- `scripts/check_headers.ts` checks every tracked source file (TypeScript, JavaScript, SQL, Python, shell including shebang files, CSS, HTML). Third-party files come from `REUSE.toml` through `reuse lint --json` (reuse 6.2.0). The built web app (`public/`) is no longer tracked. `npm run build` writes it.
- `openapi.json` is the OpenAPI 3.2.1 contract built from the routes with `@fastify/swagger` 9.9.2 and `@fastify/type-provider-zod` 1.0.1. Redocly CLI 2.64.1 lints it. A route with `config.public` answers without sign-in, and the gate and the contract both read that flag. `/api/openapi.json` and `/api/docs` are public by default (GSA API Standards) and `apiDocs.public` turns them off. `npm run check:api` fails when the file is stale.
- Every script is listed in `package.json` or imported by one that is. The commit hook refuses a commit when a check tool is missing.
- `CLAUDE.md` holds the owner's working rules: no duplicated work, framework features before new code, one source of truth per kind of thing, and sourced lookups.
- Commits: `46b45b7`, `e7d3afb`, `b62e2bd`, `d885f1a`, `4cd9d4a`.

## 2026-10-17 QC safeguards: the sample stays hidden from flag tools

- Cases in the QC sample list are left out of the daily flag list and the pre-approval checks (7 CFR 275.2; FNS Handbook 310 section 154). Each run records how many it skipped and the window it used.
- Learned flag rules must clear a 99 percent lower bound (z 2.326), the Better Government Lab rule-list method.
- Training labels count an error the way the payment error rate does: ineligible, or a variance above the month's tolerance (7 CFR 275.12(f)). Months with no published tolerance are left out and counted.
- New `qcSafeguards` settings block, set per agency with FNS-safe defaults: `ruleZ` (at least 1.96), `sampleWallMonths` (at least 12, default all) and `errorLabel` (`fns` or `any_variance`).
- Commit: `ffe2746`.

## 2026-10-17 Outbound host list and release package manifest (X-21.1, X-21.3)

- X-21.1: new `outboundHosts` in `deployment.json` (`src/config.ts`), a list of host names or host:port. The default is empty, so nothing leaves a deployment until the agency lists a host. The server refuses entries with a scheme, path or wildcard.
- Start-up refuses a configuration whose sign-in provider issuer or hosted AI provider (`policyChat.provider`) is not on the list. The mail server, text gateway and security log collector are checked when they start.
- One shared check, `src/outbound.ts` (`checkOutbound`, `guardFetch`), sits in front of every outbound call: AI providers, the open-source mail and text provider, the security log export, OIDC discovery, token and signing-key calls (openid-client and jose `customFetch`), extract loads, and interpreter booking (a provider now receives a guarded `fetch`). A refused call returns `OUTBOUND_HOST_BLOCKED`.
- `settings/agencies/dev-keycloak` lists `localhost:8080`, its Keycloak.
- X-21.3: `npm run release:manifest` (`scripts/release_manifest.ts`, `src/domain/release_package.ts`) writes the release package manifest: app version, commit, change notes hash, each rule file hash, and every rule edition in `settings/rules` with its effective dates, source hash and record hash. It held 971 editions in 19 files at this commit. The system has no self-update path. The agency applies a package on its own schedule.
- Checked: `test/not_yet_built.verify.test.ts` X-21.1 (full review cycle through release with every host blocked except the agency's list) and X-21.3 pass.
- Commits: `38f2442`, `27acd46`.

## 2026-10-16 extra check list: the agency-certified amount is the comparison figure

- Both QC comparisons, the extra check list and policy chat now measure against the agency's authorized allotment (the State figure), not the platform's recompute.
- ML step 1 profiles the USDA public QC database and loads an agency's closed reviews as labels. The private Hugging Face dataset and model repositories are recorded in the ML register.
- Commits: `16b7528`, `e823fee`, `6e9b7a7`, `e7c1808`, `de84802`.

## 2026-10-15 policy chat, security review package, NIST control map, load test

- Policy chat is rebuilt as a conversation: threads, follow-ups read in context, sources first then the answer, a citation side panel, the case in view, and a recorded decision on each answer (used, not useful, wrong). Sources carry a jurisdiction tag, so a jurisdiction sees federal material and its own only. Hosted model providers (Anthropic, OpenAI, Gemini, any OpenAI-compatible server) are registered and stay off until the config names them and the environment holds a key.
- S-19: `/api/ops/security-review` builds the biennial security review evidence package (JSON, or `?format=md`), mapped to 7 CFR 277.18(m).
- S-9: `settings/compliance/nist-800-53-moderate.json` (53 controls with evidence pointers) and the generated `docs/NIST_800_53_MAP.md`, with a GovRAMP gap list.
- S-16 and S-18: `docs/OWNERSHIP_AND_LICENSING_277_18.md`, draft contract clauses for counsel.
- DQ-6: `scripts/load_test.ts` and `docs/LOAD_TEST.md`. `scripts/browser_check.py` saves real-browser screenshots to `docs/browser-evidence`.
- Account management under NIST 800-53 AC-2 (FedRAMP Moderate values): warnings at 14 and 3 days and switch-off at 90 days for inactive accounts, security notices for account changes, and access reviews every 3 months for privileged accounts and every 12 for others.
- One account model for sign-in and SCIM, built to RFC 7643 and 7644, Okta's SCIM 2.0 reference and NIST SP 800-63C-4.
- Commits: `f076522`, `6765848`, `e6656b8`, `3ddd1fb`.

## 2026-10-14 accessibility fixes

- Review results and agreement reports: month errors tied to their fields, row headers, and a status line for screen readers.
- Case Documents tab: focus moves into the verification form and back. Repeated row buttons name their row.
- Regional Office panel: element remove buttons say which element, and focus returns to the picker.
- Findings 3 and 9: empty income cells say "None". Forms check on submit with errors beside the field (no greyed-out buttons) in the Documents and income tab. A hooks-order bug in the employer panel is fixed (the withdraw state sat after an early return).

## 2026-10-14 Extra checks before approval (task 246)

- New advice-only note on a case: when a learned pattern for one element (FNS 380-1 code) matches a pending case, the worker and supervisor see it before approval. It never blocks an approval and never touches the 30-day clock (7 CFR 273.2). Service `src/domain/pre_approval.ts`, routes `GET /api/pre-approval`, `POST /api/pre-approval/lookup` and `POST /api/pre-approval/respond`, and an hourly job when the scheduler runs.
- Workers record one of three answers: "Checked, no change needed", "Checked and fixed" or "Not needed" (with a reason of at least 10 characters). Answers are append-only.
- New role `call_center_staff` (read only, office scoped). New permissions `preapproval:read` and `preapproval:record`. The system stores only the checked case's digest, never the case number. There are no per-worker counts or ranking.
- Web: page "Extra checks before approval" (`/pre-approval`), menu entry under My work. New shared parts `SummaryBox` and `Disclosure` in `components/app/bits.tsx`, documented in `DESIGN_TOKENS.md`.
- Evidence is seeded practice data only, so the page makes no accuracy claim. 4 of 53 element codes have a rule.
- Checked: `test/pre_approval.test.ts` (9), policy, route and static tests (71 pass), web typecheck, lint and build.
- Commit: `c2a88fb`.

## 2026-10-14 interpreter booking through the agency's service (X-13.5)

- When an agency names a booking service (`interpreters` in its config), a new interpreter request is saved first and then sent to it (`src/domain/interpreter_vendor.ts`). Only the language, type of help, place and date are sent, with no household details. A booking sets the request to confirmed and keeps the reference and time. A refusal or an outage leaves the request open and says why.
- Each attempt writes a line on the case's contact log (kind "Interpreter request") with the language, type of help, place, date and result. Requests with no case are not logged there.
- New "Try to book again" for an open request (`POST /api/language-access/interpreter-requests/:id/book`, same access as changing a request's step). It refuses when the agency has no service set up and when the request is already booked.
- No real vendor ships. Only a test provider (`test-interpreters`: language `xx` is declined, `yy` fails) exists, and production refuses it. The agency picks the vendor.
- Checked by script: booked, declined, outage, retry after outage (still outage), already-booked refusal, no-case request. No tests added.
- Commit: `edf4bf9`.

## 2026-10-14 change-of-address check on letters (X-13.3)

- When letters are prepared, each mailing address goes to the agency's change-of-address provider (`src/domain/address_check.ts`, set under `letters.addressCheck` in the agency config). Results: ok, moved (with a suggested address), undeliverable or unavailable. An outage or timeout never blocks the mailing. The letter is marked "unavailable" and goes out as before.
- Moved and undeliverable letters are held. The server refuses a print batch (409) until a person decides for each one: use the corrected address, keep the old one with a reason, or type a new one (`POST /api/letters/:id/address-review`, needs `letter:send`). Each decision is audited. The Letters page shows the held letters with these three choices and unlocks "Put in a print batch" when all are decided.
- No real USPS provider ships. Only a test provider (`test-addresses`, markers `[MOVED: ...]`, `[UNDELIVERABLE]`, `[OUTAGE]`) exists, and production refuses it. The agency chooses a vendor, and one is registered in code.
- Also fixed: the Letters page read `id` from the batch reply, but the server sends `batchId`, so the file list link was wrong.
- Checked by script: the four outcomes, batch refused while two letters wait, short-note and missing-address refusals, a second decision refused, batch allowed after both decided. No tests added.
- Commit: `edf4bf9`.

## 2026-10-14 review fixes

- IRS and SSA wage rows are hidden, and left out of the wage comparison, while the agency's IRS and SSA switch is off, even if they were loaded earlier (X-6.5). The case page says how many rows are hidden. Checked by script: the wage total went from $1,500 to $1,000 when the switch was turned off.
- The Regional Office agreement report no longer counts a returned case as "not decided". A new column, "Returned, no arbitration", holds differences that never go to arbitration. The spreadsheet header is quoted so the extra column cannot shift the others.

## 2026-10-14 review results report and Regional Office agreement report (X-15.1, X-15.2)

- X-15.1: finished Active reviews by sample month and county office, with an agency total and a spreadsheet file (`state_review_report.ts`, `GET /api/reports/review-results`). It adds no numbers of its own: rows come from the analytics buckets and the total is the analytics total, with the same access rules (most roles see only released cases). It sits on the Payment error rate page, first tab.
- Checked against the federal text first: 7 CFR 275.21 asks for case-level forms and a monthly status report through SNAP-QCS, not a statistical summary. The page says these are the agency's own sample results and not the official payment error rate (275.23). Negative cases have their own rate (275.3(d)(3)) and are not in this report.
- Decision (Graham, 2026-10-14): the report counts released cases only, the same cases the office error-rate alerts use (X-18.3), so the two rates match. Checked by script with a cleared-but-unreleased case present: all offices match on cases, errors, dollars issued and error dollars. The report total equals the analytics total for roles limited to released results. It can be lower than the analytics page for agency-level readers while cleared cases wait for release.
- X-15.2: how often the agency's findings match Regional Office results, by sample month and element, with arbitration decisions (`federal_agreement.ts`, `GET /api/reports/federal-agreement`, agency-level readers only). It is the second tab on the same page.
- "Compared" means a released Active case with a recorded Regional Office result. "Agreed" means approved. "Differed" means returned or disagreement. Released cases with no result are listed apart and never counted as agreeing, because federal re-review covers a subsample (275.3(d)(1)).
- New field `regional_outcomes.elements`: the Regional Office result form asks which elements differed. It is required for a return or disagreement, refused on an approval, and checked against the element list.
- Checked by script: totals and rows, element validation, a disagreement with a decided arbitration. The return path was not run because the demo agency has no return stage set. No tests added.
- Commit: `9218dff`.

## 2026-10-14 rule note

- `snap.hearing.state_level_days` (60 days, 7 CFR 273.15(c)(1)): dated note that Graham confirmed the figure on 2026-10-14. Source and sign-off are unchanged. The 10- or 15-day notice period is still unconfirmed. Spec row O-8 records both.

## 2026-10-14 employer verification, wage data, IRS and SSA switch, editable interpreter lists (X-6.3, X-6.4, X-6.5)

- X-6.3: new consent, request-letter and answer log on the case page (`employer_verification.ts`). The agency must turn it on. The letter wording is the agency's own and starts empty. The system sends nothing.
- X-6.4: wage data by file, electronic feed or typed amount (`wage_data.ts`, `POST /api/wage-data/load`), a reject report per load, and a comparison against earned income with an agency dollar threshold. New permissions: `wage:load` (supervisor, director) and `intake:wage` (service adapter; service roles may hold only `intake:` permissions).
- X-6.5: a switch in `income_settings`, off by default, changed only with a written reason and logged. It blocks IRS or SSA income lines and wage rows.
- The income conflict flag now also compares an employer's answer, not only a data match.
- Interpreter request types, places and steps are editable by the agency (`interpreter_options`, Interpreters tab). The table `CHECK`s on those three columns are dropped. Choices are never deleted, and "requested" and "hearing" cannot be switched off.
- Checked by script on the new endpoints (consent, draft, request, answer, withdrawn-consent refusal, wage load with rejects, comparison flag, switch, lists). No tests added. The feed route was not tried with a service account.
- Commit: `ccfe842`.

## 2026-10-14 document upload and document intelligence on the case page (X-5.1, X-6.1)

- The case page tab "Documents and income" now has an upload form (kind, title, period covered, the checklist item it supports, or a new version of an existing document). It also has the checklist of items with and without documents and a verify or "not acceptable" choice. It lists the documents with versions, download, retention date, legal hold and release, and proposed disposal with a second person approving.
- Every upload is checked on its own, and the result shows at once in plain words. Until a measurement is on file the result says "not yet measured". Before, uploads were not checked until a measurement existed.
- `POST /api/cases/:id/documents` takes an optional `requirementCode` (must be approved) and returns `checks`. New `GET /api/document-types`. The document list also returns `retentionCategory` and `legalHoldReason`.
- Built from the existing document store. A Replit prototype supplied ideas only. Its Gemini classification, per-jurisdiction age limits kept in code and file-name guessing were not adopted: an outside AI service conflicts with the self-contained design, and the limits live in the agency's editable standards. Its nightly retention job only logs. Ours marks, proposes and needs a second person.
- Checked by type checks and the header check only.
- Commit: `ccfe842`.

## 2026-10-14 document screening and income verification review (X-5.1, X-5.2, X-5.4, X-6.1, X-6.2)

- New tables in the baseline schema: `document_screenings`, `screening_measurements`, `income_sources`, `income_verifications` and `income_settings`.
- Document checks use only the file's own bytes, and nothing leaves the system. They flag a file that is damaged or cut off, blank, too small to read, blurry (PNG sharpness is measured; for JPEG only the amount of detail per pixel, and the reason says so), has almost no words, is the wrong kind of document for the item, is out of date, or has no dates entered. Each flag has a plain reason.
- A flag is advice. A person with `doc:verify` confirms or dismisses it. A dismissal needs a reason. The system keeps who and when. The uploader cannot decide on their own upload.
- The agency measures the checks by uploading labelled sample files (at least 5), and the system records agreement per flag. Until a measurement is on file, checks do not run on their own at upload, and manual runs are marked "not yet measured".
- Income: a reviewer types a case's income lines or the system reads them from the extract (the extract holds only an earned and an unearned total, so that is what it reads). Each verification records method, date and the income standard it meets. Flags: not verified, out of date (the standard's age limit, else the agency's default), conflicts with a data match (agency tolerance), and household statement only (when the agency turns that off).
- New "Documents and income" tab on the case page and a "Document checks" page for measuring and income settings (`doc:requirements:approve`).
- Not built: X-6.3 (consent and employer or payroll requests), X-6.4 (wage-data comparison) and X-6.5 (IRS and SSA handling switch). Left open at Graham's request. The three entries above built them.
- No page uploaded documents yet, so the tab listed and checked documents added through the API. Checked by script, not tested.
- Commit: `ccfe842`.

## 2026-10-14 post-QA audits and reviewer feedback (X-14.1 to X-14.3)

- X-14.1 already worked through alert rules and plan due dates. Decided: an overdue plan escalates to managers by role, not to a named person. No code change.
- New tables in the baseline schema: `qa_audit_settings`, `qa_audits` and `qa_feedback`. New "Post-QA audits" page and routes `/api/qa/audit*`, `/api/qa/auditors` and `/api/qa/feedback*`.
- The agency sets a monthly share for each auditor type: QA lead, independent vendor, federal reviewer and peer. A draw takes that share of the month's finished QC reviews for each type. A new share applies to the next draw only.
- A QA lead names the auditor. Nobody audits a review they did. The auditor records a score (0 to 100), a result and any escalation. An escalation needs a reason.
- Federal reviewers stay read-only (Memo 17-01), so a QA lead types the federal reviewer's name and enters the result.
- New permission `audit:work:assigned` (QC reviewers, for peer audits) and new role `qa_vendor`, which sees only the audits assigned to it. A vendor sees review number, month and office only, not the case itself.
- Reviewer feedback has a 0 to 100 score and an escalation flag. It may tie to an audit or stand alone. The report groups by reviewer and month and lists the rows behind each total.
- X-14.4 stays open until the agency sends EBT files.
- Checked by script, not tested.
- Commit: `dc04303`.

## 2026-10-14 QA error rates, corrections, causes, flagged list, accountability (X-2.3 to X-2.7)

- New tables in the baseline schema: `qa_causes`, `qa_errors`, `qa_flag_rules`, `qa_flag_lists` and `qa_flag_items`. The alert rule trigger list now includes `qa_correction_due` and `qa_flag_list`.
- The agency sets the cause list in the admin screen (it starts with Policy, Process, Technology and Worker). A reviewer records each QA finding with a cause and a due date. The worker, supervisor or a QA manager enters the correction (at least 5 characters).
- "QA follow-up" page: error rates by month, office (it stands in for locality), unit, worker and cause, plus an accountability view of open and late corrections.
- "Flagged cases" page: a daily list made from the latest recompute differences plus rules the agency sets (fixed field list), and a "Make today's list now" button. The daily job runs only when notifications are on and `QCP_SCHEDULER=1`.
- Alerts: a late correction alerts the owner and supervisor and resolves when corrected. A new list alerts QA leads.
- Rows show a case digest and worker, not the case number, because the platform does not hold extract case numbers. QA cases stay out of reviewer reports.
- Checked by script, not tested.
- Commit: `dc04303`.

## 2026-10-14 pre-sample QA (X-2.1, X-2.2)

- New "QA reviews" page and `/api/qa/*` routes (`sample:manage`). The agency sets the number of reviews per worker per month. A monthly draw picks that many cases for each worker from the latest extract or an uploaded list, and leaves out QC-sample cases.
- Own tables (`qa_settings`, `qa_pool_rows`, `qa_draws`, `qa_reviews`). QC counts and exports do not read them. A draw stores its seed and count, so a person can repeat it. A new count applies to the next draw only.
- Extract records and mappings take an optional worker (`workerRef`, `workerCol`).
- A supervisor starts a drawn review (the case number must be the drawn case, checked by keyed digest for extract cases). It becomes a case of kind "qa" (`cases.kind`). It runs through the same stages and rules, ends at second-party review, and stays out of the sample list, QC totals, error rates, reviewer reports, training analysis and transmittals. A database trigger refuses to mark it sent to the Federal office.
- Spec rows DB-1, DB-7, DB-9 and DB-10 are corrected in the live spec. No tests added.
- Commit: `dc04303`.

## 2026-10-14 reviewer task list, contact source and date, volume check (DB-9, DB-7, DB-1)

- New page "My tasks" (menu: My work). One list of everything still open across the reviewer's cases: review tasks not done, verification documents missing or requested, and model suggestions waiting for a decision. Each row has a due date (the task's own date, otherwise the case deadline), a Late mark and a link to the case. The system stores nothing for it: the list is read from the cases. Route `GET /api/my-tasks` needs `case:work:assigned`, and each read is audited (`tasks.list`).
- Contact log: each contact can say where the information came from ("Source") and the day it is from ("Information is from"). Two new contact types: "Household document" and "Agency system record". New columns `source` and `info_date` on contacts. The server refuses a bad date. The first run returned dates one day early (a time zone shift). The date is now read as text and the rerun matched.
- New script `scripts/load_check.ts` (not a test; it prints timings and passes or fails nothing). One run at 320 cases: case list about 17 ms, open one case 9 ms, task list 13 ms, analytics 4 ms. One user, in-memory database. Many users at once and a real Postgres were not measured. The spec's response target is still "TBD".
- Not done: import of information from agency systems (the DB-7 import part; out of the first release). Source and date are not yet on the printed case file.
- Commit: `dc04303`.

## 2026-10-14 alerts for late hearing decisions and orders to carry out

- Two new alert rules on the Alerts page, switched off until the agency sets the days: "Hearing decision due soon or late" (to the case reviewer and supervisor) and "Hearing order to carry out due soon or late" (to supervisor and manager). A decision alert stops when the hearing is decided or withdrawn.
- Hearings page: new button "Mark the order as carried out" on a decided hearing that has an order date. It records the day, ends the compliance alert and removes the Late mark. New hearing column `complied_on`, new route `POST /api/hearings/:id/compliance`, audited as `hearing.compliance`. Alerts have a new subject, "Hearing".
- Checked once by script on a demo database: an order one day late raised one alert, and marking it carried out resolved it. The decision-due rule was not run by script. A join between the alert and hearing ids failed on the first run (text against uuid) and was fixed. No test added.
- Commit: `edf4bf9`.

## 2026-10-14 chat facts the reviewer confirms; tests and screens linked to manual sections (X-19.1, X-19.3)

- Case page: new panel "Facts from the case chat". The reviewer writes down a fact (a household fact, a fact about one household member, a contact or a note) with the words used in the chat. It waits as a proposal. "Confirm and add to the case" saves it. A contact goes to the contact log, and a household or member fact goes into the case's eligibility facts. "Reject" saves nothing. A decided fact cannot change, and each step is audited (`case.chat_fact.*`). Only the reviewer who works the case can confirm, and the case service checks that, so its version and permission rules apply.
- The fact list is read from the stored eligibility rules (99 names then), so a new fact the rules read appears without a code change. A fact needs the case to have eligibility facts already. If it has none, confirm says so and the proposal stays open.
- The chat itself still only gives advice. It does not change findings, computations or stages (X-19.6). No model reads the chat to suggest facts yet. The reviewer proposes them.
- Policy manual: each section can list the tests and screens built from it. People who may change manual set-up add or remove links ("Link a test or a screen"). The system keeps links by manual and section number, so they carry over to the next edition. Nothing is linked yet.
- X-19.3 checked once by script: a copy of a federal parameter given a later start date (a memo) returned the old value on the day before and the new value from the start date, and 2026 dates kept the old value. The frozen-result guard (a trigger) was read but not run, because no cleared case existed in the script's database.
- New tables: `case_chat_facts` and `manual_links`. New files: `src/domain/case_chat_facts.ts`, `src/routes/case_chat_facts.ts` and `web/src/components/app/case_chat_facts.tsx`. The two test files added earlier (language access, hearings) were removed at Graham's request, and no tests were added.
- Not done: confirming a household fact was not run end to end, because the demo case has no eligibility facts and the demo rule set cannot evaluate them. The contact path and the refusals were run by script. Model-suggested facts and embeddings are not built.
- Commit: `846ee7d`.

## 2026-10-14 manual changes alert the directors (X-19.2)

- Loading a new edition of a manual compares it with the edition it replaces at once. Each rule built from a changed section gets an "edition change" flag on the director's list, and one alert goes to everyone who holds the director step (HG-7). Registering a new memo or other policy document raises the same alert.
- The alert rule "Policy manual or memo changed (directors)" is installed on and sent to the new recipient "decider". You can edit it or switch it off on the Alerts page like any other rule. Alerts have a new subject, "Policy manual".
- Flags show whether the signed-in person can decide them and, if not, why (they raised it, or they do not hold the director step).
- Checked once by script on a demo database: a changed section 190 gave one changed section, one flag and one alert. A change to a section no rule cites gave no flag and still one alert. The memo path was not run by script. No test added.
- Commit: `846ee7d`.

## 2026-10-14 printable case file (DB-10)

- Case page: "Print case file (PDF)". The PDF holds the case summary and result, findings (with code names), contacts, second-party review decisions, both narratives and the document list (title, type, state, period, content hash). It does not include document contents. A case that is not cleared prints with "NOT COMPLETE" at the top. Page numbers and the print date are on every page.
- New route `GET /api/cases/:id/file.pdf`. It uses the case service's and document service's own read checks, so it adds no permission. Each print is audited (`case.file.print`). The server returns the file and never stores it.
- New files: `src/domain/case_file_pdf.ts` (drawing), `src/domain/case_file.ts` (assembly) and `src/routes/case_file.ts`. New dependency: `pdfkit` (MIT) with `@types/pdfkit`.
- Checked once by script on an empty demo case, and the page was read by eye. Not yet checked with a case that has findings, contacts and documents. No test added.
- Commit: `ccfe842`.

## 2026-10-14 living policy manual (X-19.1, X-19.2, X-19.4; X-19.5 to X-19.7 extended)

- New Policy manual page (menu: Policy manual). A split profile kept in the database cuts any policy document into pages. You edit the profile on the Set up tab (by numbered headings, XML sections, size, or one page). No document type is in the code. Pages read as a book with a contents list. Under each section are the rules built from it, shown as the rule records themselves (value or formula, dates, evidence level). Rules that no loaded manual names are listed at the end.
- Loading an edition keeps the older one. Compare lists changed, added and removed sections, the rules built from them and the open cases they apply to. "Send for review" puts each rule on the director's list.
- Any signed-in reader can flag a section as unclear or wrong. The flag carries the case when the person came from a case page ("Open the policy manual for this case"). A director decides flags and edition changes under HG-7, never the person who raised one.
- Policy chat also searches manual passages and cites the section. Each section has an "Ask about this section" box that uses the same chat, so the advice-only, off-switch and exchange-record rules still apply.
- New tables: `manual_profiles`, `manual_books`, `manual_pages`, `manual_passages` and `manual_flags`. New files: `src/manual/pages.ts`, `src/domain/manual.ts`, `src/routes/manual.ts`, `web/src/pages/manual.tsx` and `web/src/components/app/manual_setup.tsx`. The design is in [Architecture](ARCHITECTURE.md), "Policy manual". No new permissions (it uses `case:read:assigned`, `config:read`, `param:propose` and the HG-7 gate).
- Checked once by script on a demo database: Handbook 310 split into 478 sections and 7 CFR 275 into 24. A search for the field investigation returned sections 213 and 440. A flag was recorded. Comparing an edition with itself shows no changes. No new tests.
- Not done: the tests and screens built from a section are not linked yet (rules are). Search is by keyword only (no embeddings). No caseworker-mode chat records confirmed facts in the case record. A registered memo does not notify anyone automatically. X-19.3 has no new code (dated rules and frozen case results already keep the earlier value) and still needs the check against a memo-changed rule.
- Commit: `846ee7d`.

## 2026-10-14 what-if budget scenarios and spreadsheet download (X-7.4, X-7.5)

- Payment error rate page: new What-if scenarios panel. Enter up to 8 scenarios (name, fiscal year, error rate, benefit costs and administrative costs, all typed by the user). The panel shows the agency's benefit share, its administrative share and the total, with the change from the first scenario. The dated rules supply the benefit tiers and the federal share of administrative costs, not the code. Benefit sharing starts with fiscal year 2028 and the administrative share is recorded from fiscal year 2027. An earlier year gets a message saying so.
- "Download spreadsheet file" saves a CSV for budget staff. Cells that start with a formula character are neutralised. Each calculation is written to the audit log (`costshare.scenarios`). New route `POST /api/cost-share/scenarios` (analytics scope required).
- Checked once by hand: 7% on $1,000,000,000 of benefits gives a 5% share ($50,000,000). $100,000,000 of administrative costs at a 75% agency share gives $75,000,000. The total is $125,000,000. 5.9% gives no benefit share. No test file added.
- Not done: the agency's own current figures are not loaded, so a scenario starts blank. The tier cutoffs (6, 8 and 10 percent) still need checking against P.L. 119-21 (see X-7.2).
- Commit: `9218dff`.

## 2026-10-14 language access module and fair hearing workflow (X-11.1, X-13.1, X-13.2, X-13.5 in part, 7 CFR 273.13 and 273.15)

- New Language access page (menu: Language access). It holds languages and their language-help lines, fair hearing wording as titled sections (each with a source the agency must enter), a reading-grade limit (warn only, default 8), an editable list of words to replace, household written and spoken language with where the choice came from, interpreter requests (recorded only; no vendor is called), and a short report. Whether a language reads right to left is a setting on the language. Nothing is built into the code: the word list and legal wording are rows the agency edits (the demo seed adds a sample word list).
- Letters: a translated template needs a review by someone other than its author before it can be approved. A household that asked for a language that is not turned on is stopped with a message and never given English. Each letter records the language it went out in and a saved check (a fingerprint of the wording, grade, limit then, flagged words, translation status). Print files set the page direction for right-to-left languages. The old Languages tab and `/api/letter-languages` routes are gone, and `letter_languages.fair_hearing` is replaced by `letter_legal_sections`.
- One home for notice day counts (`notice_settings`, Fair hearings > Day counts): 90 days to ask for a hearing, 10 days to keep the benefit the same, 10 days of notice before a change, 60 days to decide, 30 days to carry out a reversal, and 3 continuances. These are the federal numbers, and the agency edits them. (2026-10-19: the carry-out default is now 10 days; see "hearings: days to carry out a decision".)
- New letter kind, "Notice of change to benefits". Making one checks the advance-notice floor, sets the answer-by date to the last day to ask for a hearing, and records the notice (once) so the clocks start from its date. Notices from the agency's system or typed by a worker use the same record.
- Fair hearings page: take a request (late requests are refused with the end date, and a second request for the same notice is refused). A request in time holds the benefit at the earlier amount (aid paid pending) until the decision, a withdrawal, or the household's recorded written agreement to give it up. The page also covers scheduling, continuances capped by the agency's number and decided by someone other than the scheduler (the decision date moves with the hearing), a free interpreter request, the record of the hearing, and findings, conclusions and an order written by one person and approved by another. A reversal or remand starts the carry-out clock. `GET /api/hearings/guard/:caseId` tells other code whether a benefit cut is blocked. (2026-10-23: it now needs `hearing:manage` or `hearing:decide`. Before, any signed-in caller could read the frozen benefit.)
- New permissions: `language:manage`, `hearing:manage`, `hearing:configure` and `hearing:decide`. New tests: language.access (1) and hearings (1). The letters tests are updated.
- Not yet done: automatic alerts for late decisions and carry-out dates (they show as Late on the page), reminder milestones and text, email and voice channel rules, a live interpreter vendor, the agency-system import adapter (notices are entered or come from letters), and the portal translation files.
- Commit: `edf4bf9`.

## 2026-10-14 letter languages, agency-entered legal text, summary and reading grade (X-11.1, X-13.1, X-13.2)

Each agency picks its letter languages from a names-and-codes list. It types its own language-help line and fair hearing text for each one on the Language access page. Nothing legal ships. A template cannot be approved, and a letter cannot be prepared, in a language whose text is blank. Every letter opens with a summary and closes with the fair hearing text and the language-help lines. The system scores English text for reading grade, and a letter above the agency's limit (default 8, editable) gets a warning only. The demo agency starts with English and Spanish and blank text.

Commit: `5656baf`.

## 2026-10-14 corrective action plan alerts and office error-rate flags (X-18.2, X-18.3)

- Alert rules have four new kinds: a plan nearly due (days before its due date), a plan past its due date, and an office whose error rate passes a line, measured two ways (dollars, or cases with an error). Plan alerts go to the plan's owner, the owner's supervisor and managers, as each rule names. Office alerts go to the office's plan writers and managers. The system raises an alert once, and clears it when the plan closes or the office drops back under the line.
- The Alerts screen sets every number here, not the code: the days before a due date, the "due soon" window shown on the plan list (the widest switched-on plan-due-soon rule, else 7 days) and each error-rate line. Rules ship switched off. Three dollar-rate lines come ready at 6%, 8% and 10% (the cost-share bands, 7 USC 2013(a)(2)(B) as changed by P.L. 119-21). 6% is the line where an agency's jurisdiction starts to pay part of the benefit cost. It is not the only line, so the agency can add or change lines. The "105% of the national measure" liability test is relative, not a fixed number, and is not wired in yet.
- An error-rate rule can also draft a corrective action plan for the office. The draft has no owner and no due date (people set those). The system makes it once per office and line while a plan for it stays open, and records it as made by the system. Alerting and drafting are separate switches on the same rule.
- The office rate counts only transmitted Active reviews and uses the same counting as the analytics report.
- Alerts screen: new rule names in plain words, an owner choice, and percent entry for rate lines. The inbox says Plan or Office instead of Case. Checked on screen with demo data. The shipped-defaults test now expects 9 rules. No new tests.
- Commits: `494f4c5`, `0de6a00`.

## 2026-10-14 demo seed: every role has a demo user

- The demo seed had no user for the trainer, IEE supervisor or IEE worker roles. It now has all three. The two eligibility-system roles are created the way that system's sign-in creates them (with a staff id and a manager id), because nobody may grant them by hand. `npm run demo:seed` now loads 13 users and 24 cases. The second-look "seed" is a recorded random-draw seed, not seed data, so nothing changed there. All 65 test files pass (831 tests).
- Commit: `b229ea1`.

## 2026-10-14 app.ts split into route modules

- `src/app.ts` held 71 route handlers beside the set-up code (436 lines). It is now 144 lines and only builds the services and registers modules. The handlers moved, unchanged, into `routes/authRoutes`, `reference`, `cases`, `disputes` (with regional outcomes), `breakGlass`, `transmittals`, `analytics` and `admin`. The web app and 404 handling moved into `routes/web`. The request gate (headers, error handler, session, CSRF, sign-in stage, who is calling) moved into `routes/gate`. The timers and security-log export moved into `background`. `routes/hub` holds the shared types.
- No behavior changed. All 65 test files pass (831 tests), run file by file.
- Commit: `9f4b818`.

## 2026-10-14 rules at start: one insert instead of one per rule

- Loading the delivered rules at start now stops early when the database already holds every delivered rule. Otherwise it adds the missing ones in a single set-based insert. Before, every start read and checked each rule one at a time (about 1.6 seconds). The rows and the start-date correction path are the same. The rule store and hardening tests pass (20 of 20).
- Commit: `61512f7`.

## 2026-10-14 database: 38 migration files become one baseline

- Nothing has shipped, so the 38 numbered files are now one `src/db/001_baseline.sql`. The schema is identical, checked by comparing both databases' catalogs (every column, constraint, index, trigger and function). The one deliberate difference: `rule_records_governing_check` is now a validated constraint instead of "not valid" (the table is empty on a new database, and new rows were already checked).
- Folded in: the 14 later column and constraint changes now sit in their `CREATE TABLE`. Three functions that were redefined (`rule_governing_valid`, `cases_protect_findings`, `second_look_settings_guard`) appear once, in their final form. `second_look_evidence` moved ahead of the table that points at it.
- New `schema_migrations` table records which files have run, so a file runs once. The baseline is still safe to run again, so an existing database starts cleanly. Changes after the first release go in new numbered files.
- Three tests that read old migration file names now read the database's foreign keys instead (the iee and second-look "never touches the sample tables" proofs). No test was added or removed.
- An existing database (the shared Neon one, or a local data folder) keeps its old shape. The only difference is the unvalidated constraint above. Nobody touched it.
- Seeds (rules loaded at start, demo users and cases) are a separate piece of work and are unchanged.
- Commit: `127d460`. The file is `src/db/schema.sql` from 2026-10-18.

## 2026-10-14 X-1.1, X-1.2 confirmed; production needs QCP_STATE

- X-1.1 is built: an agency is `deployment.json` plus `policy.json` under `settings/agencies/<agency>`. X-1.2 is built: production refuses to start without `brand.jurisdictionId` unless `brand.federalOnly` is set. Gap closed: production also refuses to start when `QCP_STATE` is not set, so it can no longer fall back to the demonstration agency. Every agency folder we ship now passes the rule. `de` has `stateCode` DE. `demo` has no real jurisdiction, so it is marked `federalOnly` on purpose (its behavior is unchanged, since it never had a code).
- Commit: `0aa6577`.

## 2026-10-14 security and operations: DE-6.5, DE-6.7, DE-6.8, DE-10.5

- Targets have provisional stand-in values until the agency agrees its own. System health and every status line show them as "Provisional" ("meets target (provisional target)"). Values: uptime 99.5 percent, backup every 24 hours, most data lost 1,440 minutes, longest time to recover 480 minutes, restore test every 90 days, scan fixes within 15 (critical), 30 (high), 90 (moderate) and 180 (low) days, outside security test every 365 days, **the agency tells the jurisdiction of an incident within 24 hours (decided)**, and practice incident every 365 days. Recording an agreed target replaces the stand-in. `scan_fix_days` is split into four targets by severity.
- Scan checks list open problems by severity with the date the oldest was found. Status says which severities are past their fix time. A backup record kind was added. Status checks backup, restore test (time and age) and practice incident (time and age).
- New incident register (`ops_incidents`, `ops_incident_updates`, append-only). The 24-hour clock to tell the jurisdiction starts when someone finds the incident. A list shows due, overdue, told in time and told late. Routes: `GET/POST /api/ops/incidents` and `POST /api/ops/incidents/:id/updates`. New tab "Incidents" on System health.
- Not done: this system does not take database backups itself. It records them and times restores. Taking the backup stays with the host (for example Neon or RDS point-in-time recovery). The values above come from memory of common practice and have not been checked against a source.
- Migration 018 was edited in place (greenfield). Recreate an existing local database.
- Commit: `c9ee66a`.

## 2026-10-14 X-18 corrective action plans

- A plan moves through draft, submitted, approved, in progress, closed or withdrawn, and the system records every move with who, when and why (`corrective_action_events`). Return to draft and withdraw need a reason. Submitting needs a due date, which you can set in the submit step. Nobody approves a plan they wrote.
- Plans past the due date are marked overdue, and plans due within 7 days are marked. A plan can name a training module. It cannot close until its owner (a user) has passed that module (X-18.4). Setting the module and owner user is through the API only for now.
- Not done from X-18: alerts to supervisors as the due date nears (alerts are tied to a case today), and the automatic flag when an office's error rate passes a threshold (X-18.3). Both are built in the entry "corrective action plan alerts and office error-rate flags" above.
- The corrective action routes moved out of `app.ts` into `src/routes/corrective_actions.ts`. The page is `web/src/pages/corrective_actions.tsx`.
- Commit: `0a9f4c1`.

## 2026-10-14 spec work: returned-mail alert and open-source email and text provider

- DE-4.6: marking a letter returned now raises an alert to the people who own the case. New alert type `returned_mail`, which a rule can switch on or off.
- DE-5.1 and X-13.4: `notifications.reminders` in the agency's policy lists letter kinds, the days before the response due date (for example 14, 7, 3) and the wording. An hourly job queues one message per point, per letter, per channel, only where the client gave consent. It never sends a point that has already passed. It ships empty, and the agency sets it.
- DE-5.6: a provider named `open-source` sends email through any SMTP server (Nodemailer) and text through a self-hosted HTTP gateway, so the agency's own servers carry the messages. Set `SMTP_URL`, `SMTP_FROM`, `SMS_GATEWAY_URL` and (optionally) `SMS_GATEWAY_TOKEN`. It registers only when one is present. Choose it in the agency's notification settings. (`SMTP_FROM` was removed on 2026-10-22.)
- Commits: `b3dd969`, `f37fd5e`, `caf4323`.

## 2026-10-14 new roles: trainer, eligibility supervisor, eligibility worker

- Added the three roles, 24 exclusion pairs, the `finding:read:own` and `finding:read:team` permissions, and `GET /api/findings/mine` with the page "Findings for my work". Findings show only after transmission and never rank or score a person (Memo 16-02).
- Eligibility roles come only from the eligibility system sign-in or SCIM. SCIM now creates users (enterprise extension: staff id, office, manager) and accepts `application/scim+json`, which identity providers send and the server had been refusing with 415.
- Case intake takes `ewRef` (the worker's staff id).
- Test suite: each test now closes its database when it ends. One test file had reached 3.5 GB and the memory limit killed it when files ran side by side. It now peaks near 1.1 GB. The exclusion count test was updated to 35.
- Commit: `f828a2f`.

## 2026-10-14 rule changes approved by Graham: the 21 jurisdiction drafts, Kansas page cites

- Approved by Graham O'Neill in session. Active now: VA medical standard deduction FFY2026 ($200), CA standard medical deduction ($150, 2025-10-01 to 2029-09-30, from the CDSS ACL 26-04 PDF, now stored), ME household-of-4 standard deduction FFY2026 ($223), MD ABAWD exemption age 65 from 2025-11-01 (tier 2), NY resource limits FFY2026 ($3,000 / $4,500, tier 2, OTDA GIS 25DC059), and Pennsylvania's heating/cooling, non-heating and telephone standards under the shared ids the resolver reads. The Pennsylvania figures are the 2001 amounts printed in 55 Pa. Code 501.7, the only PA primary source held. The title and notes flag them as probably out of date.
- Retired: NY vehicle threshold (correct, not a conflict), PA homeless allowance (the federal deduction applies) and the three PA-specific allowance ids (same figures now under shared ids).
- Dates fixed: Delaware homeless deduction 2010-05-10, Delaware resource limits 2008-10-01 as a divergence date only (no adoption date proven), and New Jersey 2012-02-06. Still draft: Maine FFY2027 allowances (Rule #248P is only proposed), CA SUAS and PA claim lookback.
- Kansas file page cites now match the plan's printed footers. `research/jawn-rule-cards/qc-lifecycle.md` now says the 275.11 cite for the 115-day window is wrong (275.21).
- `test/utility.test.ts` updated: Pennsylvania now resolves, and the stale-LIHEAP test checks the 2025-07-03 end date.
- Commit: `0041a43`.

## 2026-10-14 rule sources research (21 draft jurisdiction rules) and 275.11 recheck

- Research report: SNAP rule sources by jurisdiction, 2026 (five researchers, one writer). It holds a verdict table for all 21 drafts. Nothing in the rule files changed except below. Each rule needs Graham's go-ahead (HG-7).
- `snap-qc-sampling.json`: four 275.11(b) formula snippets now write the caseload as N, as the regulation does (they had a lowercase n). All other 275.11 to 275.13 citations match the staged eCFR text (unchanged since 86 FR 44586, 2021-08-13).
- Found, not yet fixed then: Kansas file page cites are off against the printed footers (sample size is p. 6, strata and 115 days p. 2, repeat selection p. 3, random start and FR300/301 p. 5), and `research/jawn-rule-cards/qc-lifecycle.md` cites 275.11 for the 115-day window, which is 275.21. The entry above fixes both.
- Delaware: the 2004-07-01 start date is wrong for all three rules. The homeless shelter deduction took effect 2010-05-10 (Final Order 10-12, 13 DE Reg 1464). The resource limits have no provable date. Maine: Rule #248P (FFY2027 allowances) is still proposed, with comments closing 2026-11-02. Maine's printed $233 for 4 people is a typo for $223.
- Commits: `a62f14e`, `cfb66e4`, `4a5e7ab`.

## 2026-10-14 decisions by Graham (not yet built unless noted)

- "(formerly FNS)" stays for 12 months, then FNA only, except form numbers and citations.
- Household letter languages follow the agency's language-access plan. The list lives in settings, filled from that plan.
- New Trainer role: writes and publishes lessons. Corrective action plans stay a specific QC procedure and format, not a Trainer task.
- IEE supervisors and IEE eligibility workers get access to Training and Corrective actions. Supervisors see items tied to their own and their team's work. Workers see items about their own work and aggregate data. The team needs a check against QC Policy Memo 16-02 before any per-worker error figures show.
- FY2027: use only values published for the year. Block the result and name the missing value when one is missing (same as the error tolerance today).
- "Usability" means: does the whole workflow work end to end in a browser. Accessibility was a separate check.
- Commit: `31d7d81`.

## 2026-10-14 copy standard and plain-language pass

- Added [the Copy standard](COPY_STANDARD.md), built from the Federal Plain Language Guidelines, 18F, USWDS, GOV.UK, UK Analysis Function, NY State, WCAG 2.2 AA and the ADA Title II web rule.
- Menu names (Graham): "Transmittal" is "Send to Federal office", "QC dashboard" is "QC summary", "Live board" is "Case board" and "Operations" is "System health". Routes and permissions are unchanged.
- Agency name: "FNA (formerly FNS)" on first use. Form numbers such as FNS-380-1 keep their printed name.
- Rewrote text on sign-in, Home, Cases, Review, the case page, How it works (no gate or rule codes shown), Manage, Admin and Extra check list. Fixed leftover "the screen" wording in messages, docs and one database error.
- Casing rule: State, Federal and acronyms are capitalized the same way everywhere.
- Commits: `d6f4cb7`, `3d91848`, `10cfa8e`.

## 2026-10-14 renamed everywhere: "Risk screen" is now "Extra check list"

- Decided by Graham 2026-10-14: a plain-language name, applied once and in place (greenfield, no rename migration). Renamed: menu, page titles, messages, files (`secondLook*`), routes (`/second-look`, `/api/second-look/*`), code names, permissions (`second_look:work`, `:read`, `:run`, `:configure`), audit actions (`second_look.*`), tables and migrations (edited in place), and docs (`docs/SECOND_LOOK_DESIGN.md`). Say "the list" for the screen, never "the screen". The fairness table on the page is keyboard-scrollable with a region label (axe fix).
- Commit: `d6f4cb7`.

## 2026-10-14 extra check list: gaps from slice 8 closed

- The server now computes health for the gate (reviewed flagged cases under the live list, newest decision per case) and ignores any caller figure while a list is live. With nothing reviewed it is null, not zero.
- Approval with evidence that no longer passes now answers 409 `evidence_failing` (audited as a denial). The approval transaction repeats the stale check.
- Proposals and evidence show names, not user ids (`proposedByName`, `preparedByName`).
- Supervisor screen: assign each case to one of their own reviewers (`GET /api/second-look/reviewers`). Case page: an Extra check list panel for `second_look:read` holders only (`GET /api/second-look/cases/:id`; the system never sends feature values). The reviewer working the list cannot call it.
- Emergency switch-off (decided by Graham 2026-10-14): one QC Director, a fresh second sign-in step, a written reason, and no evidence or second person. Route `POST /api/second-look/settings/emergency-off`. Migration 038 adds `second_look_settings.emergency` (an emergency row can only turn the screen off). Audited as `second_look.settings.emergency_off`. Turning it back on needs the full path.
- The fairness table no longer breaks words at 375 pixels (it scrolls inside its box). Checked at 375, 768, 900 and 1280 with no sideways scroll.
- Commits: `586d45e`, `e3c799a`.

## 2026-10-14 extra check list slice 8: routes and Extra check list page

- Routes (`src/routes/screen.ts`): runs and run report, work list, decision and assignment, delivered lists, settings (propose, decide, withdraw) and evidence (prepare, list). The run list never returns the comparison seed.
- Page `web/src/pages/second_look_list.tsx` (`#/second-look`): a Work list tab (run picker, run report, decide each case, training note) and a Settings and evidence tab (prepare evidence from a labelled JSON file, propose, approve with step-up, back-test and fairness on file). Checked at 375, 768, 900 and 1280 with no sideways scroll.
- The case-page panel, assigning and names came later the same day. See the entry above.
- Commit: `6c20aa5`.

## 2026-10-14 extra check list slices 6 and 7: back-test, fairness, promotion gates wired into settings (HG-10)

- `second_look_backtest.ts` and `second_look_fairness.ts` (pure code): Wilson intervals, lift and its lower bound, dollar recall, latest-year hold-out, a two-list comparison, and group fairness with a minimum group size of 30, Bonferroni-corrected two-proportion tests and an `insufficient_data` state. There are seven promotion gates: sample, accuracy, availability, hold-out, fairness, health and separation.
- Migration 037 adds `second_look_evidence` (append-only: counts, rates, group names, a digest of the labelled file and the policy used; never a case key) and `second_look_settings.evidence_id` (fixed once proposed).
- Turning the screen on now needs evidence that passes every gate. The system checks it at proposal and again at approval with the approver in place. The approver must differ from the proposer (existing rule) and from whoever prepared the evidence. Replacing a live list also needs a health record from labelled production results. The system refuses evidence older than 180 days, or for another list or roles. Turning the screen off needs none.
- The policy minimum flagged sample (253) comes from a stated basis: detect precision 1.5 times a 10 percent error rate, 5 percent one-sided, 80 percent power. The caller supplies health figures for now, and nothing computes them from production results yet.
- Labels must come from random-sample cases (the caller attests). Check `unc_rawben_rel_max` for ineligible households before the first real back-test.
- Commits: `1ebfe2a`, `50f528f`.

## 2026-10-13 extra check list: docs corrected, Georgetown file retired

- `ARCHITECTURE.md`, `NORTH_STAR_TECHNICAL.md`, `COMPETITOR_PARITY.md` and `test/README.rule-engine.md` no longer say the extra check list is Built. They say slices 1 to 5 exist as services only (no routes or screens), untrained and not back-tested, and slices 6 to 9 are not built. The README lists the screen tests instead of the deleted `test/risk.test.ts`.
- `settings/screening/georgetown-trees.json` and `tools/trees` (the scripts that built it) are removed, because the hand-transcribed trees had errors and no license text. The Giannella snap_qc v2.7.0 lists replace them. Both stay in git history.
- Commit: `bad71ae`.

## 2026-10-13 Kansas sampling plan rules, start-date corrections reach existing databases, LIHEAP rules bounded

- `settings/rules/snap-state-sampling-ks.json`: 13 Kansas rules from the FFY2025 sampling plan (reduced active option and 1,020 minimum, 680 negative minimum, precision waivers, strata, systematic random selection, random-start source, KEES frame, repeat selections, 115-day completion, 36-month retention, 10-day FR300/FR301 report). Quotes checked against the PDF text on 2026-10-13. Tier 2. Start 2024-07-01 (the plan header date, earliest proven). Delaware and Pennsylvania have no plan on file, so no rules were made for them.
- The seed now corrects the start date of a rule already in the database when the seed loaded it from a file, nobody edited it in the app, and it differs from the file only in start date and notes. The system records each correction in `rule_start_corrections` (migration 036, append-only). The seed still never changes any other existing row.
- The six LIHEAP rules for DE, IL, MD, NJ, NY and PA are active but end 2025-07-03, the day before P.L. 119-21 section 10103 took effect. They describe the past and can never override the current federal rule. A database seeded earlier keeps them as drafts until the rule-change queue approves the change (HG-7).
- Commit: `66a6952`.

## 2026-10-13 DE and ME approximate start dates

- DE (8 rules) now start 2004-07-01 and ME (5 rules) start 2020-01-01. Both are approximate, set on instruction because the stored text gives no date. Each rule's notes say START DATE APPROXIMATE and not proven. DE and ME runs for months from those dates on are no longer refused for missing jurisdiction rules.
- Commit: `c64f85e`.

## 2026-10-13 jurisdiction rule start dates

- PA 501.7 (2001-10-01), IL 121.63 (2020-02-05), NY 387.12 (2025-01-15) and NJ 10:87-5.10 (2024-05-20): the LIHEAP rule now starts on the section's latest amendment date. This is the earliest date proven from the stored text, not the adoption date, and each rule's notes say so. Snippets and hashes are unchanged.
- DE (8 rules) and ME (5 rules) have no amendment date in the stored text, so their start dates stay as the date the source was read, and the notes say START DATE UNCONFIRMED. A DE or ME run for an earlier month is still refused until someone finds a real date. DE 9068 (2004-07-01 from the 9068.1 history) was not used, because it is a different section. The entry above replaced these two with approximate dates.
- Commit: `3c1c2cc`.

## 2026-10-13 sampling-plan rules from the stored federal text

- 10 federal rules added to `settings/rules/snap-qc-sampling.json` from 7 CFR 275.11 and 272.2(e)(4): monthly draws, no substitution, reselected cases reviewed each time, under- and oversampling corrections, the reduced-sample statement, FNS approval of alternative designs, and the 60-day (initial or major change) and 30-day (minor change) plan submission deadlines. Each quote was checked against the stored text. Tier 2. The effective date is set to the earliest and is to be confirmed, as for the existing sample-size rules.
- Jurisdictions do not publish most sampling plans (trial: Kansas FY2025 found; Delaware and Pennsylvania not published). The full text of FNS Handbook 311 (March 1990) was not located.
- Commit: `fd42632`.

## 2026-10-13 IEE recompute of every loaded case

- A run is refused (409 `no_rules_in_force`, audited, nothing computed, no run recorded) when no federal benefit rules, or no jurisdiction-layer rules of any kind, are in force for the jurisdiction and sample month. The page shows the refusal as a persistent alert.
- New append-only tables (in the baseline schema) and `IeeRecompute`: each run recomputes every case in an extract with the platform's engine and the agency's own rules, and compares with the agency's allotment (match, variance, unavailable or error). A run can resume, and a rerun adds a new run. `iee:load` runs it and `iee:read` reads it. Routes: `POST /api/iee/extracts/:id/recompute`, `POST /api/iee/runs/:id/resume`, `GET /api/iee/extracts/:id/runs` and `GET /api/iee/runs/:id/results`.
- Eligibility system page: "Recompute every case" with a required jurisdiction and sample month (no default: 7 CFR 275.12(a) puts the review date inside the sample month, and the month sets the tables and allowances), run history with match, variance, unavailable and error counts, and the cases that need a look. Checked at 375, 768, 900 and 1280.
- Commits: `e39fd18`, `003b8a2`, `b7d15de`.

## 2026-10-13 eligibility-system routes and screen

- IEE: routes under `/api/iee` (mappings in force; propose, approve or reject with QC-director step-up; withdraw; load extract; list extracts and rejects). A loader reads both files under the agency's approved mapping and loads nothing if either is damaged. The Eligibility system page: Administration proposes, and the QC director approves and loads. Screens checked at 375, 768, 900 and 1280.
- Administrator has no `iee:read`, so the page hides the Extracts panel rather than show an empty list.
- Commit: `2c8aa57`.

## 2026-10-13 IEE mapping registry, jurisdiction parameters, connectors

- Mapping registry (in the baseline schema): an agency administrator proposes each agency's mapping, and the QC director approves it (new gate HG-11, step-up, SOD-6). An agency with none approved has none. A real extract loads only under the mapping approved for its agency.
- `src/iee/parameters.ts`: the utility standard comes from the platform's own jurisdiction rules for the jurisdiction and sample month (no new parameter store), never from the extract. It reads "unavailable" with the reason when no rule is in force.
- `src/iee/connector.ts`: read-only connectors (upload, folder path, https GET, SFTP through a read-only client interface) with a timeout, a size limit, fail-closed settings, credential redaction and a circuit breaker. Failure-injection tests cover refused, 5xx, no body, slow start, stalled or oversize body, path escape, symlink, truncated and wrongly encoded files. No real SFTP client is bundled. Tests exercise the interface with doubles.
- Still to build then: routes and screens for mappings, loads and extracts (with screenshots at four widths). The entry above builds them.
- Commits: `022aea7`, `0f17659`.

## 2026-10-13 eligibility-system (IEE) adapter layer, first increment

- Added `src/iee/`. It holds the canonical case model v1 (every fact a value or "unavailable" with a reason, whole cents, per-field provenance S/J/R). It also holds delimited, fixed-width and JSON-lines readers: a bad header, wrong trailer, or empty or binary file refuses the whole file, and bad rows are rejected by line number alone. A declarative mapper per agency needs a declared unit for money, treats an unmapped code as unavailable, rejects duplicates and orphans, and keeps the case number only as a keyed digest. `toEngine` supplies calc inputs, screen facts, agency figures, an independent recompute and the variance. An append-only extract store (in the baseline schema) recognises a repeat load of the same bytes and audits every load and refusal.
- Permissions: `iee:read` (director, policy staff, FNS reviewer), `iee:load` (director) and `iee:configure` (system admin; not yet used).
- The extra check list's `certFacts()` reads the case's canonical IEE record when it has one. A case without one still reads "unavailable" for the facts only that record carries.
- Example IEE: `settings/iee/composite-test.json` (a test-only mapping that production refuses) with a deterministic generator in `test/iee/composite.ts`.
- Not yet: connector kinds beyond an uploaded file, the parameter resolver, the `iee:configure` publication gate, routes and screens, a hand-worked golden set, and a failure-injection conformance suite. The two entries above build most of these.
- Commit: `80ca286`.

## 2026-10-13 extra check list slices 4 and 5 (service layer)

- Whole-file scoring, a blind supervisor work list with an equal-count random comparison group, append-only dispositions, and supervisor delegation to own reviewers. New permissions `second_look:run`, `second_look:work`, `second_look:read` and `second_look:configure`.
- Screen settings are governed: the system admin proposes and the QC Director approves (new gate HG-10, step-up, SOD-5). The screen stays off until approved. No routes or screens yet (slice 8).
- Commits: `f415bba`, `cf2c384`, `4208577`.

## 2026-10-12 Public Sans everywhere in the running app

USWDS's precompiled CSS still named Source Sans Pro Web in 61 rules and Merriweather Web in 138, so buttons, inputs, tables and component headings did not use Public Sans. Those two family names now point at the Public Sans files from the USWDS package (`web/src/index.css`). The "→" arrow is not in those files and fell back to a system font, so it is now the word "to". Four TypeScript errors that had blocked `npm run build` are fixed (a missing Textarea import on the case narrative, a wrong field key on the rule citation error, and unused imports).

Looking at the rendered screens also found and fixed these:

- Default submit buttons (Continue, Create account, Add rule, Save, Verify) were white text on a transparent background, because Tailwind's reset overrode the USWDS button color.
- Toast pop-ups used a system font.
- Arrows, tick marks and the warning symbol were not in Public Sans. They are now words or CSS shapes.
- The sign-in page footer lost the agency name. It now loads it.

Checked per element in Chromium (`CSS.getPlatformFontsForNode`) on 24 routes for each of 9 roles: only Public Sans and Roboto Mono (code and numbers).

Commits: `bb0304f`, `9fa23f5`.

## 2026-10-12 USWDS and accessibility rebuild of the interface

- The interface uses USWDS 3.14.0 components and Public Sans for all text. The earlier note that the app uses its own components with Source Sans and Merriweather is out of date.
- Side navigation follows the USWDS side navigation pattern. On a phone the bar is a labelled header landmark.
- Two-layer color tokens (raw USWDS values, then meaning). See [Design tokens](DESIGN_TOKENS.md). Figma mirroring and the dark theme are not part of this change. Dark comes last.
- One shared form pattern (`web/src/components/app/form.tsx`): visible labels, hint and error text tied to each field, an error summary at the top of the form, and checks that run when the person submits instead of greyed-out buttons. Converted: sign in and enrolment, change proposal, Try it, change review, corrective actions, disputes, contact log and clearance amendments. The server-side checks are unchanged.
- Fixed: the error screens crashed with React error 310 on four pages (Users, Alerts rules, Targets, Training team) because a form hook ran after an early return. The build harness now lints hooks.
- Error screens have a level-one heading and readable text. Scrollable tables are keyboard focusable and labelled.
- Board cards say "Here 3 days" instead of an abbreviation. The case page shows "Step n of N" on a phone. The board stacks into one column on a phone.
- Not yet checked on screen: the phone changes, the token change and the converted forms. Accessibility scans were paused until the whole system was built. Checks for this entry: typecheck, hooks lint and the web build.
- Commits: `7396df2`, `c1e19ec`.

## 2026-10-11 USWDS tokens and fonts

Web UI colors, radius and focus ring use USWDS tokens (primary #005ea2, ink #1b1b1b, focus #2491ff). Fonts at that point were Source Sans Pro (body), Merriweather (headings) and Roboto Mono (code). Body text is 16px. The entry above replaced the fonts on 2026-10-12: the interface is Public Sans everywhere. Rebuilt and rescanned with axe on 17 screens at 2 widths: 0 violations, no reflow overflow. The only target under 44px is a switch control, which is exempt. Figma Foundations were updated to match. The Figma screens were not restyled (Starter plan call limit).

## 2026-10-11 accessibility pass (USWDS and Section 508 alignment)

- An automated scan (axe-core, WCAG 2.0 and 2.1 A and AA plus best practice) covered 17 screens at 1360 and 360 pixels wide, as five demo roles. The first run found:
  - a skip link pointing at a missing target
  - low-contrast sidebar labels
  - panel headings that skipped a level
  - scroll areas a keyboard could not reach
  - empty table headers
  - an empty sign-in heading
  - pages that scrolled sideways at 360 pixels (rules tabs, long rule ids on How it works)
  - content outside landmarks

  All are fixed, and the rerun reports none.

- Touch targets: buttons, tabs, selects and text fields are at least 44 pixels tall on small or touch screens. The "In force today only" switch is 36x20, but its label is part of the target.
- Not done, by choice: the USWDS "official government website" banner and identifier are not added, because this white-label product cannot claim .gov status. An agency can add them in its own deployment. The site still used its own components, not the USWDS component library. The rebuild on 2026-10-12 changed that.
- A scanner does not cover screen-reader behavior, zoom to 200 percent, or a full keyboard walkthrough of every dialog. These still need a person.

## 2026-10-10 rule proposals and approval (HG-7)

- Rule changes are proposed, reviewed and applied instead of edited in place. Table `rule_changes` (in the baseline schema), one open proposal per rule, service `src/domain/rule_changes.ts`, routes `src/routes/rule_changes.ts`.
- Proposing needs `param:propose` (QC director, policy staff). The server computes the quote hash. It requires a source, checker and date for tier 0 and 1, and a new check date when a checked rule's value changes. It rejects anything that fails lint or overlaps another version (422 with a problem list). Proposals in the jurisdiction or office layer need `brand.jurisdictionId` (unset in the demo, so only Federal is proposable there).
- Deciding is gate HG-7 (QC director, step-up). SOD-4: the decider cannot be the proposer. Rejection needs a note. Approval re-lints, refuses if the rule changed since the proposal (stale), applies in one statement, audits, and reloads the live rules.
- UI: the Rules page has a Changes tab, a Propose change form, and a review panel with a before and after table. Verified in Chromium: policy proposes, the director approves, the rule goes live. 8 new tests.
- Known limits: the audit entry is appended after the apply statement, not inside it. A new version of an open-ended rule needs the end-date change approved first. Approving a revision of a past version changes results for cases already reviewed.
- Hash backfill: 58 checked (tier 0 and 1) rules now carry `snippetHash` (script `scripts/backfill_snippet_hashes.ts`). A test fails if a checked rule ships without one. Tier 2 and 3 quotes are deliberately not hashed. Seeding only fills missing rows, so databases seeded earlier keep their old rows. Existing deployments need the rules re-proposed or a one-off update.

## 2026-10-10 rule engine hardening and Rules workspace

- Rule engine: unknown operators and wrong operand counts throw. The operators and, or, not and if accept only booleans. Percent rates are limited to 4 decimals. The engine type-checks cents, bool, count, days and months results. Lint checks real ISO dates, office, layer and jurisdiction agreement, Federal-only gates, permissions and transitions, and overlapping versions. The system verifies quoted-source hashes when it seeds and loads rules.
- API: `GET /api/rules` (list and health), `GET /api/rules/:id` (versions with lint and hash status) and `POST /api/rules/evaluate` (what-if with trace). The routes live in `src/routes/rules.ts`.
- UI: the Rules and sources page is rebuilt as a workspace (rule table with filters and health, version detail drawer, Try it evaluator, code lists). The next entry adds proposing and approving rule changes.
- Open then: 58 rules had a quoted source but no hash. The entry above backfilled them for tier 0 and 1.

## 2026-10-09 deadline calculator and disputes and arbitration

- Added `src/domain/deadlines.ts` (deadline calculator): the 115-day disposition date, days late, federal holidays, the next work day, and the 20-day arbitration window from Handbook 310 chapter 14 (sections 1410, 1420, 1423 and 1433). 11 tests.
- Added `src/domain/disputes.ts` and the `disputes` table: open from the regional findings letter, revised letters restart the 20 days, the document packet checklist (section 1421), the arbitration request (director, step-up, reason, postmark or email basis, regional office copied), the recorded decision (final), and close. Gate HG-6. 9 tests.
- Added the web page "Disputes and arbitration" and its nav item (needs `dispute:respond` or `dispute:decide`).
- Renamed `src/policy/engine.ts` to `src/policy/permissions.ts`.
- Added `stateHolidays` to the workflow config.
- Unverified interpretations, to confirm with the program: (1) the weekend and holiday extension applies after the late-disposition reduction; (2) the reduction also applies to a revised letter's new 20 days; (3) the Handbook's own Aug 3 example for an April sample month disagrees with the 115-day arithmetic (Aug 23) and was not used; (4) the edition read is Oct 2021 Change 1, not Oct 2025 plus PM26-04 and 06.
- Verification: tsc clean, web build clean, 273 tests (272 pass, 1 todo, 0 fail).

## 2026-10-09 merge of prototypes into qc-platform

- Analytics: the error rate is now dollar based (error dollars divided by issued dollars), counts Active reviews only, and counts completed reviews (stage 4 and later) only. Below-tolerance variances no longer count as errors (a regression from the Item 8 change). It adds a month series, an over and under split, and cause totals by agency and client.
- Added: contact log and draft letters (case field work tab), case record preview tab (layout unverified), and a cost share calculator (H.R.1 section 10105 tiers, tested at 5.99, 6, 7.99, 8, 9.99 and 10).
- Agency filters added to: transmittal read, coaching list, user disable, user roles, API key creation and reviewer assignment.
- The prototype's multi-agency core was copied into `research/` but not wired in: the app still uses PGlite and application-level agency filters, and the Neon deployment layer is a later step. `2d493e5` removed that copy on 2026-10-15.
- Not ported on purpose: the prototype liability simulator formula (a flat penalty per point above 6%, which is wrong), the prototype risk engine (JAWN-style hand weights), the embedded launch simulator (a demo prop), and the Hub (research and project notes, not product features).
- The prototype dispute panel is a static mockup (hard-coded date and element). The real dispute workflow was not built then. It needed the Handbook chapter 14 start event for the 20-day clock.

## 2026-10-07 calculator checks and rule engine fixes

- `calc.ts`: no change to the homeless treatment. An earlier edit that moved the standard into the 50% shelter test was wrong. It was reverted after checking 7 CFR 273.9(d)(6)(i) (the standard is subtracted from net income, and excess shelter cannot also apply). Not modelled then: the household's option to use actual costs (Handbook 310 section 1157.1). Commit `1bb877f` (2026-10-13) models it.
- Verified: error tolerance FY2026 $58, counted only when strictly greater (FNS ETT page). The 7 CFR 273.10(e)(2)(ii)(A) rounding options give identical allotments. The minimum benefit is $25 per the FY2027 memo.
- Config: FY2027 SNAP parameters (USDA FNS COLA memo, effective 2026-10-01) are loaded and marked verified. The error tolerance was still unverified.
- `test/calc.test.ts`: 16 hand-computed golden and boundary cases. Suite: 31 of 31 pass. Typecheck clean.
- The shell banner no longer says the benefit tables are placeholders.
- Rule engine (from the test-engineer run, each checked against Handbook 310 text): Item 8 is recorded as code 1 to 4 even when the difference is at or below the error threshold (sections 621.3 and 1231). Nature codes 97, 98 and 99 are valid with any element (Appendix C). With more than one variance, findings need not equal Item 8 (Appendix C item 15). Code-table lookups use `Object.hasOwn`, so inherited property names cannot pass or crash validation.
- New tests: calc.edge, variance, findings, risk and policy (see `test/README.rule-engine.md`). Open then: element 110 (Age) codability was a to-do (the 2026-10-19 entry settles it), and the extra check list adds a medical driver for non-elderly households.
