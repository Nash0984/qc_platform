# Digest: Drive 2025 docs (QC sidecar / predictive error reduction / FNS 310 / PER facts)

Scope: 15 Google Docs + 1 PDF named in the request (16 files read in full; all 16 retrieved). Method: read_file_content for Docs, download_file_content for the PDF (decoded, pdftotext). No inference: quotes are verbatim; "(file, section)" cites use the doc's own headings. No secret values encountered or recorded.

## 0. Headline findings (read first)

1. **The word "sidecar" does not appear in any of the 16 files.** Nothing here defines a "QC sidecar" under that name. The nearest user-authored definition is the blueprint (file F9, Sections 2.0-4.0): an "independent microservice" that talks to MD-THINK "via a secure, well-defined Application Programming Interface (API)". That is a sidecar-like pattern, but the doc never uses that term.
2. **No "FNS 310 workflow" is defined by the user in these files.** FNS Handbook 310 appears only as the federal QC review manual (descriptions in F1, F2, F4, F8, F13). The blueprint (F9) does not mention Handbook 310, QC variance codes, or Comparison I/II.
3. **Earliest "sidecar" date from these files: none (not found).** Earliest dated file in the set is F1 (created 2025-05-05); earliest file with the predictive-model idea is F5/F3 (July 2025, see Section 3). The blueprint (F9) was created 2025-09-15.
4. **Public FNS QC data as a model input is not stated anywhere.** The blueprint's only training-data statement is "historical, anonymized quality control (QC) data" (F9, 3.0), with no source named. Public FNS QC data appears only as the source of PER tables/citations (F2, F8, F9-adjacent analyses), not as an ML input.
5. **No buyer list, no state list, no pricing/phase plan for the sidecar** in these files. "Multi-state pilot" appears once (F9, Executive Summary) with no states named. Funder/buyer-like entities named are Arnold Ventures, USDA FNS (PTIG), Public Benefit Innovation Fund and others (F5, F6 below). The only state is Maryland.

## 1. File index (ID, title, created, modified)

| Ref | Drive ID | Title | Created | Modified |
|---|---|---|---|---|
| F1 | 1vofhaXe...wauk | FNS Technical Evaluation, SNAP Funding | 2025-05-05 | 2025-05-05 |
| F2 | 1ZbyeFjy...7c0 | SNAP Payment Error Rate Analysis | 2025-07-08 | 2025-07-08 |
| F3 | 1gBM5sxN...WtUY | OBBBA - Enhancing SNAP Integrity... (PTIG plan, AI + gamification) | 2025-07-21 | 2025-07-22 |
| F4 | 1ljDpAHr...egLj8 | Proposal Evaluation: Benefits Access Engine | 2025-07-24 | 2025-07-24 |
| F5 | 1-1stN88...55qFE | Master Due Diligence Report & Gap Analysis: MD-THINK | 2025-07-24 | 2025-07-25 |
| F6 | 1GAnvp0V...9Zuk | FY2025 SNAP PTIG Application Draft | 2025-07-25 | 2025-07-25 |
| F7 | 1Zde5MRt...ltA | OBA - Ethical AI Program Management Validation v1 | 2025-07-27 | 2025-08-28 |
| F8 | 1hZg9gP8...EwEg | Risk Tolerance Report Verification (Sec. López analysis) | 2025-08-01 | 2025-08-01 |
| F9 | 1fLpOkGA...bys | **AI-Powered Predictive Error Reduction System: Technical & Strategic Blueprint** | 2025-09-15 | 2025-09-15 |
| F10 | 1rkfdWeC...ZIj4 | Federal Oversight and State Administrative Standards in SNAP | 2025-09-23 | 2025-11-17 |
| F11 | 1pO9j0pu...BsAY | "do a deep dive on the SNAP Payment Error Rate..." | 2025-10-15 | 2025-10-15 |
| F12 | 1s4t0RKU...2N0 | Self-Attestation Policies and SNAP PER (FY2000-2024) | 2025-10-29 | 2025-11-01 |
| F13 | 1kBCSWGi...OI | SNAP Policy and Performance Analysis (MD + PA) | 2025-11-17 | 2025-11-17 |
| F14 | 12QI4c84...jZm4Y | Research Plan: SNAP PER and Liability (PL 119-21 + Handbook 310) | 2025-11-26 | 2025-11-26 |
| F15 | 1zwgts8m...suPQ | Maryland SNAP PER History (FY2011-2024) | 2025-11-27 | 2025-11-27 |
| P1 | 1CU9W-9O...QxQr | DRAFT- Quality Control SNAP Payment Error plan .pdf (8 pp; internal title "SNAP Payment Accuracy Plan - Working Copy", dated July 24, 2025) | 2025-08-02 (Drive upload; file modified 2025-07-24) | - |

Caveat on provenance: F2, F4, F5, F7, F8, F10-F14 read as AI-generated research reports (e.g., F2 byline "Expert Analyst, Multi-Disciplinary Research Group"; F11 title is a prompt fragment). Their facts are only as good as their cited sources and several conflict (see Section 7). F9 and P1 and F6 are the user-side planning documents.

## 2. The blueprint: user's own definition (F9, "AI-Powered Predictive Error Reduction System: Technical & Strategic Blueprint")

Header: "Maryland Department of Human Services / Office of Benefits Access ... September 15, 2025 / Version 1.0 - Proposal Draft for Arnold Ventures". Whole doc is ~5 KB (five numbered sections plus exec summary).

**Executive Summary (verbatim essentials):** "The proposed system is a key component of our strategy to enhance the integrity and efficiency of the Supplemental Nutrition Assistance Program (SNAP). By leveraging advanced analytics and existing state infrastructure, this system will proactively identify cases with a high risk of payment errors, allowing for preventive intervention. This blueprint details the project's strategic goals, technical architecture, data modeling approach, caseworker integration, and the essential governance framework required for a successful multi-state pilot."

**1.0 Strategic Purpose:** "directly reduce SNAP payment error rates by shifting the agency from a reactive 'pay and chase' model to a proactive 'predict and prevent' strategy"; identifies "active SNAP cases that have a high statistical risk of future income-related or procedural errors before they occur"; ties to "direct financial penalties tied to a high Payment Error Rate (PER)".

**2.0 Technical Architecture:**
- "designed as a modular component that integrates directly into Maryland's MD-THINK platform ... avoids the high cost and risk of building a new system from the ground up."
- Platform Integration: "built as an independent microservice that communicates with the core MD-THINK platform via a secure, well-defined Application Programming Interface (API)".
- Cloud: "secure, scalable cloud infrastructure of Amazon Web Services (AWS), which provides the foundation for the MD-THINK platform."
- Data Source: "connect to the platform's shared data repository, which consolidates information from multiple health and human services programs".

**3.0 Data Modeling (ML approach):**
- "A supervised machine learning model will be developed to analyze anonymized data patterns and generate a real-time 'error risk score' for each active SNAP case."
- Model: "A logistic regression or gradient boosting model will be trained on historical, anonymized quality control (QC) data to identify the key factors that predict a payment error."
- Features/data sources: "Wage Data: Changes in income detected in quarterly W-2 data from the state's Department of Labor"; "Household Data: Changes in household composition sourced from vital statistics or other linked programs"; "Case Data: A history of frequent income changes, past procedural errors, or inconsistencies in self-reported information."

**4.0 Caseworker Integration:** "augment caseworker expertise, not replace it"; Risk Dashboard (prioritized high-risk list); "Intelligent Nudges" with pre-analyzed summaries; Explainable AI: every alert includes a plain-language "why" (example given: "New W-2 data does not match reported income").

**5.0 Governance & Ethics:** "Citizen Data Stewardship Council" (privacy advocates, civil liberties experts, citizen representatives); pre-deployment and ongoing bias audit; "All final case decisions will continue to be made by human caseworkers"; XAI transparency for auditors; "Data Governance Framework that ensures adherence to stringent security regulations like IRS 1075 and HIPAA."

**Not in F9:** FNS 310, QC review workflow, FNS-380 worksheet, public QC datasets, named pilot states, buyers/pricing, phases, performance targets, evaluation metrics. Also: W-2 "quarterly" is the doc's wording (W-2 is annual; quarterly wage data is normally UI wage records). That is the user's text; flagged, not corrected.

## 3. Earlier precursors of the predictive/AI idea (dated, in order)

Because "sidecar" never appears, the earliest-concept trail is by neighboring concepts:

| Date (created) | File | What it contains |
|---|---|---|
| 2025-05-05 | F1 | Pure FNS oversight background (no predictive system). |
| 2025-07-08 | F2 | Pure PER analysis; recommends modernization/FNS PTIG funding (6.x); no predictive model of the user's. |
| 2025-07-21 | F3 | PTIG plan listing "Operational Assets" (see below). First user-side AI-for-PER content. |
| 2025-07-24 | F4 | Evaluation of "Maryland's Predictive Benefits Access Initiative / Predictive Benefits Access Engine". Describes a bigger platform (see Section 4). |
| 2025-07-24 | P1 | Plan of action; no AI model; RIE/Kaizen, training. |
| 2025-07-25 | F6 | PTIG application draft: dashboard + AI supervisory review + predictive model. |
| 2025-09-15 | F9 | Blueprint (Section 2). |

**F3 (Operational Assets, verbatim):**
- "Predictive Caseload Intervention Model (Operational Asset ID 94): This model will spot households at high risk of administrative errors that could cause PER, allowing us to offer early support."
- "FIA-Stat Multivariate KPI Forecasting Model (Operational Asset ID 102): ... predict SNAP PER, providing early warnings and helping allocate resources".
- "AI for Supervisory Case Reviews (PER Prevention) (Operational Asset ID 337): AI will leverage machine learning algorithms based on historical Quality Control (QC) data for supervisory case reviews, designed to catch potential errors before cases are finalized".
- "AI Guardrails for Top PER Errors (Operational Asset ID 336)": policy advice "such as those related to wages or household makeup".
- "Automated PER Mitigation & Federal Challenge Engine (Operational Asset ID 35)".
- Expected Outcomes: "We aim to get below the 6% threshold within 12-24 months".
- Also gamification ("LDSS League for PER Excellence"), IDP/RPA for ABAWD work verification. (Asset IDs in the appendix differ from body text for several items, e.g., 336/337 in body vs 332/333 in appendix, 78/79/111 vs 72/73/105. Flag for any citation.)
- This is the earliest document in the set stating "machine learning algorithms based on historical Quality Control (QC) data" (F3, Proposed Solution). F9's "historical, anonymized quality control (QC) data" restates it two months later.

**F6 (PTIG draft, submitted 2025-07-31 per its own header; file created 07-25):** Phase 1 "Foundational Development & Strategic Implementation": "Interactive PER Mitigation & Challenge Dashboard"; "AI for Supervisory Case Reviews will be integrated directly into this dashboard. This AI will apply rules based on historical QC data to highlight potential errors before cases are finalized"; "Refine and deploy the Predictive Caseload Intervention Model ... integrated with the dashboard"; FIA-Stat and AI Guardrails as supporting assets. Problem Analysis facts: "PER of 13.64% for FY2024, substantially exceeding the national average of 10.93%"; "Approximately 25% of periodic reports are 'oververified'"; "90% of supervisors report receiving Quality Control (QC) data too late for proactive coaching". Responsible parties named: "AI enabled system architect" with "MD THINK team", "Graham O'Neill -DHS-" (concept document update, Phase 1 scope definition), "Anthea Seymour -DHS-" (grants); others listed: Abhishek Singh, Maryann Maher, Asnake Yeheyis. Funding pursuit: "PTIG Grant and Public Benefit Innovation Fund grant". Bonus-point claims: "has not received a PTIG award in FY2023 or FY2024". Sustainability: "funded through the regular operational budget for the MD THINK system". Evaluation: monthly QC/program review, pre/post tests, "Payment Accuracy Conference ... Spring 2026". Tracker indicators include "Number of potential errors flagged by the AI tool prior to case finalization" and "Reduction in PER attributable to errors within identified high-risk households." Note: the doc says the advanced-automation items "do not require waivers of SNAP regulations" and cites a "Use of Advanced Automation in SNAP" memo (not provided).

## 4. F4: Evaluation of the "Predictive Benefits Access Engine" (the larger vision, as evaluated)

F4 evaluates a separate source doc ("Strategic Proposal for Maryland's Predictive Benefits Access Initiative") that is not in the requested set. What F4 attributes to that proposal (secondhand; quotes are F4's wording):
- Architecture: "cloud-native, microservices-based ... 'Benefits-as-a-Service (BaaS)'", Docker + Kubernetes, managed warehouse "Google BigQuery or Snowflake", Neo4j graph database; RAG for "Policy Knowledge Management"; "gradient-boosted model like XGBoost for predicting Payment Error Rate (PER) risk"; "autoencoder neural network" for anomaly detection; MLOps with CI/CD and drift monitoring; HITL ("a supervisor's decision to override an AI-flagged risk is logged and used ... for periodic model retraining"); prediction audit log with "model version and input features"; "explicit rejection of 'black box' models".
- "Computational Legal Strategy" for the post-Loper Bright era.
- Phasing: pilot = PTIG (13.64% PER; AI dashboard + gamification). Funding "Layer 1" (PTIG; Public Benefit Innovation Fund, $500k-$2M each), "Layer 2" funders named: Patrick J. McGovern Foundation ($1M target), Families and Workers Fund ($1.5M ask), others; "Layer 3" = "$50M+ 'moonshot'" coalition (MacArthur Foundation named as fit). Optional "Propel AI Residency".
- F4's own critique: TCO estimate "over $21 million" five-year; pilot dev "$1.5 million to $3.0 million" in year 1; infrastructure "$240,000 to $360,000" per year at startup; risks: talent, legacy integration "unspecified 'legacy state systems'", bias if "past quality control reviews disproportionately scrutinized certain demographic groups"; "only one in 200 large-scale IT projects deliver their intended benefits on time and within budget" (McKinsey, per F4).
- Relationship to F9: F9 (Sept) is narrower and MD-THINK-embedded; F4 (July) describes an expansive multi-layer platform. F9 lists logistic regression or gradient boosting; F4 reports XGBoost plus autoencoder.

## 5. Handbook 310 / QC mechanics (all background, not user's workflow)

- **F10 (Federal Oversight), Sections II-III:** QC is "two-tiered". State tier: "States must follow the detailed instructions outlined in FNS Handbook 310 and utilize FNS-mandated forms, such as the Form FNS-380 Integrated Review Worksheet." Federal tier: FNS regional "re-review" of "approximately half of the 50,000 cases states review annually, or about 25,000 cases". Legal force: "7 CFR § 275.14(b) states ... reviewers 'shall follow the procedures outlined in the Quality Control Review Handbook, FNS Handbook 310'"; FNS "proposed rule to formally incorporate the handbook by reference". OIG 2020: "We disagree with FNS' contention that the allotment test described in FNS Handbook 310 complies with the Federal regulations." Bias warning: "A 2016 FNS policy memo explicitly prohibits states from treating error and non-error cases differently". CAP triggers (7 CFR 275.16): "A payment error rate of 6 percent or greater" and CAPER above national average; settlement "invest 50 percent ... remaining 50 percent is held 'at-risk'". Appeal: 10 calendar days to file notice after bill for collection; 60 days for petition; applies to QC claims of $50,000 or more (7 CFR 283.4).
- **F14 (Research Plan), Section 3:** Variance (Sec. 130); Comparison I allotment test (Sec. 621): "If the difference is <= the Error Threshold (approx. $50, indexed to TFP), the error is excluded"; Comparison II eligibility test (Sec. 622); AORD (as of review date) constraint; Section 154 "Bias Firewall"; Refined Calculation (Sec. 1233); arbitration (Ch. 14, Sec. 1420); Simplified Reporting (Sec. 726) as "safe harbor". This is the closest thing to an FNS 310 procedural map in the set, but it is an analysis of the handbook, not a described software workflow. (Note F14 says tolerance "approx. $50"; see Section 7.)
- **F2, Section 1 and 3.x:** In FY2022 FNS changed Handbook sections 751/752 so a missing required verification document or incomplete procedural step makes "the case ... counted as a 100% payment error for the sample month ... even if the household was substantively eligible"; APHSA says it is "one of the top three drivers ... in at least seven states" and raised PERs "by as much as 2 to 7 percentage points". (Cites QC Policy Memo 23-01 page changes.)
- **F1, Section 4:** state QC review "governed by procedures outlined in FNS Handbook 310"; monthly representative random sample of active and negative cases; reviewer re-interviews household and uses collateral contacts.
- **F13:** cites AT #26-03 (Sept 16, 2025) "Mandatory Clearance/Verification Systems Requirements" as Maryland tightening pre-determination verification "consistent with" Handbook 310 Ch. 5 (per F13).

## 6. Data sources (what the docs name)

- ML training: "historical, anonymized quality control (QC) data" (F9 3.0; F3; F6). No file says "public FNS QC data" feeds a model.
- Features: state DOL quarterly wage ("quarterly W-2") data; vital statistics/linked programs; case history (F9 3.0).
- Shared data repository of MD-THINK; MD-THINK uses Informatica MDM and a Shared Data Repository, AWS EC2/ECS/RDS (F5, 2.0).
- F11 Strategy 2: "Real-time payroll data providers (e.g., The Work Number/Equifax)" and "SWICA/DLLR"; "TRBV Decision Engine" (tiered, risk-based verification); IDP; "AI Income Calculation Assistant"; "Policy Co-Pilot (RAG)"; "Pre-Authorization Risk Modeling ... to identify cases with a high probability of error (e.g., self-employment, multiple fluctuating income sources) before authorization"; "Accuracy Action Teams (AATs)" for mandatory secondary review. This is the closest to a pre-issuance flagging workflow written by the user's research, but F11 is an AI-generated deep-dive doc (title = prompt) and uses "pre-authorization", not "sidecar".
- Public FNS sources cited (as PER sources only): FY24 PER chart (fns-prod.azureedge.us/.../snap-fy24QC-PER.pdf), FY23, FY22 QC annual report, FY2019/2018/2017/2014/2012 charts, FRAC compiled table (F15 links); QC Policy Memo 16-02, 21-01, 23-01; OIG 27601-0002-41; Handbook 310 FY25 PDF (F10, F13 works cited).
- Maryland internal data: P1 Appendix tables of FFY2024/FFY2025 error elements by quarter (counts of errors; e.g., FFY2024 totals: Earned Income 38, Shelter & Utility 36, Household Comp 24, Unearned Income 21, Reporting Systems 16, Citizenship 5, Student Status 3, Medical 2.5, Child Care 2.5, Standard Deduction/Arithmetic 2, Time-limited Participation 1; Total 151). FFY2025 Q1-Q2 only (Earned Income 9.5, Shelter & Utility 6, HH Comp 6, TLP 5.5, Unearned 4.5, Arithmetic 3, Reporting 2, Child Care 1.5, Citizenship 1; Q3-Q4 zero/not yet filled). The PDF does not label what the counts are (e.g., sample-error counts); half-integers appear.

## 7. Error-rate facts (national / Maryland / tolerance), with conflicts flagged

**Maryland PER (F15, with source links; matches F13 Table 1 and F2 Table 1):** FY2011 6.06; FY2012 3.40; FY2013 2.12; FY2014 3.41; FY2015-16 suspended; FY2017 6.44; FY2018 7.32; FY2019 8.43; FY2020-21 suspended; **FY2022 35.56**; FY2023 18.98; **FY2024 13.64**.
**National PER (F2/F13/F12 agree):** FY2013 3.20; FY2014 3.65 (F12 table shows 3.66 and F2 says 3.65/3.66 variants); FY2017 6.27 (F13) / 6.30 (F12); FY2018 6.80; FY2019 7.36; FY2022 11.54; FY2023 11.68; FY2024 10.93 (F13 note: also "10.89%" in F11).
**MD components (F13 Table 1/2, F2 Table 2):** FY2023 over 15.07 / under 3.91; FY2024 over 8.85 / under 4.79 (national FY2024: over 9.26 / under 1.67). F2: MD FY2024 under rate "the highest underpayment rate of any state". PA FY2024 10.76 (over 9.49 / under 1.27); FY2023 16.61. Delaware 22.43 and Virginia 9.34 for FY2022, Hawaii 20.94 (FY23) -> 6.68 (FY24) (F2).
**Eight states below 6% in FY2024** (P1 overview); WI 5.15 per F12 table.
**Other MD metrics:** APT 88.14% as of 2024-01-31 vs 95% standard (F13, F2; Info Memo 24-33); FY2013 APT 89.78; CAPER 35.06 (FY2012) -> 43.63 (FY2023). F6: "approximately 25% of periodic reports are 'oververified'".
**Tolerance threshold (conflicting values across files):** F1: "Since Fiscal Year (FY) 2015 ... adjusted annually based on changes in the cost of the Thrifty Food Plan (TFP). For FY 2025, the announced threshold is $57." F2: "$37 in fiscal year (FY) 2014 ... $54 in FY2023 and $56 in FY2024." F11: "federal tolerance threshold (e.g., $57 in FY 2024)". F14: "approx. $50". Treat FY2024 = $56 (F2) vs $57 (F11) as unresolved; FY2025 = $57 (F1).
**Liability (current law, pre-PL 119-21), F1 Section 4:** liable if PER exceeds 105% of National Performance Measure two or more consecutive years (95% significance); formula "(Total value of SNAP allotments ...) x (State Agency's PER - 6%) x 10%"; 50% reinvest / 50% at-risk; third year collects prior at-risk; good-cause appeal before ALJ.
**PL 119-21 (H.R.1) benefit cost-share (FY2028 onward) - conflicting tiers across files:**
- F11, F12, F13-adjacent, F14 (Sec. 10105): <6% = 0%; 6-<8% = 5%; 8-<10% = 10%; >=10% = 15%. F11: Maryland "potential penalty ... $240 million annually (15% of $1.6 billion)". F13: "an estimated $412.5 million" (attributed to Maryland DHS page).
- **F8 (Risk Tolerance Report) states a different schedule:** "6% and 8% ... 15% ... 20% for an 8-10% error rate ... 25% for error rates at or above 10%"; cost "$44 million to $133 million". This conflicts with the other four files; likely an AI error in F8 (F8 is also dated 2025-08-01 and cites the "2025 Budget Reconciliation Act"). Do not use F8's tiers.
- Admin cost share: federal reimbursement 50% -> 25% effective FY2027 (F8, F11, F14); F8: "+$40 million" MD cost.
- F14: base years: FY2028 may use FY2025 or FY2026 PER; thereafter "third fiscal year preceding" (so FY2029 liability uses FY2026); delayed implementation if "PER x 1.5 >= 20%" (13.33% PER), delay to FY2029/FY2030. F8 says Maryland "among the states at risk of qualifying for a one-time, one-year delay". 
- ABAWD: F3/F8/F14: age extended to 64 (F8 says "from 54 to 64"; F14 reads statute as "under 18, or over 65").
**F12 data integrity flag:** its Maryland column in the "Comprehensive SNAP Payment Error Rates" table (FY14 7.64, FY19 9.07, FY22 12.33, FY23 13.50, FY24 15.65) contradicts official MD figures in F15/F13/F2 (3.41/8.43/35.56/18.98/13.64); its FY24 figures for other states also differ from F2/F13 (e.g., PA 12.05 vs 10.76; WI 5.15). Do not use F12's state table as authoritative.
**F12 other facts:** FY2016 State Activity Report split of established overpayment claims: "Unintentional Client Error: 62%; Agency Error: 28%; Intentional Client Fraud: 11%". Conclusion: "No Causal Link" between self-attestation policies and PER (analyst's own conclusion, F12 Section 7).
**Primary error drivers:** Earned income #1 (F11, F12 Sec. 6, F2); P1 FFY2024 internal data agree (Earned Income 38 of 151, Shelter & Utility 36). Plan scope = four categories: wages/salaries, shelter deduction, household composition, ABAWD time-limited participation (P1 Section I).

## 8. States, buyers, phases (what exists)

- **States:** Maryland only as subject. Comparators in analysis docs: Pennsylvania (F13: detailed MD vs PA waiver table), Delaware/Virginia/Hawaii/Wisconsin/South Dakota (F2, F12). No state is named as a pilot partner or client for a sidecar.
- **"Multi-state pilot":** F9 Exec Summary only; no states, no timeline.
- **Buyers/funders named:** USDA FNS PTIG (F4, F6; F6 says submitted 2025-07-31 under Maryland DHS as applicant); Public Benefit Innovation Fund; Arnold Ventures (F9 header "Proposal Draft for Arnold Ventures"; F8 names "Meyer Foundation, Arnold Ventures" as philanthropic partners); Patrick J. McGovern Foundation, Families and Workers Fund, MacArthur Foundation (F4, as proposed targets, not confirmed awards). No commercial/state-agency buyers, no pricing for a sidecar.
- **Phases:** (a) F6 Phase 1 (dashboard + supervisory AI + predictive model; PER <6% in "12-24 months"). (b) P1 timeline: Planning 7/14-8/28; Discovery 8/25-9/12; RIE 10/6-10/17 (3-day Kaizen); post-RIE test with 1-2 counties 10/20-11/7; continuous improvement after 11/7; Payment Accuracy Conference Late Fall 2025-Spring 2026. Says "The roadmap technical fixes will be included in the next version." (c) F4 funding Layers 1-3. (d) F9 has no phases.
- **MD-THINK context (F5, F8):** cost "$166.4 million" to "$618.5 million"; FY2026 allowance "$157.6 million" (46% of DHS Administration); forensic audit "not developed effectively"; no public API catalog ("API endpoints are discoverable but undocumented") - directly relevant to F9's API-microservice assumption; Informatica, SailPoint, JSF portal; CSAT 66% (2021). F8: Secretary López, DHS Data Office created January 2025; AFSCME Council 3 as workforce stakeholder; Medicaid work requirement date Dec 31, 2026.

## 9. Items to confirm with the user (not inferred)

1. F9 has no "sidecar" label; if the sidecar concept is defined elsewhere (a repo/brief), it is not in these 16 files.
2. F9's "quarterly W-2 data" - confirm intended source (likely quarterly UI wage records).
3. Tolerance value to use for FY2024/FY2025 ($56 vs $57; F14 says ~$50).
4. Which PL 119-21 tier table is authoritative (use 5/10/15; F8's 15/20/25 conflicts).
5. F12's state table values are unreliable; use FNS source tables.
6. Whether "Graham O'Neill -DHS-" role language in F6 reflects an actual DHS role (memory profile lists Applied Policy Systems LLC with no state-agency clients as of Oct 2026); handle sensitively and do not present MD DHS work as a client engagement without confirmation.
7. Other local files exist in this environment's tool-results folder whose names suggest "sidecar" content (qc-sidecar-commercial-brief.md, qc-ml-preflight-verification.md). They were not in the requested list and were not reviewed or dated here; they are the likely place a "sidecar" definition lives.
