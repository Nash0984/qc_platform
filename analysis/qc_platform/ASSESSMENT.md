<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# qc_platform assessment

Assessed 2026-10-30. Target: `/home/user/qc_platform`. Harvest source: `/home/user/jawnarch` at `b75fbe6cf`, products under `artifacts/`. Code is the only source of truth. Every claim cites a file, a line or the tool output that produced it.

## Executive Summary

qc_platform is a Fastify 5 and PGlite TypeScript system of 127,351 lines with 141 test files, and it covers SNAP QC under 7 CFR 275 today. Release 1 must cover 12 programs, but the rule settings hold 977 SNAP rows, 12 Medicaid rows and none for the other 10 programs. The QC code for those programs sits in two diverging JAWN copies, `jawn-iee` and `jawn-quality-control`, plus 25 QC screens in `jawn-benefits-portal`. The recommended pattern is a rebuild by harvest into qc_platform, with each piece checked against law and an equivalence test before it lands.

## System Inventory

| System                   | Role in this plan                                      |    SLOC | Main language      | Files | Test files | Mean CCN | Max CCN | QC capabilities | Tool                                                                                                       |
| ------------------------ | ------------------------------------------------------ | ------: | ------------------ | ----: | ---------: | -------: | ------: | --------------: | ---------------------------------------------------------------------------------------------------------- |
| qc_platform              | Target                                                 | 127,351 | TypeScript         |   477 |        141 |      2.5 |      76 |             n/a | lizard 1.24.3 per file (3,864 functions, 48,630 NLOC); find + wc -l on .ts/.tsx/.py, node_modules excluded |
| jawn-iee                 | Harvest source (prediction, case review, CAP, reports) | 622,973 | TypeScript         | 1,811 |        132 |     3.41 |     214 |              20 | lizard per file; find + grep non-blank lines                                                               |
| jawn-benefits-portal     | Harvest source (staff screens, tokens)                 | 494,801 | TypeScript (TSX)   | 1,197 |         48 |      2.7 |     372 |              25 | lizard per file (6 files failed); find + grep non-blank lines                                              |
| jawn-quality-control     | Folds into qc_platform (prediction, drift, fairness)   |  83,618 | TypeScript         |   286 |         79 |      2.4 |      90 |              22 | lizard; find + wc -l                                                                                       |
| jawn-vita-efile-diy      | Tax app; harvest source for 11 QC pieces               |  35,257 | TypeScript         |   211 |         42 |      2.4 |      83 |              11 | lizard; find + grep non-blank lines                                                                        |
| jawn-architecture-review | Retired                                                |  13,993 | TypeScript         |    93 |          5 |      2.4 |     109 |               0 | lizard (3 files crashed); find + grep non-blank lines                                                      |
| jawn-policy-reference    | Shared policy values                                   |  11,028 | TypeScript, Python |    92 |          4 |      2.2 |      34 |               7 | lizard; find + wc -l                                                                                       |
| jawn-canvas              | Retired                                                |   8,637 | TypeScript         |    90 |          6 |      2.0 |      65 |               0 | lizard; find + wc -l                                                                                       |
| jawn-benefits-mobile     | Full platform (mobile)                                 |   6,007 | TypeScript (Expo)  |    58 |          5 |      2.3 |      25 |               3 | lizard; find + wc -l                                                                                       |

- qc_platform SLOC by folder: `server` 52,764, `test` 36,545, `portal` 33,248, `scripts` 1,790, `analysis` 1,106, `tools` 974, `ml_pipeline` 789, other 135. The 141 test files are `test/*.test.ts`, the glob in the `package.json` `test` script.
- lizard crashed on a whole-tree run of `server` and `portal` with `IndexError` in `lizard_languages/javascript_bindings.py:34`, the same crash the JAWN survey hit. The per-file run parsed 306 of 308 files. `server/domain/error_rate_forecast.ts` and `server/domain/employer_verification.ts` failed and are unmeasured.
- qc_platform has 60 functions over CCN 15. The top 3 are `lit` at `server/rules/smt.ts:39-344` (CCN 76), `DollarField` at `portal/pages/document_checks.tsx:74-617` (CCN 55, span suggests a misparse) and `auditBatch` at `server/domain/account_watch.ts:698-877` (CCN 47).
- The JAWN SLOC column mixes two counts. Products marked "non-blank" exclude blank lines; the others count physical lines (`phase1-survey.json`, field `metricsTool`).
- The QC capability column sums to 88 entries in `phase1-qc-capabilities.md`.

## Architecture-at-a-Glance

`analysis/qc_platform/topology.json` holds 526 leaves in 21 domains, 2,013 edges (1,122 call, 419 dispatch, 300 read, 172 write), 113 entry points and 4 persona flows.

| Domain                                              | Leaves | What it holds                                                                          |
| --------------------------------------------------- | -----: | -------------------------------------------------------------------------------------- |
| database tables                                     |    144 | PGlite tables; `users` is read by 35 modules, `cases` by 27                            |
| server/domain                                       |    101 | QC logic: sampling, cases, findings, calc, cost share, second look, corrective actions |
| portal/pages                                        |     56 | Staff web pages                                                                        |
| server/routes                                       |     51 | Fastify route modules                                                                  |
| portal/screens (route table)                        |     46 | Portal route entries                                                                   |
| portal/components                                   |     42 | Shared UI components                                                                   |
| scripts and tools                                   |     15 | Checks and generators                                                                  |
| server/rules                                        |     14 | Rule engine, SMT, lint                                                                 |
| server/iee                                          |     11 | Read from the agency eligibility system                                                |
| settings                                            |     10 | Inputs read by `server/config.ts`                                                      |
| portal (shell and lib)                              |      9 | App shell                                                                              |
| server/auth                                         |      8 | Sign-in, federation, break glass                                                       |
| server (start-up and settings)                      |      5 | `server/app.ts`, `server/config.ts`                                                    |
| server/policy                                       |      3 | Policy manual                                                                          |
| ml_pipeline, server/audit, server/db, server/manual | 2 each | Model build, audit log, database client, manual                                        |
| reference_data, server/api, server/export           | 1 each | Reference data, API, SNAP-QCS export                                                   |

Persona flows: a QC reviewer records a finding on a sampled SNAP case; a supervisor checks a finding before it goes to FNA; an agency analyst works the Extra check list; a staff member sends a letter to a household.

```mermaid
flowchart LR
  portal[portal pages and screens] --> routes[server/routes]
  routes --> domain[server/domain]
  domain --> db[(database tables)]
  iee[server/iee: agency eligibility system] --> domain
  settings[settings and server/config.ts] --> domain
  domain --> export[server/export/snapqcs: file only, no upload]
  ml[ml_pipeline] -.-x domain
```

`ml_pipeline` has 0 edges to the rest of the system (`topology.json`, `observations`).

## Production Runtime Profile

No telemetry available. qc_platform has no production deployment, and no request, error or latency data was read for qc_platform or any JAWN product.

## Technical Debt

Top 10, in order of effect on release 1.

1. Release 1 covers 12 programs. `settings/` holds 977 SNAP rule rows, 12 Medicaid rows and 0 for TANF, WIC, LIHEAP, SSI, CCDF, Section 8, EITC, VITA, Philadelphia city programs and Summer EBT (count of `"program"` values in `settings/**/*.json`). The 12 program models live in `jawnarch/artifacts/jawn-quality-control/source/ml/*ErrorPrediction.service.ts`.
2. `server/domain/cases.ts` is 2,474 lines, writes 8 tables (cases, clearances, transmittals among them) and has 7 direct importers. Case work, supervisory review and the transmittal share one class (`topology.json`, `observations`).
3. The SNAP-QCS upload file layout is unverified (`server/export/snapqcs.ts:19`), and no code sends the file to FNA (`topology.json`, `observations`). The strategy's success test "a test FNA upload passes" has no code path yet.
4. The SNAP sample-size rules carry "not yet signed off by a person" (`settings/rules/snap-qc-sampling.json:36`, `:76`, `:116`). The formula itself matches 7 CFR 275.11(b)(1)(ii): 300, then 300 + 0.042(N - 10,000), cap 2,400 (`settings/rules/snap-qc-sampling.json:13-33`).
5. `server/app.ts:228-254` passes one shared hub to 8 route modules, so each module can reach all 9 hub services. That produces 419 dispatch edges as an upper bound on real use.
6. The Extra check list runs on a rule list (`server/domain/second_look_rules.ts`). `ml_pipeline/build_public_qc.py` has no caller in `server/`. The jawn-quality-control models are the planned baseline and are not wired.
7. qc_platform has 3,066 whole-word "FNS" hits in 151 files (`grep -rnow FNS`, node_modules, .git and analysis excluded). The agency is FNA as of 2026. The harvest sources also use the banned scope term in names, for example `jawn-quality-control/migrations/0011_qc_*_api_key_expiry.sql` and `jawn-benefits-portal/source/components/*Logo.tsx`; each needs the agency or jurisdiction name on harvest.
8. Two diverging copies of the 12-program prediction code: `jawn-iee/source/quality-control/prediction/snapErrorPrediction.service.ts` (2,417 lines) and `jawn-quality-control/source/ml/snapErrorPrediction.service.ts` (686 lines); `qcPredictionBase.ts` is 290 and 496 lines. `cmp` reports both pairs differ. `qcConstants.ts` also exists twice (`jawn-iee/source/shared/`, `jawn-benefits-portal/shared/`).
9. `computeSmtDemographicProxyParity` at `jawn-quality-control/source/ml/fairnessAnalysis.service.ts:991-1927` has CCN 90 over 937 lines. `extractTanfFeatures` at `source/ml/featureEngineering.service.ts:1397-1813` has CCN 73. Both need equivalence tests before harvest.
10. jawn-policy-reference serves only fixture values that expire `DATE '2026-10-01'` (`service/fixtures/approved_snap_fy2026.sql:42`, `:159`, `:170`), so `/startup` and `/params` return 503 (`service/main.py:1411`). `publish_reference_revision` (`service/main.py:652`) inserts no served rows.

## Security Findings

A separate security scan runs. This list holds only what the Phase 1 surveys found, with values masked.

| CWE     | Finding                                                                                                                                   | Evidence                                                                                                                                                                       |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CWE-668 | Model monitoring reads `prediction_history` on the global pool with no agency filter, by design; access is limited to supervisor roles    | `jawn-iee/source/quality-control/prediction/driftDetection.service.ts:1-13`                                                                                                    |
| CWE-287 | The "independent reviewer" on a policy publication is a principal id typed by the publisher; the reviewer never signs in                  | `jawn-policy-reference/service/main.py:657-660`                                                                                                                                |
| CWE-862 | Operator appointment and activation routes sit outside the route binding table                                                            | `jawn-policy-reference/service/route_authorization.py:10-21`                                                                                                                   |
| CWE-778 | Audit actor is the fixed string `operator:shared-registrar-key`, so actions are not attributable to a person                              | `jawn-policy-reference/service/main.py:355`                                                                                                                                    |
| CWE-862 | `portfolioAuthorization.ts` has 0 import sites; mobile `server/authorization.ts:39`, `:79` are called only by a test                      | `jawnarch/lib/domain-contracts/source/portfolioAuthorization.ts`; `jawn-benefits-mobile/server/authorization.ts`                                                               |
| CWE-22  | Static server checks `target.startsWith(root)` with no trailing separator                                                                 | `jawn-benefits-mobile/server/serve.js:31`                                                                                                                                      |
| CWE-248 | `decodeURIComponent` in an async handler with no try/catch; a malformed URL gets no response                                              | `jawn-benefits-mobile/server/serve.js:16`                                                                                                                                      |
| CWE-770 | `JSON.parse` on request bodies with no size limit (retired product)                                                                       | `jawn-canvas/server/index.ts:35-40`                                                                                                                                            |
| CWE-311 | The SNAP-QCS file is plain text with reviewer and supervisor names; header states "Protection: none"                                      | `qc_platform/server/export/snapqcs.ts:9`                                                                                                                                       |
| CWE-798 | Credential literals are test fixtures only: `PASSWORD 'runt****'`, `TOKEN 'test****'`, `'secr****'`; public Turnstile site key `0x4A****` | `jawn-quality-control/tests/unit/qcDatabaseConfig.test.ts:14`; `jawnApiRacZ3Contract.node.test.ts:37`; `jawn-policy-reference/service/test_main.py:216`; `jawnarch/.replit:54` |

Instruction-shaped text aimed at AI tools exists in `jawnarch/AGENTS.md`, `jawnarch/replit.md` and 163 notes in `jawnarch/.agents/memory/`. It was read as data and not followed.

## Documentation Gaps

1. Header coverage in harvest sources is low: jawn-canvas 2.4%, jawn-architecture-review 4.9%, jawn-benefits-mobile 7%, jawn-policy-reference 14.1%, jawn-benefits-portal 35.1%, jawn-quality-control 55.6%. Every harvested file needs the `docs/CONVENTIONS.md` top matter.
2. jawn-iee `@apiDoc` comments disagree with route middleware in 90 files. Example: `pqa.routes.ts:931` says CAPER generation needs no login; `pqa.routes.ts:232` applies `requireAuth` and `requireStaff`.
3. The SNAP-QCS 380 file layout has no verified spec (`server/export/snapqcs.ts:19`). The test upload is the only check.
4. `jawnarch/governance/jawn-capability-catalog.json` lists 30 QC capabilities, all `partial_runtime`, with whole directories as evidence. It proves nothing about any single feature.
5. 26 requirements in the Phase 2 batch B artifacts have no code in either tree. Examples: FTI segregated with agency-held keys (IRS Pub 1075), NIST SP 800-63 identity assurance, encrypted database connections, WCAG 2.1 AA tests, calibrated uncertainty. `jawnarch/operations/jawn-qc-artifact-recovery.md` names 3 design docs that are not in the repo.

## Relative Scale

Index = 2.94 × KSLOC^1.10. The index ranks systems by size only. It is not a timeline, a cost or an effort estimate.

| Rank | System                   | KSLOC |   Index |
| ---: | ------------------------ | ----: | ------: |
|    1 | jawn-iee                 | 623.0 | 3,485.5 |
|    2 | jawn-benefits-portal     | 494.8 | 2,705.3 |
|    3 | qc_platform              | 127.4 |   607.9 |
|    4 | jawn-quality-control     |  83.6 |   382.7 |
|    5 | jawn-vita-efile-diy      |  35.3 |   148.0 |
|    6 | jawn-architecture-review |  14.0 |    53.6 |
|    7 | jawn-policy-reference    |  11.0 |    41.2 |
|    8 | jawn-canvas              |   8.6 |    31.5 |
|    9 | jawn-benefits-mobile     |   6.0 |    21.1 |

The harvest touches the QC parts of ranks 1, 2, 4 and 5, not their whole size.

## Recommended Modernization Pattern

Rebuild via harvest into qc_platform. qc_platform stays the one codebase, and QC pieces from jawn-iee, jawn-quality-control, jawn-benefits-portal, jawn-vita-efile-diy and jawn-policy-reference are copied in once with no runtime link back to JAWN. Each piece passes the five checks (law agrees, tests prove the legal answer, security and privacy hold, fits product design, product needs it) and lands as is, adapted, rebuilt or raised to Graham, with an equivalence test against its source file and commit. Release 1 covers all 12 programs: SNAP, Medicaid, TANF, WIC, LIHEAP, SSI, CCDF, Section 8, EITC, VITA, Philadelphia city programs and Summer EBT. Success metrics are per-agency, per-program settings in `server/config.ts`, read from published sources with source and date; no baseline is hard coded. The next step is `/code-modernization:modernize-reimagine` for the target architecture.

## Confidence and Gaps

- No telemetry exists, so the debt order uses law and release scope, not usage.
- `server/domain/error_rate_forecast.ts` and `server/domain/employer_verification.ts` have no CCN; lizard 1.24.3 fails on both.
- JAWN SLOC uses two counting methods, so ranks 1, 2, 5 and 6 read slightly high against the rest.
- The workbook claim that `jawn-iee/source/documents/output/qcCaseReview.service.ts` hardcodes a FY2025 allotment table was not confirmed. The file calls `getSnapMaxAllotment` (line 23); that function was not read.
- No sample size of 60 was found in `server/domain/sampling.ts` or `settings/rules/snap-qc-sampling.json`. `server/domain/qa_sampling.ts` was not read line by line.
- The 725 jawnarch files outside `artifacts/` were surveyed for QC pieces only.
- Questions for an SME: which FNA form names replace the 380 and 245 names in 2026; the SNAP-QCS test upload procedure; who signs off the tier 2 sampling rules.
