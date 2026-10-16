# Findings A1 (73 files in list_A1.txt) -- all content is tier-2 LEADS, none verified
Comparison marks: MATCH / DIFFERS / NEW vs /home/claude/qc-platform/config/rules/*.json.
Duplicate groups (md5 identical): AK_SNAP_RULES.json (05c4967a = 2a85c1a9); pa-programs.rules.ts (2f27a2aa = 6857187d); seedProgramAgencyMappings.ts (4d219cc4 = 5df39ffb); seedCategoricalRules.ts (047ec37a = 4e76b46f); seedQcStateRiskCoefficients.ts (2434b985 = 363e02ca).

## Part 1. Per-file notes (in reading order)

### JSON "ontology rule" files (shape: ruleId, statutoryCitation, federalCitation, hasText, domain, subclass, program, jurisdiction, appliesTo[], determines[], hasLogic (Z3-ish), modality obligation|permission, priority)
Design note: these are the JAWN `ontology_rules` rows. No effective dates, no value fields -- value lives inside hasLogic text. Weaker than our schema.

**05c4967a / 2a85c1a9 AK_SNAP_RULES.json (identical)** 2 rules.
- ak_snap_bbce_200fpl: claims AK uses BBCE with 200% FPL gross, no asset test; cites "7 AAC 45.010", 7 CFR 273.2(j). 
- ak_snap_net_income_100fpl: claims AK net income <= 100% FPL "even under BBCE". WRONG-LOOKING: categorically eligible (BBCE) households are exempt from gross AND net income tests (7 CFR 273.2(j)(2)(i)); also contradicts rule 1. 
- Also "Alaska FPL thresholds higher ... 48 USC 1469a": AK/HI FPL is higher by HHS guideline, citation to 48 USC 1469a is the Alaska/Hawaii cost-of-living pay statute, not the poverty guideline (HHS sets AK/HI guidelines under 42 USC 9902(2)). Looks wrong.
**24d7cfb0 CA_LIHEAP_RULES.json** 2 rules. CA HEAP income limit "60% state median income or 150% FPL, whichever higher", cites "CA H&SC 50711" (suspect: CA LIHEAP is Gov. Code/ CSD, not H&SC 50711), crisis rule "H&SC 50712". Federal LIHEAP: 42 USC 8624(b)(2)(B): <=150% FPL or 60% SMI whichever higher -- the federal rule is right, the CA cites look invented. Leads: CSD LIHEAP state plan.
**2d9694b3 GA_SNAP_RULES.json** 2 rules: GA gross 130% FPL, "Georgia has not elected BBCE" -- WRONG-LOOKING (GA has BBCE at 160% FPL, no asset test; check our snap-state-options). Net 100% FPL.
**4a819553 DC_SNAP_RULES.json** 4 rules: DC BBCE 200% FPL (cites 29 DCMR 3900; D.C. Code 4-261.21 - suspect cites; DC SNAP regs are DCMR Title 4 ch. 1x? lead), no asset test, ABAWD 3 months/36 (age 18-64; P.L. 119-21 s10102 eff 2025-07-04: age 65+ exempt), work exemptions list (under 18 or 65+, pregnant, child under 6 [pre-OBBBA phrasing; OBBBA changed dependent-child exemption to under 14], medically unfit, in training). Suspect: "ABAWD 80 hours/month" fine. DC is in fact a waiver/ABAWD-exempt area in many periods -- lead.
**765e92cd IN_SNAP_RULES.json** 11 rules (see Part 2 table). Notable: BBCE gross 130% (Indiana: I believe IN does NOT use BBCE at expanded limits; claiming "BBCE at 130%" is incoherent -- 130% is the federal gross test), shelter cap $624 (that was the FY2023 cap, not current), SUA $519, limited utility allowance $312, vehicle FMV exclusion $4,650, cert 12 mo / 24 mo elderly-disabled fixed income, simplified reporting with 130% FPL mid-cert trigger, IEVS crossmatch. Cites "470 IAC 6.3-..." (Indiana SNAP rules are in 470 IAC 10.x? and the IHCPPM; "6.3" looks invented -- lead).
**80992bfd AK_MEDICAID_RULES.json** 3 rules: adult expansion 138% FPL "effective September 2015" (AK expansion eff 2015-09-01: correct per my knowledge); children "Denali KidCare" 175% FPL labeled program=medicaid (WRONG-LOOKING: AK Medicaid/CHIP children limit is 208% FPL; pregnant 205%); pregnant 175% (same issue). Cites AS 47.07.020.

### seedCategoricalRules.ts (047ec37a = 4e76b46f)
Seeder that upserts ALL_FEDERAL_RULES (from engine/policy/ontologies/ontology/baseRules) into table `ontology_rules` keyed on rule_id (onConflictDoUpdate). Arrays named: SNAP_FEDERAL_RULES (7 CFR 273), MEDICAID_FEDERAL_RULES (42 CFR 435), TANF_FEDERAL_RULES (45 CFR 260-265), SSI_FEDERAL_RULES (20 CFR 416), LIHEAP_FEDERAL_RULES (45 CFR 96), VITA_TAX_RULES (26 USC; program 'tax_credits'). Header comment says "Existing rows never mutated" but code does DO UPDATE -- internal contradiction. Columns: statutory_citation, federal_citation, has_text, domain, subclass, program, jurisdiction, applies_to, determines, has_logic, modality, priority, dependencies, effective_date, expiration_date, version, human_validated, z3_verified, rule_type, defeats, constraint_strength. Design idea: `defeats` + `constraint_strength` + `rule_type` = defeasible-rule support; `z3_verified`/`human_validated` flags = verification tiers (our tier model covers this). No rule values in file.

### seedProgramEnrollments.ts (0c036aa0)
Demo-data seeder. ENROLLMENT_SPECS certification months: snap 12, medicaid 12, tanf 6, liheap 12, wic 6, ccdf 12, ssi 12, section8 24. These are demo placeholders, not policy (SNAP cert lengths vary 1-12, up to 24 for elderly/disabled; Medicaid 12; WIC 6 (infant 12, up to 1yr). Tables: benefit_programs, client_cases, program_enrollments(program_id, household_profile_id, enrollment_status, enrollment_date, metadata jsonb). Money stored integer cents (ADR-006). Nothing usable as rules.

### ok.rules.ts (133bb36c)  Z3 axioms StateAxiomSeed {id, tenantId, jurisdictionCode, programCode, ruleName, description, eligibilityDomain, ruleType, z3Logic, statutoryCitation, effectiveDate: FY2026}. Imports from ga.rules.
- OK SNAP gross 130% FPL, "No BBCE", cites OAC 340:50-7-29. 
- OK SNAP resource limit $2,750 std / $4,250 elderly-or-disabled labeled FY2026. WRONG-LOOKING: $2,750/$4,250 were the FY2023 limits; FY2024+ are $3,000/$4,500 (verify against FNS COLA memo). Also OK in reality has BBCE? (lead: check State Options 17th ed.; our corpus has snap.state.opt.bbce for OK).
- OK TANF 60-month, cites 63 OS 5006; OAC 340:10-3-1. TANF gross screen "17% FPL" ($2,072/mo at 100% FPL for 3 persons "in 2025") -- WRONG-LOOKING: 2025 HHS FPL for 3 = $26,650/yr = $2,220.83/mo; $2,072 = 2023 value ($24,860/12). And 17% FPL is a payment standard, not a gross-income screen. 
- OK Medicaid expansion eff 2021-07-01 (SQ 802, 63 OS 5008.1), 138% FPL MAGI; "5% disregard folded in per 42 CFR 435.603(d)(4)" -- cite for disregard is 435.603(d)(3)? file itself uses both (d)(4) in description, (d)(3) in citation: internal inconsistency.

### stateLegislatureRegistry.ts (0edc026f) -- infrastructure, no benefit values
Registry `STATE_LEGISLATURE_CONFIGS` for legislative bill scrapers: {jurisdictionCode, name, baseUrl, listPath, sessionFormat(year), sessionMonths{start,end} (0-based months), userAgent, optional pdfPath}. DB-driven override table `legislature_session_windows` (isActive, sessionStartMonth, sessionEndMonth) with hardcoded fallback; `isLegislatureInSessionDb`. User agent 'JAWN-BenefitsNavigator/1.0 (+https://jawnsystem.gov/bot)' (jawnsystem.gov = unverified domain). ~58 jurisdictions (MD VA PA CA MI IN NM DC UT TX FL OH IL GA WA CO NJ DE MA NC TN AZ NY MN WI OR WV KY MO LA SC AL AR MT ID WY ND SD VT NH ME AK HI RI CT IA KS MS NE NV OK PR). Leads (URLs, all unverified): mgaleg.maryland.gov /mgawebsite/Legislation/Index; lis.virginia.gov; legis.state.pa.us; leginfo.legislature.ca.gov; legislature.mi.gov; iga.in.gov; nmlegis.gov; lims.dccouncil.gov; le.utah.gov; capitol.texas.gov; flsenate.gov; legislature.ohio.gov; ilga.gov; legis.ga.gov; app.leg.wa.gov; leg.colorado.gov; njleg.state.nj.us; legis.delaware.gov; malegislature.gov; ncleg.gov; wapp.capitol.tn.gov; azleg.gov; revisor.mn.gov; docs.legis.wisconsin.gov; olis.oregonlegislature.gov; wvlegislature.gov; apps.legislature.ky.gov; house.mo.gov; legis.la.gov; scstatehouse.gov; alisondb.legislature.state.al.us; arkleg.state.ar.us; nysenate.gov; leg.mt.gov; legislature.idaho.gov; wyoleg.gov; legis.nd.gov; sdlegislature.gov; legislature.vermont.gov; (NH, ME, AK, HI, RI, CT not individually recorded -- same pattern); legis.iowa.gov; kslegislature.org; billstatus.ls.state.ms.us; nebraskalegislature.gov; leg.state.nv.us (listPath hardcodes 82nd2023 session -- stale); oklegislature.gov; oslpr.org. Design idea for qc-platform: a "watch list" of state legislatures/regulation feeds to detect rule changes (rule staleness monitor). Bugs/oddities: TX session formula (year-1845)/2+1 and OH/NJ/MA/DE session numbers are formula guesses; IL sessionFormat `${year}0${year+1}0` is nonsense; sessionMonths FL start 2 (March) - FL session starts Jan/March alternating.

### seedCookCountyJurisdiction.ts (13a055bd) -- schema/design
Adds county-level jurisdiction 'cook' (FIPS 17031, parent 'il', administrative_layer 'county', ADR-094 "universal sub-state jurisdiction framework", closes ADR-026 Gap 2) + tenant 'COOK' + jurisdiction_profiles row (agency Cook County Assessor's Office CCAO, phone 312-443-7550, hours M-F 8:30-4:30 CT, languages en/es/pl/zh, url cookcountyassessor.com/exemptions, regs url ilga.gov ILCS ActID=596). Programs: COOK_HOMEOWNER_EXEMPTION, COOK_SENIOR_EXEMPTION, COOK_SENIOR_FREEZE, COOK_DISABILITY_EXEMPTION under 35 ILCS 200 (Property Tax Code). Hierarchy federal(US) > state(IL IDHS) > county(COOK) / municipal(CHI). Design: jurisdictions table has code, type, administrative_layer, fips_code, parent_jurisdiction_code, associated_agencies jsonb; jurisdiction_profiles has agency/contacts/policy_manual_url/regulations_url/features jsonb. Useful for our layer model (federal/state/county/municipal). No SNAP content.

### jurisdictionConfig.service.ts (140d574c) -- design
Per-tenant+jurisdiction "Digital Twin" config {enabledPrograms[], enabledModules[], auditLevel minimal|standard|comprehensive, z3ProofRequired, simulationMode}; DB table digital_twin_configs keyed 'tenant:jurisdiction' with in-code TENANT_CONFIGS fallback. 12 programs: SNAP TANF MEDICAID LIHEAP SSI VITA WIC SECTION_8 EITC CTC CCDF TAX_CREDITS. Modules: eligibility_engine document_classification risk_analytics compliance_monitor training_analytics quality_control policy_authoring cross_enrollment e_signature notification_engine. State overrides: MD(all), UT, IN, MI, PA, VA, CA, DC, NM, CHI (CHI adds CHI_UBR, CHI_CITYKEY, CHI_EMERGENCY_AID). `getParentJurisdiction` / `getJurisdictionAncestorChain` (max depth 10): NYC->NY, PHL->PA. Good idea: jurisdiction ancestry chain used by rules dispatcher to fall back local->state->federal (matches our layer model). quality_control module only enabled for MD and DC (and CHI) -- meaning QC module is not yet jurisdiction-wide.

### MN.ts (145035bc) -- documentation-layer constants (NOT read by engine, per file)
MN: BBCE gross 165% FPL, asset test waived, net 100% FPL "still applies" (WRONG-LOOKING, BBCE exempts net test), cite Minn. Stat. 256D.024 (that statute is General Assistance; MN SNAP/BBCE is Minn. Stat. 256D.... lead; DHS CBM) -- calls it a "BBCE waiver" (it's a state option, not a waiver). MFIP: 60-month limit, "income limit 100% FPL" (suspicious: MFIP uses transitional standard/ 115% of FPG for initial gross test? lead), Minn. Stat. 256J.42. Medicaid: adults 138%, children 275% FPL (labelled CHIP), pregnant 278% FPL; MinnesotaCare 138-200%. SSI state supplement $66/month (Minn. Stat. 256D.44 -- that is Group Residential Housing/Supplemental aid; verify). LIHEAP 60% SMI (CONTRADICTS state-energy.rules.ts comment "MN (50% SMI)"). WIC <=185% FPL (7 CFR 246.7(d)(1)) -- correct federal. Control tags: `// @control(7CFR/273.2-j)` style = traceability annotations in file headers (design idea: control IDs linking code to citations; NIST-800-53 AC-4 tenant isolation).

### seedCaPrograms.ts (1582eab3) CA_CALEITC: refundable, earned income < $31,950 (TY2024), range $255 (no children) to $3,529 (3+), Cal. Rev. & Tax. Code 17052. (Tax lead; CalEITC TY2024 max investigate. FTB.)
### seedNmPrograms.ts (1a9e19e0) NM_EITC: 25% of federal EITC (TY2023+), refundable, NMSA 7-2-18.15 (NM raised to 25% in TY2023; later changes lead).
### seedMissingBenefitPrograms.ts (1a0fd546) No-op deprecated stub; comments list state EITC programs DC_EITC, PA_EITC (PA has no state EITC as of my knowledge -> WRONG-LOOKING), CA_CALEITC, VA_EITC, IN_EITC, MI_EITC, NM_EITC, PHL_* programs, RMP variants, MD OHEP. Design lesson: consolidation of seeds into one authoritative per-jurisdiction file.
### seedRestaurantMealsPrograms.ts (165ace51) Restaurant Meals Program (7 CFR 278.1(m)) states per file ("9 states per USDA FNA page accessed 2026-07-03"): AZ, CA, IL, MD, MA, MI, NY, RI, VA. County restrictions: CA (Los Angeles, San Diego, San Francisco, Riverside, Orange -- list is incomplete/partly wrong; CA RMP is county opt-in and ~ 30+ counties), IL (Cook, Franklin -- WRONG-LOOKING: IL RMP is Cook + Franklin? verify; actual IL pilot counties list lead), MD (Baltimore City, Baltimore County, Montgomery -- MD RMP is by jurisdiction; verify). Eligible: elderly 60+, disabled, homeless (+ spouses). Source URL: https://www.fna.usda.gov/snap/retailer/restaurant-meals-program (suspicious host 'fna.usda.gov'; real host fns.usda.gov). Corpus status: NEW (no RMP rules in our corpus; 7 CFR 278.1(m) state option; our snap-state-options has no RMP key). Lead: FNS RMP page; 7 CFR 274.10(f)? (RMP is 7 USC 2012(k)(4)/7 CFR 278.1(m) authorization) 

### Per-state "ga-wa-co-nj-de-ma-nc-tn-az-*.rules.ts" fragments (8 near-empty files) -- StateAxiomSeed with effectiveDate FY2026 (blanket seed assumption; later file 652828d8 itself says FY2026 date "was a blanket seed assumption, not a verified effective date")
| file | claim | vs corpus |
|---|---|---|
| 1f733ade az-snap | AZ BBCE gross 185% FPL, A.A.C. R6-12-1901 | DIFFERS: corpus snap.state.opt.bbce_gross_pct AZ=200 (eff 2026-06-29) |
| 694efd3c co-snap | CO BBCE gross 200% FPL, 10 CCR 2506-1 | NEW (no CO in corpus) |
| 32844143 co-snap-variant-2 | CO net income <=100% FPL "even under BBCE" | NEW but logically WRONG (BBCE households have no net test, 7 CFR 273.2(j)(2)) |
| 466371c5 wa-variant-2 | WA net <=100% FPL even under BBCE, WAC 388-408-0060 | NEW, WRONG-LOOKING (same). Note WAC 388-408-0060 is real-looking SNAP gross/net |
| 59905bb2 de-variant-2 | DE net <=100% FPL even under BBCE, 16 Del. Admin. Code 11003 | NEW logic wrong; DE BBCE 200% in corpus |
| 5c7a45d2 ma-variant-2 | MA net <=100% FPL even under BBCE, 106 CMR 363.230 | NEW; wrong logic (MA BBCE 200%) |
| 6d5c58c2 nj-variant-2 | NJ net <=100% FPL even under BBCE, NJAC 10:87-5.3(b) | wrong logic; NJ BBCE 185% in corpus |
| 63e41caf nc-snap | NC standard 130% FPL gross, "no BBCE" | NEW; WRONG-LOOKING: NC has BBCE (200%) I believe -- verify |
| 720f3d55 tn-snap | TN standard 130% FPL gross, "no BBCE" | NEW; WRONG-LOOKING? TN BBCE verify (TN uses 130% BBCE w/ asset waiver) |
Filenames show the original grouped file `ga-wa-co-nj-de-ma-nc-tn-az` was split by an automated tool into per-state "variant" files: indicates generated duplicates.
### 652828d8 high-gap-candidates.rules.ts: filters HIGH_GAP_AXIOMS (source seedHighGapAxioms not in our upload) to 2 ids: fr_us_wic_adjunct_eligible_categorical, fr_us_eitc_childless_eligible_workers_gate; strips effectiveDate because FY2026 date was a "blanket seed assumption". Design lesson worth adopting: do not project unverified effective dates; strip them. Contents of the 2 rules not in file (lead: WIC adjunct eligibility = Medicaid/SNAP/TANF recipients adjunctively income-eligible for WIC, 7 CFR 246.7(d)(2)(vi); EITC childless worker age gate 25-64 (ARPA expansion expired TY2022)).

### state-energy.rules.ts (1d6ea23a) -- 446 lines, StateAxiom {id, jurisdictionCode, programCode, ruleName, description, eligibilityDomain, ruleType, z3Logic, statutoryCitation}
LIHEAP "60% SMI" axioms (all claim: gross income <= 60% of CY2025 state median income; categorical eligibility for SSI/SNAP/TANF recipients):
MD OHEP COMAR 07.01.10.07; IN EAP 470 IAC 1-1-1; VA Va. Code 63.2-805 (+VDSS State Plan CY2025); PA 55 Pa. Code 601.1; DC D.C. Code 8-1771.01; NM NMSA 9-2A-4; CA Cal. H&S Code 50710 (CSD; cross-ref HHS ACF FFY2026 table https://liheapch.acf.gov/profiles/povertytables/FY2026/casmi.htm; HH4 60% SMI $6,407.16/mo, 100% SMI $10,679/mo); IL 305 ILCS 20/4 (HH4 annual 60% SMI $76,884; https://liheapch.acf.gov/profiles/povertytables/FY2026/ilsmi.htm); NY SSL 97, 18 NYCRR 393, OTDA HEAP 2025-26 (HH4 60% SMI $80,165 annual; 100% monthly $11,134). Comment: "Not 60% SMI: TX (150% FPIG), MN (50% SMI), WA (150% FPL), OH (175% FPG)". SMI uplift vs national: VA +19%, PA +3%, DC +85%, NM -16%, CA +26%, IL +26%, NY +31% (relative to CCDF baseline, file server/config/smiThresholds.ts SMI_CY2025_MONTHLY_DOLLARS_<ST> not provided).
Problems: (a) says federal LIHEAP ceiling "is 150% FPL" and MD "stricter 60% SMI" -- statute 42 USC 8624(b)(2)(B) allows the GREATER of 150% FPL or 60% SMI, so 60% SMI is usually looser; (b) MN conflict: MN.ts says 60% SMI, here 50% SMI; (c) CA cite H&S 50710 here vs 50711/50712 in CA_LIHEAP_RULES.json; MD OHEP "Maryland has set a stricter" inconsistent with OHEP using 175% FPL historically (verify; OHEP eligibility 175% FPL in my memory); (d) the cited state codes look auto-generated.
SNAP/Medicaid axioms embedded in same file (jurisdiction, claim, cite):
| st | SNAP gross | cite | Medicaid MAGI | cite | corpus SNAP |
|---|---|---|---|---|---|
| UT | 130% FPL | Utah Admin Code R986-100-241 | 138% | R414-303 | NEW |
| IN | 130% FPL | 465 IAC 2-4.1-12 | 138% | 405 IAC 5-38-2 | NEW; conflicts with IN_SNAP_RULES.json (BBCE 130%, cite 470 IAC 6.3-3-6) |
| VA | 200% BBCE | 22VAC40-295-40 | 138% | 12VAC30-10-150 | MATCH (VA bbce_gross_pct=200) |
| CA | 200% BBCE | 7 CCR 63-502.11 (WRONG-LOOKING; CA uses MPP Division 63, not "7 CCR") | 138% | W&I 14005.64 | MATCH (CA=200) |
| DC | 200% BBCE | DCMR 29 s3900 | 138% | DCMR 29 s4013 | NEW |
| NM | 165% BBCE | NMAC 8.139.120.10 | 138% | NMAC 8.200.400.11 | NEW |
| MI | 200% BBCE | MCL 400.106d (cite 7 CFR 273.9(e)(11)(i) looks wrong) | 138% | MCL 400.106 | NEW |
DC TANF: 60-month lifetime limit, DCMR 29 s5204, DC Code 4-205.19; FVO months tolled 29 DCMR 5207.2 (DC TANF program "DC POWER"). NEW (TANF not in corpus).
Medicaid cites all use "42 CFR 435.603(d)(3)" for MAGI 5% disregard (OK file used (d)(4) elsewhere) and 45 CFR 155.305(b)(1) (exchange eligibility, not Medicaid).
File ends with a comment announcing "PHL CITY PROGRAM AXIOMS -- Task #2476, 11 Z3 rules: LOOP, Senior Tax Freeze, BSRP, City ID, Wage Tax Refund, SPLASH, UESF" but the axioms are not in this file.

### seedQcStateRiskCoefficients.ts (2434b985 = 363e02ca) -- QC risk weighting seed (table qc_state_risk_coefficients; unique key jurisdiction_code, element_code, program_code, fiscal_year; fields multiplier, rationale, calibration_source, state_error_rate_basis, effective_date, is_active)
Claims: national PER FY2024 = 10.93% (supersedes FY2023 8.7%) from "FNS FY2024 Annual QC Report (published Feb 2025)"; but rows cite "FNS_QC_ANNUAL_REPORT_FY2025_TABLE_A1" and FISCAL_YEAR=2025 -- internal contradiction (FY2025 PER is not 10.93%; note real FY2023 PER = 11.68%, FY2024 = 10.93%: "8.7%" was FY2022? Actually FY2022=11.54, FY2021=11.26... 8.7 is FY2019/20 era (FY2019 =7.36; FY2020 suspended); the "8.7%" is a wrong-looking number). Share of dollar errors (no source given): earned income 23% (E12/120-121), shelter 18% (E18/311), unearned 16% (E13/130-134), household composition 12% (E01/110-112), resources 7% (E07/200-215), standard deduction 6% (E15/300-310). Multipliers: 120/121 1.3; 311 1.2; 130/131/132 1.15; 133/134 1.1; 110/111 1.1; 112 1.0; 200/210 0.9; 215 0.85; 300 0.9; 305 1.0; 310 1.0; 315 1.05; 230 (ABAWD) 0.8; 400/410/420 0.7. Cites "FNS Handbook 310 (Oct 2024) Appendix A Payment Error Element Priority List" -- I cannot confirm that appendix exists; treat the multipliers as JAWN heuristics, NOT FNS data. Element codes appear to be JAWN's own scheme (FNS-380 uses element numbers: 111 (household composition?) 130s... ; also inconsistent: 310 labelled "Dependent care deduction" here but "Standard deduction (E15/300-310)" in header and 311 "shelter"). NEW concept for us: risk-weighted sampling priority by element. Lead: FNS QC Annual Report URL https://www.fns.usda.gov/snap/quality-control-annual-report ; FNS Handbook 310; 7 CFR 275.11; CAPER/APT data upload by states. Policy in file: never invent state-specific rows -- calibrate from state's own CAPER data (good rule to adopt).

### State Z3 axiom files (StateAxiomSeed; effectiveDate FY2026 = blanket seed assumption per 652828d8; all are claims only)
Duplicate pairs differ only by Prettier formatting (verified via diff): wi.rules.ts 4561791b = 52f5b70e; nv.rules.ts 3de3e329 = 7c2dbd86; tx.rules.ts 4a6d43d1 = 8a72b070; sc.rules.ts 4fe8edf7 = 88d2a8d5. 
Common structural patterns worth noting: every BBCE state gets an extra "resource waived" axiom encoded as `(assert (<= resourceCents 999999999))` or `(assert true)` -- a vacuous sentinel (design smell; our corpus models it properly as a bool option). Every file says "even under BBCE net test 100% FPL applies" in the ga-wa-co.. variant files, OH, NYC, MN, NJ (WRONG per 7 CFR 273.2(j)(2)(i): categorically eligible households are exempt from gross AND net income tests and resource limits).
Federal dollar claims repeated across files: resource limit $2,750 std / $4,250 elderly-disabled (TX, SC, TN, AR, AL, OK, OH comment; PA file says "$2,750/$4,500" hybrid) -- these are the FY2023 values; corpus snap.param.resource_limit=$3,000 / elderly-disabled $4,750 effective FY2027 (2026-10-01..2027-09-30); FY2024-FY2026 values not in corpus -> DIFFERS/stale. Also "$2,072/month = 100% FPL 3-person 2025" (OK, NV) is the 2023 figure.

#### SNAP (state) claims table
| State | Gross test claim | BBCE? | Resource | Cite (file) | Corpus |
|---|---|---|---|---|---|
| AK | 200% FPL BBCE (ak json) ; net 100% "even under BBCE" | yes | asset test eliminated | 7 AAC 45.010 | NEW (no AK in corpus) |
| AL | 130% | no | $2,750 | Ala. Code 38-8-1 | NEW |
| AR | 130% | no | $2,750 | Ark. Code 20-76-401 | NEW |
| AZ | 185% BBCE (az.rules, 1f733ade) | yes | waived | A.R.S. 46-292 (is TANF statute), A.A.C. R6-12-1901 | DIFFERS: corpus AZ bbce_gross_pct=200 |
| CA | 200% BBCE | yes | waived | "7 CCR 63-502.11" | MATCH 200 |
| CO | 200% BBCE | yes | - | 10 CCR 2506-1 | NEW |
| DC | 200% BBCE | yes | no asset test | 29 DCMR 3900; D.C. Code 4-261.21 | NEW |
| DE | 200% BBCE | yes | waived | 16 Del. Admin. Code 3000 s8 (DSSM is 16 DAC 4000 -> suspect) | MATCH 200 |
| GA | 130% (GA_SNAP json: "has not elected BBCE") | claims no | - | 7 CFR 273.9(a) | NEW; WRONG-LOOKING (GA BBCE 160% I believe; State Options report would settle) |
| IN | 130% (two conflicting files: IN_SNAP json says BBCE@130%, state-energy says plain 130%) | ambiguous | all vehicles excluded for BBCE; FMV excl $4,650 non-BBCE | 470 IAC 6.3-3-6 vs 465 IAC 2-4.1-12 | NEW |
| MA | net test only (variant file); BBCE implied | yes | - | 106 CMR 363.230 | NEW (MA not in corpus) |
| MD | 200% BBCE (COMAR 07.03.13.08) | yes | waived (prior limit $2,750, COMAR 07.02.02.11) | | MATCH 200 |
| MI | 200% BBCE | yes | - | MCL 400.106d | NEW |
| MN | 165% BBCE | yes | waived | Minn. Stat. 256D.024 | NEW |
| NC | 130% "no BBCE" | claims no | - | | NEW; WRONG-LOOKING |
| NJ | 185% BBCE | yes | waived | N.J.A.C. 10:87-3 / 10:87-5.3(b) (inconsistent between files) | MATCH 185 |
| NM | 165% BBCE | yes | - | NMAC 8.139.120.10 | NEW |
| NV | 200% BBCE "via USDA FNS waiver" (not a waiver; state option) | yes | waived | NAC 422A.540 | NEW |
| NY/NYC | NYC: flat 200% all HH; upstate 3 tiers 200/150/130 | yes | waived | NY SSL 95; 18 NYCRR 387.14; OTDA 16-ADM-06 | DIFFERS/partial: corpus NY has bbce_gross_pct_depcare=200 and _earned=150 (no 130 tier, no NYC-flat claim) |
| OH | 200% BBCE (linked to non-cash SNAP E&T service) | yes | waived | OAC 5101:4-2-07; "Ohio JFS 07200" | NEW |
| OK | 130% | no | $2,750/$4,250 | OAC 340:50-7-29 | NEW |
| OR | 185% BBCE | yes | waived | OAR 461-135-0570 | NEW |
| PA | 160% BBCE (pa-programs.rules) | yes | no resource axiom (BBCE universal) | 55 Pa. Code 501.1 | DIFFERS: corpus PA bbce_gross_pct=200 |
| SC | 130% | no | $2,750 | S.C. Code 43-5-70 | NEW |
| TN | 130% "no BBCE" | claims no | $2,750 | Tenn. Code 71-5-101 | NEW |
| TX | 130%, net 100%, resource $2,750 | no | | 7 CFR 273.9 | NEW |
| UT | 130% | ? | | Utah Admin R986-100-241 | NEW |
| VA | 200% BBCE | yes | | 22VAC40-295-40 | MATCH 200 |
| WA | net test only; BBCE implied | yes | | WAC 388-408-0060 | NEW |
| WI | 200% BBCE | yes | waived | Wis. Admin DHS 37.18 (suspect) | NEW |

#### TANF / state cash claims (all NEW -- corpus has no TANF)
| State/program | Time limit | Income screen claim | Cite |
|---|---|---|---|
| AZ EMPOWER | 12-month state limit "most restrictive" (likely stale: AZ restored 24 months 2022 -- verify) | ~46% FPL | A.R.S. 46-292(C) |
| AR TEA | 24 months within 5-yr | ~17% FPL | Ark. Code 20-76-401; 016.06.4-3400 |
| AL | 60 | ~20% FPL | Ala. Code 38-2-6; r. 660-X-2-.16 |
| DC | 60 (FVO tolled) | - | 29 DCMR 5204; D.C. Code 4-205.19 |
| DE | 48-month state limit (31 Del. C. 503) | 17% FPL | |
| MD TCA | 60 | gross 185% FPL screen then need standard | COMAR 07.03.03.09B/.17 |
| MN MFIP | 60 | 100% FPL (suspect) | Minn. Stat. 256J.42 |
| NJ WFNJ | 60 | ~30% FPL (nj.rules) vs 100% (NJ.ts) CONTRADICTION | N.J.A.C. 10:90-3.2 |
| NV POWER | 60 | ~37% FPL | NRS 422.3965 |
| NYC SNA | 24 months cash then non-cash | ~38% FPL approx; real test = need standard | 18 NYCRR 352.2 |
| OH OWF | 36 months in 60 | payment standard OAC 5101:1-23-20 | ORC 5107.161 |
| OK | 60 | ~17% FPL | 63 OS 5006 |
| OR | 60 | ~60% FPL | ORS 412.006 |
| PA | 60 | gross 185% FPL (wrong-looking; PA tests 235%? of standard of need -- verify) | 55 Pa. Code 141.21 |
| SC FI | 24 months in 10 yrs | ~28% FPL | S.C. Code 43-5-380 |
| TN Families First | 60 | 17% FPL | Tenn. Code 71-3-124 |
| TX | 60 | payment standard ~17% FPL, frozen FY1996 levels | 1 TAC 372.303/.314 |
| WI W-2 | 60 | ~115% FPL | Wis. Stat. 49.141 |
Percent-of-FPL screens are conversions of payment standards and are not how TANF income tests work -- treat all as invented approximations; real data = state payment-standard tables (see seedStateTanfBenefitAmounts.ts referenced but not provided).

#### Medicaid / CHIP claims (all NEW -- corpus has no Medicaid; user's platform adds Medicaid next)
Adult expansion 138% FPL MAGI (5% disregard folded in): AR, AZ (2014), CA, DC, DE (2014), IN, MD (2014), MI, MN, NJ (2014), NM, NV (2013/14), NY, OH (2014), OK (eff 2021-07-01, SQ 802, 63 OS 5008.1), OR, PA (eff 2015-01-01), UT, VA. Non-expansion claims: AL (children 312% FPL ALL Kids), SC (children 208%), TN (children 250%, pregnant 195%), TX (parents ~15% FPL; CHIP <=201%), WI (adults 100% FPL under 1115 waiver, BadgerCare Plus, Wis. Stat. 49.45; DHS 103.06(8m)). WRONG-LOOKING items: TX/OH/others "NY children 154% pregnant 223% (GIS 24 MA/01)"; NJ pregnant 205 and children 355; MN children 275 pregnant 278; AK children/pregnant 175% (AK json) vs actual higher (verify); Va "VA Medicaid 12VAC30-10-150".
CHIP/children (seedChipIncomeLimits.ts 66a8bf64, "verified against MACPAC Exhibit 35 Jan 2025, Task #3674 May 2026"): US floor 200% (42 CFR 457.310; 42 USC 1397bb(b)(1)(B)); DE 212 (DMMA Admin Notice A-03-2025); UT 200 (205 with disregard); VA 205 (FAMIS; Va. Code 32.1-351); IN 255 (Ind. Code 12-15); NJ 355 (N.J.S.A. 30:4J-8); NY 405 (Child Health Plus; SSL 369-ee); MI 217 (MIChild; MCL 400.105d); MD 322 (Health-Gen 15-103); NM 240 (HCA pamphlet eff 2025-07-01); DC 323 (DC Code 4-1341.01); CA 322 (C-CHIP counties SF, Santa Clara, San Mateo; Medi-Cal children 266% statewide; W&I 14005.26); PA 319 (eff 2025-03-01; 55 Pa. Code 3041.11); PHL inherits PA 319. CONTRADICTION: PA CHIP 300% in pa-programs.rules (fr_pa_chip_income_300fpl) vs 319% here. File is "legacy; rejectDirectReferenceWrite" = module deliberately neutered; governed parameters now come from "authority corpus" (good pattern: legacy seeders throw so they cannot create a 2nd source of truth).

#### LIHEAP (other)
60% SMI claims in state-energy.rules.ts (MD, IN, VA, PA, DC, NM, CA, IL, NY) and MN.ts (60%), NJ.ts (60%), NYC (inherits NY). MD file md.rules.ts says smiMonthlyCents injected from "national CCDF CY2025 SMI table (no MD-specific table)" -> contradicts state-energy.rules.ts which says state-specific SMI. 

#### WIC (fed.rules.ts 7720a67f)
fr_fed_wic_adjunct_bypass: (=> (or receives_snap receives_tanf receives_medicaid) wic_income_test_passed), cite 7 CFR 246.7(d)(2)(vi)(A)(1)-(3), 42 USC 1786(b)(1). fr_fed_wic_income_185fpl_standard: when not adjunct, gross <= 185% FPL, 7 CFR 246.7(d)(1). Nutritional risk 7 CFR 246.7(e), categorical 246.7(b). States may add CHIP adjunct via WIC State Plan (MD, PA, DC, NM, VA per file). Design lesson: unified axiom with `ite`/declare-const was silently skipped by the production Z3 parser (single (assert ...) per rule row only; supported branches: implicationMatch, compoundMatch(or), notMatch, crossMultiplyMatch). Good warning for any rule-expression language: validate every rule is parseable at load time, fail loudly.
#### Philadelphia city programs (phl.rules.ts 53e184a9; Task #2476) -- user is in Philadelphia; high personal relevance, all NEW and tier-2
| program | rule | citation |
|---|---|---|
| LOOP (Longtime Owner Occupants Program) | owned+occupied >=10 consecutive years; primary residence; assessed value <= $350,000 (35,000,000 cents); assessment increase gate: file's gate is >=100% but notice text says ">=300% in most recent year or >=100% over 3 years" -- file flags its own inconsistency | Phila. Code 19-1303.8 |
| Senior Citizen Tax Freeze | age >= 65 (surviving spouse 50+ special case); primary residence; gross household income <= $33,500 (FY2025 threshold, indexed annually by Council) | Phila. Code 19-1306 |
| BSRP (Basic Systems Repair Program) | income <= 80% AMI (HUD, Phila MSA; CDBG LMI 24 CFR 570.208(a)(3)); owned >= 1 yr; primary residence | Phila. Code 9-1703 (suspect) |
| City ID | Philadelphia resident; no income test; under 14 needs guardian consent; no immigration docs may be required | Phila. Code 9-3201 |
| Wage Tax Refund (low-income) | resident; income <= 100% FPL; wage tax paid > 0 | Phila. Code 19-509 |
| SPLASH (water) | income <= 150% FPL; PWD account holder; resident; max discount 25% on fixed charge (acronym expansion in file looks invented) | Phila. Code 14-306; Water Revenue Code 19-1602 |
| UESF (Utility Emergency Services Fund) | SNAP/TANF/SSI receipt OR income <= 175% FPL; documented shutoff notice or terminated service; once per 12 months | 52 Pa. Code 56.1, 56.81 |
| Homestead Exemption | owner-occupied primary residence; exemption $100,000 (raised from $80,000, Ord. No. 220730, eff TY2023); no income test | Phila. Code 19-1301.1; PA Act 72 of 2004 |
Source lead URL in file: phila.gov/services/property-lots-housing/property-taxes/homestead-exemption/
End of file declares MD axioms routed via NeuroSymbolicHybridGateway (programCodes MD_SNAP, MD_TANF, MD_MEDASSIST, MD_OHEP, MD_CCAP) but not included.
#### seedPhlHearingProgramConfig.ts (5253c5c2) -- fair-hearing config (design + values)
hearing_program_config table: (tenant_id, jurisdiction_code, program_code) PK; hearing_officer_can_schedule/mark_held/issue_preliminary, alj_can_schedule, alj_can_decide, require_separate_decider, statutory_window_days, max_continuances, is_active. PHL city programs: window 30 days (claimed Philadelphia Home Rule Charter s8-407), max_continuances 2 (SNAP default 3), separate decider required (APA s554 principle), the 7 phl_* program codes: phl_loop phl_tax_freeze phl_bsrp phl_city_id phl_wage_tax_refund phl_splash phl_uesf. Claims "SNAP federal window is 10 days (7 CFR 273.15(c)(1))" -- WRONG: SNAP request window is up to 90 days (7 CFR 273.15(g)); 10 days is adverse-notice/continuation timing. Corpus: snap.hearing.request_window_days=90 (so file DIFFERS from corpus; file likely wrong).
#### Other
NYC (nyc.rules.ts 77deee90) constants: NYC_SNAP_BBCE_GROSS_FPL_PCT 2.0; NYC_MEDICAID_ADULT_FPL_PCT 1.38; SNA 24 month; SNA income approx 0.38; claims NYC HRA ~3.2 million Medicaid cases (~40% of NY). Contradictions: says NY upstate has 200/150/130 tier; corpus NY has 200 (depcare) and 150 (earned) variants only.
NJ.ts and MN.ts carry "@control(...)" header tags; NYC.ts references "reports/nyc-existing-material-inventory.md" and NYC Opportunity Benefits Screening API / Benefits-Programs Dataset (lead; used for conformance review not import). NYC.ts jurisdiction record: id jur_NYC, level municipal, parentCode NY. seedTerritoryJurisdictions.data.ts (3eef5ed9): territories PR(72) GU(66) VI(78) AS(60) MP(69) all isActive false, plus tribal 'navajo' (cross-state AZ/NM/UT; agency Navajo Nation Division of Social Services, nndss.org), nyc (local_district, active), chi (city, FIPS 1714000, active), cook (county, FIPS 17031). Notes: PR "VITA puerto_rico cert tier required (IRC 7526A)" (lead -- IRC 7526A is the Low-Income Taxpayer Clinic? actually 7526A = Return preparation programs for applicable taxpayers = VITA grant; PR claim odd). Territory agencies and URLs (unverified): adsef.pr.gov (PR ADSEF), dphss.guam.gov, dhs.vi.gov, americansamoa.gov/dhss, cnmigov.mp/dcca, nndss.org, nyc.gov/site/hra, chicago.gov/city/en/depts/fss.html, cookcountyassessor.com. Important SNAP-QC relevance: Guam, USVI, and PR do not run SNAP at federal rules (PR/AS have block-grant NAP; Guam & USVI run SNAP with territory-specific rules) -- design should NOT treat territories as normal states (lead).
#### programParameters.ts (42ec2c6a) -- DESIGN worth adopting (validator logic)
`CANONICAL_PROGRAM_PARAMETERS` assembled from groups: SNAP_ABAWD_PARAMS, SNAP_VARIANCE_PARAMS, SNAP_FEDERAL_PARAMS, SNAP_MAX_ALLOTMENT_PARAMS, CHIP_FEDERAL_PARAMS, LIFELINE_PARAMS, CCDF_FEDERAL_PARAMS, SECTION8_FEDERAL_PARAMS, SEBT_FEDERAL_PARAMS, EITC_REFERRAL_PARAMS, PA_TAX_PARAMS, ACA_APTC_PARAMS, WIC_FEDERAL_PARAMS, LIHEAP_FEDERAL_PARAMS, TANF_FEDERAL_PARAMS, CTC_FEDERAL_PARAMS (defined in seedProgramParameters.ts -- see below). Units enumerated explicitly (cents, percent, hours, text, cents_per_1k_dollars); unit registry: abawd_weekly/monthly/quarterly_hours_requirement hours; income_variance_threshold_cents, fns_variance_threshold_cents; gross_income_limit_pct, net_income_limit_pct; max_allotment_1person; income_limit_fpl_pct; monthly_benefit_cents; federal_ceiling_smi_pct; very_low_ami_pct; extremely_low_ami_pct; tenant_payment_pct; benefit_per_child_monthly_cents; min_referral_credit_cents; state_tax_rate_pct; phl_wage_tax_resident_rate_pct; phl_wage_tax_nonresident_rate_pct; medicaid_fpl_floor_pct; federal_fpl_ceiling_pct; federal_smi_ceiling_pct; md_income_limit_fpl_pct; federal_work_participation_rate_pct; federal_two_parent_work_rate_pct; ctc_amount_per_child_cents; ctc_phaseout_start_single_cents / _joint_cents; ctc_phaseout_rate_cents_per_1k_dollars.
Validator rules to adopt: unique key = programCode|parameterKey|jurisdictionCode|effectiveDate; every record needs statutoryCitation + sourcePublication, effectiveDate, explicit unit; exactly ONE of valueCents/valuePercent/valueText populated and matching unit; effective date range valid; future-dated effective dates rejected at reconciliation date (`currentPolicyAsOf('UTC')`); an 'approved' record needs authorityId, https sourceUrl, sourceDigest matching /^sha256:[a-f0-9]{64}$/, sourceQuote, sourceRetrievedAt, reviewedBy, reviewedAt, approvedByUserId, approvedAt (full provenance). Status enum draft|approved|rejected. "Only the lifecycle parameter reconciler may write program_parameters." Compared with our schema (snippet, snippetHash, tier, verifiedBy/At, governing[].sha256): equivalent; extra worth copying: duplicate-key detector, future-effective-date rejection, one-value-representation rule.

---
## ADDENDUM: files read after the earlier chunks (caveat: all "wrong-looking" verdicts come from my background knowledge, unverified; all file content is tier-2)

#### hr1CostShare.ts (4c613398) -- OBBBA state benefit cost-share calculator
- Tiers: clean below 6%; 5% at 6-8% INCLUSIVE; 10% over 8% up to 10% inclusive; 15% above 10%. DIFFERS from corpus snap.cost_share.tiers (lower bound inclusive: exactly 8% is in the 10% tier, exactly 10% is in the 15% tier; PER 0/6/8/10 -> 0/5/10/15%, eff 2027-10-01). The file treats the boundary as the LOWER tier.
- Invents a "Murkowski carve-out": full FY2028 exemption at PER >= 13.33% and an Alaska +13.33 point threshold shift (clean <19.33, standard to 21.33, elevated to 23.33, high above). The statute's delayed implementation is (FY2025 or FY2026 PER x 1.5 >= 20%) -> start FY2029 / FY2030. 13.33 = 20/1.5, so the number is right but the characterization is wrong; the Alaska shift looks fabricated. Corpus does not model the delayed-implementation election (gap).
- Cites "H.R. 1 section 2(b)-(c)" (real cite is section 10105). Claims 7 CFR 275.23 sanctions only at PER > 8% (corpus uses 105% of national for 2 years). Includes FY2025/FY2026 base-year election option. Mentions Tasks #6807, #6457.

#### seedProgramAgencyMappings.ts (4d219cc4 = 5df39ffb) -- design/lead
Table program_agency_mappings (ADR-028): jurisdiction -> program -> ordered agency abbreviations. Examples: NYC HRA/DSS; WI SNAP DHS, TANF/CCDF DCF; MA SNAP/TANF DTA, Medicaid EOHHS; VA Medicaid DMAS; CA SNAP CDSS, Medicaid DHCS, WIC CDPH; DC Medicaid DHCF; CO Medicaid HCPF; AZ SNAP/TANF DES, Medicaid AHCCCS; NM HSD; AL DHR; MT DPHHS; ID DHW; LA/SC/VA DSS; federal fallback FNS/CMS/ACF/OCS/OCC/SSA. Wrong-looking: blanket "DHS" for MD/PA WIC, MD/OR Medicaid, NC DHHS, NJ LIHEAP (NJ.ts says DCA). Lead only.

#### seedProgramDisplayConfig.ts (503280a1)
Display columns on benefit_programs: display_category, est_benefit_label, governing_citation, cta_href, display_order, is_landing_visible. Program-code prefix -> jurisdiction map (MD_, PHL_, CA_, DC_, VA_, IN_, MI_, NM_, PA_, OH_, IL_, TX_, FL_, DE_, NJ_, NY_, NYC_, UT_, CHI_, COOK_); DB check constraint enforces prefix = jurisdiction. Otherwise nothing useful.

#### seedChiTenant.ts (658d343f)
Chicago branding (#003399, #0058A3, #CC0000); DFSS 312-744-5000, dfss@cityofchicago.org, M-F 8:30-4:30 CT; languages en/es/pl/zh/ar. Leads: chicago.gov/city/en/depts/fss/supp_info/dfss_policy_manuals.html; codelibrary.amlegal.com/codes/chicago. CHI_UBR = 50% water/sewer discount; CHI_CITYKEY = free municipal ID; CHI_EMERGENCY_AID = one-time aid. Parent chain CHI -> IL.

#### fnsStateOptions.routes.ts (58d59ada)
Admin API for fns_state_options adoption records (PUT /:optionId/adoption: isParticipating, adoptedDate, notes, waiverType). RPA "no-touch" threshold options with hard floors: RPA_THRESHOLD_MIN_CONFIDENCE_SCORE, _MAX_RISK_SCORE, _MIN_DOCUMENT_COMPLETENESS, RPA_CONFORMAL_ALPHA_INCOME/IDENTITY/RESIDENCY (alpha 0.001-0.10), RPA_CONFORMAL_PREDICTION_ENABLED, RPA_CONFORMAL_AMBIGUITY_ALERT_THRESHOLD (0.01-1.0). Impact-preview bands LOW 50 / MEDIUM 200; Redis TTL 3600s; audit log. Wrong-looking: cites "APA 554" for confidence floor and "7 CFR 273.10" for risk ceiling. Good design: state-option adoption table with audit.

#### fairHearing.service.ts (613552dc)
Aid-paid-pending freeze records (docket, opt-out with written consent) citing 7 CFR 273.15. Adverse notice effective 10 days (MATCH corpus change.adverse_notice_days 10). Appeal deadline 90 days (MATCH corpus snap.hearing.request_window_days 90) but cites 273.15(i) (should be (g)). Grade-6 plain-language explanation generated from Z3 unsat core (good idea). Contradicts PHL config claim of a 10-day SNAP window.

#### seedProgramParameters.ts (8380c078) (all rows status 'approved', thin provenance)
| Param | Value | Eff | Cite | vs corpus |
|---|---|---|---|---|
| ABAWD hours | 20/wk, 80/mo, 240/qtr | 2018-02-07 | 273.24(a)(1) | NEW-ish (corpus has 3 countable months) |
| Income variance threshold | $50 | 2023-10-01 | - | NEW |
| FNS variance threshold | $58 | 2023-10-01 | - | DIFFERS: corpus $56 FY24 / $57 FY25 / $58 FY26; $58 mislabelled 2023-10-01 |
| SNAP gross / net | 130% / 100% FPL | 1977 | - | MATCH |
| max allotment 1 person | $298 FY26 | - | - | MATCH (tfp 29800) |
| CHIP floor | 200% FPL | - | - | NEW |
| Lifeline | $9.25, 135% FPL | - | - | NEW |
| CCDF | 85% SMI | - | - | NEW |
| Section 8 | 50% / 30% AMI; tenant pays 30% | - | - | NEW |
| SEBT | $40/child/month, 185% | - | - | NEW (amount suspect: statute is $120/child/summer) |
| EITC referral min | $200 | - | - | NEW |
| PA income tax | 3.07% (expires 2025-12-31) | - | - | NEW |
| Philadelphia wage tax | resident 3.74%, non-resident 3.43%, 2024-07-01..2025-06-30 | - | - | NEW, stale (changes each July) |
| ACA Medicaid FPL floor | 100% | - | - | NEW |
| WIC | 185% | - | - | NEW |
| LIHEAP | 150% FPL and 60% SMI (two params); MD 175% FPL (COMAR 07.06.04.04, eff 2024-07-01) | - | - | NEW; MD 175% contradicts md.rules (60% SMI) |
| TANF WPR | 50% / two-parent 90% | - | - | NEW |
| CTC | $2,000 (2018); later row $2,200 from 2026-01-01 (PL 119-21 s70104); phaseout $200k/$400k, $50 per $1,000 | - | - | NEW; $2,200 should apply from TY2025 |

#### snapQcTrees.ts (769f9804, 3372 lines) -- NOT FNS 310/380 logic
- What it is: 53 hand-written 2-level CART regression trees (50 states + DC, GU, VI), "transcribed from Giannella et al. renders of FNS SNAP QC public-use data FY2017-2023" (source PNGs named like Maryland_reg_2017_2023_any_timeper.png). Each traverseXxxTree(fv: SnapQcFeatureVector) returns {meanErrorDollars, leafN, leafPath[], jurisdictionCode, modelPeriod}. National fallback mean $19, leafN 0 (national_earned_overissuance_reg_2022_2023). Registry Map plus traverseSnapQcTree(code, fv). Zod SnapQcTreeResultSchema (Task #10599). Legal basis cited: "7 CFR 275.16; FNS Handbook 310 s7 (QC regression methodology)" -- that cite is not a regression methodology; wrong-looking.
- Features used: earned_by_hh_size, unearned_by_hh_size, gross_by_hh_size, deductions_by_hh_size, shelter_expenses, shelter_to_gross_income_ratio, rawben_rel_max, cert_HH_size_FS_n, children_j, cat_stig.
- Contradictions: header says ratio mode only DC(0.042), MD(0.42), MA(1.3); registry comments label AR/DE/GA/IL/KY/MS/NE/NV/NY/OH/SC/TN "ratio-mode" while header says dollar mode. MA root 1.3 ratio but compared with shelter_expenses in dollars (2466). PA/NM/VA/DC/MD use different style (round decimals, e.g. 38.4/289) vs other states (round numbers like 5.5/1742); PA root 80, NM 65, VA 47 are dollar thresholds while DC/MD ratio. Leaf values are round and counts look synthetic: assume AI-transcribed or fabricated, never use as data. TN, NJ, SD, FL trees have a different layout (same shape).
- Roots (split, left leaf means): DC earned>=0.042; MD <0.42; AR <0.10; DE <0.50; GA <0.13; IL <0.23; KY <0.33; MA <1.3; MS <0.13; NE <0.64; NV <0.19; NY <0.36; OH <0.094; SC <0.23; TN <0.056; PA <80; NM <65; VA <47; AL deductions<35; AK shelter<853; AZ earned<53; CA gross<77 (leaf means 0.1/0.3 -- implausibly tiny); CO <55; CT <53; FL <13; GU <61; HI shelter<781; ID <66; IN <32; IA deductions>=140; KS <43; LA <51; ME <2.6; MI <44; MN <115; MO <56; MT <15; NH <153; NJ <32; NC <26; ND <110; OK <50; OR <101; RI deductions>=661; SD <98; TX <44; UT household size<4; VT <27; VI <29; WA <7; WV <52; WI <49; WY <52. Highest leaf means: IA 130, GU 120, MD 111, GA 95, DE 86, MI 75, VI 75, OR 72. Full leaf table is in the file; low value.
- Design ideas: leafPath audit trail; modelPeriod provenance; Zod schema for persisted blob; national fallback. Corpus comparison: corpus has no predictive-risk component; nothing here relates to qc.* rules, nature codes 97/98/99, or variance exclusions. VERDICT: ML-prior stub, not a rule source.

#### federal-baseline.rules.ts (7d81e0d6, 1334 lines) -- Z3 federal axioms
FederalBaselineAxiom {id, jurisdictionCode, programCode, ruleName, description, eligibilityDomain, ruleType, z3Logic, statutoryCitation, effectiveDate?, cfrCitation?}. Extracted from seedZ3FormalRules.ts (ADR-066). Axioms and comparison:
| id | claim | corpus |
|---|---|---|
| snap_gross_income | gross <= 130% FPL, 273.10(e)(1)(i) | MATCH |
| snap_net_income | net <= 100% FPL, 273.10(e)(1)(ii) | MATCH |
| tanf_lifetime_limit | 60 months, 45 CFR 264.0; 42 USC 608(a)(7); 20% hardship cap | NEW |
| medicaid_magi_138 | MAGI <= 138% FPL (133% + 5% disregard), 42 CFR 435.603 | NEW |
| medicaid_work_req_4001 | 80 hrs/month, age 19-64, eff 2027-01-01, gated by medicaidWorkRequirementEnabled, "PL 119-21 s4001", 42 USC 1396o-1 | NEW; wrong-looking: section is 71119 (4001 is the House bill number); effective date is Dec 31 2026 / Jan 1 2027 start with state flexibility; invented cite "CMS CMCS Informational Bulletin Jan 2027" |
| medicaid_work_req_exemption_4001 | five exemptions: pregnant (incl 60-day postpartum), disability, full-time student, caretaker of child under 6, medically frail (42 CFR 440.315) | NEW; wrong-looking: statute exempts parents/caretakers of children 13 and under (not under 6), plus disabled veterans, tribal members, SUD treatment, incarcerated/recently released, SNAP/TANF-work-compliant, etc.; list is incomplete |
| abawd_3month_limit | 3 months in 36, ages 18-64, s10102, eff 2025-07-04 | MATCH (corpus 3 months, 18/64, 2025-07-04) |
| tanf_fvo_exemption | FVO waiver -> work exempt, child-support cooperation exempt, clock tolled; 42 USC 608(a)(7)(C), 45 CFR 260.52 | NEW |
| snap_state_cost_sharing_hr1 | state admin share capped 75%, "s10103", eff 2026-10-01, 7 CFR 277.4 | MATCH value (corpus federal_share 25 from 2026-10-01); cite wrong-looking (s10105, not 10103; "cap" wording backwards) |
| snap_work_verification_hr1 | states with PER >= 6% need enhanced work-hour verification, "s10104" | wrong-looking/invented: s10104 is the internet-cost provision; 6% is the cost-share threshold under s10105 |
| snap_sua_internet_exclusion_10104 | internet fees excluded from shelter deduction, 7 USC 2014(e)(6), s10104, eff 2025-07-04; mentions 89 FR 90812 (Nov 2024 final rule) reversed; FNS URLs fns.usda.gov/snap/obbb-implementation and /snap/admin/sua-fy26 | NEW; leads |
| doc_completeness_gate | docCompletenessVerified predicate, 7 CFR 273.2(f)(1)-(4), 45 CFR 205.46, 42 CFR 435.952, 20 CFR 416.704 | NEW (design: pre-solver gate) |
| snap_student_exclusion | age 18-49 half-time higher ed ineligible unless exempt; 273.5 | MATCH (corpus exempt <=17 / >=50, 20 hrs, child under 6; also child under 12 single parent) |
| snap_ssi_exclusion | SSI non-pass-through excluded, 273.11(n) | NEW; wrong-looking: 273.11(n) concerns SSI/PA combined households in CA (cash-out); statement muddled |
| abawd_compound_exemption / area_waiver_chaining | disability + E&T -> exempt (273.24(b)(3)); waiver 273.24(f) | NEW (parser exercise axioms, not policy) |
| tanf_hardship_nested_tolling | nested implication, 20% cap | NEW (parser exercise) |
| medicaid_ex_parte_dual_condition | 42 CFR 435.916(a)/(b), 42 USC 1396a(e)(13) | NEW |
| snap_expedited_service_compound | gross income < $150 AND liquid resources <= $100 -> 7 days, 273.2(i)(1)(i), 7 USC 2020(e)(9) | MATCH (15000 / 10000 / 7); omits the second expedited route (housing costs exceed income+resources) |
| wic_income_185 | 185% FPL, 7 CFR 246.7(d)(1) | NEW; adjunct SNAP/TANF/Medicaid (246.7(d)(2)(vi)); CHIP adjunct rules for MD/PA/DC/NM/VA live in wicRules.seed (not provided) |
| liheap_income_150 | 150% FPL ceiling / 60% SMI floor, 42 USC 8624(b)(2) | NEW |
| ccdf_income_85smi | 85% SMI, 45 CFR 98.20 | NEW |
| SSI | countable income < FBR; FY2025 $967 indiv / $1,450 couple (20 CFR 416.410/414; 89 FR 88130); FY2024 $943 / $1,415; resource limits $2,000 / $3,000; earned exclusion $20 general, $65, half; ABLE excluded; disability 416.906/416.920; blindness 20/200 or 20 degrees (416.981 -- wrong-looking: blindness definition is 416.981, ok; aged >= 65 416.202) | NEW; stale (2026 FBR higher, about $994/$1,491 -- unverified); resource compare uses 200000 cents |
| EITC TY2025 | investment-income cap $11,950; AGI ceiling 3+ children $59,899; max credit 3+ children $8,050 (Rev. Proc. 2024-61 s3.10) | NEW; wrong-looking: Rev. Proc. 2024-40 sets TY2025 (max $8,046; single 3+ AGI limit $61,555); $59,899 and Rev. Proc. 2024-61 look like TY2024/mis-cite |
| CTC | $2,000/child TY2025, $1,700 refundable, phase-out $200k/$400k (IRC 24(b)(1)) | NEW; DIFFERS from seedProgramParameters ($2,200 from 2026) and wrong-looking: OBBBA made it $2,200 from TY2025 |
| AOC / LLC | MAGI phase-out $80-90k single, $160-180k MFJ; AOC max $2,500; LLC 20% of $10,000 = $2,000 | NEW |
| Saver's credit | AGI <= $39,500 / $59,250 HoH / $79,000 MFJ (Rev. Proc. 2024-40 s3.13) | NEW |
| CDCC | expense cap $3,000 / $6,000; rate 35% down to 20%; | NEW (OBBBA/2026 changes not reflected) |
| SEBT | 185% FPL or SNAP/Medicaid/TANF; $40/child/month Jun-Aug; ages 6-18; PL 117-328 s502(c); 42 USC 1762 | NEW; age band flagged by the file itself as guidance, not statute |
| Lifeline | 135% FPL, $9.25; adjunct SNAP/Medicaid/SSI/FPHA/Veterans Pension; 47 CFR 54.409; ACP ended 2024-06-01 | NEW |
| Document recency | income doc 30 days (273.2(f)(1)(iii)), utility bill 90d federal (273.9(d)(6)(ii)), PA LIHEAP 60d (55 Pa. Code 601.31), MD OHEP 30d (COMAR 07.01.10), ID not expired | NEW; wrong-looking: federal rules set no 30/90-day document ages |
| ABAWD work verification | 80 hours/month, age 18-64 | MATCH (80 hrs); cites "OBBBA s3101", "PL 119-21 s2001" -- invalid |
| CHIP | 200% FPL floor, 42 CFR 457.310 | NEW; wrong-looking: no federal 200% floor in statute for all states |
| Medicaid reasonable compatibility | 10% federal floor, 42 CFR 435.952 | NEW; the 10% margin is state-set, not a federal floor (lead only) |
| IEVS discrepancy | threshold 10% (1000 basis points) AND > $100/month (10000 cents); 42 USC 1320b-7; 7 CFR 272.8, 273.12(c)(1); 42 CFR 435.940; 45 CFR 205.56 | NEW; design: integer encoding discrepancy_pct = cents*10000/ievs_cents |
Design ideas: Z3 axioms with predicates pre-computed by a gateway; unsat core as the audit; "moved to migration" markers; coverage-harness gap closing against policyengine-us variables (ssi_asset_eligible, ssi_disabled, ssi_blind, ssi_aged) -- a lead: PolicyEngine variable names as a coverage checklist.

### COUNTS
List had 73 files; 68 unique by md5 (5 exact duplicate pairs plus 4 formatting-only variant pairs). All 73 read. Files with nothing useful: seedProgramDisplayConfig.ts (UI display columns only), snapQcTrees.ts (ML-prior stub, not rule data).
