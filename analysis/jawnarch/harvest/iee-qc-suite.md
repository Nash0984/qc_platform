<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# iee-qc-suite.md (full report)

Repos: A = /home/user/jawnarch (main `b75fbe6cf`, 2026-10-25). M = /home/user/jawnmono1 (main `aafd2a9a1`, 2026-10-20). Q = /home/user/qc_platform (`f2b7260`, 2026-11-04). Paths are given as `repo:path@commit`. Nothing was run or installed. "Works" is judged from reading the code.

## 1. Locations and commit ranges (newest..oldest from `git log --all`)

| Location                                                                                            | Range                                                             | Files on main | Note                                                                  |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------- | --------------------------------------------------------------------- |
| A,M `_legacy_backup/server/{services/qcAnalytics,services/per/*,api/qcAnalytics.routes,seedQcData}` | `53fc468e6` 2026-01-21 (root, shared) .. A `cac8db6aa` 2026-07-22 | 0             | Oldest. mono1 deleted `per/*` at `1a31dda21` 2026-01-30               |
| M `server/services/qcAnalytics.service.ts`                                                          | `ad698cced` 01-22 .. `564ed8178` 02-17                            | 0             | First live QC                                                         |
| M `server/routes/qcReview.routes.ts`                                                                | `53f4a9406` 01-28 .. `7fb7bb22f` 05-28                            | 0             | 51 commits                                                            |
| M `server/services/{qcCaseReview,caperAptReporting,crossProgramQC}`                                 | `da8306c75` 01-26 .. `a36a29a63` 03-10                            | 0             |                                                                       |
| M `server/domain/complianceAndAudit`                                                                | `21709d553` 03-09 .. `7fb7bb22f` 05-28                            | 0             | 116 commits                                                           |
| M `jawn-qc-sidecar/` then `services/jawn-qc-sidecar/`                                               | `11915c5c3` 04-27 .. `7fb7bb22f` 05-28                            | 0             | First standalone QC                                                   |
| M `quality-control/`, `qc-sidecar/`                                                                 | `7fb7bb22f` 05-28 .. `0b3ca038c` 06-13                            | 48 / 65       | mono1 final layout                                                    |
| A top-level `quality-control/`, `api/`, `tests/quality-control`, `tests/unit/quality-control`       | `73ebbae59` 07-16 .. `31885f762` 08-19                            | 0             | Restore. Blobs match M main, for example caperAptReporting `110b3063` |
| A `qc-sidecar/` → `jawn-qc/`                                                                        | `762b442b6` 07-16 .. `31885f762` 08-19                            | 0             |                                                                       |
| A `.migration-backup/{quality-control,jawn-qc,tests}`                                               | `31885f762` 08-19 .. `1a87c469c` 08-20                            | 0             | The root tests' last home                                             |
| A `artifacts/api-server/src/quality-control`, `artifacts/jawn-qc`                                   | `31885f762` 08-19 .. `f6f6cd335` 09-03                            | 0             |                                                                       |
| A `artifacts/jawn-benefits-api/src/quality-control`                                                 | `f6f6cd335` 09-03 .. `49f92c029` 09-16                            | 0             |                                                                       |
| A `artifacts/jawn-benefits-api/source/quality-control`                                              | `49f92c029` 09-16 .. `3621e03d8` 09-17                            | 0             |                                                                       |
| A `artifacts/jawn-quality-control/src` → `/source` (+ `/tests`)                                     | `f6f6cd335` 09-03 .. `fa9433320` 10-08                            | 178 + 67      | Standalone product                                                    |
| A `artifacts/jawn-iee/source/quality-control`                                                       | `3621e03d8` 09-17 (64 files, R100) .. `82998736e` 10-08           | 77            | 13 added after the move                                               |
| A `source/quality-control`                                                                          | `97bb358a4` .. `71faa2af9`, both 2026-09-24                       | 0             | 77 files moved out and back, R100 both ways                           |

## 2. Data (A:`artifacts/jawn-iee/source/compliance/reporting/schema/qcPer.schema.ts@b75fbe6cf`, 1,766 lines)

- Tables: per_review_queue, per_audit_logs, per_correction_deadlines, per_priority_thresholds, per_error_type_mappings, qc_verification_standards, error_reports, remediation_actions, eligibility_review_nudges, fns_error_reports (:533), fns_310_error_elements (:598), fns_310_negative_reviews (:649), fns_310_field_procedures (:693), fns_310_arbitration (:739), fns_310_sampling (:780), bar_reviews, ptig_error_analysis, review_samples (:936), reviewer_feedback, qc_reviews (:1003), qc_income_entries, qc_data_questions, qc_audit_log, per_consistency_checks, per_duplicate_claims, per_income_verifications, per_perm_samples, per_configurations, qualifying_activity_logs, corrective_action_plans (:1608), cap_action_items, apt_reports, qc_arithmetic_computation, qc_error_elements, qc_error_patterns, qc_state_risk_coefficients.
- `crossProgramQC.schema.ts` adds perm_sample_cases, meqc_reviews, tanf_tdp_submissions, liheap_lpiwg_metrics and qc_framework_config.
- qc_reviews holds the sample and selection month, FFY, agency, sample and corrected gross and net income, agency and correct allotment, variance_amount, z3 proof fields, assigned_reviewer_id, supervisor_id and program_code.
- `qcPer.schema.ts:1085` cites "FR Notice fns.usda.gov/snap/fr-051826 (May 18, 2026)" for SSN→email and new Sections E/F. Q's stored FNS-380 worksheet (`settings/sources/fns-380-worksheet.txt`) has no such text. Treat the claim as unverified.
- The fns_310_* tables hold Handbook 310 reference text as jsonb, for example `federal_sub_review_process` and `good_cause_criteria`. They are reference data. No workflow reads them.
- The standalone product keeps its own database. Its tables are in `A:artifacts/jawn-quality-control/migrations/0000..0015`: qc_cms_connections, qc_case_batches, qc_batch_records, qc_tenant_api_keys, qc_results, qc_policy_control_thresholds, qc_submission_audit_log, jawn_qc.audit_event, qc_model_config_revisions, qc_model_approval_events, qc_model_lifecycle_events and qc_policy_sources.

## 3. Module inventory by SNAP QC function

Best versions are on A main `b75fbe6cf` unless noted. IEE paths are under `A:artifacts/jawn-iee/source/`.

- **Original QC analytics.**
  - `_legacy_backup/server/services/qcAnalytics.service.ts@53fc468e6` makes 5 `aiOrchestrator.generateText` calls (:157-548) for risk scores, patterns and caseworker coaching.
  - It has no tests. Its scores come from LLM text.
- **Original PER suite.** `_legacy_backup/server/services/per/*@53fc468e6` holds 10 services: auto-adjudication, duplicate claims, explainable nudges, income verification, LDSS league, "PERM" reporting, pre-submission validator, predictive risk scoring, an orchestrator and a compliance audit. Tests are in `_legacy_backup/tests/integration/perModule*.test.ts`. These files were not read in depth. Its successor is M `server/services/per/perAuditor.service.ts@12ef79e0e`, now `documents/pqa/pqaAuditor.service.ts`.
- **Case review and calc sheet.**
  - Code: `documents/output/qcCaseReview.service.ts` and `api/routes/qcReview.routes.ts` (19 routes: reviews, calc-sheet, risk explain, data-questions, clearance, audit-log, PDF, fpl-limits, thrifty-food-plan, hitl-overrides). The original is M `047109177` and `53f4a9406`, 2026-01-28.
  - It partly works. The allotment counts only the 20% earned income deduction and the standard deduction. It has no shelter, medical or dependent care deductions and treats all income as earned (:550-595).
  - Deduction "elements" `E300/E310/E350/E360` (:1052-1055) are not FNS-380-1 codes. The real codes are 321, 361, 363 and 364 (Q `settings/data/fns-380-1-codes.json`).
  - Any variance above 0 counts as an error, with no tolerance (:1037-1047). The self-employment addendum is static (:1184).
  - The routes default `userId` to `'1'` (:776, :863).
- **Calc sheet PDF.** `documents/output/qcCalcSheetPdf.service.ts`, original M `08a477862`. Not read in depth.
- **Error elements and findings.** `engine/policy/rules/snapQualityControlRules.service.ts` uses JAWN's own E01-E22 taxonomy. It is bridged to FNS codes by `documents/extraction/fns310Elements.service.ts:1167` (`ERROR_TO_ELEMENT_MAPPING`) and `quality-control/prediction/fnsElementLookup.ts`. The nature codes file flags its own entries as `unverified`. A prior session found element codes mislabeled (`Q:.handoff/closed_questions.md:13`).
- **FNS-310 reference API.** `api/routes/fns310Elements.routes.ts` (15 routes, including /arbitration and /sampling), original M `12ef79e0e`. It works as a DB read.
- **Sampling, APT and blind selection.**
  - Code: `documents/extraction/caperAptReporting.service.ts` `APTReviewService` (:541-990), original M `da8306c75`.
  - It partly works. The universe is SNAP determinations created that month (:574-591), with no active caseload of the sample month. Each agency counts as one stratum (:603). Selection is a `crypto.randomInt` shuffle with no systematic interval. `selectAPTSample` returns records without saving them.
  - The weekly per-worker blind selection takes 2 cases per worker (:184).
- **NSTR approval, sign-off and sampling authorization.** `api/routes/qcSupervisor.routes.ts` (first seen A `73ebbae59`). `FNS_MIN_SAMPLE_SIZE = 60` and `FNS_REVIEW_WINDOW_DAYS = 115` are fixed constants (:35, :38). Its tests existed at `73ebbae59` (`tests/compliance/security/qcSupervisorRouteAuth.test.ts`).
- **CAPER.**
  - `caperAptReporting.service.ts:7` defines CAPER as "Characteristics and Financial Circumstances of SNAP Households". `documents/pqa/pqaAnalytics.service.ts:9` defines it as "Corrective Action Plan for Error Reduction". Handbook 310 says "Case and Procedural Error Rate" (`Q:settings/sources/fna-handbook-310-2026.txt:626`).
  - `generateCAPERAggregates` (:502-538) ignores its year argument and returns zeros ("For now, return structure").
- **FNS-380-1 export.**
  - Code: `documents/extraction/fns380XmlService.ts` plus `api/routes/fnsErrorReports.routes.ts` (download-xml, download-xml-batch, submit-xml, xml-submissions). The original is M `e5b55b88c` 2026-05-06.
  - The XML root `<FNS380Submission>` (:582) is JAWN's own design. No XML schema appears in Q's stored sources, and Q uses the SNAP-QCS "380 variable length format" (`Q:server/export/snapqcs.ts`).
  - It had 5 test files at `73ebbae59`, under `tests/services` and `tests/integration/fns380Xml*`.
- **FNS error report intake.** `fnsErrorReports.routes.ts` with `api/repositories/fnsReporting.repository.ts` handles CSV and bulk import and a summary. Original M `12ef79e0e`. It works as CRUD.
- **"FNS-810/811" reports.**
  - Code: `quality-control/review/qcStatisticalReport.service.ts`, `qcStatisticalReport.routes.ts` and `qcReportSerializer.ts`. Original M `9c6a0d2e6` 2026-05-08.
  - The accuracy rate is case-count and unweighted (:55). Neither form number appears in Q's 7 CFR 275 or Handbook copies.
  - Its tests existed at `73ebbae59`.
- **PER trend and risk gate.**
  - Code: `api/routes/qcRiskGate.routes.ts` (monthly-per-trends, risk-score, batch, patterns), `quality-control/hitl/riskScorer.service.ts` and `unifiedRiskEngine.service.ts`. The originals are M `32931c7f2` and `5efec3747`.
  - Its tests existed at `73ebbae59`: `qcRiskGate.test.ts` and `qcRiskHoldsSupervisor.test.ts`.
- **Published rates.**
  - Code: `quality-control/data/snapErrorRates.ts`, `snapNationalHistory.ts`, `shared/snapErrorRates.ts`, `programImproperPayments.ts` and `qcSnapErrorRates.routes.ts`, plus `adminImproperPaymentRates.routes.ts`.
  - Q rejected JAWN's FY2020 and FY2021 national rates (`Q:settings/data/snap-national-error-rates.json:2`).
- **Corrective action plans.**
  - Code: `quality-control/cap/correctiveActionPlan.service.ts` and `api/routes/qcCap.routes.ts` (12 routes). Original M `5d4411de6` 2026-05-09. CRUD works.
  - The auto-flag rate divides unresolved error reports by all error reports over 6 months against a fixed 0.06 (:30, :160-196). That is not the 7 CFR 275.16(b) rate.
  - `buildCapXmlBody` (:42) is an invented export format.
  - The sweeps `capAutoFlagSweep.service.ts` and `capOverdueSweep.service.ts` have no caller on main. Their scheduler, `api/application/notificationScheduler.service.ts:1762,1834@73ebbae59`, was deleted at `5ef37526f`. Auto-flag is still reachable from `documents/pqa/pqaAuditor.service.ts:392` and the standalone `routes/cap.routes.ts:189`.
- **Arbitration and federal re-review.** Only the fns_310_arbitration reference rows exist. No case workflow exists.
- **Timeliness.** The 115-day constants and the CAP overdue sweep are the only timeliness code. per_correction_deadlines is a table only.
- **QC staff and assignment.** qc_reviews assignment columns plus `quality-control/review/roleProgramAccess.service.ts` (45 KB, original M `861a8196a`). There is no workload view.
- **Second-party review.** Supervisor sign-off and HITL overrides. `api/routes/supervisorReview.routes.ts` covers determination HITL before QC. `supervisorBar.routes.ts` covers worker coaching and is not federal BAR (its own header says so).
- **SNAP error prediction.**
  - Code: `quality-control/prediction/snapErrorPrediction.service.ts` (2,417 lines), `snapQcTrees.ts`, `snapQcFeatureVector.ts`, `shared/qcRegressionTrees.ts` and `qcRegressionTrees.routes.ts`. The originals are M `747b2da0f` (03-08) and the trees `471942a75` (06-05).
  - The trees are "Transcribed from published Giannella et al. regression tree renders" (`snapQcTrees.ts:4`). The code "No state case database was imported" (`snapErrorPrediction.service.ts:7`).
  - The verdict on record is "do not copy" (`Q:.handoff/closed_questions.md:13`).
- **Other-program prediction.** 11 `*ErrorPrediction.service.ts` files on `qcPredictionBase.ts` use prior weights quoted from reports.
- **ML support.**
  - `featureEngineering` (161 KB), `qcOutcomeLabeler` and `outcomeLabeler`, `qcWeightCalibration`, `churnRetraining`, `qcModelConfig`, `modelIdentityRegistry`, `modelPromotion.gates`, `qcAccuracyReport`, `driftDetection` (104 KB, original M `ce293442b`), `fairnessAnalysis` (76 KB, M `20bcf9930`) and `forecasting`.
  - The drift, fairness and outcome-labeling job handlers existed at A `73ebbae59` (`api/jobs/handlers/{mlDriftCheck,fairnessAutoRun,qcOutcomeLabeling}.handler.ts`). They were deleted at `5ef37526f`.
  - `fairnessAnalysis` analyzes churn models (header :4).
- **Cost share.** `documents/output/hr1CostShare.ts` puts exactly 8% in the 5% tier and 10% in the 10% tier (:13-17). Q's statute reading puts them one tier higher (`Q:settings/rules/snap-qc-liability.json:251`). The "Murkowski 13.33%" rules are unverified.
- **Cross-program QC.** `crossProgramQC.{service,routes,schema}` covers PERM, MEQC, TANF TDP and LIHEAP.
- **SVES/SOLQ.** `qcReview.routes.ts:752,839` calls `cases/determinations/svesSOLQIClearance.service.ts`, which falls back to `simulateSVESResponse` and `simulateSOLQIResponse` (:351-356, :433-438).
- **Standalone product.**
  - `A:artifacts/jawn-quality-control/source` has `api/qcEvaluator.ts` (110 KB, rule checks for 12 programs, `evaluateCase` :3161), `routes/{qc,predict,cap,reports,rulesAsCode,crossCheck,admin,trustBadges}`, `adapters/{CsvBatch,GenericRest,JawnNative}`, `kernel/QcPolicyControlZ3.ts`, `security/apiKey.ts` and 16 migrations.
  - It has 67 test files. A recorded run shows "468 passed | 19 skipped" (`A:research/agent-reports/raw/bounded-release-evidence-review-20260901/qc-tests-final-20260901.txt@29a60a81f`). That is a log in the repo; this review did not re-run it.
  - Original: M `jawn-qc-sidecar/src/api/qcEvaluator.ts@ee03e23ab` 2026-05-26.

## 4. Original and most complete; what was dropped

- Oldest: `53fc468e6` `_legacy_backup` (LLM analytics plus 10 PER services). The first live SNAP QC pieces came in mono1: caperAptReporting `da8306c75` (01-26), qcCaseReview and qcReview routes (01-28), qcCalcSheetPdf (01-29), fns310Elements, riskLogic and fnsErrorReports (`12ef79e0e` 02-17), and the qcPer schema (`564ed8178` 02-17).
- Most complete: A `73ebbae59` (2026-07-16), which equals M main. It has services, routes, schedulers, job handlers and 144 back-end QC tests. A `31885f762` shows 176 because it counts backup copies.
- Latest code: A main IEE plus `jawn-quality-control`. Files grew a little, for example snapErrorPrediction from 84k to 97k and qcRegressionTrees from 86k to 116k.
- Dropped:
  - The 10 PER services (M `1a31dda21`, 2026-01-30).
  - `jiraQCIntegration.service.ts` (M `d17df44cc`, 2026-02-24).
  - The schedulers and the qcOutcomeLabeling, mlDriftCheck and fairnessAutoRun handlers (A `5ef37526f`, 2026-08-13, 26,170 lines deleted).
  - The root QC tests (A `1a87c469c`, 2026-08-20).
  - `seedQcDemoCases.ts` (A `c72b317fd`, 2026-09-01). `seedQcPolicyParameters.ts` shrank from 3k to 0.6k at `31885f762`.
  - The Gemini `qcAnalytics.service.ts`.

## 5. qc_platform comparison

Q builds its own rule-record engine with Z3 and copies almost nothing from JAWN. The one copied piece is the CAP auto-draft (`8695df2`). Q goes beyond JAWN in these areas:

- Regressed and adjusted rates (`qc.rate.*`).
- Liability, good cause and bonus rules (`settings/rules/snap-qc-liability.json`).
- Regional Office outcomes (`server/domain/regional.ts`) and agreement reports (`federal_agreement.ts`).
- Disputes (`disputes.ts`).
- The SNAP-QCS export (`server/export/snapqcs.ts`).
- Second-look back-tests and fairness (`second_look_*`).

Both lack FNS-245 coding (`Q:server/domain/cases.ts:1344-1355`) and a computed CAPER; Q's negative rate is typed in (`corrective_actions.ts`). Q also lacks SVES/SOLQ queries, feature-distribution drift, and multi-program QC.

## 6. Confidence and gaps

- Nothing was executed. "Works" comes from reading the code. The pqaAuditor, qcCalcSheetPdf, the legacy `per/*` services and most of the 100 KB ML files were read at header and export level only.
- The Handbook definitions used here come from Q's stored sources, not online. The "FNS-810/811" and fr-051826 claims need a check against the FNA site.
- Questions for the owner:
  1. Does jawnmono1's `qc-sidecar/` main state differ in any feature from jawnarch `jawn-quality-control`?
  2. Were the deleted job handlers ever run in production?
- No instruction-shaped text aimed at AI tools was found in the QC files. No live credential was found. `scripts/live-contract-matrix.ts:12` holds a deliberately invalid token.
