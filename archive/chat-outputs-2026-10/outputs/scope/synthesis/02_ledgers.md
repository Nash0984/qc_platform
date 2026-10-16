# Stage 2 notes: upload-review ledgers (read in full, 2026-10-07)

Read status: review_services_ml (317 lines), review_authority (210), review_routes (144), review_seeds (111), review_snapfiles (83), review_axioms (69), review_engine (62), review_dbinventory (39), review_data_docs (35) = **all read to the last line.** These are *my earlier reviews of the source files*, so this stage is a re-read of my own record, not of the source. Source files behind them remain as listed in GRAND_SYNTHESIS (M01 540/1742 etc.).

## What the ledgers establish (functional, not security)

### Real, reusable logic (adopt, with fixes)
| Area | Evidence | Adopt as |
|---|---|---|
| Model promotion gate (`modelPromotion.gates.ts`) | pure, fail-closed: accuracy >= min, reviewer != trainer, reason, fairness evidence, drift green | Model governance gate; harden (hold-out accuracy only, role check, fairness within strata, real thresholds) |
| Churn retraining flow (`churnRetraining.service`) | 800-epoch LR with L2, hold-out AUC/F1, auto-reject floors, staged approval, history | Pattern for supervised retraining with staged human approval; fix hold-out ordering, add tenant/subgroup evaluation |
| Rules-as-Code publisher (`referenceReconciliation.publishApprovedRulesAsCode`) | maker-checker, snapshot digest, replay evidence shape, dependency check, one txn with FOR UPDATE, idempotent | Governed rule publication; add SoD, solver replay, cycle/date checks |
| `rulesAsCodeCanonical.validation`, `jurisdictionWaiverUsability`, `wicParameters.loader` | fail-closed predicates, as-of aware loaders | Parameter/waiver usability gates |
| Drift math (PSI 10 bins, sigma), forecasting math, Wilson/z-test | real statistics | Monitoring library |
| `predictiveAnalytics` "unavailable never low" | tested | Adopt everywhere |
| CAP sweeps (`capAutoFlagSweep`, `capOverdueSweep`) | 6% flag, 14-day approaching/overdue alerts, idempotency marker, audit waitForPersistence | CAP automation (6% is a state-level payment error rate trigger per 7 CFR 275.16 — verify definition) |
| `correctiveActionPlan.service` | CAP lifecycle, FNS XML export w/ HMAC | CAP model, but rebuild: no state machine, error rate mis-modelled |
| `qcStatisticalReport` / `qcReportSerializer` | FNS-810/811-style report generation, exact-cent arithmetic | Reporting skeleton; rebuild formulas (dollar-based, regression) |
| `plainLanguageCompliance`, `jargonTerms`, dictionary seed (~92 terms), user-test templates, header analysis | FK grade, jargon, passive voice, simplifyText | Notice-quality engine; add meaning-preservation check |
| `adminBurden*` seeds/service | components, doc requirements, uncertainty factors, initiatives | Burden module (seed code defective, concept sound) |
| `documentRequirementTemplates` (~55) | plain-language doc requirement templates | Verification checklist content (verify claims) |
| `noticeVault`, `submissionNextSteps`, notice template seeds (SNAP 7 EN, 10 ES, 32 LEP in ht/ko/vi/zh, PHL 4, ACA transfer) | notice template system with languages | Notice engine; templates need legal review, invented form numbers removed, translation status truthful |
| `citationRegistry`, `roleProgramAccess`, `terminologyAuthority` (per compliance assessment) | citation resolver, role/program matrix | Reference services |
| Hash-chained `audit_logs` schema concept (sequence_number, previous_hash, entry_hash) | present in jawn_iee DB | Already have equivalent in qc-platform; make SHA-256 |
| `hitl_review_queue`, `hitl_override_logs` schema | human review + override ledger | Align with our HITL |
| `fns310Elements` (57 nature codes, 54 element lists), `fnsElementLookup` | reference data | Reference tables after checking against Handbook |
| `tdrs` fixed-width writer (compliance assessment) | fixed-width federal-reporting writer | Pattern for FNS-380-1 transmission when layout supplied |
| Policy variable registry (`seedPolicyVariables`, 292 keys / 56 sets, metadata only) | naming scheme `<program>_<noun>_<suffix>` | Variable naming for our rule engine |
| `snapIntelligence` routes (hr1-intervention, error-profile, intervention-plan) | public cost-share what-if | Cost-share simulator; tier boundaries wrong in source (use §10105 as verified) |
| `snapErrorRates.ts` | 265 rows FY2020-24 by state | **Data not trustworthy**: FY2024 casesReviewed look fabricated; replace with FNS published tables |
| `programImproperPayments`/`snapNationalHistory` | static PER tables | Conflicting (FY2023 9.84 vs 11.68); use FNS only |

### Stubs / fabricated / false assurance (do not adopt)
healthCheck compliance posture (hard-coded true), databaseBackup (assumed PITR), adaCompliance runAutomatedAudit (fabricated 100%), kpiTracking ROI, policyAssistant query mode, riskScorer variance (hard-coded false), triggerSmsNudge (sends nothing), churnTracking proxy PER metrics, thesisEvaluation (synthetic 100%), proactiveProfiling outreach counters, ruleExtraction confidence (0.85/0.40 constants) and auto-cleared review flag, seedAdminBurden engineered 40% reduction, `modelIdentityRegistry` digests not recomputed.

### Data model facts
- prediction_history unique key (entity_id, prediction_type) without tenant: use (tenant_id, entity_id, prediction_type, as_of) in ours.
- Policy parameters: `program_parameters` with effective_date/expires_at, provenance fields (authority_id, source_url, digest, quote, reviewed/approved) — copy this schema shape; seeds assert "approved" without evidence, so mark `unverified` by default.
- RAC publisher states: draft → approved_pending_reconciliation → approved; plus review decision.
- DB inventory: 15 databases, 1,168 tables, 19,119 columns, 1,028 rows in 68 tables (seed/fixture only). Data are test-like; owner says no live clients. Nothing here is production data.

### Content that conflicts with law (must not be copied)
- SNAP hearing request window seeded as 10 days (should be 90 days, 7 CFR 273.15(g); 10 days is the continuation-of-benefits window).
- FY2026 SNAP maximum allotment shown as FY2025 values; FPL vintage mixed; Medicaid MAGI arithmetic off.
- H.R.1 tier boundaries in `snapIntelligence`: file uses <6/6/8/10 wrongly; statute per our verified table is <6 =0, 6–7.99 =5, 8–9.99 =10, >=10 =15.
- 115-day clock replaced by "30 days" in queue (RULE-129).
- Resource limits $2,750/$4,250 stale ($3,000/$4,500).
- BBCE percentages disagree across 5 sources (seed, axioms, profiles, tier2, engine seed). Need a single governed state-options table with source per cell.
- Unsupported cites and invented form numbers in notices (DHS/FIA 361-367 etc.).
- Medicaid work requirement axioms cite `§ 4001`/"Jan 2027 bulletin" (not verified).

### Platform-level conclusions for qc-platform
1. Our existing differences (hash chain, real auth, tenant keys) are correct directions; port nothing at the code level without re-implementation.
2. Seeds: `unverified` badge by default; every parameter cell needs source + as-of; no "approved" literal.
3. Notice engine: templates with `translation_status` truthfully `machine_draft | human_reviewed(reviewer, date)`; never ship pending placeholder text.
4. State options (BBCE, resource limits, SUA, hearing windows) one table, versioned, with FNS State Options Report as source (to fetch).
5. Evidence of ~190 unauthenticated or weakly gated routes in JAWN is not our problem to port, but the *routes list* tells the full surface area of an IEE a QC system must read from: applications (public), documents, notices, hearings, work requirements, EBT theft claims, e-file/VITA, outreach, navigator, call center. Treat as inbound integration surface list.
