## 2026-10-14 letter languages, State-entered legal text, summary and reading grade (X-11.1, X-13.1, X-13.2)
Each State picks its letter languages from a names-and-codes list and types its own language-help line and fair hearing text for each one in the Languages tab. Nothing legal ships. A template cannot be approved, and a letter cannot be prepared, in a language whose text is blank. Every letter now opens with a summary and closes with the fair hearing text and the language-help lines. English text is scored for reading grade; a letter above the State's limit (default 8, editable) gets a warning only. The demo State starts with English and Spanish and blank text.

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
- X-1.1 is built: a State is `deployment.json` plus `policy.json` under `config/states/<state>`. X-1.2 is built: production refuses to start without `brand.stateCode` unless `brand.federalOnly` is set. Gap closed: production also refuses to start when `QCP_STATE` is not set, so it can no longer fall back to the demonstration State. Every State folder we ship now passes the rule: `de` has `stateCode` DE; `demo` has no real State, so it is marked `federalOnly` on purpose (its behaviour is unchanged, since it never had a code).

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
- The corrective action routes moved out of `app.ts` into `src/routes/correctiveActions.ts`; the page is `web/src/pages/CorrectiveActions.tsx`.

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
- Rewrote text on sign-in, Home, Cases, Review, the case page, How it works (no gate or rule codes shown), Manage, Admin and Second-look list; fixed leftover "the screen" wording in messages, docs and one database error.
- Casing rule: State, Federal and acronyms are capitalized the same way everywhere.

## 2026-10-14 renamed everywhere: "Risk screen" is now "Second-look list"

- Decided by Graham 2026-10-14: plain-language name, applied once and in place (greenfield, no rename migration). Renamed: menu, page titles, messages, files (`secondLook*`), routes (`/second-look`, `/api/second-look/*`), code names, permissions (`second_look:work`, `:read`, `:run`, `:configure`), audit actions (`second_look.*`), tables and migrations (edited in place), and docs (docs/SECOND_LOOK_DESIGN.md). Say "the list" for the screen, never "the screen". Fairness table on the page is now keyboard-scrollable with a region label (axe fix).

## 2026-10-14 second-look list: gaps from slice 8 closed
- Health for the gate is now computed on the server (reviewed flagged cases under the live list, newest decision per case) and any caller figure is ignored while a list is live; with nothing reviewed it is null, not zero.
- Approval with evidence that no longer passes now answers 409 evidence_failing (audited as a denial); the stale check is repeated inside the approval transaction.
- Names, not user ids, on proposals and evidence (proposedByName, preparedByName).
- Supervisor screen: assign each case to one of their own reviewers (GET /api/second-look/reviewers). Case page: Second-look list panel for second_look:read holders only (GET /api/second-look/cases/:id; feature values never sent). The reviewer working the list cannot call it.
- Emergency switch-off (decided by Graham 2026-10-14): one QC Director, fresh second factor, written reason, no evidence or second person; POST /api/second-look/settings/emergency-off. Migration 038 adds second_look_settings.emergency (an emergency row can only turn the screen off). Audited as second_look.settings.emergency_off; turning back on needs the full path.
- Fairness table no longer breaks words at 375 (scrolls inside its box). Checked at 375, 768, 900, 1280 with no sideways scroll.

## 2026-10-14 second-look list slice 8: routes and Second-look list page
- Routes (src/routes/screen.ts): runs and run report, work list, decision and assignment, delivered lists, settings (propose, decide, withdraw), evidence (prepare, list). The run list never returns the comparison seed.
- Page web/src/pages/SecondLookList.tsx (#/second-look): Work list tab (run picker, run report, decide each case, training note) and Settings and evidence tab (prepare evidence from a labelled JSON file, propose, approve with step-up, back-test and fairness on file). Checked at 375, 768, 900 and 1280 with no sideways scroll.
- (The case-page panel, assigning and names were added later the same day; see the entry above.)

## 2026-10-14 second-look list slices 6 and 7: back-test, fairness, promotion gates wired into settings (HG-10)
- secondLookBacktest.ts and secondLookFairness.ts (pure): Wilson intervals, lift and its lower bound, dollar recall, latest-year hold-out, two-list comparison; group fairness with minimum group size 30, Bonferroni-corrected two-proportion tests and an insufficient_data state; seven promotion gates (sample, accuracy, availability, hold-out, fairness, health, separation).
- Migration 037 adds second_look_evidence (append-only: counts, rates, group names, a digest of the labelled file, the policy used; never a case key) and second_look_settings.evidence_id (fixed once proposed).
- Turning the screen on now needs evidence that passes every gate, checked at proposal and again at approval with the approver in place. The approver must differ from the proposer (existing rule) and from whoever prepared the evidence. Replacing a live list also needs a health record from labelled production results. Evidence older than 180 days, or for another list or roles, is refused. Turning the screen off needs none.
- The policy minimum flagged sample (253) is computed from a stated basis: detect precision 1.5 times a 10 percent error rate, 5 percent one-sided, 80 percent power. Health figures are supplied by the caller for now; nothing yet computes them from production results.
- Labels must come from random-sample cases (caller attests). Check unc_rawben_rel_max for ineligible households before the first real back-test.

## 2026-10-14 second-look list: docs corrected, Georgetown file retired
- ARCHITECTURE.md, NORTH_STAR_TECHNICAL.md, COMPETITOR_PARITY.md and test/README.rule-engine.md no longer say the second-look list is Built. They now say slices 1 to 5 exist as services only (no routes or screens), untrained and not back-tested; slices 6 to 9 are not built. The README lists the screen tests instead of the deleted test/risk.test.ts.
- config/screening/georgetown-trees.json and tools/trees (the scripts that built it) are removed; the hand-transcribed trees had errors and no licence text. The Giannella snap_qc v2.7.0 lists replace them. Both stay in git history.

## 2026-10-14 Kansas sampling plan rules, start-date corrections reach existing databases, LIHEAP rules bounded
- config/rules/snap-state-sampling-ks.json: 13 Kansas rules from the FFY2025 sampling plan (reduced active option and 1,020 minimum, 680 negative minimum, precision waivers, strata, systematic random selection, random-start source, KEES frame, repeat selections, 115-day completion, 36-month retention, 10-day FR300/FR301 report). Quotes checked against the PDF text on 2026-10-13; tier 2; start 2024-07-01 (the plan header date, earliest proven). Delaware and Pennsylvania have no plan on file, so no rules were made for them.
- The seed now corrects the start date of a rule already in the database when it was seeded from a file, was never edited in the app, and differs from the file only in start date and notes. Each correction is recorded in rule_start_corrections (migration 036, append-only). Any other existing row is still never changed.
- The six LIHEAP State rules (DE, IL, MD, NJ, NY, PA) are active but end 2025-07-03, the day before P.L. 119-21 s. 10103 took effect, so they describe the past and can never override the current federal rule. A database seeded earlier keeps them as drafts until the change is approved through the rule-change queue (HG-7).

## 2026-10-14 DE and ME approximate start dates
- DE (8 rules) now start 2004-07-01 and ME (5 rules) 2020-01-01. Both are approximate, set on instruction because the stored text gives no date; each rule's notes say START DATE APPROXIMATE and not proven. DE and ME runs for months from those dates on are no longer refused for missing State rules.

## 2026-10-14 State rule start dates
- PA 501.7 (2001-10-01), IL 121.63 (2020-02-05), NY 387.12 (2025-01-15) and NJ 10:87-5.10 (2024-05-20): the LIHEAP rule now starts on the section's latest amendment date. This is the earliest date proven from the stored text, not the adoption date, and each rule's notes say so. Snippets and hashes are unchanged.
- DE (8 rules) and ME (5 rules) have no amendment date in the stored text, so their start dates stay as the date the source was read and the notes now say START DATE UNCONFIRMED. A DE or ME run for an earlier month is still refused until a real date is found. DE 9068 (2004-07-01 from the 9068.1 history) was not used: it is a different section.

## 2026-10-14 sampling-plan rules from the stored federal text
- 10 federal rules added to config/rules/snap-qc-sampling.json from 7 CFR 275.11 and 272.2(e)(4): monthly draws, no substitution, reselected cases reviewed each time, under- and oversampling corrections, the reduced-sample statement, FNS approval of alternative designs, and the 60-day (initial or major change) and 30-day (minor change) plan submission deadlines. Each quote was checked against the stored text. Tier 2, effective date set to the earliest and to be confirmed, as for the existing sample-size rules.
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
- New tests: calc.edge, variance, findings, risk, policy (see test/README.rule-engine.md). Open: element 110 (Age) codability is a to-do; second-look list adds a medical driver for non-elderly households.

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
- Rule changes are proposed, reviewed and applied instead of edited in place. Table `rule_changes` (in the baseline schema), one open proposal per rule, service `src/domain/ruleChanges.ts`, routes `src/routes/ruleChanges.ts`.
- Proposing needs `param:propose` (QC director, policy staff). Server computes the quote hash, requires source, checker and date for tier 0/1, requires a new check date when a checked rule's value changes, and rejects anything that fails lint or overlaps another version (422 with problem list). State/office-layer proposals need `brand.stateCode` (unset in the demo, so only Federal is proposable there).
- Deciding is gate HG-7 (QC director, step-up). SOD-4: the decider cannot be the proposer. Rejection needs a note. Approval re-lints, refuses if the rule changed since the proposal (stale), applies in one statement, audits, and reloads the live rules.
- UI: Rules page has a Changes tab, a Propose change form, and a review panel with a before/after table. Verified in Chromium: policy proposes, director approves, rule live. 8 new tests.
- Known limits: audit is appended after the apply statement, not inside it; a new version of an open-ended rule needs the end-date change approved first; approving a revision of a past version changes results for cases already reviewed.
- Hash backfill: 58 checked (tier 0/1) rules now carry `snippetHash` (script `scripts/backfill-snippet-hashes.ts`; a test fails if a checked rule ships without one). Tier 2/3 quotes are deliberately not hashed. Databases seeded earlier keep their old rows (seeding only fills missing rows), so existing deployments need the rules re-proposed or a one-off update.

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

## 2026-10-13 second-look list slices 4 and 5 (service layer)
- Whole-file scoring, blind supervisor work list with an equal-count random comparison group, append-only dispositions, supervisor delegation to own reviewers. New permissions second_look:run, second_look:work, second_look:read, second_look:configure.
- Screen settings are governed: System admin proposes, State QC Director approves (new gate HG-10, step-up, SOD-5). Off until approved. No routes or screens yet (slice 8).

## 2026-10-13 eligibility-system (IEE) adapter layer, first increment
- Added `src/iee/`: canonical case model v1 (every fact a value or unavailable with a reason; whole cents; per-field provenance S/J/R), delimited / fixed-width / JSON-lines readers (bad header, wrong trailer, empty or binary file refuse the whole file; bad rows are rejected by line number alone), a declarative per-State mapper (money needs a declared unit; unmapped code is unavailable; duplicates and orphans rejected; case number kept only as a keyed digest), `toEngine` (calc inputs, screen facts, agency figures, independent recompute and variance), and an append-only extract store (in the baseline schema) that recognises a repeat load of the same bytes and audits every load and refusal.
- Permissions: `iee:read` (director, policy staff, FNS reviewer), `iee:load` (director), `iee:configure` (system admin; not yet used).
- The second-look list's `certFacts()` now reads the case's canonical IEE record when it has one; a case without one still reads unavailable for the facts only that record carries.
- Example IEE: `config/iee/composite-test.json` (test-only mapping, refused in production) with a deterministic generator in `test/iee/composite.ts`.
- Not yet: connector kinds beyond an uploaded file, the parameter resolver, `iee:configure` publication gate, routes and screens, a hand-worked golden set, failure-injection conformance suite.

## 2026-10-13 IEE mapping registry, State parameters, connectors
- Mapping registry (in the baseline schema): each State's mapping is proposed by a system administrator and approved by the State QC director (new gate HG-11, step-up, SOD-6). A State with none approved has none; a real extract can only be loaded under the mapping approved for its State.
- `src/iee/parameters.ts`: the State utility standard is read from the platform's own State rules for the State and sample month (no new parameter store), never from the extract; unavailable with the reason when no rule is in force.
- `src/iee/connector.ts`: read-only connectors (upload, folder path, https GET, SFTP through a read-only client interface) with timeout, size limit, fail-closed settings, credential redaction and a circuit breaker. Failure-injection tests cover refused, 5xx, no body, slow start, stalled or oversize body, path escape, symlink, truncated and wrongly encoded files. A real SFTP client is not bundled; the interface is tested with doubles.
- Still to build: routes and screens for mappings, loads and extracts (with screenshots at four widths).
