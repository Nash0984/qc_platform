# Stage 4: integrations review for qc-platform (2026-10-07)

Re-scoped from the JAWN-era coverage matrix to the product we are building: a white-label SNAP QC platform (Handbook 310 workflow plus predictive analytics) that reads from an eligibility system as a sidecar or embedded. Nothing below was run. This is a classification; the "ask first" column marks what needs your approval.

Three different things get called "integration", and they must not be mixed:
- **Build-time aid**: a skill or tool I use while building. Nothing ships.
- **Runtime component**: a third-party service the product calls in production. Adds a vendor, a data flow and a procurement question for every customer state.
- **Test target**: an outside system used only to prove our own code works (for example an identity provider to test our OIDC).

Hard limits that apply to all rows: no Firecrawl; Replit is read-only; no real case data, PII or FTI goes to any third party; no Agent subagents without your permission; hosting is decided later; any database is a new, separate Neon project (this excludes the Supabase connector for the product).

## A. Skills and plugins

| Item | Use for qc-platform | Type | Ask first? |
|---|---|---|---|
| writing-styles:plain-language | Finding letters, dispute and CAP notices, household verification requests, reviewer instructions. Pair with a runtime readability lint (the JAWN `plainLanguageCompliance` idea: grade level, jargon, passive voice) plus a meaning-preservation check | Build-time authoring; runtime lint is our own code | No |
| writing-styles:gov-uk-style | Same text, public-sector conventions. Adopt the structure (one idea per sentence, action first), not UK terms | Build-time | No |
| writing-styles:asd-ste100 | Controlled English for reviewer work instructions and Handbook-derived checklists, where an ambiguous step causes a wrong finding. It is a style discipline, not a legal standard | Build-time | No |
| design:accessibility-review | WCAG 2.1 AA audit of `web/src` (shell, auth, cases board, case review). Report defects with file and line; I do not redesign. Your hold on front-end design stays: this is an audit of existing code | Build-time | **Yes**, because it touches the front end |
| engineering:code-review | Independent correctness, tenancy and audit pass on qc-platform before each milestone. Run inline, not as a subagent | Build-time | No (inline) |
| code-modernization: business-rules-extractor | Same method that produced the 161 cards: Given/When/Then specs from JAWN source. Use for the engine and rule files not yet read | Build-time agent | **Yes** (spawns an agent) |
| code-modernization: test-engineer | Equivalence tests for any JAWN logic we re-implement (for example deadline math, tier tables) | Build-time agent | **Yes** |
| code-modernization: architecture-critic | Adversarial review of our sidecar/embedded design and tenant model | Build-time agent | **Yes** |
| code-modernization: legacy-analyst | Map the unread engine, hybrid gateway and 1,100+ portal files, if you want them read | Build-time agent | **Yes** |
| code-modernization: security-auditor | Deferred ("skip security checks for now") | Build-time | Hold |
| code-modernization: scaffolder, uplift-migrator, version-delta-analyst | Not needed: we are building new, not migrating a stack | None | No |
| data:statistical-analysis, data:validate-data | Sampling variance, regression estimator checks, recompute-before-report on any PER number | Build-time | No |
| engineering:testing-strategy, engineering:documentation | Test pyramid for gates HG-1..6; operations docs once hosting is chosen | Build-time | No |
| operations:risk-assessment, operations:compliance-tracking | A risk register for the verification debt; tracking pattern for CAP follow-ups | Build-time | No |
| finance:audit-support | Sample selection and deficiency classification vocabulary; useful for reviewing our own sampling module | Build-time | No |
| auth0 skill | Checklist comparison against our hand-built auth (MFA, sessions, token handling). Not a dependency | Build-time | No |
| Others in the 337 (SMB, marketing, hiring, tax prep, etc.) | No bearing | None | No |

## B. Connectors and MCP tools

| Connector | Candidate use | Type | Data leaves the workspace? | Decision |
|---|---|---|---|---|
| Context7 | Current docs for Fastify 5, zod, React 19, Vite, Tailwind, shadcn, PGlite, WebAuthn libraries | Build-time | Library names only | **Use now** |
| Legal Data Hunter | Verify every CFR/statute citation against primary text (`resolve_reference`, `get_document`). Earlier run returned only a snippet for 273.2, so confirm full text against eCFR | Build-time | Citation strings only | **Use now** for the verification debt list |
| USAFacts | Congress.gov bill text for H.R.1 §10105, FNS-adjacent federal data, Treasury/USAspending context. Not a substitute for FNS QC tables | Build-time | Query strings only | **Use now**, read-only |
| CourtListener | Case law on SNAP QC penalties or fair-hearing timing, if a rule depends on a ruling | Build-time | Query strings only | Optional, on demand |
| Scite | Check the Giannella FNS QC micro-data work and any literature cited in model cards; find retractions | Build-time | Query strings only | Optional |
| DeepL | Translate notice templates for language access | Runtime candidate | Template text (no PII) | **Ask first.** Output stays `machine_draft` until a named human reviewer signs; never ship machine text as reviewed |
| Extend | Parse, classify, extract case-file documents (pay stubs, leases) | Runtime candidate | Documents (PII/FTI in production) | **Ask first.** Evaluate on synthetic documents only; real case data needs a customer agreement and a FedRAMP/hosting decision |
| LlamaParse | Same role as Extend; also useful as an independent second parse to compare with our own pipeline | Runtime candidate / test target | Documents | **Ask first.** Same limits as Extend. Pick at most one vendor for runtime, or build locally |
| PDF.net | Merge and compress PDFs for arbitration evidence packets | Runtime candidate | Documents | **No.** Packet assembly is core and handles case files; build it in-house |
| Postman | Generate an OpenAPI-based collection and a mock of the intake API, so an IES vendor can build an adapter before we have their spec | Build-time / customer-facing | Our API shape only | **Ask first** (creates a workspace in your account) |
| Auth0 | Test our OIDC and SAML (currently untested) against a real IdP. Customers will use their own IdPs, so it is a test target, not a dependency | Test target | Test users only | **Ask first** (needs a tenant) |
| Sentry | Production error monitoring once hosting exists; must scrub PII before send | Runtime candidate | Error payloads | Hold until hosting; design the scrub hook now |
| Twilio | The connector exposes documentation search only (2 tools). Real SMS needs the Twilio API in the product | Runtime candidate | Phone numbers, message text | Hold. Need to know whether QC contacts households by text at all |
| Gmail | Your personal mailbox. Not a delivery channel for the product (real email needs a transactional provider chosen with hosting) | None | — | **No** |
| Supabase, Railway, Vercel, Cloudflare | Hosting is decided later; any DB is a separate Neon project | None for now | — | Hold. Supabase excluded as a DB |
| Figma, Mobbin, v0, Lovable, Wix | Front-end design is on hold until you send updated screens | None for now | — | Hold |
| Mermaid Chart | Validate diagrams in docs | Build-time | Diagram text | Optional |
| Google Drive / Docs / Sheets | Source documents already read; no product role | Build-time | — | As needed |
| Firecrawl | Excluded by your instruction | — | — | **Never** |
| TinyFish, Hugging Face, Lawve, Notion, Calendar, Expo, NPI, Otter, Plaud, Indeed, ZipRecruiter, Vibe Prospecting, Idiolect, TurboTax | No bearing on QC | None | — | No |
| Replit | Read-only; never ask the Replit agent | Source reading only | — | Read-only |

## C. Build vs integrate (product view)
- **Own code, not a vendor**: sampling, 115-day clock, dispute workflow, evidence packet assembly, CAP state machine, cost-share view, audit chain, HITL gates. These are the product.
- **Own code with a vendor option**: document parsing (local first; Extend or LlamaParse as an adapter behind one interface), translation (DeepL adapter, human-review gate in our workflow), SMS/email (adapter; provider chosen with hosting).
- **Customer-supplied**: identity provider (OIDC/SAML), eligibility-system extract, state sampling plan, FNS-380-1 layout, SNAP-QCS connection.
- **Rule for every adapter**: off by default, tenant-configurable, no PII to a vendor without a recorded customer decision, output labelled by provenance (`machine_draft`, `unvalidated_prior`).

## D. Questions that need your answer (nothing was assumed)
1. May I run Legal Data Hunter and USAFacts now to close the citation-verification list? (Query strings only.)
2. May I run the WCAG audit on `web/src` as a read-only report, given the front-end design hold?
3. May I spawn the code-modernization agents (business-rules-extractor first, on the unread engine and rule files)?
4. May I send non-PII notice template text to DeepL to test the language-access path?
5. Do you want a document-parser evaluation on synthetic documents with Extend and LlamaParse, or local parsing only?
6. Postman workspace for an intake-API mock: create one in your account, or skip?
7. Auth0 tenant: do you have one to use as a test IdP for OIDC and SAML?
8. Does a QC reviewer ever text or email a household in your target states? That decides whether Twilio or email delivery belongs in scope at all.
