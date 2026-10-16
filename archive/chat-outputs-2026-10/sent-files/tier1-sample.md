# Tier 1 sample for sign-off (27 rules, random, fixed seed)

For each: open the governing document, find the passage, and mark Holds / Does not hold. "Holds" = the quoted passage is really there and supports the value.

## 1. Simplified Application project self-evaluation results are sent to FNS within this many months of implementation
- Rule id: `snap.simplified_app.evaluation_results_months` (snap-procedure.json)
- Value: `6`
- Citation: 7 CFR 273.23(l)
- Quoted passage: > The results of the self-evaluation shall be sent to FNS within six months of project implementation.
- Governing: 7 CFR Part 273 (regulation, https://www.ecfr.gov/current/title-7/part-273)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 2. Individual gave or applied for a Social Security number, or has good cause
- Rule id: `snap.elig.member.ssn_ok` (snap-eligibility.json)
- Value: `null`
- Citation: 7 CFR 273.6(a), (c), (d)
- Quoted passage: > provide the State agency with the social security number (SSN) of each household member or apply for one before certification
- Governing: 7 CFR Part 273 (regulation, https://www.ecfr.gov/current/title-7/part-273)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 3. Pending case is overdue when it is pending past 115 days and FNS finds the pending-case report does not justify it
- Rule id: `qc.report.pending_case_overdue` (snap-qc-procedure.json)
- Value: `null`
- Citation: 7 CFR 275.21(b)(4)
- Quoted passage: > If FNS determines that the report in the first sentence of this paragraph (b)(4) does not sufficiently justify the case's pending status, the case shall be considered overdue.
- Governing: 7 CFR Part 275 (regulation, https://www.ecfr.gov/current/title-7/part-275)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 4. Any Federal, State or local EITC is excluded for this many months if the household was in SNAP when received and participates continuously
- Rule id: `snap.res.eitc_any_level_exclusion_months` (snap-eligibility.json)
- Value: `12`
- Citation: 7 CFR 273.8(e)(12)(ii)
- Quoted passage: > shall be excluded for 12 months, provided the household was participating in SNAP at the time of receipt
- Governing: 7 CFR Part 273 (regulation, https://www.ecfr.gov/current/title-7/part-273)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 5. Household lives in the State where it applied
- Rule id: `snap.elig.hh.state_resident` (snap-eligibility.json)
- Value: `null`
- Citation: 7 CFR 273.3(a)
- Quoted passage: > A household shall live in the State in which it files an application for participation.
- Governing: 7 CFR Part 273 (regulation, https://www.ecfr.gov/current/title-7/part-273)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 6. Money withheld or returned to repay a prior overpayment from the same income source is not income, unless the overpayment itself was excludable or withheld under 273.11(k)
- Rule id: `snap.income.overpayment_recoupment_not_income` (snap.json)
- Value: `null`
- Citation: 7 CFR 273.9(b)(5)(i)
- Quoted passage: > Moneys withheld from an assistance payment, earned income, or other income source
- Governing: 7 CFR Part 273 (regulation, https://www.ecfr.gov/current/title-7/part-273)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 7. Property essential to the employment or self-employment of a household member is excluded
- Rule id: `snap.res.employment_property_excluded` (snap-eligibility.json)
- Value: `null`
- Citation: 7 CFR 273.8(e)(5)
- Quoted passage: > Property, such as farm land or work related equipment, such as the tools of a tradesman or the machinery of a farmer, which is essential to the employment or self-employment of a household member
- Governing: 7 CFR Part 273 (regulation, https://www.ecfr.gov/current/title-7/part-273)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 8. After additional information is provided, FNS approves or denies the plan within this many days
- Rule id: `snap.admin.fns_plan_decision_after_info_days` (snap-procedure.json)
- Value: `30`
- Citation: 7 CFR Part 272
- Quoted passage: > FNS shall approve or deny the Plan within 30 days after receiving the information
- Governing: 7 CFR Part 272 (regulation, https://www.ecfr.gov/current/title-7/part-272)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 9. State or project area promptly re-evaluates and replaces a corrective action found ineffective
- Rule id: `qc.cap.reevaluate_ineffective_action` (snap-qc-procedure.json)
- Value: `null`
- Citation: 7 CFR 275.19(c)
- Quoted passage: > shall promptly reevaluate the deficiency, causes, and the corrective action taken, and develop and implement new corrective actions
- Governing: 7 CFR Part 275 (regulation, https://www.ecfr.gov/current/title-7/part-275)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 10. Negative case may be reported not completed only when the record cannot be located after all reasonable efforts (lateness alone is not a basis without FNS approval)
- Rule id: `qc.negative.not_completed_no_late_reason` (snap-qc-procedure.json)
- Value: `null`
- Citation: 7 CFR 275.13(e)(1)
- Quoted passage: > Negative cases shall be reported as not completed if the reviewer, after all reasonable efforts, is unable to locate the case record.
- Governing: 7 CFR Part 275 (regulation, https://www.ecfr.gov/current/title-7/part-275)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 11. Income excluded by statute (list)
- Rule id: `snap.income.statutory_exclusions` (snap-eligibility.json)
- Value: `[{"para": "(d)(1)", "label": "Gain or benefit not in the form of money payable directly to the household"}, {"para": "(d)(2)", "label": "Income received too infrequently or irregularly to be reasonably anticipated, up to $30 in a quarter"}, {"para": "(d)(3)", "label": "Deferred educational loans, gr`
- Citation: 7 U.S.C. 2014(d); 7 CFR 273.9(c)
- Quoted passage: > Household income for purposes of the supplemental nutrition assistance program shall include all income from whatever source excluding only
- Governing: 7 U.S.C. 2014 (statute, https://www.law.cornell.edu/uscode/text/7/2014); 7 CFR Part 273 (regulation, https://www.ecfr.gov/current/title-7/part-273)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 12. ABAWD exemption: responsible for a dependent child under this age
- Rule id: `snap.abawd.dependent_child_age` (snap-eligibility.json)
- Value: `14`
- Citation: 7 U.S.C. 2015(o)(3)(C)
- Quoted passage: > a parent or other member of a household with responsibility for a dependent child under 14 years of age
- Governing: 7 U.S.C. 2015 (statute, https://www.law.cornell.edu/uscode/text/7/2015)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 13. Individual meets every individual eligibility requirement
- Rule id: `snap.elig.member.all_ok` (snap-eligibility.json)
- Value: `null`
- Citation: 7 U.S.C. 2015(a)
- Quoted passage: > households and individuals who are members of eligible households must also meet and comply with the specific requirements of this section to be eligible for participation
- Governing: 7 U.S.C. 2015 (statute, https://www.law.cornell.edu/uscode/text/7/2015)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 14. Hours in a 30-day period that restore eligibility after the time limit
- Rule id: `snap.abawd.regain_hours` (snap-procedure.json)
- Value: `80`
- Citation: 7 U.S.C. 2015(o)(5)(A)
- Quoted passage: > works 80 or more hours
- Governing: 7 U.S.C. 2015 (statute, https://www.law.cornell.edu/uscode/text/7/2015)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 15. Resource limit, households without an elderly or disabled member
- Rule id: `snap.param.resource_limit` (snap-eligibility.json)
- Value: `300000`
- Citation: FNA SNAP COLA FY 2027, Maximum Allotments and Deductions, Table 5; 7 U.S.C. 2014(g)(1)
- Quoted passage: > Table 5. Maximum Asset Limits Household with at least one member age 60+ or disabled All other households $4,750 $3,000
- Governing: FNA SNAP COLA page, FY 2027 (notice, https://www.fna.usda.gov/snap/allotment/cola); 7 U.S.C. 2014 (statute, https://www.law.cornell.edu/uscode/text/7/2014)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 16. Referral at or below this amount need not be established (household not participating)
- Rule id: `snap.claims.min_claim_cents` (snap-procedure.json)
- Value: `12500`
- Citation: 7 CFR 273.18 (Cornell LII mirror, read 2026-10-10: https://www.law.cornell.edu/cfr/text/7/273.18)
- Quoted passage: > $125 or less
- Governing: 7 CFR Part 273 (regulation, https://www.ecfr.gov/current/title-7/part-273); FNA Handbook 310 (QC PM 26-06, 2026-09-17) (handbook, https://www.fns.usda.gov/taxonomy/term/142)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 17. Days to request arbitration of a regional findings letter
- Rule id: `qc.arbitration_days` (snap-qc-procedure.json)
- Value: `20`
- Citation: FNA Handbook 310, Last Updated October 2026 (QC PM 26-06, 2026-09-17), Section 1422, 1433
- Quoted passage: > A State agency must request arbitration within 20 calendar days of receipt of the regional findings letter. The first day of the 20-day period begins on the day after the day the State agency receives the findings.
- Governing: FNA Handbook 310 (QC PM 26-06, 2026-09-17) (handbook, https://www.fns.usda.gov/taxonomy/term/142)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 18. Medical expense amount not deductible
- Rule id: `snap.param.medical_threshold` (snap.json)
- Value: `3500`
- Citation: FNS Handbook 310 s.1170, element 365
- Quoted passage: > A household may deduct the reported medical expenses (in excess of $35) of any household member who is elderly or disabled provided the expenses are not being reimbursed.
- Governing: FNA Handbook 310 (QC PM 26-06, 2026-09-17) (handbook, https://www.fns.usda.gov/taxonomy/term/142)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 19. Work requirements: option to disqualify the entire household, as selected by the State
- Rule id: `snap.state.opt.work_disq_household` (snap-state-options.json)
- Value: `"Disqualify the entire household if the head of household fails to comply"`
- Citation: FNS SNAP State Options Report, 17th Edition (2025), State profile: Virginia (data reference period October 2024)
- Quoted passage: > Work Requirements: Option to Disqualify the Entire Disqualify the entire household if the head of household Household fails to comply
- Governing: FNS SNAP State Options Report, 17th Edition (manual, https://digitalgovernmenthub.org/wp-content/uploads/2025/09/snap-stateOptionsReport-17edition-1.pdf)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 20. Transitional benefits alternative, as selected by the State
- Rule id: `snap.state.opt.tba` (snap-state-options.json)
- Value: `true`
- Citation: FNS SNAP State Options Report, 17th Edition (2025), State profile: Maine (data reference period October 2024)
- Quoted passage: > TBA TBA
- Governing: FNS SNAP State Options Report, 17th Edition (manual, https://digitalgovernmenthub.org/wp-content/uploads/2025/09/snap-stateOptionsReport-17edition-1.pdf)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 21. Reporting requirements, as selected by the State
- Rule id: `snap.state.opt.reporting` (snap-state-options.json)
- Value: `"Simplified reporting"`
- Citation: FNS SNAP State Options Report, 17th Edition (2025), State profile: California (data reference period October 2024)
- Quoted passage: > Reporting Requirements Simplified reporting
- Governing: FNS SNAP State Options Report, 17th Edition (manual, https://digitalgovernmenthub.org/wp-content/uploads/2025/09/snap-stateOptionsReport-17edition-1.pdf)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 22. Line 21: homeless shelter deduction
- Rule id: `snap.l21` (snap.json)
- Value: `null`
- Citation: FNS-380 Quality Control Computation Sheet (printed OMB expiration 04/30/2023)
- Quoted passage: > 21. Enter homeless shelter deduction, if applicable.
- Governing: FNS-380 (OMB 0584-0074) (manual, https://www.fns.usda.gov/taxonomy/term/142)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 23. Treatment of utility expenses, as selected by the State
- Rule id: `snap.state.opt.utility_treatment` (snap-state-options.json)
- Value: `"SUAs not mandatory"`
- Citation: FNS SNAP State Options Report, 17th Edition (2025), State profile: Virginia (data reference period October 2024)
- Quoted passage: > Treatment of Utility Expenses SUAs not mandatory
- Governing: FNS SNAP State Options Report, 17th Edition (manual, https://digitalgovernmenthub.org/wp-content/uploads/2025/09/snap-stateOptionsReport-17edition-1.pdf)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 24. QC error tolerance threshold
- Rule id: `snap.param.tolerance` (snap.json)
- Value: `3900`
- Citation: SNAP QC error tolerance threshold, FY2021 (PM 20-01); FNA error tolerance threshold page
- Quoted passage: > 2021 $39 PM 20-01
- Governing: FNA SNAP QC error tolerance threshold page (notice, https://www.fna.usda.gov/snap/qc/ett)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 25. Maximum allotment, each member above 8
- Rule id: `snap.param.tfp_addl` (snap.json)
- Value: `22500`
- Citation: SNAP FY 2027 COLA information, Food and Nutrition Administration (eff. 2026-10-01 through 2027-09-30)
- Quoted passage: > Table 1. Maximum Monthly Allotment Household Size 48 States and District of Columbia Alaska (Urban) Alaska (Rural 1) Alaska (Rural 2) Guam Hawaii Virgin Islands 1 $306 $392 $499 $608 $452 $496 $394 2 $562 $718 $916 $1,115 $829 $910 $723 3 $808 $1,032 $1,316 $1,602 $1,191 $1,307 $1,039 4 $1,023 $1,306 $1,666 $2,027 $1,507 $1,655 $1,315 5 $1,217 $1,555 $1,982 $2,413 $1,794 $1,969 $1,565 6 $1,463 $1,868 $2,382 $2,900 $2,156 $2,367 $1,880 7 $1,616 $2,064 $2,632 $3,204 $2,382 $2,615 $2,078 8 $1,841 $2,352 $2,999 $3,650 $2,714 $2,979 $2,367 9-17 $225 per additional person $287 per additional person $366 per additional person $446 per additional person $331 per additional person $364 per additional person $289 per additional person 18+ $3,887 $4,965 $6,331 $7,705 $5,729 $6,289 $4,997
- Governing: FNA SNAP COLA page, FY 2027 (notice, https://www.fna.usda.gov/snap/allotment/cola)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 26. Net monthly income limit (100% of poverty) by household size
- Rule id: `snap.param.net_limit` (snap.json)
- Value: `{"1": 133000, "2": 180400, "3": 227700, "4": 275000, "5": 322400, "6": 369700, "7": 417000, "8": 464400}`
- Citation: SNAP FY 2027 COLA information, Food and Nutrition Administration (eff. 2026-10-01 through 2027-09-30)
- Quoted passage: > Table 1. Net Monthly Income Limit (100% of Federal Poverty Level) Household Size 48 States, District of Columbia, Guam, Virgin Islands Alaska Hawaii 1 $1,330 $1,663 $1,530 2 $1,804 $2,255 $2,075 3 $2,277 $2,846 $2,619 4 $2,750 $3,438 $3,163 5 $3,224 $4,030 $3,707 6 $3,697 $4,621 $4,251 7 $4,170 $5,213 $4,795 8 $4,644 $5,805 $5,340 Each Additional Member $474 $592 $545
- Governing: FNA SNAP COLA page, FY 2027 (notice, https://www.fna.usda.gov/snap/allotment/cola)
- Result: [ ] Holds  [ ] Does not hold  Note:

## 27. Line 30: net income
- Rule id: `snap.l30` (snap.json)
- Value: `null`
- Citation: FNS-380 Quality Control Computation Sheet (printed OMB expiration 04/30/2023)
- Quoted passage: > 30. Subtract line 29 from 28. (Result equals net monthly income.)
- Governing: FNS-380 (OMB 0584-0074) (manual, https://www.fns.usda.gov/taxonomy/term/142); 7 CFR Part 273 (regulation, https://www.ecfr.gov/current/title-7/part-273)
- Result: [ ] Holds  [ ] Does not hold  Note:
