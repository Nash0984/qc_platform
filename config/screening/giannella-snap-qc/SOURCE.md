# Source of these files

Eric Giannella, Better Government Lab, Georgetown University: `snap_qc`, version v2.7.0, git commit eedb3f5027d1e22905c69734a96635c46d031033 (merge of staging-v2.7 into main, 2026-10-06). Licence: Apache 2.0 (the `LICENSE` file beside this one; the upstream README says "use and build on the code, ideas, or results freely").

Copied unchanged: `LICENSE`, `DATA_DICTIONARY.md`, `UPSTREAM_LISTS_README.md` (the upstream `state_delivery_lists/README.md`), and the Delaware delivery lists in `lists/` (blended and national-only, 5% and 10% review budgets, mined on public QC data FY2022-24).

Status: vendored 2026-10-13 for the risk screen. Not yet reviewed by a human at Applied Policy Systems. These lists come from public QC data, which shows a state only 43% to 91% of its own error cases (upstream README). They are an unvalidated prior for Delaware until tested on Delaware's own cases.

This replaced `georgetown-trees.json` (and the tools/trees scripts that built it), which was transcribed by hand from images, had transcription errors and has no licence text. Both were removed 2026-10-14; they remain in git history.
