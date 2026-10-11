# JAWN SNAP rules: risk-models (extracted, unverified against official text)
Source: ../jawn-reference/legacy/jawn; `_live/*` cited by function name.

### C-024 Programmatic error risk scorer
- **Category:** Risk score
- **Priority:** P1
- **Source:** `riskLogic.service.ts:189-312`.
- **Plain English:** A weighted score from three factors flags cases for manual review: income-to-benefit ratio (45%), household composition (30%), shelter plausibility (25%).
- **Specification:**
  - Given earned $2,600, unearned $0, benefit $400, household size 3 with one special-category member, shelter docs present and shelter cost $1,500
  - When scored
  - Then income: benefit $400 is within the 0.2×–1.5× band ($520–$3,900)? No, 400 < 520, so incomeScore = 1.0
  - And household: size 3 ≤ 4.8 and one flag gives 0.4
  - And shelter: 1,500 > 1,200 gives 0.3
  - And composite = 1.0×0.45 + 0.4×0.30 + 0.3×0.25 = 0.645, rounded to 3 places
  - And the band is 'elevated' (≥ 0.35, < 0.65).
- **Parameters:** Weights 0.45/0.30/0.25. Band cutoffs 0.75 critical, 0.65 high, 0.35 elevated. Household > 2.4×2 = 4.8 members scores 1.0; > 2.4 scores 0.2. Shelter > $3,000 scores 0.6, > $1,200 scores 0.3, no docs but cost > 0 scores 0.7, docs with zero cost scores 0.9. High earner > $2,500.
- **Edge cases handled:** Null benefit skips the income stratum; zero income and benefit > 0 scores 0.4.
- **Suspected defect:** The 0.2×–1.5× benefit/income band has no regulatory basis (the cited 273.10(c) does not define it). The `earnedIncome > 2500` branch comment says "with shelter docs absent" but does not test that. These are heuristics; the file itself says it is not a federal threshold.
- **Confidence:** High.

### C-025 Case risk score (rules A-D)
- **Category:** Risk score
- **Priority:** P1
- **Source:** `riskLogic.service.ts:122-162, 355-451`.
- **Plain English:** A 0-100 score adds 45 points for a verified income discrepancy, 30 for no notices, 15 for a processing delay and 10 for more than 3 income updates.
- **Specification:**
  - Given a case with a discrepant income record, no notices (but income records exist) and 4 income records
  - When scored
  - Then the score is 45 + 30 + 10 = 85, capped at 100
  - And the band from `explainRiskScore` is 'critical' (≥ 75).
- **Parameters:** 45/30/15/10; bands 75/50/25 in `explainRiskScore`; ">10%" income discrepancy is described in text but computed upstream by `isDiscrepant`; ">10 days" delay is described in text and computed upstream by `latencyFlag`.
- **Edge cases handled:** Cap at 100.
- **Suspected defect:** The two scorers use different band cutoffs (0.75/0.65/0.35 and 75/50/25) for different scales. `calculateCaseRisk` returns no band at all. The 10% discrepancy test and the 10-day delay are not in these files.
- **Confidence:** High.

### C-026 SNAP error prediction (composite probability and fallback LAM)
- **Category:** Risk score
- **Priority:** P1
- **Source:** `snapErrorPrediction.service.ts:308-394` (config), `:1270-1316` (fallback base), `:1627-2008` (composite), `:2010-2040` (bands).
- **Plain English:** A base probability from a risk band (0.05, 0.15, 0.35) is raised by additive adjustments (each a few percentage points) and capped at 0.95.
- **Specification:**
  - Given a predicted error of $12 from the fallback model, so band 'medium' (base 0.15)
  - And worker error rate 0.12 (above 0.10)
  - And an initial application (times renewed = 0)
  - And month October
  - When the composite is computed
  - Then probability = 0.15 + 0.05 + 0.04 + 0.02 = 0.26.
- **Parameters:** Base 0.05/0.15/0.35; the factor deltas are listed in the config (worker 0.10/0.05, geo 0.05/0.03, volatility 0.10/0.03, instability 0.07/0.04, churn 0.05/0.03, drift 0.10/0.05, expiry 0.04, latency 0.06/0.03, initial 0.04, missed appointments 0.09/0.05, MBR gap 0.05/0.02, APT 0.07, caseload 0.05/0.03, seasonal 0.02/0.01, friction 0.08). Pooled FNS 310 flags +0.03 each, capped at 0.10. Cap 0.95. Rounded to 3 places.
- **Edge cases handled:** Cold-start confidence prior 0.85; calibrated confidence clamped to [0.50, 0.95].
- **Suspected defect:**
  1. In the fallback model, `monthlyIncomeCents = incomeFplRatio × (1255 + (hh−1)×438) × 100` is in cents, then divided by household size and compared with 42. The branch label says "$0.42". Cents of income per person will be above 42 for any household with nonzero income, so the 'High Risk' leaf ($50/$111 predicted) is effectively unreachable. The MD tree's 0.42 threshold is a ratio, not cents.
  2. The base amount 1255 is the 2024 monthly poverty line; the increment 438 does not match 5,380/12 = 448.
  3. The fallback band cutoffs are < $5 and ≤ $20, while the tree-based cutoffs are < $10 and ≤ $30. Two different band tables.
  4. Leaf values 11,100/5,000/7,100/230 cents are hardcoded.
  5. The config comment says weights range up to 0.50 but none exceed 0.10.
- **Confidence:** High.

### C-027 CART tree leaf means
- **Category:** Risk score
- **Priority:** P1
- **Source:** `snapQcTrees.ts:85-203` (DC, MD), plus 50 more state functions; unit logic at `snapQcFeatureVector.ts:437-466`.
- **Plain English:** Each state's tree returns an expected error dollar amount from household features.
- **Specification:**
  - Given Maryland, earned-per-person ratio 0.30 and household size 4
  - When the tree is traversed
  - Then the leaf is $111.00 (n=315).
  - Given a ratio of 0.50 and shelter-to-gross ratio 0.50
  - Then the leaf is $71.00 (n=187).
- **Parameters:** MD root 0.42, shelter ratio 0.45; DC root 0.042, deductions ratio 0.15; leaf means and n per state. National fallback $19.
- **Edge cases handled:** Ratio-mode versus dollar-per-person mode chosen by state config.
- **Suspected defect:** The ratio is normalised by 130% FPL per person (`getFpl130Monthly`), while the file header says "relative to FPL". If the source trees used 100% FPL, thresholds are off by a factor of 1.3. The values are transcribed from images and cannot be verified from code.
- **Confidence:** Medium.
- **SME question:** What exact denominator did the source trees use (100% or 130% FPL)?

### C-028 Desk aid FPL tables
- **Category:** Calculation (display)
- **Priority:** P2
- **Source:** `deskAid.service.ts:2148-2164, 1793-1798, 1881`.
- **Plain English:** The desk aid prints monthly and annual income limits for household sizes 1-6 as a percent of poverty.
- **Specification:**
  - Given SNAP (130%) and a 1-person base of $1,255
  - When rows are built
  - Then monthly is `round(1255 × 130 / 100)` = $1,632 and annual is $19,584.
- **Parameters:** Base monthly values 1255, 1703, 2152, 2600, 3048, 3497 (from $15,060 + $5,380 per person). Program percentages: SNAP 130, Medicaid 138, TANF 100, LIHEAP 150, WIC 185.
- **Edge cases handled:** Live DB values are used when available.
- **Suspected defect:** $15,060 and $5,380 are the 2024 poverty guidelines, but the code labels them FY2026. I believe the 2025 guidelines ($15,650 and $5,500) apply to SNAP from October 2025. A 1-person gross limit would be about $1,696, not $1,632. Annual is `round(monthly) × 12`, which drifts from the true annual by up to $6 per row (the symbolic check allows ±$24). Only six sizes are shown, and the LLM check defaults to "valid" on error (`:1826`).
- **Confidence:** High on the arithmetic; Medium on the 2025 guideline numbers (from my memory).

---

### L-015 Prediction outcome labeling lifecycle
**Category:** State transition
**Priority:** P1
**Source:** `qcOutcomeLabeler.service.ts:100-161`, `qcOutcomeLabeler.service.ts:172-252`
**Plain English:** A prediction row starts unlabeled (`actualOutcome` null). It is labeled once, when the PER review is resolved or corrected. It is never overwritten.
**Specification:**
```
Given a SNAP prediction for case 'C1' with errorRiskBand='high' and a PER item status 'resolved', corrected_at set, counts_as_qc_error=true
When the nightly job runs
Then actual_outcome.outcome='confirmed_error', prediction_accuracy=1.0, outcome_recorded_at=now
Given band 'high' and counts_as_qc_error=false
Then prediction_accuracy=0.0
Given band 'medium' (any outcome)
Then 0.0
Given the row is already labeled
Then it is skipped and a duplicate-label warning is logged
Given no tenant context
Then the nightly job throws
```
**Parameters:** eligible PER statuses `resolved` and `corrected`, and `corrected_at` must be non-null; a `retrain min samples` of 50 for SNAP (`LEGACY_DEFAULT_CONFIG`).
**Suspected defect:**
1. The accuracy CASE gives 0.0 for any 'medium' risk band, which counts every medium-risk prediction as wrong.
2. `writePerOutcome` does not set `predictionAccuracy`, but the calibration query requires `prediction_accuracy IS NOT NULL` (`qcWeightCalibration.service.ts:224`). Rows labeled by the supervisor path never feed calibration.
3. The docstring says `writePerOutcome` triggers retraining at `retrainMinSamples`. The code never calls `retrainModel`.
4. The `duplicatesSkipped` count query counts all already-labeled matching rows, not rows skipped by this run, so it is inflated.
5. `writePerOutcome` updates every unlabeled row for the case (the comment says "most recent"), because there is no limit.
6. `retrainModel` is not tenant-scoped (uses `db`, not the tenant DB) and reads labeled rows across tenants, which is a tenant-isolation breach. It also calls `qcModelConfigService.invalidate()`, which is a no-op.
7. `retrainModel` writes `mlModels`, while the live thresholds come from `programRules`. The retrain output is never read by the QC thresholds.
8. Hardcoded `total >= 5` per-element floor.

**Confidence:** Medium
**SME question:** Should "medium" risk count as correct on a no-error outcome?

---

### L-016 Weight calibration and retrain gates
**Category:** Policy / threshold
**Priority:** P1
**Source:** `qcWeightCalibration.service.ts:37-38`, `qcWeightCalibration.service.ts:111-124`, `qcWeightCalibration.service.ts:192-324`; `qcOutcomeLabeler.service.ts:285-384`
**Plain English:** Model weights for SNAP are re-estimated only when at least 30 labeled cases exist, blended 50 pseudo-observations of prior.
**Specification:**
```
Given 29 labeled SNAP predictions
Then calibrated=false, "Research priors retained"
Given 30 labeled, 0 confirmed_error
Then calibrated=false, "No confirmed_error labeled rows"
Given 40 labeled with 10 confirmed errors
Then w = (10 x empirical + 50 x prior) / (10 + 50), re-normalized to sum 1 and rounded to 4 decimals, then written to programRules
```
**Parameters:** `N_PRIOR=50`, `MIN_SAMPLES_TO_CALIBRATE=30`, SNAP default weights E01 0.25, E02 0.20, E03 0.18, E04 0.17, E05 0.12, E06 0.08, default threshold 0.6.
**Suspected defect:**
1. The blend uses `nErrors`, not `nLabeled`, although the header says `n_labeled`.
2. The SNAP default threshold is 0.6 here, but `LEGACY_DEFAULT_CONFIG.snapRiskThresholdHigh` is 0.8 (`qcModelConfig.service.ts:76`). Two sources of truth.
3. `retrainMinSamples` is 50 (config) versus 30 (calibration) for SNAP.
4. The `upsertProgramConfig` conflict target is `ruleKey` alone (`:290`). The table is keyed by rule key without tenant, so a tenant-specific write can overwrite the global row, and `calibrated_at` is never read back by the same path properly (`calibratedAtRow` is read from `.calibrated_at`, but `value` stores `{calibratedAt}`, which does match).
5. These calibrate a risk model and do not set a statutory rule.

**Confidence:** Medium

---

### L-017 Risk threshold resolution order
**Category:** Policy / configuration
**Priority:** P1
**Source:** `qcModelConfig.service.ts:13-14`, `qcModelConfig.service.ts:126-237`; `qcThresholds.loader.ts:183-254`, `qcThresholds.loader.ts:35-39`
**Plain English:** Thresholds come from a tenant row, then a global row, then a code default. QC anomaly thresholds use jurisdiction, then 'US', then null (skip the check).
**Specification:**
```
Given a tenant row and a global row for qc.snap.risk_threshold
Then the tenant row wins
Given no row and program 'eitc'
Then 0.52 (shadow-calibrated), otherwise the caller default
Given anomaly key missing for jurisdiction 'PA' and present for 'US'
Then the US value is used; if neither exists, null and the check is skipped
```
**Suspected defect:**
1. Percent thresholds are read with `parseInt` (`:241`), which truncates fractions, so 12.5 becomes 12.
2. `currentFiscalYear()` returns the calendar year (`:35-39`), so FPL lookups from October to December use the prior federal year. The comment says effective-date precedence governs it, but the FPL cache call receives only this year.
3. When the DB read fails, defaults are used silently (`:225`).
4. The SHADOW_MODE note says it is synthetic data from 20 cases per program. There is no SNAP-specific calibrated entry.

**Confidence:** Medium

---

### V-029 QC outcome labeler
- **Category:** Validation
- **Priority:** P1
- **Source:** `qcOutcomeLabeler.service.ts:100-161`, `172-252`.
- **Plain English:** Resolved or corrected review-queue items are copied onto prediction rows as confirmed_error or no_error. The accuracy is 1.0 when the risk band agrees with the outcome.
- **Specification:** Given a high-risk prediction and `counts_as_qc_error=true`. When the nightly job runs, then accuracy 1.0. Given a high-risk prediction and `counts_as_qc_error=false`. Then accuracy 0.0.
- **Parameters:** Status in (resolved, corrected), `corrected_at` not null, a minimum of 5 samples for weights, a limit of 1000.
- **Suspected defect:**
  - The join on `case_id` has no tenant filter on `per_review_queue`, and no program filter.
  - `writePerOutcome` accepts any outcome string.
  - A comment says retraining is called automatically from `writePerOutcome`, but the code does not call it.
  - A band that is neither "high" nor "low" is scored 0.0.
- **Confidence:** Medium

### V-030 Cross-program QC status and error rate
- **Category:** Validation
- **Priority:** P1
- **Source:** `crossProgramQC.service.ts:116-133`, `189-203`, `58-94`.
- **Plain English:** The SNAP error rate is reviews with an error type divided by all reviews. Status is "exceeds" when above the threshold and "at risk" above 80% of it.
- **Specification:** Given 10 reviews, 2 with an error type, and a threshold of 10%. When summarized, then the rate is 20% and the status is `exceeds_threshold`.
- **Parameters:** `error_rate_threshold_pct` (from `qc_framework_config`), the 0.8 factor.
- **Suspected defect:**
  - The SNAP query has no tenant, period or completeness filter, and counts every row.
  - A query error is replaced with zeros, which reads as "no data".
  - No QC tolerance or federal-sample logic is applied. The SSI→SNAP link is mis-cited (V-011).
- **Confidence:** Medium

### L-022 Runbook checklist and policy-control enablement gate
**Category:** Policy / change control
**Priority:** P1
**Source:** `seedJawnQcRunbookChecklist.ts:17-102`
**Plain English:** The QC subsystem is rolled out in sections (infra, legal, dry_run, post_deploy). Policy control must be enabled deliberately, after the service is validated and production sign-off is obtained. No remote QC authority is allowed.
**Specification:**
```
Given the runbook 'jawn-qc-runbook' with 12 steps
Then the infra gate 'Enable policy control intentionally' (order 40) sets jawn_enable_qc_policy_control only in the target environment, and the legal gate (order 20) requires production sign-off before it is set
Post-deploy checks: GET /health returns 200; GET /api/qc/health reports local database and model readiness
```
**Suspected defect:** the checklist records steps only. No code enforces that sign-off exists before the flag is set, and the checklist has no completion state in this file. The `legal` and `infra` sections both restart `displayOrder` at 10, so order is only unique within a section.
**Confidence:** Medium

---
