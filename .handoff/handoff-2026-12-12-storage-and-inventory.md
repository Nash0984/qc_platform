# Handoff: reference data move and asset inventory, 2026-12-12

## First step: inventory three areas

1. **Replit.** Six apps under `grahamoneill`. Check each for stored files or data, not just code.
   - community-partner-verification-reporting-portal (31041c3b-6bb1-43af-9d68-99e2e7e36a7c), updated 2026-12-12
   - qc_platform (28f5b2dc-f89a-414c-aa06-63ba88302227), updated 2026-12-11
   - jawnarch (3855e926-7544-4cae-93b9-5aa23f10343f), updated 2026-12-10
   - jawn_the_younger (8a0a40f7-e955-431d-9eae-2d975eca6adc), updated 2026-12-09
   - tax-benefits-policy-system (34ff58e1-1295-43b1-960b-221d3f7b75e6), updated 2026-12-05
   - apsllccode (428a3ba1-dcc9-414c-a74c-7e6dfdb67832), updated 2026-11-24
2. **Neon.** Five projects under org `org-sweet-boat-76512101`. Only `qc-platform` (holy-grass-96741258) was checked for buckets, on branch `br-weathered-breeze-bbm7tfs1`.
   - Also check: green-darkness-84186847 (tax-roundtable-site), misty-star-37051748 (qc-platform-railway), divine-tooth-29053730 (tax-benefits-policy-system), polished-wave-33906205 (community-partner-verification-reporting-portal).
3. **Wraplet.** Not yet identified. No tool or repo reference was found. Owner to name it and say where it lives.

## State of the data move

- Branch `main` at fd7383a holds `research/`, `settings/sources/`, `settings/screening/` and `analysis/` again (PR #259 revert). `npm run test:fast` on main: 1,280 tests, 0 fail.
- Census files removed from the tree in PR #260. Still in git history. Purge is an owner decision.
- Neon bucket `qc-platform-reference-data` (private) created in `qc-platform`. Object `reference-data-2026-12-12.tar.gz`, 79 MB, uploaded HTTP 200. SHA-256 7ffc4a1e3bc80dcd46469aff1b29d497927439240e12764f6167ec87e0a52e11.
- Per-file checksums for the archive: `/tmp/claude-0/s/930168734113/scratchpad/SHA256SUMS` (3,151 lines), file list at `.../scratchpad/filelist.tsv`. The scratchpad may be cleared; regenerate from `git archive main` if lost.
- Google Drive folder `qc_platform reference data, 2026-12-12` (id 1huN5NOEPeJxMhDMCpWYeqO-jF8VpmGH_) holds `sources.json` only. Upload is incomplete.

## Next steps, in order

1. Finish the inventory above and write the results here.
2. Write the loader: fetch the archive from the bucket, verify each file against SHA256SUMS, cache locally. Tests use a small committed fixture set.
3. Point `server/rules/tax_rule_corrections.ts` and the other readers at the loader. Delete the repo copies in one PR after tests pass.
4. Decide on git history purge of the census.
5. Fix the stale references in `analysis/jawnarch/harvest/portfolio-analytics-roadmap.json` and `research/rules-mining/outside-name-removals-2026-12-06.json`.
6. Run `npm run typecheck` and `npm run verify` on the branch before merging step 3.

## Owner decisions still open

- Credentials: the server needs read access to the bucket. Neon presigned URLs expire. Choose a long-lived key or a signed-URL refresh.
- Whether the Drive copy should be completed file by file (3,149 uploads, 5 files over the 7 MB limit) or dropped.
- Wraplet location and what it holds.
