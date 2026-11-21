# Branch preservation for `jawnarch` and `qc_platform`

This is the versioned record of the November 21, 2026 branch check. It replaces
the Library report as the place to look up the findings. Git commits and the
filing test belong in their respective repositories; this document is not a
backup, a deployment record, or a substitute for a product test.

## What needs a repository or product home

| Work                                                                          | Where it belongs                                                                                 | Verified state                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Immediate rejection persistence in `jawn_vita_efile_diy`                      | `jawnarch/main`, in the filing service and queue                                                 | Present at [`3bb97bcc`](https://github.com/Nash0984/jawnarch/commit/3bb97bcc09e0cc1014a6b912cb6f72a445073c2d). The loopback PostgreSQL test confirmed the rejection and original attempt survived a restart.                                                                                                                 |
| Regression for refusing a resend and requiring fresh review of the correction | `artifacts/jawn-vita-efile-diy/tests/integration/filingLifecycle.postgres.test.ts` in `jawnarch` | Passed locally and is now in [open PR #61](https://github.com/Nash0984/jawnarch/pull/61), separate from [PR #60](https://github.com/Nash0984/jawnarch/pull/60). It is not yet on `jawnarch/main`. See the [filing verification](../../research/rules-inventory/VITA-TY2025-FILING-VERIFICATION.md) for the exact test scope. |
| Whole-return TY2025 XML validation                                            | The filing product’s source and tests in `jawnarch`                                              | [PR #60](https://github.com/Nash0984/jawnarch/pull/60) was open. Its tip has identical files to the newer tip of the branch for merged [PR #59](https://github.com/Nash0984/jawnarch/pull/59). The four changed files were not in `main` at the checked tip.                                                                 |
| Filing and branch evidence                                                    | `qc_platform` versioned documentation                                                            | This record and the linked filing verification belong in `qc_platform`. Do not copy the filing runtime, test, or raw tax data into it.                                                                                                                                                                                       |
| Older `replit-agent` checkpoints                                              | Retained Git history, not a feature merge                                                        | The tip adds no files to local `main`. Preserve the branch if the intermediate checkpoints matter; no archive outside this workspace was verified.                                                                                                                                                                           |

**Merge verification for PR #61:** The pushed one-file diff is identical to
the patch that passed the six-file local test run. The
[Semaphore check for PR #61](https://jawn.semaphoreci.com/workflows/fcdff618-9aed-44e9-af0e-c47897c301b8?pipeline_id=846b703f-4c03-46f5-bc1a-096803d79a20)
reports failure, as did the
[existing check on its `main` base](https://jawn.semaphoreci.com/workflows/f9596178-518b-464b-b4d5-7f7b38e9f953?pipeline_id=22eed59d-c6d0-4a13-a155-e52f66febb01).
Semaphore did not provide job details to this connection, so whether it ran
the filing regression is unverified. No check was bypassed.

## `qc_platform`: GitHub and the workspace differ

GitHub had only `main` at [`f2546414`](https://github.com/Nash0984/qc_platform/commit/f2546414abfe225de0da6e5a7061dd141597bba1).
Before this record was added, workspace `main` was at
`8049e30e9b1aacf1d1ccf2f0df1066facec5f7b1`, three commits ahead:

- `50457d25` and `7070d28a` preserve the two rounds of filing verification and
  the `qc_platform` comparison. These are tracked, but were not on GitHub.
- `8049e30e` added Library asset metadata, not the branch report or filing test.

| Local branch                    | Tip                                        | Effect if merged into local `main`                                                                                                                                                                                     |
| ------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `qc-supervisory-review-handoff` | `91757191`                                 | None. GitHub `main` already contains the tip via [PR #136](https://github.com/Nash0984/qc_platform/pull/136). The matching remote-tracking name is stale.                                                              |
| `main-repl/main`                | `50457d25`                                 | None. This tip is an ancestor of workspace `main`. Its workspace relationship was not verified; do not remove it based on this check.                                                                                  |
| `replit-agent`                  | `528cc4e3efaae66c4f2e27835551cf32cc3b5fd8` | No new product files. All 1,471 tracked paths match local `main` in content and mode. This branch has 115 additional commits, 112 of them merges; it retains intermediate versions, not an unmerged change at its tip. |

For `replit-agent`, all 115 commit records were enumerated and each commit’s
changed paths and file identities were compared with the current workspace
tree. Of those commits, 110 contain at least one intermediate file version, four
change files to the same versions already present, and one adds no file change
relative to its first parent. Twelve changed paths no longer appear at the
tip: six under `research/`, five under `settings/`, and one Git hook. None
were under `server/`, `portal/`, or `scripts/`. This identifies where history
would be lost; it does not approve restoring retired rules or old code.
Do not replay the 115 commits into the product or remove any workspace-related
branch on the assumption that matching files mean matching history.

## `jawnarch`: decisions for all 46 non-main branches

Compared to `main` at `3bb97bcc`. GitHub’s branch API and Git’s remote list
agreed. [PR #61](https://github.com/Nash0984/jawnarch/pull/61) and its branch
were created after this snapshot. The tip IDs below are snapshots, not
permission to delete a branch.

### Keep or preserve first

| Branch                                                          | Tip        | Finding                                                                                                                                          |
| --------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `vita/complete-ty2025-offline-validation`                       | `71ae7745` | Keep [PR #60](https://github.com/Nash0984/jawnarch/pull/60): four whole-return validation files not on `main`.                                   |
| `work-requirement-exemptions-match-statute`                     | `df621c46` | Keep [PR #39](https://github.com/Nash0984/jawnarch/pull/39): five commits, 70 changed paths; policy and runtime merit not reviewed here.         |
| `jules-16824375624441811588-db892421`                           | `191b2380` | Keep [PR #55](https://github.com/Nash0984/jawnarch/pull/55): disposable PostgreSQL tests and runner registration.                                |
| `perf/security-exceptions-async-file-read-12435405300080266708` | `a5650971` | Keep [PR #58](https://github.com/Nash0984/jawnarch/pull/58): changes how the `jawn_iee` security-exceptions route reads files.                   |
| `fix-hardcoded-secrets-siteadmin-13165478390931651789`          | `33bdc9e1` | Preserve before cleanup. Closed [PR #57](https://github.com/Nash0984/jawnarch/pull/57); six test files still differ from `main`.                 |
| `setup-semaphore`                                               | `242ea143` | Preserve before cleanup. Two commits retain a Semaphore starter workflow not on `main`; no open PR. Verify CI use before removing its reference. |
| `vita/ty2025-federal-amounts-and-mef-correlation`               | `ba409766` | Duplicate at the file level of PR #60, not of `main`. PR #59 merged an earlier tip. Keep PR #60 if cleaning up this older branch.                |

### No net file changes; history or workspace use may still matter

These six tips have the same files as their shared starting commits but
different commit IDs. Archive the IDs first if the intermediate history is
needed:

| Branch                                                          | Tip        |
| --------------------------------------------------------------- | ---------- |
| `jules-12398739497508755219-1992db42`                           | `6e090631` |
| `jules-1332831638203359710-e8594507`                            | `05ae7cd0` |
| `jules-13329723385125926760-93d3e184`                           | `4a009112` |
| `jules-14405677646633688398-4e12af51`                           | `37998c4f` |
| `jules-8758564579887165482-9376c08b`                            | `e20ea992` |
| `perf/replace-fs-readfilesync-rlspolicies-18291920108068863166` | `b6b39c81` |

All 33 tips below are in `main`’s commit history. Three are named like Replit
workspace branches; verify their ownership before changing them.

| Branch                                          | Tip        | Cleanup note                |
| ----------------------------------------------- | ---------- | --------------------------- |
| `replit-current-2026-11-07`                     | `a83239ce` | Verify workspace ownership. |
| `replit-merge`                                  | `7319323d` | Verify workspace ownership. |
| `replit-workspace`                              | `a83239ce` | Verify workspace ownership. |
| `applicant-links-use-app-url`                   | `ac356db8` | No unique commits.          |
| `ccr-75ea675f-t2e2cr`                           | `4bd64353` | No unique commits.          |
| `ccr-dbafbcbe-d870xc`                           | `dbceb806` | No unique commits.          |
| `ccr-dbafbcbe-d870xc-z3-matrix`                 | `8fe3b3f3` | No unique commits.          |
| `circleci-project-setup`                        | `404967e7` | No unique commits.          |
| `circleci-verify`                               | `e10d3fee` | No unique commits.          |
| `claude/abawd-exemptions-pl119-21`              | `21a760ae` | No unique commits.          |
| `claude/abawd-unknown-exemption-review`         | `99d893ab` | No unique commits.          |
| `claude/new-session-0rpsma`                     | `9ece5d64` | No unique commits.          |
| `claude/wonderful-feynman-04w5f2`               | `4f470e74` | No unique commits.          |
| `claude/z3-rebuild-rule-corpus-ntmi6k`          | `e5a4570e` | No unique commits.          |
| `codacy-coverage-upload`                        | `47aa78f8` | No unique commits.          |
| `consent-stage-guard-2026-10-20`                | `412ad696` | No unique commits.          |
| `continuous-testing`                            | `9b682501` | No unique commits.          |
| `database-test-fixes`                           | `9ce7123c` | No unique commits.          |
| `demo-defects-2026-11-06`                       | `16fb23f0` | No unique commits.          |
| `et-component-citations`                        | `87cb64fc` | No unique commits.          |
| `jules-14830595782232108812-4f4cab7a`           | `29fe5732` | No unique commits.          |
| `jules-16207386220214432797-0a715855-v3`        | `a86b1f7d` | No unique commits.          |
| `jules-9179077762750231298-90270828`            | `400306ec` | No unique commits.          |
| `main-check-failures`                           | `fe30863c` | No unique commits.          |
| `renewal-links-portal-routes`                   | `11b4044f` | No unique commits.          |
| `return-signature-integrity`                    | `d6ef2795` | No unique commits.          |
| `screen-label-fixes`                            | `28fede6b` | No unique commits.          |
| `sec001-public-tax-gemini-allowlist-2026-10-20` | `d904cdad` | No unique commits.          |
| `security-high-fixes-2026-10-23`                | `896ea451` | No unique commits.          |
| `sentry-error-reporting-2026-10-23`             | `6dedca9c` | No unique commits.          |
| `ty2025-tax-tables-2026-10-23`                  | `017f3072` | No unique commits.          |
| `vita-help-search-fix`                          | `c1e878f0` | No unique commits.          |
| `z3-agency-scope`                               | `626d3f53` | No unique commits.          |

Before removal, check that the tip and PR status still match and confirm that
no development workspace, deployment, CI job, or collaborator depends on it.
This check did not change existing branches, merge code, or deploy anything.
