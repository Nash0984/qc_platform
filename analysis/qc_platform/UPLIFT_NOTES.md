<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# qc_platform uplift notes: Node 24.22.2 to 26.13.0

The uplift moved qc_platform from Node 24.22.2 to Node 26.13.0 and every package to its newest stable release on 2026-10-31. It ran in place on PR #77's branch `ccr-cd8ca36e-jw9gcc`, as Graham decided. `BASELINE.md` is the oracle, `DELTA_CATALOG.md` lists every change found, and `PLAYBOOK.md` is the recipe for the next system.

## Delta to fix

| Card         | Change                                                                         | What was done                                                                               | Commit           | How                             |
| ------------ | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- | ---------------- | ------------------------------- |
| D1, D8       | AES-GCM short tags refused on Node 26 (DEP0182)                                | `open()` passes `authTagLength: 16`, so Node 24 and 26 both refuse a cut tag                | 4d445bb          | by hand, test first             |
| D2, D15, D16 | TypeScript 7 has no compiler API; typescript-eslint needs TypeScript below 6.1 | `typescript` points at `@typescript/typescript6`, and `npm run typecheck` uses TypeScript 7 | f70c369          | carried from the upgrade branch |
| D3           | USWDS moved into the `base` cascade layer, so Tailwind utilities win           | Not done: 33 mixed lines need a before-and-after check on signed-in screens                 | backlog          | open                            |
| D4           | Placeholder text became half the text color                                    | Muted text color, 9.6:1 on white                                                            | 095d3f3          | by hand, browser check          |
| D5, D9       | PGlite 0.5.14 data folders use UTC                                             | QA months and the chat deletion guard use the agency's time zone (owner's choice)           | 5c63886          | by hand, test first             |
| D6           | Hover only on devices that can hover                                           | Accepted, written in docs/CONVENTIONS.md                                                    | 095d3f3          | decision                        |
| D7           | `outline-hidden` beat the USWDS focus outline                                  | Removed from 8 controls; the outline shows at 4px in the focus color                        | 095d3f3          | by hand, browser check          |
| D10          | Bundled undici 7.30.1 to 8.12.2 behind fetch                                   | No change needed; a real-fetch connector test passes on both                                | 5d3fe04          | test first                      |
| D11          | Tailwind 3 to 4 with tailwindcss-animate 1.0.7                                 | Migration kept; screenshot diff of signed-in screens open                                   | dca5e6b, backlog | partly open                     |
| D12          | node-saml 5.2.0 stricter checks                                                | No change needed; 12 of 12 SAML tests pass on both                                          | none             | test run                        |
| D13          | Tailwind 4's browser floor is above Vite's default target                      | Build target set to Chrome and Edge 111, Safari 16.4 and Firefox 128                        | 095d3f3          | by hand                         |
| D14          | Exact pins became caret ranges; the lockfile is the pin                        | Kept (owner rule: newest stable, caret ranges plus lockfiles)                               | f70c369          | decision                        |
| D17          | ESLint 9 end of life; gts 7.0.0 still on ESLint 9                              | gts rules copied in, gts removed, typescript-eslint type-checked presets added              | b5d2438, 87fb0a1 | owner's choice                  |
| D18, D21     | Portal TypeScript 7.0.2                                                        | Done in the portal upgrade; `baseUrl` removed                                               | dca5e6b          | carried                         |
| D19          | z3-solver 5.3.3                                                                | 4 of 4 proof tests pass on both                                                             | f70c369          | test run                        |
| D20          | Node pin still 24                                                              | `.nvmrc` is 26.13.0; `engines` field added                                                  | e01b1c1          | by hand                         |
| D22          | Second Node 26 CI matrix                                                       | Dropped                                                                                     | e01b1c1          | by hand                         |
| D23          | knip skipped Tailwind 4's CSS config                                           | knip reads portal CSS                                                                       | e01b1c1          | by hand                         |
| W1 to W5     | Found during the work                                                          | See DELTA_CATALOG.md; W5 (Chromium 1243 here) is environment only                           | 87fb0a1          |                                 |

Also fixed during the uplift: the sign-in route's session check (909b61a), and a collector test that failed whenever a timestamp ended in .999 (68dfd4e).

## Dual run

The full suite ran with Node's junit reporter each time, and each test was compared with its BASELINE.md row by file and name.

| Run                                            | Tests | Pass  | Fail | Skipped | Todo | Changed against baseline |
| ---------------------------------------------- | ----- | ----- | ---- | ------- | ---- | ------------------------ |
| Baseline: Node 24.22.2, old packages (d0595dd) | 1,304 | 1,291 | 9    | 3       | 1    | n/a                      |
| Node 24.22.2, new packages (5c63886)           | 1,307 | 1,294 | 9    | 3       | 1    | 0                        |
| Node 26.13.0, new packages (5c63886)           | 1,307 | 1,294 | 9    | 3       | 1    | 0                        |
| Node 26.13.0, final (095d3f3)                  | 1,307 | 1,294 | 9    | 3       | 1    | 0                        |

The 9 failures are the baseline's PDF tests (W5). The 3 extra tests are the tests written first for D1, D5 and D10, and they pass on both versions. This was a true dual run: both Node versions ran in this container.

## Units

| Unit                                     | Builds on Node 26                   | Baseline reproduced                                                                                                   |
| ---------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Server, scripts and tests (root package) | yes (`npm run typecheck`: 0 errors) | yes                                                                                                                   |
| Web app (`portal/`)                      | yes (`pnpm build`)                  | The web app has no test files of its own; the sign-in page and 6 control classes were checked in the browser (D4, D7) |
| Pilot `server/iee/`                      | yes                                 | yes, 53 of 53 on both versions                                                                                        |

## Left for later

- D3 and D11: before-and-after checks of signed-in screens (`.handoff/backlog.md`).
- D13: each State's staff browser versions (Graham's field question).
- The 1,597 earlier ESLint errors in `eslint-suppressions.json`. Most are uses of `any`, plus 235 promise misuses.
- The PDF tests in this container: playwright-core 1.64.1 wants Chromium 1248, and the container has 1243. CircleCI runs them with the matching browser.
- Codacy cloud checks from this session need a `CODACY_API_TOKEN` network secret.

## Not done on purpose (kept the diff small)

- No move from pnpm 10 to 12. CI installs pnpm through the orb and needs no corepack.
- No replacement for tailwindcss-animate, and no newer pdfjs-dist (react-pdf 11.0.0 pins 6.3.289).
- No clean-up of `any` beyond what the new rules forced.

The playbook, with its errors and fixes, is in `PLAYBOOK.md`.
