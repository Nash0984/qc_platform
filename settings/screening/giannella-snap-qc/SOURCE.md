# Source of these files

Eric Giannella, Better Government Lab, Georgetown University: `snap_qc`, version v2.7.0, git commit eedb3f5027d1e22905c69734a96635c46d031033 (merge of staging-v2.7 into main, 2026-10-06). Licence: Apache 2.0 (the `LICENSE` file beside this one; the upstream README says "use and build on the code, ideas, or results freely").

Copied unchanged: `LICENSE`, `DATA_DICTIONARY.md`, `UPSTREAM_LISTS_README.md` (the upstream `state_delivery_lists/README.md`), and the Delaware delivery lists in `lists/` (blended and national-only, 5% and 10% review budgets, mined on public QC data FY2022-24).

Status: existing upstream priors for Delaware, not agency validation. They remain separate from the newly built official-USDA public-reference hypothesis pool. Their public source population and 2026-dollar financial thresholds are not interchangeable with agency-certified nominal-dollar inputs. Upstream benchmark percentages are not qc_platform effectiveness evidence.

The application adapts normalization and the ensemble-mining methodology into its Python/TypeScript candidate lifecycle, without the R runtime, bundled datasets, fitted models or prebuilt national pools. Exact versions, dependency terms, deliberate differences and independent validation limits are in `docs/third_party/BETTER_GOVERNMENT_LAB_SNAP_QC.md`. No new state workbook or delivered state list was imported for this integration.

This replaced `georgetown-trees.json` (and the tools/trees scripts that built it), which was transcribed by hand from images, had transcription errors and has no licence text. Both were removed 2026-10-14; they remain in git history.
