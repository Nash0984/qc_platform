# SNAP QC system and adapter profiles

**Prepared:** November 19, 2026

**Purpose:** Preserve the system, vendor, adapter, and procurement evidence found while tracing SNAP review through payment correction.

**Scope:** Evidence-based profiles, not a complete 53-agency inventory. A named system or adapter is not proof of a current live connection.

## Product direction

There is no client yet. Do not ask the owner to select one just to continue national system research. Use the portfolio's existing integrated-eligibility adapters and saved system research to build profiles and trace supported data contracts. Keep each finding tied to its owning product, revision, source, and status.

The QC Platform is the independent, white-label review product. State systems perform eligibility and benefit operations; QC Platform monitors applicable federal specifications and local policy without assuming one universal state system. Federal QC submission software, state eligibility systems, state QC tools, EBT processors, and payment-accuracy products are distinct layers.

## Federal QC layer

### SNAP-QCS and ROQCTS

- **Role:** SNAP-QCS receives state QC information; ROQCTS supports federal regional-office re-reviews. USDA describes the state review, federal re-review, and correction of identified underpayments or overpayments.
- **Evidence:** The federal feasibility study describes SNAP-QCS/ROQCTS as part of the two-tier process and reports that all 53 agencies used SNAP-QCS in the study period. Treat that count as dated study evidence, not a current interface guarantee.
- **Current support award:** USAspending lists a USDA SNAP-QCS operations-and-maintenance BPA call to Ventera LLC, award `128PTA27F0010`, beginning November 12, 2026, with $755,891.60 obligated. It is support for the federal QC application, not a state benefit-issuance ledger.
- **Boundary:** The QC Platform's `server/export/snapqcs.ts` generates a local upload file. Its layout is explicitly unverified against a SNAP-QCS test upload; it does not transmit the file.

Sources:
- [FNS SNAP QC process](https://www.fns.usda.gov/snap/quality-control)
- [USDA SNAP QC feasibility study](https://fns-prod.azureedge.us/sites/default/files/resource-files/SNAPQC_Feasibility.pdf)
- [USAspending: 128PTA27F0010](https://www.usaspending.gov/award/CONT_AWD_128PTA27F0010_1205_12314422A0015_1205)

## Named state QC and QA systems

### Data Builders Q5i / Quality Control Information System

- **Product claim:** Data Builders describes Q5i Enterprise as review and audit software for SNAP QC forms, related benefit-program reviews, hearing tracking, and data translation/interfaces.
- **Nevada:** A 2026 Nevada state technology review says Q5i has been used by DSS Quality Control for more than 15 years for SNAP/TANF QC operations and administrative hearings. This is strong state-record evidence of use and maintenance, not an independent evaluation.
- **New York:** The New York State Comptroller's contract search shows a current Data Builders contract with OTDA for “Quality Control Information System maintenance,” May 2026–April 2029. The OSC record does not itself say “Q5i”; a third-party procurement profile identifies QCIS as Q5i Enterprise. Keep that product-name equivalence provisional until the underlying state contract documents confirm it.
- **Arizona:** Arizona's comment in the federal SNAP QC rulemaking describes Q5i use. It is a dated state statement, not proof of a current 2026 contract.
- **Boundary:** Q5i is state QC workflow/reporting software. It does not establish which eligibility or benefit-issuance system supplies a sampled case or whether issuance was reconciled.

Sources:
- [Data Builders Q5i](https://q5i.net/)
- [Nevada 2026 Board of Examiners packet](https://www.budget.nv.gov/siteassets/meetings/board-of-examiners/2026/6-9-2026_BOE_Packet.pdf)
- [New York Comptroller contract search](https://wwe2.osc.ny.gov/transparency/contracts/contractresults.cfm?DocType=pdf&ID=22888&PageNum_rsContract=1&order=CONTRACT_AMOUNT&sort=ASC)
- [Third-party New York QCIS/Q5i procurement profile](https://www.highergov.com/sl/contract-opportunity/ny-quality-case-information-system-66196239)
- [Arizona filing in FNS rulemaking docket](https://downloads.regulations.gov/FNS-2020-0016-0114/attachment_1.pdf)

### Other state-built QC and accuracy tools

The FNS/Westat risk-assessment study profiles six real state tools. It reports that 15 agencies used risk-assessment tools, but only six were examined in depth. These are state eligibility review/accuracy tools, not substitutes for the federal sample and QC system.

| State and tool | Workflow described in the study | Limits/status in the study |
|---|---|---|
| **Connecticut Case Review List** | The eligibility system generates a weekly Excel list of recently approved cases. Supervisors select cases for a second review after issuance; workers correct errors for the next month. | This is post-issuance quality assurance, not pre-issuance prevention. The study could not isolate its effect on the official error rate. |
| **Kansas Pre-Authorization Screening Checklist** | A Word checklist is used at the final authorization screen; flagged cases go to a supervisor for a full second review before payment authorization. | The study says it was still used, but staff applied it inconsistently and the effect on the error rate could not be determined. |
| **Rhode Island Pre-Authorization Review Tool** | A tool within the eligibility system held selected cases for second review before issuance. | It was a pilot during the study data collection; statewide rollout was expected in 2025. Current rollout status was not independently checked. |
| **Utah Performance Review Case-Profiling Tool** | Embedded in Utah's integrated eligibility system, it flagged cases for a second review before issuance. | In 2024 the original risk-targeting form was changed to random sampling after staff objected to using complex cases for individual performance review. The study could not attribute the rate trend to this tool. |
| **Virginia Cross Check and Discrepancy Tool** | An in-system checklist launched statewide in August 2023. Workers had to resolve or explain flags before certification/issuance. | The study reports bypasses, unnecessary checks, usability burden, and problems with dual SNAP/Medicaid cases. |
| **Wisconsin Pre-Certification Review Tool** | An eligibility-system tool flags cases for second review before issuance, with thresholds configurable by local consortia. | By 2024, statewide use was no longer mandatory; some consortia used it voluntarily. The study reports agency estimates of $400,000 in overpayments and $300,000 in underpayments addressed, but the error-rate trend predated launch and is not a causal estimate. |

These are real examples of local operations and constraints. They do not supply case-level issuance records to QC Platform.

Source: [FNS/Westat risk-assessment study](https://fns-prod.azureedge.us/sites/default/files/resource-files/snap-SRAFinalReport.pdf)

## State projects, procurement, and operations

| Jurisdiction | Evidence and status | What it does not establish |
|---|---|---|
| **Delaware** | The 2025 state RFI says QC staff use Excel, Word/Mail Merge, Adobe Acrobat, task lists, and shared files; Q&A says there was no incumbent vendor and no current case-management system. | No award, selected vendor, or live automated system is established. |
| **Alaska** | USDA's FY2026 grant page funds a project to deploy QC case-management/reporting, workflow, dashboard, and corrective-action capability. | The grant describes planned work; it does not name a vendor or prove operational acceptance. |
| **North Carolina** | USDA's FY2026 grant page funds a project to develop a QC-data-trained risk model and caseworker interface. | Planned project, not proof of production scoring or improved error rates. |
| **Maine** | A state procurement justification names PCG for SNAP QA process, SOP, reporting, and accountability work. It says existing QA used flat files and manual reporting and considered a SharePoint transition; technology support was removed from the negotiated scope. | This is not a packaged QC software deployment or proof that PCG owns Maine's operational case system. |
| **Pennsylvania** | Nava announced a contract with PA DHS/CODE PA for open-source SNAP modernization and document-quality tooling. | Document processing is not the state QC review system or the benefit-issuance ledger. Its usage metrics are vendor-reported. |
| **Alabama** | The state posted a 2014 SNAP QC review assessment/training RFP and results naming Julie Osnes Consulting, LLC for the work. | This was a time-limited assessment/training engagement, not evidence of a current case system or a measured outcome. |
| **Kentucky / Rhode Island** | USDA lists a planned income-verification platform in Kentucky and a staff training navigator in Rhode Island. | These are adjacent eligibility/training projects, not evidence of QC case-management deployments. |

Sources:
- [Delaware RFI and Q&A](https://bidcondocs.delaware.gov/HSS/HSS25050-SNAPQTYCTL-ad3.pdf)
- [FY2026 USDA SNAP PTIG awards](https://www.fna.usda.gov/grant/snap/ptig-2026)
- [Maine procurement justification](https://www.maine.gov/dafs/bbm/procurementservices/sites/maine.gov.dafs.bbm.procurementservices/files/noi-docs/NOI%200520260328.pdf)
- [Nava's Pennsylvania announcement](https://www.navapbc.com/news/pennsylvania-snap-hr1)
- [Alabama 2014 RFP results](https://dhr.alabama.gov/wp-content/uploads/2019/08/2014_SNAP_Quality_RESULTS.pdf)
- [FNS/Westat state risk-assessment study](https://fns-prod.azureedge.us/sites/default/files/resource-files/snap-SRAFinalReport.pdf)

## Accuracy and prevention products

- **SAS Payment Integrity for Food Assistance:** SAS names Nevada DSS as a selected customer and reports $130,000 in monthly overpayments identified during the first two months. This is vendor-reported early activity, not independent proof of causal error-rate reduction and not the official sampled QC system.
- **Maximus Accuracy Assistant:** Advertised case navigation, compliance chat, and automated QA; no named state deployment or independent product outcome was established in the reviewed sources.
- **Gainwell HMS SNAP Integrity:** Advertised predictive analytics, data matching, and staff intervention; no named state deployment or independent outcome was established in the reviewed sources.
- **Kyyba KQC:** Advertised QC selection/review, reporting, and corrective-action workflow; the reviewed public page did not establish a named customer or independent outcomes.
- **Deloitte:** Claims that work for unnamed state clients enabled SNAP payment-error-rate reductions “up to 35%.” This is a company claim without named jurisdictions or an independent evaluation in the reviewed source.
- **PCG:** The Maine record is a process-improvement engagement, not evidence of a packaged software system.

These profiles supplement, rather than replace, the existing [QC Platform competitive assessment](../qc-platform-competitive-analysis.md) and its source ledger. The previously saved [competitive analysis PDF in Drive](https://drive.google.com/file/d/11VTZ2E8NnX0xMotR5RtnjYqjv0VvShrV/view?usp=drivesdk) contains additional vendor profiles, including Maximus, Gainwell, SAS, Kyyba, and Deloitte/PCG; check claims against primary sources before treating them as current deployments or outcomes.

Sources:
- [SAS Nevada announcement](https://www.sas.com/en_us/news/press-releases/2026/june/nevada-snap-payment-integrity.html)
- [Maximus Accuracy Assistant](https://maximus.com/news/maximus-launches-error-prevention-solution-for-state-supplemental-nutrition-assistance-programs-snap)
- [Gainwell SNAP Integrity](https://www.gainwelltechnologies.com/resources/news/gainwell-technologies-advances-snap-accuracy-with-predictive-analytics-and-data-intelligence)
- [Kyyba KQC](https://kyyba.com/solutions/platforms/kqc)
- [Deloitte SNAP accuracy claim](https://www.deloitte.com/us/en/about/press-room/deloitte-enables-states-to-strengthen-snap-accuracy.html)

## Existing adapters: do not conflate products or status

### QC Platform in this checkout

- The current QC Platform has generic **read-only** extract connectors for upload, local path, HTTPS GET, and a supplied read-only SFTP client. It has delimited, fixed-width, and JSON-lines readers, an agency-approved jurisdiction mapping, and independent recalculation.
- `settings/iee/composite-test.json` is marked `testOnly`. It is not an agency mapping.
- The QC Platform IEE path does not include a payment/EBT adapter or a verified live state-system feed in this checkout. The current corrective-action proof accepts manually entered payment amounts and an evidence reference.
- The extract's `agencyAllotmentCents` is the amount the agency certified/authorized for the case. It is not an observed issuance or transaction posting; the canonical extract has no field for those posted payments.
- The SFTP protocol adapter takes a client supplied by the agency; this repository does not ship a real SFTP client.

References: [QC Platform IEE adapter design](../../docs/IEE_ADAPTERS_DESIGN.md), `server/iee/connector.ts`, `server/iee/mapping.ts`, `server/iee/canonical.ts`, `server/iee/saved_extracts.ts`, and `settings/iee/composite-test.json`.

### JAWN IEE portfolio snapshot

The separate JAWN IEE artifact has 21 adapter files for 20 named state systems in the saved November 4, 2026 map. The captured inventory classifies 20 system entries in `analysis/jawnarch/harvest/backend-integrations.csv` as listed below. This is sibling-product evidence, not QC Platform runtime proof and not permission to copy code.

| Inventory status | Named adapter modules |
|---|---|
| **Configurable (3)** | CalSAWS; Illinois IES; Maryland MD THINK |
| **Simulated (1)** | Maryland Beacon |
| **Stub (16)** | Arizona DES-ONE; Colorado CBMS; Florida ACCESS; Georgia COMPASS; Maine ACES; Minnesota MAXIS; Missouri FAMIS; New Jersey TEPS; New Mexico ASPEN; New York WMS; North Carolina NC FAST; Ohio Benefits; Pennsylvania COMPASS; Texas TIERS; Virginia CommonHelp; Washington ACES |

“Configurable” means the captured code expects settings; it does not prove credentials, authorized access, a live endpoint, or successful case retrieval. “Stub” and “simulated” must not be described as working state integrations. The adapter names are research leads; verify system identity and current status against primary agency/vendor records before relying on them.

The related `other-repos-map.md` records an earlier JAWNmono1 snapshot with 20 state adapters classified as stubs. That repository is a separate, older lineage. Do not blend its statuses with the JAWN IEE snapshot above. These maps are repository/code inventories, not official confirmation of agency deployments.

References: [JAWN IEE system map](../../analysis/jawnarch/harvest/jawn-system-map.md), `analysis/jawnarch/harvest/other-repos-map.md`, and `analysis/jawnarch/harvest/backend-integrations.csv`.

### Payment/EBT adapters

- The captured JAWN IEE inventory lists Conduent, FIS, and NTT DATA EBT adapters as stubs. The Propel row is labeled “real” but its own inventory note says it returns stub data until settings are supplied; inspect source before calling it operational.
- The QC Platform inventory lists no payment/EBT adapter.
- EBT processor activity and integrated-eligibility benefit issuance are not interchangeable evidence sources. A future payment verification path must identify the record that establishes the actual issuance, not merely a case authorization or card balance.
- The summary counts in `analysis/jawnarch/harvest/backend-middleware.md` aggregate integration rows across copied artifacts. Do not interpret those totals as unique live state endpoints or deployed customer coverage.

## Correction-workflow evidence and limit

`research/rules-inventory/SNAP-REVIEW-TO-CORRECTION.md` records a generated October 2025 test case. Staff typed a fixture evidence reference and payment amounts; the tests exercised workflow logic, not a live ledger read. It does not establish actual agency payment verification. Keep the test history intact and do not treat it as production evidence.

## Research boundary and next use

Connected project documents, public research tools, the email/project records searched in this pass, and saved portfolio inventories did not reveal an authorized live agency payment ledger or a client. A client is not required to profile adapters. Further system research may map existing adapters to primary system specifications, but Task 69 does not seek real case records, payment data, or a live feed. Do not ask the owner to choose a client or treat test-fixture results as live payment verification.
