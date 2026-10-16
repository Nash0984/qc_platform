# Grand synthesis v2: one map of everything read, with a read-status column on every source and capability (2026-10-07)

Redone after the staged full read (notes in scope/synthesis/01–04). It is a merge of what has been read, not of everything that exists. "Works" = code read says it does what it claims; almost nothing has been run except where stated.

**Read-status legend** (used in every table below)
- **F** = I read it in full, to the last line, this pass or in an earlier ledgered pass.
- **S** = read in part or sampled; the gap is named.
- **T** = tabulated or counted by script only; contents not read line by line.
- **L** = known only through my own earlier review or digest; the underlying source was not re-opened.
- **N** = not read.

## 1. Source register (what exists, and what I have actually read)

| Source | Size / count | Read | Where the notes are |
|---|---|---|---|
| qc-extraction/BUSINESS_RULES.md (161 cards) | 316 KB | **F** (108 cards one by one; 53 tree cards: 11 in full, 42 summarised by script) | synthesis/01 |
| Seven support QC files named by the cards (qcPredictionBase, fnsElementLookup, qcOutcomeLabeler, qcModelConfig, snapQcFeatureVector, medicaidPermElements, qcRegressionTrees.routes) | 58 KB | **F** (duplicate copies not diffed) | synthesis/03b |
| upload-review ledgers (9 review_*.md) | ~1,070 lines | **F**, but they are my reviews; **L** for the source files behind them | synthesis/02 |
| upload-review READ_LEDGER, census, axioms_all.csv, h310 parts 1-4 | — | **F** (earlier pass; h310 is the Oct 2021 edition) | upload-review/ |
| DATA_OBJECTS.md (74 interfaces) | — | **F** | synthesis/03 |
| route-analysis: BUSINESS_RULES_ROUTES (RULE-162-185), ROUTE_INVENTORY, SECURITY_FINDINGS (SEC-01-09), route-inventory.csv (160 endpoints) | — | **F** | synthesis/03 |
| capability-coverage-matrix.md (337 skills; connector table) | — | **F** (classification was by script plus judgment, not line-by-line of all 337) | synthesis/03, 04 |
| fns310: CODE_VS_HANDBOOK, FNS310_WORKFLOW | — | **F** | synthesis/03 |
| app-concept/state_coverage_matrix.csv, verification-evidence.json, tenant-core/apply_migrations.py | — | **F** | synthesis/03 |
| INGEST_INDEX_21-42.md | — | **F** (the index only) | synthesis/03 |
| **Ingest batches 21-42 themselves (~3,000 files)** | ~3,000 | **T** (extracted mechanically, **never judged**) | gap |
| Drive digests (5: 2025 docs, fns310 workflow, sidecar code, ML/reporting code, sidecar core) | — | **F** | synthesis/03 |
| software-model/SOFTWARE_MODEL.md | 808 lines | **F** | synthesis/03 |
| software-model.json, .mermaid, build_model.py | — | **N** | gap |
| qc-extraction/rule-index.csv | 161 rows | **T** (counts by category, priority, confidence, needs_sme) | synthesis/03 |
| content-manifest.json | 569 entries, 35.2 MB | **T**; 410 entries have no ingest output | synthesis/03 |
| Rules & Methods workbook | ~285 sheets (288 TSV extracts) | **S**: ~25 QC sheets read; Desk Aid, Admin Burden, Z3 axioms, Ontology, schemas, OpenAPI and ~260 others **N** | scope/RULES_METHODS_AND_REPLIT_FINDINGS.md |
| 21 PDFs | 21 | **N** (the Handbook 310 PDF is read; the 21 are separate) | gap |
| Structural-review HTML | 1 | **N** | gap |
| jawn_iee core | 1,742 files | **S**: 540 seen by name | model M01 |
| jawn_qc | 240 files | **S**: 69 seen | model M03 |
| Eligibility engine (policy / z3 / hybrid / neural) | 261 / 58 / 40 / 8 | **S**: 4 / 13 / 2 / 1 seen; solver service, hybrid gateway, governed rule files **N** | model M02 |
| Portal / mobile / policy-reference / shared libs | 1,179 / 41 / 75 / 8 packages | **S**: 21 / 0 / 0 / 0 seen | model M05-M09 |
| Document services (completeness, reprocessing, training, intelligent store) | — | **N** (documentVision/extraction.ts **F**, read from Replit) | gap |
| Replit repo (read-only) | — | **S**: listings plus ~7 files | scope/replit-reads |
| Not supplied at all | qcWeightCalibration.service, qcEvaluator, jawnApiCaseContract, shared/qcRegressionTrees data, SQL migrations (incl. qc_error_elements seed) | **N** (not in the uploads) | open items |
| Files you sent, unpacked | 903 (745 unique, 83.7 MB) | see rows above | upload-review/READ_LEDGER |

Never run: all JAWN code except tests executed against fake stores (route handlers, calculators with an empty parameter DB, 212 decision-tree leaves).
So the QC slice is the best covered. The engine, hybrid gateway, Z3 solver service, governed rule files and the 1,100+ unread portal files are blind spots, and the ~3,000 ingest-batch files are extracted but unjudged.

## 2. System map and dependencies (read status in brackets)
- **M01 jawn_iee** [S]: cases, determinations, notices, hearings, compliance, reporting; hosts QC. Depends on M02, M09.
- **M02 engine** [S]: calculator (15 programs), Z3 adapter, rule extraction, policy assistant, embeddings, governed rule sets, neural/document vision.
- **M03 jawn_qc** [S]: prediction service with a second copy inside M01; reads M01 tables through stubs, so not truly standalone.
- **M12 compliance/reporting slice** [L]: FNS-380 element spec and XML, terminology authority, encryption/crypto-shredding, retention/legal hold, TDRS writer.
- **M13 frontend registry** [L]: 134 UI files, 184 endpoints, 77 internal modules missing.
- **M11 tenant-core** (built here) [F]: RLS, per-tenant audit chain, purpose/consent gates, two-person controls; 23 tests pass; not applied to any DB.
- **qc-platform** (built here) [F]: Fastify + PGlite, real auth, hash-chained audit, Handbook workflow, React UI; the product being sold.

Flow that matters: eligibility data, then adapter, sampling, case review (FNS-380), supervisor clearance, SNAP-QCS file, regional findings, informal resolution or arbitration, CAP, cost-share exposure. Risk/ML/drift/fairness feed prioritisation and CAP evidence.

## 3. Capability matrix (one row per capability). Read = how well the JAWN side of the row was read
Legend for "Platform": W = works, P = partial, A = absent.

### A. QC review workflow
| Capability | In JAWN | Platform | Take | Read |
|---|---|---|---|---|
| Review creation, FFY, review number, audit row | works (qcReview.routes) | W | have it | F |
| Handbook steps 211-217 with stage gates | absent (statuses only) | W | platform ahead | F |
| FNS-380 computation sheet, variance, Comparison I | partial (std deduction + 20% only, hard-coded TFP, demo fallback) | W (benefit tables are placeholders) | platform; verify tables | F |
| Comparison II / FNS-245 negative review | absent | A | build from Ch.13 | F (Handbook) |
| Second-party review, supervisor clearance (items 23/24), SoD, step-up | partial (sign-off route unguarded, no audit write) | W | platform | F |
| Save review | stub (does not persist) | W | — | F |
| NSTR classification queue | partial (read-only list) | partly | build; §330-338 verified | F |
| Case-file document management (Memo 09-02 order) | absent | A | build | F |
| Reviewer scheduling/workload | partial | P | build | S |

### B. Sampling and timeliness
| Monthly sample draw | partial (qcSupervisor status/authorize; FNS_MIN_SAMPLE_SIZE=60 conflicts with 275.11) | A | build to 275.11; need state sampling plan, FNS-311 | S |
| 115-day clock; day-late cost to arbitration window | RULE-129 uses **30 days** (wrong); caperApt uses 115 | W | platform + arbitration-window math | F |
| Agency-side stratified weekly blind review ("APT") | partial (real sampling code, in-memory, weights not true inverse-probability) | A | adopt as supplemental internal review; rename (APT collides with Application Processing Timeliness) | L |

### C. Findings, codes, federal forms
| FNS-380 element table | works as reference data; riskWeight hand-set and uncited | W | keep codes, drop weights | F |
| Proposed elements 214/362/540/542 | fnsElementLookup header cites a "May 18, 2026" notice as if final; **they are proposals only** (FR 2026-09935) | — | model as proposed, feature-flagged | F |
| E01-E22 taxonomy vs federal codes | two taxonomies in one file; bridge picks only the highest-weight element | n/a | crosswalk only | F |
| FNS-380-1 export | code works, layout unverified; real transmission is SNAP-QCS variable-length text, not JAWN XML | P | need real layout | F |
| FNS-388/810/811 | names not found in primary sources | A | confirm what states file | F |
| CAPER/APT aggregates | stub (zeros) | A | rebuild | F |

### D. Disputes
| Informal resolution, regional letters, arbitration, 20-day clock | absent (reference table only) | config-level gate, no logic | BUILD from Ch.14 (verified) | F |

### E. Corrective action
| CAP lifecycle, triggers (275.16/17), auto-flag | partial (no state machine; actor from body; closed can reopen; $10,000/case sanction unverified) | P | state machine, reminders, 275.17 updates | F |

### F. Prediction / ML
| Per-program prediction (13 programs) | hand-weighted composites, transparent, logged. Shared base fails to `unavailable` (good); silent 0.05 default weight; "confidence" is `0.52+0.4x` composite | P | adopt architecture; label unvalidated | F |
| 53 state decision trees (212 leaves, 195,935 cases) | executed, 212/212 leaves match; mixed units; provenance unknown; missing input takes "otherwise" branch | A | baseline to beat only, after provenance check | F |
| Weight calibration | RULE-143 learns only from confirmed-error rows (circular). `retrainModel` is cleaner (error rate per element) but: reads a key (`elements`) the base never saves, writes keys nothing reads, is not tenant-scoped, and has no approval gate | A | rebuild with error AND non-error cases, tenant scope, approval gate | F |
| Threshold calibration (qcModelConfig) | "precision 1.00" comes from 20 synthetic cases per program | A | do not adopt as evidence | F |
| Outcome labelling | nightly join to per_review_queue; `medium` band always scores 0.0 | A | label from federal QC finding, not a state PER flag | F |
| Pre-determination scorer, churn LR, ACI | partial / works | A | adopt churn and ACI | L |
| Forecasting | works (seasonal factors hard-coded) | A | adopt, fit from data | L |
| Drift (PSI etc.) | works (3,072 lines) | A | adopt | L |
| Fairness | **stub in practice**: reads field names nothing writes (DATA_OBJECTS confirms); Maryland county FIPS data inside | A | adopt design, rebuild data path, strip state names | F |
| "Unavailable never low" | works in predictiveAnalytics and qcPredictionBase | partly | make it a platform rule | F |

### G. Formal verification
| Z3 verification of determinations | partial (adapter + SMT-LIB; solver service not supplied) | A | prove coverage first | S |
| Document-path "Z3 proof" | stub: no solver run, fake trace, caller can forge SAT | A | do not adopt | L |
| LLM rule extraction | stub: auto-clears human review | A | only with human approval gate | L |

### H. Documents and vision
| Classification + field extraction (documentVision/extraction.ts) | works (read in Replit) | A | adopt; remove model self-certification, hard-coded ABAWD, MD/UT map | F |
| Completeness, reprocessing, training, intelligent store | not read | A | read | N |

### I. Notices, language, burden, aids
| Notice vault and templates (33 public, 64 LEP) | partial (version/ack bugs; due-process deadlines hard-coded; invented form numbers) | A | adopt after fixes and legal review; `translation_status` must be truthful | L |
| Plain-language scoring | works (Replit read) | A | adopt for household-facing text | F |
| Admin-burden metrics, equity | works (seed code defective) | A | adopt | F |
| Desk aid with QC error trends | partial (fake Z3 label, tenant gaps) | A | adopt "top error elements this month" | L |
| Intake copilot | works | A | later | F |

### J. Eligibility engine and policy data
| 15-program calculator | partial (12 of 14 answer "ineligible" on a missing parameter) | n/a | not QC core | L |
| State SNAP values (56-row seed; 46 states' axioms) | 8 of 15 checked states wrong | parameter packs | verify per state per year | L |
| snapQcFeatureVector constants | FY2024 standard deduction 193, shelter 649, max allotments, FPL table: stale for FY2026 | — | load from governed, dated parameters | F |
| Authority/parameters layer | works as concept; fail-open paths | P | adopt effective-dating | L |

### K. Cost share and policy exposure
| H.R.1 §10105 cost share | boundaries wrong at 8% and 10% | A | rebuild to statute: <6 = 0, 6-7.99 = 5%, 8-9.99 = 10%, ≥10 = 15% | F |
| PQA, EBT dormancy, AORD freeze | partial (citations unverified) | A | keep PQA; hold others | L |

### L. Platform, security, audit
| Tenancy / RLS | JAWN has global-pool bypass, null-tenant fail-open, IDOR; two more tenant bugs found in qcModelConfig/retrainModel | W | tenant-core patterns | F |
| Audit | HMAC over 5 fields, no chain | W hash chain | add override-log idea | L |
| Auth | static keys, no SoD | W (SAML untested) | platform | F |
| Retention, legal hold, TDRS | partial (sources not re-verified) | A | later | L |

### M. Integration / delivery
| Adapters, sidecar and embedded | doc-level (ADR-012) | open intake API; no real IES adapter | need IES spec | L |
| SNAP-QCS upload | local only | P | need real layout and connection | F |
| Integrations (skills, plugins, connectors) | see synthesis/04 | — | 8 questions open | F |
| Hosting / FedRAMP | absent | A | deferred | — |

## 4. Duplicates and forks (reconcile before porting)
1. jawn_qc vs jawn_iee/quality-control (76 files): two copies; forks return low risk on failure.
2. Three sampling implementations: qcSupervisor (60 min), caperApt (stratified weekly), pqa/apt/sample; none matches 275.11.
3. Two element taxonomies across riskScorer, caperApt, fnsElementLookup and the workbook "QC Risk Coefficients" (311 = shelter there; wages in the Handbook).
4. Two reviewer queues: PQA (per_review_queue), BAR (barReviews/review_samples), qcSupervisor routes.
5. Two staleness tables in the verdict engine; two "APT" meanings; .tm fork copies of 19 files; 17 rule files duplicated; 241 duplicate groups in the content manifest.
6. Two QC "supervisor" notions: JAWN's queue role vs the restored QC supervisor in the platform.

## 5. Contradictions to settle
- Alert tiers 3/5/5+ vs 5.5/6.0/7.5; cost-share tiers 5/10/15 vs 15/20/25; Murkowski ≥13.33% exempt vs delay above 13.34%; ABAWD ceiling 54 vs 64; tolerance $56/$57/$58 (FY2025 $57, FY2026 $58 verified; Handbook edition supplied is FY2022 $48); PA/VA PER figures; "no incumbents" vs Gainwell/Maximus/Elastic; Z3 headline vs standalone deterministic evaluator.
- Resolved by the Handbook: NSTR cite §§330-338 is correct (F-03 reversed); informal resolution does not pause the 20-day clock; arbitration is one tier; a day late reduces the window.
- Current Handbook is the Oct 2025 edition through PM 26-04 (Change 2) plus PM 26-06; the supplied PDF is Oct 2021. Every Handbook-derived rule is labelled with its edition until the current edition is in hand.

## 6. New findings from the staged read (all code-verified)
1. `retrainModel` cannot learn: wrong key read, empty weights upserted, success reported (stub-class finding).
2. Retraining output and prediction input use different stores (`ml_models` vs `programRules`); the loop is dead.
3. `retrainModel` and `upsertProgramConfig` are not tenant-safe.
4. `calibratedAt` is always null (key never queried).
5. Threshold "calibration" is on synthetic cases.
6. Nightly accuracy scores every `medium` as wrong.
7. fnsElementLookup cites proposals as final; riskWeight and the multiplier are unsourced.
8. Maryland data in the fairness constants and the state-config comments.
9. Worker error rate is a person-level feature (RULE-132); needs governance review before any use.

## 7. Novelty lens
Keep, with conditions: internal pre-issuance queue (PQA); supplemental blind review; element-level explainable risk; machine-checkable proof plus human sign-off; SHA-256 override log folded into the chain; fairness/drift monitoring; rolling-rate early warning; probability-of-band exposure view; plain-language scoring on letters; burden/equity metrics; desk-aid error trends. Conditions: never feed the official sample; labelled supplemental/unvalidated until calibrated; humans decide every finding (gates HG-1..6 enforce this). New angle worth building: an arbitration/informal-resolution deadline engine with Handbook-derived test cases and automatic evidence-packet assembly (§1421 list).

## 8. Build backlog (ordered)
1. Sampling to 275.11 minimums + 115-day clock integration + NSTR queue.
2. Dispute workflow (Ch.14): regional letter intake, informal resolution, arbitration request, 20-day clock, evidence packet, decision record.
3. CAP state machine + 275.16/275.17 triggers and semiannual updates; rolling early warning.
4. Comparison II / FNS-245 (Ch.13); case-file document management (Memo 09-02).
5. Cost-share exposure view to H.R.1 §10105.
6. Reporting: FNS-380-1 real layout, SNAP-QCS transmittal, accuracy report with real metrics.
7. ML layer rebuilt: prediction base, calibration on error and non-error cases, outcome write-back from federal findings, drift, fairness (new data path), forecasting; fail-closed.
8. Document vision with human verification and evidence-by-element filing.
9. Notices and plain-language scoring; truthful translation status.
10. Desk aid, burden/equity dashboards; adapters and real IES integration.
Verification debt through all: every constant and citation to a primary source (current Appendix A, FNS-311, FNS-380-1 layout, FNS-810/811 names, 273.10 multipliers, 42 CFR 431.206 / 7 CFR 272.4 cites).

## 9. Read-status gaps still open (what would close them)
| Gap | Closing action |
|---|---|
| Ingest batches 21-42 (~3,000 files), 410 manifest entries with no ingest output | Judge them by group; needs your OK to use extraction agents (or I do it inline in stages) |
| ~260 Rules & Methods sheets | Read in stages; Desk Aid, Admin Burden, Z3 axioms, Ontology first |
| 21 PDFs, structural-review HTML | Read locally (no third-party parser) |
| Engine, solver service, hybrid gateway, governed rules; document services | Read inline or via code-modernization agents (your permission) |
| software-model.json / .mermaid / build_model.py | Low value (SOFTWARE_MODEL.md is the rendering); read if you want |
| Files never supplied (qcWeightCalibration, qcEvaluator, jawnApiCaseContract, qcRegressionTrees data, migrations) | You send them, or we treat the dependent claims as unverified |

## 10. Open items needing you
Q-89, Q-92, Q-86, Q-87/88, Q-73; JAWN seed-corpus import plan; Auth0 tenant; FNS-311 sampling; FNS-380-1 layout and edit checks; Ch.12 §1240 transmission; labelled QC outcomes; a state sampling plan; an IES extract/spec; post-2022 memos and the current Handbook edition; whether to start building sampling + 115-day clock + dispute workflow; keep or rename "APT"; Drive role language in F6; plus the eight integration questions in synthesis/04.
