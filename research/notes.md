# Research Notes: QC Platform competitive analysis

**Status:** complete
**Depth:** Standard

## Plan

- **Question:** Which alternatives compete for SNAP QC work, where does QC Platform lead or lag, and which changes would most improve buyer value?
- **Scope:** Whole product: case review, rules, sampling, reporting, workflow, integrations, security, usability, support and AI; exclude unsupported claims about private vendor deployments.
- **Audience:** QC Platform product owner and engineering team.
- **Deliverable:** Sourced written report with a feature matrix, positioning, evidence limits and prioritized product actions.

## Focus Areas

| # | Area | Status | Sources |
|---|---|---|---|
| 1 | Direct SNAP QC vendors and products | done | 10 unique; vendor pages and government context |
| 2 | Federal workflow, forms and regulatory change | done | 9 unique; regulations, handbook, USDA and Federal Register |
| 3 | Adjacent state case-management alternatives | done | 9 unique; state procurement, awards and vendor context |
| 4 | Security, interoperability and implementation expectations | done | 8 unique; federal/state standards and program guidance |
| 5 | QC Platform strengths, gaps and buyer-value priorities | done | repository docs and code paths; public alternatives above |

## Coverage Checklist

- [x] Which named products directly address SNAP QC, and what do they publicly claim?
- [x] Which parts of the QC workflow are already covered by the federal SNAP-QCS and official forms?
- [x] What can states build or buy from adjacent eligibility/case-management vendors instead?
- [x] Which security, integration and implementation requirements matter to government buyers?
- [x] Where does QC Platform have evidenced differentiation, and where is it only an unproven design claim?
- [x] Which product gaps most affect readiness, buyer value or competitive differentiation?

## Findings Log

_[@key] markers are the draft citation keys; the report renders them as numbered links._

### Direct SNAP QC vendors and products

- The nearest direct target is now a state-funded Alaska QC case-management/reporting project; the federal award does not name a vendor. [@usda-ptig]
- Maximus Accuracy Assistant and Gainwell HMS SNAP Integrity publicly describe prediction, data matching and in-process error prevention, not a proven end-to-end sampled-case QC replacement. [@maximus-launch] [@gainwell-integrity]
- Deloitte publicly markets quality checks, interview support, risk assessment, document verification and consulting; the published material does not identify product-specific deployment or outcomes. [@deloitte-accuracy]
- PCG's verified examples are consulting/process improvement and a state-specific engagement, not evidence of a packaged QC SaaS product. [@maine-procurement] [@pcg-snap]
- Conduent VeriSight is identity/payment-account/fraud validation and should not be compared as a full QC case-management system. [@conduent-verisight]
- Public state documents also confirm manual tools and procurement interest remain real alternatives. [@delaware-rfi] [@maine-procurement]

### Federal workflow, forms and regulatory change

- 7 CFR Part 275 governs state QC review, approved sampling, case disposition, reporting, and corrective action; it is not a vendor product specification. [@ecfr-275] [@usda-qc]
- Handbook 310 PM 26-06 (September 17, 2026) is a material current change: it modernizes the handbook and aligns sections to H.R. 1; its requirements apply immediately according to the memo. [@fna-pm-2606]
- The FNS-380-1 notice was a request to revise the form with an indicated September 30, 2026 expiration; it does not establish subsequent OMB approval. [@fns-380-notice]
- SNAP-QCS submission technical requirements and test-upload access remain unverified in the public materials reviewed. [@delaware-rfi] [@ecfr-275]

### Adjacent state case-management alternatives

- Alaska's funded work explicitly targets integrated QC workflow, case management, dashboards, reports and corrective action to replace manual tracking. [@usda-ptig]
- Delaware's 2025 RFI sought end-to-end automation, assignment, reminders, mailings, security, integrations, reporting and implementation pricing; it was not an award. [@delaware-rfi]
- Maine documents a PCG process-improvement engagement and planned state-owned SharePoint/flat-file path, illustrating services-plus-internal-tool and build-yourself alternatives. [@maine-procurement]
- Federal grant funding could fund QC technology and operations; FY2026 awards included Alaska QC workflow modernization and a North Carolina predictive risk model. [@usda-ptig]

### Security, interoperability and implementation expectations

- SNAP system security responsibilities, Section 508 acquisition guidance and USDA data-exchange practices are relevant evidence, but applicability depends on each state's law, award and contract. [@cfr277-security] [@section508-buy] [@snap-ldp]
- No universal FedRAMP requirement, QC API, or one required data-transfer protocol for every state QC system was established. [@cfr277-security] [@snap-ldp]
- Public buyer evidence asks for integration, information security, accessibility, references, reporting, hosting/test environments, support and pricing; the current repo lacks deployment-ready proof for several. [@delaware-rfi] [@section508-buy]

### QC Platform strengths, gaps and buyer-value priorities

- The code supports a QC workflow, rule-driven calculations, role separation, case audit trail, corrective-action tracking and policy chat; product parity is based on the checked-out code, not vendor hands-on use.
- The actual QC sample is loaded rather than drawn in the application; SNAP-QCS export format is explicitly unverified; integration config has no production-system mapping; FNS-380-1 coverage is partial. [repository: `server/domain/sample_service.ts`, `server/export/snapqcs.ts`, `settings/iee/composite-test.json`, `docs/COMPETITOR_PARITY.md`]
- The README identifies a working prototype, synthetic data, unverified placeholder rule values and a not-for-production status. [repository: `README.md`]
- The repository already contains extracted FY 2027 FNA Handbook 310 text and identifies it as updated through PM 26-06. The gap is not absence of the source; this review did not verify every PM 26-06 change against active rule records, tests and screens. [repository: `settings/sources/fna-handbook-310-2026.txt`, `settings/sources/manifest.json`]
- FNS-380-1 remains a current-version/OMB-approval question: the local manifest identifies a source copy with an OMB expiration of 2026-09-30, while the April 2026 Federal Register notice was a request for comments. [@fns-380-notice] [@fns-380-form]
- The most defensible positioning is auditable, human-governed QC operations with rule-linked calculations, not a claim of being the best platform or a proven AI model.
- Biggest product actions: trace every PM 26-06 revision to rule records, tests and screens; confirm current approved FNS-380-1; close QC sample-draw and complete-form gaps; pass SNAP-QCS test upload; prove a real read-only eligibility mapping; publish deployment/security/accessibility evidence; measure turnaround and reviewer workload in a pilot.

## Conflicts & Open Questions

- Public vendor marketing describes capabilities but does not establish state deployments, procurement terms, measured outcomes or parity at the feature level.
- The Alaska award establishes funded state intent, not an implementation, product vendor or successful production outcome.
- Maine's documented PCG contract is services/process improvement, not a software license; its future SharePoint migration is an option, not a completed project.
- The current handbook text is present in the repository, but this review did not prove the operational implementation of all changed sections; current exact form and OMB approval status need agency verification before real-data use.
- Vendor pricing and independent comparative outcomes were not public in the sources reviewed.
- Distinguish SNAP-QCS (federal data collection/reporting) from a state QC case-management product.

## Gaps

- Confirm implementation status, procurement and outcomes for Alaska's funded QC system.
- Trace every PM 26-06 revision to active rules/tests/screens and confirm the current FNS-380-1 / OMB approval before real-data use.
- Obtain live state references, awards, service levels and total cost for packaged vendors; the public evidence did not settle these.

## Deliverable and QA

- `research/qc-platform-competitive-analysis.md` contains the cited written report and 15 numbered public-source references.
- `research/sources.json` registers 21 unique evidence sources; all 15 source keys used in the report resolved.
- The PDF is 7 A4 pages; extracted text was checked for readable content, and inline citations render as short reference numbers.
- The browser preview is a self-contained React page with a responsive contents rail, section navigation, printable layout and linked references.
- Generated PDF and HTML outputs are kept in the ignored `generated-artifacts/` directory; source report and source notes remain in `research/`.
