---
description: >-
  Where each kind of project rule lives, which file to read before planning,
  building, checking or reviewing a change, and which agent-engineering skill
  fits each task.
---

# Workflow guide

This page is a map. It says which file owns each kind of rule and when to read it. It holds no rules of its own, except the setup choices in the last section. It gives no permission to run, commit, push or merge anything. The files it points to win when they say something different.

Scope: the whole repo. There is one instruction file, `CLAUDE.md` in the repo root. No folder has its own.

## Read before each step

| Step               | Read                                                                                                                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Planning           | `CLAUDE.md` "How to work", `analysis/qc_platform/MODERNIZATION_BRIEF.md`, [Architecture](../architecture.md), `.handoff/backlog.md`, `.handoff/closed_questions.md`, and open branches for the same work. |
| Building           | [Conventions](conventions.md) for the code rules, [Copy standard](copy_standard.md) for any words a person reads, and `server/config.ts` for per-agency settings.                                         |
| Checking           | [Conventions](conventions.md) "How it is enforced" and "Running the tests", `package.json` scripts, and [Test map](../testing-and-training/test_map.md).                                                  |
| Review             | The same files as building, plus the change's own requirement rows in `settings/spec/row-ids.json`.                                                                                                       |
| Commit, push or PR | `CLAUDE.md` "Git". The commit hook is `.githooks/pre-commit`. Never skip it.                                                                                                                              |

## Where each topic lives

| Topic                       | When it applies                                       | File that owns it                                                                                                                                                                       |
| --------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| How to work                 | Every task and every subagent                         | `CLAUDE.md` "How to work"                                                                                                                                                               |
| Purpose and main modules    | New modules, changed boundaries, outside services     | [Architecture](../architecture.md), [Database](../database.md), [Technical north star](../compliance-and-ownership/north_star_technical.md)                                             |
| Sign-in and access          | Sign-in, roles, break-glass, permission changes       | [Sign-in design](../sign-in-and-accounts/auth_design.md)                                                                                                                                |
| Second Look                 | Risk flags, the Extra check list, model training      | [Second Look design](../case-review/second_look_design.md)                                                                                                                              |
| Security findings           | Security fixes and reviews                            | `analysis/qc_platform/SECURITY_FINDINGS.md`; open items in `.handoff/backlog.md`                                                                                                        |
| Code rules                  | Any code change                                       | [Conventions](conventions.md): top matter, scripts, formatting, names, API contract, settings, outbound calls, tests                                                                    |
| Words people read           | Pages, API messages, letters, notices, staff docs     | [Copy standard](copy_standard.md), including its glossary and "Names decided"                                                                                                           |
| Lint rules                  | Any TypeScript or JavaScript change                   | `eslint.config.js`; Python uses `ruff.toml`                                                                                                                                             |
| Per-agency settings         | Any behavior that differs between agencies            | `server/config.ts`; policy values in `settings/policy/`                                                                                                                                 |
| Rule records                | Eligibility, benefit and QC rule changes              | [Rule file layout](rules-layout.md), `settings/rules/`, `settings/sources/`                                                                                                             |
| API contract                | Route changes                                         | Route schemas, turned into `openapi.json` by `npm run api:spec`; `npm run check:api` fails when they differ                                                                             |
| Scripts and checks          | Running or adding any check                           | `package.json` scripts (run from the repo root, web app scripts from `portal/`); `scripts/verify.sh` (the merge gate; `.github/workflows/verify.yml` runs it on each push)              |
| Requirements and test links | Planning, review, test names                          | Requirement rows in `settings/spec/row-ids.json`; [Test map](../testing-and-training/test_map.md) links rows to tests                                                                   |
| Work items and project plan | Planning, picking the next item, closing an item      | `.handoff/backlog.md` (every open item, tagged with its phase); `analysis/qc_platform/MODERNIZATION_BRIEF.md` (phases, gates, approvals, and "Project management: one source of truth") |
| Settled questions           | Before asking the owner again                         | `.handoff/closed_questions.md`                                                                                                                                                          |
| Decisions                   | Any choice that sets a rule                           | The commit message, and [Conventions](conventions.md) when it sets a rule. No decision record files (`CLAUDE.md`).                                                                      |
| Setup on a new machine      | First run, a new container                            | `README.md` "Run it"; `.nvmrc`; `.env.example` for setting names; `dev/keycloak/` for local sign-in; `.claude/hooks/session-start.sh` for cloud sessions; `requirements-dev.txt`        |
| Test database               | Tests on Postgres                                     | [Conventions](conventions.md) "Running the tests". Never point tests at an agency database.                                                                                             |
| Training data and ML        | `ml_pipeline/` changes                                | `ml_pipeline/PIPELINE.md`; [Review of the predictive modules](../case-review/ml_pipeline_review_2026-10-14.md)                                                                          |
| Modernization plan          | Planning harvest or release-1 work                    | `analysis/qc_platform/MODERNIZATION_BRIEF.md`; its phase entry and exit criteria bind the work                                                                                          |
| Commands and layout         | Finding a command or a folder                         | `CLAUDE.md` "Commands and layout"; `package.json` scripts                                                                                                                               |
| Dependencies                | Adding or updating a package                          | [Conventions](conventions.md) "Dependencies"; exceptions in `osv-scanner.toml`                                                                                                          |
| Licenses                    | New files that are not source code, third-party files | `REUSE.toml`                                                                                                                                                                            |

## Which skill fits each task

These skills come from the agent-engineering plugin. The plugin must be installed in the session. This list does not install it.

| What was asked                        | Skill                                                        |
| ------------------------------------- | ------------------------------------------------------------ |
| Set up or refresh this guide          | `agent-engineering:setup-project`                            |
| A plan only                           | `agent-engineering:plan-change`                              |
| Build a change from start to draft PR | `agent-engineering:deliver-change`                           |
| Build one agreed part only            | `agent-engineering:implement-change`                         |
| Check a change only                   | `agent-engineering:verify-change`                            |
| Review a change                       | `agent-engineering:review-change`                            |
| Review a GitHub pull request          | `agent-engineering:review-pr`, keeping any report-only limit |
| Fix review findings                   | `agent-engineering:remediate-findings`                       |
| Commit, push or open a draft PR       | `agent-engineering:publish-change`                           |

The limits in the request win. A plan-only or no-commit request stays that way. A skill never grants a merge, a deploy or a PR approval.

## Setup choices

Set up on 2026-10-31 from `main` at `cd24366`.

* Approach: Adopt our recommended baseline. Chosen by the owner on 2026-10-31.
* Workflow: Default for matching tasks. Chosen by the owner on 2026-10-31.

| Practice                                | Status      | Source                                                                        | Notes                                                                                                                                                 |
| --------------------------------------- | ----------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Code rules                              | Established | [Conventions](conventions.md)                                                 | Applies to every tracked source file.                                                                                                                 |
| Words people read                       | Established | [Copy standard](copy_standard.md)                                             | The stricter rule wins over today's code (`CLAUDE.md` "Copy").                                                                                        |
| Owner approves each new name            | Established | `CLAUDE.md`; [Conventions](conventions.md) "Names"                            | Files, folders, tables, settings and permission ids.                                                                                                  |
| Decisions in commits, no decision files | Established | `CLAUDE.md` "How to work"                                                     | Rules that a decision sets go in [Conventions](conventions.md).                                                                                       |
| Requirement row ids                     | Established | `settings/spec/row-ids.json`; [Test map](../testing-and-training/test_map.md) | Row ids (such as DE-2.6) stay separate from test names.                                                                                               |
| Commit hook always runs                 | Established | `CLAUDE.md` "Git"                                                             | Fix the cause of a refusal.                                                                                                                           |
| New PRs open as drafts                  | Established | agent-engineering shared workflow                                             | Merge, deploy and approval need the owner.                                                                                                            |
| Default skill per task                  | Accepted    | Owner, 2026-10-31                                                             | Routing above. Pointer in `CLAUDE.md`.                                                                                                                |
| One handoff tool: active-memory         | Accepted    | Owner, 2026-11-06                                                             | Writes `.handoff/handoff-qc-platform.md`. `.claude/settings.json` turns off handoff, session-handoff and seat-handoff.                                |
| Plugins off in this repo                | Accepted    | Owner, 2026-11-06                                                             | `.claude/settings.json` turns off mlflow, guide, reply-reminder and typescript-patterns-enforcer, whose hooks add text to each turn or edit.          |
| One GitHub connector                    | Accepted    | Owner, 2026-11-08                                                             | `.claude/settings.json` turns off the `github` plugin; the claude.ai GitHub connector runs the same official server without a token in the container. |
| Stable ids for each rule in Conventions | Proposed    | No decision yet                                                               | Today rules are bullets with no ids, so a review cannot cite one rule. Blocks no work.                                                                |
| Stable ids for each test case           | Proposed    | No decision yet                                                               | Tests link to requirement rows by title only. A renamed test loses its link in [Test map](../testing-and-training/test_map.md). Blocks no work.       |
| Issue tracker                           | Proposed    | No decision yet                                                               | Work lives in PRs, `.handoff/` and the requirements spec. `README.md` names its "Open work tracker" tab. Blocks no work.                              |

## Gaps found during setup

Setup read all 14 top-level folders and 2 to 3 files in each. It did not read most of `server/domain/` (102 files), `settings/sources/` (102 files) or the `research/` contents. The places where docs and code disagree are in `.handoff/backlog.md` under "Workflow setup findings (2026-10-31)".
