# Working in qc-platform

These rules apply to every task, small or large, and to every subagent. Copy this file's "How to work" section into each subagent prompt. The code rules live in `docs/CONVENTIONS.md`; this file points to them and does not repeat them.

## How to work

- Before starting, search the repo, `.handoff/` and open branches for the same work. Extend what exists. Never build a second copy.
- Before starting, check the skills, plugins and connectors available to the session, and use the ones that fit the task.
- Use what the framework, or a maintained, widely used open-source tool, already provides before writing code. Write custom code only for what no such tool does, and say why in the commit message. Examples in this repo: Fastify route `config`, the zod global registry, `@fastify/swagger`, PGlite `clone()`. Name the library and its version in the commit message.
- Keep one source of truth for each kind of thing, and read from it everywhere else:
  - Scripts: `package.json`, checked by `scripts/check_scripts.ts`.
  - API contract: the route schemas, which `npm run api:spec` turns into `openapi.json`. `npm run check:api` fails when the two differ.
  - Per-jurisdiction settings: `server/config.ts` (`docs/CONVENTIONS.md`, "State settings").
  - Work items: `.handoff/backlog.md`. Phases and their gates: `analysis/qc_platform/MODERNIZATION_BRIEF.md`.
  - Code conventions: `docs/CONVENTIONS.md`.
- No hard coding. Machine paths, hosts and ports come from settings, environment variables or command arguments in `package.json` scripts. A value that has a source of truth (copyright holder, license, product name, route list, permission id, version) is read from it, in tests too. Tests keep fixed expected results of behavior.
- Look up current versions and standards online, give the date, and cite the primary source. Training memory is not a source.
- Every per-jurisdiction behavior is a setting in `server/config.ts` with a default that meets the federal program rules (for the Supplemental Nutrition Assistance Program, the Food and Nutrition Administration rules in Title 7 of the Code of Federal Regulations).
- Find a defect in a file you are already changing? Fix it in the same change. Defects anywhere else go in `.handoff/backlog.md` with the file and line.
- Measure with the tools' own output, such as `node --test` durations or `npm run verify`. Throwaway timing or test scripts stay out of the repo.
- No ADR files. Decisions go in the commit message and in `docs/CONVENTIONS.md` when they set a rule.
- JAWN (`jawnarch`, owner's own code) may be copied in. Bring only the parts that work, cut the broken parts, then fix each piece to this repo's conventions: names approved, headers, tests (equivalence tests for any behavior carried over), and an outside standard checked. Name the JAWN source file and commit in the commit message.

## Git

- A pull request merges only when `npm run verify` passes on its head commit, with the tests on Postgres 18.6.
- Two outside services run it on each push, with the same jobs: GitHub Actions (`.github/workflows/verify.yml`) and CircleCI (`.circleci/config.yml`). Each runs the checks, the tests in 3 parts on Postgres 18.6, and changed-line coverage, and posts its own check on the PR.
- A green run from either service on the head commit passes the gate. A red run from either one blocks the merge until it is fixed. A service that could not start (billing, credits) counts as no result.
- Only when neither service can run does the Claude Code session run the same gate on the head commit (`docs/CONVENTIONS.md`, "Running the tests") and post the counts as one PR comment.
- Codacy reviews every pull request on either path.
- The pre-commit hook (`.githooks/pre-commit`) refuses a commit when a check fails or a lint tool is missing. Fix the cause and never skip the hook.

## Skills for development tasks

- For each development task, use the installed agent-engineering skill that matches what was asked. Use `deliver-change` for a full build. Use the matching step skill for a narrower request, such as `plan-change` for a plan only.
- Read `docs/agent_engineering.md` before planning, building, checking or reviewing. It maps each topic to the file that owns it and lists the skill for each task.
- The limits in the request and the rules in this file win. If a skill is missing, say so. This section gives no permission to install anything, publish, merge or deploy.

## Deliverables

- Anything the owner reads goes in the chat as a file, in a claude.ai artifact, or in the claude.ai Project. The scratchpad holds working files only.

## File top matter

- Every source file starts with the top matter described in `docs/CONVENTIONS.md` (REUSE license lines, then `@file`, `@module`, `@see`, `@remarks` with `Data handled:` and `Access:`).
- When you create a file, run `npm run headers:fix -- <file>`, then replace each `TODO` with what the file really does, based on its code.
- When you change what a file does, or which permissions or personal data it touches, update its header in the same change.
- Never invent an `@see`; leave it out if there is no real reference.
- Run `npm run check:headers` before finishing. It also runs inside `npm test` and `npm run verify`.

## Copy

- Every word a person reads (web pages, API messages, letters, notifications, docs for staff) follows `docs/COPY_STANDARD.md`: plain language, grade 8 or lower, one name per thing, errors that say what to do. The stricter rule wins over what the code says today. The list screen is named "Extra check list".

## Commands and layout

- `npm run test:fast` runs the quick checks.
- `npm test` runs the full suite. Its output gives the current test count and time.
- `npm run verify` runs before finishing.
- `npm run typecheck` uses `@typescript/native`.
- `npm run dev` starts the server with `QCP_ALLOW_DEV_KEY=1`.
- Node 26 (`.nvmrc`). `.claude/hooks/session-start.sh` installs Node, npm and pnpm, the Python check tools and Chromium in a cloud session.
- Environment: `DATABASE_URL` (Postgres; PGlite when unset), `TEST_DATABASE_URL` (runs the tests on Postgres), `QCP_STATE` (the deployment settings file), `QCP_DATA_KEY` (data encryption key), `CALL_HASH_KEY` (call center).
- `server/`: Fastify 5 API on PGlite 0.5. `portal/`: staff web app with its own pnpm build.
- `ml_pipeline/`: Python models, checked by ruff. `settings/`: inputs read by `server/config.ts`. `reference_data/`: read by `server/rules/`.
- 9 tests fail without Chromium and the `reuse` tool. Install both or expect those 9.
- Harvested JAWN code names its jawnarch source file and commit in the commit message.
