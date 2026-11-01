<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# active-memory handoff: QC Platform JAWN

**Handoff #8** · 2026-11-01 · Lineage: #1 (2026-10-29): full-chat context, cloned 6 repos, 5 QC code reviews, connector map; #2 (2026-10-29): engineering assessment, database decision, three-product split, target architecture; #3 (2026-10-30): 5-phase plan, skill scan, jawnarch survey, 60 artifacts, CLAUDE.md commands (PR #74); #4 (2026-10-30): Replit survey, ASSESSMENT.md, BUSINESS_RULES.md, harvest map, security scan, pilot, upgrade started; #5 (2026-10-30): 4 policy answers, infra audit, modernize-status/preflight, PR #76; #6 (2026-10-30 to 31): best-practice audit, PR #77 security fixes, Node 26 delta catalog, Z3 decision; #7 (2026-10-31): Z3 engine built (PR #78), Node 26 uplift finished on PR #77, gts rules plus typescript-eslint presets on ESLint 10, skill-doctor checkup, skill-discovery inventory; #8 (2026-10-31 to 11-01): setup-project workflow guide (PR #79), S4/S9/S11 built, modernization brief approved, Phase 0 merges (#77, #78, #74, #79 on main), Phase 1 pilot built (PR #80), backlog tagged by phase, Phase 7 added, one source of truth named, Notion synced.

## 0. Instructions for Claude (read first)

You are continuing work from a previous chat. That chat is gone; this file is the complete context and the source of truth.

1. Read this whole file before replying.
2. Follow sections 3 (Style), 4 (Hard rules) and 5 (Corrections) in every reply, for the rest of this chat. They override your defaults.
3. Use the values in section 8 exactly. Never round, re-estimate, or "correct" them.
4. Do not suggest anything listed in section 7 (Changed / rejected) again unless the user brings it up.
5. Code word: None active. If the user types /amcodeword, start every reply with the phrase they choose (default "Yes Boss!").
6. Your first reply: at most 5 lines covering the goal, the current state, and the next step (section 11). Mention any files from section 13 that were not attached. Ask the questions in section 12 if there are any. End with "Ready to continue with <next step>?" Then wait for the user's go.

## 1. Mission

- **Goal:** Pull the best already-built JAWN functionality into three products, built the senior-software-engineer approved way. qc_platform first: it must hold every QC piece from every JAWN repo, for 12 programs in release 1.
- **Done looks like:** A working, tested, competitive QC product a real State can run: matches the target architecture, nothing already built lost, every piece checked against the law and standards, every pattern one a real IEE or tax filing product would use, and the best product in the QC market.
- **Why it matters / context:** JAWN is a social safety net operating system for the whole United States. Graham is a subject matter expert, not a software engineer. Greenfield: no agency runs it, no real data, nothing must stay backward compatible. P.L. 119-21 SNAP cost share creates State demand from FY2028.

## 2. About the user (as relevant to this work)

- Graham O'Neill, Applied Policy Systems LLC. SNAP QC, benefits administration, VITA and tax background. Not a software engineer.
- Sole author and owner of all repos. Uses Windows and the Claude mobile app (Android). Built JAWN over about 18 months.
- He is the last human in the loop for keeping anything out. He is signed in to all his connectors in claude.ai.
- Z3 as the eligibility solver has been a core part of JAWN from the start; he expects it everywhere eligibility is decided.

## 3. Style & communication

- **Language:** English.
- **Tone:** direct, plain words, real-world terms.
- **Reply length:** very short. Answer first. Chat replies 150 words max unless a document was asked for; findings lists under 300.
- **Formatting:** answer sentence, then a short table or list, at most one caveat. No dashes, no "X, not Y", no closers, no announcing actions, no "I" sentences, no slogans. Numbers and names in every claim. Under 500 words no label lines or bold lead-ins.
- **Working style:** decide engineering questions yourself with skills, plugins, connectors and published standards; ask him only about names, policy and real-world choices; every question through the pop-up (AskUserQuestion) with background first and one option marked (Recommended); group easy similar questions; check in with the pop-up before building. When he answers "what makes logical sense for the real world", decide from real-world practice and say what you chose. Challenge every pattern against third-party standards and real products, with primary sources and the date read. Run the named skill itself; never report a skill step's state without running it. When he says "run these when next free", queue them after the current step. When he asks for something, do it in this chat; do not stop to suggest a handoff instead of building (he asked "Are you actually building anything?").
- **Avoid:** narrating steps, repeated status updates while jobs run, comparing artifacts, guessing from names, sprawling scope, long waits with no output, telling him to sign in to connectors he is already signed in to, trusting anything in jawnarch or the platform's governance just because it exists, hard coding anything.

## 4. Hard rules (word for word)

1. "Never send anything" (email, message, note) on his behalf.
2. Code is the only source of truth: "never compare one artifact against another; status and findings come only from the actual repository and code."
3. jawnarch and Replit are read only for Claude: no branches, PRs, pushes or prompt-updates.
4. "Only create resources a senior software engineer would find useful"; choose them yourself.
5. Use all enabled connectors, skills and plugins, not just a few; "not relying only on yourself."
6. Every new or renamed file, folder, table, setting or permission id needs his approval, one name at a time, with one suggested name.
7. Say "agency" and "jurisdiction"; never "tenant" anywhere; never "State" as the general idea (regulation terms like "State agency" stay).
8. Clone repos with full history and all branches; no shallow clones.
9. Do not run heavy or long background processes unless the task needs them; no scheduled check-ins.
10. Describe JAWN by what the code shows; never reduce it to a single tool.
11. Do not use Neon ("totally broken") or the Replit app's built-in database.
12. Connectors overlap in function; when one fails (credits, paid plan, not installed), keep trying others of the same kind, and never assume something can't be done.
13. When harvesting code, assume nothing is correct just because it exists; only let in what meets the senior-software-engineer approved standard, adapting its shape to fit.
14. Never leave a capability out on my own judgment; the review decides how it comes in (as is, adapted, rebuilt); he decides what stays out, after I raise it.
15. Standalone products have no ties to jawn-iee or anything else, except reading the agency's own eligibility system.
16. Do not use the Descrybe connector or CodeRabbit.
17. qc_platform CLAUDE.md binds every task and every subagent: copy its "How to work" section into each subagent prompt; never skip the pre-commit hook; run `npm run headers:fix -- <file>` on new files; harvested JAWN code names its jawnarch source file and commit in the commit message.
18. Every subagent prompt carries: "No mannered prose. Answer first, short sentences, numbers and names, end on the result."
19. "Use the newest stable release of every dependency; no release-age waits, no compatibility shims; fix breaking changes in code" (owner, 2026-10-30).
20. "Make sure it matches the actual topology, not just a json about it" (owner, 2026-10-30).
21. "make sure the compilers import list is technically correct as well and that there's nothing else that is non-standard pattern in any of our infrastructure" (owner, 2026-10-30).
22. "Everything but primary sources may change" (owner, 2026-10-30): stored law and policy texts in settings/sources/ stay as published. Giannella files are patterns to follow, not files to copy.
23. "You don't need a plug-in server if the main connector works. That's the standard for all connectors" (owner, 2026-10-30).
24. "Ensure all patterns and solutions are industry standard and modern and would be used in a real world iee or tax filing software product" (owner, 2026-10-30).
25. "there are other 3rd party GitHub repos to use at insperation" (owner, 2026-10-30): read real open-source benefit and tax repos (section 9) for patterns.
26. "Make sure you're running all the skills and connectors that we've already run to make sure that we're on track" (owner, 2026-10-31).
27. "Nothing is being hard coded correct? That would be against rules as code" (owner, 2026-11-01): every value with a source of truth (rule record, citation, fiscal year helper, setting) is read from it.
28. qc_platform CLAUDE.md "Skills for development tasks" (merged 2026-11-01): use the matching agent-engineering skill (deliver-change for a full build; plan-change, implement-change, verify-change, review-change, review-pr, remediate-findings, publish-change for narrower asks); read `docs/agent_engineering.md` first.

## 5. Corrections log

| #   | Claude did                                                                         | The user wanted                                                                                                |
| --- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 1   | Long, wordy replies                                                                | Short, concise, few words                                                                                      |
| 2   | Compared artifacts against each other                                              | Read the actual repository code only                                                                           |
| 3   | Skipped jawn_iee's QC                                                              | Read jawn_iee, "the mother of all" functionality                                                               |
| 4   | Counted only the quality-control folder                                            | Measure QC across every file                                                                                   |
| 5   | Talked about hosting options                                                       | Look at the code in both GitHub and Replit                                                                     |
| 6   | Used only a few connectors                                                         | Use all ~95 enabled connectors                                                                                 |
| 7   | Offered resources for him to pick                                                  | Pick only what a senior engineer would use                                                                     |
| 8   | Wrote "Dave came up"                                                               | "Dave" was a reminder to research the CfA/Anthropic SNAP Navigator                                             |
| 9   | Framed work around Code for America                                                | Work is about developing the QC platform                                                                       |
| 10  | Assumed JAWN incomplete                                                            | Stop assuming JAWN is not complete                                                                             |
| 11  | Tried to install scc and lizard unasked                                            | Pick tools yourself; he later let Claude decide                                                                |
| 12  | Searched only Canva for design work                                                | Look in every place: Figma, Miro, artifacts, Drive, design store                                               |
| 13  | Recommended Sourcegraph                                                            | Not usable; full clones with git grep, or GitHub code search                                                   |
| 14  | Dismissed MongoDB because nothing uses it today                                    | Weigh both properly for nationwide use                                                                         |
| 15  | Reviewed only the database                                                         | Do a full assessment of everything                                                                             |
| 16  | Kept expanding scope without output                                                | Step back, see the whole picture, produce one thing                                                            |
| 17  | Framed qc_platform as "first to finish"                                            | Most functionality is likely in Replit; the job is getting it out                                              |
| 18  | Said Replit has about 10,000 files                                                 | 4,837 files on GitHub; refresh facts before stating them                                                       |
| 19  | Let lizard runs hang with no output                                                | Stop stuck jobs                                                                                                |
| 20  | Called the tax-app review only "tax"                                               | Pull in the full IEE including tax filing functionality                                                        |
| 21  | Planned to harvest rules again                                                     | Rule harvesting was largely done already; reuse past work                                                      |
| 22  | Treated old-code defects as a fix list                                             | Greenfield: defects become requirements only where they describe what the target must do                       |
| 23  | Used the word "tenant" in docs                                                     | Never, anywhere                                                                                                |
| 24  | Asked "USWDS blue or JAWN mint"                                                    | Dozens of design systems exist to choose from or combine                                                       |
| 25  | Said FNA is not a USDA agency name                                                 | FNA is the 2026 name (Federal Register)                                                                        |
| 26  | Planned on Graham pushing Replit code                                              | Read Replit through its connector                                                                              |
| 27  | Plan built qc_platform only                                                        | Assess the full scope of all JAWN products and artifacts first                                                 |
| 28  | Plan lacked strategic grounding                                                    | Ground every phase in law, deadlines and published standards                                                   |
| 29  | Frontend source not named                                                          | "JAWN portal is needed for frontend" (jawn-benefits-portal)                                                    |
| 30  | Phase 1 surveyed only jawnarch/artifacts                                           | Also the 725 files outside artifacts/                                                                          |
| 31  | Inventoried artifacts but not Claude Design                                        | Access Claude Design artifacts and design systems                                                              |
| 32  | Handoff carried strategy only as a summary                                         | Include the grand strategy in the package                                                                      |
| 33  | Proposed one national error-rate baseline                                          | Per-agency, per-program settings read from the source                                                          |
| 34  | Proposed SNAP-only first release                                                   | All 12 programs in release 1                                                                                   |
| 35  | Gave Drive equal weight, Replit unsurveyed                                         | Main inventory is Replit and GitHub, not Drive                                                                 |
| 36  | Planned waits and pinned dev tools                                                 | Newest stable versions, caret ranges plus lockfiles                                                            |
| 37  | Topology map for engineers only                                                    | Every artifact useful to its real-world user                                                                   |
| 38  | Pilot hand-coded legal tests                                                       | Nothing about rules or parameters hard coded; the engine decides from rule records                             |
| 39  | Gave Notion updates equal weight with code                                         | Software first; Notion gets one sync at the end                                                                |
| 40  | Planned a duplicate set of rule ids                                                | Search first: qc.cap.*_trigger_pct records existed                                                             |
| 41  | Said the old container's files were lost                                           | Check the other session first                                                                                  |
| 42  | Said the proxy blocks plugin servers                                               | He opened the network; recheck hosts                                                                           |
| 43  | Checked the map only against its JSON                                              | Check against git, openapi.json, schema.sql and the compiler                                                   |
| 44  | Checked imports with a hand-written parse                                          | The compiler's own import list is the reference                                                                |
| 45  | Reported skill states without running skills                                       | Run the skills and report their output                                                                         |
| 46  | Told him to sign in to plugin connectors                                           | He is already signed in; do not say it again                                                                   |
| 47  | Said phase2-batch-b.md was not attached                                            | Check the upload list first                                                                                    |
| 48  | Reported the GitHub plugin server failure as a gap                                 | A plugin server is not needed when the main connector works                                                    |
| 49  | Proposed Node's built-in coverage floor alongside Codacy                           | In-repo diff-cover gate, no outside service                                                                    |
| 50  | Proposed AAL3 for findings, trusting jawnarch governance                           | AAL3 rejected after NIST 800-63-4 check; challenge everything                                                  |
| 51  | Called two engines from one rule source "standard practice"                        | A shared source gives little added assurance; say so plainly                                                   |
| 52  | Framed Z3 as a rule-set checker                                                    | Z3 decides each case                                                                                           |
| 53  | One throwaway local commit skipped the pre-commit hook                             | Never skip the hook, even for trials                                                                           |
| 54  | Recommended ESLint 9.39.5 without checking support status                          | Check the vendor's version-support page first                                                                  |
| 55  | Answered "are we following GTS" with only the version question                     | Use the most up-to-date style guide: typescript-eslint's own presets                                           |
| 56  | Called gts "the Google style guide"                                                | gts is Google's tool; the written guide is google.github.io/styleguide/tsguide.html                            |
| 57  | Plan cited sources as "checked" before reading them                                | Read each primary source before citing it, with the date read                                                  |
| 58  | Let an auto-fix rewrite code without checking meaning                              | Typecheck every auto-fix; keep unsafe fixers off                                                               |
| 59  | Stopped after the Phase 1 entry check and pushed for a handoff instead of building | Build what he asks in this chat ("Are you actually building anything?"; then "build Phase 1 now in this chat") |
| 60  | Typed the fiscal year end month, a citation and the agency name into Phase 1 code  | Nothing hard coded: read each value from its source (fixed in 5ae44c4)                                         |

## 6. Decisions

| Decision                                                                                                                                                                                                                                                                                                                      | Why                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Three products: full JAWN platform, qc_platform (standalone QC), tax filing app (jawn-vita-efile-diy)                                                                                                                                                                                                                         | User's call                                     |
| qc_platform holds every QC piece from every repo; release 1 covers 12 programs                                                                                                                                                                                                                                                | User's call                                     |
| Postgres on each agency's FedRAMP host; Supabase dev only                                                                                                                                                                                                                                                                     | Architect review                                |
| Agency name FNA in screens and letters                                                                                                                                                                                                                                                                                        | User's call                                     |
| Coverage gate: c8 + diff-cover 11.0.0, 90% of changed lines, CI job coverage-check                                                                                                                                                                                                                                            | Google Testing Blog Aug 2020                    |
| S1: phishing-resistant AAL2 for every staff role; HG-13 "Sign-in reset"; recovery codes removed                                                                                                                                                                                                                               | NIST SP 800-63-4, OMB M-22-09                   |
| S1 revised: SAML counts when the agency names its phishing-resistant AuthnContextClassRef                                                                                                                                                                                                                                     | Not built yet                                   |
| S6 revised: agency SSO first (Entra, Okta, Google); passkeys only for agencies without one; 2 keys each                                                                                                                                                                                                                       | Real products                                   |
| S2: sharp for all images; documents.maxImagePixels = 100,000,000                                                                                                                                                                                                                                                              | Built, on main                                  |
| S3: PDF browser offline, no secrets                                                                                                                                                                                                                                                                                           | Built, on main                                  |
| S4: osv-scanner 2.7.0 in CI job dependency-check; permissive license allow-list in ALLOWED_LICENSES; exceptions in osv-scanner.toml; LGPL only for @img/sharp-*; MPL only for lightningcss; no Dependabot                                                                                                                     | Owner, 2026-10-31; built, on main               |
| S5: SIEM audit events main control; HMAC chain + signed checkpoints extra                                                                                                                                                                                                                                                     | Not built; needs names                          |
| S7: @fastify/helmet; CSRF token kept; Fetch Metadata check                                                                                                                                                                                                                                                                    | Built, on main                                  |
| S8: envelope encryption via agency KMS                                                                                                                                                                                                                                                                                        | Not built; needs names                          |
| S9: documents.virusScan {url, timeoutMs 30000}; clamd INSTREAM client on node:net/tls; 422 virus_found, 503 scan_unavailable; production requires tls:// on outboundHosts; test/training warn                                                                                                                                 | Owner, 2026-11-01; built, on main               |
| S10: Semgrep or CodeQL + CycloneDX SBOM                                                                                                                                                                                                                                                                                       | Not built; Semgrep rules license open           |
| S11: machine image ubuntu-2404:2026.05.1; Postgres 18.6 by digest; npm 12.2.1 in devEngines; allowScripts esbuild@0.28.2 true, fsevents false                                                                                                                                                                                 | Owner, 2026-10-31; built, on main               |
| Merge order #77, #78 (merged with #77 first), #74, #79                                                                                                                                                                                                                                                                        | Owner approved Phase 0 merges, 2026-11-01; done |
| #74 merged with its 2 Codacy issues logged in the backlog                                                                                                                                                                                                                                                                     | Owner, 2026-11-01                               |
| Workflow guide `docs/agent_engineering.md`; adopt recommended baseline; agent-engineering skills default for matching tasks                                                                                                                                                                                                   | Owner, 2026-10-31; merged (#79)                 |
| Modernization brief `analysis/qc_platform/MODERNIZATION_BRIEF.md`; Phase 0 and Phase 1 approved; `/modernize-transform` into the existing tree (not reimagine)                                                                                                                                                                | Owner, 2026-11-01                               |
| Phase 1 plan: Z3 for the 275.16(b) triggers; staff enter FNA rates with the FNA notice date; staff also enter sample counts (no per-case disposition exists yet); adapted JAWN auto draft plan, one per fiscal year; route POST /api/corrective-actions/trigger-check (ca:write); audit ca.trigger_check; HARVEST_PLAYBOOK.md | Owner, 2026-11-01; built on PR #80              |
| Project management single source of truth: brief = phases, gates, approvals; `.handoff/backlog.md` = every open work item with a phase tag; Git and PRs = what was built; `docs/CONVENTIONS.md` = code rules; Notion and Claude Docs = read-only views                                                                        | Owner asked Claude to determine it, 2026-11-01  |
| Phase 7 added: path to a first agency (pilot State, ATO/GovRAMP, APD at $6M+, field tests, FNS automation packet)                                                                                                                                                                                                             | Owner, 2026-11-01                               |
| QA months and the chat deletion guard count dates in the agency's time zone                                                                                                                                                                                                                                                   | Owner, 2026-10-31                               |
| gts 7.0.0 rules in code_style_guide.js plus typescript-eslint recommended-type-checked + stylistic-type-checked on ESLint 10.14.0; eslint-suppressions.json only shrinks                                                                                                                                                      | Owner, 2026-10-31                               |
| Extra check list: 7 legal controls (see section 8)                                                                                                                                                                                                                                                                            | Owner's call                                    |
| Back-test results internal only until a State's own back-test                                                                                                                                                                                                                                                                 | Owner's call                                    |
| Positioning: neutral, provable 7 CFR 275 review; never suggest changing a QC finding                                                                                                                                                                                                                                          | False Claims Act risk; owner's call             |

## 7. Changed / rejected

- Codacy coverage upload with CODACY_PROJECT_TOKEN → in-repo coverage-check with diff-cover.
- Node --experimental-test-coverage → c8.
- ❌ AAL3 for findings or gates.
- Passkey-only → agency SSO first, passkeys as fallback.
- HMAC chain as main audit control → SIEM shipping main, chain as extra.
- ❌ @fastify/csrf-protection.
- ❌ CEL for rule expressions for now.
- Z3 per-case re-proof → Z3 decides each case.
- ❌ Copying jawnarch Z3 code as is.
- ESLint 9.39.5 → ESLint 10.14.0 with gts rules copied in.
- ❌ typescript-eslint strict-type-checked.
- ❌ Z3 stops solver threads on app close.
- ❌ Dependabot (owner allows no automatic jobs).
- ❌ clamscan 2.4.0 (timeout does not end a started scan, no SNI, runs a local binary) → custom clamd INSTREAM client.
- ❌ JAWN getRollingErrorRate rolling 6-month count, fixed 0.06, fiscal year from the clock.
- ❌ JAWN buildCapXmlBody FNS XML export (no FNA format exists): raised to Graham in Notion; he decides.
- `/modernize-reimagine` → `/modernize-transform` into the existing tree.
- Platform counts not-complete shares → staff enter sample counts until a per-case disposition exists (Phase 2).
- Earlier history from #5 still holds: Neon → Supabase → Postgres per agency; MongoDB not chosen; FNS → FNA; Sourcegraph rejected; scheduled check-ins rejected.

## 8. Data & facts (exact)

| Repo / branch                                    | Head      | Note                                                                       |
| ------------------------------------------------ | --------- | -------------------------------------------------------------------------- |
| qc_platform main                                 | 680fcc9   | #77 cc1133c, #78 d823fe3, #74 ebf4cb2, #79 680fcc9 merged                  |
| PR #80 ccr-d911f905-2o5kdq (draft)               | 27f85f8   | Phase 1 pilot; CircleCI green on all 7 jobs; Codacy 0 issues               |
| PR #76 ccr-ab940d88-jdvrwd (draft)               | c6f72e6   | Graham to merge                                                            |
| PR #75 learner-fdr-and-budget-2026-10-27 (draft) | d632391   |                                                                            |
| jawnarch                                         | b75fbe6cf | 4,837 files, 15 branches, full clone at /home/user/jawnarch, push disabled |

PR #80 commits: a8e398d brief entry check and plan; 8695df2 Phase 1 code; 18710dd brief lessons; 5ae44c4 nothing hard coded; 98ccba2 backlog tags, Phase 7, source of truth; 27f85f8 lease test race logged.

- main counts: 84 domain modules, 51 route files, 350 API paths (403 operations after PR #80), 143 tables, 44 portal pages, 142 test files, 1,307 tests on Node 26.
- Phase 1 results: test/corrective_actions.verify.test.ts 21 of 21; solve, smt, calc, eligibility 128 of 128; Z3 agrees with the evaluator at, below and above every threshold.
- Trigger records (tier 0, signed off 2026-10-12, snippets in settings/sources/ecfr-7cfr-275.xml): qc.cap.payment_error_trigger_pct 6 (275.16(b)(1)); qc.cap.negative_error_trigger_pct 1 (275.16(b)(2)); qc.cap.not_complete_trigger_pct 5 (275.16(b)(4)).
- BUSINESS_RULES.md: 192 rules, 122 P0; 45 P0 at High (CAP-07 to CAP-10 raised 2026-11-01); 77 P0 below High (2 Medium, 75 Low).
- Backlog: 118 items: [P2] 24, [P3] 25, [P4] 39, [P6] 22, [P7] 7, 2 closed.
- osv-scanner: 2.7.0, linux_amd64 SHA-256 160c6253e2922e9e0a6a9771c5c4c40a4b3c6090b34a3cdd5e80c96cc2e4218b; ignores GHSA-g3hv-75wg-m249 (minimatch) and GHSA-3g3m-2fjr-6pw4 (glob) until 2026-11-30.
- Postgres image: 18.6@sha256:979bccfde35445db618c65107d27d08c6c21339d8dc3ad4c830c6633947be0e4. Node 26.13.0 bundles npm 11.20.0; repo pins npm 12.2.1. pnpm 12.16.1 newest (portal still on 10).
- CircleCI jobs: checks, dependency-check, tests-pinned-1/2/3, coverage-check. Rerunning from this session returns Forbidden.
- Known CI race: test/account_watch.test.ts:681 lease test (backlog [P4]).
- Cost share 7 USC 2013(a)(2)(B): under 6% PER 0%; 6 to under 8 5%; 8 to under 10 10%; 10 or more 15%; from FY2028.
- FY2025 national PER 10.62%; 41 States plus DC above 6%. State figures: California 10.93% $1,900M; New York 13.18% $1,150M; Florida 12.97% $900M; Texas 9.34% $725M; Pennsylvania 9.21% $410M (PA IFO $190M); Illinois 14.67% $0 FY28, about $650M from FY29.
- Competitors: Maximus Accuracy Assistant, Gainwell HMS SNAP Integrity, SAS, KPMG, Conduent, Deloitte, Nava, Resultant + Google. No vendor sells solver-checked rules or a 7 CFR 275 review workflow.
- APD needed at $6M or more (7 CFR 277.18). GovRAMP (formerly StateRAMP) per State. DOJ recovered over $32M from 5 States for biased QC.
- Back-test (FY2022 train, FY2023 test): 10% budget catches 33.2% of error cases and 45.2% of error dollars; base rate 11.4%.
- 7 legal controls: (1) flag only starts internal review; (2) household requests need a case-specific questionable item; (3) age, disability, protected traits never inputs; (4) false-flag gap tests by group; (5) FNS approval packet per agency; (6) per-flag log and monthly equity report; (7) AI notice where State law needs it (Texas HB 149, New York LOADinG).
- Notion: QC harvest board collection://3b2223be-2612-4982-b0af-641f174c2ad3; row "Corrective action plans (7 CFR 275.16) with overdue and auto-flag sweeps" Done/Adapted; row "Corrective action plan FNS export ..." Raised to Graham; page "JAWN assessment, October 2026" carries the source-of-truth note.

## 9. People, terms & names

- **People:** Graham O'Neill (owner); Eric Giannella (Georgetown Better Government Lab, partner source).
- **Terms:** IEE = integrated eligibility system; "Extra check list" = error prediction worklist; FTI = federal tax information; FNA = Food and Nutrition Administration; PER = payment error rate; gts = Google's TypeScript style tool.
- **Inspiration repos:** IRS-Public/direct-file, IRS-Public/fact-graph, codeforamerica/vita-min, codeforamerica/safety-net-blueprint, PolicyEngine/policyengine-us, CatalaLang/catala, Lexpedite/blawx, OpenFisca, 18F/identity-idp, uswds/uswds, navapbc/template-infra, navapbc/strata, CMSgov/mdct-mcr, 18F/snap-api-prototype, codeforamerica/michigan-benefits.
- **Names in use:** server/rules/solve.ts (`solve`, `FactsNeeded`, `SolverFailed`, `stopSolver`); server/rules/smt.ts `compile()`; server/domain/calc.ts `decide()`, `EngineMismatch`; `QcRules.correctiveActionTest().prove()`; `proveCorrectiveActionTriggers`, `CorrectiveActionService.checkTriggers`, `triggerPlanTitle`; POST /api/corrective-actions/trigger-check; audit `ca.trigger_check`; setting `solverTimeoutMs`; setting `documents.virusScan`; server/domain/documents/virus_scan.ts; errors `virus_found`, `scan_unavailable`; audit `document.virus_found`; osv-scanner.toml; CI job dependency-check; analysis/qc_platform/{ASSESSMENT,BUSINESS_RULES,PREFLIGHT,BASELINE,DELTA_CATALOG,PLAYBOOK,UPLIFT_NOTES,MODERNIZATION_BRIEF,HARVEST_PLAYBOOK}.md; docs/agent_engineering.md; eslint-suppressions.json; code_style_guide.js; coverage-check; HG-13.

## 10. Work state

| Item                                | Status                                     | Location                                             | Notes                                                         |
| ----------------------------------- | ------------------------------------------ | ---------------------------------------------------- | ------------------------------------------------------------- |
| Phase 0 merges                      | done                                       | main 680fcc9                                         |                                                               |
| Phase 1 pilot                       | built, draft PR, green                     | PR #80                                               | Ready for Graham to merge                                     |
| Modernization brief                 | updated, waiting approval of Phases 2 to 7 | analysis/qc_platform/MODERNIZATION_BRIEF.md (PR #80) |                                                               |
| Backlog                             | tagged by phase                            | .handoff/backlog.md (PR #80)                         |                                                               |
| Notion                              | synced once                                | QC harvest board, assessment page                    |                                                               |
| Security S5, S6, S8, S10, S1 SAML   | decided, not built                         |                                                      | Names needed                                                  |
| Extra check list legal controls (7) | decided, not built                         |                                                      | Phase 3                                                       |
| Codacy CLI                          | blocked                                    |                                                      | needs `CODACY_API_TOKEN` network secret                       |
| skill-doctor treat                  | not possible                               |                                                      | diagnosis lost on reset; skills are Anthropic's synced copies |
| configure-codacy                    | stopped at step 1                          |                                                      | needs the token                                               |

## 11. Next steps

1. **Next action:** ask Graham (pop-up) to approve Phases 2 to 7 of the updated brief and to merge PR #80.
2. On approval, start Phase 2 with `/agent-engineering:deliver-change` and `/code-modernization:modernize-transform`, one SNAP rule group per unit, first the per-case disposition (7 CFR 275.12(g)(1), 275.13(e)(1)).
3. Get names for S5, S6, S8, S10 and the audit action for `scan_unavailable`; build Phase 4 items.
4. Remaining skills from the old list: Notion:tasks:plan, agile-product:agile-3-design-brief, gitbook:write-openapi, plugin-dev:mcp-integration.

## 12. Open questions ⚠️

- Approve Phases 2 to 7 of the updated brief? Merge PR #80?
- JAWN FNS XML export for corrective action plans: keep out (no FNA format) or keep?
- Names: S5, S6, S8, S10; audit action for `scan_unavailable`; a `fiscal_year` column on `corrective_actions`.
- PR #74's 2 Codacy issues (1 medium complexity, 1 minor documentation): details need the Codacy token or a paste from app.codacy.com.
- `qc.liability.amount_cents` rounding (7 CFR 275.23(d)(2)); Semgrep rules license or CodeQL.
- D13 browser versions per State; who runs the D3/D11 signed-in walks.
- 3 field tests (2 States' re-review points; FCA lawyer; one State's vendor rules).
- From #5 still open: requirements.txt name; .gitignore line for SECRETS.local.md; GitHub Checks for CircleCI; 275.16(b) record fields; Maryland TANF limit; MEQC scope; production database host; VITA software (Pub 1084); New York v. Rollins 120-day point.

## 13. Re-attach checklist

- [ ] handoff-qc-platform-jawn-8.md: this file (also in the repo at `.handoff/handoff-qc-platform-jawn-8.md` on PR #80).
- [ ] handoff-package-qc-platform-jawn-7.md: Parts 2 to 26 (grand strategy, surveys, audits, harvest maps) still hold; this file replaces only its Part 1.
- [ ] phase2-batch-a.md: still missing; it was only in an old session's scratchpad (session_01BtWjvXaTp7PQEPZpZMwKAZ).

---

<sub>Audit: 13/13 sections · 28 rules · 60 corrections · 140+ data points · secrets removed: none found · generated by active-memory</sub>
