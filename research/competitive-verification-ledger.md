# Competitive assessment verification ledger

Checked on November 11, 2026. This ledger supports the complete written assessment and its findings-to-product plan. It records what was actually examined, repaired and tested; it is not a production approval or a claim that synthetic tests prove agency outcomes.

## Product and revision boundary

- **Assessed product:** QC Platform, repository `Nash0984/qc_platform`. JAWN QC, JAWN IEE and the other named sibling products remain separate.
- **Known import baseline:** `a648c15854a1ece720727159fc4665a963f85633`, previously verified in this workspace.
- **Local baseline before the current manual-design integration:** checkout `29ffea662f73d17de3efca68e00a3516e76db77a`.
- **Baseline source tree identifiers:** server `c9ee921f64f0685c351f729f9fb220d4372ce38d`; portal `ca7d012c313b6368e92e99ecc6c156c7048b6bda`; ML pipeline `e1192fce6873cc41906b73b0c66671f401c3db69`. These identify the pre-improvement code independently of later report-only checkpoints.
- The configured `origin/main` is an internal mirror; read-only `git ls-remote` returned the imported revision `a648c15854a1ece720727159fc4665a963f85633`. Application code `HEAD` is `d605b31cdedf801409908c7721b84c933fe98e2f`, 43 commits after the import; the current upstream GitHub main for QC Platform remains unverified.
- The focused sibling-source review separately verified public `Nash0984/jawnarch` main at `a68b9b4f2b2729495d70ad7beb16fdc8c4d61e89` using public GitHub metadata and read-only `git ls-remote`; a shallow checkout was used to inspect selected files. It was not installed, run, or copied into this project.
- **Changes assessed after the pre-improvement baseline:** reviewer guidance; PDF-browser selection and tests; Replit runtime setup; production-refusal test environment; source-quote fingerprints; development test tools; authenticated UI checks; the live manual/chat screen, responsive styling, browser checks, federation return-path regression test, and report rebuild. The current code head also adds a per-agency/list advisory transaction lock to second-look settings approval and a concurrency regression test. No rule value, quoted passage, eligibility calculation, model-promotion evidence gate, sampling boundary, authentication boundary, database, or account record was changed by that lock.
- No sibling source, database, credentials or sessions were transferred. The existing narrow Apache-2.0 BGL helper remains the only BGL adaptation described here.

## Current remote-source verification

The configured Replit `origin` remote is an internal mirror; `git ls-remote --heads origin main` returned `a648c15854a1ece720727159fc4665a963f85633`, matching the known import commit. The assessed application-code commit `d605b31cdedf801409908c7721b84c933fe98e2f` descends from that revision and is 43 commits ahead. The Replit GitHub connector did not return a usable connection for this session, so QC Platform's upstream GitHub main was not verified. Separately, public GitHub API and `git ls-remote` verified current `Nash0984/jawnarch` main at `a68b9b4f2b2729495d70ad7beb16fdc8c4d61e89`.

The mirror result is not an independent current-GitHub-main check for QC Platform. The JAWN revision is current as of the verification date, but only selected model-approval, tenant/product binding, and Clerk identity files/tests were inspected; the sibling app was not installed or run. Its root package metadata says MIT, GitHub reports no detected repository license, no root `LICENSE` was found, and the JAWN QC artifact is package-private without its own license declaration. No sibling code was copied. These observations do not establish an absence of other sibling capabilities or a legal determination.

## Primary sources refreshed

| Source | Check and resulting use |
|---|---|
| Maximus Accuracy Assistant and SNAP pages | Full current pages retrieved. Explicit Compliance Chat, Case Navigator and Automated QA bundle, risk/policy/case functions and advertised procurement availability credited. No independent comparative accuracy result inferred. Saved in `research/sources/verification-maximus-current.md` and `verification-maximus-snap-current.md`. |
| Gainwell SNAP Integrity announcement | Full page retrieved; date displayed as December 11, 2025. Predictive/data-matching claims credited; broader Medicaid scale not used as SNAP model validation. `verification-gainwell-current.md`. |
| Kyyba KQC | Full current product page retrieved; selection, review, reporting, corrective action and interoperability credited. A focused outcome search did not establish a quantified deployment result; absence of a result is not proof of absent capability. `verification-kyyba-current.md`. |
| SAS SNAP product and Nevada implementation | Full product page and June 24, 2026 named Nevada announcement retrieved. Vendor-reported $130,000 in monthly overpayments identified during the first two months is distinct from recovered dollars or a measured causal payment-error-rate reduction. `verification-sas-current.md` and `verification-sas-nevada.md`. |
| FNS/Westat December 2025 risk-assessment study | Complete PDF downloaded temporarily and text checked, including sensitivity/specificity, review burden and limitations on the Minnesota estimate. Study examines earlier agency risk-assessment experience, not a current vendor bake-off. The retained `verification-fns-risk-assessment-study.md` web extraction is partial; it is not misrepresented as the complete PDF. |
| IRS Publication 5347 | Full September 2026 publication retrieved. The 298-return eligible QSS, weighted 98.47% result and 90% interval are program-level evidence, not a TaxSlayer treatment effect. `verification-irs-qss.md`. |
| TaxSlayer ProWeb Return Review | Full documentation retrieved, replacing snippet-only evidence for queue/permissions/approval/failure/correction workflow claims. `verification-taxslayer-return-review.md`. |
| BGL `giannella/snap_qc` | Tag commit `eedb3f5027d1e22905c69734a96635c46d031033`, Apache-2.0 license and release API rechecked. API lists 47 uploaded state workbooks; GitHub's two automatic source archives are separate. No workbook, public household dataset or model artifact was downloaded. `verification-bgl-release-metadata.json`. |
| JAWN sibling `jawnarch` | Public `main` verified at `a68b9b4f2b2729495d70ad7beb16fdc8c4d61e89`, pushed 2026-11-10. Read-only inspection of current model-approval transaction/tests, product/tenant API-key binding, and IEE Clerk identity route/tests. No source code was copied, installed, or run. |

Source paths in the table are under `research/sources/`. The full report provides primary URLs and numbered references. Vendor descriptions and vendor-reported outcomes are labeled as such. The federal study, program-wide tax results, feature claims and actual comparative outcomes are not treated as interchangeable evidence.

## Product improvements made from findings

1. **Truthful reviewer guidance:** `portal/pages/second_look_list.tsx` no longer says every list is a public-data prior without local validation. It directs reviewers to the evidence for the actual list, distinguishes a flag from a finding and preserves the sampling, benefit and blinded-comparison safeguards.
2. **Working PDF-browser configuration:** `server/domain/letters_pdf.ts` supports an explicit absolute `QCP_PDF_BROWSER_EXECUTABLE`; unset means Playwright's own browser, while malformed overrides fail rather than silently fall back. Replit setup explicitly selects its installed Chromium. The child browser still receives only the established non-secret environment allow-list, and stays offline with JavaScript disabled for letter rendering.
3. **Reliable production-refusal test:** `test/startup.verify.test.ts` keeps only the required Nix loader path in addition to its minimal environment. Node 26 remains unmodified; application secrets and database configuration are not copied into the child.
4. **Source-integrity metadata:** the missing quote fingerprints for the active Maryland ABAWD age rule and the 18-plus allotment rule were added using the existing hash function. Values and quotes were not changed; a fingerprint is not a new legal review.
5. **Repeatable safe UI verification:** `npm run test:reviewer-ui` builds the real portal and runs `test/second_look_ui.browser.ts` against an isolated synthetic fixture with native password/passkey authentication. It refuses external test-database settings and does not add an application auth bypass.
6. **Runnable development ML/license checks:** pinned NumPy, pandas and pytest were installed through supported tooling; REUSE's explicit encoding extra resolves its Nix library-discovery failure. These are development-only dependencies, not a new production model-serving path.
7. **Unified live policy manual:** the approved Modern mockup's visual language was adapted in the QC Platform portal without copying its sample text, mock rules, or service behavior. The actual manual retains Read, Flags and Setup, reads stored editions and rule-source links, adds edition history and reading controls, shows a qualified source-text fingerprint, and embeds the existing streaming PolicyChat component. The `/chat` alias renders the same manual component. Desktop places chat beside the source; phone/tablet place source before the conversation, and a section action moves focus to chat. No package or provider integration was added.
8. **Federation redirect regression check:** added a focused unit test for `safeReturnTo`, covering bounded local paths and rejection of external/protocol-relative URLs, backslashes, newlines and non-string values. This supports review of SAST redirect alerts; no finding was suppressed.
9. **Founder-led product strategy:** the report identifies the founder's stated civic-tech and SNAP-QC expertise as a discovery, workflow, rules, and jurisdiction-onboarding advantage, while clearly separating that execution edge from unmeasured comparative accuracy. It recommends capturing expertise in versioned rules, tests, and onboarding rather than leaving it as tacit knowledge.
10. **Concurrent approval integrity:** `server/domain/second_look_settings.ts` now serializes same-agency/list settings approvals with a transaction-scoped advisory lock. A synthetic regression verifies two proposals from one version cannot both activate; this adopts a verified transaction pattern without copying sibling code.

## Actual verification results

### Initial full synthetic TypeScript baseline, before repairs

Command, with external database and owner-bootstrap variables removed from the subprocess:

```sh
source scripts/replit_env.sh
env -u DATABASE_URL -u DATABASE_URL_DIRECT \
  -u TEST_DATABASE_URL -u TEST_DATABASE_URL_DIRECT \
  -u QCP_OWNER_INITIAL_PASSWORD npm test
```

**Historical initial run: 1,643 tests; 1,624 passed; 14 failed; four skipped; one TODO.** The run completed rather than stopping on its first failure. The failures were traced to PDF-browser availability, REUSE encoding support, two missing quote hashes and the sanitized child Node loader environment; those setup/test failures were subsequently addressed.

The four skipped tests are managed-PostgreSQL migration/concurrency, value mapping, transaction and role/ownership contracts requiring a disposable external test database. No production or shared product database was used to fill that gap.

The existing TODO is the policy retrieval question “What counts as an active case in the QC sample?”: the governing definition does not rank within the displayed results. This is a specific relevance improvement to make, not evidence that the whole policy experience is missing.

### Targeted repairs and final build/UI checks

The affected suites were rerun together:

```sh
node --import tsx --test --test-concurrency=3 \
  test/startup.verify.test.ts test/headers.test.ts \
  test/rules.hardening.test.ts test/delaware.letters.test.ts \
  test/letters.verify.test.ts test/letters.browser_config.test.ts
```

**51 tests: 50 passed; one failed**—the repository-wide header gate. Letter generation, immutable batch PDFs, returned mail, address checks, case-access restrictions, blocked external browser resources, browser secret isolation, rule hash checks, explicit browser selection and the production refusal check passed.

A subsequent source-header inventory, after correcting the one test module name and report-source headers, found **272 metadata problems in 68 files, all under `artifacts/mockup-sandbox/`**. No check was disabled or narrowed. Correct classification and metadata for imported design-source files remain a release-verification item; this is not labeled as a missing QC workflow.

- `npm run typecheck`: **passed** after the current application and test changes.
- `npm run build`: **passed**. Non-blocking existing CSS `@charset` and bundle-size warnings remain.
- `npm run ml:test`: **12 passed** on generated DataFrames and temporary files, without a dataset/model download.
- `npm run test:reviewer-ui`: **three passed** (parent plus desktop/phone subtests), and exited normally under the test harness. The real built extra-check work list was checked at 1280×900 and 390×844; source-neutral guidance, sampling/blinding safeguards, no horizontal page overflow and no JavaScript page errors were confirmed. Screenshots and result JSON are ignored generated output.
- `npm run test:manual-ui`: **one passed** against the built portal with an authenticated synthetic fixture and no external database variables. Chromium confirmed source editions/history, the fingerprint disclaimer, linked rules/citations/expression, keyboard tab navigation/focus, search/contents, text sizing, wide reading, flags/setup, streamed source-only chat, section-to-chat focus, and the `/chat` alias. No horizontal overflow or browser errors at phone 390×844, tablet 768×1024, and desktop 1280×900. The automated source-only response is expected because no external model provider was configured or called.
- After the second-look concurrency lock, `source scripts/replit_env.sh` verified **Node 26.13.0 and npm 12.2.1**. `npm run typecheck`, ESLint on the two changed files, and `test/second_look_settings.test.ts` plus `test/second_look_fairness.test.ts` passed: **23 tests, 0 failures**. The full suite was not rerun after this narrow code change.
- `node --import tsx --test test/federation_return_path.test.ts`: **one passed**.
- The focused policy/manual/chat suites passed **50 tests**. They cover manual-source links, shared rules calculations, edition flags, PII removal, safe no-provider behavior and streaming.

### Final full application suite

`npm test` completed after the application repairs. **It exited nonzero only because `test/headers.test.ts` failed its repository-wide source-header gate.** Directly running the checker found 272 metadata problems in 68 files, all inside the separate `artifacts/mockup-sandbox/`; none are in QC Platform's changed files. The sandbox was not edited or excluded from the gate, consistent with the separate product boundary. The rest of the test run reported no failed application test. Four PostgreSQL tests remained skipped because no disposable external test database was configured; the existing single policy-retrieval TODO remains.

The full suite is therefore **not all-green**. This is a source-metadata issue in a separate design artifact, not evidence of a missing or failing QC Platform policy, manual, ML or case workflow. The import/development DB was the isolated synthetic setup; no production/shared database was used.

## Security scans and code review

The three scanners ran against the full workspace; findings were reviewed against the current source rather than dismissed because of older reports.

| Scan | Result and scope |
|---|---|
| Dependency audit | Two HIGH entries point to the same Zod advisory in the separate sandbox's Zod 3.25.76 dependency tree. It needs at least Zod 4.6.6 and therefore a major update there. QC Platform's root dependency is Zod 4.6.7, outside the affected range. No dependency was added or changed for the manual. |
| SAST | Four MEDIUM alerts identify OIDC/SAML redirects in `server/routes/auth_routes.ts`. The start endpoints redirect to configured identity providers; the post-authentication return path passes the strict local-path `safeReturnTo` validator. The new test rejects external and protocol-relative paths. Manual review did not demonstrate an open redirect; findings remain visible, not suppressed. |
| HoundDog dataflow | Two CRITICAL alerts identify password output in owner bootstrap/demo tooling. The standard owner setup deliberately requires a private interactive terminal when it displays a generated one-time password; `setup-secret` supplies `QCP_OWNER_INITIAL_PASSWORD` and does not print it. The demo-seed helper is restricted to an empty synthetic database but prints its shared demo credential. These are real CLI output patterns requiring careful handling; they were not treated as production application flows or silently suppressed. No Replit secret was read or printed during this work. |

An independent reviewer was unavailable in this environment. The changed UI, tests, routes and source boundaries were reviewed directly, but no second-person approval is claimed. Tavily supplied read-only W3C disclosure-pattern and official GitHub Advisory references; it was not wired into app runtime. The disconnected GitHub integration could not provide an independent upstream-main check.

## Runtime, dependencies and boundaries

- Node **26.13.0**, npm **12.2.1**, Python **3.12.12**, installed system Chromium **155.0.8059.79**. Node/npm requirements were not lowered.
- New development dependency license metadata was checked: NumPy's BSD-3-Clause/0BSD/MIT/Zlib/CC0 expression; pandas BSD-3-Clause; pytest, charset-normalizer, iniconfig and pluggy MIT; packaging Apache-2.0 or BSD-2-Clause; Pygments BSD-2-Clause; python-dateutil BSD-3-Clause; tzdata Apache-2.0.
- Existing REUSE is GPL-licensed development tooling, not a production application dependency. Its encoding extra is MIT. No copyleft library was added to the application runtime or browser bundle.
- No real household, medical, benefit or taxpayer records were used. The synthetic browser account is unrelated to the owner's account.
- No credentials were displayed, no production database was queried and no sibling database/session was connected.
- Development logs correctly state uploads are refused without the approved scanner. Production scanner approval remains separate; no real-data upload was attempted.
- The final `Start application` workflow restart served the signed-out QC Platform page on port 5000; `/api/health` returned `{"ok":true}`. The visitor screenshot shows the real login screen. Signed-in manual and chat states were tested separately in the authenticated synthetic browser harness, not inferred from that signed-out screenshot.
- No publish or deployment action was performed. Successful production-mode startup, disposable hosted-PostgreSQL checks and agency production/data-use approval remain distinct from a working preview.

## How findings continue into development

The report's implementation-plan table is the controlling mapping: source → current coverage → specific change or preservation decision → owning product → acceptance tests. The next functional extension is aggregate capture-versus-review-burden evidence in the existing evaluation card, including compatibility with older evidence records. The known definition-ranking TODO and source-header gate are explicit verification follow-through items. Sibling reuse remains component-specific and conditional on exact authorized source and provenance; it never authorizes merging products.

## Reproducibility fingerprints

These SHA-256 values identify the final files assessed here; the two report files and final manual-browser assertion are worktree changes, while the main manual implementation is in local commit `cbda7e151caace312a14e73c2d789433437fb886`.

| File | SHA-256 |
|---|---|
| `portal/pages/manual.tsx` | `abf85d1dec24ab9fcafcdff0c5226e7bfff60bcf9d025caa2a82f6584f7b25c3` |
| `portal/pages/manual.css` | `975e1c0b9e12749a4afcf84df1c27040bea6a418a5ec3965d7d42ee72b009c8` |
| `test/manual_ui.browser.ts` | `859dc658cf2de3df3fbf1ccc7e632ca3e060385735212f516d37547c9736e5fc` |
| `test/federation_return_path.test.ts` | `17ab4138d9606d57a5e428384a1226215f94d3917484efbf8271b120254406ef` |
| `.replit` | `81d44d4121a5eeb259f1a8ef68b7d4e060755a8fe8b7a90f11f5fdaeb38ace8d` |
| `research/qc-platform-competitive-analysis.md` | `e33833bf0530d36ea6a5b498e6f61b3d38ddf4b7771db570f28218d10dbdf71b` |
| `generated-artifacts/reports/qc-platform-competitive-analysis.pdf` | `e5dd6fddbadf28e8209e428eb8fe9c29429f6fcb974b5d561fb57c0cb2394bdc` |
