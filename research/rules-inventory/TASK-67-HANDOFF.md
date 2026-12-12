# Task 67 continuation handoff

- **Delivery:** The verified SNAP training and source-register changes are being submitted for merge. Broader portfolio reconciliation and SNAP review-to-resolution verification are carried forward, not marked verified.
- **Prepared:** 2026-11-19
- **Current branch:** `main`
- **Implementation already saved at:** `b8c07f2593269a0a17fad0b91a6e62d087f867dc`

## Mission and standing direction

Continue the broad JAWN goal: a white-label U.S. social-safety-net operating system covering benefits and taxes across an open-ended set of programs, agencies, jurisdictions, and periods. Build inside existing products and infrastructure; do not narrow the work to QC or build a compatibility layer without a demonstrated need. QC Platform is a separate independent quality-control product: it must own its reference rules and calculations, reconstruct expected lifecycle outcomes, compare them with what happened, and support cited correction and resolution verification. It does not perform the agency's transaction, decide eligibility, alter official SNAP sampling, or share sibling records, identity, runtime, or source code.

The user has emphasized that unfinished or unmapped areas are prompts to search internal sources, not evidence that the capability or policy does not exist. Preserve raw labels and unresolved mappings; search the saved corpus, repository captures, local project, and authorized sources before making gap claims. Ask the user only when access or a policy decision is genuinely needed.

The owner also clarified that many pragmatic capabilities and outcomes have already been achieved across the portfolio; the current work is to assemble and connect them. Treat that as a direction to find and integrate existing work, not as proof every snapshot is current, operational, or evaluated. Before coding, trace the evidence to live code, tests, data contracts, and end-to-end workflow. Distinguish captured, implemented, tested, executed, operational, and evaluated. Add only what a verified end-to-end gap requires.

SNAP is the first delivery, not a scope reduction. Preserve existing program functionality and keep Medicaid explicit in the portfolio and independent QC roadmaps. The roadmap links one preserved Medicaid/CHIP policy body to the existing register; the benefits lineage already records Medicaid eligibility, MAGI, and ex parte renewal implementations to verify. Tie each competitive requirement to its concrete workflow and evidence rather than reducing the goal to a feature list or treating an unverified item as missing.

## Existing saved source trove: start here

The large source and data collections already exist in this workspace. Do not treat them as absent, start a duplicate master, or re-export them before reviewing the saved indexes:

- Tracked corpus entry point: `research/rules-inventory/portable-corpus-index.json`. Preservation, archive verification, and restore limits: `research/rules-inventory/PRESERVATION.md`. Prior source discovery and inspection limits: `research/rules-inventory/RESEARCH-CHECKPOINT.md`.
- Local extracted corpus: `generated-artifacts/portable-rules-corpus/` (about 6.2 GB in this workspace when checked on November 19, 2026). It includes `body-index.json`, `source-bodies/`, `contents.jsonl`, `evidence.jsonl`, `sources.jsonl`, `register-catalog.jsonl`, `glossary.jsonl`, and the saved workbook extraction/audit files. Use the index and exact pointers, then stream or read relevant bodies; do not load the whole corpus into memory.
- The checkpoint also points to `generated-artifacts/source-census/repository-content/`, with captured file bodies and original-path mappings for seven pinned repository trees, plus `research/rules-mining/recovered-jawnarch/jawn-iee/` for concrete policy payloads.
- The checkpoint records saved workbook collections: JAWN policy (60,274 rows / 389 reconstructed bodies), an outside rules library's U.S. candidates (29,124 rows / 5,964 bodies), and that library's U.S. policy tests (4,672 rows / 4,635 bodies). These are different record types, not additive counts of unique rules or QC Platform coverage.
- These source and workbook syntheses are intended working inputs for policy/body reconciliation and portfolio analytics, not merely archives. Use their existing extracted bodies, tables, and links in the appropriate mappings and tests; repeat intake or extraction only after proving a particular input is missing, stale, or unusable.

I verified the corpus files and their current sizes, and consulted saved indexes and selected source records. I did **not** semantically inspect every native body. Continue that review from the existing evidence and preserve exact source/version links. The extracted `generated-artifacts` are ignored by Git; a clean clone will not contain them. If the current workspace is missing them, follow the preservation and checksum-verified restore path rather than rebuilding the corpus. The preservation assessment says off-machine restoration has not yet been independently proven.

## What is saved in the implementation

The implementation is already on the current `main` branch in commit `b8c07f2`; it does not need cherry-picking into this checkout.

### 1. Agency-scoped SNAP training path

- Added the authorized `GET`/`POST /api/second-look/training` route and portal training tab to the existing Extra check list workflow.
- Training uses only the agency's closed, cleared random active SNAP QC reviews. Previously flagged cases are excluded. Certified pre-review facts become features; later frozen QC findings become labels.
- Earlier years train, the next available year validates, and the final year remains untouched for evaluation. Insufficient data returns a no-result reason. Candidates are evaluated against relevant baselines and the current approved list, routed through existing evidence/approval functions, and never silently activated.
- Evaluation reports coverage/unscorable cases, precision/recall, false-flag burden/specificity, subgroup differences, error direction and supported dollar impact. It does not claim calibration because the scorer emits no probability.
- New runs persist input, training-code, and scoring-code SHA-256 fingerprints and aggregate results, not case IDs or feature rows. Migration `005_second_look_training_fingerprints.sql` adds nullable fingerprint columns so older rows remain intact and display as not recorded. Migration `004_second_look_training_runs.sql` is restored unchanged.
- The delivered scoring-code digest in both Giannella manifests was recalculated and verified after the scoring source changed.

Key files: `server/domain/second_look_training.ts`, `server/domain/labelled_cases.ts`, `server/domain/second_look_backtest.ts`, `server/domain/second_look_evidence.ts`, `server/routes/second_look.ts`, `portal/pages/second_look_list.tsx`, `server/db/005_second_look_training_fingerprints.sql`.

### 2. Whole-portfolio source-register view

- Extended the existing register and export, not a new master: dynamic canonical program groupings, retained source aliases, unresolved mappings, jurisdiction labels, periods/tax years, rule shapes, and installed-record statuses.
- Group occurrence totals reconcile to source-record totals. Exact payload hashes are explicitly not counts of unique law.
- Runtime-engine support, exercised-test linkage, and semantic body deduplication are explicitly marked unassessed/unlinked rather than guessed.
- The existing browser test covers export, group filtering, and responsive layouts.

Key files: `server/rules/inventory.ts`, `portal/pages/rules/source_inventory.tsx`, `portal/pages/rules/source_inventory_types.tsx`, `test/rules.inventory.test.ts`, `test/rules_coverage_ui.browser.ts`, `openapi.json`.

### 3. Portfolio and policy research state

- Added `analysis/jawnarch/harvest/portfolio-analytics-roadmap.json` as a derived crosswalk, not a rules master. It preserves the historical 455-row ML-ledger caveat, separates methods and products, records review limits, and sequences QC and portfolio improvements.
- Updated `analysis/jawnarch/harvest/ml-capabilities.md` and `research/qc-platform-competitive-analysis.md` to distinguish current implementation from historical claims. The previous “no in-app training route” statement is superseded.
- The source inventory projection has 3,123 occurrences and 2,121 declared identities for its November 14 snapshot; the older frozen snapshot has 3,122 occurrences and the corpus manifest lists 23,758 native bodies. These are separate snapshots and are not unique, approved, installed, or nationwide coverage counts.
- The November 19 scan checked 1,614 candidate files. Of 580 file-level hits, 487 matched existing corpus source bytes; 93 unique paths remain for lineage/content review (94 representations because the snapshot ZIP has two matching members). The durable path list is `research/rules-inventory/local-source-review-queue.json`; the ignored local sidecar is `generated-artifacts/queues/workspace-content-scan/workspace-coverage.jsonl`.
- Those 93 are leads, not “missing capabilities.” Reconcile each file's type, full usable content, original revision, source IDs, and corpus body pointer before classifying it.

### 4. Existing SNAP review evidence, verified after the initial handoff

- Do not build a second trace store. Active-case clearance already freezes the outcome, dated rules and citations, input hash, and rule-trace hash. The release flow checks the current case inputs against the latest frozen round. The independent eligibility-import recomputation is a separate path and is not the source of that case evidence.
- The roadmap's `verifiedRulePath` links `qc.amount` from the existing source-register occurrence and recovered full body to the local expression, input facts, runtime variance, and frozen case result. The captured and local expression, input declarations, effective scope, unit, citation, and snippet hash match. That is one tested workflow and one verified body link, not a proof of all jurisdictions or periods.
- Hearing, dispute, and corrective-action screens and services exist. The generated-fixture test exercises their case links and separately records payment confirmation, dispute closure, and hearing-order compliance. Task 69 verifies application behavior only; it does not seek real case or payment records.
- **Subsequent test-fixture run:** [SNAP review to correction](SNAP-REVIEW-TO-CORRECTION.md) records one generated underpayment case exercised through those workflows. It identifies the payment confirmation link added to corrective-action closure and the cases still unverified.
- **System and adapter research:** [SNAP QC system profiles](../sources/snap-qc-system-profiles-2026-11-19.md) preserves the public federal/state/vendor evidence and the captured nationwide adapter inventory. The QC Platform's current extract contains an authorized allotment, not posted-payment evidence. Task 69 does not seek a live payment feed or real case data.

## Verification already performed

Passed:

- `npm run typecheck`
- `npm run build` (large JavaScript bundle warning only)
- 47 focused tests across training, routes, backtesting, inventory, rule-list digest, and DB migrations
- Header check: 10 tests
- OpenAPI contract: 5 tests; `openapi.json` was regenerated
- Signed-in browser checks for source-register drill-down/export and the training tab, including phone/tablet/desktop layouts
- PDF/letter and notification tests when run with `QCP_PDF_BROWSER_EXECUTABLE="$(command -v chromium)"`.
- 9 focused synthetic tests across findings, frozen rule trace, case history, and case line recomputation.
- Finalization check: `npm run typecheck` passed, and a combined focused run passed all 36 tests across the training service and API, label selection, inventory, findings, case history, and case lines.

Not fully verified:

- `npm test` and `npm run test:slow` each exceeded the 300-second shell limit; neither produced a complete suite result.
- `npm run test:fast` reported 906 passing tests, four skipped, and one TODO-tagged policy-chat retrieval assertion; the command still reported that assertion after its summary. The test says a keyword-ranking result places a handbook passage ahead of the definition. Policy-chat redesign is out of scope; inspect before changing it.
- The full `npm run format:check` previously flagged unrelated pre-existing formatting in the separate mockup sandbox lockfile and `portal/pages/rules/source_inventory_assets.tsx`. A Prettier check over the changed implementation files passed.
- The last recorded workflow restart failed during ClamAV preview-scanner startup: its log was locked and the scanner then rejected a self-signed certificate. A prior restart after migration `005` succeeded. Check current workflow/log/process state before restarting; do not delete runtime data or locks blindly.
- The screenshot showed the expected sign-in page. The changed signed-in screens were verified with isolated synthetic browser fixtures, not the unauthenticated preview.

No real case/tax records, production database, sibling runtime, or external model were used or sought for Task 69. No publish/deploy was attempted.

## Resume order

1. Read this handoff, `.local/tasks/task-67.md`, `research/rules-inventory/RESEARCH-CHECKPOINT.md`, `research/rules-inventory/PRESERVATION.md`, and the roadmap JSON.
2. Confirm current `main` HEAD and workspace status. Inspect the latest workflow logs; resolve the ClamAV startup condition only if needed.
3. Start with the existing corpus index and relevant `body-index.json` entries, then continue the 93-path queue in `research/rules-inventory/local-source-review-queue.json`. Use saved repository/body crosswalks; do not re-export the multi-gigabyte corpus or treat scan hits as authoritative rules.
4. Trace the existing SNAP lifecycle capabilities and evidence first. Connect the already implemented independent replay, rule engine, notices/deadlines, payment comparison, cited result, corrective action, and resolution paths where they exist; add only the minimum verified missing link needed for end-to-end QC. Keep user roles, agency data, and sampling boundaries unchanged.
5. Update the existing roadmap/checkpoint with specific evidence and remaining limits. Run the focused task tests, signed-in browser checks, typecheck/build, and broader tiers where time permits. Do not call an incomplete test tier a pass.
6. Keep the carried-forward portfolio and SNAP resolution checks open independently of the first delivery's merge. Do not execute the roadmap or deploy as part of this handoff.

## Release gate

**Merge review only; no deployment approval.** The owner authorized bringing the verified delivery back to main without executing the remaining work. The source queue and lifecycle replay remain open, the full test tiers did not finish, and the last recorded preview startup did not pass. Do not treat a merge as verification of the remaining scope, deployment readiness, or permission to run the work carried forward in this handoff.
