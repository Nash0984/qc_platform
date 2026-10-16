> Reframed 2026-10-06: state data matters to the QC sidecar only as per-state parameters and element definitions. See APP_CONCEPT.md. Content below predates the reframe.

# Scope: how many states can we cover, and what "covered" means

You said: as many states as we have coverage for, and work it out as we go. This is what the uploads support today.

## What the corpus holds
| Layer | Coverage | Depth |
|---|---|---|
| Rule library (axioms) | 46 states with SNAP axioms; DC, MI, NM, UT, VA have SNAP rules only in a misfiled energy file | about 2 SNAP rules per state (gross-income % and resource limit) |
| SNAP state options seed | all 50 states, DC and 5 territories (56 rows) | utility allowances (SUA, heating/cooling, phone), BBCE flag and % |
| Medicaid axioms | 33 states have SNAP + TANF + Medicaid together | one income test each |
| Citations | the jurisdiction citation file has no entries for AZ, CO, DE, GA, MA, NC, NJ or WA (which have axioms), but does have DC, MI, NM, UT, VA (which have none) | uneven |

## Why axiom count is the wrong measure for a Shadow QC
A shadow determination needs the whole federal SNAP calculation (gross and net income, earned-income deduction, standard deduction, dependent care, medical, child support, shelter and utility, allotment, resource test, categorical eligibility) plus the state options that change it. Per state, that is a parameter set, not a handful of rules:
- BBCE on or off, gross-income %, asset test, SUA tiers and the year they apply to
- Standard medical deduction option, child support treatment, homeless shelter deduction
- Certification and reporting rules (simplified reporting, change-report thresholds)
- Verification requirements and the QC-relevant error elements

The federal logic is written once. States differ by data. So the coverage target is: one verified federal engine plus a verified parameter set per state per fiscal year.

## What I found when I checked values
- The 56-row options seed has real structure (SUA, heating/cooling, phone, BBCE) but its sources are state plans plus an aggregator website; one state's seed contradicts the FNS June 2026 BBCE chart (TX: seed says no BBCE, 130%; chart says 165%).
- I checked 15 states against the FNS chart earlier: 8 of 15 had wrong SNAP values in the rule files. Nothing else has been verified to a primary source.
- Result: 51 jurisdictions have data, zero are verified enough to rely on. Verification is the work, and it is the same work per state.

## Proposed approach (no assumptions locked in)
1. Build the federal engine and the parameter schema first; it needs no state data.
2. Load every state's seeded values as unverified, flagged by source.
3. Verify in waves, by primary source, and mark each value with source, date and who verified. A state is "covered" only when all its parameters for the fiscal year are verified.
4. The app shows coverage per state honestly: verified, partly verified, seeded only.

Wave order is yours to set; a sensible default is states where you can get de-identified QC or case samples, then the largest caseloads, then the rest. See state_coverage_matrix.csv for the per-state detail.

## Questions this raises
1. Is verification something you want me to do from primary sources (FNS charts, state manuals), or do you have a trusted source for some states (your Master Register)?
2. Should the first working application cover all states at the "seeded, unverified" level with a few verified, or only verified states?
3. Do you have a view on which states to verify first?
