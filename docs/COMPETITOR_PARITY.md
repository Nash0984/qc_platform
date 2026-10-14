# Competitor parity

Basis: public vendor and government material gathered earlier in this project (Maximus Accuracy Assistant, Gainwell/HMS, Deloitte, Conduent VeriSight, PCG, Delaware RFI HSS-25-050, USDR guidance). No vendor product was used hands-on and no vendor pricing is known, so "competitor offers" means "publicly claimed". Treat each row as a lead to confirm in demos or RFP responses.

Legend: Built = works in this repo (tested or browser-checked). Partial = exists, thin. Not built.

| Capability publicly offered in this market | Here | Notes |
|---|---|---|
| Handbook 310 case workflow with stage gates | Built | Steps 211-217 mapped; gates enforced server-side |
| FNS-380 computation, variance, allotment comparison | Built | Lines 1-34 ported; benefit tables are placeholders |
| Handbook finding/element/nature/cause/discovery codes | Built | Extracted from the earlier workbench; unverified against current Handbook appendix |
| 115-day disposition tracking | Built | Clock and overdue chips |
| Second-party review and supervisor clearance | Built | Items 23/24, SoD, step-up |
| Risk-based case prioritisation / error-prone profiles | Partial | Services for a transparent rule-list screen exist (slices 1 to 5) but no routes or screens yet; untrained, not back-tested; a human accepts or rejects with a reason. Competitors claim ML; no labelled data exists here to train |
| Federal upload to SNAP-QCS | Partial | Variable-length file built from public schema; layout, dates, code lists unverified; no federal connection |
| Role-based access, SSO | Built | Roles are config; OIDC tested, SAML untested |
| MFA, passkeys | Built | TOTP, WebAuthn, recovery codes |
| Audit trail | Built | Hash-chained, DB-immutable, verifiable |
| Statewide analytics and error trends | Partial | Post-transmission only (per Memo 16-02); basic cuts |
| Corrective action tracking | Partial | Create/track; no workflow reminders |
| Integration with eligibility system | Partial | Open intake API + API keys; no real IES adapter (needs a spec) |
| Federal re-review / arbitration support | Partial | Dispute gate and records; no federal-side exchange |
| Comparison II (case-and-procedural / negative) | Not built | FNS-245 and Comparison II sections |
| Full FNS-380-1 (72 items) data entry | Partial | Core items only |
| Case-file document management (upload, order per Memo 09-02) | Not built | |
| Sampling (draw and stratify monthly samples) | Not built | Needs state sampling plan |
| Reviewer scheduling, workload balancing | Partial | Manual assign; unit workload view |
| Notifications/email | Not built | |
| Reporting suite (FNS-310 style summaries, exports) | Partial | |
| Accessibility audit, localisation | Not built | UI uses semantic markup/labels, no formal audit |
| Hosting, FedRAMP/StateRAMP, DR | Not built | Hosting deferred by Graham |

## Where this is designed to beat the field
1. Every duty, gate, role and word is tenant config with a public source, so a state can retitle and reshape without a code change.
2. The system structurally cannot make a finding: HG-1..6 have `systemMayDecide=false`, enforced at config load and in the policy engine.
3. Metrics deliberately exclude reviewer error counts (Memo 16-02 undercounting incentive).
4. Open intake API plus sidecar mode, no write-back to the IES.
5. Verifiable audit chain.
These are design claims; they are not yet proven against a live state.
