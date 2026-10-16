# findings-D1: JAWN (Replit) uploads vs qc-platform
Nothing here is verified. Every value is "what the source claims". qc-platform was read-only; no tests run.
Scratch outputs: scratchpad/{jawn_per.json, jawn_state_sua.json, state_snap_rules_dump.txt, urls_iee.txt, wc_find.txt, wb/*.txt (377 sheets), pdft/p*.txt, unz/*}.

## 0. Coverage honesty
Read in detail: master_source_register.csv; works-cited bundle (README/MANIFEST/decisions/open_items/samples); DB inventory xlsx (core sheets); intake-registry zips; QC folders (snapErrorRates.ts, snapNationalHistory.ts, listings); jawn-iee/source code (seedStateSnapOptions.ts, seedProgramParameters.ts, ontology state SNAP JSONs); 377-sheet workbook (COVER, EXT_VERIFY*, defect sheets, Cross_Layer_Contradiction_Log head, State_SNAP_Options head).
Only skimmed / listed: a42fcf0d (288 sheets), 0b8f52e7 (19 sheets), 21 policy PDFs (word counts + URL harvest only), 207 screenshots (listed only; two reportedly show Replit Secrets - NO values recorded), API_CONTRACT.md, Sept QC cap sweeps/unifiedRiskEngine, openapi.json.
Unread sheets in wb/: Jurisdiction_SNAP_TANF_Config, SNAP_Policy_Registry, FNS_State_Options_Detail, Program_Parameters, Jurisdiction_Citations, Other_Citations, Live_DB_Dump_Findings, QC_Case_Review_Findings, TANF_State_Need_Standards, SNAP_QC_CART_Trees_Summary, jawn_qc_Policy_Thresholds.

## 1. master_source_register.csv (f89f4b2a) - 11 rows, ALL status=resolved
It is a research-provenance register, NOT a rules source. No URLs: only [web:N] tokens, plus F-/T-/A- ids. No CA/ME/MO/AZ/MD/IL rows. No utility-allowance notices.
| id | topic | tokens | effective |
|S-001| FNS Handbook 310 | web:4 | 2025-11-01 (verified 2026-08-04) |
|S-002| SNAP State Options Report 16th ed | web:189 | 2024-06-01 |
|S-003| NY SSL s95 + OTDA SNAP Source Book | web:220,218,243 | 2025-08-21 |
|S-004| NYC HRA SNAP FAQ / recert | web:255,261,260 | 2026-03-18 |
|S-005| Tribal consultation, SNAP E&T | web:217,221,227,238 | 2022-09-13 |
|S-006| Puerto Rico NAP / FNA s19 | web:233,231,237,240 | - |
|S-007| DC SNAP policy | web:203,209,210,215 | 2021-02-01 |
|S-008| NJ IEVS and SNAP QC | web:24,25 | 2003-12-31 |
|S-009| PA SNAP QC guidance | web:25 | 2025-05-04 |
|S-010| Virginia SNAP manual | web:13 | 2025-05-31 |
|S-011| methodology/support | web:171..183 | - |
Use: only as a pointer list of topics JAWN researched (NY/NYC, VA, PA, NJ, DC, PR). Cannot be cited.

## 2. Primary-source URLs / notice numbers actually present
No FFY2027 utility-allowance notice numbers exist anywhere in the 17 files. Only memo-like ids: MD DHS AT 26-05 (SUA/HCSUA/phone Oct 1 2025, claimed), NY OTDA 16-ADM-06 (BBCE tiers), CA ACL 14-92, 14-100, 15-28 (in policy PDFs), FNS-380 Federal Register 2026-09935 (2026-05-18; comment request only).
URLs (from code + PDFs; domain-level mostly; unverified):
- https://www.fns.usda.gov/snap/admin/sua-fy26 ; .../snap/eligibility/deduction/standard-utility-allowances (and /implementation-m...) ; https://www.fna.usda.gov/snap/recipient/eligibility (cited as source of FY26 limits)
- FNS QC: https://www.fns.usda.gov/snap/qc/per , /snap/qc/annual-reports , /snap/qc-error-rate-announcements-fy-2020-2021 ; PDFs on fns-prod.azureedge.us: snap-fy22-qc-payment-error-rate.pdf, snap-fy23-qc-payment-error-rate.pdf, snap-fy24QC-PER.pdf, snap-qc-annualreportfy23.pdf, snap-qc-caper-fy12/fy14.pdf, QCPM23-01, snap-16th-state-options-report-jun*.pdf ; https://www.fna.usda.gov/sites/default/files/resource-files/snap-qcfy25-per.pdf (code pattern)
- MD: https://dhs.maryland.gov/business-center/documents/transmittals/ (Action Transmittals), /supplemental-nutrition-assistance-program/, /office-of-home-energy-programs/ , OHEP-Operations-Manual.pdf
- CA: https://www.cdss.ca.gov/inforesources/letters-regulations/... (MPP), .../lettersnotices/entres/getinfo/acl/2014/14-92.pdf, 14-100.pdf, 2015/15-28.pdf
- VA: https://www.dss.virginia.gov/benefit/snap.cgi , /geninfo/manuals.cgi
- PA: http://services.dpw.state.pa.us/oimpolicymanuals/snap/index.htm (+578_Verification_Requirements, 500_OpsMemos_PolicyClarifications), https://www.pa.gov/agencies/dhs/resources/snap/snap-policies-procedures
- DE: https://regulations.delaware.gov/AdminCode/title16/1000/1500/1501.shtml
- NY/NYC: otda.ny.gov, nyc.gov/hra (domain level in code). Regs cited: 18 NYCRR 387.12.
- No specific URL found for ME, MO, AZ, IL, NJ (only reg cites: 10-144 CMR Ch.301; 13 CSR 40-2.010; A.A.C. R6-12-101; 89 Ill. Admin. Code 121; N.J.A.C. 10:87).
Reg citations in seedStateSnapOptions.ts: 18 NYCRR 387.12; COMAR 07.03.17; 7 CCR 63-502.11; 22VAC40-295-40; 16 Del. Admin. C. 9000.

## 3. State values vs qc-platform (MATCH / DIFFERS / NEW)
Source quality caveat: seedStateSnapOptions.ts says "via snapscreener.com @verified 2026-07-15" (secondary aggregator) yet the workbook labels rows "TIER-0 DIRECT". NJ, DC, RI are inflation-estimated; AK/HI/territories unverified. Treat as leads only.
Federal FY2026 (JAWN) MATCH platform: max allotments 298/546/785/994/1183/1421/1571/1789; std deductions 209/223/261/299; shelter cap 744; min benefit 24; tolerance $58; medical threshold 35; assets 3000/4500; 130% gross hh1 1696.
FY2027: JAWN has NO values (zero stub "not yet published"). Platform has them. NEW to JAWN, not to platform.
Utility / BBCE:
| item | JAWN | platform | verdict |
| NY hcsua (rest) | 877 | 877 | MATCH |
| NYC hcsua | 1062 | 1062 | MATCH |
| NY Nassau/Suffolk hcsua | 988 | 988 | MATCH |
| NY phone | 32 | 32 | MATCH |
| NY sua | 553 ("$553") | 355 | DIFFERS (digit transposition suspected in JAWN) |
| NYC sua | 553 | 419 | DIFFERS |
| MD hcsua / phone | 572 / 40 | 572 / 40 | MATCH |
| MD sua | 557 (seed); ontology JSON 431; JAWN comment: 350 was no-heat LUA "corrected" | 350 | DIFFERS, three JAWN values, unresolved; all cite AT 26-05 |
| CA hcsua/sua/phone | 663/170/20 | 663/170/20 | MATCH |
| AZ hcsua t1/t2, sua t1, phone | 323/438, 149, 44 | same | MATCH |
| AZ sua tier 2 | 201 | not checked | NEW-ish |
| BBCE CA/DE/MD/PA/VA | 200 | 200 | MATCH |
| BBCE NJ | 185 | 185 | MATCH |
| BBCE IL | 165 | 165 | MATCH |
| BBCE AZ | 185 | 200 | DIFFERS |
| BBCE ME | 185 | 200 | DIFFERS |
| NY BBCE | not in JAWN JSON | in platform | - |
NEW (JAWN claims, platform has none): PA sua 488 / hcsua 857 / phone 107; VA hcsua 375 (1-3p) / 476 (4+) / phone 54, no basic SUA; IL sua 45 / hcsua 546 (a prior 429 noted); NJ 514/532/50; ME 5.00?/1096/57 (parsed 500/109600/5700 cents - ME sua looks odd); MO 373/508/43; DE 369/543/44; also UT, IN, MI, DC, NM, etc. BBCE: AK,CO,DC,HI,MA,MI,MT,ND,RI,WA 200; NH,RI,VT 185; NM 165; IN 130; none: GA,ID,NC,SD,TN,UT,WY. Full parse in jawn_state_sua.json.
Other DIFFERS: additional-person allotment JAWN 224 vs platform 218 (1789-1571=218, JAWN wrong). JAWN tolerance history FY2011-21 differs from platform (matches only FY2022-26: 48/54/56/57/58).
State payment error rates (JAWN snapErrorRates.ts, 265 entries) vs platform snap-state-error-rates.json (FY2022-25): 150 MATCH, 9 DIFFERS, 106 NEW (FY2020/21, which FNA says cannot be established; platform treats as unsupported).
DIFFERS (JAWN vs platform): VA FY22 9.19/9.34, FY23 11.7/9.86; WA 7.78/9.33, 11.0/6.74; WI 4.62/4.39, 4.2/5.15; WV FY22 5.68/9.35; WY 5.42/4.3, 5.0/5.19. Workbook EXT_VERIFY says platform-style (seedImproperPaymentRates.ts) matches USDA FY23 for 49/53 and old snapErrorRates.ts for 0/53. => platform values favoured, JAWN W-state values are known approximations.
National PER: JAWN FY22 11.54, FY23 11.68, FY24 10.93; FY25 null "not published" - contradicts works-cited finding that USDA published 10.62% on 2026-06-24 (platform already has it). JAWN FY2013-19 values (3.2/3.66/.../7.71/7.35/9.01) look wrong; do not import.
OBBBA cost share <6/6-8/8-10/>=10 -> 0/5/10/15%, from FY2028, admin share 25% FY2027: consistent with platform. JAWN cites "H.R.1 s2(b)-(c)"; its own workbook says s10105 is right. Workbook also says Murkowski exemption runs through FY2030 and FY2029+ rolling 3-yr lookback not implemented.

## 4. Database inventory (PG 16.10, snapshot 2026-10-02)
15 non-template DBs, ~363 MiB, 31 schemas, 518 sequences, 1,168 tables, 68 populated, 1,100 empty, 1,028 rows total, 0 views. Owner says greenfield, never had a live client.
Rows: heliumdb 659 (26/567 tables); jawn_iee 205 (14/496); jawn_qc 119 (5/15); jawn_policy_reference 14 (10/10); jawn_vita_efile_diy 24; jawn_vita 3; jawn_canvas 2; jawn_architecture_review 2; others 0.
Biggest: audit_logs 300 (264 AUDIT_PURGE); case_transition_rules 104; qc_policy_control_thresholds 86; corrective_action_plans 39; case_status_machine_map 29; __drizzle_migrations 20/27; users 18/2.
EMPTY in jawn_iee (so no rule data to harvest): formal_rules, rac_rules, program_parameters, snap_allotments, snap_deductions, snap_asset_limits, standard_utility_allowances, federal_poverty_levels, qc_reviews, qc_error_elements, fns_error_reports, prediction_history, solver_runs.
Only reference rows: jawn_policy_reference 3 FY2026 SNAP limits: std deduction 223, gross limit hh4 3483 (corrected from 2680, a transcription error, 2026-10-01), max allotment hh4 994; eff 2025-10-01 exp 2026-10-01; src fna.usda.gov/snap/recipient/eligibility; approval JPR-APPROVAL-2026-09-16-SNAP-FY26.
qc_policy_control_thresholds (86 rows, 2026-09-10) is stale/wrong: std_deduction 19800/21900/25600/29200 cents (FY2025-or-older); fpl_130 hh1 163150 (flagged wrong); fpl_100 hh1 121500 (2023); SSI FBR 94300 (invalid). Do not import.
Runtime role can SELECT only 18/496 tables. jawn_qc has extra 0008 migration marker; 25/27 jawn_iee migrations match SHA256.

## 5. QC synthetic dataset (qc_synthetic_harmonized_v2_FFY2022-2025.xlsx, ART-002; file itself NOT supplied - described by bundle)
Sheets: annual_summary; active_errors (544 cases); caper_errors (638); label_map; fns_coded_FFY24_25 (226); reconcile_pdf_vs_xlsx; dict_element/nature/discovery/occurred/action; personnel_summary; notes.
Dollar error rates recomputed: FFY22 28.5%, FFY23 14.9%, FFY24 12.7%, FFY25 12.3% (partial).
Error cases ONLY, no clean cases -> cannot train/score a classifier (F-0018). FFY24: PDF vs xlsx differ on 21 shared reviews, 8 xlsx-only (F-0019). 79 raw label spellings -> 3 finding types (F-0020). Code dictionaries derived from PDF only.
Also: JAWN QC sidecar = CART-tree error prediction, 61 SNAP default gate weights; June->Sept QC module: 50 shared files, 44 differ, 25 Sept-only; 17 evaluation/synthetic tables all 0 rows.

## 6. Design ideas worth adopting
- DEC-007: ports/adapters, effective-dated parameters, fail-closed, proof trail, approval gate, source-tier tags (TIER-0 DIRECT / PRE-M / EXTERNALLY VERIFIED).
- DEC-010: show "unknown", show engine disagreement, executable tests not an AI judge.
- Open items OI-011..014 as a ready verification checklist (FNS-380, $58 tolerance, 273.9(d) numbering, stale state constants).
- Adversarial external-verification sheets (EXT_VERIFY_*) as a pattern: each constant gets claim / external value / verdict.
- Corrective-action-plan deadline alerts (CAP_APPROACHING_DEADLINE) and case_transition_rules state machine.
- Document staleness windows: income 30d, utility/residence 90d (MD 30, PA 60), tax docs 730d (JAWN claims; unverified).

## 7. Things that look wrong in JAWN (do not copy)
- Stale FY2025 std deductions 198/219/244 in 5 places; THRIFTY_FOOD_PLAN_2026 holds FY2025 numbers; SNAP_MINIMUM_BENEFIT 23; shelter cap 624 in ontology JSON; QC engine allotment table is FY2025.
- Three error tolerances ($25, $58, none); fns_variance_threshold 5800 dated 2023-10-01.
- Additional-person allotment 224 (should be 218).
- CTC phaseout 50 vs 5000 (100x error); TANF time limits contradict across files (AZ 12 vs 24, CO 48 vs 60, GA, MA, NC); duplicate axiom ids (6); MD OHEP under 3 codes.
- Three SNAP calculators disagree on rounding (ceil/floor/round). Z3 skips unmatched rules; circuit-breaker fallback may return SAT where Z3 returns UNSAT; riskScorer requiresHitlReview constant false; 8 frontend endpoints lack backend routes.
- ABAWD waivers mislabeled section_1115; hours asserted as 20/wk and 80/mo.
- Evidence-tier labeling inflated: aggregator-sourced rows tagged TIER-0 DIRECT.
- Security (do not replicate): Replit Secrets visible in 2 screenshots (values deliberately not recorded - rotate them); IVR lookup by SSN-last4+birth year without rate limit; HMAC key falls back to encryption key; hardcoded e-sign fallback key; fail-open AV scan/tenant check.
- Policy PDFs (AI-generated research reports, e.g. "50-State SNAP Policy Corpus batches 1-5", "SNAP Software Compliance Baseline Framework", self-attestation vs PER FY2000-24): narrative with ~356 distinct URLs (fns-prod.azureedge.us 35, dhs.maryland.gov 34, fns.usda.gov 28, cdss.ca.gov 11, ...). Citations unverified; useful only as URL leads. Duplicates: Public Benefits Verification Analysis (2)/(3) same 7161 words.

## 8. Per-file status (17)
1 f89f4b2a register csv: read fully.
2 19116bb5 works-cited bundle: read (README, decisions, open items, samples; findings text dumped).
3 3130fe91 db-inventory xlsx-as-zip: read (small original).
4 6d58f893 db-inventory source-evidence xlsx: read core sheets.
5 4715ce86 registry-7: read.
6 53deb136 registry-6: subset, diffed (identical files).
7 a8bd1e1a registry-9: subset, diffed.
8 f48aaa6a registry-11: latest superset, read reviews.
9 5b8f446f Policy_Sources: 21 PDFs text-extracted, skimmed, URLs harvested.
10 5d156ccc quality-control_1 (June): listed, 2 data files read.
11 8ba15fa5 quality-control (Sept): listed, 2 data files read.
12 86647e1e screenshots: 207 PNGs listed only; secrets not recorded.
13 bb5f3a5a source (older): partly examined, diffed vs newer.
14 c2a933fb jawn-iee_1 (newer): seeds and ontology JSON parsed.
15 81948aca 377-sheet workbook: ~25 sheets read, rest dumped to wb/.
16 a42fcf0d 288-sheet workbook: sheet list only.
17 0b8f52e7 19-sheet business-rules workbook: sheet list only.
