# JAWN SNAP rules: state-options (extracted, unverified against official text)
Source: ../jawn-reference/legacy/jawn; `_live/*` cited by function name.

### V-020 State BBCE gross limits
- **Category:** Eligibility, state option
- **Priority:** P0
- **Source:**
  - MD: `md.rules.ts:62-79`; `seedZ3FormalRules.ts:3743-3760`.
  - PA: `pa.rules.ts:48-66`.
  - NY tiers: `ny.rules.ts:108-177`.
  - UT, IN, VA, CA, DC, NM, MI: `seedZ3FormalRules.ts:3107-3326`.
  - AK, AZ: the `*_SNAP_RULES.json` files.
- **Plain English:** Each state's gross income cap as a percent of FPL:

| State | Cap (% FPL) |
|---|---|
| MD, VA, CA, DC, MI, AK | 200 |
| AZ | 185 |
| NM | 165 |
| PA | 160 |
| NY | 200 / 150 / 130 by tier |
| UT, IN | 130 |

- **Specification:**
  - Given an MD household of 1 with gross $2,500 and FPL (illustrative) $1,304. When checked, then 250,000 ≤ 260,800 passes.
  - Given a NY household with no elderly member, no child, and earned income. When tiered, then Tier B applies at 150% FPL.
- **Parameters:** Percent per state, FPL.
- **Suspected defect:**
  - The Z3 gross axioms are unconditional. Elderly and disabled households that are exempt from the gross test are not carved out.
  - MD citations conflict across files: COMAR 07.03.13.08 versus 07.03.17.04, and program codes `md_snap`, `MD_SNAP` and `SNAP`.
  - NY's three tiers conflict if all three are asserted together. Tier gating is not visible in the staged code.
  - NY Tier B at 150% and the UT/IN 130% values are not verifiable from the sources.
  - NM and MI carry unusual citation forms.
- **Confidence:** Low. SME question: please confirm each state's current BBCE percentage and any household-type tiering.

### V-021 State resource limits (PA, MD)
- **Category:** Eligibility, resources
- **Priority:** P0
- **Source:** `pa.rules.ts:68-85`; `md.rules.ts:81-98`; `ruleExtraction.service.ts:1168-1174`.
- **Plain English:** PA applies a $2,750 resource cap. MD's rule file waives the resource test entirely. MD's extraction seed still states $2,750 / $4,250.
- **Specification:**
  - Given a PA household with `resourceCents=300000`. When checked, then 300,000 > 275,000 fails.
  - Given an MD BBCE household with $50,000 in resources. When checked, then `(assert true)` passes.
- **Parameters:** 275000 cents (PA), `assert true` (MD).
- **Suspected defect:**
  - $2,750 and $4,250 are stale. The live fallbacks are $3,000 and $4,500.
  - The PA axiom is a single unconditional cap with no elderly/disabled tier and no exemption for SSI/TANF/GA households, though its own description says both exist.
  - MD's seed and its rule file contradict each other.
- **Confidence:** Medium. SME question: what is PA's real resource policy under BBCE?

### V-022 `*_SNAP_RULES.json` encoding and CA ABAWD
- **Category:** Eligibility, state
- **Priority:** P0
- **Source:** `AK_SNAP_RULES.json`, `AZ_SNAP_RULES.json`, `CA_SNAP_RULES.json` (single-line files; rule IDs `ak_snap_*`, `az_snap_*`, `ca_snap_*`).
- **Plain English:** Alaska uses BBCE at 200% FPL. Arizona uses BBCE at 185% FPL. California uses BBCE at 200% FPL with no asset test. California ABAWD covers ages 18–64, 80 hours a month, and a work-exemption list.
- **Specification:**
  - Given an AZ household with gross income above 185% FPL. When `Implies(income ≤ limit, eligible)` is evaluated, then nothing forces ineligibility.
  - Given a CA adult aged 40 with no dependents who has used 3 months and works 0 hours. When evaluated, then `abawd_months_used < 3` is false, so the permission does not apply.
- **Parameters:** 200 / 185 / 200 percent; 3 months; 80 hours; "child under 6".
- **Suspected defect:**
  - The AK, AZ and CA gross rules are written as `Implies(income ≤ limit, eligible)`. That is sufficiency, not necessity, so an over-limit household is never rejected by the rule.
  - The CA `has_dependents` and `caring_child_under_6` conditions do not match the post-P.L. 119-21 threshold of a child under 14.
  - CA cites MPP §63-410 and W&IC §18922, which I could not verify.
- **Confidence:** Medium. SME question: what is the evaluator's semantic for `Implies` rules, and what is California's actual dependent-child age threshold?

### V-023 Maryland SNAP extraction seed
- **Category:** Validation, rule source
- **Priority:** P0
- **Source:** `ruleExtraction.service.ts:1153-1224`.
- **Plain English:** Ten Maryland SNAP clause texts are fed to an LLM to formalize into rules. They include gross 200% FPL, resources $2,750 / $4,250, and ABAWD 18–64 with an exemption for a dependent under 6.
- **Specification:** Given the seed runs. When each clause is extracted, then a formal rule is stored with confidence 0.85 if the syntax is valid.
- **Parameters:** Citation strings (COMAR 07.03.17.0x), source URL, effective date 2024-01-01.
- **Suspected defect:** The clause texts are stale or inconsistent with other files.
  - Resources conflict with the BBCE waiver in `md.rules.ts` and the FY2026 limits.
  - The "child under 6" ABAWD exemption conflicts with the P.L. 119-21 threshold.
  - The statutory source row is stored under jurisdiction `US` although its citation is Maryland COMAR.
- **Confidence:** High
