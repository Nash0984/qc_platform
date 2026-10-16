# Upload read ledger (2026-10-06)

Everything you have sent was inventoried by content hash, then read by file group. Nothing was executed; archives were unpacked into isolated folders.

## What exists
| Source | Files | Notes |
|---|---|---|
| Upload folder A (this chat) | 424 | 339 unique contents |
| Upload folder B (second set) | 197 | many overlap A, different naming (`x_routes.ts`) |
| Archives | 6 | authority.zip (76 files), DB inventory xlsx (128 sheets), 4 intake-registry zips (cumulative) |
| Total after unpacking | 903 | 745 unique contents, 83.7 MB |

17 rule files exist twice with identical rules (formatting-only differences).

## Read status by group
| Group | Files | Status |
|---|---|---|
| Axiom data (authority.zip) | 54 | read in full; 408 rows parsed to axioms_all.csv |
| Authority layer (authority.zip) | 23 | read in full |
| DB inventory workbook | 128 sheets | summary/catalog/verification read in full; record and source-text sheets analyzed programmatically + sampled |
| Solver/engine/ML core set | ~25 | read in full; 3 solver .mjs are bundler stubs with no logic |
| Seeds | 86 | read in full |
| Services + ML + misc | 221 | ~188 read line by line; ~33 diffed or skimmed (see below) |
| Routes + tests | 147 | read in full |
| seedPolicyVariables, snapErrorRates, snapIntelligence | 3 | read in full on second pass |
| paths.jsonl.gz, summary.json | 2 | parsed; summary.json is an aggregate of the same scan |
| Intake zips + assessment md | 18 | 11-item set read; 6/7/9-item sets are subsets, compared |

## Not fully read (honest gaps)
- 19 `.tm` fork files and 2 `.map` files: diffed against their primaries (maps are byte-identical to the .ts).
- 10 `.mjs` files: esbuild stubs that re-export from chunks that were never uploaded. Nothing to read.
- `program-descriptions.json`, the plain-language dictionary seed (middle), and the large DB-inventory sheets: statistical checks and samples only.
- `summary.json`: structure and totals only.

## Still missing (what the uploads reference but do not contain)
1. `buildRuleConstraint` and the Z3 solver service/worker pool: the code that actually interprets each `z3Logic` string.
2. The Zen (GoRules) decision tables.
3. `seedHighGapAxioms` (imported by high-gap-candidates).
4. `jurisdictionEitcTables`.
5. `derivedAssertions`.
6. Chunks behind the 10 `.mjs` stubs.

Per-group detail: review_authority.md, review_axioms.md, review_dbinventory.md, review_engine.md, review_seeds.md, review_services_ml.md, review_routes.md, review_data_docs.md, review_snapfiles.md.
