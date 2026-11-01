<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# active-memory handoff: QC Platform JAWN

**Handoff #9** · 2026-11-01 · Lineage: #1 (2026-10-29): full-chat context, cloned 6 repos, 5 QC code reviews, connector map; #2 (2026-10-29): engineering assessment, database decision, three-product split, target architecture; #3 (2026-10-30): 5-phase plan, skill scan, jawnarch survey, 60 artifacts, CLAUDE.md commands (PR #74); #4 (2026-10-30): Replit survey, ASSESSMENT.md, BUSINESS_RULES.md, harvest map, security scan, pilot, upgrade started; #5 (2026-10-30): 4 policy answers, infra audit, modernize-status/preflight, PR #76; #6 (2026-10-30 to 31): best-practice audit, PR #77 security fixes, Node 26 delta catalog, Z3 decision; #7 (2026-10-31): Z3 engine built (PR #78), Node 26 uplift finished on PR #77, gts rules plus typescript-eslint presets on ESLint 10, skill-doctor checkup, skill-discovery inventory; #8 (2026-10-31 to 11-01): setup-project workflow guide (PR #79), S4/S9/S11 built, modernization brief approved, Phase 0 merges, Phase 1 pilot built (PR #80), backlog tagged by phase, Phase 7 added, one source of truth named, Notion synced; #9 (2026-11-01): status check, North Star answer (none approved), assessment refreshed and merged (PR #81), main merged into PRs #80, #76, #75 with conflicts fixed, Codacy issues on #80 and #75 fixed, Codacy root cause found (configure-codacy run locally, not imported), React hooks and jsx-a11y lint added (PR #82), CircleCI config validated.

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
- **North Star:** none approved. `docs/NORTH_STAR_TECHNICAL.md` is a draft Graham "never approved or even read". The working target is the mission above plus brief section 1.

## 2. About the user (as relevant to this work)

- Graham O'Neill, Applied Policy Systems LLC. SNAP QC, benefits administration, VITA and tax background. Not a software engineer.
- Sole author and owner of all repos. Uses Windows and the Claude mobile app (Android). Built JAWN over about 18 months.
- He is the last human in the loop for keeping anything out. He is signed in to all his connectors in claude.ai.
- Z3 as the eligibility solver has been a core part of JAWN from the start; he expects it everywhere eligibility is decided.
- When unsure he asks "What is the professional answer": answer from published standards with primary sources and dates, then apply it.

## 3. Style & communication

- **Language:** English.
- **Tone:** direct, plain words, real-world terms.
- **Reply length:** very short. Answer first. Chat replies 150 words max unless a document was asked for; findings lists under 300.
- **Formatting:** answer sentence, then a short table or list, at most one caveat. No dashes, no "X, not Y", no closers, no announcing actions, no "I" sentences, no slogans. Numbers and names in every claim. Under 500 words no label lines or bold lead-ins.
- **Working style:** decide engineering questions yourself with skills, plugins, connectors and published standards; ask him only about names, policy and real-world choices; every question through the pop-up (AskUserQuestion) with background first and one option marked (Recommended); group easy similar questions; check in with the pop-up before building. When he answers "what makes logical sense for the real world" or "what is the professional answer", decide from real-world practice and published sources, say what you chose, and proceed. Challenge every pattern against third-party standards and real products, with primary sources and the date read. Run the named skill itself; never report a skill step's state without running it. When he asks for something, do it in this chat.
- **Avoid:** narrating steps, repeated status updates while jobs run, comparing artifacts, guessing from names, sprawling scope, long waits with no output, telling him to sign in to connectors he is already signed in to, trusting anything in jawnarch, the platform's governance or an earlier handoff just because it exists, hard coding anything, claiming he decided or rejected something without his own words on record.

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
29. "I don't know that I rejected anything so please review it all again with fresh eyes" (owner, 2026-11-01): a handoff's "rejected" or "owner's choice" line is not proof; judge on the merits and the code.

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
| 61  | Told him he had rejected typescript-eslint strict and no-magic-numbers             | He did not reject them; those lines came from a past handoff. Review with fresh eyes, on the merits            |
| 62  | Said the repo ESLint config "passes clean"                                         | It passes only because eslint-suppressions.json hides 1,597 hits in 19 rules; say so                           |
| 63  | Tuned Codacy by dropping High ErrorProne ESLint rules as "owned by the repo"       | The repo config had no React, hooks or a11y rules; dropped rules hid real gaps                                 |

## 6. Decisions

| Decision                                                                                                                                                                                                                     | Why                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Three products: full JAWN platform, qc_platform (standalone QC), tax filing app (jawn-vita-efile-diy)                                                                                                                        | User's call                                                                                          |
| qc_platform holds every QC piece from every repo; release 1 covers 12 programs                                                                                                                                               | User's call                                                                                          |
| Postgres on each agency's FedRAMP host; Supabase dev only                                                                                                                                                                    | Architect review                                                                                     |
| Agency name FNA in screens and letters                                                                                                                                                                                       | User's call                                                                                          |
| Coverage gate: c8 + diff-cover 11.0.0, 90% of changed lines, CI job coverage-check                                                                                                                                           | Google Testing Blog Aug 2020                                                                         |
| S1: phishing-resistant AAL2 for every staff role; HG-13 "Sign-in reset"; recovery codes removed                                                                                                                              | NIST SP 800-63-4, OMB M-22-09                                                                        |
| S1 revised: SAML counts when the agency names its phishing-resistant AuthnContextClassRef                                                                                                                                    | Not built yet                                                                                        |
| S6 revised: agency SSO first (Entra, Okta, Google); passkeys only for agencies without one; 2 keys each                                                                                                                      | Real products                                                                                        |
| S2: sharp for all images; documents.maxImagePixels = 100,000,000                                                                                                                                                             | Built, on main                                                                                       |
| S3: PDF browser offline, no secrets                                                                                                                                                                                          | Built, on main                                                                                       |
| S4: osv-scanner 2.7.0 in CI job dependency-check; permissive license allow-list in ALLOWED_LICENSES; exceptions in osv-scanner.toml; LGPL only for @img/sharp-*; MPL only for lightningcss; no Dependabot                    | Owner, 2026-10-31; built, on main                                                                    |
| S4 extended on PR #82: named exceptions axe-core (MPL-2.0), caniuse-lite (CC-BY-4.0), electron-to-chromium 1.5.472 (ISC override)                                                                                            | Owner asked for "the professional answer"; MPL FAQ Q5/Q6/Q11, Google license policy, read 2026-11-01 |
| S5: SIEM audit events main control; HMAC chain + signed checkpoints extra                                                                                                                                                    | Not built; needs names; server/audit/siem.ts exists and drops events (re-check)                      |
| S7: @fastify/helmet; CSRF token kept; Fetch Metadata check                                                                                                                                                                   | Built, on main                                                                                       |
| S8: envelope encryption via agency KMS                                                                                                                                                                                       | Not built; needs names                                                                               |
| S9: documents.virusScan {url, timeoutMs 30000}; clamd INSTREAM client on node:net/tls; 422 virus_found, 503 scan_unavailable; production requires tls:// on outboundHosts; test/training warn                                | Owner, 2026-11-01; built, on main                                                                    |
| S10: Semgrep or CodeQL + CycloneDX SBOM                                                                                                                                                                                      | Not built; Semgrep rules license open                                                                |
| S11: machine image ubuntu-2404:2026.05.1; Postgres 18.6 by digest; npm 12.2.1 in devEngines; allowScripts esbuild@0.28.2 true, fsevents false                                                                                | Owner, 2026-10-31; built, on main                                                                    |
| Workflow guide `docs/agent_engineering.md`; agent-engineering skills default for matching tasks                                                                                                                              | Owner, 2026-10-31; merged (#79)                                                                      |
| Modernization brief `analysis/qc_platform/MODERNIZATION_BRIEF.md`; Phase 0 and Phase 1 approved; `/modernize-transform` into the existing tree                                                                               | Owner, 2026-11-01                                                                                    |
| Phase 1 plan: Z3 for the 275.16(b) triggers; staff enter FNA rates with the FNA notice date and sample counts; one draft plan per fiscal year; POST /api/corrective-actions/trigger-check (ca:write); audit ca.trigger_check | Owner, 2026-11-01; built on PR #80                                                                   |
| Project management single source of truth: brief = phases; `.handoff/backlog.md` = open items with phase tags; Git and PRs = what was built; `docs/CONVENTIONS.md` = code rules; Notion and Claude Docs = read-only views    | Owner asked Claude to determine it, 2026-11-01                                                       |
| Phase 7 added: path to a first agency                                                                                                                                                                                        | Owner, 2026-11-01                                                                                    |
| Assessment refresh: qc_platform at 680fcc9; names ARCHITECTURE.mmd, analysis/.gitignore, SECRETS.local.md approved                                                                                                           | Owner, 2026-11-01; merged as PR #81 (9ad3eb8)                                                        |
| Run the full configure-codacy (ESLint config source plus the other tools), import only after approval                                                                                                                        | Owner, 2026-11-01; local only so far                                                                 |
| Add react-hooks and jsx-a11y to code_style_guide.js                                                                                                                                                                          | Owner, 2026-11-01; PR #82                                                                            |
| jsx-a11y-x 0.2.0 fork in place of eslint-plugin-jsx-a11y 6.10.2 until upstream supports ESLint 10 (issue #1075)                                                                                                              | Claude, hard rule 19 (no shims)                                                                      |
| QA months and the chat deletion guard count dates in the agency's time zone                                                                                                                                                  | Owner, 2026-10-31                                                                                    |
| gts 7.0.0 rules in code_style_guide.js plus typescript-eslint recommended-type-checked + stylistic-type-checked on ESLint 10.14.0; eslint-suppressions.json only shrinks                                                     | Recorded as owner's 2026-10-31; strict tier is now an open question (rule 29)                        |
| Extra check list: 7 legal controls (see section 8)                                                                                                                                                                           | Owner's call                                                                                         |
| Back-test results internal only until a State's own back-test                                                                                                                                                                | Owner's call                                                                                         |
| Positioning: neutral, provable 7 CFR 275 review; never suggest changing a QC finding                                                                                                                                         | False Claims Act risk; owner's call                                                                  |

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
- "❌ typescript-eslint strict-type-checked" (handoff #7/#8) → not an owner decision; open question in section 12.
- ❌ Z3 stops solver threads on app close.
- ❌ Dependabot (owner allows no automatic jobs).
- ❌ clamscan 2.4.0 → custom clamd INSTREAM client.
- ❌ JAWN getRollingErrorRate rolling 6-month count, fixed 0.06, fiscal year from the clock.
- ❌ JAWN buildCapXmlBody FNS XML export (no FNA format exists): raised to Graham; he decides.
- `/modernize-reimagine` → `/modernize-transform` into the existing tree.
- Platform counts not-complete shares → staff enter sample counts until a per-case disposition exists (Phase 2).
- Codacy-tuning draft that dropped all non-security ESLint rules as "owned by the repo" → withdrawn after fresh review (correction 63).
- Peer-dependency override for eslint-plugin-jsx-a11y → fork jsx-a11y-x (hard rule 19).
- Earlier history from #5 still holds: Neon → Supabase → Postgres per agency; MongoDB not chosen; FNS → FNA; Sourcegraph rejected; scheduled check-ins rejected.

## 8. Data & facts (exact)

| Repo / branch                                    | Head      | State (2026-11-01 ~15:50 UTC)                                                                                                                                   |
| ------------------------------------------------ | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| qc_platform main                                 | 9ad3eb8   | #77, #78, #74, #79, #81 merged                                                                                                                                  |
| PR #82 ccr-aa20d4f1-pw8sbv (draft)               | 9b753a6   | React hooks + a11y lint; CircleCI 6/6, GitBook, Codacy pass; mergeable clean                                                                                    |
| PR #80 ccr-d911f905-2o5kdq (draft)               | 0bf227a   | Phase 1 pilot; main merged in (1bda724); Codacy MD033 fix; CircleCI 7/7 green; Codacy 0                                                                         |
| PR #76 ccr-ab940d88-jdvrwd (draft)               | 0448d6a   | CI JUnit results; main merged in, 2 conflicts fixed; CircleCI 6/6, Codacy pass                                                                                  |
| PR #75 learner-fdr-and-budget-2026-10-27 (draft) | eb71cbe   | Second Look FDR check; main merged (6e49814); 8 Codacy issues fixed; CI green; Codacy PR view stale (6 issues quote removed lines), commit view up to standards |
| jawnarch                                         | b75fbe6cf | 4,837 files, 15 branches, read only (not cloned in this container)                                                                                              |

- Assessment (680fcc9): 128,700 code SLOC non-blank in 480 files (129,810 physical .ts/.tsx/.py); COCOMO-II index 615.0 (size rank only); 143 tables; 350 paths, 402 operations; 51 route files; 88 domain modules; 47 portal pages; 142 test files, 1,146 declared tests; 12 domains; 3,065 import edges; 62 of 350 paths with no portal caller (44 staff routes); 8 tables written but never read by app code.
- Assessment security: 0 Critical; Medium: NODE_ENV-only production checks (server/server.ts:23,33,50,61), CSV formula injection (state_review_report.ts:114, federal_agreement.ts:187), no global rate limit (SEC-006). 19 new findings not yet in backlog. Backlog lines 22 and 96 stale.
- Codacy Cloud on main: 1,134 issues (ESLint8 no-unused-vars 267, security/detect-object-injection 158, Lizard nloc-medium 114). Local baseline with Cloud config: 1,149 issues, 1,485 patterns, 16 tools. Broad init: 45,473 issues (ESLint9 44,920). PR gate: 0 issues at minimum severity Info.
- Repo ESLint: eslint-suppressions.json hides 1,597 hits in 19 rules (e.g. no-unsafe-member-access 748). No portal React/a11y rules before PR #82.
- Strict-tier candidates (Codacy hit counts): no-unnecessary-condition 1,033; strict-boolean-expressions 916; no-unsafe-type-assertion 534.
- PR #82: eslint-plugin-react-hooks 7.1.1; eslint-plugin-jsx-a11y-x 0.2.0 (881,002 downloads Oct 2026); 27 hits fixed in 17 files; axe-core 4.14.0; caniuse-lite 1.0.30001820; electron-to-chromium 1.5.472.
- PR #75 tests: test/second_look*.test.ts 341 of 341 (main has 338, PR adds 3).
- CircleCI: circleci/node@7.2.1 is newest (2025-10-20); validate_config on PR #76's config with org gh/Nash0984: valid.
- Trigger records (tier 0): qc.cap.payment_error_trigger_pct 6 (275.16(b)(1)); qc.cap.negative_error_trigger_pct 1 (275.16(b)(2)); qc.cap.not_complete_trigger_pct 5 (275.16(b)(4)).
- BUSINESS_RULES.md: 192 rules, 122 P0; 45 P0 at High.
- osv-scanner 2.7.0 SHA-256 160c6253e2922e9e0a6a9771c5c4c40a4b3c6090b34a3cdd5e80c96cc2e4218b; ignores GHSA-g3hv-75wg-m249 (minimatch) and GHSA-3g3m-2fjr-6pw4 (glob) until 2026-11-30.
- Postgres image 18.6@sha256:979bccfde35445db618c65107d27d08c6c21339d8dc3ad4c830c6633947be0e4. Node 26.13.0; npm 12.2.1; pnpm 10 in CI.
- Cost share 7 USC 2013(a)(2)(B): under 6% PER 0%; 6 to under 8 5%; 8 to under 10 10%; 10 or more 15%; from FY2028.
- FY2025 national PER 10.62%; 41 States plus DC above 6%.
- 7 legal controls: (1) flag only starts internal review; (2) household requests need a case-specific questionable item; (3) age, disability, protected traits never inputs; (4) false-flag gap tests by group; (5) FNS approval packet per agency; (6) per-flag log and monthly equity report; (7) AI notice where State law needs it (Texas HB 149, New York LOADinG).
- Codacy API token: [secret removed: re-enter it]. It was pasted in chat on 2026-11-01; suggest rotating it in Codacy.

## 9. People, terms & names

- **People:** Graham O'Neill (owner); Eric Giannella (Georgetown Better Government Lab, partner source).
- **Terms:** IEE = integrated eligibility system; "Extra check list" = error prediction worklist; FTI = federal tax information; FNA = Food and Nutrition Administration; PER = payment error rate; gts = Google's TypeScript style tool.
- **Inspiration repos:** IRS-Public/direct-file, IRS-Public/fact-graph, codeforamerica/vita-min, codeforamerica/safety-net-blueprint, PolicyEngine/policyengine-us, CatalaLang/catala, Lexpedite/blawx, OpenFisca, 18F/identity-idp, uswds/uswds, navapbc/template-infra, navapbc/strata, CMSgov/mdct-mcr, 18F/snap-api-prototype, codeforamerica/michigan-benefits.
- **Names in use:** analysis/qc_platform/{ASSESSMENT.md, ARCHITECTURE.mmd, SECRETS.local.md (gitignored)}; analysis/.gitignore; code_style_guide.js; eslint-suppressions.json; osv-scanner.toml; CI jobs checks, dependency-check, tests-pinned-1/2/3, coverage-check; server/rules/solve.ts; server/audit/siem.ts; portal/lib/hooks.tsx `useApi`; `usePages`; HG-13.

## 10. Work state

| Item                                | Status                         | Location                 | Notes                                              |
| ----------------------------------- | ------------------------------ | ------------------------ | -------------------------------------------------- |
| Assessment refresh                  | merged                         | main 9ad3eb8 (PR #81)    | 19 findings to add to backlog after #80 merges     |
| React hooks + a11y lint             | green, draft                   | PR #82                   | Graham to merge; no portal component test runner   |
| Phase 1 pilot                       | green, draft                   | PR #80                   | Graham to merge; brief Phases 2 to 7 wait approval |
| CI JUnit results                    | green, draft                   | PR #76                   | Graham to merge                                    |
| Second Look FDR check               | CI green, Codacy PR view stale | PR #75                   | "Reanalyze" commit eb71cbe in the Codacy UI        |
| Codacy tuning                       | local only, not imported       | lost with this container | redo with configure-codacy after strict decision   |
| Security S5, S6, S8, S10, S1 SAML   | decided, not built             |                          | Names needed                                       |
| Extra check list legal controls (7) | decided, not built             |                          | Phase 3                                            |

## 11. Next steps

1. **Next action:** ask Graham (pop-up) to merge PRs #82, #80, #76 and #75 and to approve Phases 2 to 7 of the brief.
2. After #80 merges, add the 19 assessment findings and the 2 stale-line fixes to `.handoff/backlog.md` with phase tags.
3. Decide the typescript-eslint strict-tier rules on the merits, then rerun `/codacy-skills:configure-codacy` and import with approval.
4. Start Phase 2 with `/agent-engineering:deliver-change` and `/code-modernization:modernize-transform`, first the per-case disposition (7 CFR 275.12(g)(1), 275.13(e)(1)).
5. Add a portal component test runner (for example Vitest with Testing Library) for useApi, usePages, the menu and sign-in.

## 12. Open questions ⚠️

- Merge PRs #82, #80, #76, #75? Approve Phases 2 to 7?
- typescript-eslint strict tier (no-unnecessary-condition 1,033; strict-boolean-expressions 916; no-unsafe-type-assertion 534): adopt, adopt some, or not.
- Codacy: import the tuned config to Cloud; keep or disable Semgrep package-dependencies-check (conflicts with caret ranges plus lockfiles).
- PR #75: someone must click "Reanalyze" in Codacy for commit eb71cbe (API reanalyze returned 404).
- JAWN FNS XML export for corrective action plans: keep out (no FNA format) or keep?
- Names: S5, S6, S8, S10; audit action for `scan_unavailable`; a `fiscal_year` column on `corrective_actions`.
- `qc.liability.amount_cents` rounding (7 CFR 275.23(d)(2)); Semgrep rules license or CodeQL.
- D13 browser versions per State; who runs the D3/D11 signed-in walks.
- 3 field tests (2 States' re-review points; FCA lawyer; one State's vendor rules).
- From #5 still open: requirements.txt name; GitHub Checks for CircleCI; 275.16(b) record fields; Maryland TANF limit; MEQC scope; production database host; VITA software (Pub 1084); New York v. Rollins 120-day point.

## 13. Re-attach checklist

- [ ] handoff-qc-platform-jawn-9.md: this file (also in the repo at `.handoff/handoff-qc-platform-jawn-9.md` on PR #82's branch).
- [ ] handoff-package-qc-platform-jawn-7.md: Parts 2 to 26 (grand strategy, surveys, audits, harvest maps) still hold.
- [ ] phase2-batch-a.md: still missing; it was only in an old session's scratchpad (session_01BtWjvXaTp7PQEPZpZMwKAZ).

---

<sub>Audit: 13/13 sections · 29 rules · 63 corrections · 150+ data points · secrets removed: yes (Codacy API token) · generated by active-memory</sub>
