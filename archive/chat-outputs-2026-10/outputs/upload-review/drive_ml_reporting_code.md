# Drive code digest: QC review, ML prediction, FNS reporting outputs

Source: Google Drive code files read in full via the Drive connector (read_file_content; two files decoded from download_file_content). No secrets were present in any file; none are recorded here. Line citations are to the Drive copies.

## 0. Coverage and gaps (read first)

| Requested file | Status |
|---|---|
| riskScorer.service.ts (1HjTQ0kmXR..., jawn_qc port) | Read in full |
| riskScorer.service.ts (1r7ToidUCJ..., main-app version) | Read in full |
| snapErrorPrediction.service.ts | Read in full (2,045 lines, via saved tool output) |
| fnsReporting.repository.ts | Read in full |
| caperAptReporting.service.ts | Read in full |
| fns380XmlService.ts | Read in full |
| fnsErrorReports.routes.ts | Read in full |
| fns310Elements.routes.ts | Read in full (routes only; the service file it imports was NOT supplied) |
| fns310.ts (client type) | Read in full |
| fnsEtQcGrouping.ts | Read in full (id found by title search: 1J6e3aa8wefRwWbDygRbtgNqLW318fJKk) |
| fnsEtActivityCodes.ts | Read in full (id 14ds5PHv..., base64 download; 7 codes) |
| fnsElementLookup.ts | Read in full |
| capabilities.manifest.ts | Read in full |
| types.ts (QC wizard) | Read in full |
| FNSErrorReportsManager.tsx | Read in full (download, 63 KB; analyzed for UI/API/report-type behavior) |
| qcPer.schema.ts id 1U_5KsXG... | "Entity not found" |
| qcPer.schema.ts id 1U_YGegK... | Read in full |

**Key finding: qcReviewStatusEnum and the QC review tables are NOT in the Drive qcPer.schema.ts.** That file defines only three tables: `per_review_queue`, `fns_310_error_elements`, `qc_state_risk_coefficients`. There is no `qcReviewStatusEnum`, no `qc_reviews`, `qc_income_entries` or `qc_data_questions` definition anywhere in the supplied files. Those tables are imported by fns380XmlService.ts from `../../shared/schema`, which was not supplied. Their fields below are reconstructed from how fns380XmlService reads them, so they are inferred, not authoritative. Status values for the review workflow must be taken from the main schema file once located.

## A. Review-case state machine, statuses, enums, tables

### A1. Status vocabularies actually present in code

| Entity | Field | Values seen | Where | Notes |
|---|---|---|---|---|
| `per_review_queue` | `status` varchar(32) | default `'pending'`; no enum or other values in supplied files | qcPer.schema.ts | Free-text varchar, no DB enum or check |
| `per_review_queue` | `priority` varchar(16) | default `'medium'` | qcPer.schema.ts | Other values not defined |
| APT sample record (in-memory type `APTRecord`) | `reviewStatus` | `pending`, `in_progress`, `completed`, `dropped` | caperAptReporting.service.ts | TS union; not persisted by this service |
| APT record | `selectionMethod` | `random`, `stratified`, `targeted` | same | Only `stratified` is ever produced |
| APT record | `errorType` | `overpayment`, `underpayment`, `none` | same | `completeReview` accepts only the first two |
| `benefitsAccessReviews` (table, defined elsewhere) | `status` | `pending`, `completed` referenced | caperAptReporting supervisor service | Real table behind "supervisor pending QC reviews" |
| Supervisor decision | `decision` | `approve`, `dispute`, `escalate` | `processQCFinding` | See stub note below |
| FNS-380 finding | `findingType` | `overissuance`, `underissuance`, `no_error`, `not_participating`, empty | fns380XmlService ALLOWED_FINDING_TYPES | XML validator allow-list (cites FNS HB 310 §11) |
| FNS-380 report | `ReportType` | `QC_ACTIVE`, `QC_NEGATIVE` | fns380XmlService | Only `QC_ACTIVE` is ever emitted |
| `fns_error_reports` | `corrective_action_status` | `pending`, `in_progress`, `completed` | repository summary SQL; UI select | Default `pending` |
| `fns_error_reports` | `report_type` | `PER`, `CAPER`, `FNS-380-1-XML`, plus tokens `FNS_REPORT_4/7/9`, `STATE_AGENCY_ERROR`, `AGENCY_QC_REVIEW`, `ERROR_ELEMENT_DIST` | routes/UI | UI offers only PER and CAPER; XML rows are inserted by submit-xml |
| CAP (corrective action plan) | lifecycle | draft, status update, close, withdraw, delete (draft only) | capabilities.manifest.ts | Statuses not enumerated in supplied files; routes only |
| AA categories | n/a | `AA-Income`, `AA-Shelter`, `AA-HouseholdComposition`, `AA-UnearnedIncome`, `AA-Resources`, `AA-Deductions`, `AA-WorkRequirement`, `AA-Procedural` | riskScorer | Input categories to pre-determination scorer |
| QC error categories | n/a | `wages_salaries`, `shelter_deduction`, `household_composition`, `abawd_timelimits`, `medical_deduction` | caperAptReporting | TS union `QcErrorCategory` |

### A2. Implied review workflow (reconstructed, not coded as a single state machine)

No file implements a formal transition table. The pieces imply this flow:

1. Selection: `aptReviewService.selectAPTSample` (monthly, stratified by `cases.tenantId` as a county proxy) or `runWeeklyBlindReviewSelection` (2 cases per eligibility worker, workers with at least 5 determinations that week). Records start `pending`.
2. Review wizard (UI, types.ts), 7 steps: 1 Case Overview and NSTR (FNS 310 Ch 5); 2 Non-Financial Elements (Ch 8); 3 Data Questions (Ch 7); 4 Income and Employment (Ch 9, 7 CFR 273.9); 5 Deductions and Net Income (Ch 9, 273.9(d)); 6 Benefit Calculation (Ch 10, 273.10); 7 Error Determination (Ch 11-12, completes the FNS-380 face sheet). View mode `modern` or `classic`, kept in localStorage `qc_view_mode` or URL `qcView`.
3. `completeReview`: maps categories to E-codes, calls Z3 verification (`eligibilityEngineFacade.verifyExplanation`, hard-coded to state `'MD'` and program `'SNAP'`), sets `reviewStatus='completed'`, `z3Verified`, `z3TraceId`. Nothing is persisted by this method; it returns the record.
4. Supervisor: `getPendingForSupervisor` reads `benefitsAccessReviews` where `status='pending'`; `processQCFinding` returns canned text (approve: "Finding confirmed and recorded"; dispute: "Returned to QC reviewer for reconciliation"; escalate: "Routed to State QC Director for final determination").
5. Reporting: FNS-380-1 XML generated per sample month from `qc_reviews`; optionally "submitted" (a row in `fns_error_reports`, no actual transmission).
6. Rolling: `per_review_queue` holds PER-risk cases with statutory and FNS 310 deadlines, correction fields and `counts_as_qc_error`.

APT review window constant: `reviewPeriodDays: 115` (comment cites FNS 310 Section 190).

### A3. Tables defined in the supplied schema (qcPer.schema.ts, exact)

**per_review_queue**: id serial PK; case_id int NOT NULL; household_id int; determination_id int; risk_score int NOT NULL default 0; predicted_error_type varchar(64) NOT NULL; error_category varchar(32) NOT NULL; statutory_deadline ts NOT NULL; fns_310_deadline ts NOT NULL; cfr_citation varchar(128); discovery_date ts default now; priority varchar(16) default 'medium'; status varchar(32) default 'pending'; assigned_to varchar(255); review_notes text; correction_action text; corrected_at ts; corrected_by varchar(255); original_benefit_amount int; corrected_benefit_amount int; error_amount int; root_cause varchar(128); metadata jsonb; counts_as_qc_error bool default false; tenant_id varchar(10); jurisdiction_id varchar(10); created_at/updated_at. Indexes on case_id, status, priority, statutory_deadline, assigned_to.

**fns_310_error_elements** (universal, no tenant/RLS): id varchar(64) PK gen_random_uuid; element_code varchar(10); element_group varchar(100); element_name varchar(255); description; cfr_reference; cfr_title; error_type; nature_code, cause_code, discovery_code, verified_code (varchar 10); variance_threshold int default **5800** (cents, i.e. $58); is_reportable default true; affects_overissuance / affects_underissuance default false; requires_z3_verification default true; risk_weight int default 10; common_root_causes, corrective_action_templates, training_modules jsonb default []; fiscal_year int NOT NULL; is_active default true. Index on (element_code, fiscal_year).

**qc_state_risk_coefficients**: id; jurisdiction_code varchar(2); element_code varchar(10); aa_category varchar(64); program_code varchar(20) default 'SNAP'; fiscal_year; multiplier real default 1.0; rationale; calibration_source varchar(100) default `'FNS_310_QC_PRIMER'`; state_error_rate_basis real; effective_date date NOT NULL; expiration_date; last_calibrated_at; calibrated_by_user_id; is_active. Unique (jurisdiction_code, element_code, program_code, fiscal_year). Comment: "PTIG pre-determination risk gate".

### A4. Inferred qc_reviews / qc_income_entries / qc_data_questions (from fns380XmlService; schema file not supplied)

| Table | Fields read |
|---|---|
| qc_reviews | id, reviewNumber, sampleMonth (MM/YYYY string), tenantId, caseId (number), hohName, householdSize, snapResult, findingType, errorAmount, agencyAllotment, correctAllotment, varianceAmount, agencyGrossIncome, correctedGrossIncome, agencyNetIncome, correctedNetIncome, isPaymentError, contactEmail, sectionECaseNarrative, sectionFWorksheetNarrative (the last three added per "FR Notice fr-051826, May 18 2026") |
| qc_income_entries | qcReviewId, elementCode, elementDescription, incomeCategory, natureCode, localAgencyAmount, correctedAmount, isDiscrepant |
| qc_data_questions | qcReviewId, questionCode, questionText, localAgencyResponse, correctedResponse, isCorrect (nullable) |

No review-status column is read from `qc_reviews`; XML generation does not filter by status, so draft or incomplete reviews in the month would be emitted.

## B. ML / prediction code

### B1. Architecture (snapErrorPrediction.service.ts)

Two-stage SNAP payment-error predictor, version strings `snap_error_v1_base` (LAM only) and `snap_error_v2_per_state_trees` (tree seeded).

- Stage 1, base layer. For 53 "covered" jurisdictions (5 PTIG pilot: DC, MD, PA, NM, VA; plus all other states, GU, VI), `buildSnapQcFeatureVector` then `traverseSnapQcTree` (modules not supplied) return `meanErrorDollars`, `leafN`, `leafPath`. The leaf mean seeds `predictedErrorAmountCents = round(mean*100)`. Non-covered or failed lookups fall back to a hard-coded MD regression stub: `earnedByHhSize = incomeFplRatio*(1255+(hhSize-1)*438)*100 / hhSize`; if < 42 then (hhSize>3: 11100 cents, else 5000), else (riskScore>50: 7100, else 230). These FPL constants are hard-coded and stale-prone.
- Stage 2, LAM (layered adjustment) composite probability: `base = bandBase[band]` (low 0.05, medium 0.15, high 0.35) plus additive deltas, capped at **0.95**, rounded to 3 dp.
- Per-jurisdiction config: `programRules` keys `snap_error.gate_config` (global) and `snap_error.gate_config.{state lowercase}`; resolution state, then global, then defaults. Note: merge logic applies state sub-objects over defaults but global override is a shallow spread; global `bandBase` partials are merged at the end only.

### B2. Features (what the model reads)

From `CaseFeatureVector` (featureEngineering.service, not supplied): programType, incomeFplRatio, householdSize, riskScore, eligibilityWorkerErrorRate, eligibilityWorkerCaseload, timesRenewed, monthOfYear, priorFns310Flags. From untyped extension (read via castTo, default 0/false when absent): eligibilityWorkerWagesErrorRate, eligibilityWorkerHhCompErrorRate, incomeChangesLast60Days, householdInstabilityScore (0-10), addressChangesLast90Days, daysSinceRecertification, daysUntilCertExpiry (default 999), processingLatencyDays, missedAppointmentsLast12Mo, daysSinceLastMbr, aptViolationFlag, isHighFrictionJurisdiction, countyFips. Geographic feature: state QC error rate from a hard-coded `STATE_BAND_MAP` (FY2022 "approximate values").

### B3. Default weights and thresholds (DEFAULT_SNAP_ERROR_GATE_CONFIG)

| Factor | Trigger (default threshold) | Delta (pp as fraction) |
|---|---|---|
| Worker error rate very high / elevated | >0.20 / >0.10 | +0.10 / +0.05 (exclusive) |
| Worker wages error / HH comp error | >0.12 each | +0.04 each |
| Worker caseload critical / high | >150 / >100 | +0.05 / +0.03 |
| Geo band high / medium | state band | +0.05 / +0.03 |
| Income volatility severe / moderate | >5 / >2 changes in 60d | +0.10 / +0.03 |
| HH instability high / moderate | >=7 / >=4 | +0.07 / +0.04 |
| Address churn high / moderate | >=3 / >=1 in 90d | +0.05 / +0.03 |
| Procedural drift severe / moderate | >548 / >365 days | +0.10 / +0.05 |
| Cert expiry imminent | 0 <= days < 30 | +0.04 |
| Process latency extreme / high | >30 / >15 days | +0.06 / +0.03 |
| Initial application | timesRenewed == 0 | +0.04 |
| Missed appointments high / moderate | >=2 / >=1 | +0.09 / +0.05 |
| MBR gap long / moderate | >90 / >45 days | +0.05 / +0.02 |
| APT violation | flag | +0.07 |
| Seasonal | Oct-Nov / Jan-Feb | +0.02 / +0.01 |
| High-friction jurisdiction | flag | +0.08 |
| Prior FNS 310 flags (pooled) | +0.03 x multiplier per unique code, cap 0.10 | up to +0.10 |
| Element amplifiers (independent of cap) | 311/312: +0.05; 363/SE07: +0.04; 220/221: +0.03; 150/SE02: +0.04; 370-375: +0.03 | additive |

Pooled-flag multiplier: spec codes use `riskWeightToMultiplier(code) = clamp(1 + (riskWeight-10)/30, 0.5, 3.0)`; non-spec codes use `fns310ElementMultipliers` (e.g. SE01 1.3, SE04 1.5, SE06 1.5, 312 1.5, 220/221 1.3, 370-375 1.2); unknown = 1.0.

Risk band from predicted amount: with tree, `treeThresholds` low <$10, medium $10-30, high >$30 (configurable); without tree, legacy <$5 low, <=$20 medium, else high. Direction: `deriveErrorDirection` from element attribution (affectsOver/UnderIssuance).

### B4. Labels, training, calibration, evaluation: what is real

| Aspect | Status | Evidence |
|---|---|---|
| Training | **Not present.** No fitting code, no train/test split, no optimizer. Weights are research-cited constants. | The header says "No state case database was imported"; tree files and leaf data are external modules not supplied |
| Labels | Only indirectly: `prediction_history.predictionAccuracy` (a per-row accuracy number written elsewhere) | computeRollingConfidence |
| Calibration | **Weak, confidence only.** `confidence` = prior 0.85 until at least 30 labelled rows, then mean of the latest 100 `predictionAccuracy` values clamped [0.50, 0.95]. This is a rolling accuracy average, not probability calibration of `compositeProbability` (no reliability curve, Platt or isotonic). | lines 405-483 |
| Thresholds | Hand-set band cutoffs and 0.95 cap; risk-flag threshold 60 in riskScorer; $58 QC error threshold in reporting | see B3 |
| Evaluation | Not in these files. capabilities.manifest lists `GET /api/qc/accuracy-report` (precision, recall, F1, confusion matrix by element), `/predict/drift`, `/predict/fairness`, `/predict/forecast` but implementations were not supplied | manifest |
| Fairness | One concrete change: county FIPS replaced by state QC rate to remove a race proxy (Task #5413, cites Baltimore City). Claims "within-MD AUC delta < 2pp" with no data shown. | extractGeoFeatures docs |
| Generalization warning | Non-MD results carry `jurisdictionWarning` text (cleared when a tree result exists) | geoFeatures |
| Multi-program | Dispatcher imports per-program services (TANF, MEDICAID, VITA, WIC, SSI, LIHEAP/OHEP, CCDF, SECTION8/HCV, SEBT, EITC/CTC, PHL*) that are NOT supplied; unknown program returns confidence 0 default | predictProgramPaymentError |

### B5. Pre-determination risk scorer (riskScorer.service.ts, two copies)

Two-tier weight: Tier 1 = `fns_310_error_elements.risk_weight` for the fiscal year (fallback prior year with warning, then default 10). Tier 2 = `qc_state_risk_coefficients.multiplier` for the state, else federal row `'US'`. `finalWeight = round(tier1 * tier2)`. Per AA error: for each mapped element (deduped across the case), `score = min(100, round(weight * severity))` with severity default 1.0. `overallRiskScore = round(mean(scores))`; `flaggedElements` = score >= **60**.

AA to element map: Income 120,121; Shelter 311; HH composition 110,111,112; Unearned 130-134; Resources 200,210,215; Deductions 300,305,310,311,315; Work 230; Procedural 400,410,420.

**Real vs stub:**
- Real: DB-driven weights, fallback chain, caching, scoring arithmetic.
- **Stub**: `variance_detected = false` and `requiresHitlReview = false` are hard-coded in both copies. The main-app copy's doc says "PE cross-validation only runs when 'ready_for_submission'" and the jawn_qc copy even renames the argument `_status`; the parameter is unused in both. `jawnBenefitAmount` is just echoed back.
- **Defects**: (1) Cache-hit path returns `tier1 = cached, tier2 = null`, losing the decomposition. (2) The cache never expires and ignores row updates. (3) With default severity 1.0 and weights mostly 8-25, scores almost never reach the 60 flag unless a multiplier is large; the flag is nearly dead at default settings. (4) **Element-code mismatch**: the AA map uses a different code scheme than the spec in fnsElementLookup (e.g. `AA-Shelter -> 311`, but spec 311 is "Wages and Salaries"; shelter is 363; spec 110 is "Age", composition is 150; 120/121/200/210/230/300/400-420 do not exist in the spec table). Scores will therefore look up weights for the wrong or nonexistent elements.
- The two copies differ only in imports/logger and comments (jawn_qc version uses local `PolicyControlDb`, `../qcPer.schema`, ADR-012).

### B6. Element spec lookup (fnsElementLookup.ts)

Inlines 56 spec rows (element code, name, CFR, riskWeight 8-25, over/under flags) and the E01-E22 bridge. Highest weights: 311 Wages 25, 371 Combined Gross Income 25, 372 Combined Net Income 25, 312 Self-Employment 22, 150 Household Composition 20, 130 Citizenship 18, 225 Combined Resources 18. FY2026 additions noted: 214, 362, 540, 542 (cites May 18, 2026 FNS FR notice). Elements 540, 542, 560, 810, 820 are overissuance-only. `lookupFnsElement` resolves a direct code, else the highest-weight element under an E-code. Program-internal codes (T/M/V/S) return null.

**Cross-file inconsistency**: caperAptReporting `FNS_310_CITATIONS` maps E03 to FNS-380 "170-172" (Work Registration), E05 to "200" (SSN), E07 to "211-213", E18 to "363", E20 to "365"; fnsElementLookup `ERROR_TO_ELEMENT_MAPPING` maps E03 to 160/162-166, E05 to 170, E09 to 224, E10 to 225. The two E-code taxonomies disagree (E05, E09, E10, E03 at minimum). Also `getCaseRiskFlags` cites E01, E03, E05, E10 for income, shelter, household size and ABAWD flags, which do not match those categories.

## C. Output formats

### C1. FNS-380-1 XML (fns380XmlService.ts) : REAL generator, not a verified federal schema

Root: `<FNS380Submission xmlns:xsi=... submissionId="FNS380-<base36 ts>-<rand>" specVersion="FNS-380-1" system="FNS-388-QC">`.

| Block | Elements |
|---|---|
| SubmissionHeader | StateCode, FederalFiscalYear, SampleMonth (MM/YYYY), Program=SNAP, ReportType=QC_ACTIVE, GeneratedAt (ISO), SubmissionId, ComplianceCitation "7 CFR 275.12; FNS Handbook 310" |
| SummaryStatistics | TotalReviewsSubmitted, PaymentErrorCount, NonPaymentErrorCount, TotalVarianceDollars |
| ErrorCodeTaxonomy | 22 ErrorCodeDefinition: Code (E01-E22), Section, Title, CFRReference |
| CaseReviews / CaseReview | ReviewHeader (ReviewId, ReviewNumber, SampleMonth, CaseId, HOHName, HouseholdSize, SNAPResult, ContactEmail); FindingsSummary (FindingType, IsPaymentError Y/N, ErrorAmount, LocalAgencyAllotment, CorrectAllotment, VarianceAmount); IncomeSection (gross/net agency vs corrected, IncomeEntries with ElementCode, ElementDescription, IncomeCategory, NatureCode, LocalAgencyAmount, CorrectedAmount, IsDiscrepant Y/N); DataQuestions (QuestionCode/Text, LocalAgencyResponse, CorrectedResponse, IsCorrect Y/N/U); SectionE/CaseReviewNarrative; SectionF/WorksheetNarrative |

Validation (`validateXml`): well-formedness (fast-xml-parser), presence of the three sections, at least one `<CaseReview>`, all 22 E-codes, FY 4 digits, MM/YYYY, 2-letter state in FIPS 5-2 postal allow-list (50 states, DC, AS, GU, MP, PR, VI), ReportType in {QC_ACTIVE, QC_NEGATIVE}, month/year inside the Oct(FY-1) to Sep(FY) window, FindingType allow-list. Money via `toFixed(2)`, null becomes `0.00`. Escape helper handles the five XML entities. Input zod schema requires state `^[A-Z]{2}$`, FY 2000-2100, sampleMonth `^\d{2}/\d{4}$`. Zero reviews throws `FNS380ValidationError(noData=true)`.

Batch ZIP: 12 months (Oct FY-1 to Sep FY, optionally a start/end month range), files `FNS-380-1-{ST}-{MM}-{YYYY}.xml`; months with no data are skipped; months failing validation get `.error.txt`; filename `FNS-380-1-{ST}-FFY{FY}[-M{a}-M{b}].zip`.

Caveats: (1) The element names, `FNS-388` "§3.1/§3.2" rule citations and the `FR Notice fr-051826` (contactEmail replacing SSN; new Section E; Section F rename) are the codebase's own claims; I did not verify them against FNS sources, and the format reads as an internal design, not a confirmed federal XSD. (2) "Submit" only stores a row in `fns_error_reports` (type `FNS-380-1-XML`, `reviewFindings` JSON with receipt id, counts, byte length). Nothing is transmitted to FNS. The receipt id is locally generated (and uses `Math.random`). (3) Duplicate guard on submit queries `jurisdiction_code`, while inserts use column `state_code` (see C4).

### C2. FNS-810 and FNS-811

Only described in capabilities.manifest.ts, no implementation supplied:
- `GET /api/reports/fns810`: "Quality Control Report (active cases reviewed, error findings, dollar error, error rate)" for a configurable fiscal period; scope qc:report; 7 CFR 275.11.
- `GET /api/reports/fns811`: "Negative Case Action Report"; scope qc:report; 7 CFR 275.12.
The routes file references Report #4 "State Agency Error Report (FNS-810 companion)", #7 "Agency QC Review", #9 "Error Element Distribution" as CSV import maps (below), not as 810/811 outputs. Output column layouts for 810/811 are not determinable from these files. Treat as unverified. Note the code cites 7 CFR 275.12 for active cases in the XML service but 275.13 for negative cases, while the manifest cites 275.12 for 811; the citations are inconsistent.

### C3. CAPER / APT (caperAptReporting.service.ts)

CAPER record (`CAPERHouseholdCharacteristics`, claimed under 7 CFR 275.21): householdId, reviewMonth YYYY-MM; householdSize; hasChildren/childrenCount; hasElderly(60+)/elderlyCount; hasDisabled/disabledCount; hasEarnedIncome/earnedIncomeAmount; hasUnearnedIncome/unearnedIncomeAmount; totalGrossIncome; totalNetIncome; deductions (standard, earnedIncome, dependentCare, medical, shelter, homeless); hasABAWD, abawdExemptionReason, abawdMonthsUsed; certificationPeriod (default 12); benefitAmount; isExpedited; isRecertification.

Real vs stub:
- `getCaseCharacteristics` is real DB reading but weak: earned income = sourceType `W2_WAGE` or `SELF_REPORTED`; unearned = only `SOLQ_SS`; most demographic and deduction fields come from an untyped `rulesEngineResult` JSON, defaulting to 0/false/1 when absent; earnedIncomeDeduction is hard-coded `round(earned*0.2)`; `reviewMonth` and period are not used to filter income records; the case's latest determination is used regardless of month.
- **`generateCAPERAggregates` is a stub returning all zeros** ("for now, return structure for implementation").
- `analyzeIncomeRiskRanges` / `analyzeCompositionPatterns` return `[]` ("production would use ML"), so `ingestHistoricData` always reports 0 patterns.
- `getCaseRiskFlags` uses hard-coded rules with invented-looking "historic basis" statements ("35% of wage/salary errors occur in $1500-$2500", "Composition errors increase 15% per member above 4"); there is no data backing in the code. Income thresholds multiply by 100 (cents) while `householdSize > 4` etc. are plain.
- `selectAPTSample`: stratified by tenantId; `casesPerStratum = ceil(target/strata)`; weight = activeCases/target (the same for every stratum, so not a true inverse-probability weight); `jurisdictionCode` hard-coded `'US'`; the final `slice(0,target)` can truncate strata unevenly; `crypto.randomInt` Fisher-Yates shuffle (note: file uses `crypto` as the first line import).
- `calculateSampleFrameStats`: estimated PER = sum(weight*errorAmount)/sum(weight)/100 ("convert cents to percentage"), which is a mean error amount scaled by 100, **not** a payment error rate (dollars in error / dollars issued). The "95% CI" uses a binomial formula on that quantity, and `totalActiveCase` is set to the count of completed reviews (so `samplingRate` is completed/ total passed in). Do not rely on this for a PER.
- Z3 verification hard-coded to `'MD'`.

### C4. fns_error_reports and the portal import path

`fns_error_reports` columns (from SQL): id, tenant_id, state_code, fiscal_year, report_type, report_period, error_code, error_category, error_description, case_count, dollar_amount, error_rate, root_cause, corrective_action, corrective_action_status, responsible_office, due_date, completion_date, fns_310_eligible, review_findings (jsonb), uploaded_by, uploaded_at, updated_at. The threshold **$58** (`fns_310_eligible = dollar_amount >= 58`) is hard-coded in bulkInsert, insertFromCsv, the summary route (`qcThreshold: 58.0`) and the UI ("over $58"), while the element table default is 5800 cents. (The real SNAP QC variance threshold has changed by fiscal year; this hard-code is stale-prone and should be a table value.)

**Likely bug**: select/summary/XML queries filter on `jurisdiction_code` while inserts and select aliases use `state_code`. If only `state_code` exists, those filters fail at runtime; if both exist, the inserts leave `jurisdiction_code` null so filtered reads miss rows. Also `findFiltered` always scopes by tenant and applies `LIMIT 500`.

Import maps (`getHeaderMapForReportType`): Report #4 (State Agency Error), #7 (Agency QC Review), #9 (Error Element Distribution) translate CSV headers into five canonical fields (errorCode, errorCategory, errorDescription, caseCount, dollarAmount, errorRate). The maps collapse several source columns into the same target (e.g. both `total_cases` and `payment_error_cases` to caseCount; `state_fips` to errorDescription), so later columns overwrite earlier ones and data is lost. Upload CSV parsing is naive (split on `\n`, quoted-newlines unsupported, 10 MB limit). The import does not validate report contents.

### C5. Access control (fnsErrorReports.routes.ts)

Router-level: requireAuth, requireStaff, requireRole(qc_reviewer, qc_supervisor, supervisor, program_admin, jurisdiction_admin, security_admin, platform_admin), attachExecutionContext. XML download/batch/submit/list require permission `admin:audit`. Generic POST/PUT/bulk/upload do not. Audit actions logged: FNS_ERROR_REPORT_CREATE / BULK_IMPORT / FILE_UPLOAD / UPDATE; FNS_380_XML_SUBMISSION / BATCH_DOWNLOAD (audit failure is non-fatal). The `@apiDoc` JSDoc on several routes says `"auth":"none"... No authentication required`, which contradicts the router-level auth (documentation error). PUT `/:id` overwrites missing fields with null/defaults (no partial update).

### C6. FNS 310 element API (fns310Elements.routes.ts) and type (fns310.ts)

`GET /elements`, `/elements/:code`, `/elements/group/:g`, `/groups`, `/legacy-mapping` (E01-E22 to codes "110-820"), `/negative-reviews[/:code]`, `/field-procedures[/:code]`, `/arbitration[/:code]`, `/sampling[/:code]`, `/citations`, `/handbook-summary`, `POST /seed` (program_admin or platform_admin). DB rows are filtered to the authoritative code set from `FNS_310_ELEMENTS_SPECIFICATION` and enriched (cfr, natureCodesAllowed, sourceDocument); an empty DB falls back to the in-memory spec. `Fns310ElementSpec` fields: elementCode, elementGroup, elementName, cfr, cfrReference, cfrTitle, errorType, affectsOverissuance, affectsUnderissuance, riskWeight, natureCodesAllowed, sourceDocument. The comment says legacy fabricated codes may remain in the DB from earlier seeding; the filter masks them.

### C7. FNS E&T (fnsEtActivityCodes.ts, fnsEtQcGrouping.ts)

Seven component codes, cited 7 CFR 273.7(d)(1): JSS (Job Search / Job Search Training, (i)), EDU (Education, (ii)), WEX (Work Experience, (iii)), OJT ((iv)), VTR (Vocational Training, (v)), WKF (Workfare, (vi)), CSR (Community Service, (vii)). `groupPartnerSubmissionsByEtComponent` always returns all seven buckets with submissionCount and totalHours (parsed from `hoursCertified`) plus `unknownCount` for unrecognized codes. Pure, real, and the cleanest module in the set. (The regulatory component list as cited has not been independently verified.)

### C8. Capability manifest (QcPolicyControl, standalone port 3100)

Capabilities: QC submit (E01-E22 detection and regression-tree scoring), accuracy report, regression trees (Giannella/LAM; "five risk factors: income ratio, eligibility worker load, county risk band, ABAWD status, benefit variance", which conflicts with the code's state-rate geo feature and 20+ factors), SNAP error rates (three-tier alert: <=3% green, 3-5% amber, >5% red), FNS-810, FNS-811, CAP lifecycle (7 CFR 275.16; export to FNS XML), ML prediction for 12 programs (SNAP, MEDICAID, TANF, LIHEAP, CCDF, WIC, SSI, SECTION8, EITC, VITA, PHL, SEBT), forecasting/drift/fairness, results retrieval (in-memory 24h with DB fallback), health, cross-program check (SNAP/Medicaid/TANF/SSI/LIHEAP), CMS connection and API key admin, submission audit log, trust badge proxy, API docs, capabilities listing, PER dashboard proxy. Embedded-only routes `/api/per/*` and `/api/risk/assess` exist only when co-deployed. Cited standards include OMB M-24-10, NIST AI RMF, Title VI, ACA 1557.

## D. Real vs stub summary

| Component | Verdict |
|---|---|
| FNS-380-1 XML builder, validator, batch ZIP, submit/download routes | Real working code; format is internally defined and unverified against a federal schema; submit is local storage only |
| riskScorer arithmetic and DB weight lookup | Real |
| riskScorer variance and HITL flags | Stub (constant false) |
| AA-to-element map | Real code, wrong/mismatched codes vs the spec |
| snapErrorPrediction composite (LAM) | Real, hand-parameterized, cited, no training or probability calibration |
| Per-state CART trees | External modules not supplied; cannot assess |
| Rolling confidence | Real but only mean accuracy; cold-start prior 0.85 |
| Multi-program models | Referenced, not supplied |
| CAPER record builder | Partial (heavy defaults) |
| CAPER aggregates | Stub (zeros) |
| Historic risk analytics pattern detection | Stub (empty arrays); flags hard-coded with unsupported statistics |
| APT/blind-review selection | Real sampling code, in-memory only, weights not truly inverse-probability |
| Sample-frame PER estimate | Real code, incorrect statistic |
| Supervisor workflow (`processQCFinding`) | Stub (returns strings, no writes) |
| FNS-810/811 | Manifest only |
| E&T grouping | Real |
| FNS310 element routes | Real; service not supplied |
| fns_error_reports repository | Real; probable column-name inconsistency |

## E. Defects and risks to carry forward

1. qcReviewStatusEnum / qc_reviews schema not in qcPer.schema.ts; locate in shared/schema before modeling the review state machine.
2. `state_code` vs `jurisdiction_code` mismatch in fnsReporting.repository and submit-xml.
3. AA-to-element and E-code maps disagree across riskScorer, caperAptReporting and fnsElementLookup.
4. Estimated PER in `calculateSampleFrameStats` is not a payment error rate.
5. $58 hard-coded in four places; fiscal-year variation not handled.
6. Hard-coded `'MD'` in Z3 verification and 2023-era FPL constants in the MD LAM fallback.
7. Confidence is a rolling accuracy mean; `compositeProbability` is uncalibrated and can exceed what evidence supports (cap 0.95 only).
8. State QC rates in STATE_BAND_MAP are labelled approximate FY2022 values; treat as unverified.
9. `@apiDoc` metadata claims "no authentication" for authenticated routes.
10. Receipt id uses `Math.random`, so it is not collision-safe or unguessable.
