<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# qc_platform modernization brief

Regenerated 2026-11-07 by `/code-modernization:modernize-brief` at main `2bd2769`, replacing the brief of 2026-11-01 (amended 2026-11-06). Status: approved in full by Graham O'Neill on 2026-11-07 (section 8). Phases 0 and 1 are done; Phases 2 to 7 run as written here. The approver steers the work by editing this file: an edited entry or exit criterion binds the execution commands, and a note in chat does not.

Why regenerated: `ASSESSMENT.md` changed after the last brief (`de2b796`, 2026-11-07), Phase 4 now has an approved design (`docs/PRODUCTION_CONTROLS_DESIGN.md`) with its first unit merged, and the Phase 3 back-test ran on the platform's own rule-learning code.

Built from these inputs (last commit that changed each):

| Input                                                                      | Commit               | Date       |
| -------------------------------------------------------------------------- | -------------------- | ---------- |
| `ASSESSMENT.md`                                                            | `de2b796`            | 2026-11-07 |
| `ARCHITECTURE.mmd`                                                         | `36c8d15`            | 2026-11-06 |
| `topology.json`, `call-graph.mmd`, `critical-path.mmd`, `data-lineage.mmd` | `7b98d87`            | 2026-11-06 |
| `BUSINESS_RULES.md`, `HARVEST_PLAYBOOK.md`                                 | `8695df2`            | 2026-11-01 |
| `PREFLIGHT.md`                                                             | `04f7e31`            | 2026-10-30 |
| `DELTA_CATALOG.md`, `BASELINE.md`                                          | `d9f35cc`            | 2026-10-31 |
| `PLAYBOOK.md`, `UPLIFT_NOTES.md`                                           | `b384ca2`, `6169269` | 2026-10-31 |
| `SECURITY_FINDINGS.md`                                                     | `b9f8a6a`            | 2026-11-02 |
| `docs/PRODUCTION_CONTROLS_DESIGN.md`                                       | `202c1cf`            | 2026-11-07 |
| Back-test results (local run, not in the repo)                             | none                 | 2026-11-07 |

`BUSINESS_RULES.md` has not been refreshed since 2026-11-01. PR #88 (Phase 2 unit 1) named no rule IDs, so the confidence counts in section 5 still read from that file.

## 1. Objective

qc_platform is a 131,009-line TypeScript system (Node 26.13.0, Fastify 5.12.7, PGlite in tests, Postgres per agency, React portal) that covers SNAP quality control under 7 CFR 275. The target is the same stack on its newest stable versions, holding every QC piece from every JAWN repo for the 12 release-1 programs, each piece checked against the law and against its source by an equivalence test. The timing comes from P.L. 119-21: from FY2028 (FY2029 for 7 jurisdictions under (B)(iii)) a jurisdiction with a payment error rate of 6% or more pays 5% to 15% of SNAP benefit costs (7 USC 2013(a)(2)(B)). FY2025's national rate was 10.62%, and 43 of 53 jurisdictions (41 States, DC and Guam) were at or above 6% (FNA FY2025 rates, published 2026-06-24). The stack uplift is done, so the remaining work is the harvest, the production controls and the release-1 gaps.

## 2. Target architecture

```mermaid
C4Container
  title qc_platform release 1 (one deployment per agency)
  Person(reviewer, "QC reviewer and supervisor", "Agency staff")
  Person(analyst, "Agency analyst", "Works the Extra check list")
  Person(admin, "Agency administrator", "Two needed for a privileged role grant")
  System_Ext(sso, "Agency sign-in", "Entra, Okta or Google over OIDC or SAML; passkeys as fallback")
  System_Ext(iee, "Agency eligibility system", "Read only")
  System_Ext(fna, "FNA SNAP-QCS", "Federal QC upload")
  System_Ext(siem, "Agency SIEM", "Security events from the audit log")
  System_Ext(logs, "Agency log shipper", "Reads server logs from stdout")
  System_Ext(kms, "Agency KMS", "Wraps data keys")
  System_Ext(clam, "Agency ClamAV", "Upload scan")
  System_Boundary(qc, "qc_platform") {
    Container(portal, "Staff web app", "React, Vite, USWDS layer", "Screens from jawn-benefits-portal, WCAG 2.1 AA")
    Container(api, "API server", "Node 26, Fastify 5", "Routes, gates, rate limits, policy, audit chain")
    Container(engine, "Rule engine", "Rule records + Z3", "Decides each case; unsat cores name failed rules")
    Container(flag, "Extra check list", "Learned rules plus harvested models", "7 legal controls, drift and fairness watch")
    Container(letters, "Letters", "Templates + PDF browser", "Plain language, PDF/UA")
    Container(export, "SNAP-QCS export", "File builder", "Verified layout, test upload")
    Container(siemreader, "SIEM reader", "Background job", "Sends audit rows from a stored cursor, at least once")
    ContainerDb(db, "Database", "Postgres on the agency's FedRAMP host", "Cases, findings, audit log, sealed secrets")
    ContainerDb(settings, "Settings and sources", "JSON + stored law texts", "Per-agency, per-program settings")
  }
  Rel(reviewer, portal, "Uses")
  Rel(analyst, portal, "Uses")
  Rel(admin, portal, "Configures")
  Rel(portal, api, "HTTPS JSON")
  Rel(api, engine, "Asks for eligibility and benefit")
  Rel(api, flag, "Runs monthly lists")
  Rel(api, letters, "Makes letters")
  Rel(api, export, "Builds transmittals")
  Rel(api, db, "SQL over TLS, verify-full")
  Rel(siemreader, db, "Reads audit_log")
  Rel(siemreader, siem, "Sends events")
  Rel(engine, settings, "Reads rule records")
  Rel(api, sso, "Signs staff in")
  Rel(api, iee, "Reads case facts")
  Rel(api, logs, "Structured logs")
  Rel(export, fna, "Upload file")
  Rel(api, kms, "Wraps and unwraps data keys")
  Rel(api, clam, "Scans uploads")
```

| Today (component or source)                                                  | Target                                                                                     |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `server/domain/*` (84 modules), `server/routes/*` (51)                       | API server; `CaseService` (`server/domain/cases.ts:367-2634`, 54 methods) split by duty    |
| `server/rules/*` evaluator and `smt.ts`                                      | Rule engine: Z3 decides, the evaluator shows steps                                         |
| `server/domain/second_look_*`, `ml_pipeline/` (0 runtime edges)              | Extra check list: learned rules (back-tested) plus harvested `jawn-quality-control` models |
| `server/export/snapqcs.ts` (layout unverified, no upload)                    | SNAP-QCS export with a verified layout and a passing test upload                           |
| `portal/pages/*` (44 screen keys)                                            | Staff web app with the 25 QC screens from `jawn-benefits-portal`                           |
| `settings/rules/*` (977 SNAP rows, 12 Medicaid, 0 for 10 programs)           | Rule records for all 12 programs, each from a named, stored primary source                 |
| `jawn-iee` and `jawn-quality-control` prediction code (two diverging copies) | One harvested copy per program, with equivalence tests                                     |
| `server/audit/siem.ts` in-memory buffer (10,000 cap, drops oldest)           | SIEM reader on `audit_log` with a stored cursor (C3)                                       |
| `server/server.ts:96` `logger: true` (pino defaults, no redaction)           | pino with redaction paths from settings; job failures counted on the ops page (C2)         |
| `server/auth/crypto.ts`, one `QCP_DATA_KEY` for every secret                 | Envelope encryption: a data key per record, wrapped by the agency KMS (C7)                 |
| `server/db/client.ts:175` (no `ssl`)                                         | TLS with certificate checks to Postgres (C8)                                               |
| PGlite in development and tests                                              | Postgres on each agency's FedRAMP host                                                     |

## 3. Phased sequence

The stack uplift (Node 24 to 26, every package) is finished and is not a phase: `PLAYBOOK.md` and `UPLIFT_NOTES.md` record it. The remaining work rebuilds by harvest. Each piece comes in once from JAWN, passes the five checks (law agrees, tests prove the legal answer, security and privacy hold, it fits the product design, the product needs it) and lands as is, adapted, rebuilt, or raised to Graham. The execution command is `/code-modernization:modernize-transform`, module by module into the existing tree.

This brief is a hypothesis. Each phase whose units share one recipe starts with one pilot unit, named in its entry criteria. What a pilot surfaces is expected to change the later phases, and a brief regenerated after a pilot is the normal path. Phase 1 (the harvest pilot) and Phase 4 unit C1 (the controls pilot) already ran; their findings are folded in below.

```mermaid
flowchart LR
  P0[Phase 0: merge and baseline, done] --> P1[Phase 1: harvest pilot, done]
  P1 --> P2[Phase 2: SNAP QC complete]
  P2 --> P3[Phase 3: Extra check list on models]
  P1 --> P5[Phase 5: 11 more programs]
  P0 --> P4[Phase 4: production controls, C1 done]
  P0 --> P6[Phase 6: staff screens and design]
  P2 --> P7[Phase 7: path to a first agency]
  P4 --> P7
  P2 --> R[Release 1]
  P3 --> R
  P4 --> R
  P5 --> R
  P6 --> R
  P7 --> R
```

### Phase 0: merge and baseline (done)

- Result, 2026-11-01: `main` at `680fcc9` holds PRs #77, #78, #74 and #79. The verify run passed; `BASELINE.md` holds the comparison.
- Since then the merge gate moved from CircleCI (removed in PR #84) to GitHub Actions `.github/workflows/verify.yml` (PR #94, split in PR #96).

### Phase 1: harvest pilot, 7 CFR 275.16(b) triggers (done)

- Result, 2026-11-01 (`8695df2`, PR #80): CAP-07 to CAP-10 at High; Z3 and the evaluator agree at, below and above every threshold; the commit names the JAWN source and commit. The recipe is `HARVEST_PLAYBOOK.md`.
- What the pilot taught, binding on Phases 2 to 5:
  - The SMT compiler needed a fix before Z3 could read percents (`server/rules/smt.ts`). Expect more gaps in money and rate rules; `eq` and `ne` still refuse an Int beside a Real.
  - Built and tested code can still be unreachable. A rule counts as done only with a caller, a route and a screen.
  - Official FNA figures are typed in with their notice date.
  - JAWN code is a pattern, not a source of values. Each piece moves its numbers into rule records.

### Phase 2: SNAP QC complete (`/modernize-transform`)

- Scope: the 28 `[P2]` items in `.handoff/backlog.md`, and the SNAP P0 rules below High confidence in `BUSINESS_RULES.md`: sampling plan rules (SAM-12 to 16), variance exclusions and negative cases with the FNS-245 schedule (REV-05 to 29), reporting (REP-07, 10, 11, 16, 17), liability and cost share under 7 CFR 275.23 (LIA-06 to 50), federal re-review (ARB-10 to 14). Also the verified SNAP-QCS layout and a test upload, the duplicate tier 0 and tier 2 records reduced to one, `qc.liability.amount_cents` rounding, the bare catches in `server/rules/ruleset.ts:126,146,159`, the `CaseService` split along the units that touch it, and the 3 old case-access SQL copies moved onto `CASE_REF_SQL`.
- Done so far:
  - Unit 1, the per-case FNS-380-1 disposition (PR #88, `feb0320`).
  - The FNS-245 instructions stored as a primary source with digests (PR #104, `1036526`). This unblocks the negative case dispositions (Item N codes 1 to 4).
  - Negative cases store their FNS-245 item N disposition (PR #105).
  - Sampling rules SAM-12, SAM-13, SAM-14 and SAM-16 at High confidence (PR #117, `f4543b0`).
  - The agency is named FNA in code and screens; `git grep -w FNS` in `server/` and `portal/` now finds only citations (34 files of forms, memos, Handbook 310, published data and CFR text).
- Entry: Phase 1 exit met (done); `HARVEST_PLAYBOOK.md` approved; an SME confirmation recorded in `BUSINESS_RULES.md` for each Low rule before its unit starts.
- Exit: every SNAP P0 rule at High confidence in a refreshed `BUSINESS_RULES.md`; a test FNA upload passes; `git grep -w FNS` returns only citations and history.
- Scale: L. Risk: high. Risks: money rules wrong in front of FNA (mitigation: Z3 proofs plus characterization tests from published FNA examples); the SNAP-QCS layout has no public spec (mitigation: the test upload is the oracle; Graham obtains the procedure).

### Phase 3: Extra check list on harvested models (`/modernize-transform`)

- Scope: the 25 `[P3]` items in `.handoff/backlog.md`; the 7 legal controls decided 2026-10-31; the `jawn-quality-control` models for prediction, drift and fairness (`computeSmtDemographicProxyParity`, CCN 90, needs equivalence tests); Second look, pre-approval and labelled cases moved onto Z3; `ml_pipeline` wired with a caller or removed.
- Back-test, 2026-11-07, on the platform's own `learnRules`, `backtest` and `fairnessReport` with public USDA QC data (train October 2021 to June 2022, validate July to September 2022, test FY2023, 43,776 cases, base error rate 11.4%):

  | Inputs                                   | Share flagged | Precision | Recall | Lift | Error dollars caught |
  | ---------------------------------------- | ------------- | --------- | ------ | ---- | -------------------- |
  | All                                      | 10%           | 50.5%     | 46.5%  | 4.44 | 60.6%                |
  | Benefit-recompute inputs removed (run e) | 10%           | 32.3%     | 39.3%  | 2.84 | 52.2%                |
  - All 6 promotion gates passed in every run. The leak check found no input near-perfect.
  - The strongest rules flag a benefit near the maximum beside high gross income: a benefit calculation mismatch.
  - False flags at 10%: 2.8% of households without earned income against 15.5% with it (26.6% in run e); 2.8% of 1-person households against 11.3% of 4 or more. The largest gap between jurisdictions is 18.7 points (run e).
  - Delaware's delivered national list scored 22.6% precision at 5% on FY2023, which was inside its own training years (2022 to 2024).

- Entry: Phase 2 exit for the SNAP rules the list reads; the back-test results stored in the repo (file name approved by Graham); the back-test repeated on the harvested models with the same split; Graham's decision recorded on the earned-income false-flag gap (accept with monitoring, cap, or change the inputs).
- Exit: GRD-01 to 06 still High; the monthly equity report runs; the per-flag log exists; the false-flag gap for each tracked group is below the limit Graham sets, or shown each month; the FNA advanced-automation approval packet (FNS memo of 2025-02-24) is drafted per agency.
- Scale: M. Risk: high. Risks: disparate-impact exposure under 7 CFR 15b.4(b)(4) and 45 CFR 90.12(b) (mitigation: age, disability, race and sex are never inputs; false-flag gap tests per group); learned rules that recompute the benefit instead of predicting error (mitigation: run e as the standing comparison, and a deterministic recompute check in the rule engine for the mismatch pattern).

### Phase 4: production controls (`/modernize-transform`, one control per unit)

- Scope: the 66 `[P4]` items in `.handoff/backlog.md` and the 9 controls in `docs/PRODUCTION_CONTROLS_DESIGN.md`, built in its order: C1 role grants, C2 logging, C3 SIEM cursor, C4 redirects and C10 small items (SEC-006, 007, 009, 010, N-2 to N-5), C5 rate limits, C8 database TLS, C7 envelope encryption with the agency KMS, C6 agency SSO first, C9 SAST and SBOM. Also a deployment description for the agency's FedRAMP host.
- Done so far:
  - C1 (pilot unit), SEC-101(c), CWE-269: privileged roles given by hand wait in `role_grant_requests` for a second administrator with fresh step-up (PR #102, `2bd2769`). The browser role sweep passed 16 roles and 250 page visits with 0 failed requests.
  - C2 in part: `server/server.ts:96` turns the server logger on (PR #100). Redaction paths, the logged error handler and job failure counts remain.
- What the C1 pilot taught: each control adds a table, route or setting whose name needs approval first (design section 7); the browser role sweep (`scripts/role_sweep.py`) assumes app codes that the default settings refuse, so it needs a virtual passkey before it can gate a unit.
- Entry: Phase 0 exit (done); for each unit, its names from design section 7 approved; for C9, the CodeQL or Semgrep choice made.
- Exit: each control has a test through its real interface or a stand-in for it; `docs/NIST_800_53_MAP.md` updated; the production start-up checks refuse a deployment missing any control.
- Scale: M. Risk: medium. Risks: an agency SSO that lacks phishing-resistant claims (mitigation: the `acr` "phr" or "phrh" rule at `server/config.ts:220`); key handling mistakes (mitigation: the IRS Direct File envelope pattern and Pub 1075).

### Phase 5: the other 11 programs (`/modernize-transform`, one program per unit)

- Scope: Medicaid (12 rows today), TANF, WIC, LIHEAP, SSI, CCDF, Section 8, EITC, VITA, Philadelphia city programs and Summer EBT. For each: the review rule source named and stored, rule records written, the harvested prediction model with equivalence tests.
- Entry: Phase 1 exit (done); for each program, its primary review source stored in `settings/sources/` and named by Graham; the Medicaid pilot passes before the other 10 start.
- Exit: each program's P0 rules at High confidence; per-agency, per-program settings read from published sources with source and date.
- Scale: XL. Risk: high. Risks: no federal QC regime exists for some programs (LIHEAP says no national improper-payment rate exists) (mitigation: Graham decides what "QC" means per program before its unit); scope growth across 11 programs (mitigation: one program per unit, each through the gate).

### Phase 6: staff screens and design system (`/modernize-transform`, UI units)

- Scope: the 35 `[P6]` items in `.handoff/backlog.md`; the 25 QC screens from `jawn-benefits-portal`, copied once with no runtime tie; the design tokens; the USWDS layer (D3); screenshot checks (D11); a review page for waiting role grants.
- Done so far: screen labels read the QC director's name from settings and say "jurisdiction" and "agency" (PR #95).
- Entry: Phase 0 exit (done); a design system choice from the token sources; the browser floor per agency (D13) answered; the browser role sweep running with a virtual passkey.
- Exit: each screen passes axe-core with 0 WCAG 2.1 AA violations and a signed-in walk; Copy standard grade 8 or lower.
- Scale: M. Risk: medium. Risks: portal code ties back to JAWN services (mitigation: no runtime tie, checked by the typecheck); screen text drifts from the Copy standard (mitigation: review each screen against `docs/COPY_STANDARD.md`).

### Phase 7: path to a first agency (owner work with engineering support)

- Scope: the 8 `[P7]` items in `.handoff/backlog.md`, plus:
  - One pilot agency and its sponsor, picked by Graham. Each of the 43 jurisdictions at or above 6% in FY2025 faces the cost share from FY2028, or FY2029 for AK, DE, DC, GA, IL, NM and OR (7 USC 2013(a)(2)(B)(iii)).
  - The agency's security approval: an Authority to Operate on the agency's FedRAMP host, and GovRAMP where the agency uses it. Phase 4 supplies the controls and `docs/NIST_800_53_MAP.md`; the agency signs the approval.
  - Federal funding: an Advance Planning Document when the agency's project reaches $6 million or more (7 CFR 277.18).
  - Graham's 3 field tests: 2 agencies' re-review points, the False Claims Act lawyer, and one agency's vendor rules.
  - The FNA advanced-automation approval packet for the Extra check list (FNS memo of 2025-02-24), drafted in Phase 3 and filed by the agency.
- Entry: Phase 2 exit and Phase 4 exit.
- Exit: one agency has signed to pilot; its security approval and funding path are written down with dates; the field test answers are in this brief.
- Scale: L. Risk: high. Risks: a long agency approval cycle (mitigation: start the agency talks during Phases 2 and 4); procurement rules that need a vendor of record (mitigation: Applied Policy Systems LLC holds the contract; the APD shows the cost).

## Project management: one source of truth

The repository holds the plan and every work item. Everything else reads from it.

| Kind of thing                                                             | Source of truth                                           | Read-only copies                              |
| ------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------- |
| Phases, their scope, entry and exit gates, approvals                      | This brief, `analysis/qc_platform/MODERNIZATION_BRIEF.md` | Notion page, synced once per phase change     |
| Every open work item (defect, gap, follow-up), each tagged with its phase | `.handoff/backlog.md`                                     | Notion harvest board, synced from the backlog |
| Phase 4 control designs                                                   | `docs/PRODUCTION_CONTROLS_DESIGN.md`                      | none                                          |
| Requirement rows                                                          | `settings/spec/row-ids.json`                              | Claude Docs spec                              |
| What was built, checked and merged                                        | Git commits and pull requests on GitHub                   | none                                          |
| Rules for how code is written                                             | `docs/CONVENTIONS.md`                                     | none                                          |

- A work item starts as one backlog line with its phase tag, file and line. It leaves the backlog in the commit that does it.
- A change to a phase's scope or gate is an edit to this brief, committed and approved. A note in chat or in Notion changes nothing.
- When Notion or Claude Docs disagree with the repository, the repository wins and the view is resynced.

## 4. Business walkthroughs

From the 4 flows in `topology.json`.

| Persona                   | What happens                                                                                                                                                                                             | Code today                                                                                                 | Phase that changes it                                                                                        |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| QC reviewer               | Loads the month's sample, opens an assigned case, reads the household record, enters the finding, gets the variance against the Handbook codes, saves it with an audit entry                             | `server/domain/sample_service`, `cases`, `case_file`, `findings`, `calc`, `qc_rules`, `server/audit/chain` | Phase 2 (sampling plan rules, variance exclusions, negative cases); Phase 4 C3 (audit events reach the SIEM) |
| QC supervisor             | Opens the review list, approves or returns a finding, drafts a transmittal, a second person approves it, staff upload the file to FNA outside the platform                                               | `server/domain/cases`, `server/routes/transmittals`, `server/export/snapqcs`                               | Phase 2 (verified layout, test upload, `CaseService` split)                                                  |
| Agency analyst            | Opens the Extra check list, a run scores the month's cases with the approved rule list, flagged and random cases form the list, each is assigned and decided, results are watched for drift and fairness | `server/domain/second_look_*`, `model_monitoring`; `ml_pipeline` unused                                    | Phase 3                                                                                                      |
| Caseworker or QC reviewer | Picks a case in Letters, merges the approved template, checks reading level and address, saves the letter and PDF, batches letters for the mail house                                                    | `server/domain/letters`, `reading_level`, `address_check`, `letters_pdf`                                   | Phase 6 (screens); mailing stays outside the platform                                                        |

## 5. Behavior contract

`BUSINESS_RULES.md` holds 122 P0 rules. 45 are at High confidence and form the regression suite that every phase must keep green:

- Sampling: SAM-01 to SAM-08.
- Case review: REV-01 to REV-04.
- Error findings: ERR-01 to ERR-05, ERR-08 to ERR-10.
- Reporting: REP-01 to REP-06.
- Corrective action: CAP-07 to CAP-10 (Phase 1).
- Liability and cost share: LIA-01 to LIA-04.
- Arbitration: ARB-01 to ARB-05.
- Error prediction guardrails: GRD-01 to GRD-06.

77 P0 rules are below High confidence (2 Medium, 75 Low). Each one blocks the unit that implements it until an SME confirms its record against the stored source: SAM-12, 13, 14, 16; REV-05 to 07, 10, 12 to 23, 26 to 29; ERR-07; REP-07, 10, 11, 16, 17; LIA-06 to 22, 24 to 44, 47 to 50; ARB-10 to 14.

## 6. Validation strategy

| Phase      | Validation                                                                                                                                                                                | Why                                                                                  |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 2          | Characterization tests from published FNA and eCFR examples; Z3 and evaluator agreement on every case; equivalence tests against the JAWN source commit                                   | Money and federal rules; the law is the oracle, and JAWN is checked against it       |
| 2 (export) | Test upload to SNAP-QCS                                                                                                                                                                   | No public layout spec exists; the upload is the only oracle                          |
| 3          | Back-test on public QC data with a held-out year, run e as the leak comparison; property tests on the 7 controls; monthly equity report                                                   | Disparate-impact exposure; the 2026-11-07 run measured the gaps, so they are tracked |
| 4          | Integration tests through each real interface or a stand-in (SSO, SIEM, KMS, ClamAV, Postgres TLS); start-up refusal tests; browser role sweep                                            | Controls fail closed only if the boundary is tested                                  |
| 5          | Same as Phase 2, per program; the Medicaid pilot first                                                                                                                                    | Each program has its own law                                                         |
| 6          | axe-core, browser role sweep with a virtual passkey, Copy standard review                                                                                                                 | WCAG 2.1 AA and Section 508                                                          |
| Every PR   | `npm run verify` green on the PR head (CircleCI, a hand-started `verify.yml` run, or the session gate): checks, 3 test parts on Postgres 18.6, changed-line coverage of 90%; Codacy green | The merge gate (`CLAUDE.md`, "Git")                                                  |

## 7. Open questions

- [ ] Phase 3: name for the back-test results file in the repo (suggested `analysis/qc_platform/BACKTEST.md`).
- [ ] Phase 3: the earned-income false-flag gap (2.8% against 15.5% at 10% flagged): accept with monthly monitoring, set a cap, or change the inputs.
- [ ] Phase 3: add a deterministic recompute check to the rule engine for the benefit-near-maximum and high-income pattern.
- [ ] Phase 4 C3: names for the cursor table and the batch size, timeout and alert-delay settings (defaults 500 rows, 10 s, 15 minutes).
- [ ] Phase 4 C9: CodeQL or Semgrep.
- [ ] Phase 6: name for the role-grant review page.
- [ ] Phase 2: who signs off the tier 2 sampling and trigger records; the SNAP-QCS test upload procedure; the 2026 FNA form names for the 380 and 245.
- [ ] Phase 2: rounding for `qc.liability.amount_cents` (7 CFR 275.23(d)(2)).
- [ ] Phase 5: what "QC review" means for programs with no federal QC regime (LIHEAP, Philadelphia city programs, VITA), and the primary source for each.
- [ ] Phase 7: the 2 agencies for re-review points, the FCA lawyer, one agency's vendor rules.
- [ ] Phase 6: browser versions each agency's staff use (D13); who runs the signed-in walks.
- [ ] Owner: add the `CODACY_PROJECT_TOKEN` repository secret; remove `CODACY_API_KEY` (name ends in a space) from the Default environment; check why the Codacy API answers 404 for the repo.
- [ ] Owner: protect `main` so `verify.yml` must pass before a merge.

## 8. Approval

```
Approved by: Graham O'Neill  Date: 2026-11-07
Approval covers: Full plan
```

Earlier approvals, kept as a record. They covered the brief as it read on those dates:

| Version or amendment | Approved by    | Date       | Covered                                                    |
| -------------------- | -------------- | ---------- | ---------------------------------------------------------- |
| First brief          | Graham O'Neill | 2026-11-01 | Phases 0 and 1                                             |
| Amendment 1          | Graham O'Neill | 2026-11-01 | Phases 2 to 7                                              |
| Amendment 2          | Graham O'Neill | 2026-11-06 | The 2026-11-06 added scope in Phases 2 and 4, every-PR row |
