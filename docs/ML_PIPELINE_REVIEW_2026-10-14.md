---
description: "Reviews the Recheck flagged cases list, scoring models, forecasts, monitoring, and digest against the machine learning pipeline rules."
---

# Review of the predictive modules against the ML pipeline rules

The review began on October 14, 2026. We updated it from the code on December 31, 2026. It covers rule mining, voting scores, error-chance bands, forecasts, monitoring, pilot evaluation, and the digest export. Pipeline rules live in `ml_pipeline/PIPELINE.md`.

## What the system trains and scores

**The default live list is fixed.** The delivered list is a public-data prior from `giannella/snap_qc` in `settings/screening/giannella-snap-qc`. `server/domain/second_look_rules.ts` rejects any file whose SHA-256 digest differs from the manifest.

**Local ensemble mining is built.** `ml_pipeline/bgl_candidate_mining.py` mines candidate predicates with CPU-only XGBoost and random forests. `server/domain/second_look_train.ts` builds one short rule list per household-size group. `server/domain/second_look_elements.ts` builds one list per element code. `server/domain/second_look_publish.ts` saves candidate lists and rejects generated-label data for live use.

**Rule-vote and expected-error-dollar scoring is wired.** `server/domain/second_look_voting.ts` excludes protected inputs and `count_divisible_by_100`. It groups overlapping rules with Jaccard similarity above 0.5. It fits error-rate bins and a conditional error-dollar model on training cases only. `ModelCard` stores the fitted vote scorer, and `second_look_training.ts` attaches a vote-capacity sweep.

**Error-chance and review-band scoring is wired.** `server/domain/conformal_calibration.ts` shrinks bucket error rates toward the household-size base rate with an empirical-Bayes prior. It computes an uncertainty threshold on disjoint validation cases. `second_look_train.ts` stores that object on `ModelCard`. `second_look_service.ts` saves `error_probability`, `conformal_uncertainty`, `vote_count`, and `expected_error_dollars` in `second_look_predictions`. `portal/pages/second_look_case_panel.tsx` shows those fields after disposition.

**Forecasts compare multiple methods with prediction intervals.** `server/domain/error_rate_forecast.ts` compares five methods: last month, 3-month pooled, 6-month pooled, damped Holt trend, and seasonal naive. `server/domain/review_intake_forecast.ts` compares four methods: last month, 3-month mean, damped Holt trend, and seasonal naive. Both modules compute split-conformal empirical prediction intervals from out-of-sample rolling-origin residuals.

**Signed closed-QC error-cluster digest is aligned.** `server/domain/qc_calibration_digest.ts` emits snake_case error clusters with HMAC-SHA256 signing for intake document-verification thresholds. `server/routes/qc_calibration_digest.ts` supports `?strict=true` for the exact 8-field attestation payload. Unsigned or incomplete strict requests return HTTP 409.

## Findings

| Pipeline rule                   | Status                                                                                                | Where                                                                             |
| ------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Baseline before the model       | Met. Precision low bound must beat the base error rate by the policy factor.                          | `evaluatePromotion` in `server/domain/second_look_fairness.ts`                    |
| Temporal split                  | Met. The latest calendar year is held out. Missing hold-out fails the `holdout` gate.                 | `holdOutLatestYear` in `server/domain/second_look_backtest.ts`                    |
| Test set used once              | Partly met. Reuse warns instead of failing a gate.                                                    | `prepare` in `server/domain/second_look_evidence.ts`                              |
| Metrics for rare outcomes       | Met. Reports precision, recall, and lift with Wilson 95% intervals.                                   | `server/domain/second_look_backtest.ts`                                           |
| Leakage checks                  | Met as warnings. Flags precision or recall at 0.98+ or single-input AUC at extremes.                  | `leakageWarnings` in `server/domain/second_look_evidence.ts`                      |
| Hold-out reuse check            | Warning only. Counts prior lists scored on the same SHA-256 case cohort.                              | `prepare` in `server/domain/second_look_evidence.ts`                              |
| Rule-vote expected dollars      | Met. Clusters rules and estimates expected error dollars on training cases only.                      | `server/domain/second_look_voting.ts`                                             |
| Error chance and review band    | Met. Fits on train and validation splits, then stores live scores per case.                           | `server/domain/conformal_calibration.ts`, `server/domain/second_look_service.ts`  |
| Fairness by group               | Met as a report. Runs Fisher's exact test with Holm correction per group.                             | `server/domain/second_look_fairness.ts`                                           |
| Preparer and approver differ    | Met. Fails the `separation` gate if the approver prepared evidence.                                   | `evaluatePromotion` in `server/domain/second_look_fairness.ts`                    |
| Drift and starvation monitoring | Met. Tracks 19-feature PSI, missingness shift, recall drift, flag-rate drift, and outcome starvation. | `server/domain/model_drift.ts`, `server/domain/model_monitoring.ts`               |
| Ongoing fairness monitoring     | Met as a report. Recomputes group parity summaries during monitoring runs.                            | `server/domain/model_drift.ts`                                                    |
| Retraining triggers             | Met as recommendations. Flags `review` or `retrain_recommended` with plain reasons.                   | `evaluateRetrainingTrigger` in `server/domain/model_drift.ts`                     |
| Forecasts backtested before use | Met. Ranks eligible methods by out-of-sample MAE with empirical intervals.                            | `server/domain/error_rate_forecast.ts`, `server/domain/review_intake_forecast.ts` |
| Pilot impact evaluation         | Met. Supports intention-to-treat randomized and cluster-permutation tests with Wilson ranges.         | `server/domain/pilot_impact_evaluation.ts`                                        |
| Signed QC error-cluster digest  | Met. Produces snake_case clusters, `clusters_sha256`, and HMAC-SHA256 signatures.                     | `server/domain/qc_calibration_digest.ts`                                          |

## Promotion and retraining

A live list changes in only one way:

1. A person prepares evidence from labelled cases with back-test, hold-out, fairness, and health checks.
2. An administrator proposes the change.
3. A different director approves it with a fresh second sign-in step (gate HG-10).

`server/domain/model_drift.ts` computes drift, starvation, and retraining triggers. Those signals feed recommendations, not automatic promotion or removal.

{% stepper %}
{% step %}
The monitor runs daily when `QCP_SCHEDULER=1` (`server/background.ts`), or on demand through `POST /api/second-look/monitoring/check`.
{% endstep %}
{% step %}
A warning, alert, or `retrain_recommended` result prompts a QA lead to review new closed QC cases.
{% endstep %}
{% step %}
Staff retrain a candidate list, inspect evidence, and re-run promotion gates.
{% endstep %}
{% step %}
A second director approves the change, or the active list stays in place.
{% endstep %}
{% endstepper %}

## Open gaps and decisions

- **Hold-out reuse is a warning, not a gate.** `prepare` counts repeated cohort digests without blocking promotion.
- **Hardcoded training flags remain.** `server/domain/second_look_training.ts` hardcodes `provenance: "real"` (lines 621 and 962) and `attestRandomSample: true` (lines 705 and 1025).
- **SNAP only.** Any non-SNAP case returns `unavailable` with reason `program_not_modelled`.
- **No scheduled scoring job.** `runJob` in `server/domain/second_look_service.ts` has no background timer yet.
- **Pre-approval rules stay open.** `server/domain/pre_approval.ts` lacks low-benefit exclusions, review caps, case stage, and time spent.

{% hint style="warning" %}
Open question for Graham: should hold-out reuse fail a gate, and at how many lists on one file? It is a warning today.
{% endhint %}
