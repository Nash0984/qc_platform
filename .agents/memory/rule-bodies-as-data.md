---
name: Rule bodies as data
description: Owner-directed architecture for maintaining eligibility and QC rule bodies.
---

Policy and parameter bodies must be data loaded and maintained through the application UI, not program-specific constants embedded in server or runtime code. Generic engine code may parse, validate, trace, and execute versioned rule records. UI imports create inactive proposals that follow the existing owner review workflow.

The owner clarified that “the rules engine governs everything.” Treat this as the established product architecture, including predictive workflows, not a new architecture choice needing approval.

**Why:** The owner corrected a proposal to separately reconsider QC rules while integrating predictive analytics.

**How to apply:** Verify and repair connections to the shared engine within the requested workflow. Distinguish that implementation check from questions about missing historical case facts; a predictive model must not become a competing policy authority.

**Why:** The owner explicitly requires uploadable, maintainable rule parameters and a shared rule-driven system across programs and jurisdictions.

**How to apply:** Store rule content as versioned data records with source and effective-period evidence. Keep official eligibility outcomes subject to staff confirmation; solver agreement and source capture alone do not establish legal authority or a complete decision.

The owner is the sole project decision-maker and subject-matter expert for these program rules. The owner says material they supplied is present because they provided it as correct and complete; do not withhold its use or implementation solely while waiting for external regulatory sign-off. Surface a concrete source conflict or implementation gap instead of inventing an approval gate.

**Why:** The owner stated this directly on 2026-11-24 and asked that their expertise not be treated as a reason to defer using the rule materials they supplied.

**How to apply:** Use owner-supplied policy material in the product workflow, while still checking that the code actually ingests and uses it, preserving citation/effective-date provenance, and clearly reporting any concrete contradiction or missing executable path.

When looking for rules, include the project's rules-as-code, compliance-by-design, documents-as-code, and notices-as-code work, along with the policy and notice authoring portals.

**Why:** The owner asked to remember these as sources for finding existing rules and related work.

**How to apply:** Check the applicable project sources before repeating discovery. Trace what the portals author to the records and notices the product actually uses, and check governing authority and dates before relying on a rule.

When a proposal reads a new parameter, deliver the parameter proposals separately and have them installed through the existing approval flow before offering the dependent check proposals.

**Why:** The governed proposal flow validates dependencies against installed rules, not other unapproved proposals. This preserves independent approval of the underlying policy values without bypassing validation.

For Medicaid and CHIP historical review, an eCFR page labeled current does not establish what requirement applied on the case date. Check the historical regulation and the CMS November 18, 2025 guidance on the Section 71102 moratorium before encoding amendments with deferred compliance.

**Why:** Congress limited enforcement of certain 2024 amendments; the earlier termination-review continuation requirement still matters even while newly published language has a later compliance path.

Build toward equivalent Medicaid and CHIP coverage across jurisdictions. Encode both the federal baseline and separately sourced state, territorial, and applicable local policy options and roles. Capture who can make an eligibility decision, when authority is delegated, and who handles appeals where those responsibilities differ.

**Why:** The owner requires full coverage at each level where overlapping rules exist. A federal baseline can coexist with a jurisdiction-specific election or assignment; it is not a substitute for the latter.

**How to apply:** Match existing source material to the checks the software needs. Distinguish supported inheritance, jurisdiction-specific rules, and unresolved coverage; a common checklist or a historical figure does not constitute parity. When runtime rows are absent, trace loaders, seeds and configuration before calling the rule work missing; treat the existing corpus as intentional building blocks, not random records. Put the verified rules to work in the existing product rather than creating another corpus.

The owner states that the applicable rules have already been gathered and counted. Treat missing runtime rows as a software ingestion or configuration problem until the existing corpus is traced, rather than restarting source collection.

**Why:** The owner clarified that the gathered rules exist and the unresolved concern is whether the software loads and uses them correctly.

**How to apply:** Trace the actual source-to-database-to-engine path first. Reuse prior source review and tests where versions match, then report precisely what is or is not connected to runtime.

QC Platform's intended scope is nationwide quality control for the U.S. social safety net, across SNAP, Medicaid, and the other applicable programs and jurisdictions. A first customer demonstration is not a limit on the product's scope. The owner identifies the existing rules, government specifications, and procurement evidence as the starting material for building it.

**Why:** The product was designed from public-program rules and real agency requirements. Regulatory sign-off comes after the applicable workflows are complete and demonstrable, not before the work can begin.

**How to apply:** Reuse the existing sources and verify what the software actually executes for the jurisdiction, program, and case period. Keep source coverage, working software, and formal acceptance separate. One state can prove a workflow, not white-label portability. Demonstrate portability by deploying the same release independently with meaningfully different approved policies and verifying that the databases and agency data stay separate.

The owner confirmed that the captured AOTC predicate means an income-limit check only, not the credit phaseout calculation or a complete AOTC decision.

**Why:** The captured source body used “phase-out” terminology while asserting only an income boundary; the owner chose the narrower predicate meaning.

**How to apply:** Keep the AOTC income-limit test separate from phaseout-range and credit-amount rules, and retain the filing-status exclusions and strict upper boundary.
