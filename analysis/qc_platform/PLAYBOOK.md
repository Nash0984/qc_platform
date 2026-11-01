<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# qc_platform uplift playbook: Node 24.22.2 to 26.13.0

This is the proven recipe for moving one unit of qc_platform to Node 26.13.0 with every package at its newest stable release. It is written for an engineer who has not seen the session that produced it. The pilot unit was `server/iee/` (approved 2026-10-30). The work runs in place on PR #77's branch `ccr-cd8ca36e-jw9gcc`, as Graham decided. `BASELINE.md` is the oracle and `DELTA_CATALOG.md` lists every known change.

## Environment facts found (not guessed)

- Two Node versions run side by side: `/opt/node24/bin/node` (24.22.2) and `/opt/node26/bin/node` (26.13.0, LTS "Lithium" since 2026-10-28, nodejs.org/dist/index.json read 2026-10-31). Neither is on `PATH` by default, so prefix each command with the one you mean.
- The bundled fetch differs: Node 24 ships undici 7.30.1 and Node 26 ships undici 8.12.2 (`process.versions.undici`). ICU (78.3) and tz data (2026e) are the same on both.
- The built-in database (PGlite 0.5.14) creates new data folders in UTC. Folders made before keep their old zone setting. Code that turns a timestamp into a date or month must say which zone it means: see the pattern below.
- The PDF browser does not run in this container. playwright-core 1.64.1 wants Chromium revision 1248, and `/opt/pw-browsers` has 1243. The 9 PDF tests fail here on both Node versions, and CircleCI installs the matching browser. Do not run `playwright install` here.
- The commit hook (`.githooks/pre-commit`) walks the whole working tree. A folder or symlink that is not tracked, such as a copy of the tree for read-only agents, makes the link check fail. Keep such copies outside the repository.
- tsx 4.23.15 raised no deprecation warning on Node 26 in the pilot run (`NODE_OPTIONS=--trace-deprecation`).
- pnpm stays at 10 (`.circleci/config.yml`). Node 25 and later ship no corepack, but CI installs pnpm through the orb, so the referee dropped that card (see the dropped list in `DELTA_CATALOG.md`).

## Recipe for one unit

1. Run the unit's tests on both versions and keep the output:
   `/opt/node24/bin/node --import tsx --test <test files>` and the same with `/opt/node26/bin/node`.
2. Compare each result with its row in `BASELINE.md`. A test that passed there and fails now is a regression to fix in this unit.
3. For each `DELTA_CATALOG.md` card whose site is in the unit, write the "Test first" test in an existing test file, run it on both versions, and record which version fails. Then make the "Fix to make" change, the smallest diff that works.
4. Run the unit's tests again on both versions, then the checks: `npm run typecheck` (0 errors) and, for portal files, `pnpm build` in `portal/`.
5. Commit through the hook (`git commit` with no flags that skip it). The hook runs ESLint with the type-checked presets, so a new `!` or unneeded assertion fails the commit; remove it.

## Patterns that worked

- Dates in the agency's zone: `to_char(col AT TIME ZONE $n, 'YYYY-MM')`, or `(col AT TIME ZONE $n)::date`, with `cfg.accountManagement.workHours.timeZone` as the value. `server/domain/qa_errors.ts` and `server/domain/qa_audits.ts` show it.
- Tests that must hold in any zone run under both `TZ=America/New_York` and `TZ=UTC`, with an instant on the evening of a month's last day in New York (01:30 UTC on the 1st).
- A cleared case cannot change (`cases_protect_findings` trigger). A test sets `cleared_at` in the same update that clears the case.
- AES-256-GCM: pass `authTagLength` to `createDecipheriv`, so Node 24 and 26 both refuse a short tag.

## Errors met, and what fixed them

| Error                                                                        | Cause                                                                         | Fix                                                                              |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Codacy flagged the `!` on `req.sess` three times                             | The `!` on line 177 asserted the type without narrowing it                    | Read `req.sess` once into a constant and return 401 when it is missing (909b61a) |
| ESLint 10 ran with gts's own ESLint 9                                        | gts 7.0.0 declares ESLint ^9.37.0; ESLint 9 reached end of life on 2026-08-06 | gts rules copied into `code_style_guide.js`, gts package removed (b5d2438)       |
| `prefer-optional-chain` fixer changed `r && r.x !== null` to `r?.x !== null` | The fixer's rewrite is true when `r` is missing                               | That fixer stays off; the typecheck caught it (87fb0a1)                          |
| Typecheck errors after `--fix` in 3 places                                   | The assertion and type fixers removed what the compiler needs                 | Restored the `as` casts and the `type` (87fb0a1)                                 |
| `reuse lint`: no license lines for `eslint-suppressions.json`                | New data file                                                                 | Added to the `REUSE.toml` path list (87fb0a1)                                    |
| Test setup error: "a cleared case can only be released to FNS, not changed"  | Setting `cleared_at` after a case is cleared                                  | Set it in the clearing update (5c63886)                                          |
| `grep -c` returned 0 and stopped a `&&` chain before `git commit`            | `grep -c` exits 1 when it counts 0                                            | Do not chain a commit after `grep -c`                                            |

## Pilot result: `server/iee/`

- Tests: 53 of 53 pass on Node 24.22.2 (28.8 s) and on Node 26.13.0 (27.1 s), across `test/iee*.test.ts` (7 files), including the new real-fetch connector test (5d3fe04).
- Code changes needed: none. The undici 8 fetch path (D10) (`server/iee/connector.ts` through `server/outbound.ts`) streams, aborts, refuses and limits size the same on both versions.
- Deltas fixed alongside the pilot, outside `server/iee/`: D1/D8 GCM tag length (4d445bb), D5/D9 the agency's time zone (5c63886). SAML (D12): 12 of 12 tests pass on both versions, with no change.

## Dual run against BASELINE.md (2026-10-31, at 5c63886)

The full suite ran on both versions with the new packages, using the same command as the baseline with each Node binary.

| Run                                            | Tests | Pass  | Fail | Skipped | Todo | Time  |
| ---------------------------------------------- | ----- | ----- | ---- | ------- | ---- | ----- |
| Baseline, Node 24.22.2, old packages (d0595dd) | 1,304 | 1,291 | 9    | 3       | 1    | 690 s |
| Node 24.22.2, new packages                     | 1,307 | 1,294 | 9    | 3       | 1    | 585 s |
| Node 26.13.0, new packages                     | 1,307 | 1,294 | 9    | 3       | 1    | 513 s |

- Per test, from the junit reports: 0 tests changed result on either version. The 9 failures are the same PDF-browser tests as the baseline (Chromium 1243 here, 1248 wanted).
- The 3 extra tests are the ones written first for this uplift: the real-fetch connector test, the short GCM tag test and the month-end time zone test. All 3 pass on both versions.
- The comparison matches tests by file and name. 22 tests share a name with another test in the same file, so they count once each in the diff, on both sides.

## Not done yet (step 8, after Graham sees the pilot)

`.nvmrc` to 26.13.0; drop the second CI Node matrix; an `engines` field; pnpm 12; portal TypeScript 7; and the Tailwind 4 screen checks (focus outline, cascade layers, space and divide selectors, placeholder color, hover).
