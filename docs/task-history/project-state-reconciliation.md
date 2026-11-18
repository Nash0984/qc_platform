# Project state reconciliation

Observed on 2026-11-18 during Task #62. This is a tracking and Git cleanup,
not an application release, fresh browser certification, or policy inventory.
Use the existing corpus as the source of rules; do not start another register.

## Git and plan findings

- Starting workspace `main`, live GitHub `main`, local `origin/main`, and
  `gitsafe-backup/main`: `d5d78bd198763e09f001172fdad436f42655967c`.
  The starting worktree was clean, with zero ahead/behind.
- GitHub already had only `main`. The local and remote-tracking
  `fix/verification-formatting` refs were obsolete; their commit `d0dbe62`
  is an ancestor of main. No GitHub branch deletion or push was necessary.
- Local `replit-agent` at `2ecebbbf07b2c7533c3b3f42151b8713c470adb9`
  had 100 commits not reachable from main. Both tips had tree
  `95c733bfaf8a953e42bbdea74dd0233f38fcce01`. The owner authorized deleting
  the remaining branch refs after this history-only consequence was explained.
  Deleting its name does not change application files; no Git objects were
  manually removed and no history was reset.
- Replit's backup remote is platform-managed and was left intact. See
  [Replit Git recovery guidance](https://docs.replit.com/features/version-control/disaster-recovery).
- The task service initially contained 19 merged, 42 archived, and this one
  active task. Board counts are not expected to match task-service counts.
- The three local plans were matched to Tasks #60 (archived), #53 (merged),
  and #62 (this execution). Historical plans received explicit status banners;
  their original scope was not rewritten as current capability evidence.
- This task changes project guidance, so its saved documentation commit will
  intentionally advance local main beyond the starting GitHub commit. The
  accepted prohibition on pushing is retained. Do not claim that a newly saved
  local commit is on GitHub until the live remote confirms it.

## Activity item decisions

Each row corresponds to an existing activity item ID. Historical test statements
remain historical; file presence alone does not prove a successful current run.
Review requests point to available code, reports, or the application rather than
claiming missing attachments exist.

| ID  | Item                             | Reconciliation                                                                                                                                                           |
| --- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 61  | Passkey access                   | Closed: owner reported that it works. Retain the prior test statement as history.                                                                                        |
| 57  | Hook and CI                      | Retain review with corrected evidence: Tasks #53–55 merged; obsolete 83-file blocker removed. Current remote CI result not re-certified.                                 |
| 54  | Startup repair                   | Retain app review. Existing workflow is running; no restart required for this task.                                                                                      |
| 53  | Every-role browser coverage      | Retain review; browser suite exists but exhaustive action coverage remains unproved.                                                                                     |
| 51  | Role site map                    | Retain review using `docs/SITE_MAP.md` and `.json`; counts are historical, not rerun.                                                                                    |
| 50  | Clerk owner recovery             | Superseded by consolidated owner-access review, ID 19; do not repeat sign-in recovery.                                                                                   |
| 38  | Source asset inspection          | Retain review of the existing Rules inventory interface.                                                                                                                 |
| 35  | Full source details              | Superseded by the same source-details review, ID 38.                                                                                                                     |
| 19  | Owner and page access            | Retain permission/workspace review, not a repeated account-creation instruction.                                                                                         |
| 18  | Reviewer improvements            | Retain app review; `test/reviewer_tasks_ui.browser.ts` is existing coverage, not a new test result.                                                                      |
| 6   | Unified manual                   | Retain unified manual/chat review.                                                                                                                                       |
| 3   | First owner account              | Superseded by ID 19; do not recreate the account or repeat bootstrap instructions.                                                                                       |
| 8   | Competitive assessment           | Retain existing report review; historical assessment is not fresh certification.                                                                                         |
| 10  | BGL normalization                | Retain owner review of bounded implemented normalization, not active development or nationwide analytics completion.                                                     |
| 11  | Analytics scope                  | Closed planning milestone: white-label direction and SNAP-first-among-equals scope were recorded.                                                                        |
| 12  | Benefit/tax ML integration       | Retain scope decision; cross-product integration is not being executed by this task.                                                                                     |
| 14  | Manual design integration        | Superseded by ID 6; no duplicate manual review or claim of active design work.                                                                                           |
| 16  | Scanner/security                 | Retain review with corrected state: live startup log shows ClamAV 1.4.6, TLS smoke checks and 10 passing scanner tests. Historical security findings are not re-scanned. |
| 20  | Model approval locking           | Retain bounded model-approval review; do not generalize this historical claim to every workflow.                                                                         |
| 23  | Reviewer routes                  | Keep completed historical milestone.                                                                                                                                     |
| 24  | QC/sibling boundaries            | Close Git-state investigation; local/GitHub source match verified at baseline. No sibling code was integrated.                                                           |
| 25  | Repository tree inspection       | Keep bounded historical milestone, not a full-content inspection certification.                                                                                          |
| 26  | Nationwide coverage              | Retain explicit unfinished-frontier decision; `task-closeout.json` says full inspection and unique-rule counting are unfinished.                                         |
| 27  | Sibling inventory                | Keep historical bounded 581-record subset; not a corpus ceiling.                                                                                                         |
| 28  | Expanded inventory               | Keep historical source-layer accounting milestone.                                                                                                                       |
| 29  | Source integrations              | Close integration-review checkpoint; use recorded decisions, do not imply all sources were read.                                                                         |
| 30  | Existing coverage centralization | Keep historical plan milestone.                                                                                                                                          |
| 31  | Tax/benefit scope                | Keep historical plan milestone covering the entire US safety net and tax filing.                                                                                         |
| 32  | Inventory application            | Retain implemented-interface review, separate from full national coverage.                                                                                               |
| 34  | Jurisdiction counts              | Superseded by ID 32; old 3,122-occurrence chart is a historical subset, not current whole-corpus total.                                                                  |
| 36  | Shared glossary                  | Retain glossary/download review via Rules.                                                                                                                               |
| 39  | Integration availability         | Keep bounded historical access finding, not a guarantee every connector still works.                                                                                     |
| 55  | Rules-engine LLM                 | Retain manual/chat case-evidence review; remove stale pre-commit-check wording.                                                                                          |
| 56  | Accept Task #53                  | Superseded by ID 57 because Task #53 is already merged.                                                                                                                  |
| 62  | Navigation                       | Retain app review; no fresh accessibility/browser run claimed.                                                                                                           |
| 66  | Repository catalog               | Retain unfinished catalog decision; saved checkpoint explicitly separates trees from full-content inspection.                                                            |
| 67  | Main alignment                   | Close branch cleanup once obsolete local refs are removed; preserve backup.                                                                                              |
| 71  | Improvement priorities           | Keep completed bounded analysis milestone.                                                                                                                               |
| 72  | Product direction                | Keep completed conversation-reconciliation milestone.                                                                                                                    |
| 73  | Plan/board roles                 | Close reconciliation after current evidence, branch cleanup, and board update are verified.                                                                              |

## Evidence and verification boundaries

- Existing scanner workflow log observed this session: clean content accepted,
  EICAR rejected, ten tests passed, application listening and database self-checks
  OK. This is current workflow evidence, not a new full test-suite run.
- Source implementation checked: `portal/components/app/shell.tsx`,
  `portal/pages/manual.tsx`, `server/domain/policy_chat/service.ts`,
  `server/rules/inventory.ts`, `server/domain/bgl_rule_normalization.ts`,
  and scanner startup wiring.
- Source-frontier authority: `research/rules-inventory/task-closeout.json`,
  `research/rules-inventory/portable-corpus-index.json`, and
  `research/rules-inventory/repository-census/checkpoint.json`. The last is a
  continuation checkpoint, not a replacement register or inspection proof.
- Existing browser evidence: `docs/browser-evidence/results.json` and role tests
  under `test/`; no signed-in UI was re-tested for this non-runtime cleanup.
- Documentation-only review: no application/auth/data/dependency changes, no
  credential literals added, and no deployment or production-readiness claim.
  Application-wide security, license, browser, and production checks are outside
  this task; they are not silently reported as passed.
