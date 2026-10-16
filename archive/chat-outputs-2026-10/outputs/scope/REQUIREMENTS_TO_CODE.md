# Requirements → Graham's code → qc-platform

Scope check for the white-label SNAP QC platform. Real-world requirement first, then what Graham's JAWN code already does (file, verified by reading it), whether it agrees with the primary source, and whether qc-platform has it. Where no code exists, the row ends in a question for Graham instead of an invention.

Date: 2026-10-07. Front-end design is on hold until new screens arrive; this document is about workflow scope only.

Legend — **Code**: Read = I read the file's logic; Schema = only the table definition exists (from the 2026-10-02 database inventory); Not uploaded = JAWN repo path exists in the inventory but the file is not in the 197 uploads; None = nothing found anywhere.
**Match**: Agrees / Conflicts / Unverified / n/a.

---

## A. Findings where JAWN code disagrees with a primary source

These are the ones that would put a wrong number in front of a state. None are recorded in the software model yet.

| # | JAWN code | What it does | Primary source | Verdict |
|---|---|---|---|---|
| F-01 | `qcSupervisor_routes.ts` L34–35 `FNS_MIN_SAMPLE_SIZE = 60` ("7 CFR 275.11 / FNS QC Primer") | Completion rate = authorized ÷ 60 | 7 CFR 275.11: annual minimum 300–2,400 active (default table) or 300–1,020 (alternative); 150–800 / 150–680 negative; ~1/12 selected each month | **Conflicts.** 60 appears in no table I fetched. |
| F-02 | same file L234–244 | 115-day window starts the 1st of the *current* month, one window for everything | 275.21: 115 days from the **end of each sample month**, per case | **Conflicts.** |
| F-03 | same file L11 | Cites "FNS Handbook 310 §§ 330-338" for NSTR approval | QC Policy Memo 09-02 cites Handbook 310 §§ 1322, 1323, 1330 for not-subject-to-review, incomplete, case record | **Unverified / probably wrong.** |
| F-04 | same file L322–328 | `sampling-authorize` sets `supervisor_approved` with no stage check, no separation-of-duty check, no step-up | Our platform enforces stage 4 + SoD + step-up on clearance | JAWN weaker; do not port as is. |
| F-05 | `correctiveActionPlan_service.ts` (L1–32, 154–330) `getRollingErrorRate` | Counts `error_reports` rows over a rolling 6 months and calls it the error rate; draft CAP when ≥ 6% | PER is the dollar-weighted rate from the sampled, federally validated cases, per fiscal year. 275.16 triggers: PER ≥ 6%, negative-case error ≥ 1%, ≥ 5% "not complete" (active and negative separately), other deficiencies | **Conflicts.** Reports a "rate" that is not the PER, and has no negative-case or not-complete trigger. |
| F-06 | same file `CAP_DEADLINE_DAYS = 90` | CAP due 90 days after creation | 7 CFR 275.17 (read via Cornell LII, 2026-10-07): no day-count deadline; semiannual updates due **May 1 and Nov 1**; plan stays open until deficiencies are substantially reduced | **Conflicts.** Re-check against eCFR (direct fetch was robots-blocked). |
| F-07 | `capOverdueSweep_service.ts` | Notifies on `due_date` approaching (14 days) and overdue, citing "7 CFR § 275.16 — CAP compliance deadline" | 275.16 has no deadline (fetched text) | The sweep is sound plumbing built on an unsupported deadline. Retarget to May 1 / Nov 1 updates and the 115/125-day case clocks. |
| F-08 | same file L51 and `correctiveActionPlan_service.ts` `generateFnsExport` | "FNS-compatible XML" with HMAC; header says missing HMAC "violates 7 CFR § 275.16 integrity requirements" | No FNS CAP XML schema found; 275.16 contains no integrity/HMAC requirement | **Unverified.** The format and the legal claim look invented. CAP submission today is a narrative plan to the FNS Regional Office. |
| F-09 | `correctiveActionPlan_service.ts` header | "FNS may impose sanctions ($10,000/case)" | Not found in 275.16/275.17/275.21/276.4 as retrieved | **Unverified.** Do not ship. |
| F-10 | `snapIntelligence_routes.ts` + `hr1CostShare` (not uploaded) | Tiers: clean < 6% = 0%; "standard" exactly 6% = 5%; "elevated" 6–8% = 10%; "high" > 8% = 15% | H.R.1 §10105 (FFY2028+): < 6% pays 0; 6–7.99% pays 5%; 8–9.99% pays 10%; ≥ 10% pays 15%. Delay for states above 13.34% (two years) | **Conflicts** in the 6–10% bands (the most common bands). Also cites "H.R. 1 § 2(b)" instead of §10105. |
| F-11 | same file | Alaska "Murkowski carve-out" threshold 19.33% and 21.33% | The statute's relief is the 13.34% delay trigger; the code itself labels 21.33% "statutory inference (ADR-019)" | **Unverified.** Remove or replace with the real delay rule. |
| F-12 | same file | Admin match "50% federal" baseline; state admin cost "≈ 10% of issuance" | Federal share of admin costs drops from 50% to 25% on 2026-10-01 (already in effect); the 10% ratio has no source | **Conflicts / unsourced.** |
| F-13 | same file `/intervention-plan` | "Feasibility": maximum PER reduction = current PER × (risk-weight share of earned + unearned elements) | Risk weights are a hand-set 0–30 scale, not dollar-weighted error shares; the file's own note says dollar-weighted state breakdowns are not available | **Unsound as arithmetic.** Reports a feasibility result the data cannot support. |
| F-14 | `qcStatisticalReport_service.ts` `generateFns810` | "paymentAccuracyRate" = accurate cases ÷ reviewed cases; dollar rate = (benefit − variance) ÷ benefit over reviewed cases; variance = bar_reviews + qc_income_entries summed | Payment error rate is dollar-based, from the federally validated, weighted sample; summing two variance sources can double-count the same error | **Reports a figure not computed the federal way.** Form names "FNS-810/811" not found in any FNS page I retrieved (the real forms: FNS-380 worksheet, FNS-380-1 coding, FNS-245 negative). |
| F-15 | same file | Negative cases = every `qc_reviews` row where `snap_result IS DISTINCT FROM 'SNAP Positive'` | Negative cases are a distinct sample (denials, suspensions, terminations) with their own error measure | A NULL becomes "negative". |
| F-16 | `unifiedRiskEngine_service.ts` | Missing or invalid evidence returns score 1.0, band critical, manual review — never "low" | — | **Good design; keep.** |
| F-17 | same file `shouldBlockForHITL` | `const blocked = false` always; the "HITL gate" never blocks. In the evidence-missing path it returns `blocked: true` | — | The name overstates it. Our real human-in-the-loop (clearance + step-up) is the real gate. |
| F-18 | `snapErrorPrediction_service.ts` header L7 and L315–368 | All factor weights hand-set (e.g. missedAppointmentsHigh 0.09, "APHSA (2018)"; incomeVolatility "Urban Institute (2020)"); header states "No state case database was imported" | — | Weights are not calibrated and their citations are unchecked. Label as heuristics; never show as probability. |
| F-19 | `policyAssistant_service.ts` `executeQuery` | Returns a fixed sentence and **empty citations** for every question | Nava's assistant and CfA's Policy Navigator both answer with source citations | JAWN has no question-answering; only the Z3 "verify" path. |

Checked and fine: `workforceIntelligence_routes.ts` (supervisor+ only, audit-logged reassignment, equity route returns `unavailableReason` instead of fabricated data when there are too few observations); `citationRegistry_service.ts` (DB-first, federal floor always returned).

---

## B. Requirement-by-requirement map

### B1. Sampling and case flow

| Requirement (source) | JAWN code | Match | qc-platform | Action |
|---|---|---|---|---|
| Monthly systematic sample, ~1/12 of annual, no substitutions; annual minimums by caseload (275.11) | Schema: `review_samples` (sampling_rate, stratification_dimensions, representativeness_score), `per_perm_samples` (sample_month, sample_type). Not uploaded: `pages/supervisor/CaseAccuracySampling.tsx`. Read: `fns_310_sampling` table has `substitution_rules`, `nstr_classification`, `reporting_deadlines` but 0 rows. `review_samples` is *stratified* sampling, which is not the federal method. | Conflicts in method (stratified vs systematic) | None | **Q-A1**: Which is the sampling you built for — the federal monthly pull, or an agency's internal QA sample? Please upload `CaseAccuracySampling.tsx` and its route. |
| Not-subject-to-review / drop cases (PM 09-02; Handbook 310) | Read: `qcSupervisor_routes.ts` `/nstr-pending` lists queue items whose metadata or root cause text mentions "nstr". Approval action: none in this file. | Unverified section numbers (F-03) | None | **Q-A2**: Where is the NSTR approval action? Build NSTR/drop as its own disposition with reason codes from the handbook. |
| Four file types: active complete, active drop, negative complete, negative drop (PM 09-02) | Schema only | n/a | `case_type` column only | Build all four. |
| 115 days from end of sample month, per case; at day 115 pending cases need immediate report with progress and completion date; monthly status by day 125 (275.21) | Read: window computed wrongly (F-02). Schema: `per_review_queue.statutory_deadline`, `fns_310_deadline`; `per_correction_deadlines` (fns_310_days, cfr_days) — 0 rows | Conflicts | 115-day clock built (verify it starts at end of sample month); no day-115 pending justification, no 125-day status | Build both. **Q-A3**: What do you want shown at day 105/110/115? |
| Case record to FNS Regional Office within 10 days of request (275.21) | None | — | None | Build request tracker. |

### B2. Review, findings and transmittal

| Requirement | JAWN code | Match | qc-platform | Action |
|---|---|---|---|---|
| Review worksheet and element coding (FNS-380, 380-1; Handbook 310 order by element number) | Schema: `qc_reviews` (sample/agency/corrected gross and net income, allotments, narratives sections E and F), `qc_income_entries` (three prior months), `qc_arithmetic_computation`, `qc_data_questions`, `qc_error_elements`, `qc_audit_log`. Not uploaded: `QCCaseReview.tsx`, `QCCaseReviewModern.tsx`, `qcCaseReview.service.ts`, `qcCalcSheetPdf.service.ts` | Unverified | Seven-stage workflow, element findings, transmittal export | **Ask for the four QC review files.** They hold the worksheet logic you already designed. |
| Negative-case review (FNS-245; 150–800 a year) | Schema: `fns_310_negative_reviews` (action_code, timeliness_days, review_steps, verification_checklist) — reference table, 0 rows; F-15 above | n/a | `case_type='Negative'` column and export header only | **Q-A4**: Is `fns_310_negative_reviews` a table you meant to fill from Handbook 310 chapter text? Do you have that text? |
| Transmittal to SNAPQCS | Read: `generateFns811` returns per-case records (household size, allotments, element code, cause) | Names unverified (F-14) | `src/export/snapqcs.ts` | Keep ours; map JAWN's extra fields (z3 proof id, CFR citation per case) as optional evidence columns. |

### B3. Federal validation, disputes, arbitration

| Requirement | JAWN code | qc-platform | Action |
|---|---|---|---|
| Federal re-review of ~25,000 cases a year; read-only federal access (PM 17-01) | None | None | Build a federal reviewer role (read-only, no state-system restriction). |
| Informal resolution → arbitration (final) or accept revision (GAO-24-107461: 244 informal, 20 arbitrations in FY2023) | Schema: `fns_310_arbitration` (good_cause_criteria, appeal_rights, federal_sub_review_process, liability_calculation) — 0 rows, no routes found | None | **Q-B1**: Did you build a dispute workflow anywhere (a page, a route, a spec)? If not, I will build: difference list by element → state position → evidence → deadline → outcome → effect on the state's rate. |
| Good-cause appeals (OMB 0584-0303) | Schema: `good_cause_criteria` column only | None | Same question. |

### B4. Rates, exposure, corrective action, investment

| Requirement | JAWN code | Match | qc-platform | Action |
|---|---|---|---|---|
| Official-style PER with sampling error | None correct (F-14). PolicyEngine publishes a method (Monte Carlo and bootstrap) | n/a | Results page | Compute PER dollar-weighted; show a confidence interval. **Q-B2**: Do you have the weighting variables (sample weights) in your data? |
| Cost-share exposure by band, FFY2028 start, delay > 13.34% | F-10..F-13 | Conflicts | None | Rebuild from §10105 with the fiscal-year choice and the two-year delay. |
| CAP triggers and lifecycle (275.16, 275.17) | Read: lifecycle statuses draft/submitted/approved/closed/withdrawn, action items with priority and due days, FNS export, metrics (open, overdue, closed this FY, avg closure days), overdue sweep, hard delete of drafts only. Live DB holds **only** `CAP-TEST-*` rows | Triggers conflict (F-05); deadline conflicts (F-06) | Corrective actions page | Keep the lifecycle and the sweep; replace the triggers and deadlines; add semiannual May 1 / Nov 1 updates. |
| FNS-74A investment plan and FNS-74B progress reports (OMB 0584-0303) | None found anywhere | — | None | **Q-B3**: Is this the "invest half of liability in root causes" workflow you have in mind? Do you have a spec? |
| Root cause by attribution (agency vs client) | Schema: `error_reports` (root_cause_category, contributing_factors, is_recurring, recurrence_count), `remediation_actions`, `ptig_error_analysis`, `per_error_type_mappings`. Read: `seedDeskAidErrorTrends.ts` (seed data) | Unverified | Corrective actions page | Reuse the schema's shape; USDR's attribution categories added. |

### B5. Agency-side prevention (what Nava, Pennsylvania, Georgia and Florida are buying)

| Requirement | JAWN code | qc-platform | Action |
|---|---|---|---|
| Pre-authorization QA / case checker with daily supervisor reports (PA, MN, GA) | Schema: `per_review_queue` (risk_score, predicted_error_type, `counts_as_qc_error`), `eligibility_review_nudges`, `supervisor_alerts`. Not uploaded: `pqa.routes.ts`, `pqaAuditor.service.ts`, PQA dashboard tabs | Risk queue (basis unverified) | **Ask for the PQA service and routes.** |
| Risk scoring | Read: F-16, F-17, F-18 | Risk queue | Keep "missing data = review". Label scores as heuristic. |
| Second-party review of new-staff cases; supervisor-caseworker reviews (GA, FNS tips) | None (grep: no match) | None | **Q-C1**: Yes/no — in scope? |
| Workforce experience and caseload (GA: 40% have > 2 years; FL staffing pipeline) | Read: workforce metrics, equity, time-on-task, reassign | Unit workload | Add experience bands; use JAWN's `unavailableReason` pattern. |
| Document AI with human check | Not uploaded service; route read only for imports. `intelligentUpload_routes.ts` | None | Defer; Nava ships this. |
| Income data matching (SVES/IEVS/NDNH, consent-based verification) | `caseCrossMatch_routes.ts` (header read: Medicaid reasonable compatibility) | None | Define a connector interface only. |
| Policy Q&A with citations | F-19; `citationRegistry_service.ts` is a usable citation store | None | **Q-C2**: Do you want a cited policy assistant in v1? Nava and CfA both ship one. |
| Proxy metrics and test-and-learn (USDR) | None | None | New. |
| Monitoring, drift, fairness for any scoring (Digital Government Hub principles; OMB M-24-10) | Read headers: `driftDetection_service.ts` (7-day vs 30-day, 2σ warn / 3σ alert), `fairnessAnalysis_service.ts` (disparate impact on churn models) | None | Port the approach, point it at our risk queue. |
| Legal hold on records | Read header: `legalHold_service.ts` (blocks deletion when held, audits the attempt) | Hash-chained audit exists; no hold | Port. Maps to records retention for federal requests. |

---

## C. Where the JAWN repo has more than the 197 uploads

The repo inventory (`paths_jsonl.gz`) lists these QC files that were **not uploaded**. They are the best evidence of what you already designed. Please upload them if you want the scope to match them.

- Review: `qcReview.routes.ts`, `qcCaseReview.service.ts`, `qcCalcSheetPdf.service.ts`, `shared/types/qcreviewschema.ts`, `compliance/reporting/schema/qcPer.schema.ts`, `fns310Elements.service.ts`, `fns310Elements.routes.ts`
- Supervisor and sampling: `qcSupervisor.routes.ts`, `CaseAccuracySampling.tsx`, `QCCaseReview.tsx`, `FNSErrorReportsManager.tsx`, `fnsErrorReports.routes.ts`
- PQA (agency-side QA): the whole `documents/pqa/` folder (`pqaAuditor`, `pqaAnalytics`, `pqaConfig`, `aordFreeze`, `docReprocessing`, `ebtDormancy`), `pqa.routes.ts`, `pqaAnalytics.routes.ts`, and the dashboard tabs (`PermComplianceTab`, `FFYComplianceCard`, `SupervisorDashboardTab`, `SolutionsHubTab`, `AutoAdjudicationTab`, `CoachingActionDialog`, `TrainingImpactTracing`, `RootCauseSelector`)
- CAP and alerts: `qcCap.routes.ts`, `qcAlert.routes.ts`, `qcAlertDispatcher.service.ts`, `qcRiskGate.routes.ts`, `qcSnapErrorRates.routes.ts`, `qcStatisticalReport.routes.ts`, `seedCorrectiveActionPlans.ts`
- The separate `jawn-quality-control` product has 18 pages (Accuracy Report, CAP, Cross Check, Drift, Fairness, Forecast, Model Governance, Predict Console, Proactive Sweep, QC Rules, Regression Trees, Results, SNAP Error Rates, Policy Review, Statutory Reports, CMS Connections, API Keys, Churn). Its screens are probably what the 127 screenshots show.

## D. Questions for Graham (consolidated)

A1 sampling intent · A2 NSTR approval action location · A3 day-105/110/115 behaviour · A4 negative-case source text · B1 dispute workflow · B2 sample weights · B3 FNS-74A/B spec · C1 second-party review in scope · C2 cited policy assistant in v1.

## E. Honest coverage of the uploads

Read in full: `qcSupervisor_routes`, `correctiveActionPlan_service`, `capOverdueSweep_service`, `qcStatisticalReport_service`, `unifiedRiskEngine_service`, `workforceIntelligence_routes`, `snapIntelligence_routes`, `policyAssistant_service`, `citationRegistry_service`, `snapQcFeatureVector`, `attachment.txt`.
Read in part: `snapErrorPrediction_service` (L1–70, 305–439 and a grep of its structure), plus the first ~45 lines of `caseCrossMatch`, `workRequirement`, `intelligentUpload`, `legalHold`, `seedDeskAidErrorTrends`, `researchPatterns`, `navigator`, `fairnessAnalysis`, `driftDetection`, `noticeVault`, `cmsAggregateReporting`.
Database inventory workbook: column catalog for the QC tables, table statistics, the CAP and QC-threshold rows.
Not yet read: the other ~165 files, including `snapQcTrees`, `seedImproperPaymentRates`, `programImproperPayments` (header only earlier), the notice and plain-language services, the `.tm` model files, `authority.zip` (listed, not read) and the PDFs.
