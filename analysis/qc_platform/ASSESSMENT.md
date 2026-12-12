<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# qc_platform assessment

Refreshed 2026-12-04 at `225412f`, replacing the 2026-11-06 assessment (`515d9ac`). Target: `/home/user/qc_platform`. Every claim cites a file, a line or the tool output that produced it. Credential values are masked; the inventory is in `SECRETS.local.md` (gitignored, not for sharing).

## Executive Summary

qc_platform is a Node 26, Fastify 5 and PGlite/Postgres TypeScript system for SNAP quality control under 7 CFR 275, with a React staff portal. It now holds about 264,600 code lines in 907 files (131,009 on 2026-11-06), 146 tables and 504 API operations, so it has roughly doubled in four weeks. Risk is moderate. There is no live credential and no known dependency vulnerability, but the merge gate is red at HEAD (headers, script check, formatting), and two data-integrity defects need a fix before more features land: audit records written after the state change commits (`server/domain/cases.ts:2555`), and a migration that marks every old mailroom row as scanned "clean" (`server/db/017_document_scan_lifecycle.sql:35`). The recommended pattern is unchanged: rearchitect in place by harvest, routed to `/code-modernization:modernize-transform`.

## System Inventory

| Measure                                           |                                                                                                                         Value | Source                                                                           |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------: | -------------------------------------------------------------------------------- |
| Code SLOC (non-blank, .ts .tsx .py .js .mjs .sql) |                                                                                                          264,639 in 907 files | `git ls-files` + `grep -cv '^\s*$'`, `analysis/`, `research/`, `legacy` excluded |
| By folder                                         | `test` 93,066 (312 files), `server` 90,567 (329), `portal` 62,825 (193), `tools` 10,532, `scripts` 3,788, `ml_pipeline` 1,777 | same                                                                             |
| Tracked files and size                            |                                                                                                   4,354 files, 139 MB on disk | `git ls-files`, `du`; the debt reader counted 242 MB of tracked content          |
| Tables                                            |                                                                                                                           146 | `CREATE TABLE` in `server/db/schema.sql`; 34 numbered migrations                 |
| API                                               |                                                                                                     443 paths, 504 operations | `openapi.json`                                                                   |
| Route files, domain modules, portal pages         |                                                                                                                   60, 106, 49 | `ls server/routes/*.ts server/domain/*.ts portal/pages/*.tsx`                    |
| Tests                                             |                                                                             247 files, about 1,997 `test(`/`it(` declarations | `test/*.test.ts`; not run in this assessment                                     |
| Static checks on `225412f`                        |                      `typecheck` pass, `ruff` pass; `eslint` 529 errors (484 prettier); `check:headers` 16; `check:scripts` 2 | direct runs                                                                      |
| Dependency scan                                   |                                                     0 vulnerabilities in 3 lockfiles (`npm audit`, `pnpm audit`, `pip-audit`) | `osv-scanner` not installed, so its ignore list was not checked                  |
| Lint suppressions                                 |                                                              1,131 (`test/` 648, `server/` 288, `portal/` 185, `scripts/` 10) | `eslint-suppressions.json`                                                       |

Tool note: `scc` and `cloc` are not installed. Line counts use the fallback (`git ls-files` + `grep -cv`). The relative scale index is `2.94 × KSLOC^1.10` with KSLOC 264.6, about 1,360. It ranks systems against each other and is not a timeline or a cost.

## Architecture at a Glance

12 domains, 37 static import edges. The diagram is `ARCHITECTURE.mmd`. SLOC is code, then data (JSON, CSV, MD).

| #   | Domain                                              | Main paths                                                                                                   | SLOC (code / data) |
| --- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -----------------: |
| 1   | Platform shell                                      | `server/app.ts`, `server.ts`, `config.ts`, `background.ts`, `outbound.ts`, `http/`, `shared/`                |          7,664 / 0 |
| 2   | Data store                                          | `server/db/` (schema, 34 migrations, tenant binding, client)                                                 |         4,879 / 80 |
| 3   | Identity, access, audit                             | `server/auth/`, `audit/`, `policy/`, auth and admin routes                                                   |         11,896 / 0 |
| 4   | Rules engine and policy knowledge                   | `server/rules/`, `domain/{calc,qc_rules,costshare,...}`, `settings/`, `reference_data/`                      |   13,426 / 975,622 |
| 5   | QC case review                                      | `domain/{cases,findings,stages,disputes,hearings,...}`                                                       |         11,270 / 0 |
| 6   | Sampling and federal reporting                      | `domain/{sampling,fns245_reporting,fns380_schedule,...}`, `server/export/`                                   |          3,096 / 0 |
| 7   | State QA and pre-approval                           | `domain/{qa_*,pre_approval}`                                                                                 |          2,922 / 0 |
| 8   | Evidence, documents, mailroom                       | `domain/documents/`, `domain/mailroom/`, `income`, `wage_data`                                               |          8,229 / 0 |
| 9   | Eligibility-system extract (IEE) and renewal review | `server/iee/`, `contracts/`                                                                                  |          3,735 / 0 |
| 10  | Notices and outreach                                | `domain/notify/`, `letters`, `notice_clocks`, `language_access`, `callcenter`, `alerts`                      |          6,532 / 0 |
| 11  | Optional subsystems                                 | Extra check list and models, AI governance, policy chat, training and help, visitor practice, `ml_pipeline/` |    20,433 / 82,395 |
| 12  | Staff web app                                       | `portal/`                                                                                                    |     66,614 / 6,573 |

Busiest edges: Shell to Identity 53, Optional to Shell 49, Identity to Data store 45, Optional to Identity 41, Case review to Shell 38, Case review to Rules 30. Shared data: the case review tables (domains 5, 6, 7, 11), the `iee_*` tables (7, 8, 9, 11), the audit hash chain (all write paths), `settings/rules` (4, 5, 9, 11). Changes since 2026-11-06: IEE and QA now share tables through `pre_approval`; domains 8 and 10, the optional subsystems 11b to 11e and the white-label layer are new.

Dangling references: 1 real. `test/platform_video_gallery.browser.ts:24` imports `./generated-artifacts/platform-videos/sites/qc-platform-videos.tsx`, which is gitignored and written by no script, so that test cannot run from a clean checkout. Three paths exist only at run or build time: `ml_pipeline/.guard_state.json`, `portal/dist/`, `.agents/agent_assets_metadata.toml:873-915`.

## Production Runtime Profile

No telemetry is available (no APM server, no batch logs supplied). Ordering rests on law and release scope.

## Technical Debt

| #   | File:line                                                                                                              | Debt                                                                                                                                                                        | Fix                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 1   | `server/domain/cases.ts:595-4674`                                                                                      | One `CaseService` of about 4,080 lines and 46+ methods; every case change lands in one merge hotspot.                                                                       | Split by stage, history and audit behind the existing API.                                                  |
| 2   | `server/domain/cases.ts:2555-2571`, `3023`, `income.ts` ~190, `notice_clocks.ts` ~130                                  | Audit record written after the transaction commits (known). A failure leaves an unaudited change.                                                                           | `appendIn(tx, ...)` as `cases.ts:1470, 2430, 3295` already do.                                              |
| 3   | `eslint-suppressions.json`                                                                                             | 1,131 suppressions; `no-unsafe-member-access` 518, `no-unsafe-assignment` 193, `no-misused-promises` 143. `test/scim.test.ts` has 149, `server/domain/account_watch.ts` 31. | Type the SCIM fixtures and parse `unknown` with zod (clears about 700); wrap portal handlers in one helper. |
| 4   | `portal/pages/case_page.tsx:1-3311`                                                                                    | 20 components in one file. Also `ai_governance.tsx` 2,166, `second_look_list.tsx` 2,084, `server/domain/alerts.ts` 1,759, `ai_governance.ts` 1,706.                         | One file per tab or panel; pull the data hooks out.                                                         |
| 5   | `server/background.ts:85-158`, `server/app.ts:576`, `server/server.ts:46-99`                                           | 12 `setInterval` calls and the default port and host are literals, against the "no hard coding" rule; about 129 other time literals in `server/`.                           | Move to `server/config.ts` as per-state settings.                                                           |
| 6   | `settings/sources/raw` (40 PDFs, about 59 MB), `research/` (51 MB), `ml_pipeline/seeded_cases.csv` (4.2 MB, no reader) | Bulk data tracked in git; 242 MB of tracked content.                                                                                                                        | Release assets or LFS; regenerate or delete the CSV.                                                        |
| 7   | `server/app.ts:576`, `audit/siem.ts:132`, `routes/gate.ts:339`                                                         | Timers lack the `safe()` wrapper that `background.ts` uses (the callback has `.catch`, so the gap is a synchronous throw).                                                  | Reuse `safe()`.                                                                                             |
| 8   | `server/db/client.ts:340`, `portal/components/app/auth.tsx:154`, `portal/pages/cases.tsx:174`                          | 22 empty or no-op `.catch` calls; the portal ones show empty data on failure.                                                                                               | Log, or show the error with a retry.                                                                        |
| 9   | `test/`                                                                                                                | 57% of all suppressions sit in tests, the weakest typing.                                                                                                                   | Shared typed fixtures (same work as item 3).                                                                |
| 10  | `knip`                                                                                                                 | 1 unused exported type (`server/domain/public_qc_reference.ts:99`); `flock` unlisted in `test/replit_startup.test.ts`. Duplication not measured.                            | Remove the export; run a clone detector.                                                                    |

## Security Findings

No live credential; 0 dependency vulnerabilities. Credential inventory: `SECRETS.local.md` (gitignored, not for sharing).

| ID      | CWE  | Sev           | Location                                                           | Finding                                                                                                                                                                                              | Fix                                                                 |
| ------- | ---- | ------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| SEC-001 | 918  | Medium        | `server/outbound.ts:107`, `server/domain/llm/provider.ts:144, 220` | Allowlist checks only the first URL; fetch follows redirects, and API-key headers can reach another host.                                                                                            | `redirect:'manual'` or `'error'`; re-check each Location.           |
| SEC-002 | 307  | Medium        | `server/auth/password_sign_in.ts:119`, `sign_in_attempts.ts:14-33` | Lock-out keyed by email only; anyone can lock any account, including break-glass.                                                                                                                    | Key on email plus IP; exempt break-glass; alert.                    |
| SEC-003 | 311  | Medium        | `server/domain/documents/service.ts` ~416-441                      | Document bytes stored unencrypted while `docs/NIST_800_53_MAP.md:148` claims SC-28.                                                                                                                  | AES-256-GCM with the `QCP_DATA_KEY` facility, or correct the claim. |
| SEC-004 | 354  | Low to Medium | `server/audit/chain.ts:58-62`                                      | Unkeyed SHA-256 chain; a DB writer can re-hash it.                                                                                                                                                   | HMAC with an external key; anchor the head hash.                    |
| SEC-005 | 352  | Medium        | `server/routes/gate.ts:237-241`                                    | CSRF exemption by `startsWith('/api/auth/login')`.                                                                                                                                                   | Exact path list.                                                    |
| SEC-006 | 1104 | Low           | `osv-scanner.toml`, `scripts/verify.sh`                            | `osv-scanner` 2.7.0 (run 2026-12-04) reports 0 vulnerabilities in `package-lock.json` and `portal/pnpm-lock.yaml`. The glob and minimatch ignores had expired and were unused, so they were removed. | Keep the CI step.                                                   |
| SEC-007 | 1021 | Low           | `server/routes/gate.ts:32`                                         | Style CSP keeps `'unsafe-inline'`.                                                                                                                                                                   | Nonces or hashes.                                                   |
| SEC-008 | 798  | Info          | `settings/sources/raw/va-medicaid-*.htm:65,67`                     | Public widget key on a captured state web page, not ours.                                                                                                                                            | Note as public.                                                     |

Also from the 2026-12-04 repo audit (artifact `https://claude.ai/artifact/Rci8jrfsUmBoic98dxTj4s`): unbounded raw email in the audit chain (`password_sign_in.ts:56`), webhook HMAC over re-serialized JSON (`providers.ts:68`), SSE error text leak (`routes/policy_chat.ts:62`), proxy-dependent rate limit IP (`app.ts:252`).

## Documentation Gaps

1. The merge gate is red and the cause (commit `0972920` added files without headers or scripts) is documented nowhere.
2. `docs/NIST_800_53_MAP.md:148` claims SC-28 coverage that the document store does not provide.
3. `docs/rules-layout.md` lists 20 rule files; `settings/rules/` has 23.
4. `.handoff/backlog.md` lines 54, 70, 197, 199, 208 and 254 contradict `closed_questions.md` or name retired CI providers; 202 open items are untriaged.
5. Which optional modules are on in each agency's settings is not written down.

## Relative Scale

KSLOC 264.6; index `2.94 × 264.6^1.10` ≈ 1,360 on 2026-12-04, against about 630 for 131 KSLOC on 2026-11-06. This number ranks systems against each other. It is not a timeline or a cost.

## Recommended Modernization Pattern

Rearchitect in place by harvest, routed to `/code-modernization:modernize-transform` into the existing tree (owner decision 2026-11-01, `MODERNIZATION_BRIEF.md`). The stack uplift is done, so the remaining work is moving QC pieces from the JAWN repositories into qc_platform once, with no runtime link back to JAWN. Each piece passes the five checks and lands with an equivalence test against its source file and commit. Before more harvest lands: clear the gate (headers, scripts, prettier, expired osv ignores), fix debt item 2 and the migration at `017_document_scan_lifecycle.sql:35`, and add federal floors for notice and appeal clocks (`server/domain/notice_clocks.ts:24`). Debt items 1 and 4 belong in the Phase 2 units that touch `CaseService` and the case page.

## Confidence and Gaps

- No telemetry exists, so ordering uses law and release scope.
- Domain assignment is a judgment from file names and `@file` headers. Edges count static imports only; calls through `Deps` or `hub` objects at runtime are missed.
- The full test suite was not run. Duplication was not measured.
- Three readers (structure, debt, security) ran on `225412f`; the security agent corrected two paths cited in the repo audit (`server/routes/gate.ts`, `server/domain/documents/service.ts`).
- Questions for an SME: are the 40 PDFs in `settings/sources/raw` and `research/` needed at runtime; which script should produce `qc-platform-videos.tsx`; which optional modules are on in production.
