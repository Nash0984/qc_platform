# Independent assessment: what to build as the proof of concept

Date: 2026-10-06. Question: which product is the best-looking and most differentiated against what is on the market, given the assets we actually have?

## 1. Method (skills applied, adapted to this question)

| Skill | How it was applied here |
| --- | --- |
| Competitive brief | Web research across six lenses (policy demand, vendors, open-source and academic work, tax, regulation), a comparison matrix, positioning gaps |
| Product brainstorming | Seven distinct options (including "do the opposite" and "build nothing"), then the riskiest assumptions and the cheapest tests |
| Codebase assessment and security scan (modernize-assess, harden) | Metrics (size, function length, cyclomatic complexity, error-handling patterns, unsafe constructs) over the 39 code files supplied, plus running the real calculators against an empty database |
| Risk assessment | Likelihood-by-impact register for the recommended direction |
| Compliance check | Applicable rules for the recommended direction; builds on the earlier 80-requirement matrix |
| Rule extraction | The 161 QC rule cards and 21 engine capabilities are the evidence base for what the assets really do |

Independence: market and policy claims below come from fresh searches, not from the earlier conversation; asset claims come from code that was read or run. Where my earlier recommendation changed, section 2 says so.

## 2. What changed from my previous recommendation

- **Kept:** the headline idea (a determination shown with its legal basis and a solver check) and the "6% line" framing. Both held up.
- **Changed:** positioning. Predictive error-profiling is already sold by large vendors, and the Medicaid work-requirement space is crowded and subsidized. The defensible position is an **independent re-determination (a "shadow QC")** that sits beside a state's existing system, not a replacement for it and not another predictor.
- **Added after testing the code:** the engine cannot yet carry a "proof" claim. Most of its calculators silently return "ineligible" when a parameter is missing, and the federal tax estimator uses 2024 brackets with no standard deduction. These must be fixed before a demo.

## 3. Findings from independent research

### 3.1 Demand is real, specific and dated (policy)
- SNAP (P.L. 119-21): the federal share of administrative costs falls from 50% to 25% in FY2027. From FY2028 states pay 0% of benefits if the payment error rate is below 6%, 5% at 6 to under 8, 10% at 8 to under 10, and 15% at 10 or more. FY2028 may use the FY2025 or FY2026 rate; FY2029 onward uses the rate from three years earlier.
- FY2025 national error rate: 10.62% (9.28% over, 1.33% under); states range from 2.47% to 23.15%. Reported state exposures: Alabama about $173 million, Ohio about $316 million.
- Medicaid community engagement: CMS interim final rule issued June 1, 2026, effective July 31, 2026; states must implement by January 1, 2027; CMS counts 43 states plus DC; self-attestation allowed through 2027, documentation when reasonably available from January 1, 2028; CMS estimates about $15 million per state to upgrade systems.
- IRS Direct File is not offered for filing season 2026 and no relaunch date is set; 25 states had offered it; about 296,500 accepted returns in 2025.

### 3.2 What is already crowded (avoid leading with these)
- **Predictive error risk for SNAP:** Maximus (Accuracy Assistant, January 2026), Gainwell (HMS SNAP Integrity, December 2025), Elastic (rules plus machine learning).
- **Medicaid work-requirement verification:** ten vendors (Accenture, Acentra, Conduent, GDIT, Deloitte, Gainwell, Maximus, Curam by Merative, Optum, RedMane) pledged more than $600 million of free or discounted services; CMS built an open-source tool (EMMY) states can use free. Gainwell markets an independent platform that avoids re-engineering core systems, which shows buyers like overlays.
- **Household calculators and screeners:** PolicyEngine (free, open source; API metadata links variables to legal citations; AI explanations; what-if), mRelief (SNAP screener in all 53 states and territories), Benefits Data Trust (eligibility API), Alluma (rules engine screening and enrollment).

### 3.3 Where the openings are
- **Formal verification of determinations:** research exists (an SMT-based framework that checks whether an eligibility explanation is consistent with state policy and returns the violated provisions; a July 2026 paper on SMT-based rule evaluation) and open-source prototypes exist (a SNAP determination server returning decision, trace and citations). I found no commercial product doing this for state agencies. Absence of evidence is not proof of absence, but the combination is uncommon.
- **Independent audit method:** a published four-step method for auditing benefits tools (generate test households, run them, compute ground truth from rules as code, compare) exists and is not packaged as a product I could find.
- **Tax:** the Direct File gap leaves 25 states without a state-partnered free filing option; free alternatives remain (Free File, VITA, TCE, Free Fillable Forms). Regulatory and seasonal burden is high.
- **QC regulation check:** 7 CFR 275.21(b)(2) gives states at least 115 days from the end of the sample month to dispose of and report each sampled case; pending cases at day 115 need an explanation report; progress reporting within 125 days. This confirms that the QC module's "30-day statutory deadline" is wrong.

## 4. Options (brainstorm) and scoring

Scores are my judgment, 1 (weak) to 5 (strong); for competition, 5 means least crowded.

| # | Option | Urgency and budget | Low competition | Differentiation | Fit with our assets | Demo strength | Total |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Glass-box determination with proof (SNAP) | 4 | 3 | 4 | 3 | 5 | 19 |
| 2 | **Shadow QC: independent re-determination beside the state's system, with QC-grade evidence** | 5 | 4 | 5 | 4 | 4 | **22** |
| 3 | Accuracy audit of state systems and screeners (service plus tool) | 4 | 4 | 4 | 4 | 3 | 19 |
| 4 | Medicaid work-requirement verification | 5 | 1 | 2 | 2 | 3 | 13 |
| 5 | Predictive error profiling (what QC does today) | 5 | 1 | 2 | 3 | 3 | 14 |
| 6 | State-sponsored free tax filing with benefits cross-enrollment | 3 | 3 | 4 | 2 | 4 | 16 |
| 7 | Resident benefits and tax calculator | 2 | 1 | 2 | 4 | 4 | 13 |

Options 2 and 3 combine naturally: the audit is the entry offer; shadow QC is the product.

## 5. Evidence on our assets (code scan and execution)

- **Size and shape.** Engine files supplied: 13 files, 5,727 code lines, 103 functions; longest function 344 lines (Summer EBT calculator), highest cyclomatic complexity 48. QC files supplied: 26 files, 14,861 code lines, 259 functions; longest 581 lines (feature extraction), highest complexity 110.
- **Hygiene is decent.** No eval, no literal secrets, no raw-SQL interpolation, no TODO markers, and almost no explicit `any` types. Error handling is weaker: 11 of 26 catch blocks in the engine and 39 of 89 in QC are empty or log only.
- **Failure behavior (executed).** Running every exported engine calculator with an empty parameter database: only WIC and EITC refuse to answer (database configuration error, manual review). Twelve return an ordinary result, mostly "ineligible" because the missing limit becomes $0 (CHIP, LIHEAP, Summer EBT, school meals, CTC, Section 8 and others). A missing parameter therefore produces a wrongful-denial-shaped answer, not a stop. (The whole-household orchestrator run was an artifact of my stubbing and is not counted.)
- **Tax estimator.** Uses 2024 brackets and taxes gross income with no standard deduction. Worked example: a single filer earning $30,000 gets $3,368 from the engine versus $1,616 with the 2024 standard deduction applied first, an overstatement of $1,752 (108%).
- **QC module.** Deadline logic contradicts 7 CFR 275.21; the risk scoring is a weighted average of fixed scores; calibration learns only from confirmed errors. It is not a differentiator and should be a secondary "second look".
- **Not yet seen:** the solver service, the hybrid gateway and the governed rule files. The "proof" claim rests on them.

## 6. Recommendation

Build **Shadow QC for SNAP** as the proof of concept: for each synthetic case, an independent rules-as-code determination with every step tied to a legal citation and a solver status; a comparison against the "state system's" answer; discrepancies explained and costed against the 6% line.

Visible pieces (best-looking, in order of effect): the case proof view (rule cards with citation, evidence, green/red/unverified); the 6% line dashboard in dollars; the rule-change diff (what a rule change does to a state's exposure).

Scope: SNAP only, two or three jurisdictions, synthetic data, on the tenant-secure core. Medicaid work requirements stay out of scope except as a rules example.

What would change this recommendation:
- If the solver service turns out to skip most rules, the "proof" claim fails and the product becomes an audit service (option 3) first.
- If a state buyer says it will only buy from an existing vendor, pursue the audit entry or a partnership.
- If the engine disagrees with PolicyEngine on a large share of SNAP cases, fix rules before any demo.

## 7. Riskiest assumptions and cheapest tests

1. The engine's SNAP determinations are correct. Test: compare against PolicyEngine (an independent oracle) on thousands of synthetic households; report agreement and explained disagreements.
2. The solver actually verifies most rules. Test: run the skip counter over the rule set; report the verified share.
3. States will buy an overlay that reports discrepancies. Test: five conversations with state QC or payment-accuracy leads; ask what they would pay to find errors before payment.
4. Dated rules (OBBBA changes) can be maintained in time. Test: encode three OBBBA SNAP changes with effective dates and show the diff.

## 8. Risk register

| Risk | Likelihood | Impact | Level | Mitigation | Status |
| --- | --- | --- | --- | --- | --- |
| Engine results are wrong in ways we cannot see | High | High | Critical | Differential testing against PolicyEngine; publish conformance; fail closed on missing parameters | Open |
| Legal accuracy across jurisdictions and a fast-changing law | High | High | Critical | Start with 2 or 3 jurisdictions; effective-dated rules; expert review of every rule used in the demo | Open |
| Solver silently skips rules, weakening the proof claim | Medium | High | High | Report verified coverage honestly; label "unverified" results | Open |
| Incumbent vendors and procurement cycles | High | Medium | High | Overlay positioning; audit entry offer; partnership | Open |
| Handling real case data (federal tax information, health data) | Medium | High | High | Synthetic data only for the proof of concept; tenant-secure core; compliance matrix | Open |
| Solo build capacity | High | Medium | High | Narrow scope; reuse the verified rule cards and tenant core | Open |
| A wrong determination shown to an official | Medium | High | High | Fail-closed behavior; visible confidence and status on every card | Open |

## 9. Compliance summary (this is not legal advice)

Proceed with conditions. For a synthetic-data proof of concept the exposure is low. For production use with real cases the relevant frameworks are: SNAP quality-control and safeguarding rules (7 CFR Parts 272 and 275), CMS security requirements (ARC-AMPE, HIPAA) for Medicaid data, IRS Publication 1075 where federal tax information is involved, state procurement and security terms, and ADA Title II web accessibility (WCAG 2.1 AA by April 2027 and April 2028 depending on size). The earlier 80-requirement matrix covers the controls.

## 10. Next steps and files that would answer the biggest unknowns

1. Provide the solver service, the hybrid gateway, the policy schema and the file defining the core all-benefits calculation, so the proof claim can be tested.
2. Authorize running a PolicyEngine comparison on synthetic households.
3. Decide the two or three jurisdictions for the first demo.
4. Decide whether to approach five state contacts for the demand test.

## 11. Sources

Policy: OBBBA SNAP cost share (vidizmo.ai summary of H.R.1; perc.tamu.edu; FFIS via eohhs.ri.gov); CMS IFR (naco.org; beckerspayer.com; polsinelli.com; mcdermottplus.com); CMS vendor pledges (cms.gov press release of January 29, 2026; fiercehealthcare.com; healthcarefinancenews.com).
Market: Maximus (investor.maximus.com, January 27, 2026); Gainwell (gainwelltechnologies.com, December 11, 2025 and October 28, 2025); Elastic (elastic.co); PolicyEngine, mRelief, Alluma, Benefits Data Trust, 18F/10x (digitalgovernmenthub.org).
Research: arXiv 2512.12109 (neuro-symbolic accountability framework); arXiv 2607.23386 (SMT eligibility module); rules-as-code-mcp (glama.ai); screening-tool audit method (digitalgovernmenthub.org).
Tax: route-fifty.com and nextgov.com (Direct File); kiplinger.com.
Regulation: 7 CFR 275.21 (law.cornell.edu; ecfr.gov); FNS QC PM 24-01 (usda.gov).
