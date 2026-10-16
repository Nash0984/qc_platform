# Integrated eligibility system (IES) pattern — what the public record shows

Source set: Digital Government Hub documents fetched 6 Oct 2026. Only what I could read is stated; gaps are listed at the end.

## 1. What the Hub actually holds
- A reference library, not an RFP archive. Its procurement topic page lists guidance (GSA/18F de-risking guide, agile solicitation guide, Full Frame contracting toolkit, NASPO modular procurement primer) and no state IES RFPs.
- The one real IES-scale solicitation document found: **Louisiana Dept. of Health, Bureau of Health Services Financing, RFI for eligibility and case management systems, 29 Sep 2025** (responses due 31 Oct 2025; 35 vendor questions).
- Hub also hosts: seven-state interview study (24 leaders, summer 2025, states anonymised); Washington IEE Modernization Roadmap (2022, six agencies, PDF "Appendix D"); Iowa MEME RFI and Minnesota MES RFI (video background only); 18F eligibility-rules-service and reusable SNAP API (GitHub, 2020).

## 2. The pattern (verified from those documents)
| Layer | What states ask for | Source |
|---|---|---|
| Programs in one system | SNAP, Medicaid (MAGI and non-MAGI), CHIP, TANF-type cash, LTC, HCBS waivers, disaster SNAP, plus others | Louisiana RFI |
| Architecture | "Unified or component-based"; configuration over customisation; low-code; portals, verification and rules engine separable | Louisiana RFI; seven-state study (modular, independently callable rules engine) |
| Rules | "Rules as Code" with configurable business logic | Louisiana RFI |
| Integration | "Open APIs, data standards (NIEM, HL7 FHIR), or event-driven design"; Federal Data Services Hub; state enterprise SSO | Louisiana RFI |
| Identity | IAL2 and AAL2 | Louisiana RFI |
| Security / hosting | Fully cloud; encryption in transit and at rest; HIPAA, IRS 1075, NIST; FedRAMP; HA and DR | Louisiana RFI |
| QC / reporting | "Robust tracking and reporting on SNAP Error Rates"; fraud/waste/abuse analytics and dashboards | Louisiana RFI |
| Reality on the ground | Large legacy monoliths; "bits and pieces … strung together with human glue"; manual wage re-entry; frontends integrated but backends not | Seven-state study |
| Market / funding | Handful of entrenched vendors (study cites Deloitte in 25 states); CMS 90/10 rules constrained one state's rules-engine purchase | Seven-state study |

## 3. What this means for the sidecar
1. **Two real integration surfaces exist today:** (a) batch/extract, because many backends are still fragmented, and (b) APIs/events where a state has modernised. The sidecar's adapters should be exactly these two, with SSO.
2. **Design to the standards states themselves are asking for:** OpenAPI/REST, NIEM-aligned field names, FHIR where Medicaid data is involved, OIDC/SAML SSO at IAL2/AAL2, FedRAMP-class hosting, IRS 1075 handling of federal tax information.
3. **QC is named as a requirement but not specified.** Louisiana asks for error-rate tracking, with no case-review workflow. That is the opening for a sidecar and also the reason it must not depend on an IES QC module existing.
4. **Rules-as-code engines are being bought separately.** The workbench's computation sheet should stay a thin, swappable module that can call a state's engine when one exists.
5. **Procurement is modular.** A QC sidecar fits a small-scope, modular award; state it as a separable component with its own read-only data contract.

## 4. Gaps (not found; need your sources)
- Any full state IES RFP/contract with interface specifications (Hub copies are RFIs, videos or summaries). The Washington roadmap PDF and the 18F repo were not read in detail.
- State QC-module requirements beyond Louisiana's one line (Delaware's RFI is the only detailed one so far).
- Vendor API documentation for any specific IES.
- Federal approval/funding rules (APD, 90/10, MES conditions): the Hub documents mention them but do not state them. Not verified here.

## 5. Draft target dates — by coverage, general only
Dates are planning intent, not commitments; none depends on a state having agreed to anything.
| Wave | Target | Coverage goal | Gate to leave the wave |
|---|---|---|---|
| 0 Foundation | Q4 2026 | Workbench on synthetic data; parameter packs for threshold/COLA/SUA replaced with verified values | Appendix A thresholds and COLA tables supplied and loaded |
| 1 Sidecar pilot | Q1–Q2 2027 | One to three states, extract-based | State supplies de-identified extract; state parameter pack verified; reviewer feedback |
| 2 Sidecar breadth | H2 2027 | States with file-extract access; coverage matrix moves from 0 verified to the first verified set | Per-state verification checklist passed |
| 3 Embedded | 2028 | Read-only embedded launch in one IES family | An IES vendor integration spec in hand; security review |
| 4 Wide coverage | 2028+ | Remaining jurisdictions in order of QC caseload and data access | — |
Ordering inside waves follows coverage: how many states share one extract format or one IES vendor, then caseload size.
