# FNS-310/380 element + nature-code check (2026-10-10)

Sources: FNA Handbook 310 "Last Updated October 2026" (QC PM 26-06, 2026-09-17), read from the uploaded PDF (346 pp, tier 0);
Handbook 310 Oct 2021 + Change 1 Appendix C (tier 0 for 2021 edition); Federal Register Vol. 91 No. 95 (2026-05-18) FNS-380 notice (tier 1, OMB *submission*, not approval).
Compared against: JAWN fns310Elements.service.ts (4 identical uploaded copies) – ELEMENT_NATURE_CODE_LIST / FNS_310_ELEMENTS_SPECIFICATION / ERROR_TO_ELEMENT_MAPPING.

## 2026 Handbook structure change
Appendices A–D are placeholders with hyperlinks; the element/nature-code list is no longer in the PDF. Nature codes can only be verified against the live FNS-380-1 form (not yet seen) or the 2021 Appendix C.

## JAWN vs 2021 Appendix C (nature codes)
Extra in JAWN (not in Appendix C): 311 +33,37; 312/314 +33; 321/323/366 +56,57; 331/333/334/335/336 +33,58; 342/344/345/346 +58; 361 +54; 363 +56,57; 365 +51,56,57.
Missing in JAWN: 363 -123; 560 -301,302,307,308 (Handbook 560 = 301-309).
Labels: Handbook 335 = Worker's Compensation, 336 = Other Government Benefits. JAWN spec labels 335 "Other Government Benefits" and has no 336 spec row.
Handbook 530 lists 99 "Other"; 810/820 list 98,99; 140 lists 99 (JAWN gives these only the universal 97/98/99).
Element 110 (Age) is not in Appendix C at all.
Not traceable to any Handbook text: nature codes 310-314 (540/542), 51 under 362.

## New 2026 elements (FR notice, OMB submission 2026-05-18)
Adds 214 substantial lottery/gambling, 362 homeless shelter deduction, 540 missing reports, 542 expired certification periods; 212 includes non-substantial lottery/gambling. Notice gives no nature codes for them.
2021 Handbook element 540 = "Notices" (JAWN's 540 "Missing Reports" is the new FR definition). Treat 214/362/540/542 nature codes as UNVERIFIED.

## Section 850.2 (2026, OBBB revision) – tier 0
Time-limited participants ages 18-64; 3 full months in 36 without >=20 hrs/wk work/workfare unless exception/exemption/good cause.
Exceptions listed: under 18 or 65+; unable to work (physical/mental); caring for household child under 14; exempt from general work requirement; pregnant; Indian tribe member; Urban Indian; California Indian. (No veteran/homeless/former-foster-youth exceptions listed.)
Additional 3 consecutive months: QC cannot apply unless the agency terminated, reopened and applied them.
Discretionary exemptions only if documented in case record; waiver exemption needs waiver number in review file (incl. Alaska/Hawaii good-faith).
Included variances: hours drop <20 with 3 months exhausted (allowing report/act time); no screening at last certification action and member exhausted but not disqualified; no screening and incorrectly disqualified despite documented exemption; screened, qualified, but incorrectly disqualified; reported exception-granting change not acted on (open cases only).
Excluded: loss of exception mid-certification; properly granted exemption/exception.

## JAWN logic defects (do not port)
runDynamicAnalysis: hardcoded dualEngineVerified=true, confidence 0.95, Z3 trace verified=true, rootCauseConfidence 0.85, trendDirection 'stable'; errorCodes looked up as element codes so ERROR_TO_ELEMENT_MAPPING is never applied; natureCode never passed so NATURE_CODE_INTERVENTIONS is dead; thresholds >50/>20 and riskWeight uncited.
Mapping: E10 "Categorical Eligibility"->225 is a different test; E09/E15 approximations (stated in code).

## CORRECTION after reading the live FNS-380-1 (05-19, OMB 0584-0299, exp 2026-09-30), tier 0
The "extra/missing" nature codes above were measured against the 2021 Handbook Appendix C, which is OUTDATED relative to the form.
Against the live form, JAWN's ELEMENT_NATURE_CODE_LIST matches for all 52 elements it lists (219 element/nature pairs on the form, 0 differences).
The form already contains 214, 362, 540 (Missing Reports: 310-313), 542 (Expired Certification Period: 314), and 560 = 303-306, 309 only.
Remaining JAWN defects: element 336 (Other Government Benefits) missing from the spec; 335 mislabeled (form: Worker's Compensation); element 110 (Age) is NOT on the form; small name variances (162, 163, 212, 222, 365, 560).
Form expiration date (2026-09-30) has passed; renewal noticed 2026-05-18 (adds email field instead of SSN, Section E narrative).
Form Item 8 has code 5 (ineligible for non-compliance with a required process: no application, expired certification, no/incomplete report). Handbook 310 (2026) s.1231 lists only codes 1-4. Our qc.counts rule tests item8 == 4 only.
Machine-readable: settings/data/fns-380-1-codes.json (elements, nature codes, disposition, findings, classification, cause, discovery, verified, occurrence).
