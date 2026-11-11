# Competitive assessment verification ledger

Checked on November 11, 2026. This ledger supports the complete written assessment and its findings-to-product plan. It records what was actually examined, repaired and tested; it is not a production approval or a claim that synthetic tests prove agency outcomes.

## Product and revision boundary

- **Assessed product:** QC Platform, repository `Nash0984/qc_platform`. JAWN QC, JAWN IEE and the other named sibling products remain separate.
- **Known import baseline:** `a648c15854a1ece720727159fc4665a963f85633`, previously verified in this workspace.
- **Local baseline before this pass's application changes:** checkout `4708f8ca636308cc470985e815f7ef12abb89272`.
- **Baseline source tree identifiers:** server `c9ee921f64f0685c351f729f9fb220d4372ce38d`; portal `ca7d012c313b6368e92e99ecc6c156c7048b6bda`; ML pipeline `e1192fce6873cc41906b73b0c66671f401c3db69`. These identify the pre-improvement code independently of later report-only checkpoints.
- **Changes assessed after that baseline:** reviewer guidance in the actual portal; explicit PDF-browser selection and tests; Replit runtime setup; the production-refusal test's loader environment; two missing source-quote fingerprints; development test dependencies; a repeatable authenticated UI check; one test's module metadata; report-build source headers. No rule value, quoted passage, eligibility calculation, model promotion gate, sampling boundary or authentication boundary was changed.
- No sibling source, database, credentials or sessions were transferred. The existing narrow Apache-2.0 BGL helper remains the only BGL adaptation described here.

## Current remote-source verification

The available GitHub integration was attached using the supported integration flow. Its runtime connection lookup returned no usable credentials in this execution context. Anonymous GitHub API requests for `qc_platform`, `jawnarch`, `JAWNmono1`, `og2` and `ogqc1` returned HTTP 404.

That is an access limit: it does not prove a repository is absent, that main has not advanced, or that a sibling capability is missing. No current remote-revision equivalence is claimed. Historical sibling inventories remain useful, substantial component evidence but cannot establish current defects. The next source-transfer check is an authorized current component checkout with its license, dependencies, data/model provenance and tests—not reuse of an old audit verdict.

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

Source paths in the table are under `research/sources/`. The full report provides primary URLs and numbered references. Vendor descriptions and vendor-reported outcomes are labeled as such. The federal study, program-wide tax results, feature claims and actual comparative outcomes are not treated as interchangeable evidence.

## Product improvements made from findings

1. **Truthful reviewer guidance:** `portal/pages/second_look_list.tsx` no longer says every list is a public-data prior without local validation. It directs reviewers to the evidence for the actual list, distinguishes a flag from a finding and preserves the sampling, benefit and blinded-comparison safeguards.
2. **Working PDF-browser configuration:** `server/domain/letters_pdf.ts` supports an explicit absolute `QCP_PDF_BROWSER_EXECUTABLE`; unset means Playwright's own browser, while malformed overrides fail rather than silently fall back. Replit setup explicitly selects its installed Chromium. The child browser still receives only the established non-secret environment allow-list, and stays offline with JavaScript disabled for letter rendering.
3. **Reliable production-refusal test:** `test/startup.verify.test.ts` keeps only the required Nix loader path in addition to its minimal environment. Node 26 remains unmodified; application secrets and database configuration are not copied into the child.
4. **Source-integrity metadata:** the missing quote fingerprints for the active Maryland ABAWD age rule and the 18-plus allotment rule were added using the existing hash function. Values and quotes were not changed; a fingerprint is not a new legal review.
5. **Repeatable safe UI verification:** `npm run test:reviewer-ui` builds the real portal and runs `test/second_look_ui.browser.ts` against an isolated synthetic fixture with native password/passkey authentication. It refuses external test-database settings and does not add an application auth bypass.
6. **Runnable development ML/license checks:** pinned NumPy, pandas and pytest were installed through supported tooling; REUSE's explicit encoding extra resolves its Nix library-discovery failure. These are development-only dependencies, not a new production model-serving path.

## Actual verification results

### Full synthetic TypeScript baseline

Command, with external database and owner-bootstrap variables removed from the subprocess:

```sh
source scripts/replit_env.sh
env -u DATABASE_URL -u DATABASE_URL_DIRECT \
  -u TEST_DATABASE_URL -u TEST_DATABASE_URL_DIRECT \
  -u QCP_OWNER_INITIAL_PASSWORD npm test
```

**1,643 tests: 1,624 passed; 14 failed; four skipped; one TODO.** The run completed, rather than stopping on its first failure. Failures were traced to PDF-browser availability, REUSE encoding support, two missing quote hashes and the sanitized child Node loader environment.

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

- `npm run typecheck`: **passed** after all application and test changes.
- `npm run build`: **passed**. Non-blocking existing CSS `@charset` and bundle-size warnings remain.
- `npm run ml:test`: **12 passed** on generated DataFrames and temporary files, without a dataset/model download.
- `npm run test:reviewer-ui`: **three passed** (parent plus desktop/phone subtests), and exited normally under the test harness. The real built extra-check work list was checked at 1280×900 and 390×844; source-neutral guidance, sampling/blinding safeguards, no horizontal page overflow and no JavaScript page errors were confirmed. Screenshots and result JSON are ignored generated output.
- Main development workflow restarted and served the signed-out page; its screenshot was inspected. The changed signed-in UI was separately verified in the dedicated synthetic fixture, not inferred from that login screenshot.

**The entire TypeScript suite was not rerun after the targeted repairs. Do not describe this as an all-green full-suite run.** All stated pass counts are actual runs, not inferred totals.

## Runtime, dependencies and boundaries

- Node **26.13.0**, npm **12.2.1**, Python **3.12.12**, installed system Chromium **155.0.8059.79**. Node/npm requirements were not lowered.
- New development dependency license metadata was checked: NumPy's BSD-3-Clause/0BSD/MIT/Zlib/CC0 expression; pandas BSD-3-Clause; pytest, charset-normalizer, iniconfig and pluggy MIT; packaging Apache-2.0 or BSD-2-Clause; Pygments BSD-2-Clause; python-dateutil BSD-3-Clause; tzdata Apache-2.0.
- Existing REUSE is GPL-licensed development tooling, not a production application dependency. Its encoding extra is MIT. No copyleft library was added to the application runtime or browser bundle.
- No real household, medical, benefit or taxpayer records were used. The synthetic browser account is unrelated to the owner's account.
- No credentials were displayed, no production database was queried and no sibling database/session was connected.
- Development logs correctly state uploads are refused without the approved scanner. Production scanner approval remains separate; no real-data upload was attempted.
- No publish or deployment action was performed. Successful production-mode startup, disposable hosted-PostgreSQL checks and agency production/data-use approval remain distinct from a working preview.

## How findings continue into development

The report's implementation-plan table is the controlling mapping: source → current coverage → specific change or preservation decision → owning product → acceptance tests. The next functional extension is aggregate capture-versus-review-burden evidence in the existing evaluation card, including compatibility with older evidence records. The known definition-ranking TODO and source-header gate are explicit verification follow-through items. Sibling reuse remains component-specific and conditional on exact authorized source and provenance; it never authorizes merging products.
