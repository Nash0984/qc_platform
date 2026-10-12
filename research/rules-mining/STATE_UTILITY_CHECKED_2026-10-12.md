# State utility allowances: checked against state publications (2026-10-12)
Bar: state publication only. Aggregators never count. FY2027 left blank where not found.
USDA publishes no per-state SUA table; the Aug 24 2026 memo only lets states raise FY26 values by CPI 3.5%.

## Live (config/rules/snap-state-utility.json, 25 rules, lint clean)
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
