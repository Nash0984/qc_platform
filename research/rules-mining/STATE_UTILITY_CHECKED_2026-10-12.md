# State utility allowances: checked against state publications (2026-10-12)
Bar: state publication only. Aggregators never count. FY2027 left blank where not found.
USDA publishes no per-state SUA table; the Aug 24 2026 memo only lets states raise FY26 values by CPI 3.5%.

## Live (settings/rules/snap-state-utility.json, 25 rules, lint clean)
- NY (OTDA GIS 25DC059, FFY2026): rest of state 877/355/32, Nassau+Suffolk 988/388/32, NYC 1062/419/32 (dollars: heat-cool / limited / phone). FY2027 not found.
- MD (AT 26-05): 572/350/40. FY2027 not found.
- CA (ACIN I-46-25): 663/170/20. FY2027 not found.
- AZ (DES FAA6 page): FY26 323|438, 149|201, 44; FY27 335|454, 154|208, 46 (households 1-3 | 4+).

## Staged values that were WRONG
- MD limited 557 (real 350). NY limited 553 (real 355/388/419) and missing Nassau/Suffolk tier. AZ missed the 4+ household tier. IL (all three) matches nothing published.
- Staged "sua" = limited utility allowance, not "without heating tier".

## Not verified (no reachable state publication)
- ME: state PDFs blocked to automated reading (robots). Rule 248P FFY2027 page confirms effective 2026-10-01 only.
- MO: manual page shows FY2025 values (495/363/158/79, IM-50 2024-09-23); FY26/27 not posted there.
- IL: 89 Ill. Adm. Code 121.63(g)(3) shows FY2025 (532/445/76/65, eff 2024-10-01).
- PA, NJ, VA, DE: no state document reached.
- BBCE percentages: not checked this pass.

## Element 110 (Age)
On the 380 worksheet (Basic Program Requirements) and Handbook 310 section 811 (verify age when eligibility or allotment is affected). Added to the element list. The 380-1 instructions give no nature codes for 110 (they start at 111), so no nature restriction is set; a finding on 110 accepts any valid nature code. Question for the FNS regional office: which nature codes apply to age errors.
Reversed 2026-10-19: 110 removed from the error element list (FNS-380-1 lists elements from 111).

## Federal reviewer role audit (2026-10-12)
fna_reviewer holds only case:read:all and analytics:read:state, so it cannot write. The readOnly flag is shown in the UI but not enforced in code; protection rests on the role having no write permissions. Duty text cites QC Policy Memo 17-01.
## Giannella trees
Present for AZ, ME, MD, MO only (49 of 53 missing: Drive zip over the connector limit). Feature definitions not stated on the images; reuse permission for a white-label product not yet requested from the author.

## State options loaded (settings/rules/snap-state-options.json, 143 rules, tier 1, lint clean)
Source: FNS State Options Report 17th ed., state profiles, data reference Oct 2024. 11 states (AZ ME MO CA PA NJ DE MD IL NY VA); NYC uses NY's. Options: BBCE yes/no, certification period lengths, child-support disqualification, comparable disqualification, drug felony, program administration, reporting, TBA, child-support treatment, utility treatment (mandatory SUA), E&T programs, work-requirement disqualification period and household rule.
- Missouri: No BBCE (JAWN never claimed BBCE for MO; staged 130% is correct).
- Not loaded: ABAWD discretionary exemptions (changed by the 2025 federal law; the enrolled text is not in the sources). Demonstration projects (CAP, ESAP, SMD). BBCE income percentages (not in this report).
- Virginia: SUAs are NOT mandatory (optional) per the report.
