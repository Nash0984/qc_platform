# Rounding conflicts: what 7 CFR 273.9 and 273.10 say

Read 2026-10-10 from the Cornell LII mirror of the CFR (https://www.law.cornell.edu/cfr/text/7/273.10 and /273.9). That is a secondary copy, so this is evidence tier 1. The eCFR pages themselves could not be read (fetch tool blocked them, Firecrawl out of credits). Quotes are the tool's short excerpts; the rest is its paraphrase. Re-check against eCFR before any rule is promoted to tier 0.

## Result: rounding is a STATE OPTION, not one federal rule

| Item | Text (273.10) | Consequence for our rules |
|---|---|---|
| Net income calculations, (e)(1)(ii) | State picks (A) round down cents 1-49, up 50-99 (half-up to whole dollar), or (B) use the state TANF rounding rule | Rounding of net income inputs belongs in the state layer. JAWN's floors on the 20% deduction and on half of income are not what option (A) says. |
| 30% of net, (e)(2)(ii)(A) | State picks (1) round the 30% up to the next dollar, or (2) leave the 30% unrounded and round the allotment down to the next lower dollar | Our rule l33 (round up) is option 1. It is a state choice. The z3 optimiser (truncate) matches neither option. Need a per-state `rounding_option` rule. |
| Initial-month minimum, (e)(2)(ii)(B) | Initial-month allotment under $10 means no benefit that month | Missing in JAWN and in our rules. Add. |
| Minimum benefit, (e)(2)(ii)(C) | Not in the initial month; 1-2 person households; 8 percent of the 1-person maximum, rounded to the nearest whole dollar | FY2026: 8% of $298 = $23.84, so $24. Matches JAWN's $24. JAWN's `benefit > 0` guard has no basis in this text. |

## Other facts confirmed or corrected
- Earned income deduction is 273.9(d)(2): "Twenty percent of gross earned income". Not (d)(1). Citations in C-001 fixed 2026-11-29 (`snap.param.earned_ded_pct` in `settings/rules/snap.json` and the recovered copy in `rules-006.json`).
- Standard deduction is 273.9(d)(1): 8.31 percent of the monthly net income eligibility standard by household size, rounded up to the nearest whole dollar, with minimums adjusted yearly. QC hardcodes 198/219/244 in JAWN are not derived this way (C-002).
- Excess shelter, 273.9(d)(6)(ii): shelter above 50 percent of income after all other deductions. Cap applies only when no elderly or disabled member (matches C-005).
- SUA rounding, (d)(6)(iii)(B): rounded to the nearest whole dollar.
- Homeless shelter deduction is a separate deduction in (e)(1)(i); the page shows a stale $143 figure, so the current amount needs a source.

## Open
- Which option each state uses (needs the state SNAP manual layer): rounding of net income, rounding of the 30%.
- The tolerance and FY2027 values are unchanged by this check.
