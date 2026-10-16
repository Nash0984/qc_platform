# SNAP QC Prediction Code: How It Works, What Works, What Is Wrong

Version 2, 2026-10-10. Replaces the first version and its addendum. Source: the JAWN files you uploaded. Everything here comes from reading the code; where I ran something, the report says so. File references are the uploaded file's short name and line number.

Evidence labels used throughout:
- **Code**: confirmed by reading the cited lines.
- **Ran**: confirmed by running a copy of the logic (section 6).
- **Unverified**: I could not confirm it from the uploads.

---

## 1. Bottom line

JAWN's prediction code is not one model. It is several scorers built at different times, with their own scales, thresholds and element codes, wrapped in governance and monitoring that is better built than the models inside it.

1. Nothing learns. The loop that should fit weights from real outcomes is broken in at least four places (section 4.8). Every number the SNAP and program scorers produce comes from constants someone typed in.
2. The confidence number measures risk, not certainty, and the weights are not weights of anything (sections 4.3, 4.4).
3. Several signals are dead: the code asks for fields nobody produces, or compares a 0–1 score to a 0–10 threshold (section 4.5).
4. Reference facts are wrong: state error rates off by two to five times, and FNS element codes that are not the Handbook's codes (sections 4.6, 4.7).
5. The accuracy metric, the labels and the monitoring that gate promotion are each flawed, so a "green" status means nothing (sections 4.8, 4.10).
6. The data layer breaks multi-tenant use: a unique index with no tenant, and one weight set shared by every tenant (section 4.9).

What is worth carrying forward is the governance scaffolding, the churn retraining design (hold-out, approval gate), the drift-monitoring layers, and the national-history file (section 7).

---

## 2. Map of the system

| # | Component | Files | Purpose |
|---|---|---|---|
| A | State decision trees | `snapQcTrees.ts`, `snapQcFeatureVector.ts` | SNAP only: mean error dollars per case from case features |
| B | Layered adjustments (LAM) | `snapErrorPrediction.service.ts` | SNAP only: base probability by band, plus about 25 added percentage-point factors |
| C | Element composite scorer | `qcPredictionBase.ts` and 11 program services | All programs: weighted average of element probabilities, band, dollars, "confidence" |
| D | Feature builder | `featureEngineering.service.ts`, `qcThresholds.loader.ts` | Builds the inputs; queues cases at score 35 or more |
| E | Older heuristic scorers | `riskLogic.service.ts`, `riskScorer.service.ts`, `unifiedRiskEngine.service.ts` | Point-based risk scores and a combined scan |
| F | Churn models | `churnPrediction.service.ts`, `predictiveAnalytics.service.ts` | Disenrollment and reapplication risk (logistic regression) |
| G | Forecasts | `forecasting.service.ts` | Caseload, error rate, backlog |
| H | Learning loop | `qcOutcomeLabeler`, `qcWeightCalibration`, `qcModelConfig`, `qcAccuracyReport`, `modelPromotion.gates`, `mlPipeline` | Label outcomes, recalibrate weights, promote models |
| I | Storage | `mlPlatform.schema.ts` | Predictions, outcomes, models, fairness, retraining, drift tables |
| J | Monitoring | `driftDetection.service.ts`, `monitoredModels.config.ts` | Accuracy, input drift, PSI, follow-up checks |
| K | Reference data | `snapNationalHistory.ts`, `seedQcStateRiskCoefficients.ts` | National rates by year, element multipliers |

---

## 3. How the scorers work

### 3.1 Trees (A)

- One hand-written if/else tree per jurisdiction, two levels deep. 52 are registered (`snapQcTrees.ts:3293–3353`); Puerto Rico is missing.
- Each leaf returns a mean error in dollars and a sample count. Maryland, for example: $111 (n=315), $50 (n=428), $71 (n=187), $8.30 (n=492).
- Inputs come from the feature vector: income ratios by household size, shelter-to-gross ratio, benefit relative to maximum.
- A state without a tree gets a fixed $19 with `leafN: 0` (`:3276–3286`, `3362–3371`).
- Source per the comments: "Giannella" PNG renders of FNS QC micro-data, FY2017–2023, copied by hand.
- Band from the leaf: $30 or more is high, $10 or more is medium, else low (`snapErrorPrediction.service.ts:146–150`).

### 3.2 Layered adjustments (B)

`DEFAULT_SNAP_ERROR_GATE_CONFIG` in `snapErrorPrediction.service.ts`:

- Base probability by band: **low 0.05, medium 0.15, high 0.35**, total capped at 0.95.
- About 25 added factors, each in percentage points. Examples: worker error rate very high +0.10; income volatility severe +0.10; procedural drift severe +0.10; missed appointments high +0.09; high-friction jurisdiction +0.08; household instability high +0.07; APT violation +0.07; FNS-310 flags +0.03 each, pooled cap +0.10; element amplifiers 311 +0.05, 363 +0.04, 150 +0.04, "220/221" +0.03, "370–375" +0.03.
- Switch-on thresholds are in `lamThresholds` (about lines 383–400).
- If the tree is unavailable, fixed cent amounts are used (11100 / 5000 / 7100 / 230).

### 3.3 Element composite (C)

`qcPredictionBase.ts`:

1. Composite = Σ weight(code) × probability(code); a code with no weight gets **0.05**; capped at 0.99 (`:232–242`).
2. Multiplied by an "amplifier" (`:145–149`).
3. Band: high at the program threshold, medium at 0.65 × threshold, else low (`:244–251`).
4. Dollar estimate: a step function at composite 0.8 / 0.6 / 0.4 of fixed amounts, never above the benefit (`:253–265`).
5. **Confidence = 0.52 + 0.4 × composite**, rounded, capped at 0.92 (`:267–273`).

Examples of the hand-set weights:

| Program | Weights | Sum | High threshold |
|---|---|---|---|
| CCDF | C01 .30, C03 .28, C02 .24, C04 .18 | 1.00 | 0.60 |
| SSI | S02 .35, S01 .28, S03 .18, S04 .14, S05 .05 | 1.00 | 0.58 |
| EITC | X01 .40, X03 .25, X02 .20, X04 .15 | 1.00 | 0.48 |

The element probabilities come from the feature builder. In the live SNAP branch they are constants chosen when a condition is true; nothing is fitted.

### 3.4 Churn, forecasts, learning loop

- **Churn (F):** logistic regression with typed-in coefficients (intercept −1.2, missed appointments 1.1, income volatility 0.9, and so on). Fitted weights load only after 100 labels exist.
- **Forecasts (G):** exponential smoothing (α 0.3), a straight line, seasonal factors, ±1.28 standard deviations.
- **Learning loop (H):** nightly labeling from the review queue; calibration `(n × empirical + 50 × prior) ÷ (n + 50)` after 30 labeled predictions; promotion needs accuracy ≥ 0.95, a different reviewer from the trainer, a fairness report and green drift status.

---

## 4. What works and what is wrong, by component

### 4.1 Trees (A)

**Works**
- The idea is sound: a regression on dollars of error from FNS micro-data, with a small interpretable tree per state.
- Every tree returns a leaf count, so a reviewer can see how thin a prediction is.

**Wrong**
- **Provenance (Code):** hand-copied from images. No data or script in the uploads reproduces them, so thresholds and leaf values cannot be checked.
- **Training years (Code):** FY2017–2023 includes the waiver years FY2020–2021 and the emergency-allotment period. The repo's own history file says state-level data for those years is unreliable.
- **Dollars become probabilities (Code):** the tree outputs mean dollars per case. The code cuts at $10 and $30 and maps to base probabilities 0.05 / 0.15 / 0.35 with no derivation.
- **No holdout (Code):** nothing in the uploads tests the trees on data they were not built from.
- **Coverage (Code):** Puerto Rico gets the $19 national value, which lands in "medium."
- **Missing input becomes zero (Code):** `safeNum` turns unknown into 0 (`snapQcFeatureVector.ts`), so a case with no income data looks like a zero-income case.
- **Fixed constants (Code, Unverified):** standard deduction 193 for one to three people, labelled FY2024 (`:333`), and a shelter constant 649 (`:345`). I recall $198 for FY2024; check against the USDA table.

### 4.2 Layered adjustments (B)

**Works**
- Every factor is a named, additive, visible adjustment, so each prediction can show its reasons.
- Settings are overridable per state through `programRules`.
- A governed-model gate requires a matching digest, approval and active status (`snapErrorPrediction.service.ts:101–120`).

**Wrong**
- **Dead factors (Code, grep):** the predictor reads fields the feature builder never produces. Zero mentions in `featureEngineering.service.ts`:

  | Field read by the predictor | Factor that never fires |
  |---|---|
  | `daysSinceRecertification` | procedural drift (+0.10 / +0.05) |
  | `daysUntilCertExpiry` | cert expiry (+0.04) |
  | `processingLatencyDays` | processing latency (+0.06 / +0.03) |
  | `missedAppointmentsLast12Mo` | missed appointments (+0.09 / +0.05) |

  Each falls back to a default on the safe side of its threshold (0, or 999 for expiry), so the factor is silently off. Nothing logs it.
- **Scale mismatch (Code):** `householdInstabilityScore` is built on 0–1 (`featureEngineering.service.ts:525–535`) and compared to thresholds 7 and 4, documented as "0–10" (`snapErrorPrediction.service.ts:254–255, 383–384, 1731–1741`). It can never fire.
- Together these five remove up to **0.36** of the percentage points the design intended.
- **Wrong element codes (Code, Handbook):** see 4.7.
- **Test blind spot (Code):** the parity fixtures (`qcModelParityOutcomes.ts`) pass ready-made feature vectors, so tests cannot see the dead fields.

### 4.3 Confidence (C)

**Works**
- Nothing worth keeping in the formula itself.

**Wrong (Code, Ran)**
- `0.52 + 0.4 × composite` rises with risk. A case the model thinks is almost certainly an error is called "more confident" than a clean case.

  | Composite | Confidence |
  |---|---|
  | 0 | 0.52 |
  | 0.25 | 0.62 |
  | 0.50 | 0.72 |
  | 0.75 | 0.82 |
  | 0.99 | 0.916 |

- No sample size, backtest or data-quality input. A case with no signals still reports 0.52; an unknown code reports 0.54.
- The 0.92 cap never binds (the maximum is 0.916).
- It is stored as `prediction_history.confidence` (`qcPredictionBase.ts:205`) and treated as a model property.
- **Three meanings of one column (Code):** the QC services store this formula; the churn services store the raw score (`churnPrediction.service.ts:897, 1008`); the SNAP service has a separate "rolling confidence" starting at a prior of 0.85 (summary of `snapErrorPrediction.service.ts:557`, clamp 0.5–0.95). They are not comparable.
- **Monitoring reads it as a risk signal (Code):** QC "confidence drift" is really composite-score drift (`driftDetection.service.ts:696–700, 1003–1005`). That is a useful input-drift signal, named as if it measured reliability.

### 4.4 Weights (C, B)

**Works**
- The weights are visible and overridable, and the design stores them per program in `programRules`.

**Wrong (Code, Ran)**
- **Typed in.** They are literals in each service file, called "Bayesian priors" though no prior is defined.
- **One certain signal cannot raise the band.** CCDF with C01 at probability 1.0 and nothing else gives 0.30, which is "low" (medium needs 0.39, high 0.60). Two certain elements give 0.58, still medium. Only all four firing at 0.8 gives high. Weights sum to 1, so the composite is an average.
- **Unlisted codes carry 0.05** (`qcPredictionBase.ts:239`), so a typo or new code silently counts.
- **Two schemes disagree.** SNAP adds percentage points; the program scorer takes a weighted average. Neither derives from the other.

### 4.5 Feature builder (D)

**Works**
- Statutory limits (FPL, resource limits, SSI and TANF standards) are looked up from configured tables by `qcThresholds.loader.ts`, and a missing value skips the check with a log, not a guess.
- Queue writes use an upsert (`syncRiskQueueEntry`).

**Wrong**
- Dead and mismatched fields: 4.2.
- **Percent thresholds truncated (Code):** `parseInt` on percent values, so 7.5 becomes 7 (`qcThresholds.loader.ts:241`).
- **Queue threshold disagreement (Code):** queue at 35 (`featureEngineering.service.ts`), PER scan at 40 (`unifiedRiskEngine.service.ts:316`), QC trigger at 75 (`:436`), bands at 25 / 50 / 75 (`:305–308`). Three answers to "is this high risk."
- `_extractProgramFeaturesQc`, the database-driven extractor, is not wired into any predictor, per its own comment.

### 4.6 State and national error rates (B, K)

**Works**
- `snapNationalHistory.ts` is careful: it separates pre-FY2017 methodology, marks FY2020–2021 as waiver years with no comparable rate, lists tolerance by year, and says FY2025 is not yet published.

**Wrong (Code, cross-file)**
- `STATE_BAND_MAP` (`snapErrorPrediction.service.ts:2099–2155`) calls its values "FY2022 state payment error rate... approximate": range 2.9–9.5%, national default 6.5% (`:2376, 2388`).
- The repo's own history file says FY2022 national was **11.54%**, with Maryland **35.56%**, Oregon **22.99%**, Tennessee **19.79%**, North Carolina **19.07%**; FY2023 Alaska **60.37%**, New Jersey **35.70%**, Delaware **22.80%**, South Carolina **22.57%**, DC **20.26%**.
- The map has Maryland at 6.9%, Oregon 5.4%, Alaska 6.5%, New Jersey 6.2%. These feed the geographic factor and the "strict verification" flag, with cut-offs (8% / 4%) set against figures that are too low.
- The history figures match my recollection of the published FNS tables. I did not re-check them on the web in this pass.

### 4.7 Element codes (B, E, D)

Checked against `FNS_Handbook_310_text.txt` (October 2021 edition).

| Where | Code used | Said to be | Handbook |
|---|---|---|---|
| LAM amplifier | 220 / 221 | net income | 220 does not exist; 221 is **Real Property**; net income is 372 |
| LAM amplifier | 370–375 | ABAWD work rules | 371 is Combined Gross Income, 372 Combined Net Income; time-limit and work elements are 160–166 |
| `featureEngineering.service.ts:581` | `'150','220','221','E01'` | household / income | 150 correct; 220 not an element; 221 is Real Property |
| `riskScorer.service.ts:58–67` | `AA-Shelter` → **311** | shelter | 311 is **Wages and Salaries**; shelter is 363 |
| `riskScorer.service.ts` | 120, 121, 110, 112, 200, 210, 215, 300, 305, 310, 315, 400, 410, 420 | various | none is a Handbook element; 130 is Citizenship, not unearned income |

Correct in the code: 311, 363, 150. The `E01–E22` codes are JAWN's internal taxonomy, not FNS codes, and comments sometimes mix them.

### 4.8 Learning loop (H)

**Works**
- Idempotent labeling guard (one label per case and type).
- Calibration is gated by a minimum sample and shrinks toward the prior in design.
- Promotion requires a reviewer different from the trainer, fairness evidence and a green drift status (`modelPromotion.gates.ts`).

**Wrong (Code)**
1. **Retrain reads the wrong key.** `retrainModel` reads `prediction->'elements'` (`qcOutcomeLabeler.service.ts:303`). The runtime stores `fnsElementAttribution` (`qcPredictionBase.ts:188`). It sees no elements and learns nothing.
2. **Calibrator counts the wrong thing.** `nErrors = errorRows.length` (`qcWeightCalibration.service.ts:244`) counts element rows, not error cases. The prior is meant to equal 50 cases; 13 error cases with four elements each already outweigh it.
3. **Calibrator never looks at clean cases.** It averages each element's input probability among confirmed errors and normalizes (`:259–285`). An element the model always scores high gets the biggest weight whether or not it predicts anything. It measures what the model already believed.
4. **Two writers.** The calibrator writes `programRules`; `retrainModel` writes `weight.<code> = errors/total` into `ml_models.parameters` (`:336–342`). I found no reader of the second (**Unverified**).
5. **Accuracy metric.** A prediction scores 1.0 only for (high and error) or (low and no error), else 0.0 (`qcOutcomeLabeler.service.ts:201–205`). Every medium-band prediction is wrong by definition. A model that never uses its middle band scores best when most cases are clean. The promotion gate wants 0.95 (`mlPipeline.service.ts:145`). (I did not compute the real share of clean cases; there is no outcome data in the uploads.)
6. **"Precision" and "recall" are error rates.** `confirmedErrors ÷ labeledCount` and `confirmedErrors ÷ totalPredictions` (`qcAccuracyReport.service.ts:136–137`).
7. **Labels come from the model's own queue.** Outcomes join `prediction_history` to `per_review_queue` (`:208, 228`), which the model fills at score 35 or more. The labeled set is mostly cases already flagged, so missed errors cannot be measured. The unbiased label source is the federal random QC sample (7 CFR 275.11).
8. **Frozen first prediction.** One prediction per case and type means the label arrives months later against an intake-time score.

### 4.9 Storage (I) and tenancy

**Works**
- Clear tables for predictions, outcomes, fairness reports (aggregated strata only), retraining history with approval status, hold-out metrics (train and hold-out accuracy, AUC, precision, recall, F1, log loss), and drift follow-ups (`mlPlatform.schema.ts`).

**Wrong (Code)**
1. **Uniqueness without a tenant.** `idx_prediction_history_entity_type_unique` is on `(entityId, predictionType)` (`:55–58`). Case 123 in two tenants collides; `onConflictDoNothing` silently drops the second tenant's prediction and its label.
2. **One model per process.** Churn weights sit in a module variable (`churnPrediction.service.ts:194`), shared across tenants, and the "100 labels" test counts every prediction type and tenant (`:211–227`), so SNAP QC labels can switch on churn weights that were never trained.
3. **Two column sets for `ml_models`.** The schema has `name`, `accuracy`, `last_trained_at` (`:98–110`); `mlPipeline.service.ts:299–303` queries `model_name`, `training_metrics`, `last_retrained_at`. One of them fails on a given database. Which is live: **Unverified** (the database inventory you uploaded contains no table data I could read).
4. `confidence` is a bare `real` with no stated meaning.

### 4.10 Monitoring (J)

**Works**
- Layered design: rolling accuracy, input mean-shift and variance-ratio checks with minimum samples (10 / 20 / 30), PSI with empty-bin and constant-feature handling, outcome-starvation, and a seven-day follow-up after an alert.
- Alerts go to the audit log and to named roles; the model registry is database-driven with a static fallback; models are labeled `prior` until empirical metrics exist.

**Wrong (Code)**
1. **The SNAP model is never monitored.** The registry names it `snap_error_v1_base` (the version string, `monitoredModels.config.ts:79`); predictions are saved as `SnapErrorPredictionModel` (`snapErrorPrediction.service.ts:1446`). Health and drift queries filter on the registry name, find no rows, and report `no_data`. The follow-up check uses the right name (`driftDetection.service.ts:1693`), so the halves disagree.
2. **A watched churn feature never exists.** Monitoring looks for `daysToCertExpiry` (`:646`); the churn model stores `daysUntilCertExpiry` (`churnPrediction.service.ts:899`). It reports "insufficient data" every time.
3. **Thresholds are invented.** 0.73–0.77 is "stated confidence 0.85 × 0.9" (`monitoredModels.config.ts:14–16, 88, 121`), and the SNAP registry text says 0.85 is "not empirically validated on holdout data" (`forecasting.service.ts:558`). The comparison uses the flawed accuracy from 4.8, and the result feeds promotion (`mlPipeline.service.ts:109–157`).
4. **PSI on small samples.** Ten equal-width bins on as few as five values (`:2652`); the 0.1 / 0.2 cut-offs assume large samples. At 0.2 the code lowers the churn retraining threshold 20% automatically.
5. **Monitor cannot see the dead SNAP inputs** from 4.2.

### 4.11 Older scorers (E)

**Works**
- `unifiedRiskEngine.validateRiskEvidence` treats missing facts as "manual review required," never low risk. Keep this pattern.
- The pure scorers have no database imports and are testable.

**Wrong (Code)**
- `riskScorer.service.ts:284–290`: overall risk is the mean of element scores, so adding a low element lowers the score; `requiresHitlReview` and `variance_detected` are hard-coded false (`:296–297`); the weight cache never clears and returns a cached final weight as if it were the base weight (`:98–100`).
- `riskLogic.service.ts:211–212`: flags a benefit below 20% or above 150% of income. SNAP benefit falls as income rises, so low-income households with a normal benefit are flagged; the band has no basis in the formula. "Large household" is 4.8 or more (2 × the median 2.4).
- `unifiedRiskEngine.service.ts:206–213`: `shouldBlockForHITL` always returns `blocked: false`, so the branch at `:339–403` is dead; the "queue" step asks for a batch of one (`limit: 1`, `:316–329`) and looks for this case in it.

### 4.12 Churn models (F)

**Works**
- A real logistic regression; stored parameters are schema-validated with a safe fallback (`:39–67, 264–287`).
- Retraining has a 20% hold-out, AUC, log loss and a supervisor approval gate with staged coefficients. This is the best-built learning loop in the codebase.
- Missed-appointment counts draw on two tables and are de-duplicated.
- The registry is candid: "calibrated priors... not trained on JAWN data" (`forecasting.service.ts:523`).

**Wrong (Code)**
- Coefficients typed in (`:149–182`); burden coefficients are all 0.
- Invented inputs: days-to-expiry is `365 − (daysActive mod 365)` when no end date exists (`:809–811`); "denial date" is the case submission date (`:960–962`); `hasChildren` is true for any household over 2 (`:965–967`).
- **Leakage:** `timesRenewed` and `priorApprovals` count all the household's cases for the program, including the current one (`:756–763`).
- A hard-coded income limit `1580 + (size − 1) × 433` (`:971`). I recall neither number matching one year's 130% line (**Unverified**), and it ignores state broad-based eligibility; `qcThresholds.loader.ts` was built to replace such constants and is not used.
- Outcome accuracy `1 − |score − outcome|` (`:1057`) differs from the QC accuracy in 4.8 but is compared against the same 0.73–0.82 thresholds.

### 4.13 Forecasting (G)

**Works**
- Plain, inspectable method with no hidden dependencies; jurisdiction filtering is parameterised; failure to store a forecast does not break it; the error-rate forecast clamps to 0–1.

**Wrong (Code)**
- **The daily "error rate" is 0 or 1.** `getDailyErrorRates` joins cases to `error_reports` on calendar date and divides `COUNT(e.id)` by `COUNT(c.id)` (`:163–173`). The join repeats each case once per error, so both counts equal cases × errors: the rate is 1.0 on any day with at least one error and 0 otherwise. It also pairs errors with cases that merely share a date.
- It is not a payment error rate. The federal rate is dollar-weighted from the random QC sample (7 CFR 275.21).
- Seasonal factors are invented and absolute (January 0.85, December 1.18, `:42–55`) and applied on top of a projection that already carries the current level, so they double-count.
- Missing days become 0 (`:203–219`).
- Intervals are ±1.28 standard deviations of the last 30 raw days, constant for every future day; historical points show lower = upper.
- The backlog series counts only the last 90 days of submissions still pending (`:186–196`).
- No backtest; the registry says "Trained on live tenant data" (`:537`) while no parameter is fitted except a line through 90 points.

---

## 5. Ranked list for a QC platform

| Rank | Problem | Section |
|---|---|---|
| 1 | Learning loop cannot learn (wrong key, wrong count, no contrast, selection bias) | 4.8 |
| 2 | Tenancy: unique index has no tenant; one weight set for all tenants | 4.9 |
| 3 | Confidence rises with risk and means three different things | 4.3 |
| 4 | Weights typed in; one certain signal cannot raise the band | 4.4 |
| 5 | Dead and mis-scaled SNAP factors (0.36 of the points) | 4.2 |
| 6 | State and national error rates wrong by 2–5 times | 4.6 |
| 7 | Element codes are not the Handbook's | 4.7 |
| 8 | Accuracy metric scores every medium as wrong; feeds promotion | 4.8 |
| 9 | SNAP model unmonitored (name mismatch); thresholds invented | 4.10 |
| 10 | Error-rate forecast is a series of 0s and 1s | 4.13 |
| 11 | Trees: unreproducible, dollars treated as probabilities, no holdout | 4.1 |
| 12 | Churn leakage and invented inputs | 4.12 |

---

## 6. Demonstration (Ran)

I copied `computeWeightedComposite`, `computeRiskBand`, `computeConfidence` and ran them with CCDF's weights (`ccdfErrorPrediction.service.ts:46–53`, threshold 0.6). Output:

```
composite 0    -> confidence 0.52
composite 0.1  -> confidence 0.56
composite 0.25 -> confidence 0.62
composite 0.5  -> confidence 0.72
composite 0.75 -> confidence 0.82
composite 0.99 -> confidence 0.916

CCDF (weights sum 1, high >= 0.6, medium >= 0.39)
  C01 certain (p=1.0), nothing else   composite 0.3   low    confidence 0.64
  C01 and C03 both certain            composite 0.58  medium confidence 0.752
  all four at 0.8                     composite 0.8   high   confidence 0.84
  unknown code ZZ9 certain            composite 0.05  low    confidence 0.54
```

Script: `demo.mjs` in the session scratchpad. It is a copy of the logic, not JAWN itself. I did not run the forecasting join; the 0-or-1 result is from reading the SQL (a join that multiplies rows before both counts).

---

## 7. What to keep

| Keep | Where |
|---|---|
| Fail closed on missing evidence | `unifiedRiskEngine.validateRiskEvidence` |
| Governed-model identity, digest, approval | `snapErrorPrediction.service.ts:101–120` |
| Trainer and reviewer differ; fairness and drift evidence | `modelPromotion.gates.ts` |
| Hold-out metrics, AUC, log loss, supervisor approval, staged coefficients | churn retraining, `mlPlatform.schema.ts` |
| Parameter schema validation with safe fallback | `churnPrediction.service.ts` |
| Honest `prior` vs `empirical` labels | `monitoredModels.config.ts` |
| Layered drift design | `driftDetection.service.ts` |
| Comparability notes on national rates | `snapNationalHistory.ts` |
| Statutory limits looked up from tables, skip-and-log on missing | `qcThresholds.loader.ts` |
| The dollar-error regression idea, if rebuilt from reproducible data | trees |

Do not carry forward: the confidence formula, the 0.05 default weight, the typed-in element probabilities, the element-code maps, the state band map, the accuracy metric, the tenant-less unique index.

---

## 8. What I need before writing a new version

I read "new version" as the next version of this report. Items for the replacement model are marked **(model)**. Tell me if you meant only one of them.

### 8.1 Code already in your uploads that I have not read

These need no new input from you; I can read them next.

| File(s) | Why it matters |
|---|---|
| `medicaid`, `tanf` (read only partly), `vita`, `wic`, `liheap`, `section8`, `sebt`, `phlCity` ErrorPrediction services | Their weights, thresholds and interaction functions; I read only CCDF, SSI, EITC |
| `fnsElementLookup.ts` (3 copies), `fns310Elements.service.ts` (70 KB) | The element specification and `riskWeight` values that `specRiskWeight` and the amplifiers use; needed to rebuild the element map |
| `deriveErrorDirection.ts` (2 copies) | Over- vs under-issuance logic; matters for dollars |
| `churnRetraining.service.ts` | The fitting code behind the best-designed loop |
| `fairnessAnalysis.service.ts` | What fairness is measured and how |
| `qcSnapErrorRates.routes.ts` | Whether state rates are served from a table or the wrong map |
| Five copies of `outcomeLabeler` | To see how the copies differ |
| `driftDetection.service.ts` remainder (about 2,000 lines) | Notification, trend history, outcome follow-ups |
| `qcCapabilityParityOutcomes.ts` and tests | What the tests actually pin down |
| `administrativeChurnIndex.service.ts` | Third churn-type scorer |
| Remaining 49 state trees in `snapQcTrees.ts` | Only if the trees are kept as a reference |

### 8.2 Code not in your uploads

| Needed | Why |
|---|---|
| `qcPer.schema.ts` | Defines `per_review_queue` (including `counts_as_qc_error`), `fns310_error_elements`, `qc_state_risk_coefficients`; the labels depend on it |
| `snapQualityControlRules.service.ts` | The FNS-310 flag logic (`detectFNS310RiskFlags`, `calculateComprehensiveRisk`) behind the points score |
| `pqaAuditor.service` (`scanForPaymentErrors`) | The "queue" step in the unified scan |
| `eligibility.schema.ts` (`cases`) and the `applicationData` shape | What facts exist at prediction time (leakage test) |
| `riskProfiles.ts` | Jurisdiction thresholds for the older scorers |
| Routes that call `predictSnapPaymentError` and `scanAndScore` | Whether callers bypass the governed-model gate |
| `model_versions` / evaluation schema; the code that writes churn parameters | The promotion path end to end |
| `qc_anomaly_thresholds` migration and seed | Source of the heuristic thresholds |
| `snapErrorRates.ts` seed data | State PERs by year, so I can compare against `STATE_BAND_MAP` |
| `MODEL_CARDS.md` | The stated basis for each weight |
| The Giannella tree source (PNGs or the code that produced them) **(model)** | To judge whether the trees can be rebuilt |

### 8.3 Data **(model)**

Nothing in the uploads lets anyone fit or test a model. The only dataset I found is labeled synthetic.

1. **Case-level QC review records** from completed Handbook-310 reviews: element findings with nature, responsibility and variance cause, error amount, active or negative, tolerance used, sample month, state. Several years if possible. This is the ground truth, and unlike the model's own queue it is an unbiased random sample.
2. **Disposition data**: reviewer determinations, federal re-review and arbitration outcomes. Needed to say what "error" means for a label.
3. **Sampling frame facts**: caseload universe, sample sizes under 7 CFR 275.11, so rates can be weighted properly.
4. **The pre-decision facts the eligibility system holds** at the time a prediction would be used. A model trained on facts known only after review would be unusable.
5. **Public FNS QC data**: published state error-rate tables FY2017–FY2024 (overpayment and underpayment) and, I believe, FNS public-use QC files. I would confirm the current location and layout before relying on either. Network access in this workspace is limited, so you may need to attach them.
6. **Parameters by year**: tolerance, maximum allotments, standard deduction, shelter cap, SUA, so features use the right year.
7. **Fairness inputs**: which demographic fields exist and may be used for monitoring.

### 8.4 Decisions only you can make **(model)**

1. What is the target: chance a sampled case has an error, expected dollars, or element-level findings?
2. Where does it run and for whom: reviewer prioritization, reviewer assist, state-level forecasting for the FY2028 cost-share tiers, or case-worker pre-checks?
3. Limits on use: no adverse action, no added verification burden on households (the JAWN registry already says so for some models).
4. One pooled model or one per tenant, and whether any tenant data may train another's model.
5. What "confidence" should mean in the new version: a calibrated probability with an interval, checked on a time-ordered hold-out.
6. Whether the answer may be a transparent checklist of known high-error elements rather than a fitted model, if data is thin.

---

## Files read

Read in full: `qcPredictionBase.ts`, `snapQcFeatureVector.ts`, `snapErrorPrediction.service.ts`, `featureEngineering.service.ts`, `qcWeightCalibration.service.ts`, `qcModelConfig.service.ts`, `qcOutcomeLabeler.service.ts`, `qcAccuracyReport.service.ts`, `modelPromotion.gates.ts`, `seedQcStateRiskCoefficients.ts`, `unifiedRiskEngine.service.ts`, `riskLogic.service.ts`, `riskScorer.service.ts`, `qcThresholds.loader.ts`, `snapNationalHistory.ts`, `predictiveAnalytics.service.ts`, `mlPipeline.service.ts`, `churnPrediction.service.ts`, `forecasting.service.ts`, `mlPlatform.schema.ts`, `monitoredModels.config.ts`.

Read in part: `driftDetection.service.ts` (health status, drift alert, thresholds, classification, QC confidence queries, accuracy report, PSI; not the whole 3,072 lines), `snapQcTrees.ts` (lines 1–260 and 3270–3372), `qcModelParityOutcomes.ts` and its test (first 60 lines), the CCDF / SSI / EITC wrappers (weights and parity function).

Earlier version kept as `PREDICTION_MODEL_REPORT_v1.md`.

---

## 9. Addendum (v2.1): what the SQL and seed files show

**Drive `0000_jawn_qc_baseline.sql` (read in full).** It is the QC sidecar baseline only: `qc_cms_connections`, `qc_case_batches`, `qc_batch_records`, `qc_tenant_api_keys` (scopes), `qc_results`, `qc_policy_control_thresholds`, `qc_submission_audit_log`, a restricted runtime role, and tenant row-level security keyed on `current_setting('app.tenant_id')`. It contains **no** `ml_models`, `prediction_history`, `per_review_queue`, `qc_state_risk_coefficients`, `model_versions` or `training_jobs`. So it does not settle the open column and index questions.
- Works: every table has a `tenant_id` and an RLS policy; this is the tenancy pattern the prediction tables lack.
- Wrong / notes: thresholds seed has `std_deduction` 20900 cents for households 1–3 (unverified against the FY2026/27 notices); `qc_results.risk_score` is an integer with no model version column, so a score cannot be traced to the model that produced it.

**Local `create-indexes.sql`.** `idx_prediction_entity_time` is `(entity_type, entity_id, created_at DESC)`, **non-unique and without tenant_id**. It says nothing about the unique `(entityId, predictionType)` index from the schema file; that stays unresolved.

**Local `seedPredictionHistory.ts`.**
- `prediction_history` does have a `tenant_id` column; the seed writes `'us'` for every row.
- It writes `prediction_accuracy = modelConfidence` (0.9, etc.). Confidence is stored in the accuracy column, so any report or drift check that reads `prediction_accuracy` is reading confidence, not accuracy.
- Demo rows use `Math.random()` drift and a made-up `sampleCount: 214`, model name `snap_error_v1_md_2017_2023`. These are labeled demo in metadata but sit in the same table the monitors read.
- Seeded `prediction` JSON uses `fnsElementAttribution`, consistent with section 4.1.

**Still needed:** the Drive migrations 0001–0018 and `rls-policies.sql` (to find the ML tables), and `qcPer.schema.ts`.
