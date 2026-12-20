---
description: 'Reviews the extra check list, the accuracy monitor and the error-rate forecast against the machine learning pipeline rules. Lists what is met and what is open.'
---

# Review of the predictive modules against the ML pipeline rules

The review began on October 14, 2026. We rebuilt it from the code on October 23, 2026. It covers the extra check list, the accuracy monitor and the error-rate forecast. The pipeline rules and the status of every model are in `ml_pipeline/PIPELINE.md`.

## What the system trains

**The live list is fixed.** The delivered rule list is a public-data prior from the Giannella `snap_qc` project. It sits in `settings/screening/giannella-snap-qc`. The loader (`server/domain/second_look_rules.ts`) refuses a file whose SHA-256 digest differs from the manifest. The list has no weights and no parameters fitted on this platform's data.

**A trainer exists, and no trained list is live.** `server/domain/second_look_train.ts` learns a short rule list for each household-size group. `server/domain/second_look_elements.ts` learns one list for each element code. The prior generated-label dataset command was removed with the database and test seed setup; this report does not establish a current training dataset. `server/domain/second_look_publish.ts` writes a learned list to a delivery folder as a candidate and refuses lists marked as generated-label data for the live delivery folder.

**The forecast picks a fixed average.** `server/domain/error_rate_forecast.ts` tries three methods and keeps the one with the smallest average miss on past months. The methods are the last month, the last 3 months pooled and the last 6 months pooled.

## Findings

| Pipeline rule                       | Status                                                                                                                                                                                                                                                                                                                                                                               | Where                                                          |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| Baseline before the model           | Met. The accuracy gate requires the low end of the precision range to beat the base error rate by the policy factor.                                                                                                                                                                                                                                                                 | `evaluatePromotion` in `server/domain/second_look_fairness.ts` |
| Temporal split                      | Met. The latest calendar year is held out. A missing hold-out fails the `holdout` gate.                                                                                                                                                                                                                                                                                              | `holdOutLatestYear` in `server/domain/second_look_backtest.ts` |
| Test set used once                  | Partly met. The code does not stop a second use of a hold-out. It warns when other lists scored the same cases.                                                                                                                                                                                                                                                                      | `prepare` in `server/domain/second_look_evidence.ts`           |
| No accuracy metric on rare outcomes | Met. The back-test reports precision, recall and lift, each with a Wilson 95% range.                                                                                                                                                                                                                                                                                                 | `server/domain/second_look_backtest.ts`                        |
| Leakage checks                      | Met as warnings. The check warns when precision or recall is 0.98 or more with 30 or more flagged cases. It also warns when one input alone separates errors with an AUC of 0.98 or more (or 0.02 or less).                                                                                                                                                                          | `leakageWarnings` in `server/domain/second_look_evidence.ts`   |
| Hold-out reuse                      | Met as a warning. The check counts other lists scored on the same cases, by a SHA-256 digest of the case keys, months and labels. It is not a failing gate.                                                                                                                                                                                                                          | `prepare` in `server/domain/second_look_evidence.ts`           |
| Fairness by group                   | Met as a report. Fisher's exact test with a Holm correction compares each group. A difference counts at 5 points or more. The report goes to the approver and never blocks.                                                                                                                                                                                                          | `server/domain/second_look_fairness.ts`                        |
| Preparer and approver differ        | Met. The `separation` gate fails when the approver prepared the evidence.                                                                                                                                                                                                                                                                                                            | `evaluatePromotion`                                            |
| Monitoring                          | Met. Each month's precision is compared with the precision the approval evidence stated. A month with fewer than 20 reviewed flagged cases is `thin` and is not judged. Other months are `ok`, `warning` or `alert`. An alert means the stated precision is above the whole 95% range for the month. A warning means the estimate is more than 10 points under the stated precision. | `server/domain/model_monitoring.ts`                            |
| Forecast backtested before use      | Met. A tie goes to the shorter window. Four or fewer tested months are labelled weak evidence.                                                                                                                                                                                                                                                                                       | `server/domain/error_rate_forecast.ts`                         |

## Recalibration

Not built. No rule decides when a list must be retrained. `ml_pipeline/PIPELINE.md` lists it as model M6.

A live list changes in only one way:

1. A person prepares evidence from labelled cases. The back-test, hold-out, fairness report and health check run.
2. The administrator proposes the change.
3. A different director approves it with a fresh second sign-in step (gate HG-10).

Tests check that turning the list on without evidence is refused. They also check that a director cannot approve evidence they prepared. See `test/second_look_evidence.test.ts`.

## Other programs

A case whose program is not SNAP returns `unavailable` with the reason `program_not_modelled`. The list was built on SNAP data only. Test: `test/second_look_service.test.ts`, "X-16.6...".

## Retraining plan

{% stepper %}
{% step %}
The monitor shows a warning or an alert. A person can start the check with `POST /api/second-look/monitoring/check`. The scheduler also runs it once a day when `QCP_SCHEDULER=1` (`background.intervalSeconds.modelMonitoring`).
{% endstep %}
{% step %}
A QA lead collects new labelled cases from the random sample.
{% endstep %}
{% step %}
A person prepares the evidence again, and the gates run.
{% endstep %}
{% step %}
A second person approves the change, or the list stays as it is.
{% endstep %}
{% endstepper %}

## Open decision

{% hint style="warning" %}
Open question for Graham: should hold-out reuse fail a gate, and at how many lists on one file? It is a warning today.
{% endhint %}
