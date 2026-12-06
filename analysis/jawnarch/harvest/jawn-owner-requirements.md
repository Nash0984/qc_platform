<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# JAWN owner requirements and decisions

Source: `/home/user/jawnarch` (read only). Compiled 2026-11-04.

Inputs read:

- 218 `attached_assets/Pasted-*.txt` paths across history, 180 distinct by content. Each was read from the commit that added it (`git show <rev>:<path>`). Prompt ids P-001 to P-218 and their paths are in the index at the end.
- `.agents/memory/` at HEAD (164 files, index `MEMORY.md`) and 83 deleted memory files read from the parent of their deleting commit.
- `replit.md` at HEAD ("Engineering Standards", 245 lines) and its 2026-07-16 version.
- `.local/tasks/` (25 plan files added 2026-09-01, commits 4a3cfdc94, b69e00979, 98d78a3eb) and `governance/` (added from bc6c05461, 2026-09-04).

Reading limits:

- 9 prompts are reference documents, not owner direction: P-001 (FNS Handbook 310, 671 KB), P-003/P-004 (a 134 KB report table of contents), P-012/P-013 (Code for America articles), P-014 (competitor comparison), P-200 (McClurg essay), P-209 (jurisdiction list), P-135 (capability landscape).
- 10 prompts are shell or npm output: P-071, P-114, P-117 to P-123, P-214. They are used as problem evidence only.
- Large prompts (P-024, P-037, P-046 to P-048, P-050, P-053, P-054, P-201, P-132, P-133) were read at the head and then searched for directive phrases ("must", "never", "do not", "out of scope", "greenfield"). Body text below the head may hold further detail.
- Many prompts were written by an outside assistant (ChatGPT or Gemini style "SYSTEM INSTRUCTION" blocks) and pasted by the owner. They count as owner direction because the owner chose to send them. Prompts that are Replit Agent transcripts (P-006 to P-009, P-126, P-181, P-215) show owner lines mixed with agent replies; only the owner lines are used.
- `.local/skills/` and `.local/secondary_skills/` are Replit platform skills (OpenAI, Gemini, Anthropic integrations, Replit auth, slides). They hold no owner requirements.
- Memory notes are agent-written. They quote the owner directly in some places; those quotes are marked "owner quote".

Citation format: `P-xxx (date, add-commit)` for prompts; `memory/<file> (add-commit, date)` for memory; `replit.md@HEAD` for the current standards file.

## 1. Process and agent conduct

1. Verify claimed work against code, not narrative documents. "make sure you are looking at the code and just reading narrative documents to confirm the code is wht you claimed is built and functional." P-014 (2025-10-20, 53fc468e6); "connfirm you have done all work claimed" P-009 (2025-10-20).
2. Zero Assumptions Protocol: never assume a file exists; never infer function from a filename; read the whole body of a file before editing. P-076 (2026-03-22, 762b442b6), P-069 (2026-03-29).
3. Plan mode first, read-only discovery, then a standard plan shape: What & Why, Done looks like, constraints, tasks, relevant files. P-149, P-166, P-167 (2026-03-30 to 04-01).
4. No lazy edits, no truncation with `// ...`, output full functions. P-197, P-199 (2026-04-05).
5. Check for an existing implementation before building; "If the functionality already exists, DO NOT rebuild it." P-156 (2026-04-04). Restated: search all of disk, history, reflogs, archives, attachments before rewriting. P-070 items 12 to 14 (2026-09-18, dcf07d1ee).
6. Zero regression: the full suite stays green with 0 skipped tests; each task names the baseline count (40/40 up to 110/110). P-190 to P-195, P-187 (2026-04-03 to 04-05).
7. "ASK QUESTIONS AND DON'T MAKE ASSUMPTIONS." P-210 (2026-05-13). "I only want to build what is absolutely necessary." P-078 (2026-05-27).
8. Ground the plan in the whole file tree before proposing work; do not limit scope without asking. P-213 (2026-05-29), P-204 (2026-06-08).
9. Explain each change before doing it; use a Q&A UI; "make sure you know the original purpose of what is being deleted as a gate." P-215 (2026-06-20).
10. Bounded terminal output: full evidence goes to a file under `reports/reorganization/`, the terminal gets counts only; no unbounded `rg` to stdout; nothing dropped, only classified. P-144 (2026-08-10, 3ed610df9).
11. One trusted task system: the Replit task system; delete the 79 local `.local/tasks/` plans after a crosswalk; build no new task manager. P-051 (2026-09-01, b523089c4).
12. Treat the Suggested-task backlog as null; work only from accepted tasks or owner-approved plans. replit.md@HEAD.
13. Correction first: "Don't assume anything is correct." "Assume no files encountered are correct." "You are to be correcting things as we go. Just running them by me first and then correcting iteratively." Owner quotes in memory/owner-correction-first-instruction.md (7e9b033b1, 2026-10-06).
14. Tests must check real outcomes against outside standards; a passing test is not proof; treat each reported issue as a symptom and find all causes. P-070 items 7, 8, 10 (2026-09-18).
15. Add regression tests to the existing suite; do not scatter new runners. memory/owner-correction-first-instruction.md.
16. Searches must be efficient and quick; for case management start with a filename search for `case`. memory/project-search-efficiency.md (7e9b033b1, 2026-10-06).
17. Owner is the sole owner and approver; "My approval and the reviewer's decision is the same thing right now." memory/owner-and-agent-history.md (452911598, 2026-09-26), memory/human-access-approval-owner.md (132404c72, 2026-09-26), replit.md@HEAD "Software-owner direction".
18. Explain in plain everyday language. replit.md at 762b442b6 (2026-07-16): "Preferred communication style: Simple, everyday language."
19. Agent settings advice accepted in 2025: web search on, high autonomy for builds, medium for security work, profile before optimizing. P-002 (2025-10-22), P-008 (2025-10-19).

Rejected or reversed process ideas:

- Proceed-without-asking. The 2026-06-10 session plan says "Do not ask for more input, proceed autonomously" (P-072, P-161). By 2026-09 and 2026-10 the owner requires running each correction by him first (memory/owner-correction-first-instruction.md).
- Repeated approval requests for deletions already ordered: "Deleting the script was the whole point, so next time please don't spend so much time walking me through it." memory/script-review-approval.md (7e9b033b1, 2026-10-06).

## 2. Greenfield and legacy

1. Greenfield, edit migrations directly. "This is a Greenfield project in active development; existing migration files are not immutable." P-197 (2026-04-05), P-196 (2026-04-06).
2. No aliasing, deprecation shims or dual writes on renames. P-016, P-018 (2026-07-03).
3. "remmebr we are greenfield so fix things the complete industry standard correct way" (owner line), leading to `ON CONFLICT DO UPDATE` everywhere. P-181 (2026-07-27, dafa5cde2).
4. Greenfield stance dated 2026-08-12, confirmed 2026-08-16: nothing kept solely for backward compatibility, including migration history, terminology, aliases, redirects, database structures. P-038, P-037, P-046, P-047.
5. "we're Greenfield project that doesn't have any legacy systems to be concerned about." Owner quote in memory/greenfield-product-standard.md (31885f762, 2026-08-19). Same note: greenfield does not prove absence; verify before removing.
6. Never launched, no clients, no PII, no sensitive data (as of 2026-10-02). memory/greenfield-product-standard.md; memory/owner-correction-first-instruction.md.
7. Existing code, history and checkpoints are evidence, not authority; "Nothing is canonical merely because it already exists." P-070 item 11; memory/jawn-delivery-compass.md (0244c33f6, 2026-09-01).
8. Do not call any file "canonical" without an owner-approved contract. memory/greenfield-product-standard.md.

Tension to resolve: the 2026-09-23 senior-engineer prompt orders "forward-only migrations" and "Preserve historical ledgers; do not delete or rewrite them" (P-115, P-203, 5f86456ed, 0cb999d83). This replaces the April and August position that migration history is editable.

## 3. Quality control (QC)

1. QC is a standalone, downloadable product: "a state agency downloads it, runs it on their own infrastructure." P-061 (2026-06-09).
2. Zero runtime dependency on main JAWN: no shared imports, DB connections or infrastructure; files copied and adapted into `jawn-qc/src/`. P-024 (2026-07-27, 087b6e3ac).
3. Earlier opposite direction: delete the sidecar's parallel ML copies and import from `quality-control/`. P-062, P-063 (2026-06-09). P-024 reversed it seven weeks later.
4. Main app and QC must have the same functionality. P-213 (2026-05-29). Parallel copies in main app and standalone QC are intentional; do not consolidate them. P-039, P-041 (2026-08-12).
5. Later ownership model: `jawn_qc` owns payment-error prediction, risk scoring and QC; the integrated product shows results but keeps no second predictive-QC implementation. P-211 (2026-09-19, 4541a4637).
6. Data adapters for any state CMS (CSV, REST, JAWN-native) with agency-supplied field maps such as `monthly_earned_income x 100 -> grossMonthlyIncomeCents`. P-053 (2026-05-19), P-061.
7. Two rule tables stay separate: `formal_rules` for eligibility, `qc_z3_rule_sets` for QC overlay. P-053.
8. Honest ML wording: do not add `hasMLPredictiveAnalytics`; do not use "ML model" in the README; describe "deterministic weighted heuristics and a static regression tree proxy (MD 2017 to 2023)". P-053. Later superseded by full governed ML lifecycle in first release. memory/qc-first-release-product.md (3d6785875, 2026-09-17).
9. Human-first RBAC modeled on SNAP-QCS/ROQCTS (FNS Handbook 310), CMS MEQC (42 CFR 431 Subpart P), PERM; NIST 800-53 Moderate, FedRAMP Moderate, MARS-E 2.2; retire `QC_ADMIN_KEY` once named admins exist. P-034, P-035 (2026-08-11, 823d8f91e).
10. QC staff sign-in works without `jawn_iee`; QC needs reviewers, supervisors and a QC-local all-access admin. memory/qc-first-release-product.md.
11. Model governance: MFA/AAL3 `qc_supervisor` approves one exact program, jurisdiction, model version and config revision; reasons required; append-only, agency-scoped, serialized; server event history is the only approval source; no cosmetic governance screen for unused parameters. P-070 items 1 to 9 (2026-09-18).
12. Missing evidence gives `errorRiskBand: "unknown"`, never "low". memory/qc-prediction-availability-contract.md (44c33cbb8, 2026-09-16).
13. PER rates and the annual dollar tolerance are aggregate measures, not case-level thresholds. memory/snap-qc-threshold-semantics.md (a241f523b, 2026-09-18).
14. Analytics must not imply client wrongdoing; no hidden punitive "risk" label for residents; automated recommendations never become final outcomes. P-048 (2026-08-21, 2d6aba29c).
15. Rename "RPA auto-approval" to "priority human review". Commit b92ba4d5d (2026-09-18).
16. Separate QC database account fields with the password stored apart; do not put the word `jawn` in QC account or role names. memory/database-configuration-owner-decision.md (7e9b033b1, 2026-10-06).
17. Seeds plus reviewed data-update commands maintain QC policy values. replit.md@HEAD.

## 4. Eligibility and benefits

1. Six Maryland programs at the start (SNAP, Medicaid, TANF, OHEP, tax credits, SSI) with one household profile. P-005 (2025-10-18).
2. CBO portal is for all programs, not SNAP only. P-006 (2025-10-20).
3. Text screening sends a link; never ask people to send sensitive data by SMS. P-006, P-007.
4. Fair Hearing docket (7 CFR 273.15, 42 CFR 431.200 to 431.246): 10-day window computed from the server-stored notice, never the client date; Aid Paid Pending in integer cents; strict FSM `hearing_requested -> scheduled -> held -> decided`; do not modify the outbound PDF anchor `fairHearing.service.ts`. P-058, P-148, P-149, P-182 (2026-03-30).
5. Electronic income verification uses existing retry and circuit breakers; match returns `{ verified: true }`. P-167 (2026-04-01).
6. Admin users on applicant endpoints get 200 with empty data, not 500/403. P-193 (2026-04-03).
7. ABAWD work-requirement documents go through document intelligence; community providers report hours through an API; upload should be seamless, not card selection. P-213 (2026-05-29).
8. Completed computer results are "eligibility predeterminations"; only an authorized human makes the eligibility determination; applicant visibility is set per product or program. memory/solver-result-eligibility-decision.md (f1af60e81, 2026-09-24).
9. Legally significant automation may recommend; a qualified human approves. Deleted memory/mission-contract.md (ac79a8fc7, 2026-08-15).
10. `jawn_iee` is the flagship integrated product (IEE plus the strongest capabilities across the portfolio); it must not shrink to an API or eligibility engine. P-070 items 24 to 29.
11. First release: standalone `jawn_iee` plus `jawn_portal` (one product, one database owned by `jawn_iee`), `jawn_qc`, and the full tax family; build to the full A to U catalog (389 capabilities), not an MVP. replit.md@HEAD; memory/jawn-product-ideas-and-boundaries.md (c72b317fd, 2026-09-01); memory/integrated-standalone-products.md (c583a3142, 2026-09-18).
12. "every catalog capability has already been built somewhere on disk": search before writing. replit.md@HEAD. The catalog came from the owner's workbook built from a year of repository exports; it is a floor, not a ceiling. P-070 items 17 to 23.
13. `jawn_mobile` is the mobile client of the `jawn_iee` + `jawn_portal` product. memory/integrated-standalone-products.md.
14. Remove the custom PostgreSQL job queue and its 202/polling UX. memory/custom-queue-removal.md (589863e11, 2026-09-15).
15. Retire the separate demo product; use real product flows. `.local/tasks/retire-separate-demo-product.md` (4a3cfdc94, 2026-09-01); commit a2df1a627. Earlier the owner wanted a full offline demo suite (P-008, 2025-10-19) and a demo mode mocking 40+ services (P-055, 2026-05-26); on 2026-05-13 he called the scattered demos ones that "don't work on there own or together" (P-210).
16. Never auto-create demo human accounts. replit.md@HEAD.

## 5. Rules as code and policy data

1. Zero hard-coding: no `if (jurisdiction === 'MD')` in logic; rules are configuration data. P-093 (2026-01-23).
2. Policy thresholds stay database-driven; hardcoding FPL math in place of `DATABASE_CONFIG_REQUIRED` guards is "a severe architectural regression." P-175 (2026-04-08).
3. CMS parameterization: no magic numbers; FPL limits and deductions in the database. P-154 (2026-04-10).
4. Compile-time rule constants are never acceptable; parameter tables are the home for any value that changes by time or jurisdiction. P-054 (2026-05-24).
5. Do not generalize state-administered programs (OHEP/LIHEAP, VITA brackets, CHIPRA, ex parte timelines) to a "US" baseline; keep explicit state codes. P-196 (2026-04-06), correcting P-197.
6. OpenFisca pattern for statutory parameters: versioned, human-readable tree keyed by jurisdiction and effective date. P-037, P-046, P-047 (2026-08-13 to 08-16).
7. US baseline agency `us` plus local rules, precedence city, county, state, US; no show/hide bridge table. Deleted memory/us-rule-layering.md (a0154393f, 2026-08-14).
8. Never infer an effective date from a tax or fiscal year label. memory/regulated-reference-dates.md (c515bbb2c, 2026-09-02).
9. Approved runtime policy comes only from `jawn_api.rac_rules`; `formal_rules` is historical; never use an unconditional upsert as publication. memory/canonical-rac-runtime-authority.md (b25558ccc, 2026-09-14).
10. Policy reference is read-only and advisory, separately deployable, never eligibility authority. memory/jawn-product-ideas-and-boundaries.md.
11. Every published rule needs provenance, approval, dependencies, replay evidence and digest; do not insert synthetic approval rows to pass a gate. P-216 (2026-09-14, 4e396771c).
12. Seed conflict policy changed three times: `DO NOTHING` to protect admin overrides (deleted memory/program-knowledge.md, c1245d009, 2026-07-24); `DO UPDATE` everywhere (P-181, 2026-07-27); no unconditional upsert as a publication path (memory/canonical-rac-runtime-authority.md, 2026-09-14).
13. SEBT citation is Pub. L. 117-328 section 502(c), not P.L. 117-169; 37 jurisdictions. Deleted memory/program-knowledge.md.

## 6. Z3 and the neuro-symbolic engine

1. Z3 is the only decision maker; AI layers do not decide eligibility. P-129 (2026-05-12); P-201 (2026-08-10).
2. Z3 `Optimize()` maximizes `benefitAmount`; unsat cores return rule ids such as `RULE_311_INCOME_LIMIT`. P-103 (2026-01-23, b928b37c7).
3. All calculations go to the Z3 symbolic layer through `apiRequest`. P-069 (2026-03-29).
4. Integer-cents mandate for all money, to avoid floating-point state-space growth in Z3. P-069, P-058, P-154.
5. Z3 reads rules from PostgreSQL with an L1 cache invalidated on update; keep legal provenance. P-155 (2026-04-04); seed table first without rewiring, P-195.
6. The outside tax and benefit calculator is not used for eligibility decisions; it is a structural analog only. P-201 (2026-08-10). The outside calculator or OpenFisca service stays optional, read-only, HTTP-only, feature gated. P-047 (2026-08-16).
7. Rename the outside calculator's name inside JAWN code, because its external API was removed. P-060 (2026-05-31).
8. Keep raw SAT/UNSAT status separate from the application decision. memory/solver-result-eligibility-decision.md.
9. Paper "JAWN 2512.12109v2" and "Master Superset (12 Requirements)" in the owner's Google Drive are the methodology anchors. P-154 (2026-04-10).

## 7. Tax and VITA

1. VITA rules engine and workflow with TaxSlayer data-entry support; no rental income; interview follows the VITA process; appointments on Google Calendar with a Qless frame. P-007 (2025-10-17).
2. Use IRS Publication 5361 (Rev. 8-2025) over the Cash MD TaxSlayer guide. P-007 (agent finding the owner accepted).
3. Do not build closer to live e-filing until credentialed; prepare IRS MeF and Maryland iFile in mock mode. P-006, P-007 (2025-10-20).
4. Expand state tax rules to 20 states unless 50 is little extra effort. P-006.
5. PDF form filling from the vita-min coordinate concept. P-090 (2026-01-22).
6. VITA e-file is a sealed sub-product: no imports across its boundary; FTI never in logs, browser storage, errors or unapproved hosts; no mock transmission success. Deleted memory/vita-efile-independence.md (36e77b896, 2026-08-15).
7. Full tax product family in the first release (discovery, credit screening, self and assisted prep, VITA/TCE operations, federal and state returns, quality review, consent, signatures). memory/tax-first-release-product-family.md (3d6785875, 2026-09-17).
8. `jawn_iee` must not calculate tax returns itself. P-211 (2026-09-19).
9. Tax values need a publication-review rule; TY2025 tables reviewed. Commit 017f3072b (2026-10-23, Claude).

## 8. Data and database

1. All schema changes through Drizzle migrations, portable to AWS/GCP; delete `scripts/db-migrate.ts` if it bypasses that. P-169 (2026-04-02).
2. Composite indexes on large tables via `CREATE INDEX CONCURRENTLY`, never `db:push`, outside a transaction. P-020, P-150 (2026-04-07).
3. RLS on every agency table with `jawn_tenant_isolation`; `jawn_current_tenant_matches(uuid)` overload, never cast the column; reset `app.tenant_id` on connection release. P-021, P-150.
4. platform_admin lives only on the federal agency, enforced in the database; "The RBAC must be the single source of truth, enforced at the database layer." P-028 (2026-07-27, 4acbff0e5).
5. One Drizzle migration directory and journal; reference data, bootstrap, fixtures and retention are separate lifecycles; do not rewrite the known hash exception. P-022, P-023 (2026-09-02).
6. Verify database identity before migrating (the connected DB reported `heliumdb`, not `jawn_api`); rehearse on a disposable PostgreSQL first. P-216 (2026-09-14), P-203 (2026-09-23).
7. One least-privilege runtime role and one migration role per product; confirm each permission with the owner. replit.md@HEAD.
8. Research to database: derive requirements from all programs and research, migrations and seeds equally. memory/research-to-database-completeness.md.
9. Preserve existing development data and files in any move off Replit. memory/repository-wide-portability.md (01002a51b, 2026-08-30).
10. Jurisdiction and agency are different: a agency is an administrative body inside a jurisdiction. memory/jurisdiction-tenant-boundary.md (f2ff7dae2, 2026-09-15).

## 9. Security and identity

1. Server computes risk scores; never trust a client score. P-087 (2026-01-21).
2. NIST 800-53, IRS Pub 1075, Section 508 audit; helmet, rate limits, strict CORS, IP/time audit logs, no keys in source. P-097 (2026-01-23).
3. WebAuthn/FIDO2 AAL3 for root accounts; `<RequireAAL>` route guards; mask PII in layouts (last 4 digits). P-069, P-157, P-158 (2026-03-29 to 04-04).
4. Stateless impersonation via actor/subject headers, platform_admin only, `set_config('app.tenant_id', ...)`. P-178 (2026-04-05).
5. Strip `error.message` from responses; `safeError(error, 'fallback')`; no `z.any`. P-187 (2026-04-05).
6. Redis-backed rate limiting that never freezes Express when Redis is down; Zod on every body with 422. P-188 (2026-04-07).
7. Never `npm audit fix --force`; fix CVEs package by package; drizzle-orm major upgrade as its own sprint. P-183, P-186 (2026-05-06).
8. No mocked authentication, MFA or CAPTCHA; never fall back silently. P-115 (2026-09-23).
9. Human and machine credentials stay separate; never use an API key as a human login; never store passwords or TOTP like API-key digests. P-153 (2026-09-11), P-162 (2026-09-10).
10. Staff level 2+ need MFA; level 7+ need WebAuthn AAL3; QC invitees reset password and enroll MFA. P-162.
11. Share security semantics, never user populations, roles, sessions or admin inheritance across products. memory/product-local-authorization.md (30d519f52, 2026-09-05).
12. No GPL, AGPL or SSPL packages. P-053 (2026-05-19).
13. Do not cache authenticated benefits data in the Service Worker; no PII, FTI or PHI in logs or browser storage. Deleted memory/mission-contract.md.

## 10. Design, accessibility and copy

1. Maryland DHS palette (Maryland Blue `#0D4F8B`, Gold `#FFB81C`, Red `#c8122c`). P-179 (2026-01-22). Later all Maryland references removed: white-label with "Zero Maryland-specific references." P-056 (2026-05-28).
2. Sidebar must push content, Sign Out always clickable, no "client trap". P-105 (2026-01-22).
3. USWDS typography (Inter or Public Sans); show neuro-symbolic feedback on upload. P-103.
4. WCAG AA pass: skip links, alt text, no color-only badges; one labelling method per element (no `aria-label` plus `sr-only` together). P-174, P-173 (2026-04-06).
5. Use design-system `<Button>`, standard Tailwind scale; no business logic edits in visual tasks. P-199 (2026-04-05).
6. Plain language: show an error when AI simplification fails, never show unsimplified text as if simplified; remove invalid feature claims. P-026, P-030 (2026-07-27).
7. Sales deck: keep the visual design, colors and typography; expand for QC Director, CIO and Commissioner personas. P-025, P-031 (2026-07-27).
8. Treat accessibility and language access as core QC pillars. memory/qc-first-release-product.md.

## 11. Naming

1. "jurisdiction", not "state", for NYC, PHL, DC, PR and similar; "state" only for a state-level jurisdiction. P-016, P-018 (2026-07-03); replit.md@HEAD.
2. Remove DDD jargon ("bounded context") from source. Commit 74b139595 (2026-07-24). This reverses the March and April prompts that used BC-01 to BC-10 (P-148, P-159).
3. Retire "sidecar" and "PER" names; "PERuditor" became "Payment Quality Analytics". P-024 (2026-07-27); commits 211773106, 880b5766f.
4. Plain-language domain names (`eligibility-check`, not `preflight`); lowercase `jawn_xyz` product ids; no new `src` or `client` boundaries. replit.md@HEAD; memory/applicant-eligibility-check-naming.md.
5. List screens and labels in plain English for non-technical staff. memory/jawn-delivery-compass.md.
6. Do not use "agency" as a synonym for jurisdiction; a agency is an administrative body inside a jurisdiction. memory/jurisdiction-tenant-boundary.md.

## 12. Architecture and governance

1. Screaming architecture: products and capabilities are top-level; frameworks, transports and vendors are never top-level nouns; technical layers only inside a capability. P-037, P-046, P-047.
2. One source of truth per operational fact; no shadow registries or parallel clients. P-050 (2026-09-01); memory/jawn-delivery-compass.md.
3. Prefer industry-standard tools over bespoke code (ADR-031); retire bespoke CI guards; extend eslint config only, write no new rules or scanners. P-177 (2026-08-09).
4. Scripts are deleted by default; survival needs proof from the code; agent reasons do not count. P-033 (2026-08-11). Every kept script needs owner approval. memory/script-review-approval.md.
5. Root holds only tooling files; untrack `dist/` and SBOM output; delete Helm and Pulumi. P-038 to P-045 (2026-08-12 to 08-13).
6. Retire the static `/docs/*` route and `/api/docs`, `/api-docs`. P-041 (2026-08-13).
7. Off Replit: the owner will not deploy on Replit; Google Cloud is preferred; replace the Replit workspace and agent too. memory/repository-wide-portability.md; replit.md@HEAD; P-048 (2026-08-21).
8. `governance/` is static material; code and CI must not read it; `governance/jawn-portfolio-specification.json` is an unapproved draft. replit.md@HEAD.
9. Standalone products must be complete, not thin clients; share code through versioned libraries, not copy-paste; fail closed only at real security boundaries. P-070 items 30 to 55.
10. Unregister `jawn_canvas`, keep its source and data. memory/portable-design-studio.md (41a03aa3a, 2026-09-22).

## 13. Rejected ideas

| Idea                                                                      | Rejected in                                                           | Replacement                                                                                                                  |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Read-only badge in place of role/jurisdiction switchers                   | P-178 (2026-04-05)                                                    | Stateless impersonation headers                                                                                              |
| Hardcoded FPL math                                                        | P-175 (2026-04-08)                                                    | DB-driven thresholds                                                                                                         |
| Generalizing OHEP/LIHEAP and CHIPRA to "US"                               | P-196 (2026-04-06)                                                    | Keep state codes                                                                                                             |
| Creating a new `qc_z3_rule_sets` table                                    | P-053 (2026-05-19), one section                                       | Use existing `formalRules`; another section of P-053 says the two tables "must never be merged", so P-053 contradicts itself |
| Calling the QC scorer an "ML model"                                       | P-053                                                                 | Deterministic heuristics wording                                                                                             |
| Porting bespoke CI guards to custom eslint rules                          | P-177 (2026-08-09)                                                    | Configuration-only eslint                                                                                                    |
| Replacing Z3 with OpenFisca or an outside calculator                      | P-047 (2026-08-16)                                                    | Z3 stays authoritative                                                                                                       |
| Workspace overrides to hide the `@gorules/jdm-editor` React peer mismatch | P-202 (2026-09-12)                                                    | Fix through owners                                                                                                           |
| Universal AIVE accuracy threshold                                         | memory/capability-specific-aive-evaluation.md (03c409d07, 2026-09-20) | Per-capability evaluation                                                                                                    |
| Separate demo product                                                     | `.local/tasks/retire-separate-demo-product.md`                        | Real flows                                                                                                                   |
| Custom job queue and polling                                              | memory/custom-queue-removal.md                                        | Direct calls                                                                                                                 |
| Generated route/role snapshots as authorization proof                     | replit.md@HEAD                                                        | Request-path tests (OWASP)                                                                                                   |
| Backdoor "master mode" auth bypass (built 40d7ae69f, 2026-01-22)          | replit.md@HEAD, memory/identity-bootstrap-boundary.md                 | Governed identity, no shortcuts                                                                                              |

## Prompt index

Columns: id, prompt date (from file name), commit that added it, size in bytes, duplicate-of, path.

| id    | date       | added in  | bytes  | dup of | path                                                                                                                                                                                  |
| ----- | ---------- | --------- | ------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P-001 | 2026-01-21 | 53fc468e6 | 671387 |        | `_legacy_backup/attached_assets/Pasted-FNS-HANDBOOK-310-i-Table-of-Contents-Chapter-1-INTRODUC_1768964655139.txt`                                                                     |
| P-002 | 2025-10-22 | 53fc468e6 | 3725   |        | `_legacy_backup/attached_assets/Pasted-Performance-Optimization-Your-Priority-List-Smart-Scheduler-Optimization-Fix-7-second-initial-l-1761104514170_1761104514172.txt`               |
| P-003 | 2026-01-14 | 53fc468e6 | 133829 |        | `_legacy_backup/attached_assets/Pasted-Table-of-Contents-Acknowledgments-ii-Table-of-Contents-_1768364423198.txt`                                                                     |
| P-004 | 2026-01-14 | 53fc468e6 | 133829 | P-003  | `_legacy_backup/attached_assets/Pasted-Table-of-Contents-Acknowledgments-ii-Table-of-Contents-_1768364633594.txt`                                                                     |
| P-005 | 2025-10-18 | 53fc468e6 | 24416  |        | `_legacy_backup/attached_assets/archived/Pasted--Maryland-Universal-Benefits-Tax-Navigator-An-AI-powered-service-delivery-platform-integrating-6-1760749283888_1760749283893.txt`     |
| P-006 | 2025-10-20 | 53fc468e6 | 6110   |        | `_legacy_backup/attached_assets/archived/Pasted--Shell-Enable-Accessible-Terminal-in-Workspace-Settings-to-use-a-screen-reader-with-the-shell-Con-1760930762581_1760930762584.txt`    |
| P-007 | 2025-10-17 | 53fc468e6 | 3669   |        | `_legacy_backup/attached_assets/archived/Pasted--Yes-do-all-three-2-hours-ago-Start-building-2-hours-ago-Checkpoint-made-2-hours-ago-Free-Transit-1760673037889_1760673037891.txt`    |
| P-008 | 2025-10-19 | 53fc468e6 | 7687   |        | `_legacy_backup/attached_assets/archived/Pasted-50-seconds-of-work-Review-codebase-for-any-other-work-on-the-code-architecture-optimization-Enterp-1760850144613_1760850144615.txt`   |
| P-009 | 2025-10-20 | 53fc468e6 | 6418   |        | `_legacy_backup/attached_assets/archived/Pasted-Completed-tasks-10-10-Try-to-identify-them-based-off-of-the-examples-of-their-text-I-based-below--1760934891398_1760934891399.txt`    |
| P-010 | 2025-10-20 | 53fc468e6 | 6418   | P-009  | `_legacy_backup/attached_assets/archived/Pasted-Completed-tasks-10-10-Try-to-identify-them-based-off-of-the-examples-of-their-text-I-based-below--1760936597641_1760936597643.txt`    |
| P-011 | 2025-10-20 | 53fc468e6 | 6418   | P-009  | `_legacy_backup/attached_assets/archived/Pasted-Completed-tasks-10-10-Try-to-identify-them-based-off-of-the-examples-of-their-text-I-based-below--1760939307301_1760939307303.txt`    |
| P-012 | 2025-08-27 | 53fc468e6 | 17379  |        | `_legacy_backup/attached_assets/archived/Pasted-Resources-Partners-Who-we-are-Article-Benefits-navigation-and-the-potential-of-AI-Updated-March-30th-1756266767205_1756266767207.txt` |
| P-013 | 2025-08-27 | 53fc468e6 | 17486  |        | `_legacy_backup/attached_assets/archived/Pasted-Resources-What-the-Big-Beautiful-Bill-means-for-SNAP-Read-more-Blog-State-guides-SNAP-help-EB-1756265890391_1756265890394.txt`        |
| P-014 | 2025-10-20 | 53fc468e6 | 23539  |        | `_legacy_backup/attached_assets/archived/Pasted-mRelief-Chicago-SNAP-Screening-Stats-4M-people-1-4B-benefits-70-approval-rate-Where-We-ALI-1760930847873_1760930847876.txt`           |
| P-015 | 2026-07-03 | 762b442b6 | 9661   |        | `attached_assets/Pasted--10465-Full-Stack-360-Diagnostic-Doc-Register-Reflexion_1783117194439.txt`                                                                                    |
| P-016 | 2026-07-03 | 762b442b6 | 4124   |        | `attached_assets/Pasted--10466-Rename-state-to-jurisdiction-Portal-UI-layer-Wha_1783117307934.txt`                                                                                    |
| P-017 | 2026-07-03 | 762b442b6 | 4124   | P-016  | `attached_assets/Pasted--10466-Rename-state-to-jurisdiction-Portal-UI-layer-Wha_1783117407721.txt`                                                                                    |
| P-018 | 2026-07-03 | 762b442b6 | 3737   |        | `attached_assets/Pasted--10467-Rename-state-to-jurisdiction-API-routes-engine-l_1783117331955.txt`                                                                                    |
| P-019 | 2026-05-13 | 762b442b6 | 2328   |        | `attached_assets/Pasted--1102-Delete-orphaned-vitest-fast-config-ts-What-Why-vi_1778666696496.txt`                                                                                    |
| P-020 | 2026-04-07 | 762b442b6 | 2998   |        | `attached_assets/Pasted--117-Database-Composite-Indexes-What-Why-Zero-composite_1775569941957.txt`                                                                                    |
| P-021 | 2026-04-07 | 762b442b6 | 3636   |        | `attached_assets/Pasted--120-RLS-Full-Coverage-DB-Security-Audit-What-Why-23-sc_1775530598714.txt`                                                                                    |
| P-022 | 2026-09-02 | 6f89d4d3a | 7845   |        | `attached_assets/Pasted--12169-Database-Lifecycle-Authority-What-Why-Establish-_1788347950046.txt`                                                                                    |
| P-023 | 2026-09-02 | bda2e7ff5 | 10486  |        | `attached_assets/Pasted--12169-Database-Lifecycle-Authority-What-Why-Establish-_1788348137640.txt`                                                                                    |
| P-024 | 2026-07-27 | 087b6e3ac | 38910  |        | `attached_assets/Pasted--12766-JAWN-QC-Full-Standalone-Product-Build-Out-What-W_1785187461527.txt`                                                                                    |
| P-025 | 2026-07-27 | 114cd27b8 | 10932  |        | `attached_assets/Pasted--12783-Expand-JAWN-Meridian-Deck-into-Full-Reference-De_1785183200459.txt`                                                                                    |
| P-026 | 2026-07-27 | cf97bd02e | 6805   |        | `attached_assets/Pasted--12785-Plain-Language-UX-Fixes-and-CI-Coverage-B-06-B-0_1785182582234.txt`                                                                                    |
| P-027 | 2026-07-27 | cf97bd02e | 6805   | P-026  | `attached_assets/Pasted--12785-Plain-Language-UX-Fixes-and-CI-Coverage-B-06-B-0_1785182591532.txt`                                                                                    |
| P-028 | 2026-07-27 | 4acbff0e5 | 7642   |        | `attached_assets/Pasted--12821-Fix-RLS-enforce-platform-admin-federal-only-cons_1785182988521.txt`                                                                                    |
| P-029 | 2026-07-27 | 4699498ba | 7642   | P-028  | `attached_assets/Pasted--12821-Fix-RLS-enforce-platform-admin-federal-only-cons_1785183020701.txt`                                                                                    |
| P-030 | 2026-07-27 | 850b59d84 | 2277   |        | `attached_assets/Pasted--12825-Plain-Language-UX-Fixes-and-CI-Coverage-What-Why_1785187149083.txt`                                                                                    |
| P-031 | 2026-07-27 | 9229fee41 | 16853  |        | `attached_assets/Pasted--12826-Expand-JAWN-Meridian-Deck-into-Full-Reference-De_1785183924095.txt`                                                                                    |
| P-032 | 2026-08-11 | d0db2bd62 | 9125   |        | `attached_assets/Pasted--12894-Analytics-Router-Full-Program-Coverage-Jurisdict_1786467179843.txt`                                                                                    |
| P-033 | 2026-08-11 | d0db2bd62 | 7219   |        | `attached_assets/Pasted--12920-Scripts-Audit-Delete-by-Default-Mandate-Every-fi_1786467166130.txt`                                                                                    |
| P-034 | 2026-08-11 | 823d8f91e | 4020   |        | `attached_assets/Pasted--12925-JAWN-QC-federal-grade-RBAC-backend-What-Why-Repl_1786465380212.txt`                                                                                    |
| P-035 | 2026-08-11 | 823d8f91e | 2336   |        | `attached_assets/Pasted--12926-JAWN-QC-RBAC-user-interface-What-Why-Give-the-ja_1786466594334.txt`                                                                                    |
| P-036 | 2026-08-09 | 6b48ce2b6 | 4942   |        | `attached_assets/Pasted--12941-Make-the-CI-gate-green-and-honest-What-Why-The-1_1786310460244.txt`                                                                                    |
| P-037 | 2026-08-13 | 7291be69b | 40450  |        | `attached_assets/Pasted--12962-PROPOSED-Whole-Repository-Screaming-Architecture_1786652158220.txt`                                                                                    |
| P-038 | 2026-08-12 | 3b3dac7c3 | 9905   |        | `attached_assets/Pasted--12974-Consolidate-the-Repository-Root-Greenfield-stanc_1786565292369.txt`                                                                                    |
| P-039 | 2026-08-12 | 55880cedc | 8985   |        | `attached_assets/Pasted--12974-Rationalize-Root-Tooling-and-Artifacts-What-Why-_1786572106212.txt`                                                                                    |
| P-040 | 2026-08-12 | 55880cedc | 8985   | P-039  | `attached_assets/Pasted--12974-Rationalize-Root-Tooling-and-Artifacts-What-Why-_1786572120179.txt`                                                                                    |
| P-041 | 2026-08-12 | 0cab27b96 | 10324  |        | `attached_assets/Pasted--12974-Rationalize-Root-Tooling-and-Artifacts-What-Why-_1786578075155.txt`                                                                                    |
| P-042 | 2026-08-13 | a08ee1d7a | 10324  | P-041  | `attached_assets/Pasted--12974-Rationalize-Root-Tooling-and-Artifacts-What-Why-_1786635622092.txt`                                                                                    |
| P-043 | 2026-08-12 | 0d07a5f49 | 4453   |        | `attached_assets/Pasted--12980-Standardize-Tooling-Configuration-What-Why-Bring_1786563098706.txt`                                                                                    |
| P-044 | 2026-08-12 | 3b3dac7c3 | 4453   | P-043  | `attached_assets/Pasted--12980-Standardize-Tooling-Configuration-What-Why-Bring_1786565226122.txt`                                                                                    |
| P-045 | 2026-08-13 | 7291be69b | 2443   |        | `attached_assets/Pasted--12989-Purge-Generated-Output-and-Dead-Surfaces-What-Wh_1786648938347.txt`                                                                                    |
| P-046 | 2026-08-16 | 7291be69b | 39634  |        | `attached_assets/Pasted--13030-Whole-Repository-Screaming-Architecture-Greenfie_1786906046046.txt`                                                                                    |
| P-047 | 2026-08-16 | 7291be69b | 41391  |        | `attached_assets/Pasted--13030-Whole-Repository-Screaming-Architecture-Greenfie_1786923316239.txt`                                                                                    |
| P-048 | 2026-08-21 | 2d6aba29c | 44710  |        | `attached_assets/Pasted--13084-Greenfield-Migration-Baseline-What-Why-Bring-JAW_1787316228799.txt`                                                                                    |
| P-049 | 2026-09-01 | df10d8f77 | 6348   |        | `attached_assets/Pasted--13118-Standardize-commands-and-source-ownership-What-W_1788279212311.txt`                                                                                    |
| P-050 | 2026-09-01 | 521b35f19 | 64299  |        | `attached_assets/Pasted--13122-Rebuild-the-Screaming-Architecture-Plan-What-Why_1788267724711.txt`                                                                                    |
| P-051 | 2026-09-01 | b523089c4 | 7448   |        | `attached_assets/Pasted--13147-Keep-one-trusted-task-system-What-Why-Retire-the_1788267182750.txt`                                                                                    |
| P-052 | 2026-09-01 | fb687bb52 | 7032   |        | `attached_assets/Pasted--13170-Make-Census-Inspection-Consistent-What-Why-Recon_1788236198509.txt`                                                                                    |
| P-053 | 2026-05-19 | 762b442b6 | 66590  |        | `attached_assets/Pasted--2872-QC-Sidecar-Full-Uplift-Standalone-State-Agnostic-_1779213770190.txt`                                                                                    |
| P-054 | 2026-05-24 | 762b442b6 | 97772  |        | `attached_assets/Pasted--4680-JAWN-Full-Repository-Review-Z3-Verification-Intel_1779643923170.txt`                                                                                    |
| P-055 | 2026-05-26 | 762b442b6 | 7578   |        | `attached_assets/Pasted--5510-Demo-Mode-Mock-All-External-Calls-What-Why-JAWN-c_1779811665420.txt`                                                                                    |
| P-056 | 2026-05-28 | 762b442b6 | 13100  |        | `attached_assets/Pasted--6180-JAWN-Policy-Intelligence-Platform-Z3-Grounded-Int_1779934665968.txt`                                                                                    |
| P-057 | 2026-05-28 | 762b442b6 | 15611  |        | `attached_assets/Pasted--6185-Document-Intelligence-Caseworker-Assist-Public-De_1779934704906.txt`                                                                                    |
| P-058 | 2026-03-30 | 762b442b6 | 7136   |        | `attached_assets/Pasted--62-Fair-Hearing-Docket-Management-What-Why-BC-01-Gap-2_1774836799559.txt`                                                                                    |
| P-059 | 2026-05-30 | 762b442b6 | 3008   |        | `attached_assets/Pasted--7081-Finish-Mechanical-Reorg-Cleanup-What-Why-The-serv_1780156687434.txt`                                                                                    |
| P-060 | 2026-05-31 | 762b442b6 | 8753   |        | an `attached_assets/` text file                                                                                                                                                       |
| P-061 | 2026-06-09 | 762b442b6 | 12503  |        | `attached_assets/Pasted--9183-QC-Sidecar-Standalone-Product-Decouple-Rename-Com_1780964669745.txt`                                                                                    |
| P-062 | 2026-06-09 | 762b442b6 | 12576  |        | `attached_assets/Pasted--9183-QC-Sidecar-Standalone-Product-Delete-Duplicates-A_1781032596173.txt`                                                                                    |
| P-063 | 2026-06-09 | 762b442b6 | 13155  |        | `attached_assets/Pasted--9183-QC-Sidecar-Standalone-Product-Delete-Duplicates-A_1781032841230.txt`                                                                                    |
| P-064 | 2026-01-22 | 40d7ae69f | 3433   |        | `attached_assets/Pasted--CRITICAL-EXECUTE-DYNAMIC-JAWN-RESTORATION-NO-REGRESSIO_1769079459639.txt`                                                                                    |
| P-065 | 2026-01-22 | 40d7ae69f | 3433   | P-064  | `attached_assets/Pasted--CRITICAL-EXECUTE-DYNAMIC-JAWN-RESTORATION-NO-REGRESSIO_1769079502541.txt`                                                                                    |
| P-066 | 2026-01-22 | c728e076f | 6713   |        | `attached_assets/Pasted--CRITICAL-EXECUTE-MASTER-GAP-CLOSER-WITH-POLICY-E-READE_1769084736879.txt`                                                                                    |
| P-067 | 2026-01-22 | c728e076f | 6713   | P-066  | `attached_assets/Pasted--CRITICAL-EXECUTE-MASTER-GAP-CLOSER-WITH-POLICY-E-READE_1769085592491.txt`                                                                                    |
| P-068 | 2026-01-22 | 159dcd27c | 2186   |        | `attached_assets/Pasted--CRITICAL-EXECUTE-PROOF-OF-LIFE-SYSTEM-AUDIT-We-need-to_1769084303156.txt`                                                                                    |
| P-069 | 2026-03-29 | 762b442b6 | 3534   |        | `attached_assets/Pasted--Combined-Implementation-Directive-JAWN-Remediation-Pha_1774755382827.txt`                                                                                    |
| P-070 | 2026-09-18 | dcf07d1ee | 12914  |        | `attached_assets/Pasted--Consolidated-User-Guidance-Since-Task-13647-Began-1-Fi_1789772484584.txt`                                                                                    |
| P-071 | 2026-06-18 | 762b442b6 | 2946   |        | `attached_assets/Pasted--ERROR-Transforming-destructuring-to-the-configured-tar_1781822357305.txt`                                                                                    |
| P-072 | 2026-06-10 | 762b442b6 | 14929  |        | `attached_assets/Pasted--JAWN-Session-Plan-Task-Queue-Execution-Order-Last-upda_1781068313700.txt`                                                                                    |
| P-073 | 2026-01-22 | 318cf3441 | 6618   |        | `attached_assets/Pasted--JAWN-v5-4-MAXIMUM-HEIGHT-PROTOCOL--1769071036331_1769071036333.txt`                                                                                          |
| P-074 | 2026-01-22 | 318cf3441 | 6618   | P-073  | `attached_assets/Pasted--JAWN-v5-4-MAXIMUM-HEIGHT-PROTOCOL--1769071064040_1769071064042.txt`                                                                                          |
| P-075 | 2026-07-12 | 762b442b6 | 22242  |        | `attached_assets/Pasted--Library-Tasks-Publishing-Publish-your-app-Domain-Avail_1783822127901.txt`                                                                                    |
| P-076 | 2026-03-22 | 762b442b6 | 4400   |        | `attached_assets/Pasted--MANDATORY-SYSTEM-SYNCHRONIZATION-DIRECTIVEForensic-ana_1774208930747.txt`                                                                                    |
| P-077 | 2026-04-02 | 762b442b6 | 6269   |        | `attached_assets/Pasted--Phase-6-2-Seed-Consolidation-Test-Integrity-Task-81-Wh_1775146170967.txt`                                                                                    |
| P-078 | 2026-05-27 | 762b442b6 | 2389   |        | `attached_assets/Pasted--Role-Objective-Act-as-a-ruthless-Technical-Architect-Y_1779879230693.txt`                                                                                    |
| P-079 | 2026-05-27 | 762b442b6 | 2389   | P-078  | `attached_assets/Pasted--Role-Objective-Act-as-a-ruthless-Technical-Architect-Y_1779879380016.txt`                                                                                    |
| P-080 | 2026-05-27 | 762b442b6 | 2389   | P-078  | `attached_assets/Pasted--Role-Objective-Act-as-a-ruthless-Technical-Architect-Y_1779879404623.txt`                                                                                    |
| P-081 | 2026-05-27 | 762b442b6 | 2389   | P-078  | `attached_assets/Pasted--Role-Objective-Act-as-a-ruthless-Technical-Architect-Y_1779879454892.txt`                                                                                    |
| P-082 | 2026-05-27 | 762b442b6 | 2389   | P-078  | `attached_assets/Pasted--Role-Objective-Act-as-a-ruthless-Technical-Architect-Y_1779879472177.txt`                                                                                    |
| P-083 | 2026-05-27 | 762b442b6 | 2389   | P-078  | `attached_assets/Pasted--Role-Objective-Act-as-a-ruthless-Technical-Architect-Y_1779879527127.txt`                                                                                    |
| P-084 | 2026-05-27 | 762b442b6 | 2389   | P-078  | `attached_assets/Pasted--Role-Objective-Act-as-a-ruthless-Technical-Architect-Y_1779879546475.txt`                                                                                    |
| P-085 | 2026-03-26 | 762b442b6 | 2122   |        | `attached_assets/Pasted--SYSTEM-DIRECTIVE-FORENSIC-CODE-AUDIT-READ-ONLY-ROLE-Yo_1774536240642.txt`                                                                                    |
| P-086 | 2026-03-26 | 762b442b6 | 4421   |        | `attached_assets/Pasted--SYSTEM-DIRECTIVE-FORENSIC-CODE-AUDIT-READ-ONLY-ROLE-Yo_1774536367947.txt`                                                                                    |
| P-087 | 2026-01-21 | 7e237b2be | 2634   |        | `attached_assets/Pasted--SYSTEM-INSTRUCTION-ACTIVATE-HEURISTIC-RISK-ENGINE-AUDI_1769033813903.txt`                                                                                    |
| P-088 | 2026-01-21 | 78b7d764f | 2634   | P-087  | `attached_assets/Pasted--SYSTEM-INSTRUCTION-ACTIVATE-HEURISTIC-RISK-ENGINE-AUDI_1769034080606.txt`                                                                                    |
| P-089 | 2026-01-21 | 78b7d764f | 2634   | P-087  | `attached_assets/Pasted--SYSTEM-INSTRUCTION-ACTIVATE-HEURISTIC-RISK-ENGINE-AUDI_1769034088563.txt`                                                                                    |
| P-090 | 2026-01-22 | bbe71c38d | 2373   |        | `attached_assets/Pasted--SYSTEM-INSTRUCTION-BUILD-PDF-OUTPUT-ENGINE-VITA-HYBRID_1769044448091.txt`                                                                                    |
| P-091 | 2026-01-23 | 5401b7db9 | 2104   |        | `attached_assets/Pasted--SYSTEM-INSTRUCTION-COMPREHENSIVE-UI-UX-VISUAL-ARCHITEC_1769127936319.txt`                                                                                    |
| P-092 | 2026-01-21 | 20b04a2c8 | 2112   |        | `attached_assets/Pasted--SYSTEM-INSTRUCTION-CRITICAL-SCHEMA-HOTFIX-UUID-INTEGER_1769036554470.txt`                                                                                    |
| P-093 | 2026-01-23 | f76d4d402 | 3534   |        | `attached_assets/Pasted--SYSTEM-INSTRUCTION-DYNAMIC-CONFIGURATION-AUDIT-STRESS-_1769127116122.txt`                                                                                    |
| P-094 | 2026-01-22 | 333b48b7d | 3687   |        | `attached_assets/Pasted--SYSTEM-INSTRUCTION-EXECUTE-v5-4-MASTER-DRILL-MISSION-V_1769053926979.txt`                                                                                    |
| P-095 | 2026-01-22 | 333b48b7d | 3687   | P-094  | `attached_assets/Pasted--SYSTEM-INSTRUCTION-EXECUTE-v5-4-MASTER-DRILL-MISSION-V_1769053933507.txt`                                                                                    |
| P-096 | 2026-01-22 | 333b48b7d | 3687   | P-094  | `attached_assets/Pasted--SYSTEM-INSTRUCTION-EXECUTE-v5-4-MASTER-DRILL-MISSION-V_1769053989379.txt`                                                                                    |
| P-097 | 2026-01-23 | e56559221 | 4236   |        | `attached_assets/Pasted--SYSTEM-INSTRUCTION-FEDERAL-COMPLIANCE-AUDIT-NIST-800-5_1769150929743.txt`                                                                                    |
| P-098 | 2026-01-23 | e56559221 | 4236   | P-097  | `attached_assets/Pasted--SYSTEM-INSTRUCTION-FEDERAL-COMPLIANCE-AUDIT-NIST-800-5_1769150973569.txt`                                                                                    |
| P-099 | 2026-01-23 | 6bda5280a | 4513   |        | `attached_assets/Pasted--SYSTEM-INSTRUCTION-FORENSIC-AUDIT-REAL-SYSTEM-STRESS-T_1769126770989.txt`                                                                                    |
| P-100 | 2026-01-21 | e8795ab8f | 2972   |        | `attached_assets/Pasted--SYSTEM-INSTRUCTION-FRONTEND-v5-3-VISUAL-UPGRADE-CONTEX_1769035761128.txt`                                                                                    |
| P-101 | 2026-01-22 | 5b5b9f918 | 2994   |        | `attached_assets/Pasted--SYSTEM-INSTRUCTION-IMPLEMENT-HUB-ACTION-BAR-UI-CONTEXT_1769048763230.txt`                                                                                    |
| P-102 | 2026-01-22 | 333b48b7d | 5395   |        | `attached_assets/Pasted--SYSTEM-INSTRUCTION-IMPLEMENT-UNIFIED-MASTER-DRILL-v5-4_1769054422140.txt`                                                                                    |
| P-103 | 2026-01-23 | b928b37c7 | 3002   |        | `attached_assets/Pasted--SYSTEM-INSTRUCTION-JAWN-v6-0-FEDERAL-STANDARD-OVERHAUL_1769154036425.txt`                                                                                    |
| P-104 | 2026-01-23 | b928b37c7 | 3002   | P-103  | `attached_assets/Pasted--SYSTEM-INSTRUCTION-JAWN-v6-0-FEDERAL-STANDARD-OVERHAUL_1769154067093.txt`                                                                                    |
| P-105 | 2026-01-22 | 98cb565be | 2466   |        | `attached_assets/Pasted--SYSTEM-INSTRUCTION-UI-RESCUE-ENTERPRISE-RESTORATION-VI_1769099898517.txt`                                                                                    |
| P-106 | 2026-01-22 | 98cb565be | 2466   | P-105  | `attached_assets/Pasted--SYSTEM-INSTRUCTION-UI-RESCUE-ENTERPRISE-RESTORATION-VI_1769099930385.txt`                                                                                    |
| P-107 | 2026-04-07 | 762b442b6 | 6324   |        | `attached_assets/Pasted--Server-Reliability-Hardening-What-Why-Several-gaps-wea_1775576841465.txt`                                                                                    |
| P-108 | 2026-09-01 | 35d771618 | 9385   |        | `attached_assets/Pasted--Short-answer-Keep-Task-13170-as-the-next-step-but-revi_1788236008525.txt`                                                                                    |
| P-109 | 2026-08-25 | 09251e243 | 4192   |        | `attached_assets/Pasted--The-listing-of-them-with-the-jurisdictions-and-every-p_1787691154008.txt`                                                                                    |
| P-110 | 2026-10-13 | e8b7fadbb | 43848  |        | `attached_assets/Pasted--artifacts-jawn-iee-Predictive-analytics-error-predicti_1791929723206.txt`                                                                                    |
| P-111 | 2026-01-22 | ad698cced | 2040   |        | `attached_assets/Pasted--bin-bash-echo-STARTING-JAWN-v5-4-MAXIMAL-RESTORATION-1_1769074139462.txt`                                                                                    |
| P-112 | 2026-01-22 | ad698cced | 2040   | P-111  | `attached_assets/Pasted--bin-bash-echo-STARTING-JAWN-v5-4-MAXIMAL-RESTORATION-1_1769074147548.txt`                                                                                    |
| P-113 | 2026-01-22 | ad698cced | 2040   | P-111  | `attached_assets/Pasted--bin-bash-echo-STARTING-JAWN-v5-4-MAXIMAL-RESTORATION-1_1769074189763.txt`                                                                                    |
| P-114 | 2026-06-20 | 762b442b6 | 3534   |        | `attached_assets/Pasted--dev-NODE-ENV-development-JAWN-DEMO-MODE-true-tsx-api-i_1781998723541.txt`                                                                                    |
| P-115 | 2026-09-23 | 5f86456ed | 13010  |        | `attached_assets/Pasted--text-SENIOR-SOFTWARE-ENGINEER-INSTRUCTIONS-Scope-all-r_1790158001802.txt`                                                                                    |
| P-116 | 2026-09-23 | 5f86456ed | 13010  | P-115  | `attached_assets/Pasted--text-SENIOR-SOFTWARE-ENGINEER-INSTRUCTIONS-Scope-all-r_1790158149501.txt`                                                                                    |
| P-117 | 2026-08-08 | 730dc6088 | 44391  |        | `attached_assets/Pasted--workspace-cd-workspace-printf-s-n-1-Git-configuration-_1786206863264.txt`                                                                                    |
| P-118 | 2026-08-08 | 730dc6088 | 44391  | P-117  | `attached_assets/Pasted--workspace-cd-workspace-printf-s-n-1-Git-configuration-_1786207020178.txt`                                                                                    |
| P-119 | 2026-08-08 | 730dc6088 | 31425  |        | `attached_assets/Pasted--workspace-cd-workspace-printf-s-n-migration-entry-poin_1786211735017.txt`                                                                                    |
| P-120 | 2026-08-08 | 730dc6088 | 31425  | P-119  | `attached_assets/Pasted--workspace-cd-workspace-printf-s-n-migration-entry-poin_1786211737710.txt`                                                                                    |
| P-121 | 2026-08-08 | 6cbe1ecf9 | 6488   |        | `attached_assets/Pasted--workspace-find-migrations-maxdepth-2-type-f-head-80-fi_1786202377262.txt`                                                                                    |
| P-122 | 2026-09-10 | fe2789e38 | 2555   |        | `attached_assets/Pasted--workspace-pg-dump-version-pg-dump-PostgreSQL-16-10-wor_1789043514201.txt`                                                                                    |
| P-123 | 2026-08-08 | 6cbe1ecf9 | 12861  |        | `attached_assets/Pasted--workspace-printf-s-n-large-project-paths-du-xhd2-docs-_1786202074102.txt`                                                                                    |
| P-124 | 2026-07-27 | 850b59d84 | 7641   |        | `attached_assets/Pasted-12821-Fix-RLS-enforce-platform-admin-federal-only-const_1785186647841.txt`                                                                                    |
| P-125 | 2026-09-01 | 2b73354be | 3622   |        | `attached_assets/Pasted-13126-Check-policy-data-and-security-work-What-Why-Inde_1788267566509.txt`                                                                                    |
| P-126 | 2026-07-16 | 9b7a4afe5 | 3201   |        | `attached_assets/Pasted-24-minutes-ago-6-actions-Proposed-1-task-Worked-for-48-_1784224772519.txt`                                                                                    |
| P-127 | 2026-05-28 | 762b442b6 | 2127   |        | `attached_assets/Pasted-A-couple-of-notes-from-watching-you-do-the-work-I-only-_1779976748070.txt`                                                                                    |
| P-128 | 2026-04-27 | 762b442b6 | 3716   |        | `attached_assets/Pasted-Act-as-a-senior-systems-architect-and-Conduct-a-deep-sc_1777251044023.txt`                                                                                    |
| P-129 | 2026-05-12 | 762b442b6 | 15690  |        | `attached_assets/Pasted-Activate-Jina-Reranker-Fix-Document-Chunk-Embeddings-Wh_1778624666364.txt`                                                                                    |
| P-130 | 2026-04-07 | 762b442b6 | 2161   |        | `attached_assets/Pasted-Because-I-do-not-have-a-traditional-software-engineerin_1775599084868.txt`                                                                                    |
| P-131 | 2026-04-07 | 762b442b6 | 2161   | P-130  | `attached_assets/Pasted-Because-I-do-not-have-a-traditional-software-engineerin_1775599139149.txt`                                                                                    |
| P-132 | 2026-08-11 | b3d9888d8 | 35950  |        | `attached_assets/Pasted-Block-0-Shared-library-run-once-collapses-60-of-the-boi_1786452609491.txt`                                                                                    |
| P-133 | 2026-08-11 | b3d9888d8 | 48539  |        | `attached_assets/Pasted-Block-0-Shared-library-run-once-collapses-60-of-the-boi_1786452891291.txt`                                                                                    |
| P-134 | 2026-06-04 | 762b442b6 | 2298   |        | `attached_assets/Pasted-ClamAV-sidecar-what-the-main-JAWN-agent-found-Root-caus_1780606378013.txt`                                                                                    |
| P-135 | 2026-09-17 | c53eebd7a | 17543  |        | `attached_assets/Pasted-Complete-high-level-capability-landscape-A-Public-acces_1789658726349.txt`                                                                                    |
| P-136 | 2026-07-25 | 4bdc284c1 | 2848   |        | `attached_assets/Pasted-Context-for-main-agent-Task-12619-state-transfer-What-t_1784946045532.txt`                                                                                    |
| P-137 | 2026-04-27 | 762b442b6 | 3483   |        | `attached_assets/Pasted-Copy-and-paste-the-following-prompt-directly-into-your-_1777324073296.txt`                                                                                    |
| P-138 | 2026-04-09 | 762b442b6 | 2086   |        | an `attached_assets/` text file                                                                                                                                                       |
| P-139 | 2026-04-09 | 762b442b6 | 2086   | P-138  | an `attached_assets/` text file                                                                                                                                                       |
| P-140 | 2026-04-09 | 762b442b6 | 2093   |        | `attached_assets/Pasted-Directive-Execute-Task-142-RBAC-Structural-Debt-Remedia_1775728940757.txt`                                                                                    |
| P-141 | 2026-04-09 | 762b442b6 | 3225   |        | `attached_assets/Pasted-Directive-Execute-Task-144-DB-Seeding-RBAC-Alignment-Yo_1775695848126.txt`                                                                                    |
| P-142 | 2026-06-08 | 762b442b6 | 2214   |        | `attached_assets/Pasted-Fix-actionable-TODO-items-found-in-ground-truth-audit-s_1780942935775.txt`                                                                                    |
| P-143 | 2026-07-04 | 762b442b6 | 5868   |        | `attached_assets/Pasted-Fix-alias-collision-crashing-mockup-sandbox-previews-of_1783174135631.txt`                                                                                    |
| P-144 | 2026-08-10 | 3ed610df9 | 2569   |        | `attached_assets/Pasted-Global-rules-apply-to-every-command-in-every-stage-Comp_1786374323852.txt`                                                                                    |
| P-145 | 2026-05-06 | 762b442b6 | 7385   |        | `attached_assets/Pasted-Good-catch-Here-s-the-corrected-version-RECONNAISSANCE-_1778077028950.txt`                                                                                    |
| P-146 | 2026-05-06 | 762b442b6 | 6757   |        | `attached_assets/Pasted-Good-instinct-Here-s-the-revised-version-RECONNAISSANCE_1778084093876.txt`                                                                                    |
| P-147 | 2026-01-21 | e6067d485 | 3086   |        | `attached_assets/Pasted-Graham-we-are-green-across-the-board-You-have-successfu_1769037032974.txt`                                                                                    |
| P-148 | 2026-03-30 | 762b442b6 | 3868   |        | `attached_assets/Pasted-Here-is-the-Domain-Driven-Design-DDD-Technical-Blueprin_1774831594105.txt`                                                                                    |
| P-149 | 2026-03-30 | 762b442b6 | 2523   |        | `attached_assets/Pasted-Here-is-the-prompt-adapted-specifically-for-the-Replit-_1774836009981.txt`                                                                                    |
| P-150 | 2026-04-07 | 762b442b6 | 4616   |        | `attached_assets/Pasted-Here-is-the-single-comprehensive-master-prompt-Because-_1775525015865.txt`                                                                                    |
| P-151 | 2026-06-05 | 762b442b6 | 3120   |        | `attached_assets/Pasted-Here-s-my-exact-status-Files-Created-Modified-in-This-S_1780684434906.txt`                                                                                    |
| P-152 | 2026-05-06 | 762b442b6 | 5611   |        | `attached_assets/Pasted-Here-s-the-build-prompt-for-459-grounded-in-the-exact-f_1778087999199.txt`                                                                                    |
| P-153 | 2026-09-11 | 1896c648a | 2344   |        | `attached_assets/Pasted-Human-identity-and-access-management-User-account-and-a_1789141212948.txt`                                                                                    |
| P-154 | 2026-04-10 | 762b442b6 | 3970   |        | `attached_assets/Pasted-I-have-just-completed-a-deep-sweep-of-your-Google-Drive_1775845712218.txt`                                                                                    |
| P-155 | 2026-04-04 | 762b442b6 | 2517   |        | `attached_assets/Pasted-Initialize-Task-93-in-Plan-Mode-Phase-10-2-Z3-Solver-DB_1775314553448.txt`                                                                                    |
| P-156 | 2026-04-04 | 762b442b6 | 2362   |        | `attached_assets/Pasted-Initialize-Task-94-in-Plan-Mode-Phase-11-1-Sovereign-Te_1775316470917.txt`                                                                                    |
| P-157 | 2026-04-04 | 762b442b6 | 2594   |        | `attached_assets/Pasted-Initialize-Task-95-in-Plan-Mode-Phase-11-2-NIST-AAL-Rou_1775317988137.txt`                                                                                    |
| P-158 | 2026-04-04 | 762b442b6 | 2354   |        | `attached_assets/Pasted-Initialize-Task-96-in-Plan-Mode-Phase-12-Sovereign-Layo_1775321841578.txt`                                                                                    |
| P-159 | 2026-04-04 | 762b442b6 | 9941   |        | `attached_assets/Pasted-Initialize-Task-97-in-Plan-Mode-The-JAWN-Atomic-Forensi_1775330954456.txt`                                                                                    |
| P-160 | 2026-04-07 | 762b442b6 | 20268  |        | `attached_assets/Pasted-JAWN-Master-Task-Plan-Tasks-105-114-Task-105-State-Agno_1775525601861.txt`                                                                                    |
| P-161 | 2026-06-10 | 762b442b6 | 14329  |        | `attached_assets/Pasted-JAWN-Session-Plan-Task-Queue-Execution-Order-Last-updat_1781066556330.txt`                                                                                    |
| P-162 | 2026-09-10 | 152b59f20 | 10897  |        | `attached_assets/Pasted-JAWN-development-access-matrix-Purpose-This-is-an-opera_1789076955897.txt`                                                                                    |
| P-163 | 2026-06-16 | 762b442b6 | 4030   |        | `attached_assets/Pasted-Layer-1-Hardcoded-TypeScript-parameter-tables-api-confi_1781649681347.txt`                                                                                    |
| P-164 | 2026-06-16 | 762b442b6 | 2309   |        | `attached_assets/Pasted-Must-fix-before-go-live-will-cause-failure-under-real-c_1781621180285.txt`                                                                                    |
| P-165 | 2026-04-07 | 762b442b6 | 2982   |        | `attached_assets/Pasted-Phase-1-Database-Foundation-Security-This-phase-must-ha_1775526195087.txt`                                                                                    |
| P-166 | 2026-04-01 | 762b442b6 | 2615   |        | `attached_assets/Pasted-Phase-5-0-Planning-Directive-Documentation-Alignment-Fr_1775061184329.txt`                                                                                    |
| P-167 | 2026-04-01 | 762b442b6 | 2432   |        | `attached_assets/Pasted-Phase-5-0-Planning-Directive-Electronic-Income-Verifica_1775046898505.txt`                                                                                    |
| P-168 | 2026-04-02 | 762b442b6 | 2248   |        | `attached_assets/Pasted-Phase-6-0-Planning-Directive-Global-Infrastructure-Orph_1775132078705.txt`                                                                                    |
| P-169 | 2026-04-02 | 762b442b6 | 2116   |        | `attached_assets/Pasted-Phase-6-4-Planning-Directive-Schema-Consolidation-Datab_1775173087754.txt`                                                                                    |
| P-170 | 2026-08-11 | b3d9888d8 | 3112   |        | `attached_assets/Pasted-Phase-E-Execution-Stages-14-17-Branch-first-set-euo-pip_1786452166151.txt`                                                                                    |
| P-171 | 2026-07-27 | 087b6e3ac | 3028   |        | `attached_assets/Pasted-Pre-start-briefing-for-Task-12766-read-before-touching-_1785187994880.txt`                                                                                    |
| P-172 | 2026-04-27 | 762b442b6 | 2459   |        | `attached_assets/Pasted-Prompt-4-Presentation-Layer-Extraction-and-Router-Align_1777331895213.txt`                                                                                    |
| P-173 | 2026-04-06 | 762b442b6 | 4679   |        | `attached_assets/Pasted-Prompt-for-Replit-Agent-I-have-reviewed-all-five-of-you_1775516864462.txt`                                                                                    |
| P-174 | 2026-04-06 | 762b442b6 | 4755   |        | `attached_assets/Pasted-Prompt-for-Replit-Agent-Planning-Mode-I-am-reviewing-th_1775514338378.txt`                                                                                    |
| P-175 | 2026-04-08 | 762b442b6 | 2022   |        | `attached_assets/Pasted-READ-ONLY-DIAGNOSTIC-MODE-Architectural-Halt-Status-Rep_1775656310562.txt`                                                                                    |
| P-176 | 2026-07-01 | 762b442b6 | 2503   |        | `attached_assets/Pasted-ReferenceError-selectedJurisdiction-is-not-defined-at-B_1782941055362.txt`                                                                                    |
| P-177 | 2026-08-09 | 6b48ce2b6 | 8782   |        | `attached_assets/Pasted-Retire-bespoke-CI-guards-and-ADR-as-code-What-Why-Two-r_1786310486958.txt`                                                                                    |
| P-178 | 2026-04-05 | 762b442b6 | 2008   |        | `attached_assets/Pasted-STOP-TEARDOWN-PLAN-DO-NOT-DELETE-THE-SWITCHERS-The-requ_1775402543685.txt`                                                                                    |
| P-179 | 2026-01-22 | a29bb4be3 | 3720   |        | `attached_assets/Pasted-SYSTEM-INSTRUCTION-INJECT-MARYLAND-VISUAL-IDENTITY-MISS_1769055026081.txt`                                                                                    |
| P-180 | 2026-01-21 | e91814aa9 | 2007   |        | `attached_assets/Pasted-SYSTEM-INSTRUCTION-JAWN-v5-3-DATABASE-UPGRADE-CURRENT-S_1769021739806.txt`                                                                                    |
| P-181 | 2026-07-27 | dafa5cde2 | 5989   |        | `attached_assets/Pasted-Show-less-Planning-file-conversion-and-API-fixes-Let-me_1785185856197.txt`                                                                                    |
| P-182 | 2026-03-30 | 762b442b6 | 2855   |        | `attached_assets/Pasted-Strategic-Analysis-of-the-Fix-Plan-1-The-Security-Parad_1774836329076.txt`                                                                                    |
| P-183 | 2026-05-06 | 762b442b6 | 3711   |        | `attached_assets/Pasted-TASK-469a-Fix-xmldom-xmldom-and-axios-CVEs-Scope-is-str_1778088433377.txt`                                                                                    |
| P-184 | 2026-05-13 | 762b442b6 | 3802   |        | `attached_assets/Pasted-TASK-469a-Fix-xmldom-xmldom-and-axios-CVEs-Scope-is-str_1778684403811.txt`                                                                                    |
| P-185 | 2026-05-13 | 762b442b6 | 3802   | P-184  | `attached_assets/Pasted-TASK-469a-Fix-xmldom-xmldom-and-axios-CVEs-Scope-is-str_1778684413892.txt`                                                                                    |
| P-186 | 2026-05-06 | 762b442b6 | 5650   |        | `attached_assets/Pasted-TASK-469b-Drizzle-orm-breaking-upgrade-This-is-a-dedica_1778088450528.txt`                                                                                    |
| P-187 | 2026-04-05 | 762b442b6 | 2863   |        | `attached_assets/Pasted-TASK-CLOSURE-REPORT-Task-97-Phase-13-Forensic-Audit-Rem_1775399842718.txt`                                                                                    |
| P-188 | 2026-04-07 | 762b442b6 | 2972   |        | `attached_assets/Pasted-Task-119-API-Infrastructure-Hardening-What-Why-Three-in_1775571035457.txt`                                                                                    |
| P-189 | 2026-04-08 | 762b442b6 | 2307   |        | `attached_assets/Pasted-Task-145-Remediate-Silent-Database-Fallbacks-and-SSR-Ex_1775681737688.txt`                                                                                    |
| P-190 | 2026-04-03 | 762b442b6 | 2105   |        | `attached_assets/Pasted-Task-88-in-Plan-Mode-Phase-7-4-Caseworker-Navigation-Si_1775255255179.txt`                                                                                    |
| P-191 | 2026-04-03 | 762b442b6 | 2105   | P-190  | `attached_assets/Pasted-Task-88-in-Plan-Mode-Phase-7-4-Caseworker-Navigation-Si_1775255275566.txt`                                                                                    |
| P-192 | 2026-04-03 | 762b442b6 | 2236   |        | `attached_assets/Pasted-Task-89-in-Plan-Mode-Phase-7-5-Cross-Route-Architecture_1775258952631.txt`                                                                                    |
| P-193 | 2026-04-03 | 762b442b6 | 2334   |        | `attached_assets/Pasted-Task-90-in-Plan-Mode-Phase-8-1-Backend-API-Hardening-Ad_1775260652036.txt`                                                                                    |
| P-194 | 2026-04-04 | 762b442b6 | 2437   |        | `attached_assets/Pasted-Task-91-in-Plan-Mode-Phase-8-2-API-Hardening-Expansion-_1775264463711.txt`                                                                                    |
| P-195 | 2026-04-04 | 762b442b6 | 2658   |        | `attached_assets/Pasted-Task-92-in-Plan-Mode-Phase-10-1-Database-Schema-Expansi_1775312163961.txt`                                                                                    |
| P-196 | 2026-04-06 | 762b442b6 | 5715   |        | `attached_assets/Pasted-Task-Comprehensive-System-Audit-Atomic-Self-Test-Nation_1775436547328.txt`                                                                                    |
| P-197 | 2026-04-05 | 762b442b6 | 3104   |        | `attached_assets/Pasted-Task-Plan-Backend-Database-Sanitization-Autonomous-Disc_1775431251126.txt`                                                                                    |
| P-198 | 2026-04-05 | 762b442b6 | 2603   |        | `attached_assets/Pasted-Task-Plan-Comprehensive-Frontend-Multi-Tenant-Sanitizat_1775419094728.txt`                                                                                    |
| P-199 | 2026-04-05 | 762b442b6 | 3419   |        | `attached_assets/Pasted-Task-Plan-Global-UI-Visual-Standardization-Autonomous-C_1775422433786.txt`                                                                                    |
| P-200 | 2026-06-07 | 762b442b6 | 10661  |        | `attached_assets/Pasted-The-Daimon-The-SNAP-Trolley-Problem-A-six-percent-payme_1780868826116.txt`                                                                                    |
| P-201 | 2026-08-10 | ebddebda2 | 422851 |        | `attached_assets/Pasted-The-overall-goal-is-to-establish-a-ground-truth-archite_1786405384932.txt`                                                                                    |
| P-202 | 2026-09-12 | 6ff2a40a6 | 2256   |        | `attached_assets/Pasted-The-remaining-real-issue-is-the-jawn-qc-editor-stack-go_1789213097294.txt`                                                                                    |
| P-203 | 2026-09-23 | 0cb999d83 | 2055   |        | `attached_assets/Pasted-The-senior-engineer-solution-is-not-to-choose-one-evide_1790171612492.txt`                                                                                    |
| P-204 | 2026-06-08 | 762b442b6 | 2120   |        | `attached_assets/Pasted-The-user-wants-me-to-ground-myself-in-the-source-code-a_1780890435184.txt`                                                                                    |
| P-205 | 2026-01-21 | fa673bea9 | 2470   |        | `attached_assets/Pasted-This-is-a-massive-win-The-Brain-Logic-and-Instincts-Ris_1769038909914.txt`                                                                                    |
| P-206 | 2026-01-21 | fa673bea9 | 2470   | P-205  | `attached_assets/Pasted-This-is-a-massive-win-The-Brain-Logic-and-Instincts-Ris_1769038913624.txt`                                                                                    |
| P-207 | 2026-01-21 | fa673bea9 | 2470   | P-205  | `attached_assets/Pasted-This-is-a-massive-win-The-Brain-Logic-and-Instincts-Ris_1769038963821.txt`                                                                                    |
| P-208 | 2026-01-21 | fa673bea9 | 2470   | P-205  | `attached_assets/Pasted-This-is-a-massive-win-The-Brain-Logic-and-Instincts-Ris_1769038985644.txt`                                                                                    |
| P-209 | 2026-08-25 | 09251e243 | 4110   |        | `attached_assets/Pasted-United-States-federal-baseline-us-aca-marketplace-aotc-_1787691252946.txt`                                                                                    |
| P-210 | 2026-05-13 | 762b442b6 | 3365   |        | `attached_assets/Pasted-When-tests-are-currently-failing-in-CI-shown-in-the-sys_1778679000537.txt`                                                                                    |
| P-211 | 2026-09-19 | 4541a4637 | 3204   |        | `attached_assets/Pasted-Yes-but-not-by-copying-the-old-compiled-code-into-every_1789778199489.txt`                                                                                    |
| P-212 | 2026-01-22 | 333b48b7d | 6063   |        | `attached_assets/Pasted-You-are-absolutely-right-to-pause-We-have-two-competing_1769054327104.txt`                                                                                    |
| P-213 | 2026-05-29 | 762b442b6 | 4622   |        | `attached_assets/Pasted-abawd-work-requirement-certification-code-review-Make-s_1780081569097.txt`                                                                                    |
| P-214 | 2026-06-20 | 762b442b6 | 14066  |        | `attached_assets/Pasted-added-1-package-in-3s-15-packages-are-looking-for-fundi_1781993429794.txt`                                                                                    |
| P-215 | 2026-06-20 | 762b442b6 | 8368   |        | `attached_assets/Pasted-orked-for-1-minute-Those-tasks-are-done-now-Ground-your_1781997137898.txt`                                                                                    |
| P-216 | 2026-09-14 | 4e396771c | 2334   |        | `attached_assets/Pasted-riority-order-Resolve-environment-authority-Confirm-why_1789386842616.txt`                                                                                    |
| P-217 | 2026-01-21 | e6067d485 | 2119   |        | `attached_assets/Pasted-scripts-final-system-check-ts-import-db-from-server-db-_1769037072230.txt`                                                                                    |
| P-218 | 2026-01-21 | e6067d485 | 2119   | P-217  | `attached_assets/Pasted-scripts-final-system-check-ts-import-db-from-server-db-_1769037106471.txt`                                                                                    |
