# Capability coverage matrix: what is available and what bears on JAWN

Prepared 2026-10-06 during the JAWN code review. Scope: every installed skill, every connector tool family, and the built-in tools.

## How this was decided

- **337 unique skills** were read in full by script (56,977 lines). The 42 `.skill` files on disk are packaged copies of folders already read. An earlier statement of "379 skills" double-counted those copies.
- Each skill was classified by its purpose against what JAWN actually needs (a benefits and tax platform on TypeScript, Express, React and PostgreSQL), not by keyword score alone: keyword scoring over-weights words like "benefit" and "tax".
- **Direct** means it matches work I am doing or should be doing on this codebase. **Partial** means a transferable method, checklist or standard even though the product is different. **None** means the skill's purpose has no use here.
- Safety net: the full text of all 191 "none" skills was searched again for strong relevance terms (SNAP, Medicaid, RLS, audit log, idempotency, OWASP, WCAG, HIPAA, PII, CSRF, React, TypeScript and similar). 36 matched; all were incidental (the verb "express" or "react", a TypeScript example), so none changed category.
- Limits: the reading was by script and judgment, not a manual line-by-line read of 337 files. Disagreements are expected and easy to change.

## Totals

| Level | Skills |
| --- | --- |
| Direct | 31 |
| Partial | 115 |
| None | 191 |
| Total | 337 |

## A. Direct (and whether I have applied it)

| Skill | Why it bears | Applied so far |
| --- | --- | --- |
| (examples):docs | The register is a Doc; its rules for creating and editing | partial (Docs tool used directly) |
| code-review-pr:code-review | Parallel review with confidence scoring and false-positive taxonomy; verification pass I have not done at scale | partial (no independent verification pass at scale) |
| data:explore-data | Profile a dataset; used ad hoc on the 466k-path census | partial (census, ad hoc) |
| data:sql-queries | Correct SQL across dialects incl. Postgres; for RLS and audit queries | no |
| data:statistical-analysis | Sampling, outliers, hypothesis tests; QC sampling and PER statistics (P-12) | no |
| data:validate-data | QA before sharing: recompute, spot-check; used informally for my counts | partial (recomputed my counts) |
| design:accessibility-review | WCAG 2.1 AA audit; portal pages and the ADA deadline service; not yet done | no |
| design:ux-copy | Error messages, empty states, confirmations; portal copy and notices | no |
| engineering:architecture | ADR format; ADRs were removed as stale, so a reset is needed | no |
| engineering:code-review | Security/performance/correctness lens; used, not its output format | partial (lens, not format) |
| engineering:debug | Structured debugging; used ad hoc for harness and import failures | partial (harness failures) |
| engineering:deploy-checklist | Pre-release verification; maps to release-certification governance | no |
| engineering:documentation | Runbooks, README, architecture docs; stale comments problem | no |
| engineering:incident-response | Triage and blameless postmortem; for audit-failure and FTI incident handling | no |
| engineering:system-design | Service boundaries and API design; mixed-application structure | no |
| engineering:tech-debt | Priority = (Impact+Risk) x (6-Effort); used | yes (priority formula) |
| engineering:testing-strategy | Test pyramid, security-boundary tests; JAWN tests mock-heavy (P-19) | partial (concepts only) |
| finance:audit-support | SOX-style control testing, sample selection, deficiency classification; to classify audit-log findings | no |
| legal:compliance-check | Regulation, approval and risk-area surfacing; IRS 1075, MARS-E, ADA, Privacy Act mapping not yet done | no |
| modern-web-guidance:modern-web-guidance | States itself mandatory for client-side JS/HTML/CSS; portal is React and I skipped it | no |
| modernize:modernize-assess | Inventory, complexity, debt, CWE-tagged scale; used (relative scale, CWE tags) | partial (CWE tags, relative scale) |
| modernize:modernize-extract-rules | Cited rule cards for money/regulatory logic; JAWN hard-codes policy numbers outside DB (O-05, S-06) | no |
| modernize:modernize-harden | SAST, dependency, secrets scan with refutation; partly used (npm audit, execution) | partial (execution + refutation; no SAST) |
| modernize:modernize-map | Real route/middleware/call graph from code; replaces my regex route counts (R-04 coverage) | no |
| modernize:modernize-preflight | Environment readiness (toolchain, source completeness); matches the missing-workspace problem | partial (environment check done ad hoc) |
| modernize:modernize-status | Where am I in the workflow, artifact staleness, secrets hygiene | no |
| operations:compliance-tracking | Tracking requirements and audit readiness; matches governance catalog | no |
| operations:risk-assessment | Likelihood x impact register with mitigations; findings are not yet in a risk register | no |
| operations:runbook | Operational runbooks; docs/OPERATIONS.md and migration README | no |
| writing-styles:gov-uk-style | Public-facing government content standards; applicant-facing pages | no |
| writing-styles:plain-language | Plain Writing Act rules; notices, portal text, plain-language compliance service | no |

## B. Partial (transferable method, checklist or standard)


### cockroachdb (24)

| Skill | What transfers |
| --- | --- |
| analyzing-schema-change-storage-risk | Estimate storage before index builds |
| auditing-cis-benchmark | Benchmark-driven audit method; CIS PostgreSQL analog |
| auditing-cloud-cluster-security | Six-dimension posture checklist (network, authN, authZ, encryption, audit logging, backup) |
| auditing-table-statistics | Stale statistics; PostgreSQL ANALYZE analog |
| benchmarking-transaction-patterns | Fair benchmark method |
| cockroachdb-sql | SQL anti-patterns (PK, sequential ids); partly Postgres-compatible |
| configuring-audit-logging | What security events to capture; pgaudit analog (P-01..P-04) |
| configuring-ip-allowlists | Allowlist hardening |
| configuring-log-export | Export audit logs off-box |
| configuring-sso-and-scim | SSO/SCIM lifecycle concepts; identity administration |
| designing-application-transactions | Retry, idempotency, set-based writes, pooling, keyset pagination; applies to Postgres (S-01, O-05) |
| enabling-cmek-encryption | Customer-managed keys; compare with env-key KMS (I-01) |
| enforcing-password-policies | Password policy parameters |
| hardening-user-privileges | Least-privilege audit of DB roles; jawn_iee_runtime/app/migrations roles |
| managing-certificates-and-encryption | Cert and key rotation lifecycle |
| managing-cluster-settings | Settings audit method |
| managing-tls-certificates | TLS/mTLS troubleshooting |
| monitoring-background-jobs | Failed/paused job surfacing; JAWN background jobs |
| preparing-compliance-documentation | SOC2/HIPAA evidence structure |
| profiling-statement-fingerprints | Slow-statement ranking; pg_stat_statements analog |
| profiling-transaction-fingerprints | Retry/contention analysis |
| provisioning-cluster-for-production | Production go-live checklist |
| reviewing-cluster-health | Health-check structure |
| triaging-live-sql-activity | Find runaway queries; pg_stat_activity analog |

### (examples) (11)

| Skill | What transfers |
| --- | --- |
| artifact-emulator | Preview an artifact the way a person sees it |
| built-in-browser | Same as above, in-app browser |
| chrome-browser | Driving a real browser would allow portal tests; not available here |
| deep-research | Multi-source research; verifying citations (V-88, V-94) |
| doc-coauthoring | Co-author documentation with the owner |
| google-workspace | Drive/Docs work; ADR docs live on Drive |
| internal-comms | Status and incident updates |
| learn | Teach concepts; owner asks for plain explanations of AI-built code |
| mcp-builder | Building MCP servers; none in repo yet |
| skill-creator | Package the review method as a reusable skill |
| web-artifacts-builder | Interactive finding/census explorer |

### (public) (8)

| Skill | What transfers |
| --- | --- |
| docx | Word deliverables of the register |
| file-reading | Router for reading uploads; used implicitly |
| frontend-design | Distinct UI design; portal is a 533-page app |
| pdf | PDF deliverables; JAWN also fills PDF forms |
| pdf-reading | Read PDFs; documents and evidence |
| pptx | Briefing deck for owner/partners |
| product-self-knowledge | Facts about Anthropic products if the app calls Claude |
| xlsx | Spreadsheet deliverables (matrices, risk register) |

### product-management (7)

| Skill | What transfers |
| --- | --- |
| competitive-brief | Analog research exists in research/ |
| metrics-review | KPI review; PER dashboards |
| roadmap-update | Re-prioritize roadmap |
| sprint-planning | Plan remediation capacity |
| stakeholder-update | Updates for owner and partners |
| synthesize-research | Synthesize research notes |
| write-spec | Spec for each fix |

### writing-styles (6)

| Skill | What transfers |
| --- | --- |
| asd-ste100 | Unambiguous procedure writing; runbooks, work-requirement notices |
| business-writing | Decision briefs for the owner |
| corporate-communication | Change communication |
| google-dev-docs | Developer documentation style; README and docs |
| orwells-rules | Cut dead metaphors and jargon; stale comments and jargon rules |
| scott-adams | Short punchy sentences; reading level |

### data (6)

| Skill | What transfers |
| --- | --- |
| analyze | Question-driven analysis; used ad hoc |
| build-dashboard | Self-contained HTML dashboard; findings and census explorer |
| create-viz | Charts; could visualize findings by lineage and severity |
| data-context-extractor | Capture tribal knowledge about a data warehouse; owner says AI-built schema is confusing |
| data-visualization | Chart design guidance |
| write-query | Optimized SQL; overlaps sql-queries |

### legal (5)

| Skill | What transfers |
| --- | --- |
| legal-response | Templated replies with escalation checks for DSAR and litigation hold; JAWN has legal hold (P-10) |
| legal-risk-assessment | Severity x likelihood with escalation criteria; could rank findings |
| review-contract | Clause review against a playbook; DSA templates and partner agreements |
| signature-request | Pre-signature checklist; JAWN e-signature flow (S-02) |
| vendor-check | Agreement status across systems; partner/DSA tracking |

### operations (5)

| Skill | What transfers |
| --- | --- |
| change-request | Change records with rollback; migrations and releases |
| process-doc | SOP/RACI for processes; HITL review and notice vault |
| process-optimization | Bottleneck analysis; document review workflow |
| status-report | Status with risks; owner updates |
| vendor-review | Vendor/dependency evaluation; unmaintained speakeasy and zxcvbn |

### small-business (5)

| Skill | What transfers |
| --- | --- |
| build-agent | Turn a repeated task into a reusable skill |
| contract-review | Plain-English clause review; DSA and partner agreements |
| grant-rfp-writer | Funding proposals (non-code) |
| report-builder | Repeatable KPI reports |
| seo-ai-visibility | Crawlability, llms.txt, structured data for public pages |

### web-copy (4)

| Skill | What transfers |
| --- | --- |
| copy-diagnose | Diagnose public page copy |
| copy-edit | Edit copy with claims locked |
| copy-proof-check | Claims vs evidence ledger; the code and UI claim things like "100% caseload scan" |
| page-copy | Draft landing/about pages |

### modernize (4)

| Skill | What transfers |
| --- | --- |
| modernize-brief | Phased remediation plan; JAWN is greenfield so brief is a plan shape, not a migration |
| modernize-reimagine | Greenfield rebuild method; relevant to the cross-product leftovers (jawn-benefits-api, e-file in IEE) |
| modernize-transform | Behavior-equivalence tests when rewriting a module; for rewriting legacy-layer files |
| modernize-uplift | Same-stack version uplift; TS 5.9 vs 6.0 split, Express 4 to 5 |

### design (4)

| Skill | What transfers |
| --- | --- |
| design-critique | Usability and hierarchy feedback on portal screens |
| design-system | Token/naming audit; portal design-tokens and jawn-tokens.css |
| research-synthesis | Synthesize applicant feedback |
| user-research | Applicant research planning |

### enterprise-search (4)

| Skill | What transfers |
| --- | --- |
| knowledge-synthesis | Merge multi-source findings with attribution |
| search | Cross-source search; Drive and Notion |
| search-strategy | Decompose questions across sources; Drive, Replit, repo |
| source-management | Which sources are connected and in what order |

### sanity-plugin (4)

| Skill | What transfers |
| --- | --- |
| content-modeling-best-practices | References vs embedded, separation of concerns; schema design |
| sanity-migration | Migration discipline: extract, transform, validate, cutover |
| sanity-studio-upgrade | Method: inspect installed versions and report only applicable breaking changes |
| seo-aeo-best-practices | Public-page metadata, structured data, AI-answer readiness |

### writing-quality (3)

| Skill | What transfers |
| --- | --- |
| business-writing-intent-enforcer | Memos/specs with decisions and evidence |
| claim-boundary-checker | Separates supported from unsupported claims; applicable to my own register and to code comments |
| writing-quality-router | Chooses degree of editing |

### brightdata-plugin (3)

| Skill | What transfers |
| --- | --- |
| live-research | Cited research briefs (needs Bright Data account) |
| rag-pipeline | Retrieval pipeline design; JAWN has pgvector policy chat |
| seo-audit | Technical SEO audit of public pages |

### coderabbit (2)

| Skill | What transfers |
| --- | --- |
| autofix | Applies PR review threads from GitHub; no PR workflow seen (Replit app) |
| code-review | Needs CodeRabbit CLI/account and repo checkout; cannot run here |

### figma (2)

| Skill | What transfers |
| --- | --- |
| figma-generate-diagram | Mermaid diagram constraints for architecture diagrams |
| figma-generate-library | Design-system token architecture |

### finance (2)

| Skill | What transfers |
| --- | --- |
| reconciliation | Reconcile sources and categorize differences; DB reconciliation work already in docs/operations |
| sox-testing | Sample selection and workpapers; could test audit-log populations |

### productivity (2)

| Skill | What transfers |
| --- | --- |
| memory-management | Two-tier memory; mirrors the repo .agents/memory approach |
| task-management | TASKS.md approach; repo uses .local/tasks |

### auth0 (1)

| Skill | What transfers |
| --- | --- |
| auth0 | Auth best-practice reference (MFA, sessions, tokens, RBAC); JAWN hand-rolls auth, so a comparison checklist |

### base44 (1)

| Skill | What transfers |
| --- | --- |
| base44-troubleshooter | Diagnose production issues from function logs; JAWN keeps workflow logs |

### customer-support (1)

| Skill | What transfers |
| --- | --- |
| kb-article | Applicant help content |

### engineering (1)

| Skill | What transfers |
| --- | --- |
| standup | Status summaries from activity; for owner progress updates |

## C. None (read, and no bearing found)

Grouped by plugin; the reason applies to every skill in the group unless a skill-specific reason is given.


**small-business (39).** Owner-of-a-small-business workflows (payroll, CRM, ads, inventory); JAWN is a public-benefits platform.

ad-manager, ap-processor, brand-style, build-connector, business-pulse, call-list, canva-creator, cash-flow-snapshot, close-month, content-strategy, crm-autopilot, grow-pipeline, growth-pulse, hiring-screener, inbox-manager, inventory-planner, invoice-chase, job-post-builder, lead-finder, lead-triage, marketing-monday, monday-brief, month-end-prep, outreach-composer, pay-the-bills, payroll-prep, plan-payroll, proposal-builder, reactivate, report-pack, restock, review-reputation, smb-onboard, smb-router, social-content-engine, speed-to-lead, tax-prep, tax-season-organizer, ticket-deflector


**sales (36).** Revenue pipeline and CRM workflows; no sales motion in JAWN.

account-context, account-plan, account-research, account-tiering, call-prep, call-summary, close-plan, competitive-intelligence, create-an-asset, crm-hygiene-check, customer-health, customer-voice, daily-briefing, deal-advance-gap, deal-review, deal-signals, deal-slip-scenario, draft-outreach, end-of-day, expansion-whitespace, forecast, handle-objection, inbox-sweep, lead-triage, log-activity, pipeline-review, renewal-radar, rep-context, route-lead, schedule-meeting, setup, stakeholder-map, team-pipeline, update-opportunity, weekly-wrap, win-loss-review


**(examples) (22).** Consumer errands or creative tools (groceries, refunds, art, GIFs, expenses).

algorithmic-art, benepass-reimbursement, brand-guidelines, call-to-book, cancel-unsubscribe, canvas-design, computer-use, event-planning, file-expenses, file-form, financial-calculator, grocery-shopping, hire-help, import-memory, meal-delivery, morning, paint, prescription-refill, return-refund, setup-writing-style, slack-gif-creator, theme-factory


**brightdata-plugin (18).** Web scraping/proxy product needing a Bright Data account; web_search/web_fetch cover the need.

agent-onboarding, brand-listening, brd-browser-debug, bright-data-best-practices, bright-data-mcp, brightdata-cli, brightdata-proxy, brightdata-sdk, brightdata-sdk-js, competitive-intel, data-feeds, design-mirror, discover-api, price-comparison, scrape, scraper-builder, scraper-studio, search


**figma (12).** Operates on Figma files; no Figma design files involved.

figma-code-connect, figma-create-new-file, figma-design-to-code, figma-generate-design, figma-generative-plugins, figma-implement-motion, figma-shaders, figma-swiftui, figma-use, figma-use-figjam, figma-use-motion, figma-use-slides


**cockroachdb (10).** CockroachDB-only operations (ranges, multi-region, molt migration, cluster upgrade/capacity); JAWN runs PostgreSQL.

analyzing-range-distribution, configuring-private-connectivity, designing-multi-region-applications, managing-cluster-capacity, molt-fetch, molt-replicator, molt-verify, performing-cluster-maintenance, setting-up-local-cluster, upgrading-cluster-version


**writing-styles (8).** Novelty voice or press style; no bearing on code or product text.

bob-ross, jack-sparrow, journalism-ap, paddington, shrek, ted-lasso, winnie-the-pooh, yoda


**sanity-plugin (8).** Sanity CMS specific; JAWN does not use Sanity.

content-experimentation-best-practices, deploy-schema, portable-text-conversion, portable-text-serialization, sanity, sanity-best-practices, sanity-review, typegen


**writing-process (5).** Cover letters, proposals, speeches; not code or product text.

cover-letter, extend, proposal, speech, workflow


**finance (5).** Accounting entries; no bearing.

close-management, financial-statements, journal-entry, journal-entry-prep, variance-analysis


**pdf-viewer (5).** Interactive PDF viewer/annotator; no PDF review workflow.

annotate, fill-form, open, sign, view-pdf


**customer-support (4).** Support-desk ticket handling; JAWN has no ticket desk in the repo.

customer-escalation, customer-research, draft-response, ticket-triage


**base44 (3).** Base44 platform specific.

base44-cli, base44-sandbox, base44-sdk


**legal (3).** Daily legal-team briefing across email/calendar/CLM; no legal department workflow.

brief, meeting-briefing, triage-nda


**cowork-plugin (2).** Authoring Claude plugins.

cowork-plugin-customizer, create-cowork-plugin


**product-management (2).** Product discovery brainstorming; no product discovery in scope.

brainstorm, product-brainstorming


**productivity (2).** Personal task dashboard.

start, update


**writing-quality (1).** Prose humanizing; not a code concern.

writing-enforcer


**web-copy (1).** Brand voice capture; no brand-voice task.

voice-profile


**design (1).** Design-to-engineering specs from Figma; no design files in play.

design-handoff


**enterprise-search (1).** Daily activity digest of chat/email; no bearing.

digest


**learn-with-coursera (1).** Course recommendation.

learn-with-coursera


**modern-web-guidance (1).** Chrome extension building; none in repo.

chrome-extensions


**operations (1).** Team utilization planning; solo owner.

capacity-plan


## D. Connectors

| Connector (tools) | Bearing | Why | Run status |
| --- | --- | --- | --- |
| Replit (12) | DIRECT | Source of the real repository. | Ran: list_apps, list_app_files, read_app_file. Not run: ask_question, update_app_using_prompt, create_app_from_prompt, publish_app (they start the Replit agent or change the app; need your approval). |
| Google Drive (11) | DIRECT | ADR documents, manifests, package files. | Ran: search_files, read_file_content. |
| Claude Docs (5, plus batch, guide, update) | DIRECT | The findings register is a Doc. | Ran: update (inserts). |
| Context7 (2) | DIRECT | Version-specific library documentation for Express, Drizzle, Zod, pnpm. | Ran: resolve-library-id and query-docs for Express (async handlers need a wrapper in Express 4; Express 5 forwards rejections). Not yet run for Drizzle, Zod, React Query. |
| Legal Data Hunter (7) | DIRECT | Primary legal text for citations (V-88, V-94, V-101); eCFR is covered. | Ran: resolve_reference (7 CFR Part 273 resolved) and search (found 7 CFR 273.2 but only the section's opening snippet). Not yet run: get_document for the filing-date paragraph. |
| USAFacts Government Data (4) | PARTIAL | 24 read-only government sources: CMS Medicaid, Census ACS and PUMS, Congress.gov bills, .gov web search, USAspending, Treasury. | Ran: list_sources. Not yet queried. |
| CourtListener (19) | PARTIAL | Case law and citation checking (appeals, client rights, Privacy Act, ADA). | Not run. |
| Scite (24) | PARTIAL | Literature with citation context for the predictive-model and QC claims. | Not run. |
| Neon (114) | PARTIAL | A disposable PostgreSQL with branching could run the migration journal and RLS tests. | Not run: creating projects writes to your account; needs your approval. |
| Postman (41) | PARTIAL | API collections and contract tests from the OpenAPI registry. | Not run: needs your workspace. |
| LlamaParse (27) | PARTIAL | Independent document parsing and classification to compare with the intake pipeline. | Not run. |
| DeepL (9) | PARTIAL | Translation quality check of the 13 locale files (language access). | Not run: sends text to a third party. |
| PDF.net (21) | PARTIAL | PDF form fill and conversion for tax forms (8879). | Not run: third-party app, opt-in required. |
| Twilio (2) | PARTIAL | Documentation search for SMS webhook signature validation. | Not run. |
| Expo (39) | PARTIAL | Mobile app artifact (jawn-benefits-mobile): builds, crashes, docs. | Not run: needs the project. |
| Mobbin (3) | PARTIAL | UI pattern references for portal screens. | Not run. |
| MindMap (1) | PARTIAL | Render the product and authority structure. | Not run. |
| Firecrawl (8), TinyFish (23) | PARTIAL | Fetching agency pages and papers; mostly redundant with web_search and web_fetch. | Not run. |
| Lawve AI (9), plus CoCounsel Legal and Paxton Legal Research (listed, not exposed as tools here) | PARTIAL | Legal research assistance. | Not run. |
| Vercel (237) | NONE for now | No deployment target chosen (not Replit); documentation search could matter later. | Not run. |
| Figma (41) | NONE for now | No Figma files identified. | Not run. |
| Notion (45) | NONE for now | No evidence that project documents live there. | Not run: personal workspace. |
| Gmail (29), Google Calendar (9), Superhuman Mail | NONE | Personal inbox and calendar; no code bearing. | Not run on purpose. |
| Lovable (42), v0 (44), Wix (27), Base44 | NONE | App builders for other apps. | Not run. |
| Indeed (4), ZipRecruiter (1), Vibe Prospecting (14), Helium 10 | NONE | Hiring, sales prospecting, e-commerce. | Not run. |
| Otter.ai (3), Plaud (5) | NONE | Meeting transcripts; none relevant to the code. | Not run. |
| NPI Registry (3) | NONE | Provider identifier lookup; no provider-enrolment feature seen. | Not run. |
| Zapier, Cloudflare Developer Platform, Candid, GovTribe, ChangeThisFile, Idiolect, Blaze SQL | NONE | Listed as connected for artifact use; not exposed as tools in this chat. | Not read: no tool definitions available to me. |

## E. Built-in tools

| Tool | Bearing | Note |
| --- | --- | --- |
| bash, view, create_file, str_replace | DIRECT | Used throughout (analysis, harness, files). |
| web_search, web_fetch | DIRECT | Used earlier; needed to verify citations and versions. |
| present_files, Artifact (publish) | PARTIAL | Files were presented; publishing the register or a findings explorer as a hosted page has not been done. |
| Visualizer (read_me, show_widget) | PARTIAL | Not used: could draw the route and authority map, the census treemap, the severity by lineage chart. |
| chart_display | PARTIAL | Not used: simple charts of finding counts. |
| conversation_search, recent_chats, read_conversation | DIRECT | Used in earlier sessions to recover context. |
| memory_* tools | DIRECT | Memory is maintained in the background. |
| ask_user_input, suggest_research, show_recommendation_cards | PARTIAL | Not used: a recommendation card for Claude Code is relevant, since the real repo, pnpm and tests need a coding environment. |
| message_compose | PARTIAL | Not used: could draft the instruction to the Replit agent or to the owner's advisers. |
| tool_search, search_mcp_registry, suggest_connectors | DIRECT | Used for discovery. |
| image_search, places_*, recipe_display, fetch_sports_data, calendar/event tools, alarm and timer tools, user_location, user_time | NONE | No bearing on the codebase. |
