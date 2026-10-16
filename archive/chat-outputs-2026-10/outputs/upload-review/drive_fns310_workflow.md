# Drive digest: FNS Handbook 310 review workflow and predictive/ML definitions

Scope: Google Drive documents listed in the task. Method: quote and cite, no inference. No secrets recorded (the example API key in QC_SIDECAR_INTEGRATION_GUIDE is deliberately omitted).

## 1. Bottom line

**No stage-by-stage Handbook 310 reviewer procedure is defined in any of the Drive documents.** What exists:

1. A **software review workflow** (JAWN application): SNAP_QC_GUIDE section 9 (five-step review lifecycle with API calls) and section 12 (supervisor override); PROGRAM_QC_GUIDE section 10 (PER Case Lifecycle statuses) and section 7 (cascade review workflow).
2. **Table names with one-line chapter labels** in qc-per-reconnaissance-2026.md: fns_310_negative_reviews ("Ch. 12 negative case review protocols"), fns_310_field_procedures ("Ch. 5-8 field investigation procedures"), fns_310_arbitration ("Ch. 14 federal/state arbitration process"), fns_310_sampling ("Ch. 3-4 sampling methodology"). These are labels only; no procedure text accompanies them.
3. INDEX.md describes the fns310Elements.service CRUD (negative reviews, field procedures, arbitration, sampling) and fns380XmlService, again as code surface, not procedure.
4. qc-intelligence and qc-finalization-blast-radius cover the federal framework, FY2024 PER data, scoring layers, gaps, and tasks (#9031-#9038).

## 2. Where each workflow element is (or is not) documented

| Element requested | Status | Source |
|---|---|---|
| Case selection/sampling | Partial. Section 2 of SNAP_QC_GUIDE: monthly random state sample. Table fns_310_sampling "Ch. 3-4 sampling methodology"; "fns310Sampling table has NSTR classification and substitution rules" (mention only). Negative and active universes; B3 dual-universe sampling gap listed in the reconnaissance report. APT here = Active Participating Cases (sampling service). | SNAP_QC_GUIDE s2; qc-per-reconnaissance-2026.md |
| Field review stages | Not documented beyond label "Ch. 5-8 field investigation procedures" | reconnaissance report |
| Roles | State reviewer, federal validation, supervisor (override), caseworker (risk score >= 60 triggers review in the sidecar) | SNAP_QC_GUIDE s2, s12; QC_SIDECAR_INTEGRATION_GUIDE |
| State review | Software lifecycle only: PER statuses Identified, Assigned, In Review, Finding Recorded, Supervisor Review, Closed, Reopened | PROGRAM_QC_GUIDE s10 |
| Federal re-review | One line: federal validation with reconciliation on disagreement. No procedure. | SNAP_QC_GUIDE s2 |
| Arbitration | Table label only: "Ch. 14 federal/state arbitration process" | reconnaissance report |
| Deadlines | 115-day APT disposition window and 45-day PERM window as constants; CAP triggers at PER >= 6% (7 CFR 275.16); sanction text "$10,000/case" at CAPER >= 6.0% as written in SNAP_QC_GUIDE s3 | SNAP_QC_GUIDE s3-s4; key constants table in reconnaissance report |
| NSTR | One mention only (see sampling row). No definition or procedure. | reconnaissance report |
| Forms | FNS-380-1 XML (fns380XmlService), FNS-388, FNS-810/811 (SNAP_QC_GUIDE s14); CAP XML export (PROGRAM_QC_GUIDE s9) | as cited |
| Error findings | Element coding (SNAP_QC_GUIDE s5-7), AA ("Accuracy Analysis") category map, numeric elements 110-230 vs E01-E22 JAWN codes; $58 variance threshold, COMP I/II; VITA V01-V05 (PROGRAM_QC_GUIDE s14) | as cited |
| Disposition | PER lifecycle Closed/Reopened; CAP triggers and XML export (PROGRAM_QC_GUIDE s9); CAP FSM and 48-element map (COMPLIANCE_CROSSWALK) | as cited |

## 3. Legal anchors named in the documents

7 CFR 275: s275.11 (review and sampling), s275.12 (federal review), s275.16 (CAP at PER >= 6%), s275.17 (CAPER), s275.21, s275.22 (audit trail). Also OBBBA (P.L. 119-21) and OMB M-24-10 (rights-impacting AI). These are cited as references; the documents do not reproduce the regulatory text.

## 4. Software review lifecycle (the closest thing to a workflow)

- SNAP_QC_GUIDE s9: five-step review lifecycle with API calls (JAWN app).
- SNAP_QC_GUIDE s12: supervisor override.
- PROGRAM_QC_GUIDE s10: Identified -> Assigned -> In Review -> Finding Recorded -> Supervisor Review -> Closed -> Reopened.
- PROGRAM_QC_GUIDE s7: cascade review workflow; s8 multi-program prediction dispatch.
- QC_SIDECAR_INTEGRATION_GUIDE: submit/results API; SAT/UNSAT/UNKNOWN; risk score >= 60 routes to caseworker review; batch <= 1,000.

These describe how the software tracks a review, not how a reviewer performs a Handbook 310 review.

## 5. Predictive analytics / ML definitions

- Three scoring layers in qc-intelligence, which instructs "do NOT describe this as 'ML'".
- LAM (Layered Adjustment Model): a static regression tree (Giannella CART), SNAP_QC_GUIDE s8.
- Z3 SMT proof traces with auditHash; axiom inventory in rules-as-code-manifest.pdf; SAT/UNSAT/UNKNOWN outputs.
- PTIG, renamed qcRiskGate, with HITL (human in the loop).
- Prediction lifecycle and calibration: qc-finalization-blast-radius.
- Predictive design: qc-intelligence. The BAN report (Procedural Integrity Sentinel / Benefits Access Navigator) contains no FNS 310 workflow and proposes an ML pattern model.
- PROGRAM_QC_GUIDE s8: multi-program prediction dispatch.

## 6. Conflicts and stale items (flag, do not resolve)

- Taxonomy collision: E01-E22 JAWN codes vs numeric elements 110-230.
- AA and OBB expansions differ across documents.
- PTIG renamed qcRiskGate.
- "311" meaning inconsistent.
- APT has two meanings: Application Processing Timeliness vs Active Participating Cases.
- Stale gap statuses: the reconnaissance report lists an XML serializer gap while INDEX.md documents fns380XmlService.
- qc-per-reconnaissance-2026.md exists in two versions: 42715 bytes (ids 1e0JOQW9qjdAIzv4m8MhQYuSCK-2iTAFC, 1yAIjS7VcRYXQuepwTrp9dgvJ_kGZWu8d; unresolved merge markers, 40 tables) and 38674 bytes (ids 1ciT3Jr3BTyeXV6j5raADZL3tjKQnBK3-, 1mrY41VEBgMWGqfcPteTxvD93Obw3qyoJ; 35 tables).
- SNAP_QC_GUIDE copies 10-wJOIoSJpo8pctt3oc5ROJ99TyCj-wW (md) and 1Pwwtkvaf8Wj4FHLaFtuw7AKaQy3HTavEGiTYrbVdSWY (Google Doc form) are identical in content.
- qc-page-catalog is archived (January 2026), 14 QC pages.
- The search term "qc-per-reconnaissance-report" matched no title; the file is qc-per-reconnaissance-2026.md (4 copies).

## 7. Source index (Drive IDs)

SNAP_QC_GUIDE 10-wJOIoSJpo8pctt3oc5ROJ99TyCj-wW / 1Pwwtkvaf8Wj4FHLaFtuw7AKaQy3HTavEGiTYrbVdSWY; PROGRAM_QC_GUIDE 1wF9C33mL5IpNHFSbezBx1gGrZVwV4qKfMvM2ASHx9jY; QC_SIDECAR_INTEGRATION_GUIDE 1RfH_jmoQLBhQHlITEBuQWcOCANhEhZNImkQGqsjbbjU; qc-page-catalog 1X5zcXajg2i82wbIu2PzGQuFO2uKNsmTM; qc-intelligence 1NGKnuN3Es98WlSk78s1hSAzc19verwKI; qc-finalization-blast-radius 1vO03hg4LYdnT5fgyM0jYztHR1dbU8TWd; qc-product-map-20260831 1o6VHfQ1rV0n1RcvpJsDdKYkINuYvDEGN; COMPLIANCE_CROSSWALK 1zuQX5Yk5HtkwnWZoKuxKT0C9LXb-IUww; INDEX.md 1aVV-6zcp5-p_ovXaJHOZ6Fx8qIT_pow6wd6xZxHlqgs; rules-as-code-manifest.pdf 1zgMO2fcjhROPtisREfckIDyt0rZpiGlO; BAN report 1UWQavqQ_zi3IZJwcVcKiWVmPjLxYaqeCTNuTBvAHM_Q.

## 8. Not documented anywhere in these files

Field investigation steps, state review procedure, federal re-review procedure, arbitration procedure, NSTR classification and substitution rules, reviewer deadlines other than those in section 2, and the Handbook 310 chapter text itself.
