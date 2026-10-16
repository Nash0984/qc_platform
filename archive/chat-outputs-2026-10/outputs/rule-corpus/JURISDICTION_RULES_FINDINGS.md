# Jurisdiction and federal rule files: findings (19 files read in full)

Source: the `*.rules.ts` files you attached (Z3 axioms). Evidence is the code itself plus three external checks. The external checks are marked **[ext]**. The FNS chart and the Texas statute were read through a fetch tool that summarizes pages, so confirm them against the PDFs before relying on them.

## 1. What exists
- 16 states, 2 cities, and a federal baseline: WV, WI, WA, TX, TN, SC, PA, OR, OK, OH, NY, NV, NJ, NE, plus IL and FL (only inside the combined `tx-fl-oh-il` file), NYC, PHL, and about 60 federal axioms. The attached `ga.rules`, `fl.rules`, `md.rules` and the other 30+ states were not supplied.
- Each state has about 5 axioms: SNAP gross income, a SNAP resource rule, a TANF time limit, a TANF income screen, and Medicaid MAGI. That is a screening gate, not a determination. There is no deduction logic, no shelter or utility logic, no allotment, and no certification period. Net income appears only in TX, OH and IL.
- Every state rule carries one `effectiveDate`, `FY2026`, imported from `ga.rules`. The high-gap file says outright that this date "was a blanket seed assumption, not a verified effective date." There is no rule version history. **A shadow-QC product that re-determines FFY2022–2025 samples needs the rules as they stood in each period, and this corpus is a single undated snapshot.**
- The PHL file ends with a comment promising Maryland SNAP, TANF, Medicaid, OHEP and CCAP axioms, then contains none. The Maryland file was not supplied.

## 2. State SNAP values against the FNS BBCE chart (June 2026) [ext]
| State | In the code | FNS chart | Result |
|---|---|---|---|
| TX | No BBCE, 130%, resource $2,750 | BBCE 165%, asset limit $5,000 | wrong |
| TN | No BBCE, 130%, $2,750 | not listed as BBCE | income right; resource limit is stale (see 3) |
| OK | No BBCE, 130%, $2,750 | BBCE 130%, no asset limit | resource rule wrong |
| NE | 130%, $2,750 (file notes the options registry says 165%) | BBCE 165%, $25,000 liquid | wrong; the file's own registry was right |
| WV | No BBCE, 130%, $2,750 | BBCE 200%, no asset limit | wrong |
| SC | 130%, $2,750 | 130%, no asset limit | resource rule wrong |
| OH | `oh.rules` 200%; `tx-fl-oh-il` re-adds the "retired" 130% axiom | 130%, no asset limit | 200% is wrong; both axioms are asserted together, so the 130% one binds |
| PA | `pa.rules` 160% plus a $2,750 resource axiom; `pa-programs` 160% with no resource axiom | 200%, no asset limit | 160% is stale; the resource axiom is wrong |
| OR | 185% | 200% | wrong |
| IL, WI, WA, NJ, NV | 165, 200, 200, 185, 200 | same | match |
| NY | three tiers 200/150/130 | chart lists two programs at 200% and 150% | tier C (130%) not confirmed |

Eight of the 15 states I could compare have at least one wrong SNAP value. A resource axiom that rejects households over $2,750 produces false denials in every state where the chart shows no asset limit.

## 3. Defects in the logic itself
1. **Stale resource limits.** Every `resourceCents <= 275000` axiom uses $2,750. FY2026 limits are $3,000, and $4,500 with an elderly or disabled member, unchanged from the prior year [ext]. The $4,250 elderly/disabled limit is stated in the descriptions but never encoded, so those households get the standard limit.
2. **"Waived" axioms prove nothing.** `(assert (<= resourceCents 999999999))` appears in NJ, WI, NYC, NV, OR, WA and NY. It is always true. It records that a rule was waived without testing anything.
3. **Duplicate IDs with conflicting content.** `fr_pa_snap_gross_income_160fpl`, `fr_pa_tanf_income_185fpl`, `fr_pa_tanf_lifetime_limit` and `fr_pa_medicaid_magi_138fpl` exist in both PA files with different program-code casing (`pa_snap` vs `PA_SNAP`), different domains, different rule types and different citations. The seed note says conflicts update in place, so which version wins depends on load order.
4. **Time limits mis-modeled.** Texas: the file says "no shorter state limit." Texas Human Resources Code 31.0065 sets 12, 24 or 36 months by education and work history [ext]. SC (24 months in 10 years) and OH (36 in 60) are encoded as plain cumulative caps with no window. Each state invents its own variable name (`tanfCountableMonths`, `owfCountableMonths`, `snaCountableMonths`), so there is no shared fact schema.
5. **Wrong poverty-line figure.** NY, OK, NV and NE descriptions say "$2,072/month at 100% FPL for a 3-person household in 2025." That is the 2023 figure ($24,860 / 12). The 2025 figure is $2,221.
6. **TANF income as "~N% FPL".** NY, NV, NE, OR, SC and others encode a rounded percentage in place of the state's dollar payment standard. The NY file itself says the real standard is DB-backed. The axiom and the real test can disagree.
7. **Unconditional federal gross-income test.** `fr_fed_snap_gross_income` says categorically eligible households are exempt but asserts the 130% test with no condition. If the solver combines federal and state layers by conjunction, every BBCE household above 130% is UNSAT. I have not seen the solver service, so I cannot say how layers combine.
8. **PHL LOOP.** The assessment-increase axiom admits the program notice says "≥300% in the most recent year or ≥100% over 3 years" and encodes only ≥100. The homestead exemption is asserted as an equality (`= homesteadExemptionCents 10000000`), which is a constant, not an eligibility test. The senior tax freeze uses one income cap with no single/married split.
9. **High-gap candidates** register two rules and strip their dates. This is a sound pattern. The file depends on `seedHighGapAxioms`, which was not supplied.

## 4. Federal baseline: items to verify (my recollection, not confirmed)
- SSI: `fr_fed_ssi_asset_limit` asserts `countableResources <= 200000` while a sibling file's comment says that axiom is "in dollars." One of the two is off by 100. The couple limit ($3,000) is not encoded. The two benefit-rate axioms differ (`<` vs `<=`). The FBR literal is the 2025 value; 2026 differs.
- EITC: the "TY2025" AGI ceiling $59,899 matches what I recall as the TY2023 table. Check Rev. Proc. 2024-40.
- CTC: description says $2,000 per child for TY2025; OBBBA raised it to $2,200. The "ceiling" axiom treats $400,000 as fully phased out, but the phase-out only begins there.
- OBBBA section numbers: the Medicaid work requirement is cited as "§4001" (a House-bill number as I recall; I believe the enacted section is 71119). The exemptions listed are five; the enacted list is longer (for example, parents of children 13 and under). The "6% payment error rate triggers enhanced work-hour verification" axiom is not something I can confirm; the 6% line I know of governs the FY2028 benefit cost share. `fr_fed_snap_state_cost_sharing_hr1` asserts a "cap" of 75% where the law sets a share. Both are fiscal facts about a state, not tests on a case.
- The file corrects an earlier "§10106" citation to §10104 for the internet exclusion, then uses §10104 again for the 6% rule.

## 5. What this means for the product
- The rules are not ready to serve as ground truth. About half the states I could check carry wrong SNAP values, and none are versioned by year.
- The strongest parts are the structure (an ID, a citation, a Z3 expression and a domain per rule) and the integer-cents discipline. Both are worth keeping.
- For Shadow QC the fix is a rules table keyed by state, program and fiscal-year period, loaded from verified sources (FNS charts, state manuals), with each row carrying its source and verification date. The existing axioms can seed it, but none should be trusted until each value is checked.

---

# Batch 2 (20 more files, mostly re-sends)

New to me: md.rules, fed.rules, state-energy.rules, state-tax-credits.rules. The other files are the same IDs and values as batch 1 with condensed formatting. ok.rules and pa-programs.rules were re-read and confirm batch 1 notes.

## 6. Maryland (md.rules)
- Six sub-test axioms, with its own `MD_FY2026` date constant instead of the shared one.
- SNAP gross income is 200% (BBCE). The resource waiver is `(assert true)`, which is an always-true rule that proves nothing.
- TANF income axiom is 185% FPL, but the file header says 200%. One of them is wrong; the code and its comment disagree.
- Two MD OHEP rules exist under different program codes: `fr_md_ohep_income_60smi` (md_ohep) in md.rules and `fr_md_ohep_60smi` (LIHEAP) in state-energy.rules. A third, `fr_md_doc_utility_bill_30d`, sits under MD_LIHEAP in the federal baseline.
- phl.rules promises MD_SNAP, MD_TANF, MD_MEDASSIST, MD_OHEP and MD_CCAP axioms. md.rules has no CCAP axiom and uses lowercase program codes where phl uses uppercase.

## 7. Federal (fed.rules)
- The file itself says the production parser needs exactly one `(assert ...)` per row, and that a combined axiom was silently skipped on every run. Rules in shapes the parser doesn't support are dropped without an error. That means a rule can exist in the table and never run.
- Two WIC axioms: a bypass (`receives_snap`, `receives_tanf` or `receives_medicaid` implies `wic_income_test_passed`) and a 185% FPL test that applies when `wic_adjunct_ok` is false. `wic_adjunct_ok` is a separate variable, nothing in the solver ties it to the `receives_*` flags, so the two can disagree.

## 8. Energy (state-energy.rules)
- LIHEAP is 60% of state median income for MD, IN, VA, PA, DC, NM, CA, IL and NY.
- The file also contains misfiled SNAP and Medicaid axioms for UT (130%), IN (130%), VA (200%), CA (200%), DC (200%), NM (165%) and MI (200%). They live in an energy file, so a loader keyed by file would miss them or double-load them.
- DC TANF uses `(< totalTanfMonthsReceived 60)`: strict, and a different variable name. Every other state uses `<= 60` on `tanfCountableMonths`. A DC household at exactly 60 months is treated differently.
- The file ends with a dangling comment header for PHL axioms.
- Comments give other LIHEAP bases (TX 150% FPIG, MN 50% SMI, WA 150% FPL, OH 175% FPG). Those aren't encoded.
- NOT verified this turn: I couldn't reach the FNS BBCE chart, so these SNAP values are unchecked.

## 9. State tax credits (state-tax-credits.rules)
- For MD (50%), CA CalEITC, DC (70%), VA (15%), PA (15%), MI (30%), NM (25%), IN (9%) and CalYCTC, the only logic in Z3 is `earnedIncome > 0` and an AGI ceiling. The percentage rate and refundability are only in prose, so the solver can't check the credit amount.
- The AGI ceilings come from an imported constant, but the descriptions hard-code a dollar figure for a specific tax year. The text and the constant can drift apart.
- The rates are from the file's prose and my own recollection, and several may be out of date (PA, VA and IN in particular). Verify before use.
- Imports `jurisdictionEitcTables`, which I haven't been given.

## 10. Data file coupled to the solver (pa-programs.rules)
- Imports the solver cache invalidator and a logger, and defines an unused `_flushSeededJurisdictionCaches`. A pure data file now depends on the solver service.
- Still has no `tenantId` and no `effectiveDate` on its axioms.

## Still missing
ga.rules (every state imports `FY2026` and `StateAxiomSeed` from it), fl.rules, seedHighGapAxioms, jurisdictionEitcTables, derivedAssertions, the solver service and hybrid gateway, and the remaining states.
