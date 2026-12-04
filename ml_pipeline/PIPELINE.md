# Predictive workflows in qc_platform

This register describes executable paths, not a separate model registry.
The shared governing rules engine remains responsible for program rules.
BGL-derived analytics are SNAP-only, advisory and separately approved.

## Source-to-runtime map

| User need                      | Runtime and route                                                                                                                       | Evidence and boundary                                                                                                                                                                                                                         |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Learn from local QC            | `labelled_cases.ts`, `second_look_training.ts`, `second_look_train.ts`; `/api/second-look/training`                                     | Original certified inputs recalculated with sample-period governing rules; latest frozen, closed random-QC outcomes. Tenant-scoped; disputes and targeted extra-check labels excluded. Earlier years train, next validates, latest evaluates. |
| Optional public vocabulary     | `public_qc_source.py`, `build_public_qc.py`, `public_qc_reference.ts`, `public_qc_hypotheses.ts`; `/api/second-look/training/reference` | Versioned official public source, never tenant-store ingestion. Only condition templates and source metadata cross into opt-in local training. All local statistics are recomputed.                                                           |
| Element-specific candidates    | `second_look_elements.ts`; training results on the Extra check list page                                                                | Each of 53 FNS-380-1 elements receives an explained result. Unknown outcomes are not negative labels; case dollars are not attributed to an element.                                                                                          |
| Review and approve             | `second_look_publish.ts`, `second_look_evidence.ts`, `second_look_settings.ts`; `/api/second-look` routes                               | Immutable candidate/card/code identity; local evidence, existing authorization and human approval. No automatic activation or retraining. Public-reference provenance cannot be directly published.                                           |
| Prioritize extra review        | `second_look_service.ts`; Extra check list                                                                                              | Exact approved source, version, file digest and roles; human-started run, unavailable inputs explicit, no sample selection or household action.                                                                                               |
| Prevent errors before approval | `pre_approval.ts`; `/api/pre-approval`; `/pre-approval`                                                                                 | Shared governing rules and current approved element models. Sampled cases excluded. Saved-run identity must still match the approval; stale/tampered evidence requires a fresh run. Worker responses are actions, not QC truth labels.        |
| Monitor later outcomes         | `closed_qc_model_evaluation.ts`, `model_monitoring.ts`; monitoring routes/panel                                                         | Exact approved version evaluated against independent eligible later frozen closed-QC outcomes, not staff suggestion responses. Unsupported periods, unknown outcomes and unavailable artifacts remain unmeasured.                             |
| Plan error-review workload     | `error_rate_forecast.ts`, `review_intake_forecast.ts`, `routes/analytics.ts`                                                            | Transparent historical-count methods, complete periods, matching rolling horizons, absolute-error comparison and source denominators. Observed-sample Wilson intervals are not future prediction intervals or official payment-error rates.   |
| Report actual findings         | `routes/analytics.ts`, `review_results.tsx`, `payment_rate.tsx`                                                                         | Released-review evidence and role scopes; case error, official payment error, model metrics and forecasts are separate measures. No reviewer ranking by error counts.                                                                         |
| Target training                | `training.ts#errorTrends`, `routes/training.ts`, `training_hub.tsx`                                                                     | Cleared QC findings by element and period linked to existing lessons. Descriptive counts and review denominators; not model performance or proof training reduced errors.                                                                     |
| Follow corrective actions      | `corrective_actions.ts`, its routes/page                                                                                                | Existing element/office, owner, due date, training and independent payment-evidence links. A completed plan or course is not a causal error-reduction outcome. No model-triggered household action.                                           |
| Govern AI use                  | `ai_governance.ts`, its routes/page                                                                                                     | Existing links to model sources, training, settings, evaluation evidence and the same monitoring report; no parallel registry.                                                                                                                |

## Reproduce the national reference

1. Restore locked dependencies using the environment's package manager.
   Replit's repository-owned post-merge script restores Python with
   `upm -l python3-uv install`, alongside existing Node and portal restoration.
2. Retrieve the exact official archives and documentation URLs listed in
   `public_qc_sources.json` into a dedicated ignored source directory.
   The builder verifies bytes against the manifest; it does not download
   sources or silently accept replacement releases.
3. Run the builder (inspect `--help` for required arguments):
   `python3 ml_pipeline/build_public_qc.py --help`.
   Use a new output directory. Existing release directories are immutable.
4. Build aggregate hypotheses with:

   ```sh
   npm run ml:build-reference -- \
     --release-dir generated-artifacts/qc-public-reference/usda-snap-qc-fy2022-fy2024-normalized-v2 \
     --output settings/screening/snap-public-reference/usda-snap-qc-public-fy2022-fy2024-2026-12-04.json
   ```

   This is the completed release command, not a command to overwrite it.
   Reproduction requires the verified source build first. Choose a new
   versioned output for a new release; the program refuses existing output,
   mismatched receipts and overlapping or reordered cohorts.

The current receipt is `public_qc_reference_release.json`: FY2022 41,391,
FY2023 43,776 and FY2024 44,891 rows; total 130,058, 53 jurisdictions.
The dataset digest is
`1fcf338fb8eb0163cae0e5e0c3bb4b02c7292e68b52369e595274206cc4cabec`.
The source manifest preserves documentation versions, ZIP members, source
checksums, exclusions and the revised FY2024 weights. Normalization unions
source columns, retains source lineage and treats both blank and dot fields
as missing. The receipt and build manifest record dependency and code digests.

The checked-in pool is
`settings/screening/snap-public-reference/usda-snap-qc-public-fy2022-fy2024-2026-12-04.json`.
Its SHA-256 is
`8856348c689854ac729a7a79b8014e2476ff4c0c782b71b41ac6306928dfebca`.
It contains 945 templates, not an approved national model. Raw public rows
and normalized Parquet stay in ignored generated storage, outside tenant
databases and Git. No tenant data goes to research services.

## Evaluation contract

The predeclared public protocol trains FY2022, validates FY2023, freezes
selection and evaluates FY2024. Its target is STATUS 2/3 any variance;
its population excludes ineligible and other records absent from the edited
public file. Only household size and constructed certification age are
usable under this projection. They do not establish pre-approval effectiveness.

Agency runs instead use their configured independent closed-QC target,
original certified input features and later local time cohorts. General
and element targets are separate. Cards retain counts, source/code/version,
reference identity if used, confidence settings, inclusion/exclusion
evidence, capacity analysis and limitations.

Compare precision/recall, false flags, missed errors, unavailable cases,
review workload and equal-workload random baseline. Capacity sweeps count
overlap once and report unused capacity. Binary predicate lists are not
calibrated case probabilities. Group comparisons require lawful supported
data and sufficient counts; missing or thin groups remain unavailable.
No public or test result establishes agency-specific effectiveness.

The independent impact-measurement design is recorded in the protocol and
[evidence basis](../docs/PREDICTIVE_ANALYTICS_EVIDENCE.md). Until such an
evaluation occurs, real-world error reduction is **unmeasured**.

## Verification

`source scripts/replit_env.sh && npm run test:predictive` checks both TypeScript
applications, isolated stored-review/API paths, Python ingestion/mining guards,
and serial browser journeys. These use explicit disposable fabricated records,
not startup-generated agency data.

The browser suite signs in through the actual password/passkey owner path
and a test identity provider's signed OIDC authorization-code flow for staff.
It does not inject authenticated browser sessions. Tests cover optional
public vocabulary, local evaluation, human approval, exact model identity,
advisory pre-approval responses, switch-off and responsive layouts.
Stored-review tests cover subsequent independent QC monitoring, tenant/role
boundaries and failure without activation. Forecast tests independently
check matching horizons and zero-error periods.

This supersedes the old M1–M7 planning register and draft gates. Old data
profiles and source hashes describe their historical vintages, not this
release. No production deployment, automatic retraining or field-effect
claim follows from these checks.
