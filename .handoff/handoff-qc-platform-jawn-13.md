<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# active-memory handoff: QC Platform JAWN

**Handoff #13** · 2026-11-04 · Lineage: #1 (2026-10-29): full-chat context, cloned 6 repos, 5 QC code reviews, connector map; #2 (2026-10-29): engineering assessment, database decision, three-product split, target architecture; #3 (2026-10-30): 5-phase plan, skill scan, jawnarch survey, 60 artifacts, CLAUDE.md commands (PR #74); #4 (2026-10-30): Replit survey, ASSESSMENT.md, BUSINESS_RULES.md, harvest map, security scan, pilot, upgrade started; #5 (2026-10-30): 4 policy answers, infra audit, modernize-status/preflight, PR #76; #6 (2026-10-30 to 31): best-practice audit, PR #77 security fixes, Node 26 delta catalog, Z3 decision; #7 (2026-10-31): Z3 engine built (PR #78), Node 26 uplift finished on PR #77, gts rules plus typescript-eslint presets on ESLint 10, skill-doctor checkup, skill-discovery inventory; #8 (2026-10-31 to 11-01): setup-project workflow guide (PR #79), S4/S9/S11 built, modernization brief approved, Phase 0 merges, Phase 1 pilot built (PR #80), backlog tagged by phase, Phase 7 added, one source of truth named, Notion synced; #9 (2026-11-01): status check, North Star answer (none approved), assessment refreshed and merged (PR #81), main merged into PRs #80, #76, #75 with conflicts fixed, Codacy issues on #80 and #75 fixed, Codacy root cause found (configure-codacy run locally, not imported), React hooks and jsx-a11y lint added (PR #82), CircleCI config validated; #10 (2026-11-01): merged PRs #80, #82, #76, #83 on main (8312f63), recorded Phases 2 to 7 approval in the brief, renamed code_style_guide.js to eslint.config.js, cut CircleCI cost, owner stopped relying on CircleCI (session `npm run verify` now gates merges), Codacy root cause found (Cloud ESLint 8 stale results), Codacy tuning prepared but not imported.; #11 (2026-11-01): merged PR #75 (f2a9264); PR #84 removes .circleci/config.yml and moves osv-scanner and diff-cover into `npm run verify` (verify bug fixed in 056e526); owner stopped the CircleCI project; handoff gained a new-container setup list; #12 (2026-11-01 to 02): portfolio sweep of 4 repos (artifact), modernize-status, tech-debt list, modernize-harden scan (25 findings, SECURITY_FINDINGS.md), Claude Security scan of server/ (23 findings, verified), PR #84 merged after c8 --merge-async memory fix (6bbff0f), PR #85 merged (c8b8383), PR #86 opened applying SEC-101 part (a) with a test, code word on.; #13 (2026-11-02 to 04): Phase 2 unit 1 per-case disposition merged (PR #88, feb0320); Claude Security F1 to F3 fixed after 4 independent review rounds (PR #89, f2b7260); market comparison and a 6-slice gap plan drafted (5 owner decisions pending).

## 0. Instructions for Claude (read first)

You are continuing work from a previous chat. That chat is gone; this file is the complete context and the source of truth.

1. Read this whole file before replying.
2. Follow sections 3 (Style), 4 (Hard rules) and 5 (Corrections) in every reply, for the rest of this chat. They override your defaults.
3. Use the values in section 8 exactly. Never round, re-estimate, or "correct" them.
4. Do not suggest anything listed in section 7 (Changed / rejected) again unless the user brings it up.
5. Code word: Start every reply with exactly "Yes Boss!"
6. Your first reply: at most 5 lines covering the goal, the current state, and the next step (section 11). Mention any files from section 13 that were not attached. Ask the questions in section 12 if there are any. End with "Ready to continue with `<next step>`?" Then wait for the user's go.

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
- **Avoid:** narrating steps, repeated status updates while jobs run, comparing artifacts, guessing from names, sprawling scope, long waits with no output, telling him to sign in to connectors he is already signed in to, trusting anything in jawnarch, the platform's governance or an earlier handoff just because it exists, relying on CircleCI, marking tool findings as ignored or false positive to get a check green, hard coding anything, claiming he decided or rejected something without his own words on record.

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
30. "Don't ignore" (owner, 2026-11-01): never mark Codacy (or any tool) issues as ignored or false positive to clear a check; find and fix the cause.
31. "We know circle CI is not going to pass and you're not to rely on it anymore" (owner, 2026-11-01): merges are gated by a session `npm run verify` posted on the PR; `.circleci/config.yml` is to be removed.
32. "You are correcting all of these issues as you come across them both now and in the past I'm using only industry standard. Best practice coherent and cohesive senior software engineer approved methods" (owner, 2026-11-02): fix every finding met in a PR (Codacy complexity, duplication, review findings), and work the older backlog down too.
33. "merge #88 when Codacy is green as long as it's the senior software engineer approved thing to do for our specific application" (owner, 2026-11-02): a merge needs a green verify on the head, Codacy green, no open review threads, and an engineering judgment that merging is right.

## 5. Corrections log

| #   | Claude did                                                                         | The user wanted                                                                                                                                |
| --- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Long, wordy replies                                                                | Short, concise, few words                                                                                                                      |
| 2   | Compared artifacts against each other                                              | Read the actual repository code only                                                                                                           |
| 3   | Skipped jawn_iee's QC                                                              | Read jawn_iee, "the mother of all" functionality                                                                                               |
| 4   | Counted only the quality-control folder                                            | Measure QC across every file                                                                                                                   |
| 5   | Talked about hosting options                                                       | Look at the code in both GitHub and Replit                                                                                                     |
| 6   | Used only a few connectors                                                         | Use all ~95 enabled connectors                                                                                                                 |
| 7   | Offered resources for him to pick                                                  | Pick only what a senior engineer would use                                                                                                     |
| 8   | Wrote "Dave came up"                                                               | "Dave" was a reminder to research the CfA/Anthropic SNAP Navigator                                                                             |
| 9   | Framed work around Code for America                                                | Work is about developing the QC platform                                                                                                       |
| 10  | Assumed JAWN incomplete                                                            | Stop assuming JAWN is not complete                                                                                                             |
| 11  | Tried to install scc and lizard unasked                                            | Pick tools yourself; he later let Claude decide                                                                                                |
| 12  | Searched only Canva for design work                                                | Look in every place: Figma, Miro, artifacts, Drive, design store                                                                               |
| 13  | Recommended Sourcegraph                                                            | Not usable; full clones with git grep, or GitHub code search                                                                                   |
| 14  | Dismissed MongoDB because nothing uses it today                                    | Weigh both properly for nationwide use                                                                                                         |
| 15  | Reviewed only the database                                                         | Do a full assessment of everything                                                                                                             |
| 16  | Kept expanding scope without output                                                | Step back, see the whole picture, produce one thing                                                                                            |
| 17  | Framed qc_platform as "first to finish"                                            | Most functionality is likely in Replit; the job is getting it out                                                                              |
| 18  | Said Replit has about 10,000 files                                                 | 4,837 files on GitHub; refresh facts before stating them                                                                                       |
| 19  | Let lizard runs hang with no output                                                | Stop stuck jobs                                                                                                                                |
| 20  | Called the tax-app review only "tax"                                               | Pull in the full IEE including tax filing functionality                                                                                        |
| 21  | Planned to harvest rules again                                                     | Rule harvesting was largely done already; reuse past work                                                                                      |
| 22  | Treated old-code defects as a fix list                                             | Greenfield: defects become requirements only where they describe what the target must do                                                       |
| 23  | Used the word "tenant" in docs                                                     | Never, anywhere                                                                                                                                |
| 24  | Asked "USWDS blue or JAWN mint"                                                    | Dozens of design systems exist to choose from or combine                                                                                       |
| 25  | Said FNA is not a USDA agency name                                                 | FNA is the 2026 name (Federal Register)                                                                                                        |
| 26  | Planned on Graham pushing Replit code                                              | Read Replit through its connector                                                                                                              |
| 27  | Plan built qc_platform only                                                        | Assess the full scope of all JAWN products and artifacts first                                                                                 |
| 28  | Plan lacked strategic grounding                                                    | Ground every phase in law, deadlines and published standards                                                                                   |
| 29  | Frontend source not named                                                          | "JAWN portal is needed for frontend" (jawn-benefits-portal)                                                                                    |
| 30  | Phase 1 surveyed only jawnarch/artifacts                                           | Also the 725 files outside artifacts/                                                                                                          |
| 31  | Inventoried artifacts but not Claude Design                                        | Access Claude Design artifacts and design systems                                                                                              |
| 32  | Handoff carried strategy only as a summary                                         | Include the grand strategy in the package                                                                                                      |
| 33  | Proposed one national error-rate baseline                                          | Per-agency, per-program settings read from the source                                                                                          |
| 34  | Proposed SNAP-only first release                                                   | All 12 programs in release 1                                                                                                                   |
| 35  | Gave Drive equal weight, Replit unsurveyed                                         | Main inventory is Replit and GitHub, not Drive                                                                                                 |
| 36  | Planned waits and pinned dev tools                                                 | Newest stable versions, caret ranges plus lockfiles                                                                                            |
| 37  | Topology map for engineers only                                                    | Every artifact useful to its real-world user                                                                                                   |
| 38  | Pilot hand-coded legal tests                                                       | Nothing about rules or parameters hard coded; the engine decides from rule records                                                             |
| 39  | Gave Notion updates equal weight with code                                         | Software first; Notion gets one sync at the end                                                                                                |
| 40  | Planned a duplicate set of rule ids                                                | Search first: qc.cap.*_trigger_pct records existed                                                                                             |
| 41  | Said the old container's files were lost                                           | Check the other session first                                                                                                                  |
| 42  | Said the proxy blocks plugin servers                                               | He opened the network; recheck hosts                                                                                                           |
| 43  | Checked the map only against its JSON                                              | Check against git, openapi.json, schema.sql and the compiler                                                                                   |
| 44  | Checked imports with a hand-written parse                                          | The compiler's own import list is the reference                                                                                                |
| 45  | Reported skill states without running skills                                       | Run the skills and report their output                                                                                                         |
| 46  | Told him to sign in to plugin connectors                                           | He is already signed in; do not say it again                                                                                                   |
| 47  | Said phase2-batch-b.md was not attached                                            | Check the upload list first                                                                                                                    |
| 48  | Reported the GitHub plugin server failure as a gap                                 | A plugin server is not needed when the main connector works                                                                                    |
| 49  | Proposed Node's built-in coverage floor alongside Codacy                           | In-repo diff-cover gate, no outside service                                                                                                    |
| 50  | Proposed AAL3 for findings, trusting jawnarch governance                           | AAL3 rejected after NIST 800-63-4 check; challenge everything                                                                                  |
| 51  | Called two engines from one rule source "standard practice"                        | A shared source gives little added assurance; say so plainly                                                                                   |
| 52  | Framed Z3 as a rule-set checker                                                    | Z3 decides each case                                                                                                                           |
| 53  | One throwaway local commit skipped the pre-commit hook                             | Never skip the hook, even for trials                                                                                                           |
| 54  | Recommended ESLint 9.39.5 without checking support status                          | Check the vendor's version-support page first                                                                                                  |
| 55  | Answered "are we following GTS" with only the version question                     | Use the most up-to-date style guide: typescript-eslint's own presets                                                                           |
| 56  | Called gts "the Google style guide"                                                | gts is Google's tool; the written guide is google.github.io/styleguide/tsguide.html                                                            |
| 57  | Plan cited sources as "checked" before reading them                                | Read each primary source before citing it, with the date read                                                                                  |
| 58  | Let an auto-fix rewrite code without checking meaning                              | Typecheck every auto-fix; keep unsafe fixers off                                                                                               |
| 59  | Stopped after the Phase 1 entry check and pushed for a handoff instead of building | Build what he asks in this chat ("Are you actually building anything?"; then "build Phase 1 now in this chat")                                 |
| 60  | Typed the fiscal year end month, a citation and the agency name into Phase 1 code  | Nothing hard coded: read each value from its source (fixed in 5ae44c4)                                                                         |
| 61  | Told him he had rejected typescript-eslint strict and no-magic-numbers             | He did not reject them; those lines came from a past handoff. Review with fresh eyes, on the merits                                            |
| 62  | Said the repo ESLint config "passes clean"                                         | It passes only because eslint-suppressions.json hides 1,597 hits in 19 rules; say so                                                           |
| 63  | Tuned Codacy by dropping High ErrorProne ESLint rules as "owned by the repo"       | The repo config had no React, hooks or a11y rules; dropped rules hid real gaps                                                                 |
| 64  | Tried to mark 6 stale Codacy issues as false positives                             | "Don't ignore": fix the cause (Cloud ESLint 8 results stale since d632391)                                                                     |
| 65  | Kept waiting on and recommending CircleCI after its usage ran out                  | Do not rely on CircleCI; verify in the session and merge on that                                                                               |
| 66  | Switched branches in the main checkout while a background verify ran there         | Run long jobs in a separate git worktree so other work cannot change their files                                                               |
| 67  | Swept only the 4 GitHub repos for the portfolio                                    | "There Are many other similar artifacts to consider": Replit, Hugging Face, claude.ai artifacts, archived repos                                |
| 68  | Ran a 2 h 25 min scan with only one-line progress notes                            | "Status check / It's a long time": give a real status table with numbers when a run goes long                                                  |
| 69  | Committed SEC-101 as an unapplied patch with no test                               | Codacy AI review (red circle, HIGH) on #85: apply security fixes to the code with a regression test                                            |
| 70  | Recalled the FNS-380-1 item 7 code order from memory (wrong)                       | Read the stored source first: `fns-380-1-with-instructions.txt:282-287` (1 Complete, 2 Not subject to review, 3 Incomplete, 4 Case deselected) |
| 71  | Waved through Codacy's duplication count as "not blocking"                         | Check duplication with jscpd and fix production clones (rule 32)                                                                               |
| 72  | Called a security fix done on the fixer's own word                                 | Run an independent security review on every security PR, round after round, until it finds nothing material                                    |
| 73  | Reported a verify that the container restart had killed                            | A verify counts only with its log; rerun after any restart                                                                                     |

## 6. Decisions

| Decision                                                                                                                                                                        | Why                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Three products: full JAWN platform, qc_platform (standalone QC), tax filing app (jawn-vita-efile-diy)                                                                           | User's call                                                        |
| qc_platform holds every QC piece from every repo; release 1 covers 12 programs                                                                                                  | User's call                                                        |
| Postgres on each agency's FedRAMP host; Supabase dev only                                                                                                                       | Architect review                                                   |
| Agency name FNA in screens and letters                                                                                                                                          | User's call                                                        |
| Brief Phases 0 to 7 approved; Phases 2 to 7 recorded in the brief status line (f61b59d, on main)                                                                                | Owner, 2026-11-01 pop-up                                           |
| Merge order #80, #82, #76, #75; one green verify per PR; merge main into a PR only on a GitHub-reported conflict                                                                | Owner, 2026-11-01                                                  |
| `code_style_guide.js` renamed to `eslint.config.js` (ESLint's default name; Codacy finds configs only by it)                                                                    | Owner, 2026-11-01; merged in #83                                   |
| CircleCI no longer relied on; session `npm run verify` gates merges; remove `.circleci/config.yml`                                                                              | Owner, 2026-11-01; owner stopped the CircleCI project the same day |
| Coverage stays in-repo (diff-cover); no Codacy coverage upload                                                                                                                  | Owner, 2026-11-01                                                  |
| Codacy Cloud: tune and import (ESLint 9 Configuration File mode on eslint.config.js, Ruff on ruff.toml, drop ESLint 8, Prospector, PMD 6, TSQLLint, wrong-stack Opengrep packs) | Owner said "Yes, tune and import", 2026-11-01; not yet imported    |
| License exceptions by name: axe-core (MPL-2.0), caniuse-lite (CC-BY-4.0), electron-to-chromium 1.5.472 (ISC override)                                                           | Owner asked for the professional answer; on main                   |
| React hooks 7.1.1 and jsx-a11y-x 0.2.0 lint for portal/**/*.tsx                                                                                                                 | Owner asked; on main (#82)                                         |
| S1, S2, S3, S4, S6, S7, S9, S11 decisions as in handoff #9 (S2, S3, S4, S7, S9, S11 built)                                                                                      | See handoff #9 section 6                                           |
| S5 SIEM main control, S8 KMS envelope encryption, S10 SAST plus SBOM                                                                                                            | Decided, not built; names needed                                   |
| Extra check list: 7 legal controls; back-test internal only; neutral 7 CFR 275 review, never suggest changing a QC finding                                                      | Owner's calls                                                      |
| gts 7.0.0 rules plus typescript-eslint recommended-type-checked and stylistic-type-checked; eslint-suppressions.json only shrinks                                               | Recorded 2026-10-31; strict tier open (rule 29)                    |
| Security stage before transform: `/code-modernization:modernize-harden` (uplift-migrate had no units left)                                                                      | Owner, 2026-11-01 pop-up ("Harden first")                          |
| Claude Security scan scoped to `server/` (205 files) at medium effort                                                                                                           | Owner, 2026-11-01 pop-up                                           |
| File names `analysis/qc_platform/SECURITY_FINDINGS.md` and `analysis/qc_platform/security_remediation.patch` approved                                                           | Owner, 2026-11-02 pop-up                                           |
| Session may push the c8 fix to PR #84's branch `ccr-aa20d4f1-pw8sbv`                                                                                                            | Owner, 2026-11-02 pop-up                                           |
| Harden finding ids start at SEC-101 (backlog already uses SEC-001 to SEC-012)                                                                                                   | Avoid two meanings for one id                                      |
| Coverage merges with c8 `--merge-async` (in `test:coverage`, on main)                                                                                                           | c8 12.0.0 ran out of Node's 2,144 MiB heap on 1.6 GB of coverage   |
| Column `disposition` on `cases` (FNS-380-1 item 7 codes 1 to 4, active cases only)                                                                                              | Owner, 2026-11-02 pop-up; merged in PR #88                         |
| Not-complete share base = code 3 / (codes 1 + 3), per 275.16(b)(4) and 275.12(g)(2)                                                                                             | Agent's reading; owner SME confirmation pending                    |
| Admin can stop the break-glass account at once (`BreakGlassService.stop`, reason required); enable and role changes only through the two-approver flow                          | Fail-safe access removal (NIST 800-53 AC-2); merged in PR #89      |
| Function limits: cyclomatic complexity 10 or less, 50 lines or less, tests included (Codacy runs lizard with these limits)                                                      | Codacy flags each new crossing                                     |
| Merge PR #89                                                                                                                                                                    | Owner, 2026-11-04 pop-up ("Merge PR #89 first and then decide")    |

## 7. Changed / rejected

- CircleCI as the merge gate → session `npm run verify` (CircleCI usage ran out 2026-11-01 18:31 UTC; owner: do not rely on it).
- Marking stale Codacy issues as false positives → fix the cause (owner: "Don't ignore").
- `code_style_guide.js` → `eslint.config.js`.
- Merging main into every PR before merge → only on a GitHub-reported conflict (credit waste).
- Codacy coverage upload → in-repo diff-cover only.
- "Owner rejected typescript-eslint strict-type-checked" → not an owner decision; open question.
- Peer-dependency override for eslint-plugin-jsx-a11y → fork jsx-a11y-x (hard rule 19).
- Earlier items from handoff #9 section 7 still hold (AAL3 rejected, @fastify/csrf-protection rejected, CEL not now, Z3 decides each case, no Dependabot, clamscan rejected, JAWN getRollingErrorRate rejected, FNS XML export raised to Graham, modernize-transform not reimagine, Neon and MongoDB not chosen, Sourcegraph rejected, scheduled check-ins rejected).
- `/code-modernization:modernize-uplift-migrate` with the reimagine command as its argument → not run; no units left, all 3 build on Node 26 (UPLIFT_NOTES.md).
- `/claude-security:scan` with `/guide:migrate-to-claude` as args → not run; the scan needs the `/claude-security` menu.
- SEC-101 as a patch file only → applied in code with a test (PR #86).
- og2 and ogqc1 (archived) in the portfolio → refused by the session's permission check; needs the owner to allow add_repo.
- `/code-modernization:modernize-uplift` with "try these out" as its arguments → not run; the owner chose "Neither" (2026-11-04).
- Codacy duplication waved through → jscpd check and fix (rule 32).
- Refusing every admin change to the break-glass account → admin stop allowed, with reason and audit (the review found blocking the stop unsafe).

## 8. Data & facts (exact)

| Item                         | Value (2026-11-04)                                                                                         |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------- |
| qc_platform main             | f2b7260 (PR #89 merged); before: feb0320 (#88), c854408 (#87), 425ef4e (#86), c8b8383 (#85), 6bbff0f (#84) |
| Open PRs                     | none                                                                                                       |
| PR #88 verify at 6822955     | 1,351 tests, 1,347 pass, 0 fail, 3 skipped, 1 todo                                                         |
| PR #89 verify at a0d0299     | 1,367 tests, 1,363 pass, 0 fail, 3 skipped, 1 todo; Codacy 0 issues, complexity -42, duplication -7        |
| ESLint suppressions          | 1,587 (was 1,597), only shrinks                                                                            |
| lizard, files changed by #89 | 34 functions over the limits (was 43), none touched                                                        |

- FNS-380-1 item 7 codes: 1 Complete, 2 Not subject to review, 3 Incomplete, 4 Case deselected (`settings/sources/fns-380-1-with-instructions.txt:282-287`). For codes 2 to 4, item 9 is entered and items 8 and 10 are not (lines 289-290).
- FNS-245 negative-case disposition codes: not in any stored source; negative not-complete counts are still typed in.
- Security findings: harden SEC-101 to SEC-125 (SEC-101 part a fixed); Claude Security F1 to F23 (F1, F2, F3 fixed in #89; 6 Medium left: F4 to F9). F4 and F6 match SEC-106 (manual regex ReDoS), F5 matches SEC-104 (consent revoke).
- Market comparison (2026-11-04): Gainwell HMS SNAP Integrity (page 2025-12-11: predictive analytics, data matching, AI in case workflows); Nevada SAS platform (Route Fifty 2026-06-30: live April 2026, monthly risk ranking, income databases, rent vs ZIP average, many addresses or phones flagged, about $330,000 saved over 3,000 case reviews); Delaware RFP HSS25050 (QC workflow automation; Delaware has no QC case system today).
- Delaware requirements in `docs/TEST_MAP.md`: 25 covered, 3 partly (DE-7.2, DE-7.5, DE-8.1), 1 not built (DE-6.9 masking, removed at the owner's request in commit `e231f43`).
- NAC (7 CFR 272.18): interim final rule 2022-10-03; States must comply by 2027-10-04; FNS has commitments from all State agencies to implement by end of 2026. `settings/sources/ecfr-7cfr-272.txt` does not hold the text of 272.8, 272.13, 272.14 or 272.18.
- HUD Small Area FMR FY2026 by ZIP: huduser.gov/portal/datasets/fmr/smallarea/index.html#year2026 (official page not yet read).
- Codacy API token: [secret removed: re-enter it]. Not in this container; add `CODACY_API_TOKEN` in the environment settings.
- Earlier facts in handoff #12 section 8 still hold where not replaced.

## 9. People, terms & names

- **People:** Graham O'Neill (owner); Eric Giannella (Georgetown Better Government Lab, partner source).
- **Terms:** IEE = integrated eligibility system; "Extra check list" = error prediction worklist; FNA = Food and Nutrition Administration; PER = payment error rate; gts = Google's TypeScript style tool.
- **Names in use:** eslint.config.js; eslint-suppressions.json; osv-scanner.toml; .circleci/config.yml (removed in #84); skip-tests-for-notes-only; analysis/qc_platform/{ASSESSMENT.md, ARCHITECTURE.mmd, MODERNIZATION_BRIEF.md, SECURITY_FINDINGS.md, security_remediation.patch, SECRETS.local.md (gitignored)}; `CLAUDE-SECURITY-<timestamp>/` (Claude Security reports, gitignored); SEC-101 to SEC-125 (harden ids); F1 to F23 (Claude Security ids); .handoff/backlog.md; portal/lib/hooks.tsx useApi.

## 10. Work state

| Item                                 | Status                                                                | Location                                                                              | Notes                                                           |
| ------------------------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Phase 2 unit 1, per-case disposition | merged                                                                | PR #88, main                                                                          | negative cases wait on FNS-245 codes; share base needs SME call |
| Claude Security F1 to F3             | merged                                                                | PR #89, main                                                                          | 4 review rounds; backlog items listed in the PR                 |
| Market gap plan (6 slices)           | draft, pending 5 decisions                                            | this file, section 12                                                                 | to be added to `MODERNIZATION_BRIEF.md` in a PR after answers   |
| Claude Security F4 to F9 (Medium)    | not started                                                           | `.handoff/backlog.md`                                                                 | same delivery and review loop as #89                            |
| Session start hook                   | in PR #90; verify passed at 62a9cf4 (1,367 tests, 1,363 pass, 0 fail) | `.claude/hooks/session-start.sh`, `.claude/settings.json` (names approved 2026-11-04) | 3 fixes offered, answer pending                                 |
| `/handoff:save` note                 | written, gitignored                                                   | `.claude/handoff/active.md` (folder approved 2026-11-04; retention 10)                | lives only in this container; this file is the durable handoff  |
| Portfolio page                       | published, 4 repos                                                    | <https://claude.ai/artifact/DCDyVD2hFwXJ6o5Teq46Nt>                                   | Replit, Hugging Face and artifact sweep still to do             |

Gap plan slices (from the plan-change draft, 2026-11-04):

1. Phase 3: monthly risk ranking by expected error dollars (extend `pre_approval.ts` and Second Look); back-test FY2022 train, FY2023 test.
2. Phase 3: shelter cost against HUD Small Area FMR, as an advisory flag that never becomes a finding.
3. Phase 3: many addresses or phones on one case, using `address_hash`.
4. Phases 3 to 4: agency-supplied match results for IEVS and NDNH (272.8), prisoner (272.13), death (272.14) and NAC (272.18), reusing the 3 loaders in `wage_data.ts`; store the 4 CFR sections first.
5. Phase 4: DE-6.9 masking, DE-7.2, DE-7.5, DE-8.1.
6. Phase 7: pilot results with one agency (dollars corrected, error rate change, flag precision).

### Session start skills

Run these at the start of every session, in this order, before new work. None was run in the chat that wrote this handoff unless marked.

| Order | Skill                                                       | Why                                                                                                |
| ----- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 1     | `agent-recovery:agent-resume-check`                         | Checks this handoff against the repo, PRs and branches (rule 2: code is the only source of truth)  |
| 2     | `code-modernization:modernize-status`                       | Phase and artifact state read from the repo; run in the chat that wrote this handoff on 2026-11-01 |
| 3     | `agent-engineering:setup-project` (refresh mode)            | Confirms `docs/agent_engineering.md` still matches the repo before any delivery skill relies on it |
| 4     | `skill-doctor:skill-doctor` and `skill-discovery:inventory` | Finds broken, new or unused skills and connectors (rule 26)                                        |
| 5     | `setup-audit:setup-audit`                                   | Checks hooks, settings and permissions, including the new session start hook                       |

Use these for each PR, where the last chat did the same steps by hand or with ad hoc agents:

| Step       | Skill                                            | Replaces                                                              |
| ---------- | ------------------------------------------------ | --------------------------------------------------------------------- |
| Verify     | `agent-engineering:verify-change`                | Hand-run `npm run verify` in a worktree and a hand-written PR comment |
| Review     | `agent-engineering:review-pr` or `review-change` | Ad hoc security-auditor review rounds                                 |
| Findings   | `agent-engineering:remediate-findings`           | Hand fixes of Codacy and review findings                              |
| Publish    | `agent-engineering:publish-change`               | Hand-made draft PRs and PR bodies                                     |
| Full build | `agent-engineering:deliver-change`               | General-purpose build agents; `plan-change` was run on 2026-11-04     |

### New Claude Code container setup

Same as handoff #12 section 10, steps 1 to 7. Container restarts happened 3 times in this chat; after one, rerun any verify that was running.

## 11. Next steps

1. **Next action:** ask Graham whether PR #90 (this handoff plus the session start hook) merges as it is or after 3 hook fixes: pnpm through Corepack with `packageManager` in `portal/package.json`, pinned Python tools in `requirements-dev.txt` (name needs his approval), and README "Run it" pointing to the hook. A change needs a new full verify on the PR before merge.
2. Ask the 5 gap-plan decisions in section 12 with the pop-up, then add the 6 slices to `MODERNIZATION_BRIEF.md` in a PR.
3. Fix Claude Security F4 to F9 with the same loop as PR #89.
4. Phase 2 next unit: sampling plan rules SAM-12 to 16, after SME confirmation of each Low rule.

## 12. Open questions ⚠️

- Masking outside production (DE-6.9) was removed at your request (commit `e231f43`). Bring it back?
- The multiple-address or phone signal: flag possible fraud, or only route the case to QC review?
- Names for each new source file, table and setting the gap plan needs (one at a time).
- Data-sharing agreements: each agency's NDNH (through OCSE) and other match agreements.
- NAC is an interim rule: build to the interim text now?
- Does code 4 (case deselected) also leave the not-complete share base?
- Can Graham get the FNS-245 disposition codes for negative cases?
- Test setup: keep each test self-contained (DAMP), or move repeated setup into shared helpers?
- SEC-101 part (b) step-up gate name (HG-14 is the obvious id).
- Earlier open questions in handoff #12 section 12 still stand.

## 13. Re-attach checklist

- [ ] handoff-qc-platform-jawn-13.md: this file (in `.handoff/` once committed).
- [ ] handoff-qc-platform-jawn-12.md: previous handoff, on main in `.handoff/`.
- [ ] handoff-package-qc-platform-jawn-7.md: Parts 2 to 26 still hold.
- [ ] phase2-batch-a.md: still missing.

---

Audit: 13/13 sections · 33 rules · 73 corrections · 230+ data points · secrets removed: yes (Codacy API token) · generated by active-memory
