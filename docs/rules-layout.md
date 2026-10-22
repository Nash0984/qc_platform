# Rule file layout

This page has two parts. Part 1 is how the rule files are laid out today. Part 2 is the layout the owner chose to move toward (decision D-62, 2026-10-19). Part 2 is not built.

## Part 1: today

All rule records sit in `settings/rules/`. Each file is one JSON object with a `rules` list. The record format is in `server/rules/types.ts` (`RuleRecord`). There are 20 files, split by program and topic:

- Federal SNAP rules: `snap.json`, `snap-eligibility.json`, `snap-procedure.json`, `snap-qc-procedure.json`, `snap-qc-sampling.json`, `snap-qc-liability.json`.
- Jurisdiction options and utility allowances: `snap-state-options.json`, `snap-state-bbce.json`, `snap-state-utility.json`.
- One file per jurisdiction for its own regulations: `snap-state-regs-<code>.json` for CA, DE, IL, MD, ME, NJ, NY, PA and VA. Kansas sampling is `snap-state-sampling-ks.json`.
- Medicaid: `medicaid-state-work-requirement-va.json`.

How a rule differs from the rule above it:

- A rule has an `id`, a `jurisdiction`, a `program`, a `kind`, and an `effective` date range (`from`, and `to` when it ends).
- A rule from a jurisdiction that has a parent uses the same `id` as the rule above it to replace that rule. It must then carry an `authority` (`option`, `demonstration`, `waiver`, `jurisdiction_only` or `jurisdiction_set_fns_approved`).
- When the ids differ, `floorId` names the rule above that this one stands in for, so the two values show side by side.
- There is no `overrides` field.
- The nearest jurisdiction wins. The trace shows which jurisdiction supplied each value.
- Dated values live inside the rule (`effective.from`). They never get a file per year.
- Every rule carries `source.citation`, a quoted `snippet`, and an evidence `tier` (0 checked against the primary source, 1 secondary source, 2 seeded or recalled, 3 citation only).
- A table (standard deduction by household size, allotments) is one rule with a table value. It is not one rule per row.
- Imported JAWN candidates go to `research/rules-staging/` with status `draft` until checked against official text.

## Part 2: the layout chosen for later (not built)

The owner decided that nothing replaces the QC rules engine. PolicyEngine and OpenFisca are a model for repository layout only (D-62). The target:

- Folders by jurisdiction, then program, then topic.
- One file per cited section, named for the citation unit.
- Values keyed by start date.
- Tests beside the rules.
- One change note per rule change.

Moving the 20 files into that tree is a separate piece of work. When it starts, this page changes to describe the result.
