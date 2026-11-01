<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# qc_platform assessment

Refreshed 2026-11-01 at main `680fcc9`, replacing the 2026-10-30 assessment (`f2c2953`). Target: `/home/user/qc_platform`. Code is the only source of truth: every claim cites a file, a line or the tool output that produced it. The harvest-source rows (jawnarch `b75fbe6cf`) were measured on 2026-10-30 and were not re-run.

## Executive Summary

qc_platform is a Node 26, Fastify 5 and PGlite TypeScript system with 128,700 non-blank code lines, 143 tables and 402 API operations, and it covers SNAP QC under 7 CFR 275. Z3 now decides each case, and CI passed all 6 jobs on `680fcc9`. Risk is moderate: no Critical security finding, 3 Medium (production checks keyed on `NODE_ENV`, CSV formula injection, no global rate limit), and a SIEM forwarder that drops audit events silently. The largest gap is scope: `settings/` holds rules for SNAP and one Virginia Medicaid rule set, while release 1 needs 12 programs. The recommended pattern is rearchitect in place by harvest, routed to `/code-modernization:modernize-transform`.

## System Inventory

| Measure                                           |                                                                                                                    Value | Source                                                                                    |
| ------------------------------------------------- | -----------------------------------------------------------------------------------------------------------------------: | ----------------------------------------------------------------------------------------- |
| Code SLOC (non-blank, .ts .tsx .py .js .mjs .sql) |                                                                                                     128,700 in 480 files | `git ls-files` + `grep -cv '^\s*$'`, `analysis/` and `research/` excluded                 |
| Physical lines, .ts .tsx .py                      |                                                                                                                  129,810 | same file set, `wc -l` (the 2026-10-30 basis read 127,351)                                |
| SLOC by folder                                    | `server` 55,260 (204 files), `test` 37,238 (148), `portal` 32,622 (107), `scripts` 1,724, `tools` 947, `ml_pipeline` 695 | same                                                                                      |
| Tables                                            |                                                                                                                      143 | `CREATE TABLE` in `server/db/schema.sql`                                                  |
| API                                               |                                                                                                350 paths, 402 operations | `openapi.json`                                                                            |
| Route files, domain modules, portal pages         |                                                                                                               51, 88, 47 | `ls server/routes server/domain portal/pages`                                             |
| Tests                                             |                                                                              142 files, 1,146 `test(`/`it(` declarations | `test/*.test.ts`, the `package.json` `test` glob; table-driven loops add more at run time |
| CI on `680fcc9`                                   |                                        6 of 6 jobs passed (checks, tests-pinned-1/2/3, dependency-check, coverage-check) | CircleCI run `0152cccc`, 2026-11-01 08:25 to 08:35 UTC                                    |

Tool note: scc, cloc and lizard are not installed, and installing them was refused in this session. Counts use the skill's fallback: `find`/`git ls-files` + `wc -l`, and file complexity is the count of `if`, `for`, `while`, `case`, `catch`, `&&`, `||`, `??` and `?` per file.

Highest decision counts outside `test/`:

| File                                | Decisions |  SLOC |
| ----------------------------------- | --------: | ----: |
| `server/domain/cases.ts`            |       426 | 2,486 |
| `portal/pages/case_page.tsx`        |       269 | 2,036 |
| `server/auth/scim.ts`               |       237 | 1,108 |
| `server/domain/account_watch.ts`    |       213 | 1,254 |
| `portal/pages/second_look_list.tsx` |       168 | 1,229 |
| `server/domain/alerts.ts`           |       156 | 1,576 |
| `portal/pages/letters.tsx`          |       156 | 1,242 |
| `portal/pages/ops.tsx`              |       151 | 1,026 |
| `server/config.ts`                  |       145 |   774 |
| `server/auth/service.ts`            |       136 | 1,124 |

### Technology fingerprint

- Runtime: Node `>=26.13.0` (`package.json` `engines`), npm 12.2.1 enforced with `onFail: error` (`devEngines`).
- Server: Fastify 5.12.7, `@fastify/helmet` 13.2, `@fastify/rate-limit` 11.2, `@fastify/swagger` 9.9, zod 4.6.7 with `@fastify/type-provider-zod` 1.0.3.
- Data: PGlite 0.5.14 in development and test, `pg` 8.23.1 for Postgres per agency; one schema file `server/db/schema.sql`.
- Rules: rule records in `settings/rules/*.json`, decided by `z3-solver` 5.3.3 in process (`server/rules/solve.ts:13`).
- Sign-in: `openid-client` 6.8, `@node-saml/node-saml` 5.2, `@simplewebauthn/server` 14.0, `otpauth` 9.5, SCIM 2.0 (`server/auth/scim.ts`).
- Documents: sharp 0.35.5, pdf-lib 1.17, pdfkit 0.20, `playwright-core` 1.64 for letter PDFs; clamd INSTREAM scan (`server/domain/documents/virus_scan.ts`).
- Portal: React 19.3.1, Radix UI, USWDS 3.14, Tailwind merge, `pdfjs-dist` 6.3.289 pinned exactly (`portal/package.json`).
- Integration points: eligibility-system extract readers (`server/iee/*.ts`, 11 files, read only), SNAP-QCS file export (`server/export/snapqcs.ts`, no upload), SIEM forwarder (`server/audit/siem.ts`), email via nodemailer and notification providers (`server/domain/notify/open_providers.ts`).
- CI: CircleCI, `.circleci/config.yml`, workflow `check-every-pull-request`.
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

12 domains cover 309 TypeScript files (203 in `server/`, 106 in `portal/`). One composition root, `server/app.ts:251-500`, wires every service and route module. Import data: TypeScript 6.0.2 compiler API (`ts.preProcessFile` + `ts.resolveModuleName`), 472 files, 3,065 edges. Diagram: `analysis/qc_platform/ARCHITECTURE.mmd` (36 edges).

| Domain                                              | Files (server/portal) | Key files                                                                                                                     | Depends on (import edges)                  | Tables written |
| --------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | -------------: |
| Platform                                            | 25/2                  | `server/app.ts`, `server/config.ts`, `server/domain/ops.ts`, `server/routes/gate.ts`                                          | Access 22, Rules 7, Casework 4             |              8 |
| Identity, access, audit                             | 23/11                 | `server/auth/service.ts`, `server/auth/scim.ts`, `server/domain/account_watch.ts`, `server/audit/chain.ts`                    | Platform 44, Casework 4, Comms 1           |             19 |
| Rules engine and policy reference                   | 31/11                 | `server/rules/store.ts`, `server/rules/smt.ts`, `server/rules/solve.ts`, `server/domain/qc_rules.ts`, `server/domain/calc.ts` | Platform 19, Access 6                      |              5 |
| QC casework (Handbook 310)                          | 23/18                 | `server/domain/cases.ts`, `server/domain/disputes.ts`, `server/export/snapqcs.ts`, `portal/pages/case_page.tsx`               | Platform 43, Access 20, Rules 20           |             13 |
| Sampling and household identity                     | 6/2                   | `server/domain/sample_service.ts`, `server/domain/identity.ts`                                                                | Platform 13, Access 7, Rules 3, Casework 3 |              7 |
| Evidence                                            | 14/7                  | `server/domain/documents/service.ts`, `server/domain/income.ts`, `server/domain/employer_verification.ts`                     | Platform 21, Access 15                     |             15 |
| Eligibility system integration                      | 12/2                  | `server/iee/schedule.ts`, `server/iee/recompute.ts`, `server/iee/field_mapping_approvals.ts`                                  | Platform 19, Access 9, Rules 6             |              7 |
| Extra check list (Second Look, pre-approval; gated) | 18/3                  | `server/domain/second_look_service.ts`, `server/domain/pre_approval.ts`, `portal/pages/second_look_list.tsx`                  | Platform 30, Access 15, Rules 7, IEE 6     |             12 |
| QA                                                  | 9/5                   | `server/domain/qa_audits.ts`, `server/domain/qa_errors.ts`, `server/domain/qa_sampling.ts`                                    | Platform 24, Access 15, Casework 6         |             12 |
| Notices, hearings, contact                          | 23/8                  | `server/domain/alerts.ts`, `server/domain/letters.ts`, `server/domain/hearings.ts`, `server/domain/callcenter.ts`             | Platform 40, Access 20                     |             29 |
| Manual, policy chat, training                       | 19/7                  | `server/domain/training.ts`, `server/domain/manual.ts`, `server/domain/policy_chat/service.ts`                                | Platform 30, Access 19, Rules 12           |             21 |
| Portal shell                                        | 0/30                  | `portal/lib/api.ts`, `portal/components/app/shell.tsx`, `portal/app.tsx`                                                      | Casework 13, Access 9, Comms 7             |              0 |

Feature gates: Second Look (`server/domain/second_look_service.ts:862`), pre-approval (`server/config.ts:398`), call center (`server/config.ts:316`), policy chat (`server/config.ts:328` and the `feature_switches` table), background jobs (`QCP_SCHEDULER=1`, `server/background.ts:62`).

Five tables have writers in two domains: `hitl_tasks` (Casework, Second Look `second_look_service.ts:296`), `contacts` (Casework, Comms `letters.ts:805`), `corrective_actions` and `corrective_action_events` (Casework, Comms `alerts.ts:1029,1039`), `sample_list` (Sampling, Casework `cases.ts:581`).

Dangling references:

- Imports with no source: 0 of 3,065.
- Server modules unreachable from `server/server.ts` or `portal/main.tsx`: `server/rules/load.ts` (test helper), `server/domain/release_package.ts`, `server/domain/second_look_publish.ts`, `server/manual/citations.ts` (each used by a script, tool or test).
- Tables written and never read by app code: 8. Three have no reader at all, tests included: `alert_emails` (`schema.sql:580`), `letter_batches` (`:656`), `call_records` (`:849`).
- Routes with no portal caller: 62 of 350 paths. 18 are machine or sign-in callers (health, OIDC, SAML, SCIM, inbound webhooks, intake). 44 are staff routes with no screen, for example training (`server/routes/training.ts:42-178`, 9 routes), policy chat admin (`server/routes/policy_chat.ts:82-138`, 5) and documents (`server/routes/documents.ts:69-106`, 4).

## Production Runtime Profile

No telemetry available. qc_platform has no production deployment. CI wall-clock is the only runtime figure: the `680fcc9` workflow ran 10 minutes, with tests-pinned-2 the longest job at 9 minutes 6 seconds.

## Technical Debt

Top 10, ranked by effect on release 1. None of the 10 is in `.handoff/backlog.md` yet.

1. Program coverage. `settings/` holds 3 program values: SNAP (977 rows), SNAP-QC (10) and Medicaid (12, all in `settings/rules/medicaid-state-work-requirement-va.json`, which no code reads). A literal `'SNAP'` check gates `server/iee/canonical.ts:86`, `server/domain/second_look_service.ts:374`, `server/domain/pre_approval.ts:278` and `server/domain/labelled_cases.ts:78`. The 12-program list exists in no code or setting.
2. SIEM forwarder loses events silently. A failed batch goes back to the buffer with no log (`server/audit/siem.ts:75-77`), the 10,000 cap drops the oldest events (`:41,49`), and stop clears the timer with no final flush (`:82-84`).
3. Federal agency name typed into user text: 21 "FNS" and 12 "FNA", no setting. `server/domain/qc_rules.ts:188` says FNA and `:194` says FNS; also `server/api/openapi.ts:72`, `server/domain/disputes.ts:38`, `server/domain/help_content.ts:73`.
4. `CaseService` runs `server/domain/cases.ts:296-2522` and holds intake, letters, clearance, transmittals (`:1984-2207`) and analytics (`:2392`) in one class.
5. "Due soon" has two sources: setting `server/config.ts:250` (14 days) and constant `server/domain/corrective_actions.ts:56` (7), used as a fallback at `:303`.
6. Copied helpers: `inForce` 3 times (`server/rules/ruleset.ts:19`, `server/domain/policy_chat/retrieval.ts:104`, `server/routes/rules.ts:43`), `ymd` 9 times (`cases.ts:234`, `letters.ts:37` and 7 more), `parseCsv` 3 times (`server/domain/second_look_rules.ts:101`, `tools/demo/seed.ts:258`, `portal/pages/document_checks.tsx:466`).
7. 28 portal files define their own `err` toast helper. 14 show `(e as Error).message`, so a network failure reads "Failed to fetch" (`portal/pages/letters.tsx:116`); `errText` at `portal/lib/api.ts:176` already gives plain words.
8. Pre-approval counts unreadable data, non-SNAP cases and calculation errors as one "unchecked" number with no reason (`server/domain/pre_approval.ts:267-288`); Second Look records a reason for each (`second_look_service.ts:360-392`).
9. Production checks key on `NODE_ENV` while the config has its own `environment` field (`server/server.ts:23,33,50,61`, `server/app.ts:185`; `server/config.ts:605` uses `environment`). Two switches decide one fact.
10. `forwardRef` remains 37 times in 14 files under `portal/components/ui/` (`button.tsx:41`); React 19 passes `ref` as a prop.

Also seen: port 3000 typed twice (`server/server.ts:48`, `portal/vite.config.ts:26`); the client secret repeated in 3 files (see Security). Backlog lines 22 (zod, ip-address advisories) and 96 (`.nvmrc` on Node 24; it reads 26.13.0) are out of date.

### Harvest source debt (2026-10-30, not re-run)

- Two diverging copies of the 12-program prediction code: `jawn-iee/source/quality-control/prediction/snapErrorPrediction.service.ts` (2,417 lines) and `jawn-quality-control/source/ml/snapErrorPrediction.service.ts` (686 lines).
- `computeSmtDemographicProxyParity` at `jawn-quality-control/source/ml/fairnessAnalysis.service.ts:991-1927` has CCN 90; `extractTanfFeatures` at `source/ml/featureEngineering.service.ts:1397-1813` has CCN 73. Both need equivalence tests before harvest.
- jawn-policy-reference serves only fixture values that expired `DATE '2026-10-01'` (`service/fixtures/approved_snap_fy2026.sql:42`), so `/startup` and `/params` return 503 (`service/main.py:1411`).

## Security Findings

Credential inventory in `SECRETS.local.md` (gitignored; not for sharing).

Dependency tool: `npm audit --omit=dev` (npm 10.9.9 on a scratch copy of `package.json` without `devEngines`). Result: 4 moderate, all from glob (GHSA-3g3m-2fjr-6pw4) and minimatch (GHSA-g3hv-75wg-m249) through `@fastify/static` and `@fastify/swagger-ui`; both are on the `osv-scanner.toml` exception list until 2026-11-30. No SQL injection found: dynamic SQL uses allowlists or zod-checked integers.

| CWE      | Severity | File:line                                                                                                                          | Finding                                                                                                                                                                                                                                                                | Fix                                                             | Backlog |
| -------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------- |
| CWE-1188 | Medium   | `server/server.ts:23,33,50,61`; `server/app.ts:185`                                                                                | The https base URL check and the database owner login refusal run only when `NODE_ENV=production`. A server with `environment: production` and no `NODE_ENV` starts on http with no Secure cookie or HSTS and accepts the owner login, which can change the audit log. | Decide on `cfg.environment === 'production'`                    | new     |
| CWE-1236 | Medium   | `server/domain/state_review_report.ts:114-117`; `server/domain/federal_agreement.ts:187-190`                                       | CSV `cell()` quotes but does not guard `= + - @`; `office` is an unbounded intake string (`server/routes/cases.ts:46`).                                                                                                                                                | Share the guarded `cell` from `cost_scenarios.ts:84`            | new     |
| CWE-770  | Medium   | `server/routes/gate.ts`                                                                                                            | No global rate limit (SEC-006).                                                                                                                                                                                                                                        |                                                                 | line 16 |
| CWE-59   | Low      | `server/iee/connector.ts:98-108`                                                                                                   | `lstat` checks only the last path part, so a symlinked folder under `QCP_IEE_ROOT` passes.                                                                                                                                                                             | `realpathSync`, then check the root prefix                      | new     |
| CWE-532  | Low      | `server/routes/gate.ts:83,135`                                                                                                     | Every 500 error object is logged in full; Postgres `detail` can hold row values.                                                                                                                                                                                       | Log code, route and request id                                  | new     |
| CWE-20   | Low      | `server/routes/cases.ts:42-53`                                                                                                     | 6 intake fields have no `.max()`.                                                                                                                                                                                                                                      | Add length limits                                               | new     |
| CWE-352  | Low      | `server/app.ts:172`; `server/routes/gate.ts:214`                                                                                   | The form parser covers every route and the login routes skip the CSRF token (login CSRF when no `Sec-Fetch-Site`).                                                                                                                                                     | Limit the urlencoded parser to SAML ACS and back-channel logout | new     |
| CWE-204  | Low      | `server/auth/service.ts:472-482`                                                                                                   | A locked account answers 423, an unknown email 401, so replies show which accounts exist.                                                                                                                                                                              | 401 for both                                                    | new     |
| CWE-798  | Low      | `dev/keycloak/compose.yml:10` (`dev-****`), `tools/dev/dev_sign_in_setup.ts:18` (`exam****`), `tools/demo/seed.ts:41` (`Demo****`) | Dev-only credentials; Keycloak port 8080 binds all interfaces (`compose.yml:11`).                                                                                                                                                                                      | Bind `127.0.0.1:8080`                                           | new     |
| CWE-294  | Low      | `server/domain/notify/providers.ts:56-66`                                                                                          | Webhook replay (SEC-007).                                                                                                                                                                                                                                              |                                                                 | line 17 |
| CWE-324  | Low      | `server/auth/service.ts:1124`                                                                                                      | Key with no expiry (SEC-010).                                                                                                                                                                                                                                          |                                                                 | line 19 |

Decisions, checked against code: S2 (`server/domain/documents/service.ts:369-376`), S3 (`letters_pdf.ts:102`), S4 (`.circleci/config.yml:172-181`), S7 (`server/routes/gate.ts`) and S9 (`server/config.ts:605-611`) are built. S5 needs a fresh look because `server/audit/siem.ts` exists and has debt item 2. S6, S8 (`crypto.ts:34` seals with one environment key) and S10 are not built.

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

1. Z3 decides each case (`server/rules/solve.ts`), but `docs/ARCHITECTURE.md` and the other staff docs do not describe it; only `docs/CHANGELOG.md` mentions Z3.
2. No doc lists the 5 feature gates (Second Look, pre-approval, call center, policy chat, `QCP_SCHEDULER`) and what each turns on; each appears in 1 to 4 docs.
3. `docs/IEE_ADAPTERS_DESIGN.md:69` says symlinks are refused; `server/iee/connector.ts:98-108` checks only the last path part.
4. The SIEM forwarder's buffer cap, drop rule and retry behavior (`server/audit/siem.ts`) appear in no doc; `docs/NIST_800_53_MAP.md` names SIEM without them.
5. 44 staff routes have no screen and no doc says whether they are API-only (see Architecture). The SNAP-QCS 380 layout is still unverified (`server/export/snapqcs.ts:19`).

## Relative Scale

Index = 2.94 × KSLOC^1.10 (COCOMO-II, nominal scale factors). It ranks systems by size only. It is not a timeline, a cost or an effort estimate, because it assumes human-team productivity that agentic work does not follow.

| Rank | System                   | KSLOC |   Index | Measured   |
| ---: | ------------------------ | ----: | ------: | ---------- |
|    1 | jawn-iee                 | 623.0 | 3,485.5 | 2026-10-30 |
|    2 | jawn-benefits-portal     | 494.8 | 2,705.3 | 2026-10-30 |
|    3 | qc_platform              | 128.7 |   615.0 | 2026-11-01 |
|    4 | jawn-quality-control     |  83.6 |   382.7 | 2026-10-30 |
|    5 | jawn-vita-efile-diy      |  35.3 |   148.0 | 2026-10-30 |
|    6 | jawn-architecture-review |  14.0 |    53.6 | 2026-10-30 |
|    7 | jawn-policy-reference    |  11.0 |    41.2 | 2026-10-30 |
|    8 | jawn-canvas              |   8.6 |    31.5 | 2026-10-30 |
|    9 | jawn-benefits-mobile     |   6.0 |    21.1 | 2026-10-30 |

qc_platform's 128.7 is non-blank code lines; on the 2026-10-30 physical-line basis it is 129.8 (index 620.8).

## Recommended Modernization Pattern

Rearchitect in place by harvest, routed to `/code-modernization:modernize-transform` into the existing tree (owner decision 2026-11-01, `MODERNIZATION_BRIEF.md`). The stack uplift is done (Node 26.13.0, every package current), so the remaining work is moving QC pieces from jawn-iee, jawn-quality-control, jawn-benefits-portal, jawn-vita-efile-diy and jawn-policy-reference into qc_platform once, with no runtime link back to JAWN. Each piece passes the five checks (law agrees, tests prove the legal answer, security and privacy hold, fits product design, product needs it) and lands with an equivalence test against its source file and commit. Phase 1 (PR #80) proved the pattern on the 275.16(b) triggers; Phase 2 starts with the per-case disposition and one SNAP rule group per unit. The debt and security items above are inputs to the brief's Phase 2 and Phase 4 entries.

## Confidence and Gaps

- No telemetry exists, so the order uses law and release scope, not usage.
- No CCN tool ran; complexity is a decision-keyword count per file, comparable within this report only.
- knip and `@typescript/native` could not run: `node_modules` is absent and the container has Node 22.23.4 with npm 10.9.9, below `devEngines` npm 12.2.1.
- CircleCI stores no test results for `680fcc9`, so the run-time test count was not read; 1,146 is the declared count.
- Domain boundaries are a judgment from file names and `@file` headers. Table use is a regex over SQL text and misses names built at run time (`server/domain/ops.ts:83`).
- `server/routes/` holds about 358 literal route registrations against 402 spec operations; the difference was not reconciled.
- Questions for an SME: are the 44 screenless staff routes API-only; are `alert_emails`, `letter_batches` and `call_records` kept for a reporting login; which FNA form names replace 380 and 245.
