# Working in qc-platform

These rules apply to every task, small or large, and to every subagent. Copy this file's "How to work" section into each subagent prompt. The code rules live in `docs/CONVENTIONS.md`; this file points to them and does not repeat them.

## How to work

- Before starting, search the repo, `.handoff/` and open branches for the same work. Extend what exists. Never build a second copy.
- Before starting, check the skills, plugins and connectors available to the session, and use the ones that fit the task.
- Use what the framework, or a maintained, widely used open-source tool, already provides before writing code. Write custom code only for what no such tool does, and say why in the commit message. Examples in this repo: Fastify route `config`, the zod global registry, `@fastify/swagger`, PGlite `clone()`. Name the library and its version in the commit message.
- Keep one source of truth for each kind of thing, and read from it everywhere else:
  - Scripts: `package.json`, checked by `scripts/check_scripts.ts`.
  - API contract: the route schemas, which `npm run api:spec` turns into `openapi.json`. `npm run check:api` fails when the two differ.
  - Per-State settings: `src/config.ts` (`docs/CONVENTIONS.md`, "State settings").
  - Code conventions: `docs/CONVENTIONS.md`.
- No hard coding. Machine paths, hosts and ports come from settings, environment variables or command arguments in `package.json` scripts. A value that has a source of truth (copyright holder, license, product name, route list, permission id, version) is read from it, in tests too. Tests keep fixed expected results of behavior.
- Look up current versions and standards online, give the date, and cite the primary source. Training memory is not a source.
- Every per-State behavior is a setting in `src/config.ts` with a default that meets FNS rules.
- Find a defect in a file you are already changing? Fix it in the same change. Defects anywhere else go in `.handoff/backlog.md` with the file and line.
- Measure with the tools' own output, such as `node --test` durations or `npm run verify`. Throwaway timing or test scripts stay out of the repo.
- No ADR files. Decisions go in the commit message and in `docs/CONVENTIONS.md` when they set a rule.
- JAWN (`jawnarch`) is background reading only. Check each pattern against an outside standard before using it, and never copy code from it.

## Git

- Work on a branch named `<topic>-YYYY-MM-DD`. Commit each finished, verified step, and push it.
- `main` changes only through a pull request that the owner merges with "Create a merge commit". Never push to `main`, never force-push.
- After a merge, delete the merged branch both here and on GitHub.
- The pre-commit hook (`.githooks/pre-commit`) refuses a commit when a check fails or a lint tool is missing. Fix the cause and never skip the hook.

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
