<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# qc_platform preflight

Run 2026-10-30 on branch `ccr-be3afd3b-4zwkoo` at `02b74e1`, by `/code-modernization:modernize-preflight`. Target: `/home/user/qc_platform` (there is no `legacy/` folder; the repo root is the system). Harvest sources: jawnarch (GitHub, read only) and the Replit app `3855e926-7544-4cae-93b9-5aa23f10343f` (read through the Replit connector, read only).

## Check 0: answers from the owner, verbatim

1. Scope: "Whole system". qc_platform is the target; jawnarch and Replit are read-only harvest sources; no outside consumers.
2. Build and test, CI time: "I don't know, but it's definitely not correct at all"
3. and 4. Bespoke build infrastructure and prior attempts: "No there's been many different iterations of me trying to fix this and I think that just the complexity is the problem but I don't really know"
4. Off limits: "Everything but primary sources may change. We're going to have to update things like pipelines and and the exact files for the way gnella does it cuz we don't want to just copy them. They're they're patterns are we're using so that we can go make sure that we're using the right technical standards just like them"

Read for downstream commands:

- Primary sources (the stored law and policy texts in `settings/sources/`) stay as published. Everything else may change, including the CI pipeline.
- The Giannella snap_qc delivery lists (`settings/screening/giannella-snap-qc/`) are a pattern to follow with the right technical standards, not files to copy as they are.
- The owner reads the CI result as wrong. Measured below: CI runs, but it stores no test results, so CircleCI cannot show which tests ran.

## Check 6: scope boundary

qc_platform is a standalone repository. Nothing sits above it: `git rev-parse --show-toplevel` is the repo itself. No manifest or import points outside it (the TypeScript typecheck resolves every import inside the tree).

- Outbound: none at build or run time. Harvest reads jawnarch and Replit as sources. jawnarch is not cloned in this container; clone it in full (read only) before any harvest step.
- Inbound: none. Product rule: standalone products have no ties to other JAWN products, except reading the agency's own eligibility system.

## Status

| Check                 | Status | Found                                                                                                                                                                                                                                                                              | Fix                                                                                            |
| --------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 0 Owner answers       | ⚠️     | 5 answered; CI time unknown                                                                                                                                                                                                                                                        | Measured in Check 3                                                                            |
| 1 Stack               | ✅     | TypeScript 470 files, 115,275 code lines (cloc 1.98); SQL 1 file, 2,370; Python 8, 1,991; shell 4, 178; Markdown 65. Fastify 5 server, PGlite database, React portal built with Vite and pnpm, Python ml_pipeline                                                                  | none                                                                                           |
| 2 Analysis tools      | ⚠️     | cloc 1.98 and lizard 1.24.3 installed today; scc, glow and delta missing                                                                                                                                                                                                           | `apt install glow git-delta`; scc from its GitHub release. cloc covers scc's job               |
| 3a Build definition   | ⚠️     | `.circleci/config.yml`: orb circleci/node 7.2.1, ubuntu-2404 machine, Node from `.nvmrc` (24) and a Node 26 run, pnpm 10, `npm run verify` split into checks plus 3 test shards per Node version; lint tools pinned there (ruff 0.17.2, reuse 6.2.0). No private feed, no `.npmrc` | Store test results (below)                                                                     |
| 3b Smoke test         | ⚠️     | Level 2 passes here: `npm run typecheck` (TypeScript 7.0.2) exit 0, `pnpm build` in portal/ passes, Z3 proof test 4 pass (z3-solver 5.2.0, WebAssembly), test:fast 724 tests, 720 pass, 0 fail. This container runs Node 22.22.0 and ruff 0.16.9, against 24 and 0.17.2 in CI      | Run local checks on Node 24; match ruff to CI                                                  |
| 3c CI result          | ⚠️     | Last run (02b74e1): 8 jobs succeeded in 9 min 8 s. CircleCI holds 0 test results for every shard: the config has no `store_test_results` and no JUnit reporter, so a passing job cannot show which tests ran or that any were skipped                                              | Add Node's `--test-reporter=junit` beside the spec reporter and `store_test_results` per shard |
| 4 Source completeness | ✅     | 0 unresolved imports (typecheck); DDL in `server/db/schema.sql` (144 tables); routes in code and `openapi.json` (401 operations); no jars, DLLs or other binaries without source; 26 PDFs are stored sources. No deployment descriptor (the CI Dockerfile was removed in PR #70)   | Deployment config is a release-1 need, not a preflight block                                   |
| 5 Context             | ⚠️     | No telemetry: no agency runs qc_platform and there is no real data. Git: 504 commits since 2026-10-07; the clone was shallow and was fetched in full today                                                                                                                         | none                                                                                           |
| 6 Scope               | ✅     | Standalone repo; no inbound or outbound build ties                                                                                                                                                                                                                                 | Clone jawnarch before harvest                                                                  |

## Readiness per command

| Command                    | Verdict         | Reason                                                                                                                                       |
| -------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| assess, map, extract-rules | Ready           | Stack detected, cloc and lizard present, 0 missing imports. ASSESSMENT.md and BUSINESS_RULES.md predate today's map fixes and need a refresh |
| brief                      | Ready-with-gaps | The three discovery artifacts exist; refresh ASSESSMENT.md and BUSINESS_RULES.md first so the brief reads current counts                     |
| harden                     | Ready           | eslint-plugin-security decision pending on the upgrade branch; claude-security:scan available                                                |
| transform, reimagine       | Ready-with-gaps | Target stack builds and tests here. Equivalence tests against harvested JAWN code need jawnarch cloned                                       |
| uplift                     | Ready-with-gaps | Node 22 here, 24 and 26 in CI; the upgrade branch carries the newest stable versions                                                         |

Most important fix: make CI store test results, so a green run proves which tests ran.
