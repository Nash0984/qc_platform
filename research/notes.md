# Research Notes: QC Platform public-benefit and tax accuracy

**Status:** complete
**Depth:** Deep

## Plan

- **Question:** How should QC Platform compete as a white-label analytics service for public-benefit and tax-filing errors, with SNAP QC as its specialist module?
- **Scope:** U.S. public-benefit accuracy and quality control, tax filing and VITA tools, SNAP QC/BGL services, competitors, procurement/security expectations, current QC Platform capabilities, and verified sibling-code reuse. Exclude private deployments, unsupported accuracy claims, cross-tenant case-data pooling, and use of real household or taxpayer records.
- **Audience:** QC Platform product owner and engineering team.
- **Deliverable:** Sourced written report with positioning, product/competitor matrix, project boundaries, specific integration recommendations, evidence limits, and implementation priorities.

## Focus Areas

| # | Area | Status | Sources |
|---|---|---|---|
| 1 | Public-benefit accuracy and eligibility tools | complete | `cms-medicaid-tech-pledges`, `sas-social-benefit-integrity`, `maximus-launch`, `gainwell-integrity`, `deloitte-accuracy`, `aegis-medicaid-integrity`, `vimo-medicaid-express` |
| 2 | Tax filing accuracy and VITA software | complete | `irs-vita-site-coordinator-handbook`, `irs-taxslayer-2026-provider`, `irs-vita-quality-review`, `irs-publication-4299`, `irc-7216`, `sam-etsa-solicitation` |
| 3 | SNAP QC, BGL, and specialist alternatives | complete | `usda-qc`, `github-giannella-snap-qc`, `bgl-snap-qc-v270-release`, `bgl-snap-qc-delivery-lists-v270`, `kyyba-kqc`, `alpha-veritygov` |
| 4 | Government case-management vendors and procurement | complete | `usda-ptig`, `delaware-rfi`, `maine-procurement`, `texas-eligibility-support-rfp`, `guam-iee-rfp`, `section508-procurement-guide` |
| 5 | Predictive analytics, privacy, and model governance | complete | `nist-ai-rmf`, `nist-ai-monitoring`, `hhs-public-benefits-ai`, `irc-7216`, `irs-publication-4299` |
| 6 | QC Platform and sibling-product capability/provenance map | complete | Checked-out QC Platform code at `d4a3212f86c56f2a7c8701d2f8115d0a40e13259`; public GitHub main at `a648c15854a1ece720727159fc4665a963f85633`; static JAWN snapshots in repository harvests |

## Coverage Checklist

- [x] Which direct and adjacent products help agencies reduce eligibility/payment errors, and what is documented versus inferred?
- [x] Which tax-filing and VITA tools address filing accuracy, and where do they differ from government QC software?
- [x] Which BGL services and SNAP-specific assets fit the broader platform, and what jurisdiction coverage and validation limits apply?
- [x] What product capabilities are already implemented in QC Platform versus only described, seeded, or proposed?
- [x] Which sibling-repository capabilities offer useful reuse, and what exact transfer, license, compatibility, and data-boundary work would be required?
- [x] What shared platform services can span programs without treating SNAP, other benefits, and tax errors as interchangeable targets?
- [x] What privacy, security, audit, accessibility, and procurement expectations affect commercial reliability?
- [x] What specific product roadmap best differentiates the white-label service while keeping tenant data isolated?

## Findings Log

_[@key] markers reference sources in research/sources.json; they become numbered citations in the final report._

### Public-benefit accuracy and eligibility tools

The market has distinct product layers: SNAP QC and sampled review; eligibility-time prevention and payment integrity; Medicaid integrity or recertification tools; and integrated eligibility/case-management systems. Relevant public claims include Maximus Accuracy Assistant, Gainwell HMS SNAP Integrity, Deloitte SNAP services, SAS Payment Integrity for Social Benefits, Kyyba KQC, Alpha VerityGov Assure, AEGIS ISD, and Vimo. Official Medicaid vendor pledges, funding awards, RFIs, procurements, and vendor marketing are not evidence of accepted deployment or independent error-reduction results. Fraud/payment integrity, eligibility administration, and sampled QC should not be described as equivalent. Sources: [@maximus-launch], [@gainwell-integrity], [@deloitte-accuracy], [@sas-social-benefit-integrity], [@kyyba-kqc], [@alpha-veritygov], [@cms-medicaid-tech-pledges], [@aegis-medicaid-integrity], [@vimo-medicaid-express].

### Tax filing accuracy and VITA software

IRS materials state TaxSlayer is the VITA/TCE provider for filing season 2026 and require a certified human quality review of every VITA/TCE return by someone other than the preparer. TaxSlayer diagnostic/return-review and paid-preparer due-diligence functions are vendor-described features, not measured accuracy outcomes or substitutes for that second review. The IRS ETSA source is a solicitation for volunteer tax-preparation software/support, not a verified separate QC award. QSS is a program-level measure; its detailed publication was search-result-only and is not used to attribute outcomes to software. IRC §7216 and IRS Publication 4299 require a separately reviewed tax-data boundary. Sources: [@irs-vita-site-coordinator-handbook], [@irs-taxslayer-2026-provider], [@irs-vita-quality-review], [@taxslayer-return-review], [@sam-etsa-solicitation], [@irs-vita-quality-statistical-sample], [@irc-7216], [@irs-publication-4299].

### SNAP QC, BGL, and specialist alternatives

SNAP QC remains the specialist entry point. BGL's public portfolio includes workshops/technical assistance, viewers, rule-mining code, and workbook artifacts; it is not publicly documented as an always-on hosted predictive service. v2.7.0 lists 49 total GitHub assets: 47 state workbooks plus two archives. The delivery-list README describes 98 blended and 98 national-only CSVs across 49 state codes, with separate review-budget variants; these are different counts. The 47 visible workbooks omit Alaska, Hawaii, and Georgia; DC is also absent. The changelog's statement that workbooks exist for every state except DC and Georgia conflicts with the release inventory on AK/HI, and the public sources do not resolve it. The adapted BGL helper is narrow; no model pack or dataset was imported. Sources: [@bgl-snap-qc-resource-page], [@bgl-snap-qc-v270-release], [@bgl-snap-qc-delivery-lists-v270], [@bgl-snap-qc-v270-canonicalizer], [@kyyba-kqc], [@alpha-veritygov].

### Government case-management vendors and procurement

The reviewed evidence includes FY 2026 USDA PTIG awards, Delaware's manual-process QC RFI, Maine's consulting/process-improvement procurement, Texas eligibility-support services procurement, and Guam's planned integrated-eligibility replacement. They establish buyer needs and procurement activity in separate categories; they do not show QC Platform deployment or prove commercial analytics efficacy. Tax ETSA is likewise a software/support solicitation, not a tax QC award. Accessibility evidence, security controls, fit to specific state contracts, migration, and exit expectations should be part of a buyer package; no universal FedRAMP/GovRAMP requirement is inferred. Sources: [@usda-ptig], [@delaware-rfi], [@maine-procurement], [@texas-eligibility-support-rfp], [@guam-iee-rfp], [@section508-procurement-guide], [@sam-etsa-solicitation].

### Predictive analytics, privacy, and model governance

Shared platform infrastructure is sensible; shared labels or pooled records are not. SNAP payment-error review, Medicaid eligibility/claims, other public-benefit errors, and tax-return accuracy need separate target definitions, features, authoritative rules, sample designs, validation, and privacy approvals. Use within-tenant, within-program data by default, with explicit human review and no automated adverse action. NIST AI RMF and monitoring guidance are process references, not certification. Tax return information has distinct use/disclosure rules under §7216 and IRS guidance. Sources: [@nist-ai-rmf], [@nist-ai-monitoring], [@hhs-public-benefits-ai], [@irc-7216], [@irs-publication-4299].

### QC Platform and sibling-product capability/provenance map

The current checkout includes SNAP QC rules, case/reviewer workflows, sourced policy/manual chat, descriptive analytics, advisory second-look scoring and worklists, candidate rule training and publishing code, evidence preparation, fairness analysis, monitoring, and forecasting. The web application exposes evidence preparation, settings approval, scoring runs, and monitoring; the candidate trainer itself is a code capability, not a browser action identified in this review. Older readiness/parity reports contain stale status claims and are not used as current evidence. This report does not assert the absence of other program modules without a separate current code/runtime inventory. The product is white-label configured per agency/jurisdiction, not a shared pooled cross-state data service.

Sibling JAWN products remain separately scoped. Static audits identify potentially useful areas—CSV/REST adapters, source-to-rule coverage, and drift-monitor patterns—but require access to exact current source, license/ownership review, and compatibility/security tests before any selective adaptation. Other sibling model weights and workflow code are not approved for transfer; some are hand-set or flagged as unreliable. No sibling data, sessions, credentials, or code were merged. Public BGL source is a distinct external project; the current port is one typed helper. Public GitHub `main` still matches imported revision `a648c15854a1ece720727159fc4665a963f85633`; this checkout's report baseline is `d4a3212f86c56f2a7c8701d2f8115d0a40e13259`. This is a current-code assessment, not an instruction to revert. Sources: [@github-giannella-snap-qc], [@bgl-snap-qc-v270-canonicalizer].

## Evidence limits and unresolved external facts

- Competitor review is based on public sources, not live vendor demos, procurement pricing, private proposals, or customer references. Search-result-only sources are explicitly labeled and are not treated as full product evidence.
- No independent head-to-head outcome study or vendor-attributed reduction in errors was found in the reviewed source set; this bounded finding does not prove that none exists.
- Public BGL v2.7.0 release assets and delivery-list documentation use different jurisdiction denominators. Workbook availability for Alaska and Hawaii remains unexplained by public release notes.
- Public JAWN sibling code could not be refreshed or run; the recommendation is bounded to available dated static snapshots. Exact reuse rights remain unverified.
- The report does not certify legal compliance, tax return handling, accessibility, security authorization, or procurement eligibility. Those require current agency and legal review.
- No real household, benefit, or taxpayer records were accessed or used. This is a completed public-evidence and repository assessment; product expansion and any agency pilot require separate implementation and authorization.
