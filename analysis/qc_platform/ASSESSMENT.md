<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# qc_platform assessment

Refreshed 2026-11-06 at main `515d9ac`, replacing the 2026-11-01 assessment (`680fcc9`). Target: `/home/user/qc_platform`. Code is the only source of truth: every claim cites a file, a line or the tool output that produced it. The harvest-source rows (jawnarch `b75fbe6cf`) were measured on 2026-10-30 and were not re-run.

## Executive Summary

qc_platform is a Node 26, Fastify 5 and PGlite TypeScript system with 131,009 non-blank code lines, 143 tables and 403 API operations, and it covers SNAP QC under 7 CFR 275. GitHub Actions now runs the full check on each push (`.github/workflows/verify.yml`); run `42199429661` passed 1,368 tests with 0 failures in 29 minutes. Risk is moderate: one High security finding (an admin can create a second admin account with roles they choose, `server/routes/admin.ts:143-155`), 6 Medium, and scheduled jobs whose failures are written to a logger that is switched off (`server/app.ts:168`). The largest gap is still scope: `settings/` holds rules for SNAP and one Virginia Medicaid rule set, while release 1 needs 12 programs. The recommended pattern stays rearchitect in place by harvest, routed to `/code-modernization:modernize-transform`.

## System Inventory

| Measure                                           |                                                                                                                    Value | Source                                                                                        |
| ------------------------------------------------- | -----------------------------------------------------------------------------------------------------------------------: | --------------------------------------------------------------------------------------------- |
| Code SLOC (non-blank, .ts .tsx .py .js .mjs .sql) |                                                                                                     131,009 in 480 files | `git ls-files` + `grep -cv '^\s*$'`, `analysis/` and `research/` excluded                     |
| Physical lines, .ts .tsx .py                      |                                                                                                                  132,196 | same file set, `wc -l` (2026-11-01: 129,810)                                                  |
| SLOC by folder                                    | `server` 56,161 (204 files), `test` 38,502 (148), `portal` 32,733 (107), `scripts` 1,724, `tools` 947, `ml_pipeline` 695 | same                                                                                          |
| Tables                                            |                                                                                                                      143 | `CREATE TABLE` in `server/db/schema.sql`                                                      |
| API                                               |                                                                                                351 paths, 403 operations | `openapi.json`                                                                                |
| Route files, domain modules, portal pages         |                                                                                                               51, 84, 44 | `ls server/routes/*.ts server/domain/*.ts portal/pages/*.tsx`                                 |
| Tests                                             |                                       142 files, 1,181 `test(`/`it(` declarations; 1,368 run, 1,364 pass, 3 skip, 1 todo | `test/*.test.ts`; run counts from `npm run verify` on `70bf62a` and Actions run `42163326863` |
| Functions (lizard 1.24.0, outside `test/`)        |                                                                    3,619; mean CCN 2.47; max 122; 54 over 15; 21 over 25 | `lizard --csv` over 330 code files                                                            |

Tool note: scc and cloc are not installed. Line counts use the skill's fallback (`git ls-files` + `wc -l`). lizard 1.24.0 comes from the Codacy analysis CLI runtime (`/root/.codacy/runtimes/lizard-1`). It under-reads TypeScript class bodies and arrow functions: it finds 11 functions in `server/domain/cases.ts` (54 methods) and reports the 66-line handler at `server/routes/gate.ts:74` as 217 lines with CCN 72. So the per-file ranking below uses the 2026-11-01 decision count (`if`, `for`, `while`, `case`, `catch`, `&&`, `||`, `??`, `?`).

| File                                | Decisions |  SLOC | lizard max CCN (function) |
| ----------------------------------- | --------: | ----: | ------------------------- |
| `server/domain/cases.ts`            |       500 | 2,590 | under-read                |
| `portal/pages/case_page.tsx`        |       311 | 2,073 | under-read                |
| `server/auth/scim.ts`               |       255 | 1,108 |                           |
| `server/domain/account_watch.ts`    |       223 | 1,239 |                           |
| `portal/pages/second_look_list.tsx` |       191 | 1,229 |                           |
| `portal/pages/letters.tsx`          |       185 | 1,242 |                           |
| `server/policy/permissions.ts`      |       184 |   384 |                           |
| `server/auth/service.ts`            |       175 | 1,183 |                           |
| `portal/pages/ops.tsx`              |       175 | 1,026 |                           |
| `server/domain/alerts.ts`           |       165 | 1,576 |                           |

Highest single functions by lizard: `tools/demo/seed.ts:190` `synthCase` (122), `server/rules/smt.ts:46` `lit` (97), `portal/pages/admin.tsx:120` `Users` (85), `server/config.ts:531` `validateInvariants` (77), `server/domain/second_look_train.ts:91` `holds` (76).

### Technology fingerprint

- Runtime: Node `>=26.13.0` (`package.json` `engines`, `.nvmrc` 26.13.0), npm 12.2.1 enforced with `onFail: error` (`devEngines`).
- Server: Fastify 5.12.7, `@fastify/helmet` 13.2.0, `@fastify/rate-limit` 11.2.1, `@fastify/swagger` 9.9.2, zod 4.6.7 with `@fastify/type-provider-zod` 1.0.3.
- Data: PGlite 0.5.14 in development and test, `pg` 8.23.1 for Postgres per agency; one schema file `server/db/schema.sql`.
- Rules: rule records in `settings/rules/*.json` (20 files), decided by `z3-solver` 5.3.3 in process (`server/rules/solve.ts`).
- Sign-in: `openid-client` 6.8.8, `@node-saml/node-saml` 5.2.0, `@simplewebauthn/server` 14.0.3, `otpauth` 9.5.2, SCIM 2.0 (`server/auth/scim.ts`).
- Documents: sharp 0.35.5, pdf-lib 1.17.1, pdfkit 0.20.2, `playwright-core` 1.64.1 for letter PDFs; clamd INSTREAM scan (`server/domain/documents/virus_scan.ts`).
- Portal: React ^19.3.1, Radix UI, USWDS ^3.14.0, Vite ^8.3.5, `pdfjs-dist` 6.3.289 pinned exactly, pnpm 12.16.1 (`portal/package.json`).
- Integration points: eligibility-system extract readers (`server/iee/*.ts`, 11 files, read only), SNAP-QCS file export (`server/export/snapqcs.ts`, no upload), SIEM forwarder (`server/audit/siem.ts`), email via nodemailer 10.3.1 and notification providers (`server/domain/notify/open_providers.ts`).
- CI: GitHub Actions, `.github/workflows/verify.yml` (push only, actions pinned by commit, coverage to Codacy when `CODACY_PROJECT_TOKEN` is set). CircleCI was removed in PR #84.
- Code quality service: Codacy Cloud, tuned 2026-11-05; 366 issues on `515d9ac`, of which 110 are Security.
- ML: `ml_pipeline/` (2 Python files, ruff), with no caller in `server/`.

### Harvest sources (measured 2026-10-30, not re-run)

| System                   | Role in this plan                                      |    SLOC | Main language      | Files | Test files | Mean CCN | Max CCN | QC capabilities |
| ------------------------ | ------------------------------------------------------ | ------: | ------------------ | ----: | ---------: | -------: | ------: | --------------: |
| jawn-iee                 | Harvest source (prediction, case review, CAP, reports) | 622,973 | TypeScript         | 1,811 |        132 |     3.41 |     214 |              20 |
| jawn-benefits-portal     | Harvest source (staff screens, tokens)                 | 494,801 | TypeScript (TSX)   | 1,197 |         48 |      2.7 |     372 |              25 |
| jawn-quality-control     | Folds into qc_platform (prediction, drift, fairness)   |  83,618 | TypeScript         |   286 |         79 |      2.4 |      90 |              22 |
| jawn-vita-efile-diy      | Tax app; harvest source for 11 QC pieces               |  35,257 | TypeScript         |   211 |         42 |      2.4 |      83 |              11 |
| jawn-architecture-review | Retired                                                |  13,993 | TypeScript         |    93 |          5 |      2.4 |     109 |               0 |
| jawn-policy-reference    | Shared policy values                                   |  11,028 | TypeScript, Python |    92 |          4 |      2.2 |      34 |               7 |
| jawn-canvas              | Retired                                                |   8,637 | TypeScript         |    90 |          6 |      2.0 |      65 |               0 |
| jawn-benefits-mobile     | Full platform (mobile)                                 |   6,007 | TypeScript (Expo)  |    58 |          5 |      2.3 |      25 |               3 |

lizard 1.24.3 per file on 2026-10-30. Rows marked non-blank in `phase1-survey.json` exclude blank lines; the rest count physical lines.

## Architecture-at-a-Glance

12 domains on one Fastify app. `server/app.ts:155-501` builds every service and route module, and every staff request enters through `installGate` (`server/app.ts:228`). Lines are `wc -l` over the files `topology.json` lists; dependency counts are `topology.json` edges after the corrections under Dangling references. Diagram: `analysis/qc_platform/ARCHITECTURE.mmd`. Interactive map: `analysis/qc_platform/TOPOLOGY.html` (refreshed 2026-11-06 at `4c62afd`).

| #   | Domain                                  | Key files                                                                                                       | Lines (files) | Depends on                                                                 |
| --- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------- | -------------------------------------------------------------------------- |
| 1   | Platform shell, settings, scripts       | `server/{server,app,background,config,outbound}.ts`, `server/routes/{gate,hub,web}.ts`, `settings/`, `scripts/` | ~5,400 (28)   | Every server domain (52 route modules, `server/app.ts:251-460`)            |
| 2   | Identity, access, audit, security ops   | `server/auth/*`, `server/policy/*`, `server/audit/*`, `server/domain/{account_watch,staff,ops}.ts`              | ~10,400 (31)  | Data 14, Case review 10, Rules 6, Shell 6                                  |
| 3   | Data store                              | `server/db/{client,agency}.ts`, `server/db/schema.sql`                                                          | ~2,970 (3)    | none                                                                       |
| 4   | Rules engine and policy knowledge       | `server/rules/*`, `server/manual/*`, `server/domain/{qc_rules,rule_changes,training}.ts`, `policy_chat/*`       | ~11,000 (51)  | Identity 15, Data 12, Case review 4 (`qc_rules` to `calc`)                 |
| 5   | QC case review (Handbook 310)           | `server/domain/{cases,calc,findings,disputes,corrective_actions}.ts`                                            | ~7,400 (25)   | Rules 23 (`server/domain/cases.ts:30-33`), Identity 18, Data 9, Sampling 3 |
| 6   | Sampling, error rate, federal reporting | `server/domain/{sampling,sample_service,costshare,state_review_report}.ts`, `server/export/snapqcs.ts`          | ~1,860 (11)   | Identity 12, Rules 6, Case review 6, Data 3                                |
| 7   | State QA and pre-approval               | `server/domain/qa_*.ts`, `server/domain/pre_approval.ts`                                                        | ~2,890 (11)   | Identity 8, IEE 7, Data 7, Case review 5, Extra check list 4, Sampling 2   |
| 8   | Case evidence and verification          | `server/domain/documents/*`, `server/domain/{income,employer_verification,wage_data}.ts`                        | ~4,330 (14)   | Data 5, Rules 2, reads `iee_cases`                                         |
| 9   | Eligibility-system extract (IEE)        | `server/iee/*`, `server/routes/iee.ts`                                                                          | ~2,630 (12)   | Identity 5, Rules 4 (`server/iee/recompute.ts:20-22`), Data 4              |
| 10  | Extra check list (gated)                | `server/domain/second_look_*.ts`, `labelled_cases.ts`, `model_monitoring.ts`, `ml_pipeline/`                    | ~5,820 (16)   | Data 5, Identity 4, Case review 3 (`calc`), IEE 2                          |
| 11  | Client notices, hearings, alerts        | `server/domain/{letters,hearings,alerts,callcenter,language_access}.ts`, `server/domain/notify/*`               | ~6,980 (23)   | Data 7, Identity 7; writes `corrective_actions`, `contacts` (Case review)  |
| 12  | Staff web app                           | `portal/` (44 screen keys from `server/domain/page_registry.ts`, mapped at `portal/app.tsx:196-245`)            | ~33,400 (107) | `/api` into Case review 24, Rules 20, Identity 18, Evidence 13             |

Feature gates: Extra check list (`server/domain/second_look_settings.ts:5`), pre-approval, call center (`server/config.ts:330`), policy chat (placeholder provider until one is named, `server/domain/policy_chat/provider.ts:54`), background jobs (`QCP_SCHEDULER=1`, `server/background.ts:62`).

Dangling references:

- `server/rules/load.ts` is used only by 8 test files.
- `server/domain/address_check.ts:45-46` and `server/domain/interpreter_vendor.ts:58-59` are extension points with no registered provider ("No caller in this repo yet").
- `ml_pipeline/` has 0 runtime edges; the only reference is a comment at `server/domain/labelled_cases.ts:7`.
- 7 tables are written and never read by a SELECT: `alert_actions` (`server/domain/alerts.ts:1397`), `alert_emails` (`:594`), `call_records` (`server/domain/callcenter.ts:151`), `letter_batches` (`server/domain/letters.ts:781`), `letter_checks` (`:681`), `consent_events` (`server/domain/notify/service.ts:121`), `rule_start_corrections` (`server/rules/store.ts:118`).
- `topology.json` errors (extractor `analysis/qc_platform/extract_topology.py`): it reads every `d.svc` as CaseService, which gives 34 false edges into `server/domain/cases` (for example `server/routes/help.ts:18-23` passes HelpContentService); it lists 4 read tables as write-only (`db_login_agency` read at `server/db/schema.sql:2518`, `workflow_marks` at `:890`, `person_index` through a foreign key at `:1450`, `person_counters` through `RETURNING` at `server/domain/identity.ts:139`); its 6 "unmatched" portal `/api` strings are built at run time and all resolve.

## Production Runtime Profile

No telemetry available. qc_platform has no production deployment and no APM. CI wall-clock is the only runtime figure: Actions run `42199429661` on `7b98d87` took 28 minutes 48 seconds; the local `npm run verify` on `70bf62a` spent 644 seconds in tests.

## Technical Debt

Top 10, ranked by remediation value. Nine are new; item 10 is `.handoff/backlog.md` line 158.

1. Scheduled-job failures go nowhere. `server/app.ts:168` sets `logger: false`, so Fastify 5.12.7 uses a logger whose methods do nothing, and `app.log.error` in `server/background.ts:64` and `server/app.ts:344` drops every failure of the 11 jobs. Fix: pass a pino `loggerInstance` from config and route the error handler through `req.log`.
2. The SIEM forwarder loses events silently. A failed batch goes back to the buffer with no log (`server/audit/siem.ts:75-77`), the 10,000 cap drops the oldest event (`:49`) although `:22` says an outage loses none, the fetch at `:66` has no timeout, two flushes can overlap, and stop does no final flush (`:82-84`).
3. Bare catches in `server/rules/ruleset.ts:126,146,159` turn the `ambiguous` RuleError (`:109`) into "not in force" or "no floor", which feeds `server/domain/qc_rules.ts:407`. Fix: catch only `no_rule`, as `:72` does for `JurisdictionError`.
4. `CaseService` (`server/domain/cases.ts:367-2634`) is 2,268 lines with 54 methods: intake, workflow, letters, transmittals and analytics. lizard cannot see inside it, so complexity gates miss it.
5. `server/domain/address_check.ts:42-79` and `server/domain/interpreter_vendor.ts:55-95` repeat one registry and timeout race; each catch drops the error (`:76`, `:91`). Their default timeouts are written in code and in `server/config.ts:318,327`.
6. 10 job intervals are fixed in `server/background.ts:69-128`, plus `server/app.ts:340` (5 minutes) and `server/routes/gate.ts:296` (25 seconds); none is a setting in `server/config.ts`.
7. 18 uses in 13 files of zod's deprecated `z.string().email()`, `.uuid()`, `.url()` and `.datetime()` (for example `server/config.ts:349,455`, `server/domain/letters.ts:724,844,883`); zod 4.6.7 marks them deprecated.
8. Policy chat model names and the 30-second timeout are fixed in `server/domain/policy_chat/anthropic.ts:62,75,117-118,146,149`; `policyChat` in `server/config.ts:342-356` has neither.
9. Copied helpers: `ymd` 8 times (`server/domain/cases.ts:303`, `letters.ts:37`, `disputes.ts:44` and 5 more), the date regex 5 times, `sha` 7 times.
10. Three older case-access SQL copies (`server/domain/cases.ts:361`, `letters.ts:78`, `documents/service.ts:285`) leave out `transmitted_at`; move them onto `CASE_REF_SQL` (`server/policy/permissions.ts`).

Still open from 2026-11-01: 3 literal `'SNAP'` gates (`server/domain/second_look_service.ts:374`, `pre_approval.ts:278`, `labelled_cases.ts:78`; the `server/iee/canonical.ts` one is gone), `NODE_ENV` production checks (`server/server.ts:23,33,40,50,61`, `server/app.ts:185`), and 37 `forwardRef` uses in `portal/components/ui/`.

### Harvest source debt (2026-10-30, not re-run)

- Two diverging copies of the 12-program prediction code: `jawn-iee/source/quality-control/prediction/snapErrorPrediction.service.ts` (2,417 lines) and `jawn-quality-control/source/ml/snapErrorPrediction.service.ts` (686 lines).
- `computeSmtDemographicProxyParity` at `jawn-quality-control/source/ml/fairnessAnalysis.service.ts:991-1927` has CCN 90; `extractTanfFeatures` at `source/ml/featureEngineering.service.ts:1397-1813` has CCN 73. Both need equivalence tests before harvest.
- jawn-policy-reference serves only fixture values that expired `DATE '2026-10-01'` (`service/fixtures/approved_snap_fy2026.sql:42`), so `/startup` and `/params` return 503 (`service/main.py:1411`).

## Security Findings

Credential inventory in `SECRETS.local.md` (gitignored; not for sharing).

Dependencies: versions read from `package-lock.json` and `portal/pnpm-lock.yaml`; no advisory lookup ran, because `npm audit` sends package data off the machine. The minimatch and glob advisories stay on the `osv-scanner.toml` exception list, and the session `dependency-check` step (osv-scanner) passed on `70bf62a`. No SQL injection, shell-out or portal `innerHTML` found; `safeReturnTo` keeps sign-in redirects on the platform's own address; SAML requires signed assertions and `InResponseTo`. Codacy Cloud triage, 2026-11-06: re-enabling the 6 tools and 454 Opengrep patterns the tuning turned off added 4 Security issues on `515d9ac` (Prospector B311 at `design/make.py:36,37,39`, B110 at `scripts/role_sweep.py:103`), all low risk.

| ID                          | CWE      | Severity | File:line                                                                                                                   | Finding                                                                                                                                               | Fix                                                               | Status                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------- | -------- | -------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-101(c)                  | CWE-269  | High     | `server/routes/admin.ts:143-155`; `server/auth/service.ts:71`                                                               | An admin can create a second `system_admin` with a password they choose, then use it to change their own roles, which gets around `self_role_change`  | Refuse admin-role grants at create time without a second approver | fixed 2026-11-07: privileged roles wait in `role_grant_requests` until the security manager approves them at gate HG-14 (fresh second factor, a reason, no `user:admin`); approval is refused when the roles changed since the request (`roles_at_request`); a turned-off privileged account turns on only through an approved request (branch `role-grant-separation`) |
| SEC-102                     | CWE-1236 | Medium   | `server/domain/state_review_report.ts:114`; `cases.ts:47`                                                                   | CSV cells get no formula guard; `office` is unbounded                                                                                                 | Share the guarded `cell` from `cost_scenarios.ts:84`              | known, still open                                                                                                                                                                                                                                                                                                                                                       |
| SEC-103                     | CWE-862  | Medium   | `server/domain/case_chat_facts.ts:139-202`                                                                                  | Case chat fact checks                                                                                                                                 | As in `SECURITY_FINDINGS.md`                                      | known, still open                                                                                                                                                                                                                                                                                                                                                       |
| SEC-104                     | CWE-862  | Medium   | `server/routes/notifications.ts:29`; `notify/service.ts:144`                                                                | Notification access                                                                                                                                   | As in `SECURITY_FINDINGS.md`                                      | known, still open                                                                                                                                                                                                                                                                                                                                                       |
| SEC-105                     | CWE-319  | Medium   | `server/domain/notify/open_providers.ts:37,66`                                                                              | No `requireTLS`; an http SMS gateway is allowed                                                                                                       | As in `SECURITY_FINDINGS.md`                                      | known, still open                                                                                                                                                                                                                                                                                                                                                       |
| N-1                         | CWE-918  | Low      | `server/outbound.ts:79`                                                                                                     | `guardFetch` checks only the first URL; no fetch sets `redirect`, so an allowed host can redirect the call elsewhere with `x-api-key` and IEE headers | `redirect: 'manual'` in `guardFetch`, or re-check each hop        | new                                                                                                                                                                                                                                                                                                                                                                     |
| N-2                         | CWE-862  | Low      | `server/domain/case_chat_facts.ts:69`                                                                                       | `propose()` needs only case read, and the proposer can confirm their own fact                                                                         | Require `canWorkCase`; refuse a decider who is the proposer       | new                                                                                                                                                                                                                                                                                                                                                                     |
| N-3                         | CWE-20   | Low      | `server/routes/auth_routes.ts:203,211`                                                                                      | WebAuthn verify bodies are cast with no zod check, so a malformed body answers 500                                                                    | zod object on `response` and `label` (max 60)                     | new                                                                                                                                                                                                                                                                                                                                                                     |
| N-4                         | CWE-20   | Low      | `server/routes/admin.ts:148-151`                                                                                            | `createUser` `name` and `office` have no length limit                                                                                                 | `.max()` on both; bound `office` to the office list               | new                                                                                                                                                                                                                                                                                                                                                                     |
| N-5                         | CWE-798  | Low      | `settings/sources/raw/va-medicaid-*.htm:65,67`                                                                              | Third-party widget keys (`wg_7****`) in saved public pages; SEC-012 skips `.htm`                                                                      | Strip them from the saved pages                                   | new                                                                                                                                                                                                                                                                                                                                                                     |
| SEC-106 to 125              | various  | Low      | see `SECURITY_FINDINGS.md`                                                                                                  | 20 Low items, each re-read at the cited line                                                                                                          | As written there                                                  | known, still open                                                                                                                                                                                                                                                                                                                                                       |
| SEC-006, 007, 009, 010, 012 | various  | Low      | `server/app.ts:215`; `notify/providers.ts:56`; `routes/gate.ts:32`; `auth/service.ts:1200`; `scripts/scan_secrets.ts:37-38` | Rate limit on 6 routes only, webhook replay, CSP `unsafe-inline`, key with no expiry, secret scan skips `.htm`                                        | As in `.handoff/backlog.md`                                       | known, still open                                                                                                                                                                                                                                                                                                                                                       |

Fixed since 2026-11-01, each checked in the code: SEC-101(a) (`server/auth/service.ts:286-293` refuses `self_role_change`), SEC-003 (`portal/pnpm-lock.yaml` has no `braces`), and the zod 4.6.7 and ip-address 10.7.5 advisories.

### Harvest sources (2026-10-30, not re-run)

| CWE     | Finding                                                                                                 | Evidence                                                                    |
| ------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| CWE-668 | Model monitoring reads `prediction_history` with no agency filter, by design; supervisor roles only     | `jawn-iee/source/quality-control/prediction/driftDetection.service.ts:1-13` |
| CWE-287 | The "independent reviewer" on a policy publication is a typed principal id; the reviewer never signs in | `jawn-policy-reference/service/main.py:657-660`                             |
| CWE-862 | Operator appointment and activation routes sit outside the route binding table                          | `jawn-policy-reference/service/route_authorization.py:10-21`                |
| CWE-778 | Audit actor is the fixed string `operator:shared-registrar-key`                                         | `jawn-policy-reference/service/main.py:355`                                 |
| CWE-862 | `portfolioAuthorization.ts` has 0 import sites; mobile authorization is called only by a test           | `jawnarch/lib/domain-contracts/source/portfolioAuthorization.ts`            |
| CWE-22  | Static server checks `target.startsWith(root)` with no trailing separator                               | `jawn-benefits-mobile/server/serve.js:31`                                   |
| CWE-311 | The SNAP-QCS file is plain text with reviewer and supervisor names                                      | `qc_platform/server/export/snapqcs.ts:9`                                    |
| CWE-798 | Test-fixture credential literals only (`runt****`, `test****`, `secr****`)                              | `jawn-quality-control/tests/unit/qcDatabaseConfig.test.ts:14`               |

## Documentation Gaps

1. Z3 decides each case (`server/rules/solve.ts`), but only `docs/CHANGELOG.md` mentions Z3; `docs/ARCHITECTURE.md` does not describe it.
2. No doc says that the server logger is off (`server/app.ts:168`) or where scheduled-job failures and their 12 fixed intervals (`server/background.ts:69-128`) are recorded.
3. `docs/IEE_ADAPTERS_DESIGN.md:69` says a symlink is refused; `server/iee/connector.ts:98-112` checks only the last path part with `lstatSync`.
4. The SIEM forwarder's buffer cap, drop rule and retry behavior (`server/audit/siem.ts`) appear in no doc; `server/audit/siem.ts:22` itself says an outage loses no events, which `:49` contradicts.
5. 7 write-only tables (see Architecture) and the 2 extension points with no provider (`address_check.ts`, `interpreter_vendor.ts`) have no doc saying who reads or fills them.

## Relative Scale

Index = 2.94 × KSLOC^1.10 (COCOMO-II, nominal scale factors). It ranks systems by size only. It is not a timeline, a cost or an effort estimate, because it assumes human-team productivity that agentic work does not follow.

| Rank | System                   | KSLOC |   Index | Measured   |
| ---: | ------------------------ | ----: | ------: | ---------- |
|    1 | jawn-iee                 | 623.0 | 3,485.5 | 2026-10-30 |
|    2 | jawn-benefits-portal     | 494.8 | 2,705.3 | 2026-10-30 |
|    3 | qc_platform              | 131.0 |   627.2 | 2026-11-06 |
|    4 | jawn-quality-control     |  83.6 |   382.7 | 2026-10-30 |
|    5 | jawn-vita-efile-diy      |  35.3 |   148.0 | 2026-10-30 |
|    6 | jawn-architecture-review |  14.0 |    53.6 | 2026-10-30 |
|    7 | jawn-policy-reference    |  11.0 |    41.2 | 2026-10-30 |
|    8 | jawn-canvas              |   8.6 |    31.5 | 2026-10-30 |
|    9 | jawn-benefits-mobile     |   6.0 |    21.1 | 2026-10-30 |

qc_platform's 131.0 is non-blank code lines; on the physical-line basis it is 132.2 (index 633.4).

## Recommended Modernization Pattern

Rearchitect in place by harvest, routed to `/code-modernization:modernize-transform` into the existing tree (owner decision 2026-11-01, `MODERNIZATION_BRIEF.md`). The stack uplift is done (Node 26.13.0, every package current), so the remaining work is moving QC pieces from jawn-iee, jawn-quality-control, jawn-benefits-portal, jawn-vita-efile-diy and jawn-policy-reference into qc_platform once, with no runtime link back to JAWN. Each piece passes the five checks (law agrees, tests prove the legal answer, security and privacy hold, fits product design, product needs it) and lands with an equivalence test against its source file and commit. Phase 2 unit 1 (the per-case disposition, PR #88) is merged. Debt items 1 to 3 and SEC-101(c) belong in the brief's Phase 4 entry, and item 4 in the Phase 2 units that touch `CaseService`.

## Confidence and Gaps

- No telemetry exists, so the order uses law and release scope, not usage.
- lizard 1.24.0 under-reads TypeScript classes and arrow functions; its mean and maximum are lower bounds, and the file ranking uses decision counts.
- No advisory database was queried for this refresh; dependency risk rests on the osv-scanner step that passed on `70bf62a`.
- Domain boundaries are a judgment from file names, `@file` headers and `topology.json`; table use is a regex over SQL text and misses names built at run time (`server/domain/ops.ts`).
- The 3 readers (structure, debt, security) ran in parallel on `515d9ac`; each finding cited above was re-read at its line for items 1 and 3 of the debt list and SEC-101(c).
- Questions for an SME: who reads the 7 write-only tables; which vendors fill the address and interpreter extension points; which FNA form names replace 380 and 245.
