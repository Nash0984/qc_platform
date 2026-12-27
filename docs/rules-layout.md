---
description: "How rule records are laid out in settings/rules today, how a jurisdiction's rule replaces the rule above it, and the layout planned for later."
---

# Rule file layout

This page has two parts. Part 1 describes the layout in use today. Part 2 describes the layout the owner chose to move toward. Part 2 is not built.

## Part 1: the layout today

Delivered rule records sit in `settings/rules/`. Each file is one JSON object with a `rules` list. `server/rules/types.ts` defines the record format (`RuleRecord`). The server reads every `.json` file in the folder when it starts (`readRuleFiles` in `server/rules/store.ts`).

| Group                                       | Files                                                                                                                                                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Federal SNAP rules                          | `snap.json`, `snap-eligibility.json`, `snap-mail-intake.json`, `snap-procedure.json`, `snap-qc-procedure.json`, `snap-qc-sampling.json`, `snap-qc-liability.json`                                       |
| Other programs                              | `medicaid-chip-renewal.json`, `education-credits.json`, `federal-eitc.json` (made by `npm run rules:generate:federal-eitc`), `state-income-policy.json` (made by `npm run rules:generate:state-income`) |
| Jurisdiction options and utility allowances | `snap-state-options.json`, `snap-state-bbce.json`, `snap-state-utility.json`                                                                                                                            |
| One file per jurisdiction for its own rules | `snap-state-regs-<code>.json` for CA, DE, IL, MD, ME, NJ, NY, PA and VA. Kansas sampling rules are in `snap-state-sampling-ks.json`.                                                                    |

### Figures from rules jawn

Rules jawn (`Nash0984/rules-jawn`) is the shared rules repository for the JAWN suite.

- `settings/rules-jawn/release-lock.json` pins one rules jawn commit. It lists each record copied into `settings/rules-jawn/rules/` with its SHA-256.
- A parameter takes its figure from the pinned record with the same id or former id, jurisdiction and dates (`server/rules/rules_jawn.ts`).
- A dated rules jawn figure that `settings/rules/` has no version for is added as evidence tier 2. Its record names the person rules jawn says checked the quote.
- A parameter rules jawn has no record for keeps its own figure.
- A pinned file that no longer matches its SHA-256 stops the server from loading rules.

To pin a newer commit, clone rules jawn next to this repository as `../rules-jawn`, check out the commit and run `npm run rules:jawn:pin`. The script lists any record whose figure or quote differs from `settings/rules/` and leaves it out for review.

### What a rule record holds

- `id`, `jurisdiction`, `program`, `kind` and `title`.
- `effective`, a date range with `from` and, when the rule ends, `to`.
- `courtCase`, only on a rule that a court case could change: `name`, `status` in plain words, `checkedOn` and `url`. The Rules page shows it. It changes no result.
- `unit`, and either `value` (a parameter) or `expr` (anything else).
- `status`: `active`, `draft` or `retired`.
- `source`, with a `citation`, a quoted `snippet`, a `tier` (0 to 3) and an optional `url`.

`lintRule` in `server/rules/lint.ts` checks each record before approval. A tier 0 or tier 1 rule must quote its source. `server/rules/sources.ts` checks that the quoted passage appears in the stored copy of the document in `settings/sources/`.

### How a rule gets evaluated

The JSON files are source records, not application database writes. Startup does not insert them. `loadRuleFiles` reads them for explicit in-memory evaluation; the application’s rule-backed workflows read the agency database and fail when required rule records are absent.

The read-only `POST /api/rules/evaluate` route accepts an as-of date, an optional jurisdiction, supplied facts, and one or more rule IDs (`targets`). It loads records from the database, resolves each target and its dependencies, and returns values plus a trace containing the selected jurisdiction, effective dates, facts and rule values read, units, citations, and evidence tiers. A missing fact, missing in-force rule, ambiguous jurisdiction, or invalid value is reported as an error rather than silently guessed. The Rules page's **Try it** tab calls this endpoint and does not save the supplied facts.

The evaluator itself is the pure, deterministic `evaluate(rules, facts, scope, targets)` function. The SNAP calculation path calls it for SNAP-specific result IDs. The what-if endpoint is not a Medicaid eligibility endpoint. The Virginia Medicaid activity example is a test fixture, not approved policy.

Rule changes made in the application follow a proposal and separate approval flow; approval rechecks the candidate before saving it to the database. In **Changes**, **Test proposed rule** exercises a pending proposal in its issuing jurisdiction with installed dependencies. The result is read-only and does not install or approve the candidate. Changing a source JSON file does not alter database records.

### How a jurisdiction's rule replaces the rule above it

1. A rule from a jurisdiction that has a parent can reuse the `id` of the rule above it. The lower rule then replaces the upper rule for that jurisdiction.
2. The lower rule must carry an `authority`. The values that may override are `option`, `demonstration`, `waiver`, `jurisdiction_only` and `jurisdiction_set_fna_approved`.
3. When the ids differ, `floorId` names the rule above that this one stands in for. The two values then show side by side.
4. The nearest jurisdiction wins. The evaluation trace shows which jurisdiction supplied each value.

There is no `overrides` field in the record. The jurisdiction tree is in `reference_data/jurisdictions.json`.

### Other rules of the layout

- Dated values live inside the rule (`effective.from`). Each year does not get its own file.
- A table, such as the standard deduction by household size, is one rule with a table value. It is not one rule per row.
- Candidate rules imported from JAWN go to `research/rules-staging/` with status `draft`. They stay there until someone checks them against the official text.

## Part 2: the layout chosen for later

{% hint style="info" %}
Open question for Graham: this part cites owner decision D-62 (2026-10-19). The decision text is not in this repository. Please confirm that the list below matches it.
{% endhint %}

Nothing replaces the QC rules engine. OpenFisca and an outside tax and benefit calculator are models for the repository layout only. The target is:

- Folders by jurisdiction, then program, then topic.
- One file per cited section, named for the citation unit.
- Values keyed by start date.
- Tests beside the rules.
- One change note per rule change.

Not built: this layout. Moving the 20 files into that tree is a separate piece of work. This page will describe the result when that work starts.
