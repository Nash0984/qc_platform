<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# Closed questions

Read this before starting any research or review. Each line is one settled question: what was tried, the verdict, the date, and where the evidence lives. Reopen a line only with new evidence, and say what the evidence is. Open work lives in `backlog.md`.

## JAWN code and data

- 2026-10-10: Replit jawn-iee and jawn-quality-control read in full. Verdict: no value promotable to tier 0 or 1 without a primary-source check. Evidence: `research/rules-mining/replit-jawn-iee-findings.md`.
- 2026-10-23: JAWN QC prediction files (jawnarch main 5282692eb: `snapQcTrees.ts`, `snapErrorPrediction.service.ts`, `fns310PolicyRules.service.ts`, `hr1CostShare.ts`) checked against the FNS-380-1 form and Public Law 119-21. Verdict: do not copy. The trees were copied by hand from images, the weights were never learned, element codes are mislabeled, and the cost-share tiers are wrong at 8 and 10 percent. Evidence: session of 2026-10-23, summarized in `handoff-qc-platform.md`.
- 2026-10-23: the 12 Neon projects read with SELECT queries only. Verdict: no SNAP QC data that qc_platform lacks. The `qc-platform` database holds 971 rule records, older than the repo's 997. Evidence: `handoff-qc-platform.md`, section 8.
- Still open: a full check of `jawn-iee` as a neurosymbolic rules engine against qc_platform (`backlog.md`). Start from the 2026-10-10 read above.

## Docs and GitBook

- 2026-10-23: GitBook Git Sync reads `docs/` through `gitbook-docs.yaml`. A root `.gitbook.yaml` is ignored, because GitBook reads it only inside the mapped content directory. Evidence: GitBook "Content configuration" page, read 2026-10-23.
- 2026-10-23: no reconnect of Git Sync is needed. The merge of PR #40 imported all 28 pages from GitHub to GitBook at 2026-10-24 00:08 UTC. Evidence: GitBook `getSpaceGitInfo` for space BgwH04kzvJ8QPsBRd6SU.
- 2026-10-23: GitBook publishes no house writing style. Its Style guide feature offers a Google template built from the Google developer documentation style guide. Evidence: gitbook.com/docs/creating-content/styleguide, read 2026-10-23.

## Better Government Lab research

- 2026-10-23: the Giannella, Yale SCALE Lab and Aspen group are research partners, not competitors. Their methods are extracted into qc_platform; matching their v2.7.0 workbook is not the goal. Evidence: owner's words, 2026-10-23.
- 2026-10-23: `unc_rawben_rel_max` in `server/domain/second_look_features.ts` floors net income at zero, so it never passes 1.0 and rules testing above 1.0 never fire. Verdict: defect, logged in `backlog.md`. Evidence: the uncapped benefit brief (May 22, 2026) and the June 1, 2026 evaluation deck.
- 2026-10-23: upstream retired its grid search on 2026-08-16. Verdict: do not build one. Evidence: snap_qc v2.7.0 workbook notes.

- 2026-10-26: `unc_rawben_rel_max` fixed: net income may go below zero, the share comes from the line 33 rate, and a household with more deductions than income reads above 1.0. Evidence: `test/second_look_features.test.ts`, the Better Government Lab brief of May 22, 2026.
- 2026-10-24: `rawben_rel_max` uses the certified allotment; upstream uses a reconstruction of the same certified figure that agrees within $1 on 97.9 percent of clean cases. Verdict: keep the certified figure. Evidence: snap_qc findings section 38.
- 2026-10-24: excess shelter after the homeless deduction matches snap_qc `staging-v2.7`, which sets shelter to zero when a homeless deduction applies. Verdict: no change.
- 2026-10-24: `homeless` reads the case's homeless flag, matching upstream (`homeded != 1`, munging line 979). Verdict: no change; open question 3 in `docs/SECOND_LOOK_DESIGN.md` can close.
- 2026-10-24: the full snap_qc repo (main `eedb3f5`, branch `staging-v2.7` `b53f340`) was read and compared with the platform. Findings are in `backlog.md`.

## Competitors

- 2026-10-23: "no product ships more of the Better Government Lab method set than qc_platform" is probably true, about 65 percent confidence. "No product does more in practice" is false: SAS, Deloitte, Massachusetts PERM and the Pennsylvania SNAP Case Checker are live in agencies. Evidence: `docs/COMPETITOR_PARITY.md` and the session of 2026-10-23.

## Repository and storage

- 2026-12-12: the census files (`research/rules-inventory/repository-census/`) were removed from the history of `main` and 7 `claude/*` branches with `git filter-repo`. Verdict: done for branches. The 267 `refs/pull/*` copies still reach 6 census commits. The owner decided on 2026-12-12 not to ask GitHub Support to remove them (private repo, 0 forks), so the census files stay reachable through those refs. Evidence: a fresh clone of the remote, 2026-12-12.
- 2026-12-12: the Neon org lists 5 projects, not the 12 read on 2026-10-23. The 4 projects besides `qc-platform` have 0 storage buckets. Evidence: Neon `list_projects` and `list_storage_buckets` on each default branch, 2026-12-12.
- 2026-12-12: the server reads the reference-data bucket with the branch S3 credentials held as a server secret. Presigned URLs are not used for server reads. Evidence: the Neon object storage skill (parent `neon` skill), read 2026-12-12; owner agreed the same day.
- 2026-12-12: Wraplet has no record in any tool, repo or doc, and the owner does not know it. Verdict: dropped. Reopen only with a name and a location.
- 2026-12-18: SonarCloud has two servers analyzing `Nash0984_qc_platform`, `sonarcloud.io` (organization `nash0984`) and `sonarqube.us`. Verdict: `sonarcloud.io` is the record for quality gates and issue counts. Evidence: owner's words, 2026-12-18; both bots passed PR #278 with 0 new issues.
- 2026-12-21: The owner clarified that `sonarqube.us` (organization `nash0984`) is the active project for current gate checks, superseding the 2026-12-18 host choice above. The live gate was `OK` on main commit `0cf826e1b8a56f5cc70347bdfd574384db963d54`; its new-code conditions all passed while 37 unresolved issues remained. Evidence: owner clarification and live read-only API response, 2026-12-21.
