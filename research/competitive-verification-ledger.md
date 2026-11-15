# Competitive assessment verification ledger

Checked on November 11, 2026. This ledger supports the complete written assessment and its findings-to-product plan. It records what was actually examined, repaired and tested; it is not a production approval or a claim that synthetic tests prove agency outcomes.

## Product and revision boundary

- **Assessed product:** QC Platform, repository `Nash0984/qc_platform`. JAWN QC, JAWN IEE and the other named sibling products remain separate.
- **Known import baseline:** `a648c15854a1ece720727159fc4665a963f85633`, previously verified in this workspace.
- **Local baseline before the current manual-design integration:** checkout `29ffea662f73d17de3efca68e00a3516e76db77a`.
- **Baseline source tree identifiers:** server `c9ee921f64f0685c351f729f9fb220d4372ce38d`; portal `ca7d012c313b6368e92e99ecc6c156c7048b6bda`; ML pipeline `e1192fce6873cc41906b73b0c66671f401c3db69`. These identify the pre-improvement code independently of later report-only checkpoints.
- The configured `origin/main` is an internal mirror; it returned import revision `a648c15854a1ece720727159fc4665a963f85633`. The owner-workflow baseline is `0d8ef1780ec1d938d53cf51a76c207c527a72299`; subsequent setup and approval fixes are included in the current file fingerprints below. QC Platform's upstream GitHub main remains unverified.
- The focused sibling-source review separately verified public `Nash0984/jawnarch` main at `a68b9b4f2b2729495d70ad7beb16fdc8c4d61e89` using public GitHub metadata and read-only `git ls-remote`; a shallow checkout was used to inspect selected files. It was not installed, run, or copied into this project.
- **Changes assessed after the pre-improvement baseline:** reviewer guidance; PDF-browser selection and tests; Replit runtime setup; production-refusal test environment; source-quote fingerprints; development test tools; authenticated UI checks; the live manual/chat screen, responsive styling, browser checks, federation return-path regression test, and report rebuild. The current code head also adds a per-agency/list advisory transaction lock to second-look settings approval and a concurrency regression test. No rule value, quoted passage, eligibility calculation, model-promotion evidence gate, sampling boundary, authentication boundary, database, or account record was changed by that lock.
- No sibling source, database, credentials or sessions were transferred. The existing narrow Apache-2.0 BGL helper remains the only BGL adaptation described here.

## Current remote-source verification

The internal mirror returned the import baseline. This assessment includes the later owner-workflow merge, post-merge runtime correction and approval-review fixes, not just the imported source. The Replit GitHub connector did not return a usable connection, so QC Platform's upstream main remains unverified. Separately, public GitHub API and `git ls-remote` verified sibling `Nash0984/jawnarch` main at `a68b9b4f2b2729495d70ad7beb16fdc8c4d61e89`.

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
- Latest verification used **Node 26.13.0 and working npm 12.2.1**, without an exact npm pin. Typecheck, portal build, changed-file ESLint and `git diff --check` passed. **70 unit/API tests** passed across software ownership, settings, fairness, emergency shutoff, account watch and agency separation. **Six browser scenarios** passed across the authenticated owner (all advertised pages), reviewer task/case handoff, second-look guidance, and unified manual/streaming chat. A reviewer denied an owner-only deep link and was told why, with keyboard return-to-home tested and no phone/tablet/desktop horizontal overflow. These are focused results, not a fresh full-suite pass.
- Independent review fixes: ordinary owner approval of another administrator's request no longer sets the self-request exception marker; refusals no longer claim that exception; emergency shutoff takes the same agency/list transaction lock as approval; Home and owner-workspace copy no longer offer decision authority in independent mode. Ordinary self-role mutation remains deliberately denied; ownership already grants all human capabilities. No applied migration was edited or loosened.
- Post-merge setup initially rejected an obsolete exact npm requirement. The redundant check was removed; supported post-merge setup then completed dependency restore, build, typecheck and workflow reconciliation successfully.
- `node --import tsx --test test/federation_return_path.test.ts`: **one passed**.
- The focused policy/manual/chat suites passed **50 tests**. They cover manual-source links, shared rules calculations, edition flags, PII removal, safe no-provider behavior and streaming.

### Final full application suite

The **earlier full `npm test` run**, before the latest owner-workflow/review fixes, exited nonzero only at `test/headers.test.ts`. The checker found 272 metadata problems in 68 files inside the separate `artifacts/mockup-sandbox/`. The sandbox was not edited or excluded. The rest of that run reported no failed application test; four hosted-PostgreSQL checks were skipped without a disposable test database and one policy-retrieval TODO remained. The focused 70-test/API and browser checks above are newer; the full suite was not rerun after those changes.

The full suite is therefore **not all-green**. This is a source-metadata issue in a separate design artifact, not evidence of a missing or failing QC Platform policy, manual, ML or case workflow. The import/development DB was the isolated synthetic setup; no production/shared database was used.

## Security scans and code review

The three scanners ran against the full workspace; findings were reviewed against the current source rather than dismissed because of older reports.

| Scan | Result and scope |
|---|---|
| Dependency audit | Two HIGH entries point to the same Zod advisory in the separate sandbox's Zod 3.25.76 dependency tree. It needs at least Zod 4.6.6 and therefore a major update there. QC Platform's root dependency is Zod 4.6.7, outside the affected range. No dependency was added or changed for the manual. |
| SAST | Four MEDIUM alerts identify OIDC/SAML redirects in `server/routes/auth_routes.ts`. The start endpoints redirect to configured identity providers; the post-authentication return path passes the strict local-path `safeReturnTo` validator. The new test rejects external and protocol-relative paths. Manual review did not demonstrate an open redirect; findings remain visible, not suppressed. |
| HoundDog dataflow | Latest full-workspace scan: **zero findings**. Earlier critical CLI-output alerts are historical results, not current findings. No secret was read or printed; a clean scan is not proof of the absence of every sensitive-data flow. |

An independent code reviewer examined the owner merge, settings lock and setup changes. Its approval-classification, emergency-shutoff coordination and queue-wording findings led to the fixes and regressions above. Fixes were self-verified, not independently re-reviewed; no production certification is claimed. Tavily supplied read-only W3C and advisory references, not an app runtime dependency. GitHub public access verified the sibling revision but not QC Platform upstream main.

## Runtime, dependencies and boundaries

- Node **26.13.0**, working npm **12.2.1**, Python **3.12.12**, installed system Chromium **155.0.8059.79**. The Node requirement was preserved; npm is intentionally not exact-version pinned.
- New development dependency license metadata was checked: NumPy's BSD-3-Clause/0BSD/MIT/Zlib/CC0 expression; pandas BSD-3-Clause; pytest, charset-normalizer, iniconfig and pluggy MIT; packaging Apache-2.0 or BSD-2-Clause; Pygments BSD-2-Clause; python-dateutil BSD-3-Clause; tzdata Apache-2.0.
- Existing REUSE is GPL-licensed development tooling, not a production application dependency. Its encoding extra is MIT. No copyleft library was added to the application runtime or browser bundle.
- No real household, medical, benefit or taxpayer records were used. The synthetic browser account is unrelated to the owner's account.
- No credentials were displayed, no production database was queried and no sibling database/session was connected.
- Latest preview restart verified TLS ClamAV 1.4.6 with current signatures and **10 passing scanner/upload checks**, including clean synthetic content, EICAR rejection, timeout/untrusted-certificate failures and production scanner configuration gates. Production/agency scanner approval remains separate; no real-data upload was attempted.
- The final `Start application` workflow restart served the signed-out QC Platform page on port 5000; `/api/health` returned `{"ok":true}`. The visitor screenshot shows the real login screen. Signed-in manual and chat states were tested separately in the authenticated synthetic browser harness, not inferred from that signed-out screenshot.
- No publish or deployment action was performed. Successful production-mode startup, disposable hosted-PostgreSQL checks and agency production/data-use approval remain distinct from a working preview.

## How findings continue into development

The report now consolidates **eight code-building tracks**: governed training workflow; capture/review-burden evidence; policy-change impact; conformance replay; onboarding; ground-truth/drift monitoring; forecast/capacity scenarios; and deployment/acceptance automation. The first two close verified integration gaps; the others extend or productize existing services. Existing capabilities are not relabeled as missing. Sibling reuse stays component-specific, provenance-checked and product-isolated.

## Neurosymbolic architecture assessment extension

- Rechecked the actual typed rule representation, jurisdiction/date resolver, deterministic evaluator, SMT-LIB compilation, Z3 checks, eligibility evaluation, policy-chat output checks and exchange/audit persistence. The report distinguishes those existing components from proposed solver-mediated agent orchestration.
- Confirmed that QC case recalculation already runs the evaluator and Z3 over the same recorded questions, stops on mismatch or solver/missing-fact failure, and freezes input hash, rule trace, rule-set hash and solver-script hashes. The report contrasts these case proofs with the separate, less complete chat exchange record.
- Separated the in-product human reviewer/supervisor stages for sampled QC cases from a household benefit eligibility decision. The connected eligibility extract is read-only and does not write an award or denial back to the agency. The user-mandated human approval remains a binding requirement for any future finalization or action; no unsupported claim of a current outbound eligibility-decision gate is made.
- Validated independent eligibility/lifecycle scope against current 7 CFR 275.10 and 275.12. Inventoried the source-only QC Platform rule catalog: 972 SNAP/SNAP-QC rule records, 14 issuing-jurisdiction IDs, not a runtime database or completeness count. Federal inheritance and database-authored rules prevent interpreting that count as supported-jurisdiction coverage.
- Distinguished the sibling inventory's application/case/notices/hearings functions and VITA tax calculations, signatures, transmission code and post-filing paths from QC Platform's current runtime. Fresh public GitHub attempts returned 404; the authorized integration attached successfully, but exposed no credential-bearing connection, including after the user supplied the connected GitHub card. No current sibling source or tests could be fetched through that connection, and no credential was requested or exposed.
- Reviewed the version-pinned full FAccT CalFresh paper, including its methods and limitations; primary Beeck Center research summaries; Maximus's current product description; the IRS Direct File README and its explicit archived/not-for-production warning; and current eCFR notice, hearing, disclosure and retention text. No reference implementation was imported.
- Identified the difference between current exchange metadata and a reconstructable immutable case-run envelope. The report does not claim that citation/number checks validate every legal proposition, that a satisfying model proves a conclusion, or that a solver establishes federal compliance.
- Incorporated the user's mandatory human approval requirement for every favorable or adverse eligibility decision, including server/job/API bypass and stale-approval acceptance tests. This report update does not claim that new agent orchestration or new approval gates were implemented.
- Rebuilt the 45-page PDF and static preview; checked 64 consecutive numbered references, 68 unique registry entries and their evidence paths, PDF text, page 17's implementation-status table and the independent-eligibility assessment beginning on page 19. No application code, data, identity, rule value or deployment was changed in this extension.

## Reproducibility fingerprints

These SHA-256 values identify assessed source and generated-report files. The owner-workflow baseline is identified above; the approval/setup corrections and the refreshed report are included by fingerprint rather than a moving workspace HEAD.

| File | SHA-256 |
|---|---|
| `portal/pages/manual.tsx` | `abf85d1dec24ab9fcafcdff0c5226e7bfff60bcf9d025caa2a82f6584f7b25c3` |
| `portal/pages/manual.css` | `975e1c0b9e12749a4afcf84df1c27040bea6a418a5ec3965d7d42ee72b009c8` |
| `test/manual_ui.browser.ts` | `c9081aa5fdf3c359f1bfb6f9df9348ff1150aaf0fcb5ac86ac1c9d0b9d6415ec` |
| `test/federation_return_path.test.ts` | `54a6695403f2cf2b1928c5abe680b0472e189217859ba9ce8e7432ce92699fe6` |
| `.replit` | `881310fa587a5290adb90641bb0974b098301b695ac646d3dd1899fe40234f88` |
| `server/auth/service.ts` | `acb547e3c830d8acc552484a8f8675b7149d2c899be083b87b73d00d208f3e22` |
| `server/domain/second_look_settings.ts` | `56308d2417e7f6f809ee5075195fd766c8c81ebe4e2f7cfa1b488abe0d978670` |
| `portal/pages/home.tsx` | `5f2e96fde26f68c117307f2d6e65e4c2efd346b21656d157d621777c81587243` |
| `portal/components/app/owner_workspace.tsx` | `2b34f8eb9765dfd72540d7ac347783d97e42ce8d3e231ccdcee644dc0e6127ac` |
| `test/software_owner.test.ts` | `9f5a05bcd987d4367c1699c16d10cef3a968a3eb41ccd6d03a5819c7655a17ef` |
| `test/software_owner_ui.browser.ts` | `f81758f023e218a8d3c1a0b53423c7ddca781e17268b8b2f9bc9cce9dcd33fcc` |
| `test/second_look_settings.test.ts` | `dd1ddaf473e479a0391f6c9be1775483637c9475d148c1c74f8400371c31e797` |
| `scripts/replit_post_merge.sh` | `8964364afa2c7dd372e0a045030c53efbd11a27debf6621fa3fbf1dd158fed86` |
| `research/qc-platform-competitive-analysis.md` | `bf75f200302f3416d9b9f84f1de909b936a3387e6de3c77707763cdd9a45b9bd` |
| `generated-artifacts/reports/qc-platform-competitive-analysis.pdf` | `5c85ea094a4fb292c8f3e7fbe7184f73449f5c0ba1cb5aa503964c17c2ddf51d` |
| `research/sources.json` | `9a55f45846ca1b5e904cf99a49b9385d7eb96861aca70541ea017200e7adeede` |
| `portal/app.tsx` | `fa8e4bf7da9f47d1679b4c406d4fe961e3cc0c67504dd6e964c23096def7db33` |
| `test/reviewer_tasks_ui.browser.ts` | `c7cc11e49fd5cb87cd0481b648b59c62bb511081244c17d2cc31fedb4bbd1298` |
