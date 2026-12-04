---
description: 'Pinned BGL methodology, Python implementation, dependency terms, public-reference provenance and validation limits.'
---

# BGL SNAP integration in qc_platform

## Source and terms

The methodological baseline is Better Government Lab's
[`snap_qc` v2.7.0](https://github.com/giannella/snap_qc/tree/eedb3f5027d1e22905c69734a96635c46d031033),
commit `eedb3f5027d1e22905c69734a96635c46d031033`.
The upstream Apache-2.0 license is retained in `LICENSES/Apache-2.0.txt`
and `settings/screening/giannella-snap-qc/LICENSE`. No upstream NOTICE
file was present at this release. Preserve source and modification notices.
The license permits commercial derivatives subject to its conditions; it
does not grant trademark rights, endorsement or licenses to unrelated data.

`bgl_rule_normalization.ts` adapts the typed behavior of
[`canonicalize_rule`](https://github.com/giannella/snap_qc/blob/eedb3f5027d1e22905c69734a96635c46d031033/rule_mining_helpers.R):
three-significant-digit thresholds, binary-predicate simplification,
tightest bounds, contradiction rejection and deterministic ordering.
It does not execute rule strings.

The owner chose Python libraries rather than importing the R runtime.
`ml_pipeline/bgl_candidate_mining.py` implements ensemble predicate mining
with scikit-learn **1.9.1** and xgboost-cpu **3.4.1**.
scikit-learn is BSD-3-Clause; XGBoost is Apache-2.0. Public ingestion uses
PyArrow **26.0.1**, Apache-2.0. Versions and dependency hashes are tracked
in `pyproject.toml`, `uv.lock` and the pipeline requirements files.
Retain each installed distribution's complete notices, including bundled
native-library terms. No `ranger` code or GPL-licensed R dependency was
imported. This does not assert that native wheels contain no separately
licensed runtime components.

## Executable pipeline

1. Fit 1,000 random-forest and 1,000 boosted trees per eligible household
   stratum; depth four, seed 117 and one CPU thread.
2. Extract root-to-node predicates, including internal nodes, from available
   varying features. Do not impute unavailable values.
3. Normalize before evaluating; deduplicate text and training coverage;
   remove exact structural dominance by an equally or higher ranked rule.
4. Require local training and later-validation support, an empirical
   Benjamini-Hochberg screen, and confidence-bound performance against the
   local baseline. Rank by training precision's lower bound.
5. Freeze selection before the final chronological evaluation. Report
   inclusion/exclusion reasons, unavailable cases, aggregate subgroup
   diagnostics and overlap-aware review-capacity sweeps.
6. Publish an immutable agency candidate and model card, not an active
   model. Existing evidence and human approval remain necessary.

The Python process receives numeric feature arrays, not case identifiers.
It returns predicates and engine metadata, not a fitted model. Node enforces
the feature/operator allowlist, finite cut points, depth/condition limits,
bounded output, a timeout and a stripped environment.

## Deliberate differences and limits

This is **not an exact reproduction of upstream R/ranger results**.

- scikit-learn replaces ranger; random seeds do not imply cross-engine parity.
- Random-forest minimum leaf support is 30 rather than upstream's 20.
  The feature-sampling setting is capped at two and constrained by the
  available feature count. Boosting uses the recorded CPU histogram setup.
- Agency features and policy calculations come from the shared governing
  rules engine and original certified inputs, never reconstructed outcomes.
  The local `homeless` indicator means the household's reported flag; it
  does not assert that a homeless shelter deduction was applied.
- Agency dollars remain nominal for their source period, not converted to
  upstream's 2026-dollar scale. Do not transplant financial thresholds across
  these scales without appropriate local evaluation.
- Capacity analysis admits whole rules in ranking order, counts their union
  once and skips rules exceeding capacity. It is not upstream's fresh-share
  optimizer or buffer construction. Unused capacity is reported.
- The 10% BH screen follows data-dependent ensemble discovery; it is an
  empirical selection check, **not a proven post-selection FDR guarantee**.
- Predicate lists are not calibrated case probabilities. There is no
  probability calibration or AUROC claim for this rule-union classifier.
- Wilson bounds are unweighted cohort diagnostics, not survey-design,
  clustered-case, future-performance or causal-effect intervals.

Algorithm tests, source-derived boundary checks and independent confusion
counts validate the implementation. They do not establish equivalence to
upstream or an agency's real-world error reduction.

## Separately built public reference

The national hypothesis pool was built from **official USDA downloads**,
not BGL packaged households, models, national pools or state workbooks.
`ml_pipeline/public_qc_sources.json` pins FY2022–FY2024 data and technical
documentation, including the August 2026 FY2024 weight correction.
The receipt records 130,058 public unit-month rows. The frozen protocol is
`ml_pipeline/public_reference_protocol.json`.

Only reported `CERTHHSZ` and constructed `LASTCERT` enter the narrow public
projection. USDA's constructed calendar field is not represented as an
original pre-decision snapshot. Blank or dot missing values remain missing;
outcome-based financial reconstruction is prohibited. Other features are
unavailable. Public STATUS 2/3 means any reported variance, not an official
payment-error label, ineligibility or fraud.

The checked-in pool contains 945 condition templates and aggregate public
analysis. It is marked non-deployable. Its broad unrestricted union is not
an effective operational model or a recommended review workload.
Agency opt-in transfers only predicates and provenance; public rows,
labels, scores and public ranks do not enter agency admission or ranking.
All admission and final evaluation use that agency's eligible local reviews.

Public access is documented by USDA and its data portal; the code's
Apache license is not a data-license grant. Preserve source attribution and
the official documentation. No blanket legal clearance or USDA/BGL
endorsement is asserted.

See [the executable workflow register](../../ml_pipeline/PIPELINE.md) and
[the external evidence basis](../PREDICTIVE_ANALYTICS_EVIDENCE.md).
