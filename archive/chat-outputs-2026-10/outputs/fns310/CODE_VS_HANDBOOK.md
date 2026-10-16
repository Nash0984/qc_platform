# JAWN FNS-310 code and element CSV compared with the Handbook (Oct 2021 edition)

Files checked: the 16 uploads (fns380XmlService x2, fns310PolicyRules.service, fnsErrorReports.routes x2, fnsElementLookup x2, fnsEtActivityCodes, fns310Elements.routes, fns310.ts, fnsReporting.repository, fns310Elements.service .mjs stub, fnsStateOptions.routes, QCFNS380FaceSheet.tsx, jawn_ALL_fns380_elements_54.csv). The element service itself (`fns310Elements.service.ts` with the 1,100-line spec) was in the upload list as a .mjs bundler stub only: nothing to read.

## Matches
- The CSV (54 elements) contains all 49 elements in the Handbook's FNS-380-1 element table, names agreeing (three trivial spelling differences). Risk weights are JAWN's own, not federal.
- E&T component codes JSS/EDU/WEX/OJT/VTR/WKF/CSR are JAWN labels for 7 CFR 273.7(d)(1) components; not part of the Handbook's code tables.

## Not in the Handbook (unverified)
- Elements 214, 362, 540, 542 are cited to a May 18, 2026 FR notice (`fr-051826`). 110 Age is in the Handbook's FNS-380 form (page 2) but not in its FNS-380-1 element table.
- FNS-380 face sheet changes: contact email replaces SSN; new Section E case narrative; Section F renamed. The 2021 Handbook face sheet predates these. Nothing supplied confirms them.
- "FNS-388 QC Data Collection System", `QC_ACTIVE`/`QC_NEGATIVE` report types, the XML structure, the 22-code ErrorCodeTaxonomy and `FNS-380-1` "specVersion": none appear in the Handbook. The Handbook describes FNS-380-1 as a paper/electronic schedule of items 1-76 released to SNAP-QCS.

## Conflicts with the Handbook
| Code | Handbook |
|---|---|
| `fns310PolicyRules` registry uses codes 110-132, 120/121, 130-134, 200-230, 300-315, 400-420 with AA-1..AA-5 categories | Real elements: 311 wages, 312 self-employment, 331-350 unearned, 361-366 deductions, 211-225 resources, 520 etc. Its 311 = "Shelter" but Handbook 311 = Wages. Series 300(general), 310, 315, 400-420 do not exist. "AA-1..5" appears nowhere in the Handbook |
| FindingType strings `overissuance/underissuance/no_error/not_participating` | Item 8 codes 1-4 (amount correct, over, under, ineligible); element Results 1/2/3 |
| Face sheet disposition: Correct/Overissuance/Underissuance/NSTR; review status In Progress/Completed/Pending Supervisor | Disposition classes: Completed, Not Completed, Not Subject to Review; NSTR is a negative-case concept; no "pending supervisor" state |
| `qcThreshold: 58.0` and `>= 58` hard-coded in 4 places | Threshold varies by FY (Appendix A: $48 FY2022); Drive says $56/$57/$58 for different years |
| XML export has no Comparison I/II, no cause (agency vs client) per element, no 115-day check | Cause, results 1/2/3, Comparison I/II and the 115-day rule are core |
| Report 4/7/9 CSV header maps put `state_fips` and `case_number` into `errorDescription`, `review_id` into `errorCode` | Lossy mapping; fields cannot be recovered |
| Repository SQL selects `state_code` but filters on `jurisdiction_code` | Column mismatch (runtime error) |
| Route `apiDoc` says auth "none" on routes that require auth; `fnsStateOptions` requires admin plus QC roles, so a plain `qc_reviewer` cannot pass `requireAdmin` | Access model needs rework |
| Submit-XML only inserts a row; nothing is sent to FNS | No transmission, no receipt |
