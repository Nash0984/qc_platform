# Better Government Lab SNAP QC code integration

Checked 2026-11-11 for the QC Platform implementation.

## Pinned source and license

- The upstream repository's current `main` revision was `428e618c85bf86e3fbefa35df196d7aefc2ad2ef` at the 2026-11-11 check. The implementation uses the tagged release v2.7.0, not a moving branch: commit `eedb3f5027d1e22905c69734a96635c46d031033`.
- The selected source is `rule_mining_helpers.R` at the pinned v2.7.0 commit, specifically `canonicalize_rule`: [release file](https://github.com/giannella/snap_qc/blob/eedb3f5027d1e22905c69734a96635c46d031033/rule_mining_helpers.R).
- The release contains the Apache-2.0 license and no `NOTICE` file. The complete license text is present in QC Platform's `LICENSES/Apache-2.0.txt` and the existing `settings/screening/giannella-snap-qc/LICENSE`.
- Better Government Lab's [SNAP resource page](https://www.bettergovernmentlab.org/resources/snap) describes the code as an open-source regression-tree method and recommends that agencies use their internal data. No such data was used here.
- Upstream guidance favors version tags and changelog review. The checked release tag is therefore the code provenance, rather than current `main`.

## What changed in QC Platform

On 2026-11-11, the existing QC Platform TypeScript candidate trainer was extended with a narrowly scoped, typed adaptation of that canonicalization behavior in `server/domain/bgl_rule_normalization.ts`. It rounds thresholds to three significant digits, simplifies known binary predicates, retains tight bounds, rejects contradictory or unconditional rules, and sorts conditions consistently. The trainer now measures candidates using those returned conditions.

This is not a copy of the BGL R application or its full tree-ensemble pipeline. No R libraries, external dependencies, model artifacts, repository checkout, public datasets, or household records were added. The existing local learner, rule evaluator, privacy boundary, and seeded-only test posture remain in place. The adaptation does not execute upstream rule strings.

## Limits and reuse decision

The code change was tested with generated synthetic conditions and seeded training fixtures. These tests do not prove statistical performance, fit to a state, validation on Delaware cases, exact parity with the BGL pipeline, or suitability for operational or production decisions. The Delaware lists already in the project remain an unvalidated prior; this work did not retrain or revalidate them.

Apache-2.0 allows commercial use and derivative works subject to its conditions. The adapted file contains SPDX source and license identifiers; this note documents the release and modification, and the project retains the license copy. The license does not grant trademark rights or imply BGL/Georgetown endorsement. This repository record is not legal advice and does not clear unrelated code, data, images, research outputs, or model artifacts in the upstream repository.
