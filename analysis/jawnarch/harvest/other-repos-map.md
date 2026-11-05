<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# Other repos map: JAWNmono1, og2, ogqc1 (read 2026-11-04, read only)

## 1. Lineage

| Repo                 | Head             | Commits                                                | Files | Dates                           | Relation                                                     |
| -------------------- | ---------------- | ------------------------------------------------------ | ----- | ------------------------------- | ------------------------------------------------------------ |
| /home/user/jawnmono1 | aafd2a9a1 (main) | 14,880 all refs                                        | 4,713 | 2026-01-21 to 2026-10-20        | Source of og2 and ogqc1                                      |
| /home/user/og2       | 584310cb3        | 1 ("Add files via upload", Nash0984)                   | 23    | 2026-04-29                      | All 23 blobs are in jawnmono1 history                        |
| /home/user/ogqc1     | a34c03c63        | 1 ("Initial commit: Standalone QC Sidecar extraction") | 148   | 2026-04-28                      | All 148 blobs are in jawnmono1 history (27 also in jawnarch) |
| /home/user/jawnarch  | b75fbe6cf        | 2,458                                                  | 4,837 | 2026-01 then 2026-07 to 2026-10 | Shares jawnmono1's first 186 commits                         |

- The jawnarch restore commit b9e8bbe5d (2026-07-16) names source commits 79f3c81490, 861c9524b6 and 962fac997b. None of the three is in jawnmono1.
- jawnmono1 last real work: 2026-06-14 (2c680198f). After that, aafd2a9a1 on 2026-10-20: "Stop Dependabot version updates in this unused repo".
- Branches: main; `screen-consent-gate-2026-10-20` (1 commit de1b5f439, gates POST /api/cross-enrollment/screen on taxpayer consent, 4 files, +152/-7); 6 Dependabot branches (version bumps only). qc_platform `.handoff/backlog.md:11` already closes the Dependabot item.
- Monthly commits on jawnmono1 main: Jan 1,354; Feb 1,704; Mar 831; Apr 646; May 8,672; Jun 1,664; Oct 1. Authors: grahamoneill 13,603; Replit Agent 1,262; Nash0984 5.
- Prior coverage in qc_platform: `research/rules-mining/JAWN_LIVE_REPO_FINDINGS.md` and `replit-jawn-iee-findings.md` cover jawnarch. `.handoff/handoff-qc-platform.md:224` covers the rules check against jawnarch and JAWNmono1. `.handoff/handoff-qc-platform-jawn-12.md:193,258` notes that og2 and ogqc1 had not been added to the portfolio.

## 2. JAWNmono1

### Purpose and products

- Purpose: a neuro-symbolic eligibility platform for public benefits. A Z3 SMT solver is paired with Gemini OCR and extraction (`AGENTS.md:7`; `docs/reference/PLATFORM_INVENTORY.md:61`).
- 3 runnable apps (`docs/reference/PLATFORM_INVENTORY.md`, section 2):
  - Web portal `portal/` + `api/` (active).
  - Mobile app `services/mobile/` (Expo, dormant).
  - QC sidecar `qc-sidecar/` (dormant, `qc-sidecar/server.ts`).
- Other parts: `pe-sidecar/` (Python PolicyEngine sidecar for Cloud Run), `src/` (mockup sandbox and training video components), `charts/` (Helm), `infra/`, `deploy/`.
- State, per the docs: "Technical preview", with a DC pilot target of 2027-04-01 (`docs/reference/PLATFORM_INVENTORY.md:73`). "JAWN has no real customers" (`docs/archive/strategy/state-profiles/MD-qc-director.md:59`, at a23e66de5).

### Programs covered (code paths)

- SNAP: `programs/snap/`, `engine/z3/stateRules/*.rules.ts` (21 states).
- Medicaid, CHIP and MAGI: `programs/medicaid/`.
- TANF: `programs/tanf/`. SSI: `programs/ssi/`.
- LIHEAP and OHEP: `programs/liheap/`. ACA marketplace (APTC, SLCSP, 19 state marketplace adapters): `programs/aca/`. Lifeline: `programs/lifeline/`.
- VITA, EITC, CTC, MeF, MD 502, PA-40 and Philadelphia wage tax: `programs/vita/` (26 files).
- WIC, NSLP, Section 8, Summer EBT and CHIP rules: `engine/z3/*Rules.ts`. CCDF: `engine/policy/rulesEngines/ccdfRulesEngine.service.ts`.
- QC sidecar evaluator dispatch, 12 programs: SNAP, TANF, MEDICAID, LIHEAP, WIC, SSI, CCDF, SECTION8, EITC, SEBT, VITA, PHL (`qc-sidecar/src/api/qcEvaluator.ts:1942-1975`).
- Jurisdictions: 44 state files under `jurisdictions/states/`, plus `jurisdictions/dc.ts`, `jurisdictions/territories/` and `jurisdictions/municipal/`.

### Size (main HEAD, measured with git ls-files and wc -l)

- api 600 files / 310,883 lines; portal 1,105 / 451,932; engine 149 / 80,566.
- programs 86 / 33,785; cases 72 / 32,619; quality-control 48 / 28,612; qc-sidecar 65 / 15,065.
- compliance 40 / 18,204; documents 40 / 19,300; integrations 82 / 24,881; communications 34 / 13,554.
- shared 47 / 17,703; tests 1,133 / 433,186; docs 436 / 202,843.
- migrations 259 files / 17.5M lines. Most of that is repeated 3.4 MB `snapshot.json` files.
- 1,425 `router|app.(get|post|put|patch|delete)(` calls in `api/`; 294 route files.

### Data model

- 491 `pgTable(` calls in 72 Drizzle schema files and 57 `pgEnum(` calls. The docs claim 453 tables (`PLATFORM_INVENTORY.md`, section 4.3).
- QC tables (`compliance/reporting/schema/qcPer.schema.ts`, 1,759 lines, 36 tables):
  - per_review_queue, per_audit_logs, per_correction_deadlines, per_priority_thresholds, per_error_type_mappings
  - qc_verification_standards, error_reports, remediation_actions, per_caseworker_nudges, fns_error_reports
  - fns_310_error_elements, fns_310_negative_reviews, fns_310_field_procedures, fns_310_arbitration, fns_310_sampling
  - bar_reviews, ptig_error_analysis, review_samples, reviewer_feedback
  - qc_reviews, qc_income_entries, qc_data_questions, qc_arithmetic_computation, qc_audit_log, qc_error_elements
  - per_consistency_checks, per_duplicate_claims, per_income_verifications, per_perm_samples
  - corrective_action_plans, cap_action_items, apt_reports, qc_error_patterns, qc_state_risk_coefficients
  - per_configurations, qualifying_activity_logs
- Cross-program QC tables (`compliance/reporting/schema/crossProgramQC.schema.ts`): perm_sample_cases, meqc_reviews, tanf_tdp_submissions, liheap_lpiwg_metrics, qc_framework_config.
- ML tables: `quality-control/prediction/schema/mlPlatform.schema.ts` has prediction_history, ml_models, ai_fairness_reports, churn_retraining_history, snap_drift_outcome_checks, qc_drift_outcome_checks, model_performance_metrics and others. `ai.schema.ts` has the HITL override logs.
- Sidecar tables (`qc-sidecar/src/infrastructure/qcPlatform.schema.ts`, 5 tables): qc_cms_connections, qc_case_batches, qc_batch_records, qc_results, and a per-agency API key table.
- `quality-control/prediction/schema/ee.schema.ts`: aive_test_cases, aive_test_runs, aive_evaluations, ee_synthetic_cases, ee_synthetic_abawd, ee_datasets, ee_dataset_files, ee_clients, cross_enrollment_opportunities, cross_enrollment_audit_events.

### Outside services (from .env.example variable names; values not shown)

- Core: Postgres (`DATABASE_URL`), Redis, SMTP, Gemini (`GEMINI_API_KEY`), WebAuthn relying party, GCS bucket, Twilio, LanguageLine.
- Maryland systems: MD Beacon and MD THINK.
- State systems: CalSAWS, SWICA for PA/NY/IL/OH/TX/FL, MD iFile (with ATS).
- Federal: FDSH, SAVE, NDNH, IRS IVES. Also ex parte, IEVS live flag, KMS master key, AV scan, and SVES/verification stub modes.
- In code: Congress.gov, GovInfo, eCFR and the MD legislature (`engine/policy/clients/`, `engine/policy/dataScrapers/`); CMS Blue Button, VA Lighthouse, SSA DMF, FHIR and X12 (`integrations/federal/`); EBT processors Conduent, FIS, NTT Data and Propel (`integrations/ebt/ebtProcessor/adapters/`); docassemble (`integrations/docassemble/`).
- 20 state legacy system adapters, all stubs (`PLATFORM_INVENTORY.md:293`).

### Test state (read only, nothing installed or run)

- 1,083 test files. About 20,173 `it(`/`test(` calls found by grep. Folders: integration 233, unit 201, e2e 116, portal 89, services 84, engine 65.
- Runners: Vitest configs (unit, services, integration, base-repository, coverage-resilience), Playwright with an a11y config, k6 in `tests/load`, Stryker mutation tests.
- Scripts: `test:fast` (`package.json:31`) runs the unit and services configs. `test:ci` (`package.json:38`) adds golden e2e, role gate and a11y.
- CI: `.github/workflows/ci.yml` (typecheck, sidecar typecheck, guards), plus deploy, post-deploy-smoke, seed-smoke and z3-slo-daily.
- No full-suite result is recorded. The last record is commit 1242922d5 (2026-06-10): "npm run test:fast exits with -1 / no output (container OOM kill)". Later commits report per-file passes only, for example ae44d08fa (2026-06-14) "All 16 tests pass".
- qc-sidecar has 20 tests of its own: adapters, normalization, the evaluator for 9 programs, the outcome labeler and SNAP QC trees.

### Maturity signals

- Agent-built through Replit: 1,262 "Replit Agent" commits and frequent "Saved progress" commits.
- Docs carry claimed counts that disagree with the code: 453 claimed tables against 491 `pgTable(` calls; 1,226 claimed endpoints against 1,425 route calls.
- Stubs: 20 state legacy adapters; SWICA stubs under `integrations/state/swica/stubs/`.
- The repo was marked unused on 2026-10-20.

## 3. og2

- What it holds: the root files of the JAWN monorepo on 2026-04-29, with no source folders.
  - `package.json`: v10.0.0, MIT, Vitest scripts.
  - `README.md`, `replit.md`, `code.json` (code.gov metadata v10.5.0), `capability-manifest.json` (193 service files, 2026-02-26), `.tmp_topology.json` (schema file scan), `skills-lock.json` (10 third-party agent skills).
  - `verify_remediation.mjs` ("Task #97" static checks).
  - `jawn-qc-sidecar.tar.gz`: 182 entries, the same tree as ogqc1 plus empty `dist/` and `node_modules/` folders.
- Tests: Vitest configs exist but there are no test files. `verify_remediation.mjs:414-417` exits 1 because `server/routes` is absent.
- Secrets: `.replit:68` `ENCRYPTION_KEY` (value not shown); `.replit:69` `DEMO_PASSWORD` (value not shown).
- Maturity: an archive snapshot that cannot run.

## 4. ogqc1 (jawn-qc-sidecar v0.2.0)

- Purpose: a standalone QC package taken out of JAWN. It has 3 parts (README.md).
  - Schema surface: `src/qcPer.schema.ts` (1,432 lines, 36 tables), `src/crossProgramQC.schema.ts`, `src/mlPlatform.schema.ts`, and sliced copies of the policy, benefits, communications, AI, jurisdictions and agency tables. Foreign keys into the case tables were removed (README table, 16 columns).
  - Logic engine: `src/engine/z3Solver.service.ts` (1,568 lines), `glassBoxEnforcer.service.ts`, `riskLogic.service.ts`, `fns310PolicyRules.service.ts`, `snapErrorPrediction.service.ts`.
  - Auditor portal: a React/Vite client with a 7-step QC case review wizard (`client/src/components/qc/modern/steps/`), the FNS-380 face sheet, the PER dashboard, the supervisor cockpit and training impact tracing.
- API (`server/api.ts`): 2 routes call the engine, `POST /api/risk/assess` (:59) and `POST /api/per-auditor/scan` (:97, Z3 plus the glass box check). The other routes return empty mock payloads (:189-283).
- Defect: the feature engineering stub returns null (`src/services/featureEngineering.stub.ts:47`). The predictor then returns its default (`src/engine/snapErrorPrediction.service.ts:47-48`), so risk assessment never runs the tree.
- Magic numbers: monthly FPL 1255 + 438 per person at `snapErrorPrediction.service.ts:56`.
- Tests: none. `npm run verify` runs only the anti-coupling guard and `tsc`.
- History: jawnmono1 later grew this sidecar to 139 files, adding MEQC, TANF and VITA rules plus new dashboards (88fbe9151, 2026-05-22). The folder was then deleted (12f61811b, 2026-05-25).

## 5. Documents

- jawnmono1: 2,056 document paths (md, pdf, docx, xlsx, xlsm, pptx, mht, txt, vtt, srt). These are 1,619 unique blobs; 656 paths remain at main HEAD.
- By kind:
  - project docs 534; internal agent research 273; outside research 184; audit reports 129
  - third-party agent skills 124; grant, proposal and correspondence 93; agent memory notes 91; ADRs 87
  - captions 74; code READMEs 73; maintained references 68; strategy and sales 65
  - owner pasted prompts 62; law and federal guidance 46; TA templates and primers 37; owner specs 29
  - design guidance 21; Maryland DHS QC data 20; compliance docs 17; owner vision 11; specs 9; owner output 9
- Flagged AGENCY-QC-OPS: 125 paths (including copies). The unique items are in the docs CSV.
- jawnarch holds 802 of the paths byte-for-byte; qc_platform holds 0.
- qc_platform already stores newer primary texts on the same topics: `settings/sources/fna-handbook-310-2026.txt`, `fns-380-1-with-instructions.txt`, `fns-snap-qc-annual-report-fy22/23.txt`, `fns-snap-per-fy24/25.txt`, `ecfr-7cfr-275.xml`.

## 6. Findings

Privacy and secrets:

- Client PII in git history: blobs 9127998f, 15a22018, 41a0101d, 2fa6c5e4 and 4809ed26 (Maryland QC workbooks) hold case narratives with client names, a street address, a phone number and worker names. Blob f0e6d173 holds case numbers. They were deleted from HEAD on 2026-02-12 (82069bc79) but stay reachable in history.
- Staff email addresses in 2 committed email-thread PDFs: 6c8ed16d and bd2eecda.
- One encryption key in 3 repos: `jawnmono1/.replit:60`, `og2/.replit:68` and jawnarch history, starting at commit 333b48b7d (2026-01-22).

CAPER expansion:

- The stored FNS FY2023 report defines CAPER as "Case and Procedural Error Rates" (`qc_platform/settings/sources/fns-snap-qc-annual-report-fy23.txt:34`).
- jawnmono1 expands it 2 other ways:
  - "Characteristics and Financial Circumstances of SNAP Households" (`documents/extraction/caperAptReporting.service.ts:7`)
  - "Corrective Action Plan for Error Reduction" (`docs/reference/SNAP_QC_GUIDE.md:183`)
- `SNAP_QC_GUIDE.md:489` expands PTIG as "Pre-Determination Integrity Gate". The committed grant files expand it as "Process and Technology Improvement Grant" (blob 1054feb5).

Maryland PER values:

- FY2024: the stored FNS source gives 13.64 (`qc_platform/settings/sources/fns-snap-per-fy24.txt:25`). The committed MD PER History PDF (dd6eaf80) agrees. `MD-qc-director.md:27` says 12.34.
- FY2023: `quality-control/data/snapErrorRates.ts:209-211` says 11.6. The stored FY2023 FNS report row ends in 18.98 (`fns-snap-qc-annual-report-fy23.txt:275`); the column meaning still needs a check.

Other:

- The CAP 6% trigger matches 7 CFR 275.16(b)(1) (`qc_platform/settings/sources/ecfr-7cfr-275.xml`). The "$10,000/case" sanction at `quality-control/cap/correctiveActionPlan.service.ts:8` has no source.
- `attached_assets/mn-mes-modernization-strategy-summary_*.pdf` (3 copies) and one `FNS310Handbook` copy are the empty blob e69de29b (0 bytes).

## 7. What these repos have that jawnarch and qc_platform lack

Documents:

- 68 unique binary documents exist only in jawnmono1 history. Highest value for QC:
  - 9 Maryland DHS QC workbooks (FFY2022 to FFY2025 active error reports and CAPER reports, plus the FFY24-25 FNS error report export). They show how an agency runs QC: monthly self-calculated error rate by jurisdiction, error and variance response forms, "FNS Disagrees" tracking, contributing error cause analysis, error counts by district office, and the "pre-review could have prevented this error" coding. These hold PII and need redaction before any use.
  - "SNAP Quality Control 101" primer for program staff (blob 3e255c5b) and the QC one-pager for state leadership (75d2a440). They are templates with "[State Name]" placeholders, dated 2026-01-07, and cite the FY26 $58 tolerance and the H.R. 1 cost-share tiers.
  - FNS "Who are QC reviewers" client leaflet (bba2cd52, 2 pages).
  - FNS "SNAP Payment Accuracy: Effective Practices, Promising Initiatives, and Helpful Resources" (01b1b9e2, 2025-10-20, 4 pages).
  - Code for America "Reducing Payment Error Rates for SNAP" (9d74f924, 2025-12-11, 11 pages).
  - FNS FY2025 PTIG clarification questions to MD DHS (dbe9ec3a) and PTIG Q&A (fd6919ba).
  - 8 FNS H.R. 1 implementation templates: call center FAQs, flyers, website text, eligibility flowchart, annotated work requirement.
  - SNAP application and recertification requirement crosswalk (a8645630 PDF, 4fc73410 XLSX).
  - Propel's 25 illustrative eval cases for SNAP chat (70184875).
  - Design guidance: Plain Language Process Guide, USWDS inclusive patterns, Field Guide to Fix Government Forms, OIT UX Playbook.
  - Outside research: Heflin 2023, Fannin 2025, NBER w34698, PolicyLab, ideas42, State CDO Survey 2025.
- Commit history for February to June 2026: 14,694 commits not in jawnarch.

Code:

- State waiver engine (Section 1115 and 1902(e)(14)(A) override): `engine/policy/stateWaiver.service.ts`, `engine/policy/schema/stateWaiver.schema.ts`, `api/routes/stateWaiver.routes.ts`, `api/db/seeds/seedStateWaivers.ts`. jawnarch has docs only; qc_platform has nothing.
- QC sidecar usage metering, per-submission JSONL plus a `/api/qc/usage` endpoint: `qc-sidecar/src/metering/meter.ts`, `qc-sidecar/src/routes/qc.routes.ts:219`. Neither repo has it.
- Durable job scheduler (node-cron enqueues `job_run` rows, a worker executes them) with 23 handlers, including QC outcome labeling, fairness auto-run, ML drift, SMI drift and SWICA MOU expiry: `api/jobs/`. jawnarch keeps the names in `artifacts/jawn-iee/source/api/INDEX.md` only.
- History-only QC rule sets: MEQC M01 to M06, TANF, VITA quality review, and cross-program inconsistency flags (`jawn-qc-sidecar/src/engine/{medicaidQcRules,tanfQcRules,vitaQcRules,crossProgramQc}.service.ts` at 12f61811b^). Matching pages: MEQC, TANF and VITA QC dashboards, an OBBBA cost-share monitor, a work-requirements tracker, and an NSE proof explorer.
- History-only integrations: Jira QC integration (`server/services/jiraQCIntegration.service.ts`, deleted d17df44cc 2026-02-24); PolicyEngine.org client and TAXSIM validation (`server/_dormant/`, deleted d9e859b17 2026-05-21); rules generator (`server/services/rulesGenerator/`, deleted 9a8264ccd 2026-02-26).
- Capabilities jawnarch has and qc_platform lacks (the CSV lists every one):
  - multi-program QC: PERM, MEQC, TANF TDP, LIHEAP LPIWG
  - CAPER and APT reporting, FNS-380-1 XML, QC computation sheet PDF
  - claim establishment under 7 CFR 273.18, EBT theft claims, SVES/SOLQI clearance
  - churn and conformal prediction, Bayesian element weight calibration
  - pre-determination risk gate, Zen decision tables, policy source scrapers
  - eligibility, tax and marketplace engines
- Already covered in qc_platform:
  - SNAP QC review, sampling, federal re-review, arbitration and disputes, corrective actions, cost share
  - Extra check list (second_look_*), fairness, backtests
  - letters, hearings, policy chat, Z3 per-case proof
