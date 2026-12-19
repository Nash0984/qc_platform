---
name: Project boundaries and engineering posture
description: Keep QC Platform distinct and optimize its active new build against current evidence.
---

Both this Replit project and the connected GitHub repository, `Nash0984/qc_platform`, are QC Platform. A registered mockup artifact may live in the same checkout but is not the runtime app. Research notes or extracts about JAWN and public competitor claims are not QC Platform code, approved rules, or implemented behavior.

**Why:** The owner explicitly corrected a mistaken project name and confirmed that both locations are QC Platform.

**How to apply:** Use `qc_platform` for both locations; do not infer another product or integration from the mistaken name.

Screens must not be labeled with repository names.

**Why:** The owner explicitly requested product screens without repository-name labels.

**How to apply:** Use functional screen and panel titles. Preserve repository attribution in source provenance rather than turning it into a product screen name.

Treat JAWNmono1 as a historical pattern reference, not the current state of sibling products.

**Why:** The owner described JAWNmono1 as a five-month-old snapshot containing useful patterns.

**How to apply:** Compare useful patterns against the destination product's current implementation before recommending changes. Keep source inspection separate from implementation and do not infer current sibling capabilities or copy sibling code into QC Platform without explicit authorization.

JAWNarch is an umbrella project containing multiple artifacts with distinct responsibilities; do not assume one artifact provides all capabilities in the repository or that behavior in one artifact exists in another. The artifacts are intended to remain aligned, but version drift occurs, so verify the actual revision and behavior of each artifact independently.

**Why:** The owner clarified that JAWNarch contains several different artifacts and that their versions are meant to align but sometimes diverge.

**How to apply:** Identify the specific JAWNarch artifact and pinned revision for each claim, then inspect that artifact's code and tests. Treat cross-artifact reuse as an explicit integration or version-alignment question, not as proof that the capability is already shared.

When sibling code may help, compare it with the current QC Platform implementation and identify specific beneficial candidates, redundant capabilities, and unsafe or unverified candidates. Label the evidence date and source access; do not present dated extracts as current live code.

Sibling seed files may contain valuable policy rules, axioms, parameters, and citations, but their migration and seeding mechanics are not trusted for reuse. The owner, a subject-matter expert in these programs, says the substantive policy content is useful even where those mechanics are faulty.

**Why:** The owner explicitly authorized reuse of rule content in sibling seeds while warning that the existing seed/migration implementation is unreliable.

**How to apply:** Extract and preserve the rule bodies and provenance as data, then adapt them to QC Platform's existing rule schema, validation, governance, and loader. Do not copy or replay sibling migration/seed scripts as the integration method; keep source policy content separate from its old deployment machinery.

The user states that QC Platform is a white-label service for public-benefit and tax-filing error prevention, with SNAP QC as a special focus. QC Platform and sibling products/repos already have predictive-analytics and machine-learning capabilities; treat BGL as one module, not the whole product. Map existing capabilities and complementary gaps before creating parallel systems or proposing transfers.

The owner says many pragmatic capabilities and outcomes have already been achieved across the portfolio; the current goal is to assemble and connect them, not rebuild them. Treat this as a direction to verify and integrate existing work, not as proof that every capability is current, production-wired, or evaluated.

**Why:** The owner explicitly clarified that the work is putting together goals already met, and asked for practical progress rather than duplicate implementation.

**How to apply:** Trace saved evidence to current code, tests, data contracts, and executable workflows before proposing a new feature. Separate captured, coded, tested, executed, operational, and evaluated status. Integrate existing paths where possible; implement only a demonstrated gap needed to make the agreed workflow work end to end.

The user says the U.S. program, jurisdiction, agency, and product universe is not finalized. Product design must let new agencies, benefit programs, tax programs, jurisdictions, and periods fit into the existing infrastructure without assuming a fixed allowlist or requiring compatibility shims for legacy behavior. Preserve original source labels and show unresolved mappings instead of forcing them into a closed catalog.

**Why:** The owner explicitly said the portfolio must continue to grow and that current agency/program coverage is incomplete.

**How to apply:** Derive coverage from the live or captured register, keep source identity and tenant identity distinct, make unknown values first-class, and verify that new configurations can use the existing rules, permissions, and evidence contracts.

The owner reiterates that SNAP QC is QC Platform's first focus because of its immediate product relevance after 2025 legislation, not the product boundary. The white-label platform should also include Medicaid and other services as transparent, source-backed value-add, not a black box or a research-only promise. The full product is the goal, not a SNAP-only release or a high-level feature list.

**Why:** The owner says SNAP QC is first because it is the most immediately applicable focus, while the white-label value also depends on Medicaid and other services.

**How to apply:** Keep SNAP QC first without narrowing product scope. Trace existing Medicaid and other program workflows, then connect only validated program, jurisdiction and effective-date rules to the shared engine with sources and uncovered areas visible. Distinguish coverage checks from missing implementations; do not treat research candidates as active policy.

For cross-repository rules inventory work, substantive benefit/tax rule bodies, axioms, parameters, calculations, ontologies and process logic are the core deliverable. Source viewers, architecture documents and SQL storage-integrity reviews support that work; they must not displace it or be presented as its completion.

**Why:** The owner repeatedly corrected a drift from the nationwide portfolio's existing policy logic toward QC-only counts and supporting technical work.

**How to apply:** Ground continuation in existing registers and captured source bodies, preserve demonstrated prior inspection, and prioritize reconciliation of substantive policy content over further interface polish or generic constraint classification.

Whole-corpus questions must include existing saved workbook body collections and external-corpus evidence, not just the canonical application's projected rule records. Report complete bodies, segmented rows, source locations, selected values and tests separately; retain overlap as explicit rather than excluding the larger corpus from the answer.

**Why:** Repeatedly reporting a smaller normalized register understated material already saved elsewhere and obscured unfinished projection/reconciliation work.

Keep the reusable nationwide source corpus product-neutral and lossless. Use streamable, linked machine records and native-format source bodies as the master; spreadsheets are derived summary views, not the authoritative store. Preserve federal and jurisdiction-specific layers, historical versions and unknown fields without application-specific inclusion filters.

**Why:** The owner explicitly wants the collected material available to any U.S. safety-net/tax rules engine and warned that a large spreadsheet would become unwieldy.

One operational inventory master must bind earlier registers as preserved source evidence; compatibility exports are not competing masters. Refreshes must retain historical bodies/observations and reuse unchanged identities. Do not delete original evidence or call consolidation complete merely because another index was created.

**Why:** The owner repeatedly challenged earlier single-source-of-truth claims that had not accounted for all saved registers and source bodies.

**How to apply:** Preserve every captured element and its context—not only legal text, executable rules or file lists. The downloadable ZIP is a compressed snapshot of that same master, not a second inventory. Distinguish this export from historical compressed source captures; reconcile those by content and source-version identity before claiming additions. Resume from existing checkpoints and accepted reviews rather than repeating completed work.

The user says QC Platform is still in development and a new build. They expect senior-engineer-level judgment and want us to correct or redesign choices when current evidence shows a more reliable, effective, or maintainable approach; do not preserve a weak design merely because it already exists.

Sibling repositories are read-only references for comparison and ideas; sibling executable code must not be copied, imported, vendored, or placed in QC Platform. Any needed capability must be implemented independently in QC Platform, using its own architecture, rules engine, data, authentication, and tests.

**Why:** The owner explicitly stated that sibling code should not be in this project.

**How to apply:** Inspect sibling code only in its own repository and revision. Transfer findings, requirements, and design ideas—not source code. Keep QC Platform's code and runtime boundaries separate.

Research and competitor findings must feed product development, not end at a report. For each material finding, verify current coverage and identify a concrete improvement with acceptance tests, a regression safeguard for an existing strength, or a reasoned decision not to adopt it. Seek to resolve unverified claims with available source and integration access; record specific blockers when verification cannot be completed.

For the sibling analytics and QC architecture review, the owner clarified that a source comparison is not completion: useful, missing capabilities should become working QC Platform systems. The source boundary still applies; implement the verified capabilities with QC’s own data, permissions, rules, and tests rather than copying sibling code.

For workflow reconstruction and product-improvement requests, reuse the corpora and code already saved in the workspace. Search recursively across current source and captured sibling trees, then trace several leads through their registrations, callers, and tests before choosing a reference. Do not create another corpus or make a report the deliverable unless explicitly requested; use the evidence to build and verify the workflow. A saved revision is a reference, not authority on whether the owner's current system works.

Start integrated QC workflow investigations with `jawn_iee`, then trace its reviewer and supervisor surfaces through `jawn_benefits_portal` and its case and document surfaces through `jawn_benefits_mobile`. Check the current upstream before relying on saved source. Treat `jawn_quality_control` and QC Platform as separate implementations, not substitutes for that integrated workflow.

**Why:** The owner identified the original integrated QC work in `jawn_iee`, with the web portal and mobile app as related surfaces, and asked that its established casework, machine learning, and analytics be understood before rebuilding anything.

Do not introduce record exchange between separately owned systems, even within the portfolio. Keep protections enforceable in code. Distinguish processing inside one system and its own client-to-backend requests from exchange between independent products.

**Why:** The owner explicitly requires separation for federally protected data and describes the system as compliance by design and compliance as code.

Keep unapproved demonstrations of policy logic out of startup rules, even when future-dated. Show the actual review action with a pending proposal and synthetic facts.

**Why:** Startup rule files install policy, not just examples; removing a file does not undo an earlier installation. A screenshot of a developer evaluator is not evidence of a working review journey.

**How to apply:** Exercise the existing proposal workflow in an isolated test environment. If an example was already installed, preserve its history and protect any separately approved changes when taking it out of force.

The owner expects completed work to reach the main application through the merge process; a handoff or isolated checkpoint is only an interim state, not the desired endpoint.

**Why:** The owner explicitly clarified that their goal is for the agent to merge the finished work.

**How to apply:** Keep the task open while implementation or required validation remains incomplete. Once complete, use the assigned task's merge path and report any remaining no-go conditions plainly. Do not publish or deploy as a substitute for merging.

**Why:** The user describes a wider white-label public-benefit/tax-filing accuracy product with a dedicated SNAP QC focus, and explicitly welcomes technically justified improvements during this new build.

**How to apply:** Design a shared white-label core with program- and jurisdiction-specific rules, data contracts, branding, and governance; keep SNAP QC specialized rather than assuming tax and benefit targets are interchangeable. Inspect current QC Platform and available sibling capabilities first. Prefer sound architecture over legacy assumptions, while preserving product and data boundaries. Before transferring code, identify the exact source/revision, verify behavior and license, explain compatibility and required changes, and keep sessions/databases separate. Do not move code without explicit direction.

The user operates as a solo shop and says substantial policy, rules, and product work already exists across their applications and repositories. Record discovered rules and capabilities as they are found; do not make the user repeat work or treat “not found in QC Platform” as “does not exist in the portfolio.”

Treat an unmapped, unverified, or missing-looking portfolio capability as an evidence-discovery task, not evidence of absence. Search saved repository trees and full body captures, artifact roots, branches, historical lineages, existing registers, and authorized connected sources before concluding it is absent; ask the user when a required source or permission is genuinely inaccessible.

**Why:** The owner clarified that gaps in the agent's own knowledge often mean the evidence has not yet been found, and expects continued internal source searches or a direct request for help.

**How to apply:** Preserve the exact source revision and inspection depth; distinguish unavailable, partly inspected, and fully inspected evidence; state the next useful search when a capability remains unresolved.

Preserve research findings incrementally in the existing inventory's evidence
and continuation records rather than relying on conversation recall or temporary
files. Before restarting discovery, consult
`research/rules-inventory/RESEARCH-CHECKPOINT.md` when present and verify its
source revisions against the intended work.

**Why:** The owner specifically raised context loss during lengthy research and
requires continuation without repeated searches or loss of inspected evidence.

**How to apply:** Save returned source evidence with exact provenance and
inspection limits, record the next unfinished operation, and link it to the
existing inventory. Keep detailed research state out of project memory; memory
holds this continuation rule, not a duplicate dataset or implementation log.

**Why:** The user explicitly expects the existing portfolio work to be gathered and reused because one person has already built it across products.

**How to apply:** Maintain the source inventory incrementally, capturing repository and commit, file or data layer, stable IDs, program, jurisdiction, effective period, exceptions, citations, logic form, and verification status. Link duplicate representations rather than counting or importing them as independent rules.

Before creating another inventory or rules catalog, search prior attempts in the current workspace, all relevant GitHub repositories, and the owner's separately organized Drive source folders. Reuse and reconcile prior work where sound; screen source material for provenance, authority, freshness, completeness, corruption, duplicates, conflicts, and synthetic/test status before allowing it into executable policy.

Maintain a centralized human-readable and machine-readable view of already captured rules and coverage depth, built on the existing registers rather than a parallel inventory. Consult it before repeating discovery or extraction and update it incrementally; keep product origin, source capture, runtime installation, and verification depth separate.

**Why:** The user explicitly requires reuse of registers already created, wants both people and AI to see the sum of captured work, and wants to avoid spending effort rediscovering unchanged material.

**How to apply:** Reconcile existing records without losing stable identities or inspection history. Derive both views from shared data; use revision/hash and review-scope evidence to reuse applicable work while invalidating stale claims.

**Why:** The user says analogous inventories and rule work have been attempted repeatedly across Replit projects, GitHub, and Drive, and expects existing work to be found rather than replaced; some collected files may be unreliable or noisy.

**How to apply:** Start by locating existing catalogs, source manifests, inventories, crosswalks, rule cards, coverage reports, workbooks, and snapshots. Preserve exact origins and versions. Mark material verified, candidate, or excluded with reasons; never equate file presence, a source manifest, a matching identifier, or an extracted claim with a validated rule. Call a repository or source fully inspected only when every in-scope file and content unit has been read or extracted with a type-appropriate method and reviewed; track partial/unreadable files and exclusions. When comments or documentation conflict with executable code, configuration, tests, or observed behavior, trust the latter. Before cross-project/source work, use Skill Finder and search the integration catalog regardless of current connection status; connect only relevant, authorized, preferably read-only services and preserve each product's data boundary.

**Why:** The user defines inspection as useful reading of all contents across every in-scope file type and explicitly wants implementation evidence to outweigh comments; discovery, counts, samples, and generated summaries are insufficient.

The user confirms that all data in the development repositories and dumps is synthetic and that there are no client records or PII.

**Why:** The user directly confirmed the development-data status and wants complete content inspection without a false client-data blocker.

**How to apply:** Treat inspected development data as synthetic unless evidence contradicts this statement; do not delay full-content review because of presumed client PII. Keep synthetic provenance clear and continue protecting credentials and secrets.

Read-only discovery and inspection of the owner's Replit and Neon databases across the tax-and-benefits portfolio is authorized as source research, including prior inventories, database-resident rules, axioms, parameters, ontologies, and SQL/engine logic. This is distinct from connecting QC Platform's runtime to a sibling database or merging product stores/sessions, which remain prohibited.

**Why:** The user explicitly requires database sources and prior database work to be gathered into the same existing registers, not limited to this checkout's rules. The user also corrected an assumption that a stored `test` marker classified the Replit development sources as test-only.

**How to apply:** Enumerate accessible source identities and inspect content read-only across the portfolio. Treat database/environment names and stored labels as metadata to reconcile, never authoritative scope exclusions. Do not infer portfolio scale or completeness from the first reachable connection; keep source provenance and runtime installation separate and protect credentials.

The user expects end-to-end quality control across agency eligibility/application and tax-filing processes, not only QC-specific sampling rules or an advisory screener.

**Why:** The user explicitly asked to validate independent eligibility and lifecycle capabilities so QC Platform can monitor all relevant parts of agency platforms, noting substantial existing work in sister repositories.

**How to apply:** Assess complete reference eligibility, calculations and lifecycle conformance by program, jurisdiction and period. Distinguish that capability from operating a replacement agency system or an authorized filing transmitter. Read-only integration is current behavior, not a ceiling on product scope. Identify existing sibling implementation before proposing new work, and distinguish historical inventory from currently verified source.

The owner declined migration to a multi-package workspace and requires continuing in the current project structure. Do not propose that migration again unless the owner asks.

**Why:** The owner explicitly declined the migration and asked to continue in the existing structure.

**How to apply:** Implement approved work within the current project; do not re-open the package-manager/workspace migration decision.

The required scope is a complete, source-backed rules system for the U.S. social safety net and tax-policy domain across every applicable jurisdiction: federal, state, local (including New York City), DC, Tribal Nations, territories, and other program-specific jurisdictions. Include current and historical rule/regulation versions already captured across the portfolio, in addition to specialized SNAP and SNAP-QC rule sets. An empty or unverified rule set is an uncovered area, never evidence that a jurisdiction has no applicable policy; every eligibility decision remains with a human.

**Why:** The user explicitly states that QC cannot assess what the platform does not know, requires all relevant programs and jurisdictions to be represented, and clarifies that nationwide all-program scope complements rather than replaces SNAP and SNAP-QC specialization.

**How to apply:** Build an auditable coverage inventory and fail closed when applicable rules are absent, stale, or unverified. Expand program and jurisdiction coverage from authoritative sources with effective dates and tests; preserve historical versions and source registries. Do not imply that a populated rule count is complete policy coverage.

Do not classify discovered files as in or out of scope before reading their complete usable content. First record every discovered file as a candidate, inspect it with a type-appropriate method, then make and document the scope decision; a path, extension, age, or generated/vendor label alone is not grounds for exclusion.

**Why:** The user wants the review to remain open enough to find relevant rules across all programs, jurisdictions, repositories, Drive folders, and historical registries, and specifically says file scope must follow content inspection.

**How to apply:** Reconcile all discovered files and records, including older regulations and machine-readable artifacts. Extract full content from documents, databases, workbooks, archives, scans, and other relevant formats before excluding any item; keep the inspected-content status and exclusion reason auditable.

Rules as Code is a project-wide methodology for QC Platform, not a SNAP-only feature. Authoritative policy sources should become versioned, machine-readable, testable rules, axioms, and parameters scoped to program, jurisdiction, and effective period; execution and explanations must retain provenance, citations, exceptions, and an auditable trace through the shared rules engine.

**Why:** The user explicitly says Rules as Code is followed across the entire project and that the same policy logic must support all programs and jurisdictions, while SNAP and SNAP QC remain specialized areas.

**How to apply:** Apply the methodology across eligibility, quality-control, policy/manual chat, analytics, and other product workflows. Reuse the existing neurosymbolic engine rather than creating isolated rule stores or parallel logic. Keep LLMs from inventing policy or making final eligibility decisions; enforce effective-date, exception, source, and human-review requirements in executable tests.

Rules as Code also includes the organizational and operational lifecycle: policy staff and technical staff need clear, maintainable ways to author, review, test, approve, release, monitor, and retire policy and engine changes. The product should account for guidance and practice from relevant national and international Rules as Code organizations and communities, while distinguishing verified standards from proposed design choices.

**Why:** The user clarifies that Rules as Code is not only a data format or solver implementation; it includes how organizations and their policy and engineering staff maintain the rules and engine over time.

**How to apply:** Build role-appropriate policy and technical maintenance workflows with provenance, version history, effective-date scheduling, review and approval gates, regression evidence, audit trails, and safe rollback. Research relevant national and international Rules as Code guidance before claiming conformance, and turn applicable findings into product behavior and tests.

Treat the JAWN portfolio as a white-label U.S. social-safety-net and tax operating system across every applicable program, jurisdiction, and service stage. The goal is a suite of real, independently usable products for residents, partners, agencies, and government/regulatory operators that can compete with products used around these systems; do not narrow the product vision to QC, prediction, or a compatibility layer. SNAP QC and systemic error reduction are QC Platform's first delivery, not the boundaries of the portfolio or analytics assessment. Product readiness or government approval must be evidenced separately and never inferred from this goal.

**Why:** The owner reiterated the goal of an all-jurisdiction, white-label social safety net and tax operating system that can be delivered as actual products for use around government/regulatory systems, and said not to limit scope to the first QC slice.

**How to apply:** Trace how residents, community partners, staff, policy teams, agencies, and oversight users use the portfolio from access and application through decisions, delivery, renewals, appeals, filing, reconciliation, and program improvement. Build the full portfolio roadmap alongside the first independently governed QC Platform slice; distinguish where analytics helps from where rules or workflow design are better, keep sibling products independently owned and operated, and do not treat present implementation or compatibility as a ceiling.

agency-benefits-and-tax-platform-jawn (formerly JAWN the Younger) is a reference example of the state integrated-eligibility systems QC Platform must be white-label compatible with, not a reason to move QC functionality into that product. Use its applicable research and technical requirements to shape QC interoperability and capability profiles, while verifying the specific artifact and revision before treating any capability as current.

**Why:** The owner clarified that agency-benefits-and-tax-platform-jawn represents the kind of state system QC Platform is being built to work with through white-label compatibility.

**How to apply:** Translate verified state-system requirements into product-neutral API contracts, tenant configuration, evidence exchange, and end-to-end conformance tests. Keep QC Platform's independent product boundary and do not infer that a portal or integration is already implemented.

The owner is exploring a product-facing MCP or similar agent interface as a way for community-partner tools to use the portfolio's policy and service knowledge, analogous to AI-tool integrations used during development. Replit Agent MCP connections are development-time integrations, not endpoints in the running product. When multiple MCP paths exist, inspect their history, consumers, tool overlap, data sources, and trust boundaries before deciding whether to retain, share, or consolidate them.

**Why:** The owner described MCP as a possible way to make the accumulated benefits-access knowledge usable through the kinds of AI integrations people now use.

**How to apply:** Evaluate any product MCP surface over authorized domain APIs and the shared rules/services, not as a new source of truth or direct database path. Keep ordinary partner APIs and human-facing portal workflows available; verify existing MCP code and permissions before treating it as implemented or choosing MCP as the required interface. Distinct transports may be justified by different trust boundaries, but avoid duplicate business logic and policy sources.

The owner authorizes adapting or copying owner-created code from other JAWN repositories into QC Platform when review shows it is useful and technically sound. Dated repository inventories remain useful maps to candidate code; their age is not a reason to discard them, but they are not proof that the code still works.

**Why:** The owner said the work under review was created from their subject-matter expertise and explicitly permitted reuse when the code is good.

**How to apply:** Use dated inventories to find candidates, then inspect the exact source revision, current runtime behavior, tests, dependencies, and applicable licenses before reuse. Bring over the smallest coherent implementation that serves QC Platform; do not copy a whole sibling product or infer functionality from paths alone.

Treat this as a white-label, agency-configurable, sovereign system, not a product tied to one universal vendor or authority. Use accessible, plain language to reduce administrative burden for residents seeking benefits and for the workers processing applications, as well as other users.

**Why:** The owner explicitly describes the product as configurable and sovereign, and says it should start with residents who need benefits and workers who process applications.

**How to apply:** Let each authorized agency configure its own real sources, rule scope, language, and workflow without crossing tenant boundaries. Never label manually invented or unverified data as a live government record or a real-world outcome. Make the actual source and provenance visible; keep real-case decisions with authorized people.

For SNAP QC, the QC Platform is a white-label product for 50+ jurisdictions and agencies, not the system that performs all casework. Each jurisdiction has its own laws, rules, and existing operational systems; those are real constraints, not interchangeable settings. The platform must monitor applicable federal specifications while handling that local variation.

**Why:** The owner clarified that source and law differences are inherent across SNAP QC jurisdictions, and that existing systems do the underlying work while the QC platform monitors federal specifications.

**How to apply:** Model jurisdiction-specific law, source-system facts, federal requirements, and QC checks as distinct but linked layers. Do not assume agencies can choose away laws or their existing systems, and do not present the QC platform as replacing those systems unless separately requested.

There is no client yet. Continue nationwide system research from the portfolio's existing integrated-eligibility adapters and saved evidence; do not ask the owner to choose a client just to proceed. Verify which artifact and revision owns each adapter, and distinguish live, configurable, stub, simulated, and test-only behavior. An adapter file or a test result is not proof of a live agency connection or actual payment.

**Why:** The owner clarified that no client has been selected and that the portfolio already contains nationwide eligibility-system adapters and related research. The owner wants those sources used rather than being asked to select one state or client.

**How to apply:** Profile and reconcile the existing adapters and source research first. Preserve product boundaries, avoid transferring sibling code, and do not report synthetic/manual evidence as real application behavior. Only a confirmed, authorized data source can establish live payment provenance.
