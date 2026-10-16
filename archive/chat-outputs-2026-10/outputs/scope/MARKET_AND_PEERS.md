# Market and peers

What each organisation ships or recommends, from pages I fetched on 2026-10-07 or earlier in this project. For each: what we already have, what we lack, and what would put us ahead. Status words: **Have** (qc-platform), **Port** (in Graham's code, not yet here), **Gap** (nowhere yet), **Ask** (needs Graham).

Nothing here is a claim about a competitor's internals beyond what their own pages say.

## Where the sector is spending (states, not vendors)

| State | What they are doing | Source |
|---|---|---|
| Georgia | FFY2025 PER 15.21%; periodic reports "the leading driver"; earned income highest-error area; only 40% of caseworkers have > 2 years' experience (80% before the pandemic). Tools: Gateway quality checks, SNAP Interview Assistant, configurable second-party reviews (Oct 2026), "Find It, Fix It", iOCR. Supervisor-caseworker reviews, a Nesting Program, exposure bands 5/10/15% with $180M/$360M/$540M. Six waivers submitted, four denied | Georgia CAP |
| Florida | PER 15.13% → 12.97% → 14.49% (unofficial). Monthly report with regional PER, error type by dollars (wages 59%, shelter 28%, household 13%), staffing pipeline (1,792 filled, 147 vacant), a $4M advanced-analytics tool RFQ (July 2026) | DCF Monthly QC Report 9/1/26 |
| Pennsylvania | SNAP Case Checker (daily supervisor reports flag likely errors before QC), document AI (12,000 scanned, 25% flagged), consent-based income verification, status tracker; Nava contract (Dec 2025) | WFMZ; Nava |
| Minnesota | Legislative request: 12 FTE for real-time pre-approval QA, AI chatbot over a consolidated policy manual, rules engine, wage-data access | MN request |
| Delaware | QC data-automation RFP (proposals due 2025-09-05); RFI HSS-25-050: 1,020–1,140 active and 540–780 negative reviews a year; tools today are Excel, Word, Acrobat, shared repository | Delaware |
| Colorado, Maine, Alabama, Indiana, Michigan | Budget responses and exposure planning | Digital Government Hub, Beeck Center (2026-06-29) |

**What this says.** States are buying two different things. (1) Prevention before authorization: case checkers, document AI, interview assistants, rules engines. (2) QC operations: sampling, review, disputes, corrective action, exposure planning. Almost every named vendor effort is (1). Delaware's RFP and RFI show (2) is still done in Excel and Word. That is the opening.

## Nava (beat them)

| What Nava ships or reports | Our position | What beats it |
|---|---|---|
| Caseworker Empowerment Toolkit, open source on the Strata platform: referral generator, assistive chatbot that cites sources, DocumentAI, agentic form-filling. Pilots in CA, TX, PA, MD | Gap (no assistant, no document AI). JAWN's assistant answers nothing in query mode | Ship a cited answer only when retrieval finds a source; otherwise say "no source found". Nava's own finding: citation is essential and every experiment kept a human in the loop |
| ~40% better decision accuracy in a 125-caseworker evaluation (early pilot) | n/a | Measure ours the same way: seeded-error test sets and a before/after on QA-found errors. Publish the method |
| Pennsylvania contract (Dec 23 2025): reduce the PER with automation and open-source H.R.1 software | Gap for software; we lead on exposure planning once rebuilt (F-10) | One tool that runs both sides: prevention flags feed QC sampling priorities, QC findings feed prevention rules |
| $1.2M Center for Civic Futures grant (via APHSA) for AI to verify community-engagement requirements | Adjacent (work requirements are in JAWN: `workRequirement_routes`, `cmsAggregateReporting`) | Out of v1 SNAP QC scope. Keep as a later module |
| Open source | Closed | Match the *inspectability*: exportable rules, exportable data, published error-category definitions. Whether to open-source is Graham's call |
| Nava Labs: prompt sensitivity matters | — | Fix prompts and test them in CI with a stored result set |

**Where Nava does not appear to compete:** federal-conformant QC case review, monthly sample, 115-day tracking, disputes and arbitration, corrective-action plans, FNS-74A/B. I found no Nava page for these.

## U.S. Digital Response (listen)

Playbook research Sept 2025 – Feb 2026 with 8 states; technical assistance to AZ, NC, MD.

| USDR says | Meaning for us | Status |
|---|---|---|
| Most errors are not caseworker errors; wages are 43% of erroneous payments; 46% of error dollars come from manual calculation, system complexity and similar causes; one worker had more than 2,000 tasks | Every error needs an **attribution** (agency / client / system) and a **cause**, not only an element code | Gap. JAWN's `error_reports` + `per_error_type_mappings` point the same way (Port) |
| QA before determination with risk flags in the system, verification documents shown beside fields, automatic detection of changes, redesigned notices | Agency-side QA lane distinct from QC | Port (`per_review_queue`, PQA — files not uploaded) |
| Measure error rate by category, action type and attribution; test-and-learn (even/odd case numbers, staggered rollout, baseline comparison); track balancing metrics | An **experiments** record: change, assignment rule, outcome metric, balancing metric | Gap |
| Proxy metrics list ("Is This Working?"): QA errors found, queue time, processing time, pending counts, procedural denials, worker retention | A leading-indicator panel | Gap |
| $58 tolerance for FY26 | Make the tolerance a dated parameter, shown with its source | Gap. (As read from the playbook; confirm against FNS before use.) |

Not read: the USDR gitbook section pages (blocked by the fetch tool's provenance rule). The playbook summary is from the pages that did load.

## Code for America (listen)

| CfA says | Meaning for us | Status |
|---|---|---|
| SNAP Policy Navigator with Anthropic (Claude via MCP, grounded in verified policy; pilot May 2026) | Same lesson as Nava: cite verified policy or decline | Gap |
| Payment-error guidance: treat workarounds as signals; entity resolution; reporting channels; notices | Free-text "workaround" tags on cases; duplicate-person matching (JAWN `per_duplicate_claims` Port) | Gap / Port |
| Policy choices: change reporting vs simplified reporting; asset tests that count the full benefit as error; discretionary exemptions; continuous Medicaid income data creating alerts | Scenario view: which state options drive error dollars | Port (`fns_state_options` table exists, 0 rows; `seedStateSnapOptions.ts` uploaded, unread) |
| Work requirements screener | Adjacent | Later |

## Public Consulting Group (vendor)

QC data analysis, independent case review, CAP support, regression on universe data, training. No sampling service or case-reading software named. Their business is people-hours around the same work; a tool that cuts those hours is the pitch, and a template pack for CAP and FNS-74 narratives is the cheapest way to meet them.

## PolicyEngine and public data

- `snap-qc-sim`: Monte Carlo of QC sampling, cost-share exposure, bootstrap of the QC public-use file. `snap-payment-error-rates`: confidence interval per state, band probabilities, FY2024 file of 44,891 reviews; credits Bauer & Schanzenbach (Brookings, June 2026).
- snapqcdata.net and the Better Government Lab SNAP QC Error Viewer expose state results publicly.
- **Use:** our exposure calculator must show a **probability of each band**, not one number. Their method is public; cite it and match it on the same input before claiming better.

## Federal signals that shape the product

- FR 2026-08326 (2026-04-29): comment request on FNS-380-1 (OMB 0584-0299, burden 50,285 hours, 53 respondents). FR 2026-09935: proposed FNS-380 revision. The forms will move; keep form fields in data, not code.
- FR 2026-08325: reinstatement of OMB 0584-0303 covering nine QC components including FNS-74A and 74B. Treat these as required features.
- Proposed rule FNS-2024-0030 incorporates Handbook 310 (Oct 2024) by reference with no new procedures.
- GAO-24-107461: official federal rates exceeded state-reported rates in all but 3 states in FY2019 — the case for showing a state its *expected federal-validated* rate, not only its own.
- Digital Government Hub risk-assessment summary: transparent design, robust data analysis, testing, monitoring — matches the monitoring features in JAWN (drift, fairness).

## The positioning, in one line

Prevention tools stop errors before authorization; ours runs the QC operation the state must do anyway, ties it to the money (exposure bands with uncertainty) and returns the findings to prevention. That is the part states still do in Excel.
