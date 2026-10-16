# SNAP QC Prediction Model: How It Works and What Is Wrong With It

Prepared 2026-10-10 from the uploaded JAWN source files. Nothing here comes from running JAWN. It comes from reading the code. Where I ran something, the report says so.

File references use the short name of the uploaded file and the line number in that file.

---

## 1. Bottom line

The "model" is not one model. It is five layers stacked on top of each other, and the layers disagree.

1. A per-state decision tree, hand-copied from published images. It gives a dollar figure.
2. A set of additive percentage-point bumps (called LAM) on a base probability picked from the tree's dollar figure.
3. A separate 11-program element scorer: a weighted average of hand-set probabilities.
4. A "confidence" number that is a straight-line function of the risk score.
5. A learning loop (labeler, calibrator, promotion gates) meant to improve the weights from real outcomes.

The learning loop does not learn. At least four independent defects each break it. Without it, every number the model produces comes from constants someone typed in.

The weights and the confidence formula are the two defects you named. Both are confirmed below.

What can be kept: the shape of the tree idea (a dollar-error regression from FNS micro-data), the fail-closed behaviour on missing evidence, and the promotion gate's separation of trainer and reviewer. Section 7 lists these.

---

## 2. How the model works, step by step

### 2.1 The tree (SNAP only)

- `snapQcTrees.ts` holds one hand-written if/else tree per jurisdiction. There are 52 traversal functions registered (lines 3293–3353). Puerto Rico is not in the registry.
- Each tree is two levels deep. Each leaf returns a mean error in dollars and a sample count. Example from the Maryland tree: leaves of $111 (n=315), $50 (n=428), $71 (n=187), $8.30 (n=492).
- Inputs come from `snapQcFeatureVector.ts`: ratios such as earned income by household size, shelter-to-gross ratio, and benefit relative to maximum.
- A state with no tree gets a fixed national figure of $19, with `leafN: 0` (`snapQcTrees.ts:3276–3286`, `3362–3371`).
- The comments say the trees were read off the "Giannella" PNG renders of FNS QC micro-data, FY2017–2023.

### 2.2 From tree dollars to a band

`evaluateSnapPurePrediction` (`snapErrorPrediction.service.ts:140–157`):

- mean error ≥ $30 → high
- mean error ≥ $10 → medium
- otherwise low

The service-level path uses the same cut points as `treeThresholds {10, 30}`.

### 2.3 From band to a probability (the LAM layer)

`DEFAULT_SNAP_ERROR_GATE_CONFIG` in `snapErrorPrediction.service.ts`:

- Base probability by band: **low 0.05, medium 0.15, high 0.35**. Cap 0.95.
- About 25 additive "factor weights", each in percentage points. Examples:
  - eligibility-worker error rate very high +0.10
  - income volatility severe +0.10
  - procedural drift severe +0.10
  - missed appointments high +0.09
  - high-friction jurisdiction +0.08
  - household instability high +0.07
  - APT violation +0.07
  - FNS-310 flags: +0.03 per unique flag, pooled cap +0.10
  - element amplifiers: element 311 +0.05, 363 +0.04, 150 +0.04, "220/221" +0.03, "370–375" +0.03
- Thresholds that switch each factor on are in `lamThresholds` (lines ~383–400).

If the tree is unavailable, a fallback sets the base from fixed cent amounts (11100 / 5000 / 7100 / 230).

### 2.4 The eleven-program scorer (all programs, including SNAP elements)

`qcPredictionBase.ts` is the shared runtime.

1. `computeWeightedComposite` (lines 232–242): composite = Σ weight(code) × probability(code). A code with no weight gets **0.05** (line 239). Capped at 0.99.
2. An "amplifier" multiplies the composite (lines 145–149).
3. `computeRiskBand` (lines 244–251): high if composite ≥ threshold, medium if ≥ 0.65 × threshold, else low.
4. `computeErrorAmount` (lines 253–265): a step function. Composite ≥ 0.8 → one fixed dollar amount, ≥ 0.6 → another, ≥ 0.4 → another, else a floor. Never more than the benefit.
5. `computeConfidence` (lines 267–273): **0.52 + 0.4 × composite**, rounded to three decimals, capped at 0.92.

Each program has its own prior weights and threshold. They are hand-set. Examples:

| Program | Weights | Sum | High threshold |
|---|---|---|---|
| CCDF | C01 .30, C03 .28, C02 .24, C04 .18 | 1.00 | 0.60 |
| SSI | S02 .35, S01 .28, S03 .18, S04 .14, S05 .05 | 1.00 | 0.58 |
| EITC | X01 .40, X03 .25, X02 .20, X04 .15 | 1.00 | 0.48 |

The element probabilities that feed the composite come from `featureEngineering.service.ts`. In the live SNAP branch they are constants chosen by a person when a condition is true. They are not fitted.

### 2.5 Where cases get queued

`featureEngineering.service.ts` computes a separate signal score (`computeSignalRiskScore`, around line 1046) and writes cases scoring 35 or more to `per_review_queue` (`syncRiskQueueEntry`, around lines 1099–1137).

Two older scorers sit beside this and feed the same screens:

- `riskLogic.service.ts` — Rules A–D worth 45 / 30 / 15 / 10 points, and a three-stratum scorer (income .45, household .30, shelter .25).
- `riskScorer.service.ts` — a score per FNS element, averaged.

### 2.6 The learning loop

- `qcOutcomeLabeler.service.ts` — joins past predictions to `per_review_queue` outcomes, writes a label and an accuracy score, and has a `retrainModel` function.
- `qcWeightCalibration.service.ts` — blends hand-set weights with observed weights: `(n × empirical + 50 × prior) ÷ (n + 50)`. Runs only with 30 or more labeled predictions.
- `qcAccuracyReport.service.ts` — precision and recall.
- `modelPromotion.gates.ts` and `mlPipeline.service.ts` — require accuracy ≥ 0.95 by default, a different reviewer from the trainer, a fairness report, and a green drift status before a model version goes live.
- `snapErrorPrediction.service.ts` also has a "rolling confidence": prior 0.85, window 100, minimum 30, clamped to 0.5–0.95.

---

## 3. What is wrong, ranked

Each item says how I know. **Code** means confirmed by reading the cited lines. **Ran** means I ran a small script that copies the cited logic (`demo.mjs`, results below). **Unverified** means I could not confirm it from the uploads.

### A. The confidence number measures risk, not certainty (Code, Ran)

`qcPredictionBase.ts:271` — `0.52 + composite × 0.4`.

What this does:

| Composite risk | Reported confidence |
|---|---|
| 0 | 0.52 |
| 0.25 | 0.62 |
| 0.50 | 0.72 |
| 0.75 | 0.82 |
| 0.99 | 0.916 |

- Confidence rises with risk. A case the model thinks is very likely to be an error is labelled "more confident" than a case it thinks is clean. Confidence in a prediction should say how sure the model is, whichever way it points.
- It uses no information about the model's reliability: no sample size, no backtest, no data quality.
- A case with no signals at all still reports 0.52. A case with an unknown element code reports 0.54.
- The cap of 0.92 never applies. The largest possible composite is 0.99, which gives 0.916.
- The number is stored in `prediction_history.confidence` (line 205) and shown as if it were a measured property.

The SNAP service has a second number with the same name (rolling confidence, section 2.6). It starts at a prior of 0.85 before any data and moves with the accuracy figure from item D, which is itself flawed. The two are not comparable, and neither is calibrated.

### B. The weights are not weights of anything (Code, Ran)

1. **They are typed in.** Every program's weights are literals in the service file. The comments call them "Bayesian priors", but no prior distribution is defined. They are numbers with a citation attached.
2. **A single certain signal can never raise the band.** CCDF: element C01 at probability 1.0 and nothing else gives a composite of 0.30, which is **low** (high needs 0.60, medium 0.39). Two certain elements give 0.58, which is medium. Only all four elements firing at once gives high. The weights sum to 1, so the composite is an average, and an average of mostly-zero signals is always low.
3. **Unlisted codes carry 0.05.** If an element code has no weight, it still contributes 5% of its probability (`qcPredictionBase.ts:239`). A typo or a new code silently gets a weight.
4. **Two different weighting schemes disagree.** The SNAP LAM layer adds percentage points. The program scorer multiplies by weights that sum to 1. Neither is derived from the other.
5. **Dead weight in the SNAP layer** (see item C): about 0.36 of the percentage points can never be added.

### C. Five SNAP factors can never fire (Code, grep-confirmed)

I listed every field `predictSnapPaymentError` reads from the feature object and counted mentions in the code that builds it (`featureEngineering.service.ts`).

| Field the predictor reads | Mentions in the feature builder | Effect |
|---|---|---|
| `daysSinceRecertification` | 0 | procedural drift (+0.10 / +0.05) never fires |
| `daysUntilCertExpiry` | 0 | cert expiry (+0.04) never fires |
| `processingLatencyDays` | 0 | processing latency (+0.06 / +0.03) never fires |
| `missedAppointmentsLast12Mo` | 0 | missed appointments (+0.09 / +0.05) never fires |
| `householdInstabilityScore` | 5 (present) | **scale mismatch**, below |

The four absent fields fall back to a default (0, or 999 for expiry) that sits on the safe side of the threshold. The factor is silently off. Nothing logs it.

**Scale mismatch.** The builder produces `householdInstabilityScore` on a 0–1 scale (`featureEngineering.service.ts:525–535`: an average of three values each between 0 and 1). The predictor compares it against thresholds of **7 and 4**, documented as "score 0–10" (`snapErrorPrediction.service.ts:254–255`, `383–384`, `1731–1741`). The score cannot reach 4. The +0.07 and +0.04 factors never fire.

Together these remove up to 0.36 of the percentage-point range the weights were meant to cover, with no error anywhere. A passing test suite would not catch it. The parity test fixtures (`qcModelParityOutcomes.ts`) pass pre-made feature vectors that skip the builder.

### D. The learning loop is broken in four places (Code)

1. **The labeler reads the wrong field.** `retrainModel` reads `prediction->'elements'` (`qcOutcomeLabeler.service.ts:303`). The runtime stores the result under `fnsElementAttribution` (`qcPredictionBase.ts:188`). There is no `elements` key in the stored prediction. The retrain function therefore sees zero elements for every row and learns nothing.
2. **The calibrator counts the wrong thing.** `nErrors = errorRows.length` (`qcWeightCalibration.service.ts:244`) counts element rows, not error cases. A case with four elements counts four times. The prior is meant to be worth 50 cases (N_PRIOR = 50), but 13 error cases with four elements each already outweigh it. The prior fades about four times too fast.
3. **The calibrator only looks at errors.** It averages each element's input probability in confirmed-error cases, then normalizes (lines 259–285). It never compares against non-error cases. An element the model always scores high gets the biggest weight whether or not it predicts anything. It also measures what the model already believed, not whether the element caused the error. This is a feedback loop on the model's own inputs.
4. **Two competing writers.** The calibrator writes to `programRules`. `retrainModel` writes `weight.<code> = errors / total` to `ml_models.parameters`. I found no reader of the second in the files I have. The two results are never reconciled. (The absence of a reader is **unverified**: it may be in a file I do not have.)

### E. The accuracy metric is wrong, and it feeds the promotion gate (Code)

`qcOutcomeLabeler.service.ts:201–205` scores a prediction 1.0 only when:

- band = high and a QC error was found, or
- band = low and no error was found.

Everything else scores 0.0. That means:

- **Every medium-band prediction is wrong by definition**, whatever happens.
- A high-band prediction on a case with no error scores 0.0, correctly. A low-band prediction on a case with an error scores 0.0, correctly. But the metric collapses three classes to a two-class score and hides which way it fails.
- The score depends on the share of reviewed cases with no error. If most cases are clean, a model that predicts "low" for everyone scores high without finding anything. The gate demands 0.95 (`mlPipeline.service.ts:145`). That can be met by predicting no errors, and each medium-band prediction pulls the score down. The metric rewards a model for not using its middle band. (I did not compute the real share of clean cases; there is no outcome data in the uploads.)

`qcAccuracyReport.service.ts:136–137` calls `confirmedErrors ÷ labeledCount` "precision" and `confirmedErrors ÷ totalPredictions` "recall". Neither is correct:

- Precision is the share of *flagged* cases that were errors. This formula uses all labeled cases, flagged or not. It is the error rate.
- Recall is the share of *actual errors* that were flagged. This formula divides by total predictions. It is again an error rate, over a different denominator.

### F. The labels come from the model's own queue (Code, logic)

Outcomes join `prediction_history` to `per_review_queue` (`qcOutcomeLabeler.service.ts:208, 228`). The model itself decides which cases enter that queue (`featureEngineering.service.ts`, cases scoring 35 or more). So the labeled set is mostly cases the model already flagged.

- You cannot measure missed errors (recall) from cases that were never reviewed.
- Accuracy measured here describes the flagged slice only.
- This is selection bias with a feedback loop: flag more, review more, label more of what you flagged.

The unbiased label source is the **federal random QC sample** (the 7 CFR 275.11 sample and its Handbook 310 reviews). That is exactly the data a QC platform holds. The model as written does not use it.

### G. The state-level numbers contradict the repo's own data (Code, cross-file)

`snapErrorPrediction.service.ts:2099–2155` (`STATE_BAND_MAP`) labels its `qcErrorRate` values as "FY2022 state payment error rate ... approximate", with a range of 2.9%–9.5% and a national default of 6.5% (lines 2376, 2388).

`snapNationalHistory.ts` in the same repo says:

- FY2022 national payment error rate was **11.54%** (lines 211–227), not 6.5%.
- FY2022 outliers: Maryland **35.56%**, Oregon **22.99%**, Tennessee **19.79%**, North Carolina **19.07%**.
- FY2023: Alaska **60.37%**, New Jersey **35.70%**, Delaware **22.80%**, South Carolina **22.57%**, DC **20.26%**.

The band map has Maryland at 6.9%, Oregon at 5.4%, Alaska at 6.5%, New Jersey at 6.2%. No state in the map is above 9.5%. These are not approximate; they are wrong by a factor of two to five for the states the repo itself names. The 11.54% and 11.68% national figures and the named outliers match my recollection of the published FNS tables. I did not re-check them on the web in this pass.

Consequences: `geoRiskBand`, the "strict verification" flag and the state banding feed the SNAP probability, and the thresholds (8% / 4%) were set against figures that are too low. Most states look "medium" or "low" that were not.

### H. Several FNS element codes are wrong (Code, checked against the Handbook text)

I checked the codes against `FNS_Handbook_310_text.txt` (the October 2021 edition I have).

| Where used | Code | What the code calls it | What the Handbook says |
|---|---|---|---|
| LAM amplifier (`snapErrorPrediction`) | 220 / 221 | "net income computation" | 221 is **Real Property**. Element 220 does not exist. Net income is 372 (combined net income) |
| LAM amplifier | 370–375 | "ABAWD work requirements" | 371 = Combined Gross Income, 372 = Combined Net Income. Work and time-limit elements are 160–166 |
| `featureEngineering.service.ts:581` | `'150','220','221','E01'` | household composition / income | 150 is correct. 220 does not exist. 221 is Real Property |
| `riskScorer.service.ts:58–67` | `AA-Shelter` → **311** | shelter | 311 is **Wages and Salaries**. Shelter is 363 |
| `riskScorer.service.ts` | 120, 121, 110, 112, 200, 210, 215, 300, 305, 310, 315, 400, 410, 420 | various | None of these is a Handbook element. 120 is a section title (Objectives). 130 is Citizenship, not unearned income |

The codes 311, 363 and 150 in the `fns310ElementMultipliers` and amplifiers are correct. The `E01`–`E22` codes are JAWN's internal taxonomy, not FNS codes, and the code comments sometimes mix the two.

Result: a shelter error scores as a wage error, a real-property error is treated as a net-income error, and ABAWD risk is attached to income totals. The risk shown for "the top error elements" is mislabeled.

### I. Smaller defects (Code)

- `riskScorer.service.ts:284–290`: overall risk is the **mean** of element scores. Adding a low-risk element lowers the overall score. A case with one critical element and four trivial ones averages out as low. Also `requiresHitlReview` and `variance_detected` are hard-coded `false` (lines 296–297).
- `riskScorer.service.ts:98–100`: the weight cache is never cleared. A cached final weight is returned as if it were the base weight, with no multiplier.
- `riskLogic.service.ts:211–212`: Stratum A flags a case when benefit is below 20% or above 150% of total income. SNAP benefit goes *down* as income goes up, so a household with very low income and a normal benefit is flagged. That band has no basis in the benefit formula.
- `riskLogic.service.ts:249`: "large household" is 4.8 or more members (2 × the median of 2.4). That is a rule of thumb, not a QC finding.
- `unifiedRiskEngine.service.ts:206–213`: `shouldBlockForHITL` always returns `blocked: false`. The code then branches on `hitlGate.blocked` (lines 339–403) as if it could be true. That path is dead except in the "evidence missing" early return.
- `unifiedRiskEngine.service.ts:316–329`: the "queue" step calls `scanForPaymentErrors({ limit: 1 })` and looks for this case in a batch of one. It will almost never find the case.
- `unifiedRiskEngine.service.ts:305–308`: bands at 25 / 50 / 75 and a QC trigger at 75 sit beside `featureEngineering`'s queue at 35 and `perQueue` at 40. Three different thresholds mean three different answers to "is this case high risk".
- `qcThresholds.loader.ts:241`: percent thresholds are parsed with `parseInt`, so 7.5 becomes 7.
- `snapQcFeatureVector.ts:333`: standard deduction 193 for a 1–3 person household, labelled FY2024. I recall the FY2024 figure as $198, not $193. **Unverified.** Check against the USDA COLA table. Line 345 uses a fixed shelter constant of 649 for all cases.
- `snapQcFeatureVector.ts`: missing or invalid inputs become 0 through `safeNum`. A case with no income data looks like a case with zero income, and the tree puts it in a leaf.
- `qcPredictionBase.ts:219–225`: any exception returns "unavailable, confidence 0" and logs. That is the right choice for a missing case, but it also swallows programming errors such as the `elements` key mismatch. Nothing alerts on the rate of "unavailable" results.

### J. Structural problems with the tree (Code, partly unverified)

- **Dollars become probabilities.** The tree outputs mean error dollars per case. The code cuts those at $10 and $30 and then maps the band to a base *probability* of 0.05 / 0.15 / 0.35. There is no model of why a leaf with a $30 mean should have a 35% chance of error. These are unit changes with no derivation.
- **Provenance.** The trees were copied by hand from images. There is no data or script in the uploads to reproduce them. Thresholds and leaf values cannot be checked.
- **Training period.** FY2017–2023 includes the FY2020–2021 waiver years and the emergency-allotment period, when benefit levels and error patterns were unusual. The history file itself says state-level data from FY2020–2021 is unreliable.
- **Depth.** Two levels. Each leaf has one number. The leaf says nothing about which element is wrong.
- **Coverage.** Puerto Rico has no tree and no unit-mode config. It gets the $19 national value, which lands in "medium".
- **No holdout.** There is no test that the trees predict anything on data they were not built from. I did not find any such evaluation.

### K. What I could not check

- Whether anything outside the uploaded files writes `elements` into the prediction record (this would change item D1).
- Whether a reader of `ml_models.parameters` exists (item D4).
- Whether any route calls `predictSnapPaymentError` without the governed-model gate. `grep` shows it is referenced from only two files in the uploads (`snapErrorPrediction.service.ts` and `driftDetection.service.ts`). The routes are not among the files I have.
- The remaining programs (TANF, Medicaid, VITA, WIC, LIHEAP, Section 8, SEBT, PHL): I read the CCDF, SSI and EITC thin wrappers and the shared runtime they use. The same defects A and B apply to all programs that call `runProgramPrediction`. I did not read each program's interaction function line by line.
- The synthetic workbook and the capability manifests.

---

## 4. Demonstration (Ran)

I copied `computeWeightedComposite`, `computeRiskBand` and `computeConfidence` and ran them with CCDF's weights (`ccdfErrorPrediction.service.ts:46–53`, threshold 0.6). Output, unedited:

```
confidence vs composite (maxConfidence 0.92):
 composite 0    -> confidence 0.52
 composite 0.1  -> confidence 0.56
 composite 0.25 -> confidence 0.62
 composite 0.5  -> confidence 0.72
 composite 0.75 -> confidence 0.82
 composite 0.99 -> confidence 0.916

CCDF (weights sum 1, high>= 0.6, medium>= 0.39)
  C01 certain (p=1.0), nothing else      composite 0.3   low     confidence 0.64
  C01 and C03 both certain               composite 0.58  medium  confidence 0.752
  all four at 0.8                        composite 0.8   high    confidence 0.84
  unknown code ZZ9 certain               composite 0.05  low     confidence 0.54
```

The script is `demo.mjs` in the session scratchpad. It is a copy of the logic, not JAWN itself.

---

## 5. What is worth keeping

- **Fail closed on missing evidence.** `unifiedRiskEngine.validateRiskEvidence` treats missing facts as "manual review required", not "low risk". This is the right pattern.
- **Governed-model gate.** `isGovernedModelFor` requires a matching digest, approval and active status before a model is used.
- **Trainer and reviewer must differ** (`modelPromotion.gates.ts`), and the fairness and drift evidence requirements.
- **`onConflictDoNothing` on prediction writes**, so one case does not receive two labels.
- **The idea of a dollar-error regression from FNS micro-data**, if rebuilt from data we can reproduce.
- **The national history file** (`snapNationalHistory.ts`) is careful about comparability (FY2017 method change, COVID waiver years, tolerance by year). It is more reliable than the model that sits beside it.

---

## 6. What this means for qc-platform

I have not changed any qc-platform code for this request.

1. Do not port the confidence formula, the 0.05 default weight, or the typed-in element probabilities.
2. Do not port the element-code maps. Rebuild them from the Handbook text in `reference-extracts/`, where 311 is wages and 363 is shelter.
3. Do not port the state band map. Use the FNS tables.
4. Port the pattern of fail-closed evidence checks, and the governance gates, after fixing the accuracy metric.
5. The right training labels already exist in the platform: completed Handbook-310 reviews of the random QC sample. They avoid the selection problem in item F. The platform records findings by element code and dollar amount, which is the target the tree was trying to approximate.
6. Any new predictor needs real historical review data first. The only dataset in the uploads is labeled synthetic.

---

## 7. Open questions for you

1. What real historical QC review data (case-level, with element findings) could the platform legally use, and for which states?
2. Do you want a rebuilt predictor to be a plain, reproducible model (for example, logistic or gradient-boosted on case features, with calibration and a holdout), or a ranked checklist of known high-error elements for reviewers?
3. Should the fixes in section 3 be made to a JAWN copy for reference, or only avoided in qc-platform?

---

## Files read

Read in full: `qcPredictionBase.ts`, `snapQcFeatureVector.ts`, `snapErrorPrediction.service.ts`, `featureEngineering.service.ts`, `qcWeightCalibration.service.ts`, `qcModelConfig.service.ts`, `qcOutcomeLabeler.service.ts`, `qcAccuracyReport.service.ts`, `modelPromotion.gates.ts`, `seedQcStateRiskCoefficients.ts`, `unifiedRiskEngine.service.ts`, `riskLogic.service.ts`, `riskScorer.service.ts`, `qcThresholds.loader.ts`, `snapNationalHistory.ts`, `predictiveAnalytics.service.ts`, `mlPipeline.service.ts`.

Read in part: `snapQcTrees.ts` (lines 1–260 and 3270–3372 of 3372; the DC, MD and AR trees and the registry and fallback, not the other 49 trees), `qcModelParityOutcomes.ts` and its test (first 60 lines), the CCDF, SSI and EITC wrappers (weights and parity function only).

Not read: the other program services, `churnPrediction`, `forecasting`, `driftDetection` beyond grep, `mlPlatform.schema.ts`, `monitoredModels.config.ts`, the capability manifests.

---

## 8. Addendum: churn, forecasting, schema, drift monitoring (read 2026-10-10)

Files: `churnPrediction.service.ts`, `forecasting.service.ts`, `driftDetection.service.ts` (read the health, alert, drift, PSI and accuracy sections, not all 3,072 lines), `mlPlatform.schema.ts`, `monitoredModels.config.ts`. Each item says what is wrong and, separately, what works.

### 8.1 Churn models (disenrollment and recidivism)

**What works**
- A real logistic regression (sigmoid of a weighted sum). Honest in the model registry: "calibrated priors ... not trained on JAWN data" (`forecasting.service.ts:523`).
- Stored parameters are validated with a schema before use, and a bad set falls back to the priors with a warning, not NaN (`churnPrediction.service.ts:39–67, 264–287`).
- A retraining history table with a 20% holdout, AUC, precision, recall, log loss, and a supervisor approval gate with staged coefficients (`mlPlatform.schema.ts:230–276, 395–424`). This is the best-built learning loop in the codebase.
- Missed-appointment counts come from two real tables and are de-duplicated.

**What is wrong**
1. Coefficients are typed in (`:149–182`). Burden coefficients are all 0, so those five inputs do nothing until retrained.
2. **Trained weights load on any 100 labels.** The count of 100 is over all of `prediction_history` (`:211–227`), not churn rows, not per tenant. SNAP QC labels can switch on churn weights that were never trained.
3. **One weight set per server process**, shared across tenants (`:194`). In a white-label platform that means one tenant's data can set another's coefficients.
4. Invented inputs: when no certification end date exists, days-to-expiry is `365 − (daysActive mod 365)` (`:809–811`). "Denial date" is the case submission date (`:960–962`). `hasChildren` is true for any household over 2 people (`:965–967`).
5. `timesRenewed` and `priorApprovals` count all the household's cases for the program, including the current one (`:756–763`). That is leakage, and "No prior renewal history" can never fire for a household that has this case.
6. A hard-coded income limit `1580 + (size − 1) × 433` (`:971`). Neither number matches a single year's 130%-of-poverty line as I remember it (the base looks like FY2024 130%; the step looks like a 100% step). **Unverified.** It ignores state broad-based categorical eligibility. `qcThresholds.loader.ts` exists to replace such constants and this file does not use it.
7. `confidence` is stored as the score itself (`:897, 1008`). In the QC services it is `0.52 + 0.4 × composite`. Same column, two meanings.
8. Outcome accuracy is `1 − |score − outcome|` (`:1057`). It is stored beside the QC "accuracy" from section 3E, which is a different formula. Both are compared against the same alert thresholds (0.73–0.82).
9. `recordOutcome` labels only the latest row for a case, and the unique index (8.3) allows only one row per case and type.

### 8.2 Forecasting

**What works**
- Plain, inspectable method: exponential smoothing (α = 0.3), a straight-line fit, a seasonal factor, no hidden dependencies.
- Jurisdiction filtering is parameterised and upper-cased consistently (`:120–133`).
- Failure to store a forecast does not break the forecast (`:481–486`).
- The error-rate forecast clamps to 0–1.

**What is wrong**
1. **The daily "error rate" is always 0 or 1.** `getDailyErrorRates` joins cases to `error_reports` on the calendar date, then divides `COUNT(e.id)` by `COUNT(c.id)` (`:163–173`). The join repeats each case once per error, so both counts equal cases × errors. On any day with at least one error the rate is 1.0; with none it is 0. The forecast is a smoothed series of 0s and 1s. It also pairs errors with cases that merely share a date, not the cases the errors belong to.
2. It is not a payment error rate. The federal rate is dollar-weighted, from the random QC sample (7 CFR 275.21). This is a count ratio of whatever is in `error_reports`.
3. Seasonal factors are made up and absolute (January 0.85, December 1.18, `:42–55`). They multiply a projection that already carries the current level, so a forecast made in October (factor 1.08) for December applies 1.18 on top of a level that already includes 1.08. Only the caseload forecast uses them.
4. Missing days become 0 (`:203–219`). A gap in the data looks like zero volume and pulls the smoothed level down.
5. Intervals are ±1.28 standard deviations of the last 30 raw days, constant for every horizon day (`:96–107`). Historical points show lower = upper = forecast. Nothing here is a prediction interval.
6. The backlog series counts only cases submitted in the last 90 days that are still pending (`:186–196`). Older backlog is invisible. Trend labels call rising caseload "worsening".
7. No backtest anywhere. Registry text says "Trained on live tenant data" (`:537`); the code fits no parameters except a line through 90 points.

### 8.3 Schema (`mlPlatform.schema.ts`)

**What works**
- Clear tables for predictions, outcomes, fairness reports, retraining history, hold-out metrics, drift follow-ups.
- Fairness reports store aggregated strata only, not individual scores, with a stated access restriction.
- The model performance table keeps train and hold-out figures separately.

**What is wrong**
1. **The uniqueness rule has no tenant in it.** `idx_prediction_history_entity_type_unique` is on `(entityId, predictionType)` (`:55–58`). Case 123 in two tenants collides, and `onConflictDoNothing` silently drops the second tenant's prediction and its label. A white-label platform cannot use this.
2. **One prediction per case and type, ever.** The first score is frozen at intake; a label arrives months later after the case has changed. You cannot score the same case at two points in time or compare versions.
3. **Two different column sets for `ml_models`.** The schema has `name`, `accuracy`, `last_trained_at`. `mlPipeline.service.ts:299–303` and the labeler comments read `model_name`, `training_metrics`, `last_retrained_at` by raw SQL. One of those queries fails on a given database. Which one is live: **unverified** (the database inventory zip in the uploads could settle it).
4. `prediction.confidence` is a bare `real` with no definition; `predictionType` and `modelName` are free text.

### 8.4 Drift monitoring

**What works**
- Several layers: rolling accuracy, input-distribution drift (mean shift in standard deviations, variance ratio), PSI, an outcome-starvation check, and a seven-day follow-up that compares error rates after an alert.
- Drift alerts need minimum samples (10, 20 or 30) before they say anything.
- PSI handles empty bins and constant features (`:2652–2695`).
- Alerts are written to the audit log and sent to named roles. The registry is database-driven with a static fallback.
- Models are labeled `prior` until empirical metrics exist, so the badge does not claim validation.

**What is wrong**
1. **The SNAP model is never monitored.** The registry uses the name `snap_error_v1_base` (the version string). Predictions are written under `SnapErrorPredictionModel` (`snapErrorPrediction.service.ts:1446`). Health and drift queries filter on the registry name, find no rows, and report `no_data` forever. The follow-up check uses the right name (`driftDetection.service.ts:1693`), so the two halves disagree.
2. **One monitored churn feature never exists.** Monitoring looks for `daysToCertExpiry` (`:646`). The churn model stores `daysUntilCertExpiry` (`churnPrediction.service.ts:899`). The query returns zero rows and the check reports "insufficient data" every time.
3. **Alert thresholds are invented.** 0.74–0.77 is "stated confidence 0.85 × 0.9" (`monitoredModels.config.ts:14–16, 88, 121`), and the SNAP registry text says the 0.85 is "a prior estimate; not empirically validated on holdout data". The result is compared against an accuracy figure built from the flawed formulas in sections 3E and 8.1. A green light means nothing. And that light feeds the promotion gate (`mlPipeline.service.ts:109–157`).
4. **QC confidence drift tracks risk.** Because confidence is `0.52 + 0.4 × composite`, "confidence drift" for QC models is composite-score drift, which is a fine input-drift signal but is named and thresholded as if it measured reliability (`:696–700, 1003–1005`).
5. PSI with 10 equal-width bins on as few as 5 samples (`:2652`) is unstable. The 0.1 and 0.2 cut-offs assume large samples. On a PSI of 0.2 the code lowers the churn retraining threshold by 20% automatically.
6. The drift check on SNAP inputs assumes the five features it watches exist in `features`. Four of the SNAP predictor's own inputs do not exist (section 3C), which this monitor cannot see.

### 8.5 Updated summary of what works across the whole codebase

| Works | Where |
|---|---|
| Fail closed on missing evidence | `unifiedRiskEngine.validateRiskEvidence` |
| Governed-model identity and digest check | `snapErrorPrediction.service.ts:101–120` |
| Trainer and reviewer must differ; fairness and drift evidence required | `modelPromotion.gates.ts` |
| Holdout metrics, AUC, log loss, supervisor approval, staged coefficients | churn retraining + `mlPlatform.schema.ts` |
| Parameter schema validation with safe fallback | `churnPrediction.service.ts` |
| Honest provenance labels (`prior` vs `empirical`) | `monitoredModels.config.ts` |
| Multi-layer drift design (accuracy, distribution, PSI, starvation, follow-up) | `driftDetection.service.ts` |
| Careful national history with comparability notes | `snapNationalHistory.ts` |
| Plain, transparent smoothing and trend math | `forecasting.service.ts` |

The structure around the models is better than the models. Governance, approval, fairness and drift scaffolding are worth porting after the data and metrics underneath them are fixed.

### 8.6 Still not read

`driftDetection.service.ts` in full (about 2,000 lines of routing, notification and trend-history code), `churnRetraining.service.ts` (the fitting code itself), `churnTracking`, `administrativeChurnIndex`, and the other eight program services line by line.
