# QC capability map: what the uploaded code can do, what to reuse, what to rebuild

Basis: I opened the source files themselves (not only the earlier ledgers) for the QC/FNS set: fns380XmlService, fnsElementLookup, the 54-element CSV, QCFNS380FaceSheet, riskScorer, riskLogic, qcWeightCalibration, qcOutcomeLabeler, qcAccuracyReport, qcStatisticalReport, qcSupervisor, casework.utils, qc-capability.manifest. The earlier ledgers (review_routes, review_services_ml, review_authority) cover the rest. Nothing here was executed against a database: the code needs JAWN's Drizzle schema, tenant context and Express stack, none of which were supplied.

Verdict labels: **KEEP** = logic or data I can lift into the new build; **REDO** = idea is right, implementation is not; **DROP** = do not carry over.

## 1. What the code actually is

| Area | Files | What it really does | Verdict |
|---|---|---|---|
| FNS-380 element table | fns310Elements.service (1,988 lines), jawn_ALL_fns380_elements_54.csv, fnsElementLookup | 54 element codes (110 to 820) with names and CFR cites; pure in-memory lookup, no DB. Codes and names track the Handbook element list (311 wages, 312 self-employment, 363 shelter, 520 arithmetic, etc.). `riskWeight` per element is a hand-set number (8 to 25) with no source. The FY2026 additions (214, 362, 540, 542) cite a "May 18, 2026 Federal Register notice" that I have not verified | **KEEP** codes, names, CFR cites (after check against Handbook Appendix). **DROP** riskWeight as fact |
| FNS-380-1 XML export | fns380XmlService (957 lines) | Builds a custom `<FNS380Submission>` document: header, summary stats, an "ErrorCodeTaxonomy" of E01 to E22, and case reviews. Validation: well-formedness, FIPS state code, month range, finding types. Claims to follow an "FNS-388 specification". I could not find FNS-388 or this XML layout in any Handbook page you supplied | **REDO**. Reuse the validation pattern and FIPS list. The layout is not a verified federal format, so it ships as an internal export until you supply the real transmittal layout |
| Error taxonomy | FNS_310_CITATIONS, E01 to E22 | JAWN's own 22-category scheme. The Handbook codes are different: item 8 finding codes 1 to 4, element codes, nature codes, cause codes 1 to 99, discovery codes. The workbench already uses the Handbook codes | **DROP** E01 to E22 as the finding vocabulary. Keep only as a labelled crosswalk if a state wants it |
| FNS-380 face sheet | QCFNS380FaceSheet.tsx | A form with State, Project Area, Reviewer, Review Number, FFY, Sample Month, Case Number, HH size, Sample Type, Disposition, Status ("Pending Supervisor"), Error Amount. Disposition values (Correct, Overissuance, Underissuance, NSTR) are not Handbook result codes (1 no error, 2 agency, 3 client). The supervisor status is the role you ruled out | **REDO**. Field list is a useful checklist; the workbench case header already covers it with Handbook codes |
| Risk scoring | riskScorer, riskLogic, snapErrorPrediction (per manifest) | Weighted sum of element weights, optional per-state override, flag above 60. `riskLogic` is heuristic rules plus DB reads. No training, no fitted coefficients | **REDO**. The workbench risk score is already a transparent hand-weighted score marked untrained. Keep the structure (two-tier weight, per-state override, band thresholds); replace weights when labelled data exists |
| Calibration | qcWeightCalibration (361 lines), outcomeLabeler | Averages predicted element probability over confirmed-error cases, behind a minimum-sample gate. Calibrates against its own earlier scores, so it is circular; the labeler writes real outcomes back, which is the right idea | **KEEP** the outcome-write-back loop and sample-size gate. **REDO** the calibration (fit on outcomes, not on its own output) |
| Accuracy report | qcAccuracyReport | "Precision" and "confirmedErrorRate" are the same formula; "recall" is confirmed over all predictions; no calibration curve; no tenant filter | **REDO** with real definitions (precision, recall, Brier, reliability bins) |
| Statistical reports | qcStatisticalReport, qcReportSerializer | Aggregates and CSV for "FNS-810" and "FNS-811". Those form names do not appear in the Handbook pages I read, so I cannot confirm them | **REDO** after you confirm what states report. Workbench statewide view already does error and corrective-action analytics |
| Supervisor queue | qcSupervisor.routes | Four endpoints: NSTR pending, awaiting sign-off, etc. Role list includes supervisor. Prior security finding: tenant filter dropped when tenant is null | **DROP** as a role. The one idea that survives is clearance (FNS-380 items 20 to 21), already in the workbench as a record, not a queue |
| State options | fnsStateOptions.routes (831 lines, 8 endpoints) | CRUD for per-state option values keyed by category and option code; also carries risk coefficients | **KEEP** the idea (state option pack with effective dates). Workbench Parameters screen implements it; each value needs a source and "verified" flag |
| Error reports | fnsErrorReports.routes (978 lines, 11 endpoints) | Create, update, list error reports with element attribution | **REDO** against the Handbook codes; read before reuse for field shape |
| Alerts | qcAlert.routes, qcAlertDispatcher | Static internal key compared with `!==`; no rate limit; tenant from request body; notification is a logger stub in the fork | **DROP** |
| HITL | hitl.routes | Three routes, unvalidated decision, no separation of duties | **DROP**; the reviewer's own determination is the human step |
| Audit | audit hash patterns (z3 audit hash, hitl_override_logs sha256) | Hash is a plain column, no chain to the prior row | **REDO**; workbench has a hash chain (FNV) that should become SHA-256 with prior-hash linkage |
| Casework utils | casework.utils (+ tests) | Zod schemas for household, member, case creation; tests are good | **KEEP** the member and income field shapes as the NormalizedCase starting point |
| Capability manifest | qc-capability.manifest.json | Contract naming 3 capabilities and 13 model identities; parity suite covers 3 of 15 with one smoke fixture | **KEEP** the idea of a declared contract; **DROP** the 13-program scope for now |
| Synthetic data | qc_synthetic_harmonized_v2 xlsx | 450 rows; no clean (error-free) cases, so no classifier can be trained or validated from it | **REDO**: the workbench generates its own synthetic set that includes correct cases |
| Per-state rules | *.rules.ts | State-specific rule files (see review_authority) | **KEEP as leads only**; nothing is verified |

## 2. Hard limits that decide what is reusable

1. **Nothing runs standalone.** The files import JAWN's database, auth, tenant store and logger. Reuse means lifting logic into the new codebase, not importing the files.
2. **No trained model exists.** Every error predictor is a hand-weighted sum. The risk screen is a reviewer prompt, not a prediction, until real labelled outcomes arrive.
3. **The federal export layout is unverified.** I will not present the XML as the FNS transmittal format.
4. **The Handbook vocabulary wins.** Where JAWN's codes differ (E01 to E22, finding types, disposition names), the workbench keeps the Handbook codes.
5. **Security defects mean no lift-and-shift** of routes (tenant gaps, static key, no separation of duties; see review_routes.md).

## 3. What I can build (and what I cannot) in this session

| Capability | Can do now | Needs from you |
|---|---|---|
| Handbook-based review flow, computation sheet, variance, clearance record | Done in the workbench | Appendix A thresholds FY2023 to FY2026, COLA tables |
| Element/code lookup from the 54-element table | Yes: load the CSV as a searchable reference inside the finding form, labelled "unverified weights removed" | Confirm the FY2026 additions |
| FNS-380 form view / printable worksheet of a case | Yes, from case data | Real FNS-380 layout (Section A detail) |
| Internal export (JSON and CSV) of cleared cases with hash | Yes | Real FNS transmittal layout to turn it into the federal one |
| SHA-256 hash chain audit log | Yes | none |
| Risk screen with per-state override and band thresholds | Yes, untrained and labelled | Labelled QC outcomes to fit anything |
| Real accuracy metrics (precision, recall, Brier) | Yes, once the outcome loop has data; I can demo on synthetic data and say so | Real outcomes |
| Sidecar adapters (extract in, read-only API out) | Yes: field mapping, CSV extract importer, OpenAPI file | A sample extract or IES field list |
| Server, database, SSO, FedRAMP hosting | Not in a single-file page. Needs a separate codebase and hosting decision; no Neon work now (any DB later is a brand-new project) | Your hosting and timing decisions |
| Run or test JAWN code | Not as shipped (no schema or runtime supplied) | The schema files if you want parity tests |

## 4. Rebuild order I propose (not yet started)

1. Element and code reference panel in the finding form (from the CSV, Handbook codes first).
2. SHA-256 chained audit log; internal JSON/CSV export of cleared cases.
3. Printable FNS-380 case worksheet view.
4. Extract importer for sidecar mode (CSV to NormalizedCase) with a validation report.
5. Real accuracy metrics on the outcome loop, run on synthetic data and labelled as such.
