<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# JAWN timeline, 2025-08 to 2026-10

Source: `/home/user/jawnarch` (read only), `git log --all`, 2,458 commits, 15 remote branches, first commit 53fc468e6 (2026-01-21), last commit 404967e7f (2026-10-27). Compiled 2026-11-04.

## How to read this file

- Git covers only 2026-01-21 to 2026-01-23 and 2026-07-16 to 2026-10-27. No commit in the clone is dated February to June 2026.
- The February to June gap has a cause. Commit 73ebbae59 (2026-07-16) says main "had a 6-file prototype in server/ only" and restored 16,150 files from commits 79f3c81490, 861c9524b6 and 962fac997b. None of those three commits exists in this clone (`git cat-file -t` fails). Memory note `.agents/memory/git-layout-boundary.md` (commit 66025bb11, 2026-09-02) records a "runtime-state purge" that rewrote local history and was rejected by Replit's `gitsafe-backup` remote.
- For the gap months, the dated record is the owner's pasted prompts. Each `attached_assets/Pasted-*_<unix-ms>.txt` name carries a millisecond timestamp. This file uses that timestamp as the prompt date. Most gap-period prompts were committed in bulk by 762b442b6 (2026-07-16).
- Prompt ids (P-005, P-053 and so on) refer to the index at the end of `jawn-owner-requirements.md`.
- Commit counts per month (all branches): 2026-01: 186; 2026-07: 896; 2026-08: 305; 2026-09: 909; 2026-10: 162.
- Authors: Replit Agent 1,208; grahamoneill 1,137 (Replit checkpoint commits carry the owner's name); Nash0984 84 (GitHub account that merges the pull requests); Claude 17; google-labs-jules[bot] 11; Graham O'Neill 1.
- About 330 commits are platform noise: "Git commit prior to merge" (176), "Saved progress at the end of the loop" (53), "Transitioned from Plan to Build mode" (22), screenshot and Replit auth env template commits.

## 2025-08 to 2025-12 (prompts only, legacy app)

Git has no commits. The work survives in `_legacy_backup/` inside the initial commit 53fc468e6 and in prompts P-012 to P-014, P-002, P-005 to P-009.

- 2025-08-27: owner saved two Code for America / Dave Guarino articles on AI benefits navigation and the "Big Beautiful Bill" SNAP changes (P-012, P-013). Reference input.
- 2025-10-17: VITA scope set: build VITA rules engine and workflow with TaxSlayer data-entry support, appointment system on Google Calendar with a frame for Qless, no rental income, interview follows the VITA process, text-to-apply limited to a link (P-007).
- 2025-10-18: README of the "Maryland Universal Benefits-Tax Navigator": 6 Maryland programs (SNAP, Medicaid, TANF, OHEP, tax credits, SSI) plus VITA; 87 features, 99 tables, 200+ endpoints, an outside calculator API for calculations, Gemini Vision, RAG policy search, Maryland SNAP manual citations (P-005).
- 2025-10-19 to 2025-10-22: owner asked for a phased plan with bloat removal, an offline demo suite, IRS MeF e-file prep, Maryland iFile prep, SMS link screening, phone intake, CBO portal for all programs, 20-state tax and benefit expansion, EBT features, and performance work (P-006, P-008, P-009, P-002). Agent output in P-009 reports GDPR and HIPAA table sets (10 tables).

## 2026-01 (git: 186 commits, 2026-01-21 to 2026-01-23)

Built:

- 53fc468e6 (01-21) Initial commit: 1,103 files, `_legacy_backup/` holds the October 2025 app, plus FNS Handbook 310 and Code for America service blueprints under attached_assets.
- 4f6f87699 (01-21) ontology infrastructure for eligibility determination.
- 7e237b2be / 78b7d764f (01-21) server-side heuristic risk engine `server/services/riskLogic.ts` (P-087); 20b04a2c8 schema hotfix UUID to integer `case_id` (P-092); e8795ab8f risk widget UI (P-100).
- 40d7ae69f (01-22) "Add a backdoor to enable master mode and bypass authentication" after the owner reported being locked out (P-064).
- bbe71c38d (01-22) PDF output engine from the vita-min coordinate concept (P-090); 5b5b9f918 case action bar (P-101).
- c64b70082, 219cc8030, 7b1944033 (01-22) role-based access control; aa06ae652 new auth system.
- a29bb4be3 (01-22) Maryland DHS colors (P-179); c728e076f customer portal and Policy Codex e-reader (P-066).
- 98cb565be (01-22) sidebar occlusion fix and enterprise middleware restore (P-105).
- f76d4d402, e2877fb85 (01-23) data-driven risk rules, "zero hard-coding" of jurisdiction (P-093).
- e56559221 (01-23) NIST 800-53 / IRS 1075 compliance audit script (P-097); 6bda5280a forensic stress test with real services (P-099).
- 5c9bd23ea, 62d77d2aa (01-23) VITA and e-filing extracted into standalone `vita-efile-app/`.
- 7fa146d6c (01-23) office hierarchy for local administration; be8bc9858 organization-scoped community navigator access.
- 813657a8b, 38f42be0a (01-23) policy authoring portal; e869677a9 conversational policy manual; 0a6176a1f e-signature service.
- b928b37c7 (01-23) v6.0 "Federal Standard" directive: Z3 `Optimize()` to maximize benefit, unsat cores returning rule ids, USWDS typography (P-103).

Removed: b4da3f615 (01-22) Maryland legislator scraper and its schema changes.

## 2026-02 (no commits, no prompts)

No dated record.

## 2026-03 (prompts only)

- 03-22: "Zero Assumptions Protocol" written into AGENTS.md; tasks #48 to #50 (Taxpayer Portal, programmatic error risk scorer Stratum A/B/C, SNAP QC error dashboard) reported functional; 224-point audit at 39% functional (P-076).
- 03-26: read-only forensic audits of five zones (P-085, P-086).
- 03-29: remediation "strikes" for federal ATO: WebAuthn/FIDO2 AAL3, X-Tenant-ID propagation, integer-cents mandate (P-069).
- 03-30: Fair Hearing docket (task #62) with 7 CFR 273.15 window, Aid Paid Pending in integer cents, FSM states, `adverse_action_notices` table (P-058, P-148, P-149, P-182).

## 2026-04 (prompts only, about 40 prompts)

- 04-01: task #72 electronic income verification; task #74 documentation alignment and new hearing roles (P-166, P-167).
- 04-02: task #81 seed consolidation and test isolation; task #83 delete `shared/schemas/eeDataDictionary.ts`, all schema changes through Drizzle migrations (P-077, P-168, P-169).
- 04-03 to 04-04: tasks #88 to #97: caseworker sidebar, route registry dedupe, admin fallback on applicant APIs, Z3 rules moved from `baseRules.ts` to the `categorical_eligibility_rules` / `ontologyRules` tables, X-Tenant-ID hook, `<RequireAAL>` guards, PII masking in layouts, atomic forensic audit (P-155 to P-159, P-190 to P-195).
- 04-05: owner stopped a teardown of role and jurisdiction switchers; ordered a stateless impersonation engine (actor vs subject headers, platform_admin only) (P-178). Task #97 closed with 110/110 tests (P-187). Maryland defaults removed from database, then client (P-197, P-198, P-199).
- 04-06 to 04-07: tasks #103 to #122: nationwide database sanitization that keeps state codes for OHEP, VITA brackets and CHIPRA (P-196); composite indexes with `CREATE INDEX CONCURRENTLY` (P-020); RLS on every agency table (P-021); `asyncHandler` and `ApiResponse` (P-107); Redis rate limiting and Zod on 42 bodies (P-188).
- 04-08: owner halted a plan to hardcode FPL math in place of `DATABASE_CONFIG_REQUIRED` guards (P-175); task #145 silent database fallbacks (P-189).
- 04-09: token caching for the outside calculator API (3,000+ auth calls, 30-day TTL) (P-138); task #142 RBAC inheritance rewrite (P-140); task #144 seeding for exactly 12 roles after `platform_master` removal, "Viewing: Unknown" bug (P-141).
- 04-10: rules-engine survey items from the owner's Google Drive: "Master Superset (12 Requirements)", paper "JAWN 2512.12109v2", CMS parameterization (no magic numbers), cents mandate (P-154).
- 04-27: QC Sidecar extraction starts: architectural state report, QC sidecar functional audit, `jawn-qc-sidecar/` frontend and router (P-128, P-137, P-172).

## 2026-05 (prompts only)

- 05-06: QC/PER reconnaissance (P-145, P-146); task #459 agency isolation on 4 unprotected route mounts (P-152); tasks #469a/#469b CVE fixes for @xmldom/xmldom, axios, drizzle-orm (P-183, P-186).
- 05-12: Jina reranker, pgvector fix for `document_chunks.embedding` (text column, 4,979 NULL rows) (P-129).
- 05-13: task #1102 delete orphaned `vitest.fast.config.ts` (P-019); owner wants CI green before 6 deliverable tasks (P-210).
- 05-19: task #2872 QC Sidecar full uplift: standalone, state agnostic, adapters for any state CMS, DB-managed Z3 rules (P-053).
- 05-24: task #4680 full repository review and Z3 verification, intelligence only (P-054).
- 05-26: task #5510 demo mode that mocks 40+ external services (P-055).
- 05-28: tasks #6180 public `/tools/snap-intelligence` (H.R. 1 / OBBBA cost-share intervention tool) and #6185 public document-intelligence demos (P-056, P-057).
- 05-29: ABAWD work-requirement document review; main app and sidecar must have the same functionality (P-213).
- 05-30 to 05-31: task #7081 finish `server/` to flat-domain reorg (98.8% done); task #7481 rename the outside calculator's name to JAWN engine names, column `policy_engine_result` to `benefit_calculation_result` (P-059, P-060).

## 2026-06 (prompts only)

- 06-04: ClamAV root cause: `AV_SCAN_URL` pointed HTTP `fetch()` at clamd port 3310, uploads passed unscanned (P-134).
- 06-07: owner saved Joel McClurg's "SNAP Trolley Problem" essay (6% PER threshold, cost share) (P-200).
- 06-08 to 06-10: task #9124 TODO fixes; task #9183 QC Sidecar decouple, rename, delete duplicate ML copies, OpenAPI, HMAC audit; session plan with tasks #9210 to #9238 (P-061 to P-063, P-072, P-142, P-161, P-204).
- 06-16: inventory of 3,046 lines of hardcoded statutory tables in `api/config/`; go-live blockers (memory at 95.9%, SMTP unset) (P-163, P-164).
- 06-18 to 06-20: esbuild destructuring errors from drizzle-orm vector columns; dev start fails on unresolved `@domain/...` alias; owner asks for Q&A explanations before deletions (P-071, P-114, P-215).

## 2026-07 (git restarts; 896 commits)

Restore and rename (07-16):

- 73ebbae59, b9e8bbe5d: full platform restore from history (Task #11598), 16,150 files; 762b442b6 snapshot adds 4,123 files.
- 0389bafba: rename `qc-sidecar/` to `jawn-qc/`. 89bf2bb2f: JAWN QC admin all-access key and HCD UX layer.

CI, accessibility, compliance (07-17 to 07-18):

- c0854c5dd "fix all 56 CI steps"; 141885383 seven GitHub Actions workflows.
- 7ac18cf68, fd83744ca, 49a17131f: WCAG SC 2.5.8 touch-target gates across 450+ routes; eab00d178 removed 5,322 false positives.
- 77750cbbc DAST with Nuclei v3.3.9 over 113 endpoints; 8badbe180 gitleaks; ea4f276d7 SBOM pipeline; d75299ef3 xlsx replaced with exceljs; 4730fcfb9 Node 20 to 22; 013f491d9 restore 98 ADRs.
- df9beb043 compliance_officer role and compliance bundle download.

Jurisdiction and data (07-19 to 07-23):

- 4c6ae431c drop 14 dead tables; 870f57787 income-limit tables into `program_parameters`; 7b0902203, 66b176220 jurisdiction codes lowercase with FK.
- 7cd2d3e9b engine reads federal benefit data from DB (Task #12061); 58cbc4c2e 21 seeds become dated SQL migrations; 9b7b2cdcb delete `stateProgramPortals.ts` (1,411 lines).
- e79385dee, fac6d2744 DB-driven role login redirects with per-tenant overrides; e052f9c7a post-login routing for 24 roles.
- 8499c3591 replace 242 silent `catch(_e){}` blocks; e3a53ea49 wrap async middleware.
- cac8db6aa remove `_legacy_backup/` (198 MB); c451a6446 delete `_checkpoints/v5.3_GOLDEN_PATH/`.
- 0169d0ef3 adopt CASL for RBAC (Task #12323); 1e13fba29 explicit CASL inheritance graph replaces numeric `ROLE_LEVEL`; c188896e4 log4brains for ADRs.
- 8674ea3af Section 508 / WCAG 2.2 AA audit and axe gate; 20c250d38 plain-language Z3 proof explanation.

Renames and removals (07-24 to 07-31):

- 5affc3f91 `stateCode` to `jurisdictionCode` codebase-wide (ADR-098); f6a10fb0e `stateCitation` to `jurisdictionCitation`.
- 211773106 rename "PERuditor" to "Payment Quality Analytics (PQA)".
- 74b139595 remove DDD jargon ("bounded context") from source.
- 36682ee44 retire "The Judge" nickname; program-specific case lifecycle variants.
- 7730fd05d ADR-066 bans engine imports from seed files; 4841054de static `formal_rules` move from seeds to migrations.
- d94322bf2 rename PE sidecar to "Policy Parameter Reference"; 4133331ac rename Mockup Sandbox to "Design Preview Studio".
- 74bdfceb7 remove composite eligibility axioms from `formal_rules`.
- 4acbff0e5 Task #12819 wipe 14,287 internal dev accounts, retire seeding infra; b606185af Task #12821 RLS fix and platform_admin federal-only DB CHECK.
- efeae25ea OOM detection; 1dec17185 1 GB heap cap for JAWN QC.
- ba8cc74c2 #12862 remove bespoke Replit workflows; d7fee502f replace JAWN-branded database identifiers with a functional namespace.

## 2026-08 (305 commits)

- 08-01 to 08-11: owner-side cleanup commits by Nash0984 and grahamoneill: "deleting experimentally", "delete more", "removed unitentional secrets" (c19dc813f, 08-03), "removing bespoke from .Replit on main" (bdb011af5), "removal of bad code" (3533d1220), "removed adr ci scripts" (c0d32ef96, 08-09).
- 08-09: 059988c43 restore lockfile-based installs for JAWN, JAWN QC and mockup sandbox. Prompts: #12941 make the 111-step CI gate green and honest; retire bespoke CI guards and ADR-as-code (P-036, P-177).
- 08-10 to 08-11: screaming-architecture reorganization prompts with bounded-output shell rules (P-144, P-170, P-132, P-133, P-201); #12920 scripts delete-by-default (P-033); #12925/#12926 JAWN QC human RBAC modeled on SNAP-QCS, MEQC, PERM (P-034, P-035).
- 08-12: 880b5766f, 3e02209fa and five more: retire "sidecar" terminology across JAWN QC. #12974 root consolidation, greenfield stance dated 2026-08-12 (P-038 to P-042); #12980 tooling standardization, remove Pulumi (P-043).
- 08-13: 5ef37526f remove stale branch remote state; #12962 / #13030 whole-repository screaming architecture with OpenFisca-style parameter tree (P-037, P-046, P-047); #12989 untrack `dist/`, delete Helm chart, untrack SBOM output (P-045).
- 08-14: about 25 removal commits: legacy seeds, provisioning script, port scripts, Tailwind fix script, split-rules script, mine-program-parameters.
- 08-15 to 08-16: 77bacf307 remove `client/` source; f4382f2bb, 36e77b896, 5be0707b5 screaming architecture for determinations, VITA, QC security; 6ccf9e5ca remove static QC API key stores, require DB-backed agency keys; 731be278f remove blind index services.
- 08-19: 31885f762 port JAWN products to the Replit multi-artifact pnpm workspace (7,894 files). Creates `artifacts/api-server`, `artifacts/jawn-qc` and others; removes root `jawn-qc/`, `vita-efile-app/`. Deletes 4,488 `.migration-backup` and 5,272 `dist` files during the month.
- 08-20 to 08-22: f0af9506f remove post-merge script; cff06c3bd architecture review artifact; 2d6aba29c greenfield migration baseline doc (#13084, P-048).
- 08-25: #13101 nested jurisdiction/program listing (P-109, P-209).
- 08-30 to 08-31: 083f2a1cf, fa9b3c6bd, 7559e9ab0, aa5230826 remove unused QC pages, legacy evidence reports, deprecated admin/security routes, policy parameter reference deployment files.

## 2026-09 (909 commits)

Planning reset (09-01 to 09-02):

- Prompts #13118 command and source ownership, #13122 rebuild the screaming-architecture plan, #13147 one task system (delete 79 `.local/tasks/` plans), #13170 census, #13126 policy/data/security check, #12169 database lifecycle authority (P-049 to P-052, P-108, P-125, P-022, P-023).
- e1ddfd7bb reconcile migration lineage with standard Drizzle Kit; a2df1a627 retire separate demo and evaluator surfaces; 17a71b30b remove repository task shadow register; 66025bb11 backup boundary after history purge.
- About 60 commits on 09-01 add Replit "secondary skills" (ad-creative, ai-recruiter, Figma); noise for product history.

Product boundaries (09-03 to 09-17):

- f6f6cd335 (09-03) rename artifacts: `api-server` to `jawn-benefits-api`, `jawn-qc` to `jawn-quality-control`, plus `jawn-benefits-portal`, `jawn-canvas`, `jawn-policy-reference`.
- f849569ef (09-04) remove compliance bundle feature; 4b17abfd8 retire task-agent branches.
- 4ec694a90, 452527a43 (09-05) separate API, VITA, QC and policy-reference database boundaries; 5993d27d9 QC analytics behind a versioned `jawn_api` case-data contract.
- 6d0a8d81e (09-09) eight-product staged-launch certification contract.
- 8afada099 (09-10) tenant-scoped QC human identity with MFA recovery; ce60b7399 retire `jawn_migrator` BYPASSRLS; daedbe326 RLS in benefits API.
- 7c24e192c, 5f8e88e91, 02213fc86 (09-12) rules-as-code (RAC) registry and reconciliation; 855fd66dc removes one RAC selection implementation the same day.
- 3c2267f39 (09-14) published policy catalogs migrate to `jawn_api.rac_rules`; 6c2dfedbd normalize RAC Z3 rule types.
- 589863e11 (09-15) remove custom PostgreSQL job queue; 7d393fd78 replace static architecture review with a source-linked catalog.
- 567a76fa6 (09-16) rename eligibility check components and routes (no "preflight").
- 3621e03d8 (09-17) IEE identity handoff: `jawn-benefits-api` becomes `artifacts/jawn-iee`, adds `artifacts/jawn-vita-efile-diy`; b1006585e remove ABAWD waiver compatibility paths; 94786a069 signed owner approval record.

QC governance and tax (09-18 to 09-30):

- b92ba4d5d (09-18) rename RPA auto-approval to "priority human review"; 786ec8fda governed QC model activation; 88b85b047 private tax document browser flows.
- 979727c90 (09-19) behavioral parity of standalone and integrated QC models; 62175fb97 retire legacy RPA route.
- 0ab634b30 (09-20) governed policy embedding backfill; f2b3e5cb5 (09-21) legacy schema retirement migration.
- a62b93d4c (09-21) GoRules editor on React 19; 8c899ec3e (09-26) retire automatic workspace validation workflow.
- 28a4cab3d (09-24) SNAP error prediction; 6c3c70f73 (09-27) VITA PostgreSQL tests with signed WebAuthn sessions.
- 09-30: database URL contract, cross-product case access criteria, `72c53a70c` database-copy disposition.

## 2026-10 (162 commits)

- 10-01 to 10-03: database cluster inventory and provenance docs; 60edd42da remove legacy wiring domain configs.
- 10-06: 7e9b033b1 align product database URL validators; owner memory notes on correction-first, script approval, search efficiency.
- 10-07: about 15 `.gitignore` churn commits; 4c750df67 security advisory cache.
- 10-08: large removal day: c28c57132 remove legacy product boundaries; 43b7623c2 remove rules publication engine; 4e9e9fa19, e699e9e35 remove legacy AI provider and extraction code; 08405241b remove security scanning scripts; 8e98c3ddb remove legacy drizzle configs; 4806f5a82 add AuthorityWorkspace to policy reference.
- 10-10: 6c7500159 remove database URL contract validation; dcdd1e9a8 remove legacy `jawn-benefits` artifacts.
- 10-13 to 10-15: policy embeddings contract tests, database authority provisioning, predictive analytics file list (P-110).
- 10-20 to 10-23 (Claude, branches `sec001-public-tax-gemini-allowlist-2026-10-20`, `consent-stage-guard-2026-10-20`, `security-high-fixes-2026-10-23`, `sentry-error-reporting-2026-10-23`, `ty2025-tax-tables-2026-10-23`): ee5044d99 open tax chat sends only allow-listed fields to Gemini; 93e72ea2c fix return mass assignment, unverified signatures, false MeF acceptance and resends; 5d4f64383 passkey for every staff role; db844979f TY2025 in the VITA calculator; 017f3072b restore publication-review rule for tax values; 6dedca9c4 crash reports to self-hosted GlitchTip.
- 10-25: Jules bot PRs #6 to #14 merged by Nash0984 (async file reads, N+1 insert fix, FY2027 HHS poverty reference fix a86b1f7d5).
- 10-27: 404967e7f `.circleci/config.yml` on branch `circleci-project-setup`.

## Product name history

| Date       | Commit or prompt                   | Old name                 | New name                                    |
| ---------- | ---------------------------------- | ------------------------ | ------------------------------------------- |
| 2025-10-18 | P-005                              | (none)                   | Maryland Universal Benefits-Tax Navigator   |
| 2026-01-23 | 5c9bd23ea                          | VITA in main app         | `vita-efile-app/` standalone                |
| 2026-04-27 | P-172                              | QC module                | `jawn-qc-sidecar/`                          |
| 2026-07-16 | 0389bafba                          | `qc-sidecar/`            | `jawn-qc/`                                  |
| 2026-07-24 | 211773106                          | PERuditor                | Payment Quality Analytics (PQA)             |
| 2026-07-24 | 36682ee44                          | "The Judge"              | retired                                     |
| 2026-07-25 | d94322bf2                          | PE sidecar               | Policy Parameter Reference                  |
| 2026-07-25 | 4133331ac                          | Mockup Sandbox           | Design Preview Studio                       |
| 2026-08-12 | 880b5766f                          | "sidecar"                | JAWN QC (term retired)                      |
| 2026-08-19 | 31885f762                          | root packages            | `artifacts/*` pnpm workspace                |
| 2026-09-03 | f6f6cd335                          | `api-server`, `jawn-qc`  | `jawn-benefits-api`, `jawn-quality-control` |
| 2026-09-17 | 3621e03d8                          | `jawn-benefits-api`      | `jawn-iee`                                  |
| 2026-09-18 | b92ba4d5d                          | RPA auto-approval        | priority human review                       |
| 2026-09-22 | memory `portable-design-studio.md` | `jawn_canvas` registered | unregistered, source kept                   |

## Final tree (HEAD of main, 4,837 tracked files)

Root: `artifacts/` (jawn-architecture-review, jawn-benefits-mobile, jawn-benefits-portal, jawn-canvas, jawn-iee, jawn-policy-reference, jawn-quality-control, jawn-vita-efile-diy), `governance/`, `operations/`, `research/`, `lib/`, `scripts/`, `tests/`, `docs/`, `.agents/memory/` (164 files), `replit.md`, `AGENTS.md`, `pnpm-workspace.yaml`.
