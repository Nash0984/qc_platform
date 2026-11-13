---
description: 'Source, license, and modification record for the selected Better Government Lab snap_qc rule-normalization code.'
---

# Better Government Lab `snap_qc` code integration

## Source and permission

- Upstream: [Better Government Lab `snap_qc`](https://github.com/giannella/snap_qc), stable release **v2.7.0**, commit [`eedb3f5027d1e22905c69734a96635c46d031033`](https://github.com/giannella/snap_qc/tree/eedb3f5027d1e22905c69734a96635c46d031033).
- Source file: [`rule_mining_helpers.R`](https://github.com/giannella/snap_qc/blob/eedb3f5027d1e22905c69734a96635c46d031033/rule_mining_helpers.R), function `canonicalize_rule`.
- License: Apache-2.0. The complete license text is retained in `LICENSES/Apache-2.0.txt` and in the existing vendor folder at `settings/screening/giannella-snap-qc/LICENSE`. No upstream `NOTICE` file was present at this release.
- The [Better Government Lab SNAP resource page](https://www.bettergovernmentlab.org/resources/snap) describes the code as open-source regression-tree rule mining for state and national rules that agencies may test against their own data. The upstream README says “use and build on the code, ideas, or results freely,” and directs adopters to pin a release and review its changelog. This integration relies on the repository's Apache-2.0 license, not on personal familiarity or an implied endorsement.

Apache-2.0 permits commercial use and derivative works when its conditions are followed. This project records the source and copyright in the adapted file, identifies the modification here, and retains the license copy. It does not grant Better Government Lab or Georgetown University trademark rights or imply their endorsement. This is an engineering provenance record, not legal advice or a clearance of third-party data or other materials in the upstream repository.

## What was adapted

`server/domain/bgl_rule_normalization.ts` is a typed TypeScript adaptation of the upstream canonicalizer's narrow rule-normalization behavior:

- Round cut points to three significant digits.
- Collapse equivalent predicates for known 0/1 features.
- Keep the tightest bound in each direction, reject contradictions, and order conditions deterministically.
- Return typed conditions instead of parsing rule strings; no `eval` or other dynamic execution is used.

The existing `second_look_train.ts` now canonicalizes each candidate before measuring it. Training and later-case statistics therefore describe the rounded, deliverable conditions. The helper has no runtime dependencies and handles condition metadata only; it does not receive or store case records.

## Deliberate limits

QC Platform already contained the v2.7.0 Delaware rule lists, a 99% Wilson lower-bound learner, a false-discovery pass, and a later-period confirmation gate. This change adds the canonicalization behavior to that existing TypeScript path; it does **not** import the upstream R tree-ensemble drivers, R dependencies, full repository, spreadsheets, data, or fitted model artifacts. The local trainer remains the QC Platform candidate trainer, not a claim of exact parity with BGL's `ranger`/`xgboost` pipeline.

All new and changed tests use generated synthetic records. No public or agency household data was downloaded, run, or copied. This adaptation alone does not establish production approval, measured model performance, jurisdiction-specific validation, or BGL endorsement; those are separate checks, not a classification of the application as a prototype.
