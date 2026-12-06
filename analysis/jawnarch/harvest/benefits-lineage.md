<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# JAWN public benefits lineage, all versions (2026-01-21 to 2026-10-27)

Scope: every part of JAWN that touches public benefits, except QC and tax, which other agents cover. Sources are read-only git objects in four repos:

- /home/user/jawnarch: 2,458 commits, main b75fbe6cf (2026-10-25).
- /home/user/jawnmono1: 14,880 commits, main aafd2a9a1 (2026-10-20). Last code commit 2c680198f (2026-06-14).
- /home/user/og2: 1 commit, 584310cb3 (2026-04-29). It holds manifests only.
- /home/user/ogqc1: 1 commit, a34c03c63. It is the QC sidecar and is out of scope.

Path prefixes used in both CSVs:

- IEE/ = artifacts/jawn-iee/source/
- POR/ = artifacts/jawn-benefits-portal/source/
- LB/ = _legacy_backup/attached_assets/
- AA/ = attached_assets/
- RS/ = research/sources/

"Main" means jawnarch b75fbe6cf.

## 1. Generations

| Gen       | Repo                            | Layout                                                                                                                                                 | Dates                                                                 | Evidence                                                                                                                                  |
| --------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| G0 v2.8.2 | jawnmono1, copied into jawnarch | `_legacy_backup/` (server/services, client/src)                                                                                                        | committed 2026-01-21 (53fc468e6). CHANGELOG 2.8.2 is dated 2026-01-20 | `_legacy_backup/CHANGELOG.md`, `_legacy_backup/FEATURES.md` ("106 features", 6 programs). Removed from jawnarch at cac8db6aa (2026-07-22) |
| G1        | jawnmono1                       | `server/services` + `client/src` + `shared/`                                                                                                           | 2026-01-21 to 2026-03-10                                              | services moved into the domain layer at 2eac5ac1c. package.json went 1.0.0, then 8.1.0 (02-15), then 10.0.0. code.json says 10.5.0        |
| G2        | jawnmono1                       | `server/domain` (BC-01..BC-10) + `server/application` + `server/routes`                                                                                | 2026-03-10 to 2026-05-28                                              | og2 README describes it: 416 tables, 13 roles, 61 permissions, 129 route files                                                            |
| G3        | jawnmono1                       | domain folders `api/ engine/ cases/ programs/ integrations/ documents/ communications/ compliance/ quality-control/ jurisdictions/ users/` + `portal/` | 2026-05-28 to 2026-06-14                                              | 2c680198f                                                                                                                                 |
| G4        | jawnarch                        | G3 layout restored                                                                                                                                     | 2026-07-16 (73ebbae59, 4,795 files) to 2026-08-19 (7291be69b)         | shared history ends at 10f7d41f8 (2026-01-24). Next commit is 762b442b6 (2026-07-16)                                                      |
| G5        | jawnarch                        | pnpm artifacts: `artifacts/api-server`, `artifacts/portal`, `artifacts/jawn-mobile`, `artifacts/policy-param-reference`, `artifacts/mockup-sandbox`    | 2026-08-19 (31885f762) to 2026-09-03 (ccb921a4e/f6f6cd335)            | `.migration-backup/` copy of G4 deleted at 1a87c469c (2026-08-20)                                                                         |
| G6        | jawnarch                        | `artifacts/jawn-benefits-api`, `jawn-benefits-portal`, `jawn-benefits-mobile`, `jawn-policy-reference`, `jawn-canvas`                                  | 2026-09-03 to 2026-09-17                                              | 3621e03d8 "Complete IEE migration identity handoff"                                                                                       |
| G7 main   | jawnarch                        | `artifacts/jawn-iee` + G6 clients + `lib/domain-contracts`                                                                                             | 2026-09-17 to 2026-10-25                                              | b75fbe6cf. package versions reset to 0.0.0                                                                                                |

## 2. Version table per product

Size is files and KB at the named revision. Commits are counted with `git log --all -- <path>`.

### IEE back end

| Place    | Path                                            | First      | Last                                         | Commits | Size (rev)                                                                         |
| -------- | ----------------------------------------------- | ---------- | -------------------------------------------- | ------- | ---------------------------------------------------------------------------------- |
| G0       | jawnmono1 `_legacy_backup/server`               | 2026-01-21 | 2026-01-30 (mono); 2026-07-22 (arch removal) | 5       | 249 / 4,491 KB (53fc468e6)                                                         |
| G1-G2    | jawnmono1 `server/`                             | 2026-01-21 | 2026-06-02                                   | 2,334   | `server/services` 193 / 3,284 KB (d77c96660); `server` 953 / 20,823 KB (949a2dbe4) |
| G3       | jawnmono1 domain folders                        | 2026-05-28 | 2026-06-14 (branch to 10-20)                 | 444     | api 600 / 14,787 KB, engine 149 / 2,981 KB (2c680198f)                             |
| G4       | jawnarch domain folders + shared                | 2026-07-16 | 2026-08-19                                   | 431     | api 705 / 17,469 KB, engine 249 / 3,608 KB (837e4e7c0)                             |
| G5       | `artifacts/api-server`                          | 2026-08-19 | 2026-09-03                                   | 53      | 1,595 / 37,050 KB (ccb921a4e^)                                                     |
| G6       | `artifacts/jawn-benefits-api`                   | 2026-09-03 | 2026-09-17                                   | 146     | 1,627 / 31,657 KB (44631bebb)                                                      |
| G7       | `artifacts/jawn-iee`                            | 2026-09-17 | 2026-10-25                                   | 155     | 1,984 / 32,293 KB (b75fbe6cf)                                                      |
| snapshot | og2 README, capability-manifest.json, code.json | 2026-04-29 | same                                         | 1       | 23 files. The manifest lists 193 `server/services` files (2026-02-26)              |

### Eligibility engine

| Place | Path                                                                                  | First      | Last       | Commits             | Size                                                                     |
| ----- | ------------------------------------------------------------------------------------- | ---------- | ---------- | ------------------- | ------------------------------------------------------------------------ |
| G0    | `_legacy_backup/server/services/{z3SolverService,rulesEngineAdapter,*RulesEngine}.ts` | 2026-01-21 | 2026-01-30 | 5                   | z3SolverService 32 KB, rulesEngineAdapter 49 KB                          |
| G1    | mono `server/services` rules files                                                    | 2026-01-21 | 2026-03-10 | in server count     |                                                                          |
| G2    | mono `server/domain/policyAndRules` (+caseManagement engines)                         | 2026-03-10 | 2026-05-28 | 371 incl. G3 engine | 52 / 870 KB (d1362ac63)                                                  |
| G3    | mono `engine/`                                                                        | 2026-05-28 | 2026-06-14 | (above)             | 149 / 2,981 KB; one `stateRulesEngines.service.ts` of 546 KB             |
| G4    | jawnarch `engine/`                                                                    | 2026-07-16 | 2026-08-19 | 65                  | 249 / 3,608 KB                                                           |
| G5    | `artifacts/api-server/src/engine`                                                     | 2026-08-19 | 2026-09-03 | 20                  | 258 / 3,671 KB                                                           |
| G6    | `artifacts/jawn-benefits-api/source/engine`                                           | 2026-09-03 | 2026-09-17 | 28                  | 267 / 3,744 KB                                                           |
| G7    | `IEE/engine`                                                                          | 2026-09-17 | 2026-10-13 | 33                  | 489 / 3,867 KB. The State engine is split into 57 adapter files (792 KB) |

### Client portal (applicant, staff and admin in one app)

| Place | Path                             | First      | Last                              | Commits | Size                                           |
| ----- | -------------------------------- | ---------- | --------------------------------- | ------- | ---------------------------------------------- |
| G0    | `_legacy_backup/client`          | 2026-01-21 | 2026-01-30                        | 5       | 286 / 6,772 KB                                 |
| G1-G2 | mono `client/`                   | 2026-01-21 | 2026-06-05 (c055e6f5d deletes it) | 3,257   | 821 / 14,151 KB (949a2dbe4)                    |
| G3    | mono `portal/`                   | 2026-05-28 | 2026-06-14                        | 565     | 1,105 / 20,021 KB                              |
| G4    | jawnarch `portal/`+`client/`     | 2026-07-16 | 2026-08-19                        | 321     | portal 1,196 / 22,203 KB (7f7e62a25)           |
| G5    | `artifacts/portal`               | 2026-08-19 | 2026-09-03                        | 17      | 1,217 / 21,583 KB                              |
| G6-G7 | `artifacts/jawn-benefits-portal` | 2026-09-03 | 2026-10-25                        | 117     | 1,298 / 22,303 KB. 35 page folders, 13 locales |

### Mobile app (Expo / React Native)

| Place | Path                                   | First      | Last       | Commits | Size                              |
| ----- | -------------------------------------- | ---------- | ---------- | ------- | --------------------------------- |
| G3    | mono `mobile/`, then `services/mobile` | 2026-05-18 | 2026-06-13 | 13      | 39 files (2d391cebf); 42 / 596 KB |
| G4    | jawnarch `mobile/`, `services/mobile`  | 2026-07-16 | 2026-08-19 | 12      | 44 / 695 KB (837e4e7c0)           |
| G5    | `artifacts/jawn-mobile`                | 2026-08-19 | 2026-09-03 | 9       | 45 / 172 KB                       |
| G6-G7 | `artifacts/jawn-benefits-mobile`       | 2026-09-03 | 2026-10-10 | 55      | 58 / 205 KB, 5 tests              |

All versions have the same screens: applicant home, notifications, profile, upload; staff cases and documents; login and MFA. They also share the EBT balance widget, biometric lock, offline banner and push hooks. Main adds `server/authorization.ts` and an IEE assignment projection (`artifacts/jawn-benefits-mobile/README.md`).

### Policy reference

| Place       | Path                                                                                                | First      | Last                   | Commits              | Size / function                                                                                                                                                                                                |
| ----------- | --------------------------------------------------------------------------------------------------- | ---------- | ---------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G0-G2       | in-portal manual pages `client/src/pages/manual/{Snap,Medicaid,Tanf,Ssi,Ohep,TaxCredits}Manual.tsx` | 2026-01-21 | 2026-05-20 (81f104db1) | in client            | Program manual pages                                                                                                                                                                                           |
| G2-G3       | mono `pe-sidecar/`                                                                                  | 2026-05-21 | 2026-06-13             | 7                    | 8 / 25 KB                                                                                                                                                                                                      |
| G4          | jawnarch `pe-sidecar/`                                                                              | 2026-07-16 | 2026-07-25             | 8                    | 9 / 56 KB (c317cc287)                                                                                                                                                                                          |
| G4          | `policy-parameter-reference/`, `integrations/policy-parameter-reference/`                           | 2026-07-16 | 2026-08-19             | 17 (with pe-sidecar) | 11 / 102 KB. `service/main.py` has 869 lines and imports an outside rules library (:90). It serves `/params`, `/cross-check` (:793) and `/variables`                                                           |
| G5          | `artifacts/policy-param-reference`                                                                  | 2026-08-19 | 2026-09-03             | 11                   | 79 / 449 KB                                                                                                                                                                                                    |
| G6-G7       | `artifacts/jawn-policy-reference`                                                                   | 2026-09-03 | 2026-10-08             | 80                   | 92 / 388 KB. `service/main.py` has 1,746 lines. It is a publication service with `/authority/drafts` (:574), `/publish` (:651) and `/params/{program}/{jurisdiction}/{year}` (:1661). It has no `/cross-check` |
| in IEE main | POR/pages/policy/PolicyManual.tsx (82 KB), IEE/api/db/seeds/seedManualSections.ts                   |            |                        |                      | The manual seed carries 7 CFR 273, 42 CFR 435, 45 CFR 260/264, the FNS policy manual and the Maryland FSP Manual                                                                                               |

### Canvas

| Place | Path                                | First      | Last       | Commits | Size                                                                                                    |
| ----- | ----------------------------------- | ---------- | ---------- | ------- | ------------------------------------------------------------------------------------------------------- |
| G2-G3 | mono `artifacts/mockup-sandbox`     | 2026-05-07 | 2026-06-14 | 284     | peak 162 files with 25 mockups (2026-06-10); 34 files at 2c680198f                                      |
| G4-G5 | jawnarch `artifacts/mockup-sandbox` | 2026-07-16 | 2026-09-03 | 59      | peak 654 / 32,227 KB with 66 mockups (f276fe658, 2026-07-31); mockups deleted at 7e5bf2034 (2026-08-14) |
| G6-G7 | `artifacts/jawn-canvas`             | 2026-09-03 | 2026-10-08 | 40      | 90 / 298 KB, 1 mockup (`brand-color-type/ColorTypographyAlt.tsx`)                                       |

The peak mockups that touch benefits are RulesAsCodeLive, PolicyStudioLive, NoticeBuilderLive, BenefitsLifecycleJourney, BenefitCliffChart, IESComparisonTable and IntegrationSettingsLive (`artifacts/mockup-sandbox/src/components/mockups/` @f276fe658).

### Architecture review

| Place | Path                                 | First                  | Last       | Commits | Size                                                                                                                                          |
| ----- | ------------------------------------ | ---------------------- | ---------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| G4    | `.architecture/`                     | 2026-08-13             | 2026-08-16 | 10      | 1 file / 29 KB                                                                                                                                |
| G5-G7 | `artifacts/jawn-architecture-review` | 2026-08-20 (cff06c3bd) | 2026-10-08 | 59      | 93 / 443 KB. It is an evidence catalog with five classes: verified, partial, missing, contradictory, unverifiable (`server/catalog.ts:10-11`) |

### Other benefits-adjacent parts

| Part                     | Path                                                   | Dates                            | Notes                                                             |
| ------------------------ | ------------------------------------------------------ | -------------------------------- | ----------------------------------------------------------------- |
| Antivirus service        | mono `av-service/`, `services/av-service`              | 2026-05-18 to 05-29              | ClamAV for uploads. Main keeps `IEE/api/middleware/avScan.ts`     |
| Docassemble link         | `IEE/integrations/docassemble/`                        | main                             | `docassembleClient.ts`, 214 lines                                 |
| Domain contracts         | `lib/domain-contracts`                                 | 2026-09-04 to 10-08, 33 commits  | case-read, rules-as-code, RAC-Z3, QC capability, product boundary |
| Staged launch governance | `governance/`                                          | 2026-09-04 to 10-06, 138 commits | release evidence                                                  |
| QC, VITA, tax            | `jawn-quality-control`, `jawn-vita-efile-diy`, `ogqc1` |                                  | covered by other agents                                           |

## 3. Programs (detail in benefits-capabilities.csv)

Maturity scale for main:

- 4: engine, routes, UI and tests by name.
- 3: engine, routes and UI, with few or no tests.
- 2: an adapter or partial module, or stub mode.
- 1: page, seed or document only.
- 0: older versions only.

| Program                                                   | Main maturity | Key main paths                                                                                                                                                                                   | First appeared                                   |
| --------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| SNAP                                                      | 4             | IEE/programs/snap/SNAPCalculationModel.ts (469 lines), snapBenefitConfig.service.ts (1,131), IEE/engine/z3/benefitCalculation/jawnBenefitCalculationEngine.service.ts (3,777), 57 State adapters | G0 (`LB/../server/seeds/snapPolicyRegistry.ts`)  |
| ABAWD + P.L. 119-21                                       | 3             | IEE/cases/determinations/workRequirement.service.ts (45 KB), IEE/programs/snap/abawdVerification.service.ts (568)                                                                                | G0 page `AbawdVerificationAdmin.tsx`; service G2 |
| Medicaid/CHIP                                             | 3             | IEE/programs/medicaid/medicaidRulesEngine.service.ts (1,207), calculateMagi.ts (334), chip/, mco/                                                                                                | G0 `medicaidRulesEngine.ts` (19 KB)              |
| Medicaid community engagement                             | 3             | medicaidWorkHours.service.ts, POR/pages/applicant/MedicaidCEPortal.tsx                                                                                                                           | G2                                               |
| TANF                                                      | 3             | IEE/programs/tanf/tanfRulesEngine.service.ts (716), IEE/compliance/reporting/tanfFederalReporting.service.ts (39 KB)                                                                             | G0                                               |
| WIC                                                       | 3             | IEE/engine/z3/wicRules.ts (505), POR/pages/public/WicApplication.tsx (42 KB)                                                                                                                     | G2 949a2dbe4                                     |
| LIHEAP/OHEP                                               | 3             | IEE/programs/liheap/energyRulesEngine.service.ts (567), POR/pages/public/OhepApplication.tsx (82 KB)                                                                                             | G0 `ohepRulesEngine.ts`                          |
| Child care (CCDF)                                         | 3             | IEE/engine/policy/rulesEngines/ccdfRulesEngine.service.ts (409)                                                                                                                                  | G2 949a2dbe4                                     |
| SSI/SSDI                                                  | 3             | IEE/programs/ssi/ssiRulesEngine.service.ts (544), IEE/cases/determinations/svesSOLQIClearance.service.ts (833)                                                                                   | G0 `ssiRulesEngine.ts`                           |
| Housing                                                   | 2             | IEE/engine/z3/section8Rules.ts (47 lines), POR/pages/public/Section8Application.tsx (63 KB), seedPhaWaitingList.ts (50 KB)                                                                       | G2                                               |
| Workforce / E&T                                           | 2             | IEE/programs/liheap/etPrograms.service.ts (297, filed under liheap), POR/pages/public/ETPrograms.tsx                                                                                             | G2                                               |
| Unemployment                                              | 1             | UC appears only as an income source (IEE/integrations/federal/ievsCrossMatch.adapter.ts header) plus SWICA wage records                                                                          | G3                                               |
| Lifeline, Summer EBT, NSLP, ACA, local (PHL/NYC/CHI/Cook) | 2             | see CSV                                                                                                                                                                                          | G2-G3                                            |

Jurisdiction coverage in main: 50 State files in `IEE/jurisdictions/states/`, 5 territories, 4 municipal files (CHI, COOK, NYC, PHL) and `dc.ts`. 57 State rules adapters. Per-State ontology JSON files sit in `IEE/engine/policy/ontologies/` (for example MD_SNAP_RULES.json).

## 4. Rules as code and Z3 (main)

- Rule record: `formal_rules` is defined at `IEE/engine/policy/schema/policy.schema.ts:393`. Its columns are statutory_citation, cfr_citation, source_publication, source_digest, effective_date, expiration_date, version, previous_version_id, status, approved_by, approved_at, deprecated_at, extraction_model, extraction_confidence, an embedding, oscal_control_ids and an agency id. Atomic provisions live in `rule_fragments`. The audit trail lives in `rule_change_logs` (:824), and per-case solver runs in `solver_runs` (:560).
- Active-rule query: `representation='z3' AND status='approved' AND effective_date <= now() AND expiration_date unset or later` (`IEE/engine/policy/rules/formalRules.service.ts`, lines 9-13).
- Dated lookups: `IEE/engine/policy/policyAsOf.ts` keeps policy dates as calendar dates. Governing-source roles live in `IEE/engine/policy/racGoverningSources.ts`. Citation fallback order is local, then State, then federal (`IEE/shared/citations/citationResolver.ts`, 6,531 lines).
- Solver: `IEE/engine/z3/z3Solver.service.ts` (3,581 lines, TBox/ABox/SMT). `z3WorkerPool.service.ts` keeps N pre-warmed WASM instances (`Z3_WORKER_COUNT`, default 4). `glassBoxEnforcer.service.ts` rejects a result without a `solverRunId`. Seeds: `IEE/api/db/authority/sources/seedZ3FormalRules.ts` (223 KB) and `axiomData/*.rules.ts` (about 50 files).
- Second rule layer: `IEE/engine/policy/zenRuleEngine/` (gorules/zen decision table). `zenZ3Comparison.service.ts` calls itself a proof of concept (lines 11-12).
- Lost: `tests/fixtures/z3-parity-golden-dataset.ts` (195 KB @837e4e7c0). It was deleted with `.migration-backup` at 1a87c469c.

## 5. What older versions had that main lacks

| Item                                                                                     | Best older location (commit)                                                                                                                                                                                                                                       | Removed (commit, date)                                                                              | Main today                                                                       |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Benefits test suite                                                                      | 1,330 test files @31885f762, incl. tests/cases/fairHearing*.test.ts, claimEstablishment.test.ts, tests/integration/{medicaidIndividualExParte,fairHearingLifecycle,noticeBuilder,lepNoticePipeline,abawdAdvanceNotice}.test.ts, swica/md.swica.integration.test.ts | 5179b02c5 shows 95 (2026-09-02); `.migration-backup` deleted 1a87c469c (2026-08-20)                 | 336 repo-wide; 0 by name for hearings, claims, ex parte, SWICA, work requirement |
| Interview and appointment scheduling                                                     | mono `api/infrastructure/smartScheduler.service.ts` (49 KB @2c680198f), `portal/pages/admin/SmartScheduler.tsx`; `server/services/googleCalendar.ts`                                                                                                               | jawnarch 5ef37526f (2026-08-13); googleCalendar archived 4b280c55d (2026-02-19)                     | appointment.service.ts (52 lines), appointments.routes.ts (6 KB)                 |
| Outside calculator cross-check                                                           | `integrations/policy-parameter-reference/service/main.py:793` @837e4e7c0; `pe-sidecar/` @c317cc287                                                                                                                                                                 | G6 rewrite                                                                                          | jawn-policy-reference has no cross-check                                         |
| Program manual pages                                                                     | mono `client/src/pages/manual/*Manual.tsx`                                                                                                                                                                                                                         | 81f104db1 (2026-05-20); `client/src/pages/PublicPolicyManual.tsx` removed 77bacf307 (2026-08-15)    | single PolicyManual.tsx                                                          |
| Telephony adapters                                                                       | mono `server/domain/externalIntegration/{asterisk,cisco,sip}Adapter.service.ts`                                                                                                                                                                                    | last 956a81994 (2026-05-16)                                                                         | Twilio only (twilioVoiceAdapter, ivrCallFlow)                                    |
| RAG chat with follow-ups                                                                 | mono `server/domain/documentIntelligence/rag.service.ts`                                                                                                                                                                                                           | last 787ef41b8 (2026-05-02)                                                                         | replaced by embeddings (policyManualQuery.service.ts, 609 lines)                 |
| Voice assistant, AI intake assistant                                                     | `_legacy_backup/server/services/voiceAssistant.service.ts`; mono `server/domain/caseManagement/aiIntakeAssistant.service.ts`                                                                                                                                       | ffcde302e (2026-05-01)                                                                              | intakeCopilot.service.ts (1,880 lines) replaces intake                           |
| Verification waterfall, qualifying activities, official application PDFs, manual scraper | mono `server/services/_archived/*`                                                                                                                                                                                                                                 | 4b280c55d (2026-02-19)                                                                              | dataScrapers/ exist; the others are gone                                         |
| Navigator workspace                                                                      | `portal/pages/navigator/{NavigatorWorkspace,NavigatorDocumentReview,ReferralNetwork}.tsx`                                                                                                                                                                          | 2240b641b (2026-08-14)                                                                              | community-navigator pages only                                                   |
| Jurisdiction onboarding UI                                                               | `artifacts/jawn-benefits-portal/source/pages/admin/JurisdictionOnboarding.tsx`                                                                                                                                                                                     | 132404c72 (2026-09-26)                                                                              | config services only                                                             |
| Medicaid ex parte evaluator page                                                         | `artifacts/portal/src/pages/evaluator/MedicaidExParteRenewalPage.tsx`                                                                                                                                                                                              | a2df1a627 (2026-09-01)                                                                              | services kept                                                                    |
| Applicant preflight check                                                                | `artifacts/jawn-benefits-portal/src/pages/applicant/ApplicantPreflightCheck.tsx`                                                                                                                                                                                   | 567a76fa6 (2026-09-16)                                                                              | none                                                                             |
| Work requirements tracker                                                                | mono `jawn-qc-sidecar/client/src/pages/obbba/WorkRequirementsTracker.tsx`                                                                                                                                                                                          | 12f61811b (2026-05-25)                                                                              | WorkRequirementsPage.tsx                                                         |
| State law tracker, MITA maturity ladder, Justice40 overlay                               | `portal/pages/admin/StateLawTracker.tsx`; `.../MitaMaturityLadder.tsx` (ab0b6d922); `.../analytics/Justice40Overlay.tsx` (7a22a105a, 2026-10-08)                                                                                                                   | as listed                                                                                           | none                                                                             |
| Canvas mockups                                                                           | 66 @f276fe658                                                                                                                                                                                                                                                      | 7e5bf2034 (2026-08-14)                                                                              | 1                                                                                |
| Reference library                                                                        | `_legacy_backup/attached_assets` (180 docs), `attached_assets` benefits PDFs, mono `docs/references/*`                                                                                                                                                             | cac8db6aa (2026-07-22), 0ba699c2b (2026-08-02), 9544f18e1 (2026-09-20); mono 82069bc79 (2026-02-12) | 11 binary docs (9 in RS/, 2 xlsx in AA/)                                         |

## 6. Findings

1. SNAP ABAWD age band.
   - Problem: `IEE/cases/determinations/workRequirement.service.ts:1133` sets `ABAWD_MAX_AGE = 64` and cites P.L. 119-21 §10102.
   - Cause: the committed law (`LB/PLAW-119publ21_1768665007838.pdf` @53fc468e6, Sec. 10102(a)) reads "under 18, or over 65, years of age".
   - Fix: confirm against the GPO text, then change the constant.
   - Next: an SME confirms.
2. ABAWD exemptions.
   - Problem: the default list (lines 160-171, 1078-1091) includes VETERAN, HOMELESS and FOSTER_CARE_YOUTH. Committed §10102(a) lists (A) to (G) and none of the three.
   - Second problem: `PARENT_UNDER_14` is described as "dependent child under 18" (lines 867, 1069-1070). The law says "under 14".
3. Medicaid section number. Lines 1137 and 1189 cite "P.L. 119-21 §4001". The committed law numbers the community engagement section Sec. 71119. The age band 19 to 64 matches the PDF ("attained the age of 19 and is under 65").
4. Mislabeled document. Mono `docs/references/research/PolicyLab_Medicaid_Brief_2017.pdf` (82e9d5cf9) opens with "JULY 2024".
5. Stub-mode adapters. `IEE/integrations/federal/fdshAdapter.service.ts:18-21`, `ievsCrossMatch.adapter.ts` (lines 9-13, `IEVS_LIVE`), `IEE/integrations/employer/employmentVerification.service.ts:76-77` and `IEE/integrations/state/swica/stubs/*.stub.ts` (7 files) return stub data when unconfigured.
6. E&T filed under LIHEAP. `IEE/programs/liheap/etPrograms.service.ts` and `schema/etPrograms.schema.ts` hold SNAP E&T code.
7. Self-described proof of concept. `IEE/engine/policy/zenRuleEngine/zenZ3Comparison.service.ts:11-12`.
8. No text aimed at AI tools was found. The "ignore previous instructions" hits are product prompt-injection tests (`tests/compliance/noaPromptInjection.test.ts`).

## 7. Documents (detail in benefits-docs.csv)

- 343 unique documents were committed across both repos after removing duplicate uploads. The CSV keeps 279 rows that touch benefits.
- 60 were excluded: IRS, VITA, Direct File and TurboTax sources, TaxSlayer and CCH guides, a resume, git-status PDFs and database inventories.
- Federal law: P.L. 119-21 (one PDF, 2 copies).
- Regulations: eCFR extracts in RS/ for 7 CFR 272.1, 272.2, 272.4, 272.6, 273.15, 275.10-12 and 275.23; 45 CFR 98.21 and 205.50; HIPAA safeguards; Medicaid confidentiality.
- Federal guidance: FNS Handbook 310 (Oct 2024), FNS SNAP automation memo (2025-02-24), SNAP Model Notice Toolkit, CMS work reporting summary, MITA and MES sources, OMB M-25-21.
- State and local: Maryland DHS PTIG clarification questions, MD DBM position description, MN MES summary, Lab @ DC forms guide, Illinois, New Jersey and Vermont IES sources.
- Court cases: no case documents were committed. Code cites Goldberg v. Kelly, 397 U.S. 254 (38 places, for example `IEE/integrations/federal/ievsCrossMatch.adapter.ts`) and Atkins v. Parker, 472 U.S. 115 (1).
- Research: CSD, NBER, Urban authors, Code for America, ideas42, Nava, Beeck Center, plus the rules-as-code and Z3 corpus.
- Main keeps the 180 RS/ files and only 2 attached xlsx files.

## 8. Links to QC and tax

- IEE to QC:
  - `lib/domain-contracts/source/caseDataContract.ts` sets `jawn-iee.case-read.1.0.0`. IEE is the only provider; QC pins one version.
  - `lib/domain-contracts/source/qcCapability.ts` defines the QC capability contract.
  - IEE still holds `IEE/quality-control/` (prediction 55 files, snapErrorPrediction.service.ts 2,417 lines) and `IEE/api/routes/qcRiskGate.routes.ts` (pre-determination risk gate, FNS-380/310).
  - Overpayment claims (claimEstablishment.service.ts) and ABAWD verification feed QC error elements.
- IEE to tax:
  - `IEE/api/contracts/vitaBenefitScreening.v1.json` is active. VITA sends consented, minimum-necessary screening data to IEE; tax returns are on its prohibited list.
  - `IEE/api/contracts/vitaReferral.v1.json` has status "draft_for_owner_review".
  - Related code: `IEE/api/routes/taxCrossEnrollment.routes.ts`, `taxpayerBenefitOpportunities.routes.ts`, `IEE/programs/vita/communications/eitcReferral.ts` and POR EitcOpportunitiesWidget.
  - IEE still contains `IEE/programs/vita/` (MeF, 1040, 502, PA-40). Open branch: jawnmono1 `origin/screen-consent-gate-2026-10-20` (de1b5f439) gates `POST /api/cross-enrollment/screen` on taxpayer consent.
- ACA APTC (`IEE/programs/aca/aptcCalculator.service.ts`) links Medicaid/CHIP to 26 U.S.C. 36B.

## Confidence and gaps

- Sizes are blob bytes from `git ls-tree -l`. Line counts come from `git show | wc -l`. Commit counts include all branches.
- Maturity uses file presence, size, stub words and test file names. No test was run.
- Issuers for many docx files and some web captures come from file names only (marked "fn"). The PDFs checked by first page are marked in the CSV.
- Upload dates come from the 13-digit attachment suffix. Document issue dates come from file names or the first page.
- Questions for an SME:
  - Is the ABAWD age band 18 to 64 or 18 to 65 under P.L. 119-21?
  - Should the veteran, homeless and foster youth exemptions stay for any period?
  - Was dropping the outside calculator cross-check intended?
  - Should the 1,330-file test suite be restored from 31885f762?
    =====END=====
