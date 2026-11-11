# SNAP Quality Control Platform Competitive Analysis

**Prepared:** November 10, 2026  
**Scope:** QC Platform (`qc_platform`) as imported; U.S. SNAP quality-control case operations and adjacent payment-accuracy products.  
**Evidence cutoff:** November 10, 2026 (America/New_York).  
**Purpose:** Identify where QC Platform can credibly differentiate, where it is behind buyer expectations, and what to prove before claiming superiority.

## Executive summary

QC Platform has a credible product direction: a purpose-built SNAP QC case workflow with rules-based calculations, human approval gates, audit history, corrective-action tracking, and a policy manual that shares context with its chat interface. This is meaningfully different from the manual tools Delaware described and the manual tracking Alaska plans to replace. The repository also contains an FY 2027 FNA Handbook 310 source updated under QC Policy Memo 26-06. Those are real strengths in the product design and repository, not evidence of a successful state deployment or measured error reduction.

The strongest competitive conclusion is that the market is split across two needs:

1. **Complete the federally sampled QC review cycle.** Alaska's FY 2026 grant is the clearest current public signal for a QC case-management, reporting, dashboard, and corrective-action system. Delaware's 2025 RFI describes the labor-intensive Excel/Word/PDF alternative and asks for assignment, end-to-end status, notices, client communication, security, environments, and reporting. Maine's 2026 award is a consulting/process-improvement engagement that leaves the state owning a flat-file tool and its transition to SharePoint—not proof of a competing packaged QC platform. [1](https://www.fns.usda.gov/grant/snap/ptig-2026) [2](https://bidcondocs.delaware.gov/HSS/HSS25050-SNAPQTYCTL-ad1.pdf) [3](https://www11.maine.gov/dafs/bbm/procurementservices/sites/maine.gov.dafs.bbm.procurementservices/files/noi-docs/NOI%200520260328.pdf)
2. **Prevent eligibility errors before benefits are issued.** Maximus Accuracy Assistant, Gainwell HMS SNAP Integrity, and Deloitte's SNAP accuracy offerings publicly describe risk analytics, data verification, staff guidance, and related eligibility-time interventions. These overlap with the platform's optional risk and policy-assistance direction, but are not publicly demonstrated as complete sampled-QC operating systems. Vendor descriptions are marketing claims; the reviewed public evidence did not establish their independent performance or production outcomes. [4](https://maximus.com/news/maximus-launches-error-prevention-solution-for-state-supplemental-nutrition-assistance-programs-snap) [5](https://www.gainwelltechnologies.com/resources/news/gainwell-technologies-advances-snap-accuracy-with-predictive-analytics-and-data-intelligence) [6](https://www.deloitte.com/us/en/Industries/government-public/about/snap-payment-accuracy.html)

QC Platform should not claim it is already “better than competitors.” It should aim to become the most transparent, source-traceable, human-governed QC system and then prove that position in a state pilot. Current repo evidence shows release blockers: the platform does not draw the federally selected QC sample, the FNS-380-1 record layout is incomplete and not verified with SNAP-QCS, a real eligibility-system mapping is absent, and current production hosting/accessibility evidence is not present. The repository is explicitly a synthetic-data prototype, not approved for real-data production. [7](https://www.ecfr.gov/current/title-7/part-275) [8](https://www.federalregister.gov/documents/2026/04/29/2026-08326/agency-information-collection-activities-fns-380-1-supplemental-nutrition-assistance-programs)

**Highest priority:** turn the current regulatory source set into tested, versioned rule coverage; validate current FNS forms and federal transmission; complete full active and negative-case handling; and prove one state-specific, read-only eligibility import. Do not add AI-generated decisions to close workflow gaps. The model can explain calculations and retrieve cited policy; rules and authorized staff must remain responsible for computations and findings.

## What was compared

The comparison covers:

- QC case-management platforms or funded implementations;
- prevention-focused SNAP eligibility accuracy products;
- consulting and state-built approaches;
- buyer requirements visible in public procurement documents;
- the current QC Platform repository, not a live vendor demo or production deployment.

Sources include current federal regulation and guidance, FY 2026 federal grant awards, state procurement documents, and vendor-published product descriptions. Federal and state documents are treated as primary evidence for requirements and awards. Vendor pages establish only what vendors publicly say they offer. This review did not obtain private proposals, contract pricing, independent outcome evaluations, or hands-on competitor access. Competitor capabilities are therefore labeled as *publicly claimed*, *funded/planned*, or *not established* rather than treated as verified shipped features.

### Current product evidence

The code and project records show a real, substantial software prototype: rules-based benefit calculations; human review and supervisor gates; case/audit history; corrective-action tracking; document workflows; configurable agency settings; and read-only eligibility connectors. The project also has a unified policy manual/chat experience intended to answer from sourced policy and platform rules. A separate parity document marks several capabilities as built or partial and lists the implementation evidence. [Repository: `docs/COMPETITOR_PARITY.md`, `docs/NORTH_STAR_TECHNICAL.md`, `README.md`]

The product is not production-ready. The README labels it a working prototype using synthetic data and unverified rule placeholders. The real-data-readiness review is more specific: selected federal and benefit figures have been checked against sources, but several Kansas plan values still need current applicability and approval confirmation, and the document scanner requires an agency-approved production endpoint. The parity document also identifies partial or absent sample drawing, full FNS-380-1 entry/export, SNAP-QCS upload verification, state eligibility mappings, accessibility evidence, and production hosting/resilience. [Repository: `README.md`, `docs/REAL_DATA_READINESS.md`, `docs/COMPETITOR_PARITY.md`]

The current Handbook source is not missing: `settings/sources/manifest.json` records FNA Handbook 310 (FY 2027) through QC Policy Memo 26-06, and the extracted handbook text is present in `settings/sources/fna-handbook-310-2026.txt`. The product review did not verify every changed section against current rule records, tests, and on-screen guidance. PM 26-06 revised or clarified sections spanning eligibility tests, interviews, reporting, calculations, and statutory changes. Source availability should therefore be treated as a strength; change-to-code traceability remains an open validation item. [9](https://www.usda.gov/sites/default/files/guidance-documents/fna.snapQCpm26-06handbook310.pdf) [7](https://www.ecfr.gov/current/title-7/part-275)

The local FNS-380-1 source record prints an OMB expiration of September 30, 2026. The April 2026 Federal Register publication sought comments on renewal; it is not itself proof that a replacement approval has been granted. Obtain the current form and approval status before representing the form or upload layout as production-current. [8](https://www.federalregister.gov/documents/2026/04/29/2026-08326/agency-information-collection-activities-fns-380-1-supplemental-nutrition-assistance-programs) [10](https://snapqcs.fns.usda.gov/Welcome/Doc/FNS380-1WithInstructions.pdf)

## Competitive landscape

| Alternative | What public evidence supports | Where it overlaps | What is not established |
|---|---|---|---|
| **Alaska FY 2026 PTIG project** | A funded plan to replace manual QC tracking with case management, workflow, reporting, dashboards, and corrective-action support. | Directly overlaps QC operations and the product's target category. | The grant announcement does not name the software vendor or prove that the system has shipped, passed acceptance, or reduced review time. [1](https://www.fns.usda.gov/grant/snap/ptig-2026) |
| **Delaware's current manual process / 2025 RFI** | Delaware described use of Excel, Word/Mail Merge, PDF, task lists, and shared folders; it requested live case tracking, assignment, reminders, client communication, reporting, test and production regions, and state security controls. The RFI expressly says it will not result in a contract award. | Strong evidence of an incumbent manual alternative and concrete buyer needs for full QC workflow software. | The RFI is market research—not proof that Delaware purchased or deployed a replacement. [2](https://bidcondocs.delaware.gov/HSS/HSS25050-SNAPQTYCTL-ad1.pdf) |
| **Maine + PCG** | Maine selected PCG for a $241,800, fixed-fee QA infrastructure and process-improvement engagement. Revised scope removed technology infrastructure support; Maine retained sampling, training, and ownership of a flat-file tool and planned a future SharePoint transition. | Competes for the same modernization budget and can combine process redesign with operational expertise. | The reviewed contract is not evidence of a packaged software product or a completed SharePoint deployment. [3](https://www11.maine.gov/dafs/bbm/procurementservices/sites/maine.gov.dafs.bbm.procurementservices/files/noi-docs/NOI%200520260328.pdf) [11](https://www.maine.gov/dhhs/ofi/programs-services/food-supplement/QC) |
| **Maximus Accuracy Assistant** | Maximus announced a SNAP-specific AI/predictive product for pre-issuance risk profiling, document/data inconsistency checks, policy guidance, interview summaries, and dashboards. | Strong overlap in eligibility-time risk scoring, policy help, and error-prevention messaging. | The public launch announcement does not independently verify accuracy, deployments, or a complete sampled-QC workflow. [4](https://maximus.com/news/maximus-launches-error-prevention-solution-for-state-supplemental-nutrition-assistance-programs-snap) |
| **Gainwell HMS SNAP Integrity** | Gainwell describes predictive analytics, data matching, and AI to help states improve SNAP payment accuracy and eligibility integrity. | Adjacent prevention and eligibility-integrity capabilities; potential integration/competition around state eligibility systems. | The public announcement does not establish a sampled-QC workflow or independently validated outcomes. [5](https://www.gainwelltechnologies.com/resources/news/gainwell-technologies-advances-snap-accuracy-with-predictive-analytics-and-data-intelligence) |
| **Deloitte SNAP Payment Accuracy** | Deloitte publicly markets risk assessment, interview assistance, quality checks, verification, fraud monitoring, training, and consulting; it states experience across 25+ states. | Competes for accuracy-improvement programs, services budgets, policy support, and implementation partnerships. | The public page does not attribute an independent performance result or show a complete QC product specification. [6](https://www.deloitte.com/us/en/Industries/government-public/about/snap-payment-accuracy.html) |
| **Conduent VeriSight** | Conduent has described identity validation and bank-account-owner verification for government-aid integrity. | An adjacent verification component or potential supplier. | The reviewed public material does not establish it as a SNAP QC case-management system. [12](https://www.news.conduent.com/news/conduent-introduces-verisight-identity-validation-and-bank-account-owner-verification-solutions-to-combat-fraud-and-strengthen-government-aid-programs) |
| **State-built tools / SharePoint / existing systems** | Delaware's RFI and Maine's procurement document show manual and state-owned tooling as actual alternatives, not hypothetical ones. USDA's FY 2026 PTIG awards also show state-specific projects spanning QC case management, risk assessment, income verification, and training. | Can meet local workflow needs and fit existing agency contracts or staffing. | A custom tool may create integration, maintenance, accessibility, support, and continuity obligations that must be priced and governed. [2](https://bidcondocs.delaware.gov/HSS/HSS25050-SNAPQTYCTL-ad1.pdf) [3](https://www11.maine.gov/dafs/bbm/procurementservices/sites/maine.gov.dafs.bbm.procurementservices/files/noi-docs/NOI%200520260328.pdf) [1](https://www.fns.usda.gov/grant/snap/ptig-2026) |

### Positioning map (interpretive, not a product test)

The horizontal dimension is **coverage of the sampled QC case lifecycle**; the vertical dimension is **publicly described focus on preventing eligibility/payment errors before issuance**. Positions are inferred from the cited public materials and should not be read as a vendor score or product-validation result.

```text
High prevention focus
  ^
  |   Maximus Accuracy Assistant
  |   Gainwell HMS SNAP Integrity
  |   Deloitte accuracy suite
  |
  |   QC Platform's optional risk and
  |   policy-assistance direction
  |
  +-------------------------------------------------> Full sampled-QC lifecycle
      Eligibility-time tools             QC Platform target
      (not established as full QC)        (not yet complete)

  Alaska's funded project is aimed at sampled-QC case management, but its
  delivered capabilities and prevention focus are not yet publicly established.
```

**Interpretation:** The market gap is not “no competitors.” It is that public information separates eligibility-time prevention from sampled QC operations, while state buyers still describe fragmented workflow and manual tracking. QC Platform can bridge the two only if it completes the QC system of record first, then offers carefully governed, optional assistance that never replaces official rules or human findings. [1](https://www.fns.usda.gov/grant/snap/ptig-2026) [2](https://bidcondocs.delaware.gov/HSS/HSS25050-SNAPQTYCTL-ad1.pdf) [4](https://maximus.com/news/maximus-launches-error-prevention-solution-for-state-supplemental-nutrition-assistance-programs-snap) [5](https://www.gainwelltechnologies.com/resources/news/gainwell-technologies-advances-snap-accuracy-with-predictive-analytics-and-data-intelligence) [6](https://www.deloitte.com/us/en/Industries/government-public/about/snap-payment-accuracy.html)

## Where QC Platform can win

1. **Traceable policy-to-work execution.** The repository's rules, citations, tests, and human gates support a strong claim if each operational rule is versioned to its source and each changed source section is linked to tests and screens. PM 26-06 provides an immediate real-world test of that discipline. [9](https://www.usda.gov/sites/default/files/guidance-documents/fna.snapQCpm26-06handbook310.pdf) [7](https://www.ecfr.gov/current/title-7/part-275)
2. **One auditable review record, not another disconnected assistant.** Keep chat inside the living manual and make it explain the same calculated rule result the case workflow uses. Answer policy questions with source citations; do not let a language model determine eligibility, sample selection, a finding, or an error rate. This distinction matters because the named vendors market AI-enabled eligibility-time checks, while QC results must remain governed by official rules and staff review. [7](https://www.ecfr.gov/current/title-7/part-275) [4](https://maximus.com/news/maximus-launches-error-prevention-solution-for-state-supplemental-nutrition-assistance-programs-snap) [5](https://www.gainwelltechnologies.com/resources/news/gainwell-technologies-advances-snap-accuracy-with-predictive-analytics-and-data-intelligence)
3. **Open integration boundaries.** Read-only, configurable eligibility imports can reduce duplicate entry without claiming that a connector exists for every state's system. Buyers will expect documented mappings, error reconciliation, staged test/production environments, and clear data ownership. Delaware explicitly asked for security, access control, hosted environments, communications, and workflow/reporting, while the federal LDP guidance is a distinct federal data exchange—not a universal QC integration standard. [2](https://bidcondocs.delaware.gov/HSS/HSS25050-SNAPQTYCTL-ad1.pdf) [13](https://www.usda.gov/sites/default/files/guidance-documents/fns.snap-ldp-pfp-version2.pdf)
4. **Clear human accountability.** Make assignment, second-level review, reasoned corrections, audit history, and appeals visible in the case timeline. The best differentiator is not “AI-driven QC”; it is a system that makes each decision explainable and reviewable.
5. **Practical state deployment.** Offer synthetic demonstration data, a state-specific mapping workbook, migration/export, training, accessibility evidence, documented support, and a realistic implementation plan. Buyers can choose manual tools, consulting, or platforms; the product must make total cost and transition risk clear.

## Gaps that block a credible “better” claim

### Release and compliance blockers

- **Sample selection:** the code reads a selected list but does not draw the federally approved QC sample. This is a core workflow, not a minor dashboard gap.
- **Complete records:** active review screens do not cover the full FNS-380-1 schedule, negative cases do not yet support complete FNS-245 determinations, and the generated SNAP-QCS record layout has not passed an official test upload.
- **Rule coverage:** the FY 2027 FNA Handbook is present in source files, but PM 26-06 changes have not been independently traced section-by-section to code, rule tests, and staff guidance in this analysis. Local claims about old FNS-380-1 approval must be refreshed against current USDA/OMB records.
- **Eligibility integrations:** existing connectors are infrastructure, not a state-ready interface. The repo has only a test mapping; it lacks a validated production mapping and reconciliation evidence for a named eligibility system.
- **Production trust:** real-data readiness, agency-approved scanning, hosting, backups/disaster recovery, accessibility audit results, security authorization evidence, support commitments, and data-retention/exit terms must be proven before production. Delaware's RFI asks for state-specific security and hosted test/production environments. Section 508.gov recommends documenting applicable accessibility standards and exceptions in procurement; the project has no accessibility audit report. Do not imply that every state must use FedRAMP or GovRAMP unless a particular buyer or contract requires it. [2](https://bidcondocs.delaware.gov/HSS/HSS25050-SNAPQTYCTL-ad1.pdf) [14](https://www.section508.gov/buy/standards-exceptions) [15](https://www.govinfo.gov/content/pkg/CFR-2025-title7-vol4/pdf/CFR-2025-title7-vol4-part277-appA.pdf)
- **AI configuration:** the product request calls for configurable Gemini and OpenAI options. Current repository inspection found provider adapters but no user-facing provider configuration, and no connected OpenAI/Gemini integration or credentials were available in this project environment. Provider choice, secret storage, data-use disclosure, model status, and failure handling need to be implemented and tested before claiming live configurable AI. Keep credentials in the platform's secrets workflow; never put them in case records or source code.

### Commercial proof still needed

No reviewed source establishes competitor pricing, a validated head-to-head benchmark, or an independently measured error reduction attributable to a specific product. Public sources demonstrate active investment and market demand, not that any solution has delivered the outcomes it advertises. [1](https://www.fns.usda.gov/grant/snap/ptig-2026) [4](https://maximus.com/news/maximus-launches-error-prevention-solution-for-state-supplemental-nutrition-assistance-programs-snap) [6](https://www.deloitte.com/us/en/Industries/government-public/about/snap-payment-accuracy.html)

## Recommended product roadmap

### P0 — Make the regulatory core defensible

1. Create a versioned source-to-rule register for 7 CFR Part 275, FY 2027 FNA Handbook 310 / PM 26-06, approved FNS forms, and jurisdiction-specific plans. For every changed rule, show the source, effective period, applicable workflow, calculation, tests, and staff-facing explanation.
2. Confirm the current OMB-approved FNS-380-1, FNS-245, and required record layouts with the federal source. Keep transmission blocked until schema tests and a SNAP-QCS test upload succeed.
3. Keep synthetic-only operation explicit until the agency scanner, database, identity controls, retention, hosting, and security decisions are approved.

### P1 — Complete the sampled-QC lifecycle

1. Implement and validate approved active and negative sample selection, sample-frame controls, case assignment, time limits, full forms, supervisor release, and federal reporting.
2. Add end-to-end tests for a representative active case and a negative case, from sampling through final disposition and export.
3. Build one agency's read-only eligibility-system mapping; demonstrate field lineage, missing/duplicate handling, rejected-record repair, reconciliation, and safe replay.
4. Publish the required buyer evidence pack: data dictionary, interface contract, security/privacy diagram, accessibility audit, backup/restore test, incident process, support levels, training, export/exit plan, and implementation assumptions.

### P2 — Make intelligence configurable and safe

1. Offer Gemini, OpenAI, and an OpenAI-compatible endpoint as explicit provider options only when configured. Use Replit Secrets (or an approved agency secret manager), show readiness without exposing credentials, and document retention/data-use boundaries.
2. Route user questions through the same rules engine and cited policy corpus. The model can summarize, explain, and draft; it cannot change rule values, calculate an official outcome, draw a sample, or make a finding.
3. Add citations, source version, model/provider, prompt version, and human confirmation to the audit record where AI output informs a staff action.
4. Evaluate with synthetic cases for citation accuracy, unsupported-answer refusal, prompt-injection resistance, accessibility, latency, and provider failure. Allow a no-AI mode without breaking core QC workflows.

### P3 — Prove value in a controlled pilot

Run a synthetic acceptance test first, then a separately approved agency pilot with synthetic or appropriately authorized data. Compare the current process and QC Platform on:

- time from sampled case receipt to supervisor release;
- percentage completed within the applicable 115-day requirement;
- time spent on duplicate entry and handoffs;
- incomplete or returned case rate;
- agreement between reviewers on the same test cases;
- time to locate a source and explain a calculation;
- import reconciliation rate and correction effort;
- accessibility task completion and support requests.

Set a baseline before the pilot, publish the measurement method, and report actual results with uncertainty. Do not promise a payment-error-rate reduction from a workflow platform without a measured causal evaluation.

## Procurement and security implications

Federal QC is governed by 7 CFR Part 275 and current handbook guidance. State security responsibilities are described in 7 CFR Part 277, while individual procurements can add identity, hosting, access, reporting, and state-specific requirements. Accessibility should be addressed explicitly in the buyer's procurement and conformance evidence. The reviewed sources do not support a universal requirement that every SNAP QC product hold FedRAMP or GovRAMP authorization; confirm the requirement with each agency and contract rather than using the certification as a blanket claim. [7](https://www.ecfr.gov/current/title-7/part-275) [15](https://www.govinfo.gov/content/pkg/CFR-2025-title7-vol4/pdf/CFR-2025-title7-vol4-part277-appA.pdf) [14](https://www.section508.gov/buy/standards-exceptions) [2](https://bidcondocs.delaware.gov/HSS/HSS25050-SNAPQTYCTL-ad1.pdf)

The USDA SNAP Longitudinal Data Project has its own data-exchange participation parameters and secure transfer expectations. That guidance is relevant when participating in that project, not proof of a standard interface for all state eligibility systems or SNAP-QCS. Keep data-sharing boundaries explicit and implement only the interfaces an agency has approved. [13](https://www.usda.gov/sites/default/files/guidance-documents/fns.snap-ldp-pfp-version2.pdf)

## Bottom line

QC Platform has a credible foundation and a clear opening: make sampled QC operations coherent, traceable, and auditable, then connect optional prevention and policy assistance without allowing a model to make official decisions. Alaska's funded project confirms direct investment in this category; Delaware and Maine show that manual processes, state-owned tools, and consulting are real alternatives; Maximus, Gainwell, and Deloitte make prevention and AI-related claims that require independent validation. [1](https://www.fns.usda.gov/grant/snap/ptig-2026) [2](https://bidcondocs.delaware.gov/HSS/HSS25050-SNAPQTYCTL-ad1.pdf) [3](https://www11.maine.gov/dafs/bbm/procurementservices/sites/maine.gov.dafs.bbm.procurementservices/files/noi-docs/NOI%200520260328.pdf) [4](https://maximus.com/news/maximus-launches-error-prevention-solution-for-state-supplemental-nutrition-assistance-programs-snap) [5](https://www.gainwelltechnologies.com/resources/news/gainwell-technologies-advances-snap-accuracy-with-predictive-analytics-and-data-intelligence) [6](https://www.deloitte.com/us/en/Industries/government-public/about/snap-payment-accuracy.html)

The product should compete on **verified completion, transparency, and safe deployment**, not a broad “better than everyone” claim. The first proof point is a complete, current, federally tested QC workflow with a state-specific integration—not another marketing page.

---

## Source notes

Source URLs and publication dates are generated from the accompanying research source registry. Vendor materials are identified as vendor claims; public procurements and awards are not interpreted as product validation. Local repository findings are identified inline by path and were checked against the imported QC Platform source tree.

## Sources

1. [FY 2026 SNAP Process and Technology Improvement Grants](https://www.fns.usda.gov/grant/snap/ptig-2026) — Updated 2026-09-22. Evidence notes: `research/sources/state-system-alternatives-03-usda-ptig-2026.md`.
2. [Delaware RFI HSS-25-050: SNAP Quality Control Data Automation](https://bidcondocs.delaware.gov/HSS/HSS25050-SNAPQTYCTL-ad1.pdf) — 2025-06-06; Addendum 2025-06-09. Evidence notes: `research/sources/vendor-evidence-02-delaware-snap-qc-rfi.md`.
3. [Maine Procurement Justification: Rapid Deployment of Quality Assurance Infrastructure](https://www11.maine.gov/dafs/bbm/procurementservices/sites/maine.gov.dafs.bbm.procurementservices/files/noi-docs/NOI%200520260328.pdf) — 2026-05. Evidence notes: `research/sources/state-system-alternatives-02-maine-qa-procurement.md`.
4. [Maximus Launches Error Prevention Solution for State SNAP Programs](https://maximus.com/news/maximus-launches-error-prevention-solution-for-state-supplemental-nutrition-assistance-programs-snap) — 2026-01-27. Evidence notes: `research/sources/vendor-evidence-01-maximus-accuracy-assistant-launch.md`.
5. [Gainwell Advances SNAP Accuracy with Predictive Analytics and Data Intelligence](https://www.gainwelltechnologies.com/resources/news/gainwell-technologies-advances-snap-accuracy-with-predictive-analytics-and-data-intelligence) — 2025-12 per page image; publication date not independently confirmed. Evidence notes: `research/sources/news-gainwell-snap-accuracy.md`.
6. [SNAP Payment Accuracy](https://www.deloitte.com/us/en/Industries/government-public/about/snap-payment-accuracy.html) — Date not shown. Evidence notes: `research/sources/direct-vendors-03-deloitte-snap-payment-accuracy.md`.
7. [7 CFR Part 275—Performance Reporting System](https://www.ecfr.gov/current/title-7/part-275) — Current eCFR text; retrieved 2026-11-10. Evidence notes: `research/sources/federal-workflow-02-ecfr-part-275.md`.
8. [Agency Information Collection Activities: FNS-380-1 SNAP QC Review Schedule](https://www.federalregister.gov/documents/2026/04/29/2026-08326/agency-information-collection-activities-fns-380-1-supplemental-nutrition-assistance-programs) — 2026-04-29. Evidence notes: `research/sources/federal-workflow-03-fns-380-1-notice.md`.
9. [Quality Control Policy Memo 26-06—Updates to Handbook 310](https://www.usda.gov/sites/default/files/guidance-documents/fna.snapQCpm26-06handbook310.pdf) — 2026-09-17. Evidence notes: `research/sources/news-fna-policy-memo-26-06.md`.
10. [FNS-380-1 Quality Control Review Schedule with Instructions](https://snapqcs.fns.usda.gov/Welcome/Doc/FNS380-1WithInstructions.pdf) — Version date not established. Evidence notes: `research/sources/federal-workflow-snippets.md`.
11. [Maine SNAP Quality Control Review](https://www.maine.gov/dhhs/ofi/programs-services/food-supplement/QC) — Date not shown. Evidence notes: `research/sources/direct-vendors-snippets.md`.
12. [Conduent Introduces VeriSight Identity Validation and Bank Account Owner Verification](https://www.news.conduent.com/news/conduent-introduces-verisight-identity-validation-and-bank-account-owner-verification-solutions-to-combat-fraud-and-strengthen-government-aid-programs) — 2022-12-01. Evidence notes: `research/sources/direct-vendors-02-conduent-verisight.md`.
13. [SNAP Longitudinal Data Project Parameters for Participation](https://www.usda.gov/sites/default/files/guidance-documents/fns.snap-ldp-pfp-version2.pdf) — Version 2; date not shown. Evidence notes: `research/sources/govtech-buyer-requirements-03-snap-data-exchange.md`.
14. [Section 508 Standards and Exceptions Chart & Examples](https://www.section508.gov/buy/standards-exceptions) — Date not shown. Evidence notes: `research/sources/govtech-buyer-requirements-02-section508-purchasing.md`.
15. [7 CFR Part 277, Appendix A—Security Requirements](https://www.govinfo.gov/content/pkg/CFR-2025-title7-vol4/pdf/CFR-2025-title7-vol4-part277-appA.pdf) — 2025 CFR compilation. Evidence notes: `research/sources/govtech-buyer-requirements-01-snap-state-system-security.md`.
