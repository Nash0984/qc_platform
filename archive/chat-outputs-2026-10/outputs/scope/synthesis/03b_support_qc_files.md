# Stage 3b notes: the seven support QC files, read against the BUSINESS_RULES cards (2026-10-07)

Read in full: fnsElementLookup.ts (4.3 KB), qcPredictionBase.ts (10.9 KB), qcOutcomeLabeler.service.ts (13.7 KB), qcModelConfig.service.ts (10.3 KB), snapQcFeatureVector.ts (19.9 KB), medicaidPermElements.ts (1.4 KB), qcRegressionTrees.routes.ts (2.0 KB). Verified in code, not comments. The duplicate copies of each file were not diffed.

## Findings (code-verified)

| # | File | Finding | Class |
|---|---|---|---|
| 1 | qcOutcomeLabeler `retrainModel` | Reads `prediction->'elements'`. The prediction that `qcPredictionBase` saves has no `elements` key (it has `fnsElementAttribution`). For programs on that base, the sample loop finds no elements, so `newWeights` is `{}`. It still upserts an empty `ml_models` row and returns `samplesUsed`, which reports success it did not compute. The older SNAP path was not checked. | Reports a result it never computed |
| 2 | qcOutcomeLabeler vs qcModelConfig | Retraining writes `ml_models.parameters` with keys `weight.<code>`. Prediction reads weights from `programRules` keys `qc.<prog>.weights`. Nothing connects the two. Retraining cannot change predictions. `qcModelConfigService.invalidate()` is a documented no-op. | Dead loop |
| 3 | qcOutcomeLabeler `retrainModel` | Uses the global `db`, with no tenant filter and no `tenant_id` on the upsert (target is `mlModels.name`). It trains across tenants. No approval gate. | Tenant leak, ungated deploy (RULE-149 pattern) |
| 4 | qcOutcomeLabeler nightly SQL | `prediction_accuracy` is 1.0 only for high+error or low+no_error. A `medium` band scores 0.0 whatever the outcome, so any accuracy average is biased down. | Misleading metric |
| 5 | qcModelConfig `getProgramConfig` | `calibratedAt` is read from key `qc.<prog>.calibrated_at`, but that key is not in the `keys` list that is queried. It is always null. | Bug |
| 6 | qcModelConfig `upsertProgramConfig` | `onConflictDoUpdate` target is `ruleKey` alone. A tenant override overwrites the global row (or the reverse). | Tenant bug |
| 7 | qcModelConfig `SHADOW_MODE_CALIBRATED_THRESHOLDS` | Precision and recall of 1.00 come from "20 synthetic closed cases per program". The EITC threshold was moved 0.48 to 0.52 to fit them. That is not evidence of model quality. | Synthetic validation presented as calibration |
| 8 | qcPredictionBase | A missing weight silently becomes 0.05. "Confidence" is `0.52 + 0.4 x composite`, which is not a confidence. Error amount is a four-step lookup (0.8/0.6/0.4) capped at the benefit. On failure it correctly returns `unavailable` and `unknown`. That is the pattern to adopt and the opposite of RULE-140. | Mixed: one good pattern, two defects |
| 9 | qcPredictionBase header | Claims weights update automatically through `qcWeightCalibration.service.ts`. That file is not in the uploads. | Unverified claim |
| 10 | fnsElementLookup | Header attributes FY2026 additions (214, 362, 540, 542) to a "May 18, 2026 FNS Federal Register notice". My verification (FR 2026-09935) shows these are proposals only. `riskWeight` values and the `1 + (w-10)/30` multiplier (clamped 0.5-3.0) are uncited. The E-code bridge returns only the highest-weight element, which hides the others. | Wrong citation, invented weights |
| 11 | snapQcFeatureVector | Hard-coded FY2024 values: standard deduction 193, shelter threshold 649, max allotments (291...1751), FPL 130% table. All are stale for FY2026. Every missing field becomes 0 silently, so a missing field looks like a real zero. | Stale constants, silent defaults |
| 12 | snapQcFeatureVector | `SNAP_QC_STATE_CONFIGS` comments say 12 states were switched from ratio to dollar mode because the thresholds were unreachable in ratio mode. That is the same unit mismatch seen in the trees (`earned_by_hh_size` 0.042 to 909). It confirms the trees mix units. The "5 JAWN tenant states" comment includes Maryland, which must not be customer-visible. | Unit mismatch, Maryland leak |
| 13 | medicaidPermElements | Only the M01-M10 code list. Names and citations live in table `qc_error_elements`, seeded by a migration that was not supplied. RULE-161 stays unresolved. M01-M10 are JAWN-internal codes. They are not CMS-published categories (not verified against CMS). | Open |
| 14 | qcRegressionTrees.routes | Static read of `SNAP_QC_CART_TREES`. The comment itself says "model-approximated", not computed per case. Any authenticated staff user can read it. | As documented |

## What to adopt (pattern only)
- `unavailable` and `unknown` instead of low when a prediction fails (qcPredictionBase).
- `onConflictDoNothing` on prediction writes, and "label only rows where actual_outcome IS NULL" (idempotent labelling).
- A labelling window plus an alert on out-of-window unlabelled rows.
- Three-level config resolution: tenant row, then global row, then code prior.
- A pure SQL join from predictions to resolved review outcomes as the label source. In qc-platform the label source must be the federal QC finding (reviewer decision, arbitration result), not a state PER queue flag.

## What to refuse
Retraining that is not tenant-scoped or approval-gated; reporting `samplesUsed` without proof the weights changed; synthetic-case thresholds; any riskWeight without a source.

## Cards now fully read
RULE-127 to 150 (scaffolding), the constants inventories 151-161, and the Giannella feature set behind the 53 trees. The "gaps the file itself lists" in 01_business_rules.md are closed, except for `qcWeightCalibration.service.ts`, `qcEvaluator.ts`, `jawnApiCaseContract.ts`, `qcRegressionTrees.ts` (shared data) and the SQL migrations, which are not in the uploads.
