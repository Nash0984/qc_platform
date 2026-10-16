# Rules & Methods workbook (QC sheets) and Replit read-only look — 2026-10-07

Coverage: ~25 of ~285 sheets read (all QC-related ones except Desk Aid, Admin Burden, Z3 axioms, Ontology). Replit: file listings of `jawnarch` plus two files read (capability manifest, cap.routes.ts). No prompts, edits or publishes were made. Nothing here is verified against a primary source unless marked.

## Workbook: what is useful
- **FNS element code lists (sheets "PRE-M FNS-310/380 Elements")**: the 380 list (Age 110 … Wages 311 … Shelter 363 … Arithmetic 520 … Missing Reports 540) looks like the real QC element structure and is a good seed for `error_elements`. Must be checked against Handbook 310 before use.
- **Risk weights per element** (380 sheet, 8–25): hand-set, no source. Do not ship as "FNS risk weights".
- **Compliance rules, SoD conflicts, BAR reviews, CAP rows**: demo/seed data, not policy.
- **Improper payment national rates**: FY2025 10.62% ($10.1B), FY2024 10.93% match what I verified earlier. FY2020–23 and other-program rows unchecked.
- **Prediction services**: 10+ programme models share one harness with hand-set "research prior" weights and thresholds (EITC 0.48 … WIC 0.62). The workbook itself says these are seeded defaults.

## Workbook: problems found
1. **Element-code collision.** "QC Risk Coefficients" labels element 311 "Shelter deduction" and 300/305/310 as deductions, using the 310-sheet codes; in the 380 sheet 311 = Wages and Salaries and 363 = Shelter. Two incompatible code systems are mixed. The cross-reference note claiming "FNS-310 is a household-composition taxonomy" is wrong as far as I know: Handbook 310 is the QC handbook and FNS-380 is the case review schedule. Unverified; needs Handbook 310 check.
2. **Unsourced share claims.** Coefficients cite "FNS QC Annual Report FY2025 Table A1" (earned income 23%, shelter 18%, unearned 16%, household 12%, resources 7%, std deduction 6%) and use 0.1093 as the state error basis — that is the FY2024 rate, not FY2025 (10.62%). Treat the shares as unverified.
3. **State rates conflict inside the workbook.** "SNAP Error Rates FY2023 ALT" (AK 16.4%) disagrees for all 53 jurisdictions with "Improper Payment State Rates" (AK 60.37%). The workbook flags this. Neither is verified here; the FNS FY2023 table is the primary source.
4. **SoD citation.** "7 CFR 275.11(b)" is cited for eligibility workers not reviewing their own cases — unverified. "7 CFR 275.15" is cited as the QC review authority in BAR rows — unverified.
5. **CAP seed data.** Responsible office is an FNS Regional Office and the "CAP" is a nationwide FNS plan — the state/federal roles are muddled (the state files the CAP). Status words differ from the Replit code.
6. **Thresholds sheet.** SNAP deductions and resource limits are consistent with figures I know, but the SSI FBR is $943 (workbook flags it as wrong), the TANF maximums are invented for three states, and the sheet includes Maryland rows (never customer-visible).
7. **Regression trees.** Per-state CART summaries (FY2017–2023) — source and training data not stated; the MD tree has 7 nodes. Treat as unvalidated.

## Replit (`jawnarch`, read-only)
- Monorepo with 9 artifacts: iee, quality-control, portal, mobile, canvas, policy-reference, architecture-review, vita-efile(-diy).
- `artifacts/jawn-quality-control` is an **API-key, multi-tenant prediction service** (predict, drift, fairness, cross-check, statutory reports, CAP, model governance), not the case-review/sampling workflow. Its manifest declares 16 model identities and a parity-fixture contract (`qc-contract-smoke-v1`).
- The case-review and supervisor files I asked you for earlier (qcSupervisor routes, qcReview, fns310 services) are **not** in this artifact's `routes/` or `services/`; they are likely in `jawn-iee`. Not yet searched.
- `cap.routes.ts` findings: (a) `PATCH /:id/status` accepts any status in the list from any other (draft→closed, closed→draft) — no state machine; (b) `submittedBy`, `updatedBy`, `closedBy` are taken from the request body, not the authenticated principal; (c) no separation of duties or step-up on approve/close; (d) `/export/fns` returns XML + HMAC — the "FNS format" is unverified (same as F-08); (e) tenancy and scopes are handled well (tenant from verified key, hard delete limited to drafts).

## Not done
~260 workbook sheets (Z3 axioms, Ontology, Desk Aid, Admin Burden, schemas, OpenAPI, security config); the 21 PDFs; the structural-review HTML; the rest of the Replit repo.

---
# Update 2 — Handbook 310 (Change 1, 2-3-22) read as primary source, and jawn-iee QC routes

## Handbook 310 facts now VERIFIED (page/section in the uploaded PDF)
- **§190** 100% of sampled cases disposed and findings reported to SNAP-QCS within **115 days of end of the sample month**; each day late removes a day from the state's arbitration window (§1423). Dispositions: Completed / Not Completed / Not Subject to Review. A case must not be reported Not Completed solely because the state could not process it in time.
- **§181–182** Active cases: FNS-380 and FNS-380-1 (variances coded in Section 2); negative cases: FNS-245.
- **§330–338 Cases Not Subject to Review** (oversampling, listed in error, disaster, pending hearing, IPV, all members died, moved out of state, unable to interview). **This reverses finding F-03**: JAWN's "§§ 330-338" reference for NSTR is correct against this edition.
- **Ch. 14 dispute workflow (use as the spec):**
  - Regional findings letter goes to the state; state may request **informal resolution** (not negotiation). Informal resolution ends at the earlier of arbitration request or the 20-day deadline; it does NOT pause the 20-day clock. A revised regional finding starts a **new 20-day** window.
  - **Arbitration**: within **20 calendar days** of receipt of the findings letter; day 1 = day after receipt; weekend/holiday rolls to next workday; email requests only; PII password-protected; "SBU" in subject; copy to regional office; documentation list in §1421; extra material allowed inside the 20 days. One tier; arbitrator's decision final; arbitrator may not ignore computation-sheet math errors. Arbitrator must not be a QC reviewer or supervise reviewers.
  - Subject to arbitration: disagree findings; disagreement on disposition (incl. incomplete / not subject to review); policy application that changes the finding. NOT subject: established policy, procedural coding that doesn't change findings, **timeliness coding** (informal resolution only); "agree" cases (can be reopened through informal resolution, which makes the region issue a new disagree letter and restarts the 20 days).
  - Worked example in the Handbook (sample month April, disposition due Aug 3, disposed Aug 5, finding received Oct 6 → deadline Oct 24, not Oct 26) is a ready-made test case.
- **Appendix A** QC tolerance threshold: FY2014 baseline adjusted yearly by the Thrifty Food Plan; FY2022 = $48, FY2021 = $39, FY2020 = $37. Cases ≤ threshold are excluded from the official error rate; **ineligible cases are always included**; all errors must still be reported to the state's corrective-action office. Make the threshold a dated parameter. (The "$58 for FY26" seen in the USDR playbook is not in this edition — verify against the current Appendix.)
- **Element codes (Ch. 10–11): 311 = Wages and Salaries, 312 = Self-Employment, 331 RSDI, 333 SSI, 363 Shelter Deduction, 364 SUA, 365 Medical, 321 Earned-Income Deduction, 361 Standard Deduction, 110 Age.** The workbook's "QC Risk Coefficients" sheet (311 = shelter; 120/130 income) does **not** match the Handbook. Use the Handbook codes; the FNS-380 sheet matches them.

## jawn-iee routes read
- `qcReview.routes.ts`: good tenancy/audit/HITL-log patterns; no sampling, 115-day clock, federal re-review or dispute; `reviewerId` client-supplied on update; default sample month hard-coded `01/2026`; SVES/SOLQI status endpoint returns fixed "operational".
- `assertHumanReviewer.ts`: keep (rejects sentinel reviewers).
- `supervisorReview.routes.ts`: unverified-determination queue (prevention side). Defaults jurisdiction to `['MD']`; remove.
- `qcCap.routes.ts`: tenant from trusted context (good); `$10,000/case` sanction asserted in a comment (unverified, F-09); threshold check is a rolling 6-month error rate (F-05); `PUT /:id/status` cannot set `closed` but can move a **closed** CAP back to draft/approved (no state machine); export is "FNS-compatible XML + HMAC" (unverified, F-08); withdraw open to qc_reviewer.

---
# Update 3 — where QC pieces actually live in jawn_iee (searched by path, content and your assessment doc)

| Need | Where found | State |
|---|---|---|
| Monthly sample / authorize | `qcSupervisor.routes.ts` (`sampling-authorize`, `FNS_MIN_SAMPLE_SIZE=60`), `CaseAccuracySampling.tsx` (portal) | Exists; constants conflict with 7 CFR 275.11 (F-01/F-02/F-04) |
| Agency-side stratified sampling ("APT") | `documents/extraction/caperAptReporting.service.ts` (1,466 lines): stratified random, weekly blind review, `reviewPeriodDays: 115` | Exists. Your own assessment (ae7ee5dd) says its PER estimator "is not the federal formula", stratum weights wrong, `(1=1)` tenancy hole, E-code numbering disagrees with the element spec. Header cites 275.21 as "CAPER data" (275.21 is the review timeframe rule) and "FNS-388" (unverified). Element map (e.g. citizenship 160-162, work reg 170-172) disagrees with Handbook 310 (130; 160-166; 170 SSN). **"APT" has two meanings** (Application Processing Timeliness vs Active Participating Cases) — settle before porting |
| Case review, calc sheet, SVES/SOLQI | `qcReview.routes.ts`, `qcCaseReview.service.ts`, `qcCalcSheetPdf.service.ts` | Exists, good tenancy; no 115-day clock |
| FNS-380 / 380-1 / 245 data | `fns310Elements.service.ts`, `fns380XmlService.ts`, `fnsErrorReports.routes.ts` (CRUD, bulk import, upload, XML download/submit) | Exists. Assessment: fix NaN→0.00, cross-tenant call, hard-coded QC_ACTIVE; schema unverified against primary source |
| Arbitration | `fns310Elements.service.ts` `getArbitrationProcesses/ByCode` over `fns310Arbitration` | **Reference-table lookup only; no request/deadline/state workflow found yet** |
| Informal resolution / federal finding letters / 20-day clock | not found in files read | Still to locate |
| CAP | `qcCap.routes.ts`, `correctiveActionPlan.service.ts`, sweeps | Exists (see Update 2) |
| Cost share | `documents/output/hr1CostShare.ts` | Bands 5/10/15 right; boundaries wrong (8% and 10% placed in the lower tier; statute: 8–9.99 → 10%, ≥10 → 15%); "Murkowski ≥13.33% fully exempt in FY2028" and Alaska 19.33/21.33/23.33 shifts are not what I verified (delay up to two years above 13.34%; no Alaska shift found) — F-10/F-11 stand |
| Rate/PER dashboards | `PerDashboard.tsx`, `QcOperationsDashboard.tsx` (`/api/per/dashboard`, `/api/qc/cap/metrics`, `/api/apt-reporting/summary`) | Exists; `per_configurations` weights sum to 1.35 per your assessment |

Not yet read: `pqa.routes.ts` (79 KB), `pqaAuditor.service.ts`, `pqaAnalytics`, `bar.routes.ts`, `supervisorBar.routes.ts`, `qcPer.schema.ts` (table definitions), `perDashboard.service`.

---
# Update 4 — pqa.routes / qcPer.schema read; novelty lens applied (2026-10-07)

## What the code shows
- `pqa.routes.ts` `/apt/sample`, `/qc/blind-review`, `/qc/complete-review`, `/qc/sample-stats`, `/qc/finding` are thin wrappers over `aptReviewService` (caperAptReporting) and `supervisorQCWorkflowService`. Route defects: `@apiDoc` says `auth: none`; `reviewerId` comes from the body (not the principal); audit `userId` falls back to `'system'`; the wrong zod schemas are reused (`/apt/sample` is validated with `PERAuditReopenSchema`, `/qc/blind-review` with `PERAuditBatchSchema`); `supervisor/*` default jurisdiction `['MD']`.
- `qcPer.schema.ts`: `fns310Arbitration` and `fns310Sampling` are **reference/knowledge tables** (process steps, requirements as jsonb), not case workflow. There is **no table for regional finding letters, informal-resolution requests, arbitration requests, or a 20-day clock**. `reviewSamples` is a BAR/stratification stats table. `perPermSamples` has sample month, review status, finding type, error amount (closest thing to an official-sample row, but no 115-day clock, no disposition code, no NSTR reason). `aptReports` is **Application Processing Timeliness** (expedited/regular on-time counts), so "APT" collides with the sampling meaning in caperAptReporting.
- Conclusion: the federal-side dispute workflow is genuinely absent from jawn_iee. Build it from Handbook 310 Ch. 14 (verified in Update 2). The state is the party that requests informal resolution and arbitration, so it belongs in a state-side platform.

## Novelty lens: does it meet the same regulatory standard, and what does it add?
Rule applied: no precedent in law or market is needed. A feature is acceptable if it does not break a verified requirement (7 CFR 275.11/.21, Handbook 310 §190, Ch.14, App. A, 275.16/.17) and adds capability. Each carries the conditions to stay inside the standard.

| Feature | Meets the standard if... | Adds | Verdict |
|---|---|---|---|
| Agency-side pre-issuance queue (PQA) with correction deadlines | Kept apart from the official QC sample (QC independence); deadlines are dated, configurable parameters, not asserted as statute; `counts_as_qc_error` uses the dated App. A tolerance and always counts ineligible cases | Catches errors before they enter the sample; deadline tracking | KEEP, label as internal |
| Weekly blind-review sample (stratified, 115-day window) | Labeled a supplemental internal accuracy review, never the official sample or federal estimate; renamed to avoid the "APT" clash; estimator labeled "not the federal formula" until validated | Continuous accuracy signal between monthly samples | KEEP with changes |
| Risk-score explainability (element-level drivers) | Never used to choose the official sample; weights shown as unvalidated until calibrated on real FNS-380 data | Reviewer targeting; CAP root-cause evidence | KEEP, calibrate first |
| Z3 proof / unverified-determination queue | Proof trace stored and re-checkable; human reviewer asserted via `assertHumanReviewer` pattern | Machine-checkable determinations plus human sign-off | KEEP, verify it really computes |
| HITL override log (SHA-256) | Chain into the platform's hash-chained audit; reviewer taken from the principal | Tamper-evident record of overrides | KEEP |
| Fairness / drift / churn monitoring | Metrics defined and documented; no claim of legal compliance | Early warning; equity evidence | KEEP |
| Rolling 6-month rate auto-flag CAP | Presented as an early-warning signal, not the 275.16 trigger (annual rates) | Earlier CAP start | KEEP, relabel |
| Probability-of-band cost-share exposure | Band boundaries match statute (8–9.99 → 10%, ≥10 → 15%); base-year election modeled; "Murkowski/Alaska" constants removed unless verified | Forward-looking exposure view | KEEP, fix boundaries |
| EBT dormancy scan; AORD freeze | Citations verified before use (AORD cite to Ch.5 / 275.11(a) unverified) | Program-integrity extras | HOLD pending citation check; not QC core |
| Federal finding / informal resolution / arbitration clock | n/a (absent) | Handbook worked example (Aug 3 / Oct 6 → Oct 24) is a ready test | BUILD NEW from Ch. 14 |
