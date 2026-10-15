# ML pipeline register for qc-platform

Started 2026-10-14. Every model in the platform follows the 16 steps of the ml-pipeline skill. Seeded runs test the code only and support no accuracy claim. A real run uses the same code on a State's random QC sample labels.

## Models in the platform

| #   | Model                                                      | Code                             | Spec item              | Status                                                                                                                                                        |
| --- | ---------------------------------------------------------- | -------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | Extra check list: case-level rule list                     | src/domain/secondLookTrain.ts    | X-16.1, X-16.3, X-16.4 | Built. Seeded run passes sample, accuracy, availability, hold-out, health, separation. Fairness gate fails on County 05 (stage 2 patch added, rerun pending). |
| M2  | Extra check list: one rule list per FNS 380-1 element code | src/domain/secondLookElements.ts | Pre-approval flags     | Built. Seeded run (200 errors per code, 70,667 households): 4 of 53 codes have a rule.                                                                        |
| M3  | Fairness by group                                          | src/domain/secondLookFairness.ts | X-16.3                 | Built. Two stages: error detection first, fairness second.                                                                                                    |
| M4  | Accuracy tracking over time                                | src/domain/modelMonitoring.ts    | X-16.2                 | Built. No seeded rehearsal over many months yet.                                                                                                              |
| M5  | Error-rate forecast                                        | src/domain/errorRateForecast.ts  | X-16.7                 | Built. Three methods, back-test, Wilson range. Needs a rehearsal on 36 months.                                                                                |
| M6  | Recalibration gate                                         | none                             | X-16.5                 | Not built.                                                                                                                                                    |
| M7  | Pre-approval element flags in the case workflow            | src/domain/preApproval.ts        | Pre-approval flags     | Built (task 246), 9 tests pass. Advice only. Seeded evidence, no accuracy claim. Web page `/pre-approval`.                                                    |

## Step status (all models)

| Step                                                         | Status                                                                                                            |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| 1 Data inspection                                            | in progress. Detail files: 12,004 households. Error records: 544. FFY2023 monthly rates: 12 months.               |
| 2 EDA                                                        | todo                                                                                                              |
| 3 Define the prediction problem                              | drafted below, waiting for Gate A                                                                                 |
| 4 to 8 Cleaning, engineering, split, features, preprocessing | done for M1 and M2 in code (time split: FFY2023 train, FFY2024 validation, FFY2025 hold-out). Not yet written up. |
| 9 to 12 Baseline, training, tuning, evaluation               | done for M1 and M2 on seeded labels. Baseline is flagging at random at the same rate.                             |
| 13 Error analysis                                            | M1 County 05 diagnosed. M2 pending.                                                                               |
| 14 Final test                                                | not run for any model. The hold-out is read once, at promotion.                                                   |
| 15 Deployment                                                | only on request                                                                                                   |
| 16 Monitoring and retraining                                 | M4 covers M1. Others pending.                                                                                     |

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
