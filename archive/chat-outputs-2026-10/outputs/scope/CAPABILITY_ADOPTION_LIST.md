# Capability adoption list — what JAWN code already does, and what the QC platform should take (2026-10-07)
Basis: files read in full or in part from your uploads and from jawnarch (read-only). "Works" means the code, as read, does what it says; I have not run any of it. Nothing here is verified against a primary source unless marked. Lens: adopt if it meets the same regulatory standard and adds value, even with no precedent.

## Current state of the QC platform (verified in /home/claude/qc-platform/src)
Has: real auth, hash-chained audit, FNS-380 calc, case review, findings, hand-weighted risk screen (self-labeled "untrained, not validated"), SNAP-QCS export, rules engine.
Lacks: document vision, trained/calibrated ML, drift, fairness, forecasting, plain-language, admin burden, intake copilot, desk aid, sampling/115-day clock, dispute workflow, CAP state machine, cost share.

## 1. Document vision / machine vision
| Item | Finding | Adopt |
|---|---|---|
| `documentVision/extraction.ts` (Replit) | REAL. Sends the image/PDF to a vision model with a long prompt (14 categories, quality score, handwriting, per-category fields), parses JSON, validates with a zod schema, falls back to a "placeholder" result on any failure, sets `verificationReady` only if confidence ≥ 0.7 and quality ≥ 50. Derives rules-engine inputs and ABAWD hours. | ADOPT the pipeline. Fix: (a) `satisfiesIdentity/Residence/ABAWD` are OR-ed with the model's own claim, so the model can self-certify; remove, a human must verify; (b) `isABAWD: true` hard-coded; (c) pay-frequency multipliers 4.33 / 2.17 unverified (check against 7 CFR 273.10); (d) MD/UT program map; (e) provider must be configurable (no vendor placeholder). |
| `DocumentVisionAdapter.ts` (upload) | NOT vision and not Z3. It checks only that a field exists with confidence ≥ 0.5; it writes `(assert ...)` text but never solves it, yet returns `passed` and a "z3ProofTrace". A function reporting a proof it never computed. | DO NOT ADOPT as is. Rebuild with a real solver or rename to "presence check". |
| documentVerdictEngine, documentProofValidation, documentCompleteness, documentClassification, documentReprocessing, documentTypeTraining (uploads, 200–1,150 lines) | Not yet read in full | READ next |
| taxDocumentExtraction, intelligentDocumentStore | Not yet read | READ next |
QC use: verify income/shelter documents against what the worker coded; flag illegible or low-confidence evidence; FNS-380 documentation evidence.

## 2. Machine learning / predictive analytics for payment error reduction
| Item | Finding | Adopt |
|---|---|---|
| `qcPredictionBase` + 13 program models (`snapErrorPrediction` 2,417 lines, etc.) | Real, transparent design: weighted element probabilities → composite → band; compound-signal amplifier; predicted error amount; top predictors; FNS element attribution with citation; every prediction logged to `prediction_history`; returns "unavailable/unknown" instead of guessing on failure. Weights are research priors, not trained. `confidence = 0.52 + 0.4*composite` is a formula, not a measured confidence. Predicted dollars come from fixed buckets. | ADOPT architecture. Label priors as unvalidated; replace confidence with calibrated values; drop bucket dollars until fitted. |
| `qcWeightCalibration` | Real: Bayesian blend `(n·empirical + 50·prior)/(n+50)`, minimum 30 labeled cases, renormalized, nightly. | ADOPT. This is the loop that makes weights trained on your own QC outcomes. |
| `churnPrediction` (logistic regression, loads DB-trained weights when ≥100 labeled outcomes, zod-validated params, burden attribution) | Real | ADOPT |
| `administrativeChurnIndex` | Real; explains why a household churns (Herd & Moynihan burden costs); cites studies I have not verified | ADOPT after citation check |
| `forecasting` (exponential smoothing + linear trend + seasonal factors; caseload, error rate, backlog, with bands) | Real; seasonal factors hard-coded | ADOPT; fit seasonality from data |
| `driftDetection` (3,072 lines: accuracy drift, outcome starvation, feature drift with 2σ/3σ rules, PSI 0.1/0.2, alerts) | Real and strong | ADOPT |
| `fairnessAnalysis` (demographic parity, equalized odds, disparate-impact ratio, z-tests, per-program strata) | Real | ADOPT; aggregates only, supervisor+ access |
| `predictiveAnalytics.service` | Real; "unavailable never shown as low risk" rule | ADOPT this rule everywhere |
Regulatory fit: use for review targeting and corrective-action evidence only, never to pick the official federal sample or to decide eligibility.

## 3. Plain language
| Item | Finding | Adopt |
|---|---|---|
| `plainLanguageCompliance.service` (Replit) | Real: Flesch-Kincaid, Flesch ease, Gunning fog, SMOG, passive-voice %, jargon count vs a tenant dictionary, grade target (default 6) from a policy catalog, header analysis (question/action headers), form assessments, comprehension user tests, `simplifyText` (dictionary then an LLM rewrite). | ADOPT whole module. Fix: syllable counter is crude; passive regex is crude; citations on the file header (42 CFR 431.206, 7 CFR 272.4(b)) unverified. |
| `jargonRules`, `programJargonGlossary`, `plainLanguageUserTests` seeds | Real data/structure; dictionary content not yet reviewed | ADOPT after review |
| `plainLanguagePolicyCatalog.seed` | No-op stub; the data is in a SQL migration I have not seen | NEED the migration |
QC use: write finding letters, informal-resolution and arbitration packets, and CAP notices at grade 6 with a measurable score.

## 4. Administrative burden reduction
| Item | Finding | Adopt |
|---|---|---|
| `adminBurdenReduction.service` (1,536 lines) | Real: burden components with weights, assessments with thresholds (severe 7 / high 5 / moderate 3, configurable), equity metrics with disparity flags, staff-courtesy stats, document-requirement tracking. | ADOPT; weights and thresholds are config, label as unvalidated |
| `intakeCopilot.service` (1,880 lines) | Real conversational intake with extracted fields, completeness tracking, form generation, PII masking | ADOPT later; not QC-core |
| `deskAid` (3,006 lines) + `deskAidContext` | Real: generates worker desk aids with live QC error trends (30 vs prior 30 days), live benefit figures, jurisdiction footer; graceful fallbacks | ADOPT: best use is a "this month's top error elements" aid for workers and reviewers |

## 5. Not covered here
Z3/rules-as-code (`ruleExtraction`), RAC translation pipeline, notice generation/vault, LEP and Spanish templates, work-requirement notices, ABAWD sweeps. Still to inventory.

## Ordered build proposal
1) 115-day clock and dispute workflow (absent); 2) prediction base + calibration + drift + fairness (fail-closed); 3) document vision with human verification; 4) plain-language scoring on every letter; 5) desk aid and burden metrics.


---
# CORRECTIONS AND CROSS-REFERENCES (added after checking the stored record; supersedes conflicting statements above)

Source of record: software-model/SOFTWARE_MODEL.md (findings FND-, capabilities CAP-), capability-map/CAPABILITY_MAP.md, fns310/*.md, route-analysis/*, capability-coverage-matrix.md. I should have checked these first.

## Corrections to the table above
1. **Fairness is NOT "real and strong".** FND-41: fairness reports read feature names that are never persisted, so every rate is 0; promotion gates accept self-reported metrics; missing features default to 0 (low risk); jawn_qc forks return low risk on failure. Adopt the *design* (parity, equalized odds, four-fifths, z-test) but rebuild the data path. My "usable" label for the whole ML set was too generous: predictors are hand-weighted sums (CAP-Q01); the one verified exception is the 53 state decision trees (CAP-Q02, 212 of 212 leaves verified against the real functions).
2. **Vision adapter / document Z3**: already recorded as FND-90 (no Z3 in the document path; fake trace with a random documentId; numeric constraints never evaluated; verdict engine auto-accepts/rejects with no human; caller-supplied preClassifiedResult can forge SAT; two staleness tables). Same conclusion as mine; add these extra defects.
3. **Desk aid**: FND-86: its "Z3/dual-engine" verification runs no solver; passes on missing key/error; editing does not clear the verified flag; alert queries ignore tenant/jurisdiction/program; hardcoded FPL; but keep the pattern "draft watermark and provenance as a column, failing closed".
4. **Rule extraction (LLM drafts formal rules)**: FND-44/83: auto-clears needsReview with a fixed confidence, no PII redaction, validation is parentheses only, approveRule has no role/tenant/separation check. Not adoptable without a human approval gate.

## Already in the record (do not re-read)
| Need | Where it is already recorded |
|---|---|
| Notices: 33 public templates, 64 LEP, Spanish, fair-hearing sets, 180-term plain-language dictionary | SOFTWARE_MODEL.md section 3 and modules list; capability-coverage-matrix.md (plain-language, ux-copy rows) |
| Versioned, tenant-scoped notice vault with acknowledgement (pattern to replicate correctly) | FND-126 (noticeVault.routes): fix version uniqueness, retire prior version, acknowledge only the active one, proper 404/409 |
| Due-process notices | FND-83: six hardcoded state deadlines, wrong fallback hearings office, optional tenant checks; needs legal review |
| Handbook 310 workflow, 115-day rule, arbitration, bias rules, FNS-245 four steps, 2-business-day notice timeliness, reason codes 01-33 and 99 | fns310/FNS310_WORKFLOW.md and CODE_VS_HANDBOOK.md |
| Reporting: FNS-380 / 380-1 XML, error reports, statistical reports | capability-map: fns380XmlService (KEEP, fix), fnsErrorReports.routes (REDO against Handbook codes), qcStatisticalReport ("FNS-810/811" unverified), qcAccuracyReport (REDO: precision/recall/Brier/reliability) |
| Missing from the record, needed from you | FNS-311 sampling, post-2022 policy memos, Appendix A thresholds after FY2022, FNS-380-1 record layout and edit checks, Ch. 12 section 1240 transmission mechanics |

## What is genuinely new from today's reads (not in the record before)
- documentVision/extraction.ts is a real vision pipeline (the only real vision found) and adminBurdenReduction (thresholds 7/5/3 configurable, equity disparities) and plainLanguageCompliance (readability metrics, jargon, passive voice, headers, user tests, simplifyText) are real services; none was recorded in detail before.
- The pqa/qcPer findings in RULES_METHODS_AND_REPLIT_FINDINGS.md Update 4.

## Notices we must send for QC (derived from the Handbook record; not yet built anywhere)
Finding/disposition letters to the regional office, informal-resolution request, arbitration request (email, password-protected PII, "SBU" in subject, copy to regional office, §1421 attachments), CAP submission cover, acknowledgement of regional findings letter (starts the 20-day clock), worker/household-facing correction notices. Content must come from Handbook Ch. 14 and 7 CFR 275; plain-language scoring applies to household-facing text only.
