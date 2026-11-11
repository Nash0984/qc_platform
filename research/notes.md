# Research Notes: QC Platform public-benefit and tax accuracy

**Status:** researching
**Depth:** Deep

## Plan

- **Question:** How should QC Platform compete as a white-label analytics service for public-benefit and tax-filing errors, with SNAP QC as its specialist module?
- **Scope:** U.S. public-benefit accuracy and quality control, tax filing and VITA tools, SNAP QC/BGL services, competitors, procurement/security expectations, current QC Platform capabilities, and verified sibling-code reuse. Exclude private deployments, unsupported accuracy claims, cross-tenant case-data pooling, and use of real household or taxpayer records.
- **Audience:** QC Platform product owner and engineering team.
- **Deliverable:** Sourced written report with positioning, product/competitor matrix, project boundaries, specific integration recommendations, evidence limits, and implementation priorities.

## Focus Areas

| # | Area | Status | Sources |
|---|---|---|---|
| 1 | Public-benefit accuracy and eligibility tools | pending | -- |
| 2 | Tax filing accuracy and VITA software | pending | -- |
| 3 | SNAP QC, BGL, and specialist alternatives | pending | Existing SNAP report and new sources |
| 4 | Government case-management vendors and procurement | pending | Existing SNAP report and new sources |
| 5 | Predictive analytics, privacy, and model governance | pending | -- |
| 6 | QC Platform and sibling-product capability/provenance map | pending | Current checked-out code and existing sibling snapshots |

## Coverage Checklist

- [ ] Which direct and adjacent products help agencies reduce eligibility/payment errors, and what is documented versus inferred?
- [ ] Which tax-filing and VITA tools address filing accuracy, and where do they differ from government QC software?
- [ ] Which BGL services and SNAP-specific assets fit the broader platform, and what jurisdiction coverage and validation limits apply?
- [ ] What product capabilities are already implemented in QC Platform versus only described, seeded, or proposed?
- [ ] Which sibling-repository capabilities offer useful reuse, and what exact transfer, license, compatibility, and data-boundary work would be required?
- [ ] What shared platform services can span programs without treating SNAP, other benefits, and tax errors as interchangeable targets?
- [ ] What privacy, security, audit, accessibility, and procurement expectations affect commercial reliability?
- [ ] What specific product roadmap best differentiates the white-label service while keeping tenant data isolated?

## Findings Log

_[@key] markers reference sources in research/sources.json; they become numbered citations in the final report._

### Public-benefit accuracy and eligibility tools

[Research pending]

### Tax filing accuracy and VITA software

[Research pending]

### SNAP QC, BGL, and specialist alternatives

[Existing SNAP findings will be incorporated and extended with jurisdiction-coverage evidence.]

### Government case-management vendors and procurement

[Existing SNAP findings will be incorporated and extended across benefits and tax workflows.]

### Predictive analytics, privacy, and model governance

[Research pending]

### QC Platform and sibling-product capability/provenance map

[Current code and existing repository audits will be checked against the broader product scope.]

## Conflicts & Open Questions

- The checked-out product is configured for one jurisdiction or Federal-only per deployment; a white-label multi-jurisdiction product must not be described as a single pooled case-data service.
- BGL materials describe several different artifacts: website workbooks, rule outputs in the pinned code release, training/evaluation tools, and reporting viewers. Their coverage and readiness must be stated separately.
- SNAP QC outcomes, other public-benefit eligibility errors, and tax-preparation errors have different targets, feature sets, governing rules, and privacy boundaries; a common ML platform does not make these labels interchangeable.
- The current JAWN sibling audit is static and bounded to named snapshots; no live sibling repo refresh or transfer is established.

## Gaps

- Fill each focus area with primary government or product sources, then cross-check the major capability claims.
- Confirm BGL jurisdiction coverage from the pinned release and distinguish it from the website's workbook count.
- Treat any model-performance figures without reproducible source runs as historical, unverified context rather than product proof.
- Do not use real household, benefit, or taxpayer records; rely on repository evidence and synthetic tests only.
