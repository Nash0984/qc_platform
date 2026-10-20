# Rule-engine tests

Run one file at a time (each takes under 2 seconds):

    node --import tsx --test test/calc.edge.test.ts
    node --import tsx --test test/variance.test.ts
    node --import tsx --test test/findings.test.ts
    node --import tsx --test test/second_look_rules.test.ts
    node --import tsx --test test/second_look_service.test.ts
    node --import tsx --test test/policy.test.ts
    node --import tsx --test test/rules.hardening.test.ts

Do not use `npm test` for these (it runs the slow API/auth suites).

## Conventions

- Expected values are worked by hand from 7 CFR 273.9/273.10 and Handbook 310, with the arithmetic in a comment above each case. Never paste calc() output into an expectation.
- Tests named `CHARACTERIZATION (unverified rule): ...` pin down current behaviour where no primary source fixes the answer. Review them with a policy SME before relying on them.
- A failing test with a Handbook citation in its name or comment is a suspected defect in server/, not a test to adjust.
- Property tests use a seeded PRNG so any failure reproduces.

## Adding a case

1. Pick inputs; compute lines 1-34 by hand (30% of net rounds up to the next dollar).
2. Add `[name, inputs, elig, allotment]` or a `test()` with the arithmetic in a comment.
3. For a new parameter year, change settings/policy/base.json and settings/agencies/demo values and recompute the comments.
