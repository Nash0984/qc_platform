# Rule file layout

One rule record format (server/rules/types.ts). Files are organized by layer, jurisdiction, program, and citation unit. No file holds more than about 10 rules.

```
rules/
  federal/us/_common/                 holidays, FPL, definitions shared by programs
  federal/us/snap/<unit>/<topic>.json one file per cited section, e.g. 273.9-d/standard-deduction.json
  state/<st>/_common/                 state definitions and holidays
  state/<st>/snap/<mirror path>       deltas only; each rule sets `overrides: <federal rule id>`
  state/<st>/snap/manual/             state SNAP policy manual provisions
  state/<st>/snap/options/            state options and waivers (BBCE %, SUA, SMD, ABAWD waiver, reporting)
  state/<st>/snap/statute/            state statute and state QC / dispute procedure
  office/<st>/<office>/snap/          optional local procedure overrides
  coverage/<st>.json                  federal unit -> adopted | overridden | not_applicable | gap
```

Rules

- File name is the citation unit. The citation is also on every rule, with a quoted source text and evidence tier.
- Dated values live inside the rule (`effective.from`), never in a file per year.
- A state or office file never copies a federal rule. It declares what it overrides.
- Resolution order stays office > state > federal; the trace shows the layer.
- The coverage file drives the coverage hub and the gap list.
- Tables (standard deduction by size, allotments) are one rule with a `table`, not one rule per row.
- Imported JAWN candidates go to `research/rules-staging/` with status `draft` until checked against official text.
