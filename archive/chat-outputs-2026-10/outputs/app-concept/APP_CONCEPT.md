# QC Sidecar: product concept (rewritten 2026-10-06 from the Drive)

Replaces the earlier "Shadow QC / second determination" concept, which you rejected. Everything below is taken from your Drive documents; where the Drive is silent, this says so rather than filling the gap.

Sources (digests in `outputs/upload-review/`): `drive_sidecar_core.md`, `drive_2025_docs.md`, `drive_sidecar_code.md`, `drive_fns310_workflow.md`, `drive_ml_reporting_code.md`.

## 1. What the Drive says the sidecar is
- An independent overlay beside a state's eligibility system ("strictly additive", co-deployed or standalone). Commercial brief: "Automated IV&V for eligibility systems." Entry motion: a 90-day read-only pilot.
- It is not an eligibility system and not a QC replacement. It is decision support.
- Inputs arrive through adapters (`jawn_native`, `generic_rest`, `csv_batch`) normalised to one case shape (ADR-012). Outputs are SAT/UNSAT/UNKNOWN verdicts with a proof trace and audit hash, a risk score (60 or more routes to review), flags and predictions.
- Predictive loop: prediction, then outcome label (30-day window), then reweighting.
- The earliest predictive document is the 2025-09-15 blueprint: an independent microservice reading case data through an API, a logistic regression or gradient-boosting model trained on historical anonymised QC data, a per-case error-risk score, plain-language explanations, humans make every decision.
- The word "sidecar" does not appear in any Drive file created before the 2026 documents. The 2025 files (May to Nov) describe the same idea under other names (Predictive Error Reduction System, PTIG).

## 0. Update 2026-10-06 (later)
Handbook 310 (Oct 2021 edition) is now supplied and read: see `outputs/fns310/FNS310_WORKFLOW.md` and `CODE_VS_HANDBOOK.md`; section 2 below predates it. New requirement: the product must run both as an external sidecar and embedded in an integrated eligibility system; integration sources are coming from you.

## 2. The FNS 310 workflow: what is and is not defined (superseded by section 0 where they differ)
Defined, as software lifecycles (JAWN's tracking of a review, not Handbook text):
- SNAP_QC_GUIDE section 9: five-step review lifecycle; section 12 supervisor override.
- PROGRAM_QC_GUIDE section 10: Identified, Assigned, In Review, Finding Recorded, Supervisor Review, Closed, Reopened. Section 9: CAP triggers (PER 6% or more) and XML export.
- A 7-step review wizard in the UI code. FNS-380-1 XML generator, 115-day disposition window, $58 variance threshold, FNS-388, FNS-810/811 targets.
- Element taxonomy E01 to E22 (JAWN) beside the federal numeric element codes (311 wages, 312 self-employment, 363 shelter, 364 SUA). The two do not map cleanly.

Not defined anywhere in the Drive: the Handbook 310 procedure itself. Field investigation stages, state review, federal re-review, arbitration, negative-case review, NSTR rules and sampling method exist only as table names with chapter labels. The real review-status enum lives in a `shared/schema` file that was never supplied.

## 3. The predictive layer: what exists
- Predictors are hand-weighted (about 25 weighted factors, band base rates 0.05/0.15/0.35, cap 0.95). Documents themselves say "do not call this ML"; 0.85 confidence is a hard-coded prior.
- No trained model, no AUC/precision/recall, fairness table not shown populated. The synthetic QC workbook holds error cases only, so it cannot train a classifier.
- Design intent in the Drive config record: curated features over deep learning (about 1,000 cases a year per mid-size state), precision over recall, fairness audits.

## 4. Proposed application (for your confirmation)
One product, three parts, built for the state QC reviewer first.
1. **Review workbench**: sample queue, case file, element-by-element findings, supervisor review, disposition, the 115-day clock, FNS-380-1/810/811 outputs. The state machine is the Drive's PER lifecycle until you supply Handbook 310 text.
2. **Risk engine**: a feature-based error-risk score per case and per element, shown with reasons, used to prioritise and to catch review gaps. Honest labelling: statistical model, trained only when real labelled data exists; until then hand-weighted and marked so.
3. **Outcome loop**: reviewer findings become labels; calibration, fairness (false-positive parity) and drift reports tied to those labels.
State coverage comes from per-state parameters and adapters, added as verified (see SCOPE_STATES.md; the rule library is seed data only).

## 5. Gaps that block a real build
- Handbook 310 procedure text (a source, or your own notes).
- Labelled outcomes: error and no-error cases. Public FNS QC data is the likely source; the fetch was redirected and not followed.
- Contradictions to settle: alert tiers (3/5/5+ versus 5.5/6.0/7.5 percent), ABAWD age ceiling (54 versus 64), cost-share tiers (5/10/15 versus 15/20/25), PA and VA PER figures, tolerance $56/$57/$58.
