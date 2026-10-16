# QC SIDECAR: digest of ten Drive documents (as the user defined it)

Method: all ten files were read in full via Drive read_file_content (preflight was saved to disk and read). Quotes are verbatim. Short names used for citations:
BRIEF = qc-sidecar-commercial-brief (Doc 139EMh...), DEVGUIDE = QC_SIDECAR.md (1acnZX...), SETUP = QC_SIDECAR_SETUP.md (1IuafU...), ADR12 = ADR-012 (1enbPq...), F04 = 04-qc-sidecar (1V5oLH...), F03 = 03-qc-sidecar-modular-slice (10gTqe...), PREFLIGHT = qc-ml-preflight-verification (1DRKah...), QCI = qc-intelligence (1UlzMv...), VOL08 = vol-08-qc-compliance, F13 = 13-quality-control (1U35aw...).
Note: the vol-08 ID supplied (1XNaS1CMB6LbD2Ly...) returned "Entity not found". The real ID is 1XNaS1CMB6LbD_2Ly-PFhE9KD5GuN-_O_ADqv-f0z3CU (underscores). That Google Doc was read. A second copy exists as a .md file (1NMo9WHWMuXDXYxp1bmbuFRWaF7t46rnO, 13,012 bytes vs 11,842); it was not read.
No secret values appear in these documents. Env var names only (QC_SESSION_SECRET, QC_ADMIN_PASSWORD_HASH, etc.); placeholders like `<64-char-hex>` are not recorded.

## 0. Headline finding on the Handbook 310 workflow

The ten documents do NOT define an FNS Handbook 310 review-case workflow (stages, reviewer/supervisor roles, deadlines, case states such as assigned/in-review/disposition). Nothing in them gives those. What they do contain about 310:
- the 310 error-element taxonomy (E01-E22, "elements" such as 311 wages, 363 shelter);
- 7 CFR 275 sampling rules in summary (active vs negative universe);
- an outcome-labeling window (30 days);
- the FNS-380-1 submission form as a mapping target;
- a CAP (corrective action plan) trigger.
No QC review-case state machine, deadlines, roles or form flow appear. Do not infer them; the source set would need the Handbook itself or the repo's `qc-per-reconnaissance-report.md` (cited by QCI but not in this set). The only case-state vocabulary found is: per_review_queue outcomes `confirmed_error` / `no_error` (QCI 4.1), and solver verdicts SAT / UNSAT / UNKNOWN.

## 1. What the sidecar IS (definitions in the user's words)

- DEVGUIDE (Scope): "Standalone Quality Control overlay package extracted from the JAWN monorepo. Ships the QC schema surface **and** the JAWN Logic Engine (Z3 SMT solver, glass-box compliance enforcer, risk scoring, FNS-310 deterministic taxonomy, SNAP regression-tree error prediction)." "intentionally decoupled from the case management bounded context, the intake wizard, the routing layer, and the UI. It can ship as an independent deployable."
- F03 s1: "the **full QC capability product slice**." Corrects an earlier version that "conflated the QC sidecar with the policyengine-us parameter sourcing question." F03 s5: "the QC sidecar is one example of the modular slice pattern ... capability is isolated in its own directory with its own API surface, connected to the main engine via well-defined integration points (shared DB, REST, or adapter), gated by an env var, and deployable standalone or co-deployed. The main engine never depends on the slice; the slice optionally depends on the main engine." F03 s2: "the sidecar does not sacrifice any main engine capability. It is strictly additive."
- F04 Overview: "a standalone service that receives case data from external CMS ... platforms or from JAWN itself, normalizes it through adapters, runs ML-based quality control prediction, and writes outcome labels back to the prediction_history table." Gated "behind JAWN_ENABLE_QC_SIDECAR=1 and no longer starts automatically with the main app" (as of June 2, 2026).
- VOL08 s1: "a separate Express application designed to act as a standalone ML prediction and verification service ... allow state agencies to integrate their existing Case Management Systems (CMS) with JAWN's QC verification engine without migrating their entire casework infrastructure."
- F13 9B: "exists because QC review often involves external CMS vendors ... QC auditors need to pull those case records into the JAWN QC workflow without requiring the county to migrate."
- BRIEF Strategic Context: "the QC sidecar as the commercial wedge. The entry motion is low-friction and non-threatening: 'Let us run alongside your existing system and show you where it's making errors - no disruption, no replacement.'" BRIEF Step 5 category: "Automated IV&V for eligibility systems."
- BRIEF API ref: "an API gateway - a pane of glass into the state's caseload through the QC engine, bolted alongside whatever IES they already run."
- ADR12 title: "QC Sidecar White-Label Adapter Architecture"; context: originally "hard-coupled to Maryland SNAP data and JAWN's internal domain services", upgraded (Task #2942) "to a standalone, state-agnostic service."

### What it is NOT (explicit statements)
- BRIEF Step 5: Wrong category "Eligibility system" or "benefits platform"; "The tool that tells you whether your existing system is correct - not the tool that replaces it." Battlecard: "JAWN is not a replacement for your QC process"; "We're not proposing to replace QCATS."
- BRIEF Act 4: "The QC sidecar is a complete, standalone engagement."
- DEVGUIDE "What is NOT in here (by design)": case management data models (cases, clientCases, households, eligibilityDeterminations, benefitsAccessReviews); application services, route handlers, middleware, tests; full tenancy.schema.ts (only tenants table); full enums.ts; any @domain/@shared/@kernel/@app path-alias imports.
- PREFLIGHT SC2: standalone clients get no user management ("The sidecar has no user management") and no reporting UI: "a standalone client must build their own reporting layer."
- QCI 3.3: the SNAP error-prediction layer is "not 'ML'"; "do NOT describe this as 'ML'"; `hasMLPredictiveAnalytics: false` "intentionally absent; this is a deterministic system".
- QCI 3.1 / 6.1: not FK-coupled to JAWN schema; plain integer caseId columns.
- PREFLIGHT R1.3: ML for sample prioritization "does not change the QC review methodology"; ML to trigger a hold is "rights-impacting AI" (OMB M-24-10).
- RRP/DIF (PREFLIGHT C7): IRS systems are "the regulatory environment", not competitors.

## 2. Architecture, deployment modes, constraints

### Modes
| | Co-deployed | Standalone |
|---|---|---|
| Flag | QC_STANDALONE_MODE=false (default) | true |
| DB | Shared JAWN PostgreSQL | Dedicated PostgreSQL |
| Auth | JAWN session cookie (SETUP); "JAWN session cookie or API key" (BRIEF) | "Self-contained bcrypt auth" (SETUP table) / "API key auth (X-Api-Key)" (SETUP limitations) |
| Solver | Full Z3 ("re-exports the parent server's Z3 service", BRIEF) | Deterministic rule engine `qcEvaluator.ts` vs 7 CFR 273.9 income, 273.24 ABAWD/OBBBA, 273.2 verification; "identical SAT/UNSAT/UNKNOWN verdicts and SHA-256 audit hash"; `methodologyNote` states which solver ran (BRIEF) |
| Tenancy | Full multi-tenant + RLS (`SET LOCAL app.tenant_id`) | "Single-tenant ... no RLS policy enforced at the database layer"; isolate at API key/app layer (SETUP) |
| Adapter | jawn_native available | jawn_native "unavailable"; use generic_rest, csv_batch, or POST /api/qc/submit (SETUP) |
| Migrations | Parent pipeline | `npm run db:migrate` in sidecar |
| Pool | Parent's | 20 prod / 10 dev |
- Prereqs (SETUP): Node.js >= 20.0.0; PostgreSQL >= 14. Required env: QC_STANDALONE_MODE, DATABASE_URL, NODE_ENV (+ QC_SESSION_SECRET, QC_ADMIN_EMAIL, QC_ADMIN_PASSWORD_HASH in standalone per DEVGUIDE). Optional: QC_PORT (default 3100), QC_API_KEYS_FILE, QC_API_KEYS, QC_ADMIN_KEY, QC_METERING_FILE (default /var/log/jawn-qc/metering.jsonl), LOG_LEVEL, QC_SLACK_WEBHOOK_URL.
- Health check (SETUP): `GET /api/qc/health` returns `{"status":"ok","service":"jawn-qc-sidecar","version":"1.0.0","capabilities":["SNAP","TANF","MEDICAID"]}`.
- Co-deploy gates: JAWN_ENABLE_QC_SIDECAR=1; ELIGIBILITY_FACADE_WAVE3_ENABLED=true (F03); mounted via `initQcSidecar()` in api/app.ts; "If sidecar fails to load, JAWN remains functional but /api/qc/* routes return 503" (PREFLIGHT SC1). Demo page /demo/qc-sidecar gated by JAWN_DEMO_MODE=true (QCI 5.5).
- Anti-coupling guard `scripts/anti-coupling-guard.sh`: refuses @domain/@shared/@kernel/@app/@server/@config aliases, 3+ leading `../`, and 2+ `../` into server/, client/, shared/, attached_assets/. `src/infrastructure/` excluded: db.ts is "the single controlled crossing-point" (SETUP). ADR12 maintenance note (Task #8656, 2026-06-04): fixed dead standalone branch via conditional top-level `await import()`.
- Build-time extraction (DEVGUIDE, Task #6041/#6296): 12 extracted surface files "generated by npm run build:sidecar" from `scripts/config/sidecar-extraction-manifest.json`; `npm run check:sidecar-drift` CI gate; post-merge step 9 auto-repairs drift. BRIEF: "Always-current by construction ... enforced mechanically, not by process."
- Case-management FKs stripped to plain integer/varchar columns (DEVGUIDE table: per_review_queue, per_caseworker_nudges, bar_reviews, qc_reviews, review_samples, perm_sample_cases, meqc_reviews, tanf_tdp_submissions, case_assertions, solver_runs, neuro_symbolic_audit_logs, income_records, notice_logs, transaction_logs). tenant_id and jurisdiction_id keep FKs to local tenants/jurisdictions.
- Isolation (F04): own migrations/schema, own port ("default QC_PORT=3002" in F04), shares only PostgreSQL with main app.
- Frontend: "own SPA served by main JAWN at /qc-sidecar" (PREFLIGHT SC1); Proof Explorer UI `qc-sidecar/client/src/pages/proof/NSEProofExplorer.tsx` (F03).
- Standalone docs claims: iAPD note "75% FFP available under 42 CFR s433.112 for E&E System Components" (QCI 3.2, 5.6).

### Adapters (ADR-012)
- Interface `QcCmsAdapter`: ADR12 lists fetchCase, fetchHousehold, fetchIncomeRecords, fetchBenefitIssuances, fetchWorkerRecord, testConnection ("Interface segregation over inheritance"). QCI lists fetchCase, fetchCaseHistory, fetchHouseholdMembers, fetchIncomeRecords, fetchBenefitIssuances, fetchWorkerRecord, getConnectionStatus.
- Implementations: JawnNativeAdapter (shared Postgres; "soft coupling at the data layer ... unacceptable for airgapped"), GenericRestAdapter (base_url, auth_type bearer/basic/none, field_mapping_json), CsvBatchAdapter (column_mapping_json, default_program_code e.g. SNAP, TANF).
- Registry: "IoC adapter registry", lazy instantiation keyed by tenant_id + adapter_type; `detectAdapter(tenantId)`; per-tenant config in `qc_cms_connections`. Common contract `NormalizedCase` with `*Cents` integer fields (ADR-006). Engine, risk scorer and FNS-310 policy rules "operate exclusively on NormalizedCase".
- ADR12 negative: misconfigured mappings "silently produce zero-value income/benefit fields"; validate via `/api/admin/cms-connections/:id/test`.
- Other services (F04/F13): ingestion.service, normalization.service, validation.service ("Field mapping + payload validation before prediction"), qcOutcomeLabeler.service, qcAlertDispatcher.service, jawnDataBridge.service (attaches `linkedTrainingModuleId` to high-risk queue items).

### Inputs / outputs / APIs
- Inputs: single case or batch (<= 1,000) via POST /api/qc/submit; batch ingest POST /api/ingestion/batch; REST pull; CSV upload; shared DB read. BRIEF pilot data ask: "3 months of anonymized SNAP case data (masked SSNs, retained case attributes)".
- Agency endpoints (per-agency API key; BRIEF): GET /api/qc/health (no auth); POST /api/qc/submit; GET /api/qc/results/:submissionId ("proof trace, flags, risk scores, and audit hash"); GET /api/qc/usage (platform admin key).
- Dashboard endpoints (co-deployed JAWN session): GET /per/dashboard ("QC status: cases scanned this period, error rate trend, LDSS office breakdown"); GET /per/nudges/high-priority (ABAWD time-limit, income discrepancy, duplicate SSN, OBBBA cohort); POST /risk/assess ("returns which JAWN modules apply for SNAP / TANF / MEDICAID / VITA"). QCI also lists POST /per-auditor/scan; both require `qc_reviewer` role.
- Admin (DEVGUIDE): /api/admin/rule-sets (GET/POST; /:id/verify; /:id/activate PATCH), /api/admin/cms-connections (GET/POST/PUT/DELETE).
- Outputs: SAT/UNSAT/UNKNOWN + proof trace/UNSAT core, SHA-256 audit hash, risk scores, flags, predictions; solver runs persisted in `solver_runs` ("db.insert(solverRuns)"); `neuro_symbolic_audit_logs`; metering JSONL; Slack alerts; accuracy report (qc.routes.ts accuracy-report).
- New tables (DEVGUIDE, Task #2942): qc_policy_parameters, qc_cms_connections, qc_ldss_offices (12 MD seeded). F04 also: qc_case_batches, qc_batch_records; migrations 0000_qc_cms_connections.sql, 0001_qc_tenant_api_keys.sql.

## 3. Users and buyers
BRIEF Part 1:
- Persona A, State QC Director / Deputy Commissioner (primary): JTBD "Keep the state out of FNS sanction territory ... 'stay below the payment error rate threshold and document that we did.'" Cannot approve procurement alone but "can pilot a read-only analytical tool against masked data without full procurement." Sentence that moves them: "Right now you're sampling 5% of your cases. JAWN scans 100% of them and produces a formal proof for each one."
- Persona B, State CIO/IT Director (technical buyer): fears black-box ML, FTI mishandling (IRS Pub 1075), lock-in. Message: "Unlike ML systems that give you a score, Z3 gives you a proof."
- Persona C, Commissioner (economic buyer): "Being able to say: 'We implemented OBBBA correctly...'"
- Operators in the product: caseworkers (nudge queue), QC reviewers (`qc_reviewer` role), supervisors (supervisor review queue, "QC Risk Holds" tab; QCI 6.7), platform admin (usage endpoint), tenant/agency API-key holders, VITA site coordinators/quality reviewers (PREFLIGHT C6/R6).
- Best-fit customer (BRIEF Step 4): >100,000 SNAP households; PER 4-6%; OBBBA implemented within 12 months; FNS finding/near-miss in last 24 months; existing Deloitte or manual QC. "Not a fit": FedRAMP-required states, just-completed IES procurement, no FNS finding.
- BRIEF caveat repeated: "JAWN has no real customers." Demo figures are synthetic.

## 4. Predictive analytics / machine learning

### 4.1 What is claimed (F03, DEVGUIDE)
- F03 s3: "regression tree methodology derived from: FNS Handbook 310 (QC methodology); State-specific QC research: Maryland, Missouri, Maine." Outputs per case: `predictedErrorAmountCents`, `errorRiskBand` (low/medium/high), `compositeProbability` (0-1), `topPredictors`, `fnsElementAttribution` (e.g. '311' wages, '363' shelter). "15+ prediction factors": caseworker error rates (individual and state-level), geographic risk (state QC rate history), income volatility, household instability, address churn, FNS 310 element codes.
- Closed loop (F03 s3, diagram): main app evaluates case -> prediction stored in `prediction_history` -> QC reviewer completes actual review -> `qcOutcomeLabeler.service.ts` labels it -> `qcWeightCalibration.service.ts` retrains weights -> `snapErrorPrediction.service.ts` uses updated weights. "This loop runs without touching the main eligibility engine path."
- Programs with prediction services in the sidecar surface (DEVGUIDE): SNAP, Medicaid, TANF (snapErrorPrediction, medicaidErrorPrediction, tanfErrorPrediction), plus featureEngineering, qcAccuracyReport, qcModelConfig, jawnDataBridge services. F13/VOL08: 11 per-program services extending `QcPredictionBase` (SNAP, TANF, Medicaid, SSI, WIC, Section 8, EITC, Summer EBT, VITA, LIHEAP, CCDF), each with a "Primary Error Pattern Watched" (e.g., SNAP "Income calculation errors", TANF "Needs standard calculation errors", Medicaid "MAGI calculation errors", EITC "Qualifying child errors"). Additional: churnPrediction/churnRetraining, forecasting, driftDetection (monitors degradation over time, registry `monitoredModels.config.ts`), fairnessAnalysis, mlPipeline, historicalCaseIngestion, outcomeLabeler, phlCityErrorPrediction.

### 4.2 Design details (QCI s4, source adaptive-predictive-qc-analytics-engine.md)
- Labels: when review queue marks a case `confirmed_error` or `no_error`, outcome written to `prediction_history`; retraining triggers "when any program model accumulates enough new labeled outcomes (threshold in program_parameters)". Labeling window (VOL08, ADR-014): default 30 days ("widened from 8 days"), config `qc.labeling_window_days` in qc_policy_parameters, rationale "contested errors, fair hearings".
- Targets: per-case error probability/amount; per-element attribution e.g. `{ code: 'E12', probability: 0.71, description: 'Earned income variance >10% from prior cert' }`.
- Program weights: TANF from ACF TANF data reports (ACF-199-aligned: work participation, time limits); Medicaid T-MSIS-aligned (MAGI, redetermination cycle, ex-parte), initial weights from CMS PERM report.
- Z3 gate: "Configurable composite error probability threshold (default 0.80, stored in program_parameters)". Above it Z3 re-runs with predicted error condition asserted; UNSAT confirms -> `z3_confirmation = true`.
- Thresholds DB-configurable (risk cutoffs, retraining trigger counts, feature weights, Z3 confidence floor).
- SNAP LAM feature vector (QCI 4.3, main-app `snapErrorPrediction.service.ts`, 1,660 lines): caseworker error history (High; rolling 90-day), geographic risk band (Medium; FNS MD SNAP QC FY2019-2023 + USDA ERS Food Environment Atlas), income volatility (High), household instability/address churn, procedural drift (APT violation history), seasonal COLA (Low), FNS 310 element amplifiers (per E-code weights). "All numeric constants DB-configurable per jurisdiction via programRules table."
- ABAWD features (QCI 4.4): abawdSubject, abawdComplianceStatus (compliant/at_risk/non_compliant/exempt/pending_verification), monthsUsedIn36MonthPeriod (0-3), exemptionType, exemptionExpiresWithin30Days, sanctionLevel. Thresholds: non_compliant -> probability >= 0.90; at_risk with 3 months used -> >= 0.75; exempt -> no elevated score.
- Conformal prediction (VOL08, ADR-015): Inductive Conformal Predictor gating HITL review. Passes only if set = {VERIFIED}; fails (HITL) if {VERIFIED, NOT_VERIFIED}, only NOT_VERIFIED, or empty. Coverage via `RPA_CONFORMAL_ALPHA_*` in `fns_state_options`, >= 1-alpha ("99% for identity, 95% for income"). (Appears to belong to the RPA/document-verification path; not tied explicitly to SNAP error prediction.)
- Alternative layered description (QCI 3.3, "accurate technical description - not 'ML'"): Layer 1 DB-backed deterministic risk scoring (`calculateCaseRisk()` in riskLogic.service.ts); Layer 2 deterministic FNS-310 flag detection (`detectFNS310RiskFlags()`); Layer 3 "Static regression tree dollar-impact proxy": "2-level, 4-leaf decision tree; leaf values ($111, $50, $71, $2.30) derived from Maryland QC regression trees FY2017-2023; confidence: 0.85 is hardcoded prior, not empirically computed."
- Reference trees (QCI 2.4): Giannella per-state CART trees FY2017-2023 (DC, MD, PA, NM, VA; root splits e.g. MD ratio ~0.42, PA $80/member; national fallback mean error $19); "not yet wired" (OPEN gap).
- Error mix by element (QCI 2.2, national, "State-level ... not publicly available"): Earned Income E12 23%; Shelter E18 18%; Unearned 16%; Household composition E01 12%; Resources E07-E09 7%; Standard deduction E17 6%.
- Jurisdiction risk profiles: riskProfiles.ts MD, AZ, UT, NC, CA, TX, FEDERAL_DEFAULT; IN, MI, PA, PHL, VA, DC, NM listed as missing then CLOSED by Task #2945; feature engineering jurisdiction-aware (MD=200% FPL BBCE, PA=160%, PA CHIP=324%).
- VITA/EITC (PREFLIGHT R6): eitcErrorPrediction embeds 33.5% FY2023 improper-payment base prior; V01-V05 weights V02 0.25, V03 0.22, V01 0.20; qcEvaluator rules EITC-X04-001 (Form 8867 absent = critical, IRC 6695(g), $600) and VITA-V05-001 (PTIN absent).
- FNS-310 taxonomy in system (QCI 1.7): E01-E22 (E01 household composition; E02 earned income; E03 work registration / E03B ABAWD time limits, elements 220-224; E08 vehicle resources; E09 transfer of resources; E10 categorical eligibility/BBCE narrowing; E11 gross income; E15 net income; E16 earned income deduction; E17 standard deduction; E18 shelter documentation; E19 SUA; E20 medical; E21 dependent care), Element 229 BBCE-narrowing; TANF T01-T07; Medicaid M01-M06 (42 CFR 431 Subpart Q); VITA V01-V05. "E22: Additional elements" is all the source says.

### 4.3 Evaluation, validation, fairness
- QCI 4.3: "No AUC-ROC, precision, recall, or calibration report exists for any rights-impacting model. The 0.85 confidence figure is a calibrated prior from welfare literature, not measured on holdout data." QCI 6.6 OPEN: no SNAP empirical validation; TANF/Medicaid "not validated on JAWN deployment data"; "shap-attribution: heuristic topPredictors array, not true SHAP"; stub fields `benefitVariancePct` = 0, `daysToCertExpiry` null, `incomeFplRatio` simplified (no AK/HI).
- Outcome-based accuracy: `qcAccuracyReport.service` compares predicted vs actual review findings (F03 s4); 97.7% accuracy benchmark "against California administrative hearing outcomes (University of Maryland thesis, 2025)" is for the Z3 engine (QCI 1.6), not the predictors.
- Calibration test suite (QCI 3.6): qcShadowModeRunner.test.ts, 25 tests, 8 programs (WIC, SSI, LIHEAP, CCDF, SECTION8, EITC, CTC, TAX_CREDITS), "WIC composite threshold: 0.62", `SHADOW_MODE_CALIBRATED_THRESHOLDS` = "research-prior thresholds".
- Drift: driftDetection.service (F13); `qcDriftOutcomeChecks`, `snapDriftOutcomeChecks`, `aiFairnessReports` tables (PREFLIGHT R3.2).
- Fairness (PREFLIGHT R5): `ai_fairness_reports` table (strata, parityMetrics, statisticalTests, overallRiskLevel) "exists and has the right structure"; population "depends on the churn/fairness monitoring job being wired in". "SHAP attribution (Task #9006) is a necessary but insufficient condition for s1557 compliance"; blocking for Medicaid production. NIST AI RMF mapping (GOVERN 1.2, MAP 2.1, MEASURE 2.5, MANAGE 4.1). OMB M-24-10: ML hold = rights-impacting AI; needs notice, human consideration (supervisor queue UI, task #9010 "compliance dependency"), fallback, monitoring. Adverse-action notice (7 CFR 273.13(a)(1), 273.15) must be wired before any production hold. Privacy Act SORN review flagged for `prediction_history`; FCRA analysis: scores "NOT consumer reports" unless shared with third parties.
- Known data hazards: Dual outcome labeler (F04, F13, VOL08): main-app labeler "online", sidecar labeler "offline/batch", both write `prediction_history`; duplicate labels "corrupt the training signal". Recommended: "Write-once guard ... or event sourcing". `riskScore_norm` stubbed to 0 (F04, F03 GAP-ML-101). Gap 2 Stage 5/6 income-threshold divergence could mis-calibrate predicted amounts (F03 s4).

## 5. Formal-verification side (Z3 / Glass Box) as defined
- BRIEF: Z3 ABox (case facts) / TBox (rules from statute) / solver result; "UNSAT means the facts don't satisfy the constraints. This isn't a confidence score." Glass Box: "every determination is required to have a traceable statutory citation ... GlassBoxViolationError thrown when citation is absent" (glassBoxEnforcer.service.ts). Circuit breaker in z3SolverService.
- F03 s6 gaps: violation trace stubbed (HIGH, APA compliance); UNSAT core via serial re-testing vs native `solver.unsatCore()` (Gap A); Proof Explorer not in main portal.
- VOL08 audit: append-only ledger (audit_logs, transaction_logs, hybrid_gateway_audit_logs, neuro_symbolic_audit_logs) with immutability triggers; `entry_hash` HMAC-SHA256; `due_process_trace`; `dataSource` 'database' vs 'emergency_fallback'; `trace_id` UUID linking audit, Z3 runs, determinations; PII 3-tier encryption cascade, AES-256-GCM companion columns; NIST 800-53 AU/AC/SC mapping; OSCAL export; WCAG 2.1 AA via axe-core.

## 6. Handbook 310 / federal QC items actually present
- Governing: 7 CFR Part 275 (275.3 universe/sampling, 275.11 sampling methodology/negative universe, 275.12 review procedures, 275.21 payment accuracy measurement, 275.22 audit trail/reviewable record, 275.23 liability, 275.16 CAP per VOL08). FY25 Handbook 310 (Federal Register 2025-01-03, 2024-30578): "E01-E22 is the current element set" (PREFLIGHT R1.2).
- Sampling: "active (cases currently receiving benefits) and negative (denied/closed cases)"; "Standard sample: approximately 5% of cases" (QCI 1.6); BRIEF: "Manual QC samples 1,200+ cases annually (required minimum)". Pre-issuance flag "does NOT satisfy the s275.11(b) negative-universe sampling requirement" (PREFLIGHT R1.1).
- Forms/reports named: FNS-380-1 (XML submission; category map exists, "no XML serializer"), FNS-388 (state activity report; VOL08), FNS-810 (PREFLIGHT 9007), FNS-74 / FNS-42 SORN (PREFLIGHT R4.2), FNS portal Reports #4/#7/#9 (parsers OPEN), CAPER/APT reporting. PREFLIGHT: "As of June 1, 2026, FNS is officially renamed the Food and Nutrition Administration (FNA)."
- CAP: VOL08 "required by 7 CFR s275.16 for states with SNAP payment error rates >= 6%"; `quality-control/cap/correctiveActionPlan.service.ts` "auto-flags new CAP records if the rolling 6-month error rate exceeds the threshold".
- Open federal-process gaps (QCI 6.5): no FNS-380 XML serializer, no dual-universe sampling split, no OBBBA 6/8/10% tier escalation logic in PER calculator, AORD freeze standard, 91-day EBT dormancy, FY-to-date PER accumulation. perAuditorService: "$58 threshold, Comp I/II logic".
- Thresholds in the product: three-tier SNAP PER alerting (SETUP/ADR12): Green <= 3.0% Info; Amber 3.1-5.0% Warning; Red > 5.0% "Critical - FNS liability risk". MEQC (QCI 1.4, OBBBA s4002): <2.5% safe harbor; 2.5% warning; 3.0% liability (25% of improper payments above); 4.5% escalation.

## 7. Pricing, go-to-market, positioning
- No price list appears in any of the ten files. Only: metering for "tenant billing" (`src/metering/meter.ts`, F04), per-tenant volume at GET /api/qc/usage, metering file; QCI source list names `l1-qc-sidecar-commercial-packaging.md` ("Commercial SaaS packaging; API key auth; usage metering") but it is not in this set.
- Offer: "90-day read-only pilot ... structure it as a consulting engagement"; needs IT data-extract scoping, CIO data-handling approval, "two weeks of their [QC director's] team's time". Alternative framing: "We'll run JAWN against three months of your anonymized case data at no cost."
- WSJF (QCI 5.1): Option 1 Consulting credential 25 (Do First); Option 2 QC SaaS pilot 6.25; Option 3 Full platform 1.8. Land-and-expand: QC audit -> primary system.
- Positioning (BRIEF Part 3): alternatives (manual 5% review, Deloitte QCATS, spreadsheet audits, IBM/Tyler embedded modules); category "Automated IV&V for eligibility systems"; "This category has no incumbents."
- ROI anchor (BRIEF): "200K households x $200/month x 12 x 1% x 15% share factor" = ~$3.6M per point per year.
- Funding angle: iAPD 75% FFP (42 CFR 433.112) (QCI 3.2/5.6).
- Battlecards vs manual QC, Deloitte QCATS, IES-embedded modules (IBM, Tyler, Conduent); PREFLIGHT adds Gainwell HMS SNAP Integrity (Dec 2025) "closest competitive threat", Merative Curam, Tyler, Conduent; tax layer H&R Block, Intuit, TaxSlayer. Refined claim: "No publicly documented IES, VITA, or commercial tax software product ships pre-issuance bidirectional QC gating, SHAP attribution for caseworkers, or formal SMT verification ... as of June 2026."
- Demo (BRIEF Part 5): 90 min; Act 1 (0-15) error found on 51-year-old ABAWD case; Act 2 (15-45) Z3 proof; Act 3 (45-75) dashboard; Act 4 (75-90) "What if JAWN was your primary system"; Close: pilot offer. QCI summarizes as 15/30/30/15 minutes (differs from BRIEF's 15/30/30/15 = same; BRIEF Act 3 is 45-75).
- Dashboard demo values (BRIEF): 14,872 cases scanned, 412 errors prevented, $183,440, error rate 3.82% (4.8% month 1), target 6.0%; BRIEF labels them synthetic ("all synthetic data").

## 8. Contradictions between documents
1. Alert thresholds: SETUP and ADR12 say green <=3.0 / amber 3.1-5.0 / red >5.0. QCI 3.4 says `hasThreeTierFederalThresholdAlerting` "SNAP PER: 5.5%/6.0%/7.5%". BRIEF uses a 6.0% target.
2. ML vs not-ML: F03 ("Functional", retraining/calibration loop), F04, VOL08 ("11 Per-Program ML Prediction Models", "standalone ML prediction") vs QCI 3.3/7.6 ("static 2-level, 4-leaf", "do NOT describe this as 'ML'", `hasMLPredictiveAnalytics: false`). F03 says "regression tree, 15+ factors"; QCI says the live SNAP layer is a 4-leaf tree and LAM has "20+ factors". QCI also describes a self-improving retraining design (4.1) that conflicts with its own "hardcoded prior".
3. ABAWD age ceiling: BRIEF "expanded ABAWD work requirements to age 54" and "age 18-54 per OBBBA". QCI 1.5 and PREFLIGHT R2.1: P.L. 119-21 s10102 raises it to 64 (QCI: prior FRA ceiling 49->54); QCI 7.3 records qcEvaluator.ts had 54 as a defect (status UNKNOWN, 6.4). QCI 5.3 also cites "55-64-year-olds" misclassified, itself citing the brief.
4. State PER figures: BRIEF table PA 12.40%, VA 11.41%; QCI 2.1/7.1-7.2 says correct figures are PA 10.76%, VA 11.50%. BRIEF's cost-share dollars for PA/VA are therefore built on superseded rates.
5. H.R.1 cost-share vs Murkowski carve-out: BRIEF applies 15% tier to NM (14.61%) and DC (17.38%) with $82M and $30M exposure. QCI 1.2/2.1 says states with PER >= 13.33% are exempt from FY2028 cost-sharing (AK, GA confirmed; NM, DC listed as carved out). Same data, opposite exposure conclusions.
6. OBBBA section numbering and content: QCI 1.2 puts PER tiers in s10105; PREFLIGHT puts PER >= 6% consequences/CAP in s10104; VOL08 attributes CAP to 7 CFR 275.16; BRIEF relies on 7 CFR 275.23 105% formula plus H.R.1 cost-share. PREFLIGHT says "No new QC-specific reporting requirements" found. Admin share: QCI "50% -> 25%" federal; PREFLIGHT "maximum state cost-share rises to 75%" (consistent arithmetic, different phrasing).
7. Element taxonomy and coverage: QCI says E08-E22 detection blocks all closed in Task #2945 (E08 vehicle resources, E09 transfer of resources, E10 categorical eligibility). PREFLIGHT (one day later) says the sidecar `featureEngineering.stub.ts` still lacks E08, E09, E10, E15, E16, E17, E22 and labels them "E08 categorical eligibility errors, E09 allotment errors, E10 net income computation errors", different meanings. DEVGUIDE lists `featureEngineering.service.ts` as an extracted real service and says the stub was replaced.
8. Stub status: F03 (Jun 3) violation trace "Stubbed"; QCI says violationTrace.stub replaced (CLOSED, Task #2945); DEVGUIDE lists violationTrace stub replaced by DB-backed hydration from solver_runs. F03 also says feature engineering "stub exists for sidecar-only mode"; F04 says z3FallbackUsed not implemented.
9. Port: SETUP default QC_PORT 3100; F04 "default QC_PORT=3002".
10. Auth model in standalone: SETUP/ADR12/QCI: bcrypt session auth + first-boot admin; also API keys. F13/VOL08: API key (not JWT). PREFLIGHT SC2: "The sidecar has no user management." BRIEF: co-deployed = "session cookie or API key".
11. jawn_native availability: F03 lists jawn_native among Standalone-mode adapters; SETUP says "jawn_native adapter is unavailable" standalone; ADR12 says co-deploy only.
12. Standalone solver vs pitch: BRIEF's headline is Z3 formal proof, yet airgapped/standalone uses deterministic `qcEvaluator.ts` (BRIEF's own table); F03 agrees; VOL08 says sidecar "ships with the JAWN Logic Engine (Z3)". The "formal proof for every case at 100% coverage" claim holds only co-deployed.
13. Adapter file/interface names: `registry.ts` (ADR12, DEVGUIDE, BRIEF) vs `adapterRegistry.ts` (F04, F13, VOL08); different method lists (see 2).
14. Tech stack: F04 title "Python FastAPI Quality Control Service" vs body (TypeScript/Express, tsx, Drizzle). VOL08/F13 say "separate Express application".
15. Capabilities: /health returns SNAP, TANF, MEDICAID (SETUP); BRIEF/QCI also claim VITA; F13 lists 11 programs.
16. Rule-store table: DEVGUIDE `qc_policy_parameters` = "policy constants" and admin "rule-sets" = policy parameters; QCI 7.4 says no `qc_z3_rule_sets` and admin endpoints write to `formalRules`; QCI 3.4 says rule sets are "DB-managed Z3".
17. LDSS offices: DEVGUIDE 12 MD seeded; QCI 24 MD offices (replacing hardcoded 8).
18. Sample size: BRIEF "5%" and "1,200+ cases annually (required minimum)"; QCI "approximately 5%". These are different regimes presented as one.
19. "No incumbents": BRIEF "This category has no incumbents"; PREFLIGHT: Gainwell HMS SNAP Integrity shipping predictive analytics.
20. Dashboard data: BRIEF cites hardcoded demo values from api.ts as "directly verified" codebase evidence; QCI says 13 mock dashboard endpoints were wired to real DB data (CLOSED).
21. Dual labeler: F03 lists outcome labeling as "Functional (closed loop)" while F04/F13/VOL08 call the dual labeler "highest operational risk" with no write-once guard documented.
22. Auth "FNS 310-compliant": BRIEF calls audit trail "FNS 310-compliant by design"; no document shows what 310 requires of an audit trail (310 content is element taxonomy only).
23. Last-reviewed/date drift: BRIEF dated 2026-05-25 (frontmatter last_reviewed 2026-06-12) describes API "as of May 2026" while ADR12 says Task #8656 changes 2026-06-04; F04 says gating added June 2.

## 9. Open items for follow-up
- Handbook 310 review workflow, roles, deadlines, case states are absent; needs the Handbook or `qc-per-reconnaissance-report.md`.
- Pricing absent; see `l1-qc-sidecar-commercial-packaging.md` (referenced, not read).
- vol-08 duplicate .md copy (1NMo9WHW...) unread.
- PREFLIGHT lines 400-500 (H&R Block, Jackson Hewitt, VITA software competitor detail) were skimmed only; not core to sidecar definition.
