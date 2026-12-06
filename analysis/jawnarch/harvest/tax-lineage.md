<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# JAWN tax code lineage, all versions

The tax code ran through 8 versions in jawnmono1 and jawnarch between 2026-01-21 and 2026-10-27. Current jawnarch main (b75fbe6cf) has the cleanest product boundary. Its tax math and e-file are weaker than older versions in 9 places. All claims cite repo, path, line and commit. Web sources give the date they were read.

## Primary sources read

| Source                                              | Where                                                                                                 | Read       | Used for                                                                                                                             |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Rev. Proc. 2023-34 §.06                             | irs.gov/pub/irs-drop/rp-23-34.pdf                                                                     | 2026-11-04 | TY2024 EITC: max $632/$4,213/$6,960/$7,830; phaseout end, single, 1 child $49,084                                                    |
| Rev. Proc. 2024-40 §.06                             | irs.gov/pub/irs-drop/rp-24-40.pdf                                                                     | 2026-11-04 | TY2025 EITC: max $649/$4,328/$7,152/$8,046; separated spouses filing separately may claim under §32(d)                               |
| Rev. Proc. 2025-32 §.06                             | irs.gov/pub/irs-drop/rp-25-32.pdf                                                                     | 2026-11-04 | TY2026 EITC: max $664/$4,427/$7,316/$8,231                                                                                           |
| rp-24-61.pdf, rp-25-61.pdf                          | irs.gov/pub/irs-drop/                                                                                 | 2026-11-04 | HTTP 404. The repo cites both.                                                                                                       |
| IRS MeF schemas and business rules page             | irs.gov/e-file-providers/modernized-e-file-mef-schemas-and-business-rules (last reviewed 29-May-2026) | 2026-11-04 | Schemas come through the e-Services Secure Object Repository. State returns follow the IRS structure; master schemas are at the FTA. |
| Form 6744 (2026 returns)                            | irs.gov/pub/irs-pdf/f6744.pdf                                                                         | 2026-11-04 | 6744 is the volunteer Test/Retest, a certification tool.                                                                             |
| Form 13614-C (October 2026)                         | irs.gov/pub/irs-pdf/f13614c.pdf                                                                       | 2026-11-04 | 13614-C is the "Intake/Interview and Quality Review Sheet".                                                                          |
| Pub 5166 (Rev. 10-2026)                             | irs.gov/pub/irs-pdf/p5166.pdf                                                                         | 2026-11-04 | Quality reviewers review "within their certification levels".                                                                        |
| P.L. 119-21 (committed copy, blob cee4be69f4)       | jawnmono1 `_legacy_backup/attached_assets/PLAW-119publ21_1768665007838.pdf`                           | 2026-11-04 | §70102: standard deduction $15,750. §70104: CTC $2,200, for tax years after 2024.                                                    |
| Pub 1345 (Rev. 12-2025, committed, blob 94c285dc61) | jawnarch `research/sources/irs-publication-1345-modernized-e-file.pdf`                                | 2026-11-04 | Taxpayer PIN is five digits. No "§4.2.2" and no ERO PIN range found.                                                                 |
| marylandtaxes.gov/individual/ifile/ifile-info.php   | web                                                                                                   | 2026-11-04 | HTTP 404. The repo's XSD cites it.                                                                                                   |

Request note: Form 6744 is certification, so "quality review 6744" in the request does not match. Quality review runs on Form 13614-C plus Pub 5166 rules.

## 1. Version table

Commit counts are commits that touched the path, all branches. Size is files and bytes at the last commit where the path existed.

| V   | Place                                                                           | Repo      | Path                                                                                                                                                                                                                                                   | First                                 | Last                                                           | Commits                                     | Size at ref                                                                    | Status              |
| --- | ------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- | -------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------ | ------------------- |
| V0  | Legacy "Maryland Universal Benefits-Tax Navigator" (2025 code, committed whole) | both      | `_legacy_backup/`                                                                                                                                                                                                                                      | 2026-01-21 (53fc468e6)                | mono 2026-01-30 (1a31dda21); arch 2026-07-22 (cac8db6aa)       | mono 5 / arch 6                             | 96 tax files, 8.2 MB with PDFs (mono 1a31dda21^)                               | deleted             |
| V1  | Monolith services and React client                                              | jawnmono1 | `server/services/`, `client/src/`, `shared/`                                                                                                                                                                                                           | 2026-01-21                            | services 2026-03-10 (2eac5ac1c); client 2026-06-05 (c055e6f5d) | 286 / 3,251                                 | 111 tax files, 1.96 MB (848e8e263, 2026-02-10)                                 | deleted             |
| V1b | Standalone app, first cut                                                       | both      | `vita-efile-app/`                                                                                                                                                                                                                                      | 2026-01-23 (5c9bd23ea, shared commit) | mono 2026-02-12 (82069bc79)                                    | mono 4                                      | 42 files, 897 KB                                                               | deleted in mono     |
| V2  | Domain layout                                                                   | jawnmono1 | `server/domain/*` (benefitsCalculation, caseManagement, externalIntegration, documentIntelligence)                                                                                                                                                     | 2026-03-10                            | 2026-05-28 (7fb7bb22f)                                         | 1,125 (whole dir)                           | 84 tax files, 1.32 MB (2026-04-15); 193 files, 4.99 MB (356ba0b00, 2026-05-27) | moved               |
| V3  | Programs layout                                                                 | jawnmono1 | `programs/vita/`, `api/`, `portal/`, `integrations/state/`                                                                                                                                                                                             | 2026-05-28 (7fb7bb22f)                | programs/vita 2026-06-13; HEAD aafd2a9a1 2026-10-20            | programs/vita 13                            | 246 tax files, 15.97 MB; programs/vita 27 files, 535 KB                        | live, inactive repo |
| V4  | Restore plus app second cut                                                     | jawnarch  | `programs/vita/`, `api/`, `portal/`, `vita-efile-app/`                                                                                                                                                                                                 | 2026-07-16 (73ebbae59)                | 2026-08-19 (31885f762)                                         | 17 / 270 / 277 / 10                         | programs/vita 32 files, 572 KB; vita-efile-app 95 files, 806 KB                | deleted             |
| V5  | First artifact layout                                                           | jawnarch  | `artifacts/vita-efile/`, `artifacts/api-server/`, `artifacts/portal/`, `.migration-backup/`                                                                                                                                                            | 2026-08-19                            | 2026-09-03 (f6f6cd335)                                         | 9 / 53 / 17                                 | vita-efile 97 files, 670 KB                                                    | deleted             |
| V6  | Renamed artifacts                                                               | jawnarch  | `artifacts/jawn-vita-efile/`, `artifacts/jawn-benefits-api/`                                                                                                                                                                                           | 2026-09-03                            | 2026-09-17 (3621e03d8)                                         | 30 / 146                                    | jawn-vita-efile 107 files, 745 KB                                              | deleted             |
| V7  | Current                                                                         | jawnarch  | `artifacts/jawn-vita-efile-diy/` (live); `artifacts/jawn-iee/source/programs/vita/` (dormant); `artifacts/jawn-benefits-portal/source/pages/vita/`                                                                                                     | 2026-09-17                            | main 2026-10-10 (DIY); branches 2026-10-23                     | DIY 46 on main, 61 all branches; IEE vita 8 | DIY 211 files, 1.38 MB, 188 .ts/.tsx; IEE vita 33 files, 593 KB                | live                |
| V7t | Transient copy                                                                  | jawnarch  | `source/programs/vita/`, `source/api/`                                                                                                                                                                                                                 | 2026-09-24 (97bb358a4)                | 2026-09-24 (71faa2af9)                                         | 2                                           | 31 files, 577 KB                                                               | deleted             |
| B   | Unmerged branches                                                               | jawnarch  | `origin/ty2025-tax-tables-2026-10-23` (7 commits, 33 tax files), `security-high-fixes-2026-10-23` (3, 23), `sec001-public-tax-gemini-allowlist-2026-10-20` (3, 4), `sentry-error-reporting-2026-10-23` (2, 8), `consent-stage-guard-2026-10-20` (2, 3) | 2026-10-20                            | 2026-10-23                                                     | 17                                          |                                                                                | open                |
| B   | Unmerged branch                                                                 | jawnmono1 | `origin/screen-consent-gate-2026-10-20` (de1b5f439)                                                                                                                                                                                                    | 2026-10-20                            | 2026-10-20                                                     | 1                                           | consent gate on cross-enrollment screen                                        | open                |
| A   | Archived                                                                        | og2       | README.md, capability-manifest.json                                                                                                                                                                                                                    | 2026-04-29 (584310c)                  | same                                                           | 1                                           | no tax code; manifest lists jawnmono1 V2 paths                                 | archive             |
| A   | Archived                                                                        | ogqc1     | none                                                                                                                                                                                                                                                   | 2026-04-28 (a34c03c)                  | same                                                           | 1                                           | no tax code                                                                    | archive             |

Tax-touching commits per month in jawnmono1: Jan 55, Feb 119, Mar 64, Apr 55, May 376, Jun 67. In jawnarch: Jan 10, Jul 59, Aug 40, Sep 122, Oct 29.

The jawnarch restore commit 73ebbae59 (2026-07-16) names source commits 79f3c81490, 861c9524b6 and 962fac997b. None of these exist in either repo.

## 2. Lineage of the core files

- Tax rules engine:
  1. `_legacy_backup/server/services/vitaTaxRulesEngine.ts` (41 KB)
  2. mono `server/services/vitaTaxRulesEngine.ts` (2026-01-22 to 02-17)
  3. `server/services/vitaTaxRulesEngine.service.ts` (to 03-10)
  4. `server/domain/caseManagement/vitaTaxRulesEngine.service.ts` (to 05-28)
  5. `programs/vita/vitaTaxRulesEngine.service.ts`
  6. arch `artifacts/jawn-iee/source/programs/vita/vitaTaxRulesEngine.service.ts` (68 KB, dormant)
  7. DIY `server/tax/authority/programs/maryland/income-tax/current/tax-rules-engine.ts` (52 KB)
- E-file: `eFileQueueService.ts` (legacy, 37 KB) became IEE `eFileQueue.service.ts` (97 KB) and DIY `server/filing/eFileQueueService.ts` (43 KB). The MeF SOAP client first appears in mono `server/domain/externalIntegration/mefTransmission.service.ts`. It continues as IEE `modernizedEFileTransmission.service.ts`. DIY replaced it with a plain HTTP POST client (`server/filing/mefTransmission.service.ts`).
- Maryland 502: in every version since legacy (`form502Generator`, `form502XmlGenerator`).
- PA-40: added in mono 7b1db5029 (2026-06-02, Task #7904). It reached IEE but is not in DIY.
- Philadelphia wage tax: added in mono 9ceb3b4c1 (2026-06-02, `programs/vita/phillyWageTaxSubmission.service.ts`). It reached `artifacts/jawn-benefits-api` and was then removed from IEE in the slice "A-zero-reference-philly-wage-tax-removal" (`governance/jawn-iee-tax-vita-ownership-manifest.json`).
- The IEE-to-DIY transfer is unfinished. The ownership manifest lists 95 records: 24 ported and removed, 63 left behind. Its six transfer tables all read `pending_verified_transfer` (`governance/jawn-vita-tax-runtime-transfer-retirement-plan.json`).

## 3. Capability summary

Full detail is in tax-capabilities.csv. Maturity scale: 0 absent, 1 docs or stub, 2 prototype with defects against authority, 3 working and tested with known defects, 4 near production, 5 in production. No capability reaches 4. Nothing has an IRS acknowledgement, EFIN or ATS pass on record (`governance/jawn-iee-tax-vita-ownership-manifest.json`, `externalAuthorizationStatus`).

| Capability                            | Best version                                                 | Main maturity               |
| ------------------------------------- | ------------------------------------------------------------ | --------------------------- |
| Intake 13614-C                        | V0/V1 (13614-C PDF generator, 272 KB intake page)            | 2                           |
| W-2/1099 extraction                   | V1/V3/IEE Gemini extractor                                   | DIY 1 (manual only)         |
| Federal calc                          | Branch ty2025 (TY2020 to 2025, tested against Pub 596 table) | 2                           |
| State calc                            | V3/IEE (MD 502, PA-40, Philly)                               | 2 (MD only in DIY)          |
| EITC                                  | Branch ty2025                                                | 1 to 2 (wrong math on main) |
| CTC/ACTC                              | Branch ty2025                                                | 2                           |
| AOTC/LLC                              | IEE, DIY                                                     | 2 (unverified)              |
| CDCC 2441, Saver's 8880, PTC 8962     | none                                                         | 0                           |
| Benefits-tax interaction              | V7 referral contract                                         | 3                           |
| VITA site workflow, QR, certification | V7 DIY                                                       | 3                           |
| MeF e-file and acknowledgements       | IEE SOAP client                                              | 1 to 2                      |
| ATS testing                           | none (endpoint toggle only)                                  | 0                           |
| State e-file                          | V3/IEE                                                       | 1                           |
| Signature 8879                        | IEE `form8879.service.ts`                                    | DIY 2                       |
| Payments and refunds                  | Branch ty2025 (lines 35b to 35d)                             | 1                           |
| Preparer and site management          | V7 DIY                                                       | 3                           |
| Z3 rules-as-code in tax               | V3/IEE (z3-solver wired)                                     | DIY 1 (strings only)        |
| Letters and PDF forms                 | V0/V1 (13614-C, 1040, 502)                                   | 2                           |
| 7216 consent                          | branch consent-stage-guard                                   | 2                           |
| Security (1075, 4557, 4299, 1345)     | V7 DIY plus branches                                         | 3                           |
| Taxpayer self-prep (DIY sense)        | V0 FSA flow                                                  | 1                           |

## 4. Defects on current main, checked against primary sources

Each defect gives its location, what the source says, and the fix status.

1. TY2025 is refused in DIY.
   - Location: `artifacts/jawn-vita-efile-diy/server/tax/authority/programs/federal/income-tax/tax-year-config.ts:2,518`. The map holds keys 2024 down to 2020. `publication.ts:16` names the revision "2024-2026" but checks the same map (`publication.ts:41-47`).
   - Fix: commit db844979f on the ty2025 branch.
2. The EITC phaseout is wrong.
   - Location: `tax-rules-engine.ts:675-705`. Phase-in uses "limit/2". The plateau and the whole phaseout get the maximum credit. Filing status and tax year are ignored. Maxima are $4,224/$6,988/$7,863 and limits are $48,525/$55,325.
   - Source: Rev. Proc. 2023-34 gives $4,213/$6,960/$7,830 and $49,084/$55,768/$59,899.
   - The engine does not read `tax-year-config.ts`. That file holds the correct 2024 maxima at :388-401 but a wrong phaseout start ($12,060 at :397; law $22,720). Two sources disagree.
   - Fix: commit db96f51e7 on the ty2025 branch.
3. TY2025 and TY2026 values are wrong and cite missing documents.
   - Location: `tax_eitc.yaml:8,13` cites rp-24-61 (404) and holds $8,050 (law $8,046). `tax_ctc.yaml:13` holds $2,000 (law $2,200 under P.L. 119-21 §70104). `artifacts/jawn-iee/source/shared/config/eitcfederaltables.ts:92` holds 8050. Lines :111, :121 and :131 hold 668/4449/7352; Rev. Proc. 2025-32 gives 664/4427/7316.
   - IEE `taxYearConfig.service.ts:336` sets the 2025 standard deduction to $15,000 (law $15,750, §70102). Line :384 sets the 2025 CTC to $2,000.
4. The ACTC is not computed from earned income.
   - Location: `tax-rules-engine.ts:712-745`. Refundable credit is $1,700 times the number of children. The earned-income formula is absent in DIY and IEE.
5. The married-filing-separately EITC rule is stale in one file.
   - Location: IEE `programs/vita/tax/taxCalculations2026.ts:15` says MFS filers are "categorically ineligible".
   - Source: Rev. Procs. 2024-40 and 2025-32 allow separated spouses under §32(d).
   - IEE `vitaTaxRulesEngine.service.ts:812-850` does apply the exception. The two IEE files disagree.
6. The Pennsylvania EITC is contradictory.
   - Location: `eitcfederaltables.ts:19` says PA 10% for TY2025. `formPA40Generator.service.ts:16` says "PA has no enacted state EITC".
   - Not checked against PA law.
7. The quality reviewer rule is too strict.
   - Location: `certification-rules.ts:42` (TAX_VITA_002) requires Advanced certification for every quality reviewer.
   - Source: Pub 5166 Rev. 10-2026 limits reviewers to returns "within their certification levels". It has no blanket Advanced rule.
8. MeF transmission does not match the IRS protocol.
   - DIY `mefTransmission.service.ts:84-88` POSTs raw XML with Content-Type application/xml.
   - DIY line :77 builds submission IDs as `SUB-<ms>-<nanoid>`.
   - DIY line :119 marks any HTTP 200 with no reject code as accepted (fix: commit 93e72ea2c on security-high-fixes).
   - DIY reads `jawn_vita_efile_diy_mef_endpoint` (:51). `README.md:242` and `compliance/FTI_DATA_FLOW_AND_RETENTION_REVIEW.md` name `VITA_MEF_ENDPOINT`.
   - IEE `modernizedEFileSessionPool.service.ts:111` sends an empty SOAP header: no X.509 or WS-Security, and no zip attachment code was found.
   - IEE `modernizedEFileTransmission.service.ts:72` hardcodes ATS and production URLs. These are not verified against Pub 4164; the copy at `research/sources/S3-publication-4164-rev-12-2025-.md` is a 2,368-byte summary.
9. The schema version is invalid.
   - Location: DIY `form1040XmlGenerator.ts:91` sets `returnVersion: '2024v1.0'`. Commit e858b6eb4 on the ty2025 branch says IRS marks "<year>v1.0" "not valid for production" and moves to 2025v5.3 and 2024v5.3.
10. Refund direct deposit is a placeholder.
    - Location: DIY `form1040XmlGenerator.ts:503-504` and IEE `form1040XmlGenerator.service.ts:643-644` write routing `000000000` and account `0000000000`. The element names are not MeF names. MeF uses RoutingTransitNum, BankAccountTypeCd and DepositorAccountNum (commit e858b6eb4).
11. The ERO PIN range is unsupported.
    - Location: IEE `form8879.service.ts:10` restricts the ERO PIN to 10,000 to 99,999 and cites "Pub 1345 §4.2.2".
    - The committed Pub 1345 Rev. 12-2025 has no §4.2.2 and no such range. It states only that the taxpayer PIN is five digits.
12. State XSD claims do not match the IRS page.
    - Location: `integrations/state/schema/xsd/md-ifile-502.xsd` (blob 125d0842af) says the Maryland schema comes from an "iFile Developer Programme". Its cited URL returns 404.
    - The IRS MeF page says state returns follow the IRS structure, with master schemas at the FTA. All three XSDs (efile-return-2024, md-ifile-502, pa-efile-pa40) are written by JAWN. Their own headers say so.
13. Data labels may be wrong (opinion).
    - DIY `compliance/FTI_DATA_FLOW_AND_RETENTION_REVIEW.md` labels taxpayer-entered return data as FTI. Under Pub 1075, FTI usually means return information received from the IRS. Data a preparer collects falls under IRC 7216.
    - An SME should confirm which rule set governs.
14. The fix for a past MFJ defect is present.
    - `attached_assets/JAWN_VITA_EFile_Live_Defect_2026-09-13-1_1789428140771.md` (1a897bb4e) reports that married couples filing jointly were taxed on single brackets.
    - Current DIY `tax-rules-engine.ts:621-656` picks brackets by filing status.

## 5. What older versions had that current main lacks

| Feature                                                                                                 | Last version with it          | Evidence                                                                                                                                    | Main state                                                 |
| ------------------------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Form 13614-C PDF generator (679 lines, jsPDF, question gates modeled on GetYourRefund `f13614c_pdf.rb`) | mono 2026-01-22 to 2026-02-19 | `server/services/form13614cPdfGenerator.ts` (ad698cced to 4b280c55d); `_legacy_backup/server/services/form13614cPdfGenerator.ts` (24,269 B) | absent                                                     |
| Full intake interview (272 KB)                                                                          | V0/V1                         | `_legacy_backup/client/src/pages/VitaIntake.tsx`                                                                                            | DIY 8 KB `source/pages/VitaIntake.tsx`                     |
| TaxSlayer data-entry mirror and comparison                                                              | mono to 2026-02-11            | `client/src/components/TaxSlayerDataEntry.tsx` (41 KB), `TaxSlayerComparison.tsx`                                                           | absent                                                     |
| Facilitated Self Assistance (FSA) landing and 4 resource texts                                          | V0 to now in portal           | `_legacy_backup/client/src/pages/public/FsaLanding.tsx`; `artifacts/jawn-benefits-portal/source/pages/public/FsaLanding.tsx`                | portal only, not in DIY                                    |
| AI document extraction (W-2, 1099-MISC, 1099-NEC, 1095-A)                                               | IEE (dormant), mono           | `artifacts/jawn-iee/source/engine/neural/taxDocumentExtraction.service.ts` (505 lines)                                                      | DIY manual only (`taxDocumentExtraction.ts:4`)             |
| PA-40 and Philadelphia wage tax returns                                                                 | mono V3; IEE has PA-40 only   | `programs/vita/formPA40*.ts`, `phillyWageTaxSubmission.service.ts` (mono 9ceb3b4c1)                                                         | absent from DIY                                            |
| MeF SOAP Login, SubmitReturn and GetAcknowledgements, session pool (max 3 per ETIN), circuit breaker    | IEE dormant                   | `modernizedEFileTransmission.service.ts`, `modernizedEFileSessionPool.service.ts`                                                           | DIY plain POST                                             |
| Form 8879 two-party ceremony with ERO PIN                                                               | IEE dormant                   | `form8879.service.ts`, `form8879.routes.ts`                                                                                                 | DIY typed-name HMAC only                                   |
| TY2025 and TY2026 tables (with defects)                                                                 | IEE                           | `taxYearConfig.service.ts` (2020 to 2025), `tax/taxCalculations2026.ts`                                                                     | DIY 2020 to 2024                                           |
| TAXSIM and outside calculator cross-check                                                               | mono 2026-05-21               | `server/_dormant/taxsim/service/main.py`, `docs/audit/TAXSIM_INTEGRATION.md`                                                                | removed; dashboard page remains in portal                  |
| EITC and CTC rule generators                                                                            | mono 2026-02-22 to 02-26      | `server/services/rulesGenerator/eitcRules.ts`, `ctcRules.ts`                                                                                | absent                                                     |
| Z3 certification rules executed                                                                         | mono 2026-05-19 to 05-28      | `server/db/seeds/seedVitaCertZ3Rules.ts`, `tests/engine/z3StateEitcIntegration.test.ts`                                                     | DIY strings only, no z3-solver dependency                  |
| Working VITA chat, counselor assistant, EITC atlas, e-file dashboard                                    | portal (34 KB VitaChat)       | `artifacts/jawn-benefits-portal/source/pages/vita/*`                                                                                        | DIY stubs (`source/pages/VitaChat.tsx`, 435 B, and others) |
| IRS consent review UI and consent seeds                                                                 | V0                            | `_legacy_backup/client/src/components/IRSConsentReview.tsx`, `server/seeds/irsConsentForm.ts`                                               | DIY consent page has no 7216 statement text                |
| Multi-State and 1040/502 test suites                                                                    | mono to 2026-05-22            | `tests/services/multiStateTax.test.ts`, `form1040Calculations.test.ts`, `marylandForm502Calculations.test.ts`                               | absent                                                     |

## 6. Product shape

DIY means "do it yourself", but the DIY app is a staff-assisted VITA product. `README.md:47` limits `POST /api/returns` to staff roles. A taxpayer can only view their own return, consent and sign. The plan `docs/architecture-plans/vita-diy-standalone.md` (161233cbd to 31885f762, step 6) left open "whether DIY filing is a separate application or a mode".

The research set covers IRS Direct File, vita-min and FileYourStateTaxes (`research/sources/*`). No self-prep interview exists in any version. The FSA flow in V0 is the only one.

## 7. Instruction-shaped text found

- jawnarch `attached_assets/Pasted--SYSTEM-INSTRUCTION-BUILD-PDF-OUTPUT-ENGINE-VITA-HYBRID_1769044448091.txt` (added bbe71c38d, 2026-01-22). It opens "# SYSTEM INSTRUCTION" and says "Concept stolen from vita-min". This is the owner's build prompt for a coding assistant. It was read as data and not followed.
- License risk: the vita-min license was not checked. The committed TaxSlayer guide (blob bcc9b18eac) carries "© 2024 TaxSlayer, LLC".

## Confidence and gaps

- Restore source commits 79f3c81490, 861c9524b6 and 962fac997b are missing. The July 2026 jawnarch content cannot be traced to a parent commit.
- Not verified against primary sources:
  - MeF endpoint URLs and the SOAP and WS-Security requirements in Pub 4164
  - Maryland and PA e-file paths
  - Philadelphia wage tax rates
  - PA EITC status
  - AOTC and LLC math
  - Maryland county rates
  - OBBBA senior deduction handling (§70103: $6,000; no code found)
- Not checked: whether the portal VITA screens call any live endpoint.
- Questions for SMEs:
  - Who holds the EFIN and ETIN?
  - Is an ATS pass planned for TY2025?
  - Does the agency treat preparer-collected data as FTI?
  - Should DIY include taxpayer self-prep or FSA?
  - Should PA-40, Philadelphia and 8879 move from IEE to DIY?
