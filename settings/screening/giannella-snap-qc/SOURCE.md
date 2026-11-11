# Source of these files

Eric Giannella, Better Government Lab, Georgetown University: `snap_qc`, version v2.7.0, git commit eedb3f5027d1e22905c69734a96635c46d031033 (merge of staging-v2.7 into main, 2026-10-06). Licence: Apache 2.0 (the `LICENSE` file beside this one; the upstream README says "use and build on the code, ideas, or results freely").

Copied unchanged: `LICENSE`, `DATA_DICTIONARY.md`, `UPSTREAM_LISTS_README.md` (the upstream `state_delivery_lists/README.md`), and the Delaware delivery lists in `lists/` (blended and national-only, 5% and 10% review budgets, mined on public QC data FY2022-24).

Status: vendored 2026-10-13 for the risk screen. On 2026-11-11, Applied Policy Systems reviewed the pinned release, Apache-2.0 terms, and the narrow rule-normalization adaptation recorded in `docs/third_party/BETTER_GOVERNMENT_LAB_SNAP_QC.md`. The four lists remain an unvalidated prior for Delaware; this project is synthetic-only and did not test them on household records. They come from public QC data, which the upstream README says shows a state only 43% to 91% of its own error cases.

The application separately adapts only `canonicalize_rule` from `rule_mining_helpers.R` at the v2.7.0 commit above into `server/domain/bgl_rule_normalization.ts`. That typed helper is licensed under Apache-2.0, has a source and modification notice, and does not include the upstream R engines, model files, or data. The entire external repository was not copied or executed.

This replaced `georgetown-trees.json` (and the tools/trees scripts that built it), which was transcribed by hand from images, had transcription errors and has no licence text. Both were removed 2026-10-14; they remain in git history.
