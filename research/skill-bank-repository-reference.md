# Skill-bank repository reference

**Prepared:** 2026-11-24  
**Purpose:** A single, clickable index of public skill repositories and related JAWN skill leads found during the bounded partner search.

These repositories are references to inspect or load selectively. Their presence in this list does not establish a formal partnership, approve reuse of their code, or mean their contents have been reviewed for fit. Do not add overlapping skill collections twice.

## Recommended starting points

| Source | Direct link | What the search found | Fit |
|---|---|---|---|
| Code for America | [sebt-self-service-portal](https://github.com/codeforamerica/sebt-self-service-portal) | 13 `SKILL.md` files in the public repository. | Benefits service delivery, language access, testing, and engineering practices. |
| U.S. Digital Response | [translation-harness](https://github.com/usdigitalresponse/usdr-translation-harness), [deproceduralizer](https://github.com/usdigitalresponse/deproceduralizer), [Airtable interface testing](https://github.com/usdigitalresponse/airtable-interface-extension-testing) | 21 matching skill files across these three repositories. | Translation and accessible service delivery; workflow and testing patterns. |
| Nava PBC | [digital-service-orchestra](https://github.com/navapbc/digital-service-orchestra), [form-filling-assistant](https://github.com/navapbc/labs-form-filling-assistant), [rebar](https://github.com/navapbc/rebar), [labs-asp](https://github.com/navapbc/labs-asp), [skills-registry](https://github.com/navapbc/skills-registry), [lockpicks-xlator-plugin](https://github.com/navapbc/lockpicks-xlator-plugin), [agentic-development-platform](https://github.com/navapbc/agentic-development-platform), [laps-asp-oss-1](https://github.com/navapbc/laps-asp-oss-1), [AI transformation delivery systems](https://github.com/navapbc/ai-transformation-delivery-systems), [oscer](https://github.com/navapbc/oscer) | 112 matching skill files across 10 repositories in the earlier repository search. | Public-service delivery, forms, translation, agent workflows, and service engineering. |
| PolicyEngine | [policyengine-skills](https://github.com/PolicyEngine/policyengine-skills) | Dedicated portable skills repository. Search results included policy encoding, U.S. policy, data, standards, program review, healthcare, model development, research, and calibration topics. GitHub reports MIT for the repository. | The strongest newly found match for policy-model and rules work. |
| PolicyEngine (overlapping plugin) | [policyengine-claude](https://github.com/PolicyEngine/policyengine-claude) | Claude Code plugin repository; its skill names overlap substantially with `policyengine-skills`. GitHub reports MIT for the repository. | Do not load both PolicyEngine repositories without checking their current differences. |
| PolicyEngine design | [policyengine-ui-kit](https://github.com/PolicyEngine/policyengine-ui-kit) | A Tailwind design-system authoring skill. | Potentially useful for white-label design-system work. |
| OpenAI | [skills catalog for Codex](https://github.com/openai/skills) | Public skills catalog; repository description identifies it as a Codex skills catalog. | General agent skill reference. |
| Anthropic | [Agent Skills](https://github.com/anthropics/skills) | Public repository for Agent Skills. | General agent skill reference. |

## Additional repositories with skill files

These appeared in GitHub code search but are not broad public-service skill banks:

- [PolicyEngine state legislative tracker](https://github.com/PolicyEngine/state-legislative-tracker) — includes a Supabase-tracker skill.
- [PolicyEngine slides](https://github.com/PolicyEngine/policyengine-slides) — includes GitNexus repository-navigation skills.
- [PolicyEngine UK Data Service MCP](https://github.com/PolicyEngine/ukds-mcp) — includes a top-level `SKILL.md`; UK data context, so assess relevance before loading.
- [Samplics survey statistics](https://github.com/samplics-org/svy) — one package-specific skill at [`packages/svy/src/svy/_skills/svy/SKILL.md`](https://github.com/samplics-org/svy/blob/6df9543f963f20406c51f1e164544de637469b5a/packages/svy/src/svy/_skills/svy/SKILL.md). This is a statistical-package guide, not a general skills bank.

## JAWN portfolio leads

- [Nash0984/JAWNmono1](https://github.com/Nash0984/JAWNmono1) — the local repository harvest reports 124 third-party agent-skill paths under `.agents/skills/`. This is an older sibling-project snapshot, not a civic-tech partner repository and not a fresh count from GitHub. Use it as a discovery lead; check the exact current revision and each skill's terms before loading.
- The local harvest also records an `og2` `skills-lock.json` with 10 third-party skill references. That is a lockfile/index, not the skill contents, and this pass did not establish a public repository URL for it.

## Other organizations found in the research

The project’s saved material contains references to Code for America, Nava, USDR, PolicyEngine, Better Government Lab, Georgetown’s Beeck Center, Civilla, mRelief, Arnold Ventures, 18F, and federal programs such as PTIG. These references do **not** all indicate formal partnerships:

- The Arnold Ventures items in the local research are proposal material.
- Beeck Center/Georgetown material is public research.
- Civilla and mRelief appear as design or service references.
- PTIG is a USDA/FNS grant program, not an organization.
- The 18F `eligibility-rules-service` repository is an older archived reference, not a current skill bank.

## Search coverage and limits

- A bounded GitHub code search found no indexed `SKILL.md` files under the searched 18F, Civilla, mRelief, RTI International, USDS, or IRS-Public organizations. This is not proof that no skills exist: GitHub code search only covers indexed public files on searchable branches.
- The Drive metadata census used as a research index reports 58 pages captured completely. It is a file-identity/metadata census, not proof that every matching Drive document was opened and read.
- The local evidence used as leads includes `analysis/jawnarch/harvest/other-repos-map.md`, `analysis/jawnarch/harvest/jawn-docs-summary.md`, `research/sources.json`, and `research/qc-platform-competitive-analysis.md`.
- Except for the GitHub repository-license metadata noted for the two PolicyEngine repositories, this pass did not review every skill’s contents or license. Check the exact skill and repository terms before copying or redistributing anything.
- No skills were imported, installed, or activated by this search.
