# Predictive workflow register for qc_platform

## Current executable verification

Run `source scripts/replit_env.sh && npm run test:predictive`. This command
type-checks both applications, runs the isolated stored-review/API regressions
and Python guards, and then runs the signed-in browser journeys serially.

| Capability                     | Classification                                  | Current implementation and verification boundary                                                                                                                                                                                                                                                              |
| ------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| General and element candidates | Learned rule-list classification                | Production closed-review label loader; earlier complete years for fitting, next year for validation, latest year for final evaluation. Every one of 53 elements receives a candidate or a counted, explained no-result. Element targets are that element's findings, not any-error labels.                    |
| Candidate governance           | Deterministic authorization and evidence checks | Versioned immutable files, stored evaluation evidence, owner decision notes, approval/rejection and scope-specific switch-off. Training does not activate a model. Busy or failed publication is recorded without replacing approved artifacts.                                                               |
| Monitoring                     | Deterministic evaluation of learned models      | Exact approved file and digest evaluated on eligible later closed QC findings. Unknown element outcomes, unsupported times and unavailable artifacts are explicitly unmeasured. Worker correction answers are not independent accuracy outcomes. No invented linkage between eligibility-system and QC cases. |
| Error-rate planning            | Historical-count forecasting, not fitted ML     | Last-month and pooled-window methods compared on identical rolling targets using absolute error, including zero-error months. Current partial months are excluded. A Wilson interval describes an observed sample, not future prediction uncertainty or an official payment error rate.                       |
| Review-intake planning         | Historical-count forecasting, not fitted ML     | Last-month and three-month methods use complete calendar months and matching forecast horizons. Missing and stale history are explicit.                                                                                                                                                                       |
| Fairness and other summaries   | Deterministic analytics/reporting               | Descriptive comparisons are not a separate learned prediction model. They do not rewrite the trained rules.                                                                                                                                                                                                   |

Verification uses explicit, disposable fabricated review histories and test-only
dated policy inputs approved for this code verification. Those dated values are
not claims about historical federal policy and are never installed as product
policy. Independently expected confusion counts and monthly totals are asserted
in `test/predictive_workflows.test.ts` and `test/predictive_forecasts.test.ts`.
Browser journeys cover owner governance and both forecasts at phone, tablet and
desktop widths using password/passkey sign-in and server-created sessions.
The worker-response independence check uses a provider-provisioned staff
service fixture; it does not claim to verify a live external identity provider.

These checks establish workflow behavior, not effectiveness on agency records.
No production database, deployed model, national accuracy, automatic activation,
automatic retraining or real-data effectiveness study is verified by this run.
Public-use QC-verified figures are not interchangeable with certified
pre-review inputs.

## Historical planning and research register

The remaining material records earlier planning and research, not current
implementation status, current approval requirements or execution evidence.
In particular, its draft gates, old model counts, percentage-error selection
criterion and general-only monitoring description are superseded by the
executable workflow above. Retained source and data provenance is not a new
effectiveness claim.

Started 2026-10-14. Every model in the platform follows the 16 steps of the ml-pipeline skill. Seeded runs test the code only and support no accuracy claim. A real run uses the same code on a State's random QC sample labels.

## Models in the platform

| #   | Model                                                      | Code                                  | Spec item              | Status                                                                                                                                                                                                                                                                                                                                          |
| --- | ---------------------------------------------------------- | ------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | Extra check list: case-level rule list                     | server/domain/second_look_train.ts    | X-16.1, X-16.3, X-16.4 | Built. Seeded run passes sample, accuracy, availability, hold-out, health, separation. Fairness gate fails on County 05. The trainer's fairness rewrite stage was removed 2026-10-16 (Graham); fairness is a report only.                                                                                                                       |
| M2  | Extra check list: one rule list per FNS 380-1 element code | server/domain/second_look_elements.ts | Pre-approval flags     | Built. Seeded run (200 errors per code, 70,667 households): 4 of 53 codes have a rule.                                                                                                                                                                                                                                                          |
| M3  | Fairness by group                                          | server/domain/second_look_fairness.ts | X-16.3                 | Built. Report by group only; it never changes the rules and never blocks go-live (2026-10-16). Measures: false-flag rate first (error-free cases flagged), then recall, precision, unavailable rate. Fisher exact test, Holm correction over every test run, minimum difference 5 points. Cases with no group value are shown and not compared. |
| M4  | Accuracy tracking over time                                | server/domain/model_monitoring.ts     | X-16.2                 | Built. No seeded rehearsal over many months yet.                                                                                                                                                                                                                                                                                                |
| M5  | Error-rate forecast                                        | server/domain/error_rate_forecast.ts  | X-16.7                 | Built. Three methods, back-test, Wilson range. Needs a rehearsal on 36 months.                                                                                                                                                                                                                                                                  |
| M6  | Recalibration gate                                         | none                                  | X-16.5                 | Not built.                                                                                                                                                                                                                                                                                                                                      |
| M7  | Pre-approval element flags in the case workflow            | server/domain/pre_approval.ts         | Pre-approval flags     | Built (task 246), 9 tests pass. Advice only. Seeded evidence, no accuracy claim. Web page `/pre-approval`.                                                                                                                                                                                                                                      |

## Step status (all models)

| Step                                                         | Status                                                                                                                  |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| 1 Data inspection                                            | in progress. Seeded: 12,004 households, 544 error records. Real: USDA public QC database, 113,318 reviews (section D2). |
| 2 EDA                                                        | todo                                                                                                                    |
| 3 Define the prediction problem                              | drafted below, waiting for Gate A                                                                                       |
| 4 to 8 Cleaning, engineering, split, features, preprocessing | done for M1 and M2 in code (time split: FFY2023 train, FFY2024 validation, FFY2025 hold-out). Not yet written up.       |
| 9 to 12 Baseline, training, tuning, evaluation               | done for M1 and M2 on seeded labels. Baseline is flagging at random at the same rate.                                   |
| 13 Error analysis                                            | M1 County 05 diagnosed. M2 pending.                                                                                     |
| 14 Final test                                                | not run for any model. The hold-out is read once, at promotion.                                                         |
| 15 Deployment                                                | only on request                                                                                                         |
| 16 Monitoring and retraining                                 | M4 covers M1. Others pending.                                                                                           |

## Gate A contracts (draft, not approved)

M1 Extra check list. Target: the sampled case has a payment error of any direction found by the final QC result. Unit: one certified SNAP case in a sample month. Time: scored at certification. Inputs: the 19 case features available at certification. Metric: precision with Wilson interval against the random-flag baseline, plus recall and error dollars caught. Constraint: advisory only, never used for eligibility or benefit amounts.

M2 Element codes. Target: the case has an error in FNS 380-1 element X (one test per code, 53 codes). Time: before approval, at application, recertification or a reported change, while the worker can still fix the case. Metric: precision and lift at a 3.1 interval width (0.05 split over 53 codes). Constraint: never delays the 30-day processing standard (7 CFR 273.2). Codes without a rule are listed with the reason.

M5 Forecast. Target: next month's case error rate. Unit: State, month. Metric: mean absolute percentage miss in a rolling back-test, with a Wilson range. Constraint: weak evidence at 4 or fewer usable months.

M4 Monitoring. Target: precision of reviewed flagged cases per month against the precision the approval evidence stated. Levels: warning and alert.

M6 Recalibration. Target: decide when a list must be retrained. Triggers: alert level held for a set number of months, or drift in inputs. Not defined yet.

## Gates

- Gate A: pending
- Gate B: pending
- Gate C: pending
- Gate D: pending

## D2. Real data: USDA SNAP Quality Control Database, public-use files (added 2026-10-16)

Source: USDA FNS, SNAP QC Database, Ag Data Commons (public domain). FY2020 period 1 (Oct 2019 to Feb 2020), FY2021, FY2022, FY2023. Technical documentation for each year is kept beside the files. Build script: `ml_pipeline/build_public_qc.py`. Profile: `ml_pipeline/data_profile.json`. The data files are not in git (65 MB); SHA-256 of each download:

- Full hashes of the four data files and four technical documents: `ml_pipeline/public_qc_sha256.txt`.

Facts from the FY 2023 technical documentation that decide the design:

1. RAWBEN is "Reported amount of SNAP benefits that the unit was certified to receive during the sample month". It is the State's certified allotment, so the `rawben_rel_max` feature must read the authorized amount (fixed in commit 6e9b7a7).
2. AMTERR is "the difference between the benefits the State authorized and the benefits the State should have authorized". STATUS is 1 correct, 2 overissuance, 3 underissuance.
3. Ineligible cases (STATUS 4), cases of unknown eligibility, and overissuances at or above the reported benefit are dropped from the public file. A model trained on it never sees an ineligible case.
4. The income and deduction amounts are the QC reviewer's verified figures: USDA matches its calculated benefit to "the raw benefit adjusted for the error amount". The platform scores the certified figures before review. Training on verified figures and scoring certified ones is a mismatch to handle at step 3.

Profile (113,318 reviews, 817 columns common to all four files, 32 sample months, all States): ANY_ERROR (STATUS 2 or 3, any size) is 37.6%. The guard listed no leakage suspects, but STATUS, AMTERR, FSBEN, and every E_FINDG, ELEMENT, NATURE and cause column are outcomes of the review and must never be inputs.

- Figure 01_missingness.png: 5 of 20 columns have missing values; worst is FSMEDDED at 2.1%.
- Figure 02_target_balance.png: ANY_ERROR=0 is 62.4% of 113,318 rows, so a majority-class dummy scores 62.4%; the minority share is 37.6%.
- Figure 02_distributions.png: Histograms of 12 numeric features; 10 are strongly skewed (CERTHHSZ, RAWBEN, FSBEN, BENMAX, FSGRINC), which matters for scaling and outliers.
- Figure 02_correlations.png: Strongest correlation with ANY_ERROR: STATUS (0.91); anything above 0.95 is a leakage suspect.
- Figure 02_temporal_coverage.png: SAMPLE_MONTH spans 2019-10-01 to 2023-09-01 over 32 months; a chronological split must hold out the latest period.

## Where the data and model records live on Hugging Face (private, account grahamoneill1984)

- Dataset `grahamoneill1984/snap-qc-public`: the four USDA public files, their technical documentation, the combined Parquet table (113,318 reviews) and the build script. Commit 20ce4f9.
- Model `grahamoneill1984/qc-platform-models`: the model register (M1 to M7), the delivered Giannella rule lists, this file, the data profile and the figures. Commit a1c0e6b.
- Dataset `grahamoneill1984/snap-qc-synthetic-cases`: `seeded_cases.csv` (70,667 synthetic household-months with planted errors). Commit 9f42b82.

No State data goes to Hugging Face.
