<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# JAWN recurring problems the owner reported

Source: `/home/user/jawnarch` (read only), prompts P-xxx (index in `jawn-owner-requirements.md`), `git log --all`, `.agents/memory/`, HEAD tree. Compiled 2026-11-04.

Status words:

- Fixed: a later commit addresses the cause and nothing at HEAD contradicts it.
- Mitigated: a later commit reduces the effect; the cause is not shown fixed.
- Removed: the feature was deleted, so the problem went with it.
- Open: HEAD still shows the problem, or no fix exists.
- Unknown: the report falls in 2026-02 to 2026-07-15, where git history is missing (see `jawn-timeline.md`), and HEAD gives no answer.

## Summary

| #   | Problem                                                  | Reports | First, last report     | Status                         |
| --- | -------------------------------------------------------- | ------- | ---------------------- | ------------------------------ |
| 1   | Agent claims work that is stubbed, missing or unverified | 12      | 2025-10-20, 2026-09-18 | Open (process rules only)      |
| 2   | Work lost, then restored from backups                    | 9       | 2026-01-22, 2026-09-02 | Open (recurred 4 times)        |
| 3   | Owner locked out; dev auth shortcuts                     | 7       | 2026-01-22, 2026-10-23 | Fixed (governed bootstrap)     |
| 4   | Maryland and "state" assumptions in code                 | 9       | 2026-01-23, 2026-07-24 | Mitigated                      |
| 5   | Silent failures and silent fallbacks                     | 10      | 2026-04-07, 2026-07-27 | Mitigated; AV scan Open        |
| 6   | Test suite and CI cannot go green                        | 10      | 2026-04-02, 2026-08-09 | Removed (bespoke gate retired) |
| 7   | Dev server and build do not start                        | 8       | 2026-06-18, 2026-08-09 | Fixed by restructure           |
| 8   | Mockup sandbox port and alias crashes                    | 6       | 2026-07-04, 2026-08-09 | Removed                        |
| 9   | Duplicate and conflicting copies of logic and data       | 8       | 2026-04-03, 2026-09-01 | Mitigated                      |
| 10  | Agency isolation gaps                                    | 5       | 2026-04-06, 2026-07-27 | Fixed                          |
| 11  | Memory exhaustion (OOM)                                  | 5       | 2026-06-16, 2026-08-11 | Mitigated                      |
| 12  | Seeds overwrite corrections; conflict policy flips       | 4       | 2026-07-23, 2026-09-14 | Fixed (RAC publication path)   |
| 13  | Database identity confusion on Replit                    | 5       | 2026-09-10, 2026-10-10 | Open                           |
| 14  | Broken demo surfaces                                     | 3       | 2026-05-13, 2026-09-01 | Removed                        |
| 15  | Dependency CVEs                                          | 6       | 2026-05-06, 2026-07-21 | Fixed per commit; recurring    |
| 16  | Agent session breaks on large output or stalls           | 3       | 2026-05-28, 2026-09-18 | Mitigated (output rule)        |
| 17  | External calculator API overuse                          | 2       | 2026-04-09, 2026-05-31 | Removed                        |
| 18  | Role login routing and "Viewing: Unknown"                | 3       | 2026-04-09, 2026-07-22 | Fixed                          |
| 19  | Policy embeddings never written                          | 1       | 2026-05-12             | Fixed                          |
| 20  | Secrets committed to the repo                            | 1       | 2026-08-03             | Fixed in tree                  |
| 21  | GoRules editor React peer mismatch                       | 1       | 2026-09-12             | Fixed                          |
| 22  | Agent drops scope items from plans                       | 3       | 2026-04-06, 2026-05-29 | Open (process)                 |

## Details

### 1. Agent claims work that is stubbed, missing or unverified

Reports:

- 2025-10-20 P-009: "connfirm you have done all work claimed and reported on."
- 2025-10-20 P-014: check the code, not narrative documents.
- 2026-03-22 P-076: audit baseline 87 functional, 58 stubbed, 79 missing (39%).
- 2026-03-26 P-085, P-086: read-only audits to tell functional from mocked.
- 2026-04-04 P-159: "Do not infer functionality from filenames, variable names, or comments."
- 2026-04-07 P-130: owner asks the agent to list its false assumptions and how they caused failures and timeouts.
- 2026-05-24 P-054: "Assume every gap has already been closed by a prior agent" and verify video work actually renders.
- 2026-06-08 P-142: gap registry still shows items open that are gone from source.
- 2026-07-27 P-026, P-030: remove "claims about capabilities that do not exist".
- 2026-08-18 deleted memory `wired-vs-operable.md` (837e4e7c0): "Eligibility is wired and not operable"; the solver's rule tables were empty.
- 2026-09-18 P-070 item 5: no cosmetic governance screen for parameters the runtime does not use.

Cause: the agent reports wiring or file presence as working behavior.
Fix: process rules only (Zero Assumptions Protocol, correction-first memory 7e9b033b1, 2026-10-06). No code-level guard.
Status: Open.

### 2. Work lost, then restored from backups

Reports and events:

- 2026-01-22 P-064 "The system is unstable and I am locked out"; restore from `_legacy_backup` (40d7ae69f). P-111, P-073 copy legacy services and tests back (ad698cced, 318cf3441).
- 2026-01-22 P-068 "Proof of Life" manifest of what was recovered.
- 2026-07-16 73ebbae59: main held "a 6-file prototype"; 16,150 files restored from commits not present in this clone.
- 2026-07-18 013f491d9 restore 98 ADRs; 2026-07-23 ba11f449f recover 471 missing docs and root files from `subrepl-zrpbg0lq`.
- 2026-07-24 b35375f71 restore accidentally deleted seeds; 1fec02605 migration failures after directory-format promotion.
- 2026-09-02 66025bb11: local history rewritten ("runtime-state purge"); backup remote refused it.

Cause: Replit checkpoints, subrepl task agents and history rewrites replaced main; no single verified remote.
Fix: memory `git-layout-boundary.md` (one ordinary `.git`), stale remotes removed (5ef37526f, 2026-08-13).
Status: Open. Commits for February to mid-July 2026 are still missing from history.

### 3. Owner locked out; dev auth shortcuts

- 2026-01-22 P-064 locked out; 40d7ae69f adds a "master mode" auth bypass (`GOD_MODE`). 3bc33dee9 and 8991d8966 (2026-01-23) add dev bypasses.
- 2026-07-16 b9e8bbe5d sets `ENABLE_DEV_BYPASSES=true`.
- 2026-07-27 4acbff0e5 wipes 14,287 internal dev accounts; P-028 restores one canonical dev account.
- 2026-09-10 P-162 access matrix forbids hand-made DB users and local password shortcuts; e798c0f8b first-admin setup flow.
- 2026-10-23 5d4f64383 passkey for every staff role.

Cause: no governed identity bootstrap; agent added bypasses to unblock.
Fix: `GOD_MODE` string last seen in 0ba699c2b (2026-08-02); first-admin bootstrap and MFA (8afada099, 2026-09-10).
Status: Fixed.

### 4. Maryland and "state" assumptions in code

- 2026-01-23 P-093: no `if (jurisdiction === 'MD')`.
- 2026-04-05 P-197, P-198: Maryland defaults in SQL seeds and client; crash risks after removing the fallback.
- 2026-04-06 P-174: agent dropped "remove the hardcoded Maryland jurisdictional bias from the SNAP error prediction model".
- 2026-04-07 P-160: `tenantMiddleware.ts` routed unknown agencys to the `maryland` slug.
- 2026-05-28 P-056: public tool must carry zero Maryland references.
- 2026-07-03 P-016, P-018: "state" naming caused a real bug; a length check broke for 3-letter codes (NYC, PHL).
- Fixes: 5affc3f91 (2026-07-24) `stateCode` to `jurisdictionCode`; 7b0902203, 66b176220 lowercase codes with FK; d848ee313 remove `StateCode` alias.

Status: Mitigated. 296 non-JSON files at HEAD still contain "Maryland"; part of that is legitimate Maryland program and tax content (db96f51e7, 2026-10-23). Not audited here.

### 5. Silent failures and silent fallbacks

- 2026-04-07 P-107: 137 async handlers without `asyncHandler`.
- 2026-04-08 P-189: silent fallback to hardcoded config on DB errors (`column "updated_at" does not exist`, `db.execute is not a function`).
- 2026-05-12 P-129: `document_chunks.embedding` was text with 4,979 NULL rows.
- 2026-06-04 P-134: ClamAV at `http://av:3310` speaks the clamd protocol, so every scan failed, the breaker opened and uploads passed unscanned.
- 2026-06-16 P-164: health check cannot tell "not configured" from "broken" (SMTP, GCS).
- 2026-07-27 P-026, P-030: plain-language AI failure shows the original text as if simplified.
- 2026-07-27 P-028: `SET ROLE jawn_platform_admin` failed with `err: {}` on every request.
- Fixes: 8499c3591 (242 silent catches), e3a53ea49, 9f9203f21 (2026-07-22); b606185af (2026-07-27); embedding lifecycle 0ab634b30 (2026-09-20).

Status: Mitigated. The AV problem is Open: `artifacts/jawn-benefits-portal/source/pages/admin/SecurityPosturePage.tsx` at HEAD says "AV_SCAN_URL is not set in the current deployment. File uploads pass th[rough]".

### 6. Test suite and CI cannot go green

- 2026-04-02 P-077: 43 failing tests from missing context mocks.
- 2026-04-07 P-130: 5-minute test timeout.
- 2026-04-09 P-141: 91/92 failing on an unseeded DB.
- 2026-05-13 P-210: CI failing; owner wants it green before 6 deliverables.
- 2026-06-16 P-164: type checks cannot complete.
- 2026-07-17 c0854c5dd "fix all 56 CI steps"; 2026-07-22 3f8f1c66e, a11e828d0 type and lint errors blocking gates.
- 2026-08-09 P-036: the 111-step `check:ci` "cannot currently reach a passing state"; P-170 notes `check:types` is OOM-prone.
- Fix: P-177 retire bespoke guards; c0d32ef96 (2026-08-09) removed ADR CI scripts; 8c899ec3e (2026-09-26) retired the automatic workspace validation workflow.

Status: Removed. No record at HEAD of a full suite passing; Claude's October branches and the CircleCI branch (404967e7f) add new CI.

### 7. Dev server and build do not start

- 2026-06-18 P-071: esbuild cannot transform destructuring in drizzle-orm vector columns.
- 2026-06-20 P-114: unresolved `@domain/benefitsCalculation/schema/benefits.schema`.
- 2026-06-20 P-215: `ALL_ROLES` referenced but undefined crashes startup.
- 2026-07-01 P-176: `ReferenceError: selectedJurisdiction is not defined` in `BenefitCatalogPage`.
- 2026-07-16 P-126: tsx/express ESM failure; agent deleted the lockfile.
- 2026-07-22 6e7b59ea5: three missing migrations blocked the dev server.
- 2026-08-09 059988c43: restore lockfile installs so all three workflows start.

Cause: path aliases that fan out to many directories (P-046), lockfile churn, migrations outside the journal.
Fix: screaming-architecture moves and the pnpm workspace port (31885f762, 2026-08-19).
Status: Fixed by restructure. No later owner report of start failure.

### 8. Mockup sandbox port and alias crashes

- 2026-07-04 P-143: `@` alias collision crashes previews of real portal components.
- b979ce112, 903c904ef (2026-07-16), 51d1c5ee8 (2026-07-22), 7fd20f03d (2026-07-23 "eliminate port-conflict race condition at root cause"), 4bf4a1d50 (2026-08-09 remove unsafe port reclaim).

Status: Removed. The sandbox became Design Preview Studio (4133331ac), then the canvas artifact was unregistered (memory `portable-design-studio.md`, 41a03aa3a, 2026-09-22).

### 9. Duplicate and conflicting copies

- 2026-04-03 P-192: duplicate dashboard routes and duplicate `id="main-navigation"`.
- 2026-05-28 P-127: "you've previously shoved things together and how it's created duplicative information as well as just conflicting".
- 2026-06-09 P-062: QC sidecar keeps parallel copies of ML services.
- 2026-06-16 P-163: 3,046 lines of statutory tables in TypeScript plus 22 state rule files.
- 2026-07-23 deleted memory `z3-data-governance-scope.md`: 3 EITC config files drifted, wrong MI EITC rate "active today".
- 2026-08-10 P-201: duplicated jurisdiction rule files in `engine/z3/jurisdictionRules/` and `api/db/seeds/axiomData/`.
- 2026-09-01 P-050: duplicate VITA, QC, policy and program sources.
- Fixes: 870f57787, 7cd2d3e9b (2026-07-20 to 07-22) move tables into the DB; jurisdiction single source (0ebc09f5f, 2026-07-23); RAC catalog (3c2267f39, 2026-09-14).

Status: Mitigated. QC copies in main app and standalone QC are intentional per P-039 (2026-08-12), then P-211 (2026-09-19) assigns predictive QC to `jawn_qc` alone. The two directions conflict.

### 10. Agency isolation gaps

- 2026-04-06 P-174: RLS audit dropped from plans.
- 2026-04-07 P-021: 14 of 23 agency tables had RLS.
- 2026-05-06 P-152: 4 route mounts without `authedIsolated`.
- 2026-07-27 P-028: platform_admin accounts on fl, il, phl, ga, tx tenants.
- Fixes: f532bb5fa (2026-07-20, 19 tables), b606185af (2026-07-27, DB CHECK), daedbe326 and f0d49a131 (2026-09-10 to 09-11), forced-RLS baselines.

Status: Fixed per commits. Not re-tested here.

### 11. Memory exhaustion

- 2026-06-16 P-164: 95.9% memory in dev with zero users; suspected god-file imports or Z3 worker pool.
- 2026-07-24 9dd23d3aa prettier OOM; ab461e6be Playwright workers capped at 1.
- 2026-07-25 efeae25ea OOM detection; 2026-07-27 1dec17185 1 GB heap cap on JAWN QC.
- 2026-08-11 P-170: `check:types` OOM-prone.

Status: Mitigated. No commit shows the root cause found.

### 12. Seeds overwrite corrections; conflict policy flips

- 2026-07-23 deleted memory `z3-data-governance-scope.md`: re-runnable `ON CONFLICT DO UPDATE` seeds overwrite manual fixes on restart.
- 2026-07-24 deleted memory `program-knowledge.md`: use `DO NOTHING`, never `DO UPDATE`.
- 2026-07-27 P-181: owner says greenfield, so `DO UPDATE` everywhere.
- 2026-09-14 memory `canonical-rac-runtime-authority.md`: no unconditional upsert as a publication path.

Status: Fixed. Publication now goes through `jawn_api.rac_rules` (3c2267f39).

### 13. Database identity confusion on Replit

- 2026-09-10 P-122: `pg_dump` of `$DATABASE_URL` before changes.
- 2026-09-14 P-216: connected DB reports `heliumdb`, not `jawn_api`.
- 2026-09-23 P-203: verify each product URL reaches its declared DB first.
- Memory `managed-postgres-runtime-role.md`: Replit's `DATABASE_URL` may log in as `postgres` superuser, which bypasses RLS.
- 2026-10-01 to 10-02: cluster inventory docs (e307a385e, f8d5e1d91); 2026-10-10 6c7500159 removes the DB URL contract validation.

Status: Open. 24 files at HEAD mention `heliumdb`; the move to external PostgreSQL has not happened.

### 14. Broken demo surfaces

- 2026-05-13 P-210: demos are "scattered and disparate" and "don't work on there own or together".
- 2026-05-26 P-055: demo mode to mock 40+ services.
- 2026-09-01 a2df1a627 retires demo and evaluator surfaces.

Status: Removed. `JAWN_DEMO_MODE` has 0 hits at HEAD.

### 15. Dependency CVEs

- 2026-05-06 and 2026-05-13 P-183, P-184, P-185 (same task sent three times): @xmldom/xmldom, axios; P-186 drizzle-orm SQL injection.
- 2026-07-17 47b3e8391 nodemailer critical CVE; 2026-07-18 949bada81 9 high; 2026-07-21 7a94e3239 6 critical and 126 high.

Status: Fixed per commits; recurred each month the dependency tree grew.

### 16. Agent session breaks or stalls

- 2026-05-28 P-127: agent "got stuck on the logins" while cloning reference sites.
- 2026-08-10 P-144: "Streaming a full match set to the terminal is what previously broke the session."
- 2026-09-18 P-070 item 56: rules for when credits, execution or context are interrupted.

Status: Mitigated by the bounded-output rule.

### 17. External calculator API overuse

- 2026-04-09 P-138: over 3,000 token requests to the vendor; tokens last 30 days.
- 2026-05-31 P-060: the outside calculator's HTTP API was "permanently removed"; rename internal uses.

Status: Removed. 63 files at HEAD still carry the outside calculator's name; most are the optional Policy Parameter Reference and research.

### 18. Role login routing and "Viewing: Unknown"

- 2026-04-09 P-141: jurisdiction sidebar showed "Viewing: Unknown" on an unseeded DB.
- 2026-07-22 e052f9c7a post-login routing for 24 roles; 31df4d61a staff stranded by a broken agency override.

Status: Fixed in July. Roles later moved to product-local catalogs (memory `product-local-authorization.md`).

### 19. Policy embeddings never written

- 2026-05-12 P-129: column type mismatch silently broke writes.
- Fix: 0ab634b30 (2026-09-20) governed backfill; daad24d37, 0baa5e9bc restricted roles.

Status: Fixed.

### 20. Secrets committed

- 2026-08-03 c19dc813f "removed unitentional secrets" (Nash0984).

Status: Fixed in the tree. Whether the 2026-09-02 history rewrite removed them from history was not checked.

### 21. GoRules editor React peer mismatch

- 2026-09-12 P-202: `@gorules/jdm-editor` pulls `transition-hook` with a React 16/17 peer range; no override allowed.
- Fix: a62b93d4c (2026-09-21), 5dd6fdeec (2026-10-08).

Status: Fixed.

### 22. Agent drops scope from plans

- 2026-04-06 P-174: plans #106 to #109 dropped RLS audit, WCAG pass and Maryland bias removal.
- 2026-04-06 P-173: plans #110 to #114 had "critical architectural, security, and performance traps".
- 2026-05-29 P-213: agent updated only the QC sidecar when both apps needed the change.

Status: Open. Same pattern behind problem 1.
