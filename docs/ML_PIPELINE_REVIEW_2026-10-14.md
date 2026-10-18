# Review of the predictive modules against the ML pipeline rules

Date: 2026-10-14. Scope: extra check list (X-16.1 to X-16.6), accuracy monitor (X-16.2), error-rate forecast (X-16.7).

## What the system trains

Nothing. The extra check list is a fixed, delivered rule list with a SHA-256 manifest. It has no weights and no fitted parameters. The forecast picks one of three fixed averages by back-test.

## Findings

| Pipeline rule                       | Status                                                                                                                              | Where                                       |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Baseline before the model           | Met. Lift is judged against the base error rate.                                                                                    | second_look_fairness.ts gates               |
| Temporal split, test used once      | Met. The latest year is held out, and a missing hold-out fails a gate.                                                              | second_look_backtest.ts `holdOutLatestYear` |
| No accuracy metric on rare outcomes | Met. Precision, recall and lift only, each with a Wilson 95% range.                                                                 | second_look_backtest.ts                     |
| Leakage checks                      | Added today. Warns on precision or recall of 0.98 or more with 30+ flagged, and on any single input with AUC 0.98 or more.          | second_look_evidence.ts `leakageWarnings`   |
| Hold-out reuse                      | Added today as a warning when other lists were scored on the same cases digest. Not a failing gate.                                 | second_look_evidence.ts `prepare`           |
| Monitoring and retraining plan      | Added today. Monthly precision against the stated precision, with thin, ok, warning and alert levels.                               | model_monitoring.ts                         |
| Forecast backtested before use      | Met. Three methods are scored on past months. Ties go to the shorter window. Four or fewer tested months is labelled weak evidence. | error_rate_forecast.ts                      |

## X-16.5: recalibration

The list has no weights to recalibrate. A list changes only by this path: labelled cases, back-test, hold-out, fairness and health gates, then approval by a second person (HG-10). No other path changes a list. The existing tests check that turning a list on without evidence is refused.

## X-16.6: other programs

A case whose program is not SNAP returns `unavailable` with reason `program_not_modelled`. The list was built on SNAP data only.

## Retraining plan (step 16)

1. The monitor shows a warning or alert.
2. A QA lead collects new random-sample labelled cases.
3. The evidence is prepared again and the gates run.
4. A second person approves, or the list stays as it is.

## Open decision

Whether hold-out reuse should fail a gate, and at how many lists on one file. It is a warning today.
