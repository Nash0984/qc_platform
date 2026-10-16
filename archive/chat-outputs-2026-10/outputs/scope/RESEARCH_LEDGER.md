# Research ledger

Every source touched for the scoping work, with what I actually did with it. Dated 2026-10-07. "Read" means page text was returned to me; "Snippet" means only a search result summary; "Blocked" means the fetch tool refused.

## Federal primary sources

| Source | Status | Used for |
|---|---|---|
| USDA press release 2026-06-24 (FY2025 PER) | Read | FY2025 PER 10.62% ($10.1B); FY2024 10.93% |
| H.R.1 (OBBBA) §10105 via secondary summaries and FNS pages | Read (secondary) | State cost-share bands from FFY2028; delay above 13.34%; admin match 50% → 25% on 2026-10-01. **Re-check against enrolled text before launch** |
| 7 CFR 275.21 | Read | 115 days from end of sample month; 125-day status; 10-day record request |
| 7 CFR 275.11 | Read | Annual sample minimums; monthly selection; no substitution |
| 7 CFR 275.16 | Read | Corrective action triggers (6% PER, 1% negative, 5% not complete). No deadline stated |
| 7 CFR 275.17 (Cornell LII) | Read (LII rendering; eCFR direct fetch robots-blocked) | State corrective action plan: semiannual updates May 1 / Nov 1; no day count |
| 7 CFR 275.23, 276.4 | Snippet | Liability and funding consequences — **not read in full; the "$10,000/case" claim is unverified** |
| QC Policy Memo 09-02 | Read | Four file types; verification ordered by element number; Handbook 310 section references |
| QC Policy Memo 17-01 (2016-12-30) | Read (summary) | No restriction on federal reviewer access; read-only roles expected |
| QC Policy Memo 23-03 | Snippet only | Not opened |
| FNS QC continuing-resolution QA memo | Snippet only | Not opened |
| GAO-24-107461 | Read | 50,000 state cases; ~25,000 federal re-reviews; 244 informal resolutions, 20 arbitrations (FY2023); federal rates higher in all but 3 states (FY2019) |
| FR 2026-08326 (FNS-380-1) | Read | OMB 0584-0299; 50,285 hours; 53 respondents |
| FR 2026-08325 (OMB 0584-0303) | Read | Nine QC components incl. FNS-74A / 74B |
| FR 2026-09935 (FNS-380 revision) | Read (prior session) | Form will change |
| Proposed rule FNS-2024-0030 | Read | Handbook 310 (Oct 2024) incorporated by reference |
| FNS payment-accuracy tips | Read | Pre-certification checklists, second-party review of new staff, cross-office meetings |
| FNS "fr-042926a" page | Blocked (provenance rule) | Could not confirm any "FNS-810/811" form name |
| Search for "FNS-810 / FNS-811" | Snippet | Returned no page naming them → treat as unverified |

## State documents

| Source | Status |
|---|---|
| Georgia corrective action plan (FFY2025) | Read |
| Florida DCF Monthly QC Report 9/1/26 | Read |
| Minnesota legislative request | Read |
| Colorado FFY24 PER and exposure | Read |
| Delaware RFP (QC data automation) | Partly read — page text only; no volumes or systems stated |
| Delaware DHSS RFI HSS-25-050 (.docx) | Binary; read in a prior session through another route |
| Maine, Alabama, Indiana, Michigan budget responses | Read via Digital Government Hub / Beeck Center (2026-06-29); Michigan source page returned only navigation |
| Pennsylvania Case Checker / document AI | Read (WFMZ news report, secondary) |
| DC browser extension | Read (news, secondary) |
| CDSS ACL 18-121 (California) | Snippet only — **not opened** |
| UC Davis CalFresh errors course | Snippet only — **not opened** |
| Sacramento County CalFresh management evaluation | Snippet only — **not opened** |
| Fox10 (food banks), NCSL statement, Wisconsin Examiner, Grocery Dive | Snippet only — **not opened** |
| `snap-per.joelmcclurg.ai` | Snippet only — **not opened** |

## Peers and vendors

| Source | Status |
|---|---|
| Nava: toolkit, evaluation, Pennsylvania contract, grant, Labs findings | Read |
| USDR SNAP Payment Accuracy Playbook (overview pages) | Read; **section pages Blocked** (provenance rule) |
| Code for America: Policy Navigator, payment-error guidance, policy-choices piece, work-requirements screener | Read |
| Public Consulting Group SNAP QC services page | Read |
| PolicyEngine `snap-qc-sim`, `snap-payment-error-rates` | Read |
| snapqcdata.net; Better Government Lab Error Viewer | Read (prior session) |
| Digital Government Hub risk-assessment summary | Read (summary page) |
| Mobbin screen search | Failed — "Mobbin MCP requires a paid plan" |

## Graham's uploaded material

See `REQUIREMENTS_TO_CODE.md` §E for the file-by-file coverage. Short version: 11 files read in full, ~11 in part, the database inventory workbook read for the QC tables, and ~165 files not yet read.

## Not done and why

- Direct eCFR fetch for 275.17: robots.txt blocks it. Verified through Cornell LII instead; re-check when convenient.
- No Firecrawl used (standing instruction).
- No Replit call made.
- USDR gitbook sections, Michigan, and the FNS page above were refused by the fetch tool; I did not route around the refusals.
