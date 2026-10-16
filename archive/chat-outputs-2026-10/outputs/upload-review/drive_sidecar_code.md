# Drive QC code digest: FNS 310 workflow and predictive pieces

Scope: 16 Drive files (code, schema, 3 docs). Labels: REAL = executes real logic; STUB = placeholder/hard-coded/unwired; DOC = claimed in a doc only, code not provided. No secret values recorded.

## 1. Bottom line

- The FNS 310 workflow exists mostly as schema plus partial services. The only enforced state transitions in the files are creation (`selected`) and supervisor sign-off (`supervisor_approved`). The `qcReviewStatusEnum` values are NOT in the provided files (only default `pending_selection`).
- No arbitration, federal re-review, NSTR approve/reject, or return-to-reviewer transition exists in code. Arbitration, federal sub-review, NSTR classification and sampling rules exist only as reference-content tables.
- There is no ML in the provided code: no trained model, labels, or training loop. Scoring is hand-weighted rules plus a hard-coded regression tree. The project's own docs say "do NOT describe this as ML" and `hasMLPredictiveAnalytics: false`.
- Two incompatible element taxonomies coexist (E01-E22 / old registry numbering vs official FNS-380 numbering). Several seeded coefficients and reports use the wrong one.
- Many "verification" outputs are hard-coded (dual-engine, Z3 trace, confidence 0.95, benefit agreement true).

## 2. State machine (as implemented)

| Entity | State | Entered by | Real? | Notes |
|---|---|---|---|---|
| qc_reviews.reviewStatus | pending_selection | schema default | REAL (default only) | enum values not provided |
| | selected | `createQCReview` | REAL | sets FFY (month>=9 → year+1), number `QC-{caseId}-{MMYYYY}`, audit row (7 CFR 275.11) |
| | in_progress | none found | STUB | `getQCReview` returns display string 'In Progress' when no DB row; not persisted |
| | pending_supervisor_review | none found | UNWIRED | only read by `/sampling-status` |
| | supervisor_approved | `POST /sampling-authorize/:reviewId` | REAL but unguarded | no prior-state check, no audit write, no notes; sets supervisorId |
| | completed | none found | UNWIRED | counted as "authorized" with supervisor_approved |
| (save) | `saveQCReview` | | STUB | new uuid not matching review id; writes audit only; does not persist review data |
| NSTR | pending | PQA queue item flagged (`metadata.nstrPending`, rootCause contains "nstr", or predictedErrorType 'nstr_classification') | READ-ONLY | `/nstr-pending` lists max 10; no approve/reject endpoint |
| per_review_queue.status | pending (default) | risk gate / PER | schema | priority default medium; deadlines `statutoryDeadline`, `fns310Deadline` NOT NULL |
| | awaiting sign-off | reviewNotes set and correctedAt null | derived | `/reviews-awaiting-signoff`; overdueHours from fns310Deadline |
| Flagged case UI (cockpits) | pending / assigned / reviewed | `/api/qc/flagged-cases/*` | endpoints not provided | assign via POST `/api/qc/flagged-cases/{id}/assign` |
| Arbitration / federal re-review / appeal | none | | NOT IMPLEMENTED | reference table `fns_310_arbitration` only (Ch.14) |

Roles: supervisor routes allow `qc_supervisor`, `supervisor`, `program_admin`, `jurisdiction_admin`, `platform_admin`. Tenant checks (`validateCaseTenant`/`validateReviewTenant`) allow access if no tenant is in context; platform admins are `program_admin`, `platform_admin`.

## 3. Review steps and calculation (qcCaseReview.service.ts)

- Calc sheet (`buildCalcSheetData`): REAL totals from `incomeRecords`, but all into the sampleMonth column; agencyMonth, prior months, agencyCorrect null. With no income rows: hard-coded fallback (wages 311, agency 1267, sample 1867, prior 1775/1753, correct 1753).
- Allotment: hard-coded thrifty food plan table (1:292 ... 8:1756), standard deduction 198/219/244, 20% earned-income deduction. No shelter, medical, dependent-care deductions. `snap_allotments` DB query exists but unused. Gross limit falls back to 2510; 200% = limit×200/130.
- Comparisons: comp1 = agency allotment − sample allotment; comp2 = agency − agencyCorrect. Result Over/Under/Correct issuance. Default result string 'SNAP Positive'.
- Error typing (`determineFNS310ErrorType`): both variances 0 → NO_ERROR; comp1>0 and comp2==0 → COMP_I; else COMP_II. `classifyFNS310Error` agency vs client by income equality only. REAL but simplistic.
- `buildFNS310ElementCodes`: placeholders (deduction/non-financial elements null, isError false; E3xx/E1xx codes not matching the 380 registry).
- `verifyWithHybridGateway`: advisory, non-blocking, circuit-breaker returns undefined; `benefitCalculationAgreement` hard-coded true; stateOfResidence 'US'; caseType 'active'.
- `getDataQuestions` static list (530, 140, 151-155, 160), answers null. `getSelfEmploymentAddendum` static. HITL override logs real (`hitlOverrideLogs`, tenant default 'US').

## 4. Finding / error-element model

| Table / structure | Key fields | Real? |
|---|---|---|
| qc_reviews | reviewStatus, snapResult, findingType, errorAmount, isPaymentError, agency/sample/corrected gross+net, agencyAllotment/correctAllotment/varianceAmount, FPL130/200 flags, z3ProofId, z3VerificationResult (SAT/UNSAT), z3ViolationTrace, isComplete, completedAt, assignedReviewerId, supervisorId, programCode, FR-051826 contactEmail + section E/F narratives, JIRA stub fields | schema |
| qc_income_entries | natureCode, prior months 1-3, isDiscrepant | schema |
| qc_data_questions, qc_audit_log | | schema |
| per_review_queue | riskScore, predictedErrorType, errorCategory, statutoryDeadline, fns310Deadline, priority, status, assignedTo, reviewNotes, correctionAction, correctedAt, original/corrected/errorAmount (cents), rootCause, countsAsQcError, metadata | schema |
| per_audit_logs | previous/new status | schema |
| per_correction_deadlines | fns310Days, cfrDays per error type | schema (values not seen) |
| per_priority_thresholds | minScore, maxScore, escalationHours | schema |
| fns_310_error_elements | varianceThreshold default 5800 cents ($58), requiresZ3Verification, riskWeight | schema; threshold is a default, not applied in 810/811 |
| bar_reviews | determinationMatch, benefitVariance, errorElementCode | schema |
| review_samples | stratification, weight, errorCodes | schema; weight not used in reports |
| ptig_error_analysis | legacy name | written by dynamic analysis |
| Reference tables | fns_310_negative_reviews (Ch.12), field_procedures (5-8), arbitration (14), sampling (3-4, NSTR, substitution) | content only, no workflow logic |
| Unread (listed only) | perConsistencyChecks, perDuplicateClaims, perIncomeVerifications, perPermSamples, perConfigurations, qualifyingActivityLogs, correctiveActionPlans, capActionItems, aptReports, qcArithmeticComputation, qcErrorElements, qcErrorPatterns, qcStateRiskCoefficients | not read |

Authoritative FNS-380 spec (`fns310Elements.service.ts`): groups 100/200/300/500-800 (no 400 series); per-element riskWeight (e.g. 311=25, 312=22, 371/372=25, 150=20, 130=18, 225=18); `natureCodesAllowed`; universal nature codes 97/98/99; intervention text per nature code; FY2026 additions 214, 362, 540, 542 (Federal Register fr-051826). `ERROR_TO_ELEMENT_MAPPING` maps E01-E22 + E03B to 380 codes. Service getters are reference reads; `seedElements` inserts the spec.

Taxonomy conflicts: `fns310PolicyRules` registry (23 elements, non-official: 311=shelter, 230=ABAWD) vs official (311=wages); `qcStatisticalReport.deriveErrorCause` ranges (100-199 client, 200-399 income, 400-499 deduction) contradict 380 where 3xx includes deductions; the 400 range does not exist officially.

## 5. Deadlines, sampling, supervisor

- 115-day window (`FNS_REVIEW_WINDOW_DAYS`) and minimum sample 60 (`FNS_MIN_SAMPLE_SIZE`) are constants. `/sampling-status`: counts qcReviews by status per FY and tenant; authorized = supervisor_approved or completed; pending = pending_supervisor_review; completionRate = min(1, authorized/60). The window is measured from the first day of the current calendar month, an approximation, not a true universe date.
- No sample selection, stratification, universe split, or substitution logic in code (docs list dual-universe sampling per 275.11 as OPEN). `review_samples` has weight/stratification columns only.
- Per-queue deadlines come from NOT NULL columns; the computation of those values was not in the files.

## 6. Statistics: FNS-380 / 810 / 811

- `generateFns810` (REAL queries): counts from `review_samples` joined to cases by tenant; error = status 'error' or non-empty error_codes; dollar variance from `bar_reviews.benefit_variance` (completed) plus income discrepancy; payment accuracy bps = accurate×10000/reviewed; dollar accuracy bps = (benefit − variance)/benefit×10000 using `qc_reviews.agency_allotment`; active vs negative via `snap_result`. Error-type counts (client/agency/other) come from keyword matching on `qc_audit_log.action_category`: heuristic, not true attribution.
- `generateFns811`: one row per qc_review, LATERAL-joined to latest completed bar_review and latest eligibility determination citation; isError prefers BAR determination_match false, else is_payment_error. Integer-cents helpers.
- Missing: stratum weighting, confidence intervals/standard errors, $58 tolerance applied, federal regression adjustment, official PER. Docs: FNS-380-1 XML serializer partly exists (`fns380XmlService`, validates all 22 codes; sidecar lacks E08/E09/E10/E15/E16/E17/E22; DOC only).
- `qcRiskGate /monthly-per-trends`: `projectedAnnualRate = ((avgMonthlyErrors*12)/max(totalErrors,1))*100` is mathematically meaningless (~1200/totalErrors). `riskWeight` default 10. Category map FNS380-01..22.

## 7. Predictive / ML pieces

| Piece | What it is | Real vs stub |
|---|---|---|
| `calculateComprehensiveRisk` (snapQualityControlRules) | combined = min(round(allErrors×0.7 + legacy×0.3), 100); high-priority E01/E12/E13/E18; profile weights | REAL rule math, hand-set weights |
| `FNS310_WEIGHTS` | E11/E12=20; E18=18; E01/E13/E15=15; E16/E19=12; E02/E10/E14=10; E06/E07/E17/E20/E21=8; others 5 | hand-assigned |
| `detectFNS310RiskFlags` | features: earned income vs highEarnerThreshold (E12), unearned >0.5×threshold (E13), shelter docs with zero cost (E18), resources >80% of limit 2750 or 4250 elderly/disabled (E07), household >4 (E01), alien members (E02), work registration false / ABAWD months >=2 (E03), students (E04), SSN unverified (E05), residency unverified (E06), data staleness (E22) | REAL deterministic; hard-coded limits (stale-limit risk) |
| Labels / training | none in files | ABSENT. Docs describe `qcOutcomeLabeler` (nightly join of prediction_history with per_review_queue, accuracy 1/0), `qcWeightCalibration` (Bayesian, N_prior 50, min 30 labels, clamps 0.50-0.95), cold-start confidence prior 0.85: DOC only |
| SNAP LAM (DOC) | CART tree (leaves $111/$50/$71/$2.30), bands <$10 low 5%, $10-30 medium 15%, >$30 high 35%, +20 factor deltas, cap 0.95 | DOC only; docs state confidence 0.85 is a hard-coded prior; no AUC/precision/recall report (gap open); SHAP is heuristic delta sorting; benefitVariancePct hard-coded 0 |
| Risk gate scorer (`riskScorer.service`) | scoreCase(caseId, jurisdiction, fy, aaErrors); batch limit 50; errors fall back to zero | NOT PROVIDED. Docs: two-tier weights from fns310ErrorElements × qcStateRiskCoefficients, RISK_FLAG_THRESHOLD default 60 routes to per_review_queue |
| `seedQcStateRiskCoefficients` | seeds US/SNAP/FY2025 multipliers, stateErrorRateBasis 0.1093 | REAL seed of hand-picked numbers |
| `runDynamicAnalysis` | counts error codes, ranks, inserts ptig_error_analysis; interventions by frequency (>50 mandatory training, >20 targeted) | partly real; `dualEngineVerified: true`, confidenceScore '0.95', z3 trace verified:true, geminiAnalysis rootCauseConfidence 0.85, trendDirection 'stable' all HARD-CODED; no Z3 or Gemini call; E-codes passed to a 380-code lookup so `element` is usually null |
| `qcAnalytics.service` | Gemini (gemini-1.5-pro) wrapper, older schema | fallback heuristic score additive (missing docs +20, errors ×10, staleness +15/+25; >=80 critical, >=60 high, >=40 medium); placeholders totalCasesReviewed 1000, avgProcessingTime 24; `getTrainingRecommendations` uses undefined `this.model` (bug) |

State risk coefficients (old registry numbering): 120/121=1.3; 311=1.2; 130/131/132=1.15; 133/134/110/111=1.1; 112=1.0; 305/310=1.0; 315=1.05; 200/210/300=0.9; 215=0.85; 230=0.8; 400/410/420=0.7. Issues: rationale text mislabels codes (e.g. 112 "Student", 133 "Child support", 315 "Medical", 210 "Vehicle"); 0.1093 attributed to FY2024 in a comment but `calibrationSource` says FY2025_TABLE_A1; the claimed share-of-dollar-error percentages (23/18/16/12/7/6) have no source in the file; no per-state rows seeded (expected from CAPER/APT uploads). Doc-sourced national figures: FY2024 PER 10.93%, 44 of 50 states above 6%.

## 8. UI and other files

- `CaseworkerCockpit.tsx`: fetches `/api/qc/flagged-cases/me`, `/error-patterns/me`, `/job-aids`, `/training-interventions`; risk badge >0.8 red, >0.7 yellow; trend computed client-side; job-aid HTML via `dangerouslySetInnerHTML` (XSS risk).
- `SupervisorCockpit.tsx` (846 lines): queries `/api/qc/error-patterns`, `/flagged-cases/team`, `/training-interventions`, `/api/users?role=caseworker`; assign via POST; status filter pending/assigned/reviewed; displays reviewStatus, reviewNotes. It does not call the sampling-authorize or NSTR endpoints in the parts examined. Backing endpoints not provided.
- `routes.ts`: NOT QC. Generic RAG/document ingestion (Maryland SNAP manual, golden-source docs, training jobs); verify-document uses simulated text; no auth middleware.
- `qc-product-map-20260831.md`: standalone JAWN QC SaaS/API; 12 named programs, only SNAP deep, 4 risk profiles (SNAP/TANF/MEDICAID/VITA, unknown defaults to SNAP); 3 adapters (jawn_native, generic_rest, csv_batch); ML retraining/alert services have no worker mounted; open: naming, whether /cross-check is public, shared Z3.
- `qc-finalization-blast-radius.md`: sprint #9031-#9038 coupling map. Sidecar is isolated (ADR-012, anti-coupling guard); status-based errorRiskBand; CAP nightly sweep auto-drafts a CAP when rolling 6-month SNAP error rate >6% (DOC); shared secret dependency for audit HMAC noted by name only.
- `qc-intelligence.md`: mined synthesis (2026-06-05). Gap register OPEN items: FNS-380 XML serializer, dual-universe sampling, OBBBA tier (6/8/10%) escalation logic, AORD freeze, 91-day EBT dormancy, report parsers #4/#7/#9, FY accumulation, SNAP model empirical validation, SHAP, crossProgramQC tenant-isolation TODO. Unknown: stale ABAWD age 54 vs 64 in sidecar evaluator.

## 9. Real vs stub scorecard

| Area | Verdict |
|---|---|
| Review creation, FFY, audit row | REAL |
| Calc sheet / allotment | PARTIAL (no deductions beyond std + 20%, hard-coded TFP, fallback demo data) |
| Comp I/II typing | REAL, simple |
| Save review | STUB (does not persist) |
| Supervisor sign-off | REAL, unguarded |
| NSTR approval, arbitration, federal re-review, rejection loop | ABSENT |
| Sampling | status/counter only; no selection |
| FNS-810/811 | REAL queries, no weighting/CI/$58 |
| Risk flags and composite | REAL rules, hand-weighted |
| ML (features, labels, training) | ABSENT in provided code; DOC describes Bayesian calibration |
| Dual-engine/Z3/Gemini outputs | STUB hard-codes |
| State coefficients | hand-picked seed, wrong numbering |
