<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# Harvest playbook

This is the recipe for bringing one QC piece from JAWN into qc_platform. It comes from the Phase 1 pilot on the 7 CFR 275.16(b) corrective action triggers (2026-11-01). `MODERNIZATION_BRIEF.md` sets the order of the work. This file says how each unit is done.

## Before the unit starts

1. Clone `jawnarch` in full and read only: `git clone https://github.com/Nash0984/jawnarch`, fetch every branch, then set the push address to `no-push`. Pin the commit you read (the pilot used `b75fbe6cf`).
2. Search qc_platform for the same work first: `git grep` the citation and the rule ids, and read `.handoff/backlog.md`. The pilot found the trigger test already built and tested but never called.
3. Check each rule record the unit reads. Its `source.tier` must be 0 with a person's sign-off, and its `source.snippet` must appear in the stored text in `settings/sources/`. A record that fails goes to Graham before the unit starts.
4. Read the JAWN source and sort each part: harvest (works and matches the law), adapt (right idea, wrong detail), or reject (contradicts the law). Write the reason for each.

## Building the unit

1. Rule values, thresholds, titles and citations stay in rule records. Code reads them.
2. Every answer that decides a case or a plan is asked of Z3 as well as the evaluator. A different answer throws `EngineMismatch`. Use `solve()` from `server/rules/solve.ts`, with the `solverTimeoutMs` setting.
3. Expect the SMT compiler (`server/rules/smt.ts`) to need small fixes. The pilot found that `lt`, `le`, `gt` and `ge` only took whole numbers, so percent thresholds could not reach Z3.
4. Figures that an outside body publishes come from people, with the source and date. Do not recompute them. The pilot takes the FNA-published payment and negative error rates as typed in, with the FNA notice date.
5. A step that changes records (such as making a draft plan) needs a person to finish it, an audit row, and one result per year or case under a row lock.
6. New names (files, routes, settings, audit actions, permissions) go to Graham one at a time before the code is written.

## Proving the unit

1. Keep the unit's existing tests green.
2. Add a test that asks Z3 and the evaluator the same questions at, just below and just above every threshold.
3. Add a service test through the real database (`bootWorld()`), with one refused caller and one bad request.
4. Run the Z3 regression set when `smt.ts` changes: `test/solve.test.ts` and the `calc` and `eligibility` tests.
5. Run `npm run api:spec` when a route is added, then `npm run verify -- checks`.
6. Get an independent review before the commit. Fix every blocking finding, then review again.
7. Name the JAWN source file and commit in the commit message, and say what was harvested, adapted and rejected.

## After the unit

1. Raise the rules the unit now proves to High confidence in `BUSINESS_RULES.md`, with the test file and line.
2. Write gaps found on the way into `.handoff/backlog.md`.
3. Update `MODERNIZATION_BRIEF.md` with what the unit taught.
