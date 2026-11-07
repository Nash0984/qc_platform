<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# qc_platform modernization brief

Written 2026-11-01 by `/code-modernization:modernize-brief`. Status: Phases 0 and 1 approved by Graham O'Neill on 2026-11-01 and done; Phases 2 to 7 approved by Graham O'Neill on 2026-11-01, as written in this brief. The approver steers the work by editing this file: an edited entry or exit criterion binds the execution commands; a note in chat does not.

Built from these inputs (git commit dates):

| Input                                                                                                                            | Branch and commit | Date       |
| -------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ---------- |
| `ASSESSMENT.md`, `topology.json`, `call-graph.mmd`, `critical-path.mmd`, `data-lineage.mmd`, `BUSINESS_RULES.md`, `PREFLIGHT.md` | PR #74, `91884f0` | 2026-10-30 |
| `DELTA_CATALOG.md`, `BASELINE.md`, `PLAYBOOK.md`, `UPLIFT_NOTES.md`                                                              | PR #77, `6169269` | 2026-10-31 |
| `topology.json` (refreshed)                                                                                                      | PR #94, `515d9ac` | 2026-11-06 |
| `ASSESSMENT.md`, `ARCHITECTURE.mmd` (refreshed)                                                                                  | PR #96, `7870975` | 2026-11-06 |

Updated 2026-11-06 by `/code-modernization:modernize-brief` from the refreshed assessment and map, keeping the 2026-11-01 approval (owner pop-up, 2026-11-06). The update adds findings to the Phase 2 and Phase 4 scopes and the validation table; it changes no phase order, entry or exit criterion, and the approver signs the added scope below. Known drift since the 2026-10-30 inputs: PR #77 added S4, S9 and S11 (2026-10-31 to 11-01) and has 1,307 tests; PR #78 makes Z3 decide every case. The counts quoted below are from the inputs and read slightly low.

## 1. Objective

qc_platform is a 127,351-line TypeScript system (Fastify 5, PGlite or Postgres, React portal) that covers SNAP quality control under 7 CFR 275. The target is the same stack on its newest stable versions, holding every QC piece from every JAWN repo for the 12 release-1 programs, each piece checked against the law and against its source by an equivalence test. The timing comes from P.L. 119-21: from FY2028 (FY2029 for 7 jurisdictions under (B)(iii)) a jurisdiction with a payment error rate of 6% or more pays 5% to 15% of SNAP benefit costs (7 USC 2013(a)(2)(B)). FY2025's national rate was 10.62%, and 43 of 53 jurisdictions (41 States, DC and Guam) were at or above 6% (FNA FY2025 rates, published 2026-06-24). The stack uplift is done (Node 26.13.0, every package current, 0 test results changed), so the remaining work is the harvest and the release-1 gaps.

## 2. Target architecture

```mermaid
C4Container
  title qc_platform release 1 (one deployment per agency)
  Person(reviewer, "QC reviewer and supervisor", "Agency staff")
  Person(analyst, "Agency analyst", "Works the Extra check list")
  Person(admin, "Agency administrator")
  System_Ext(sso, "Agency sign-in", "Entra, Okta or Google over OIDC or SAML")
  System_Ext(iee, "Agency eligibility system", "Read only")
  System_Ext(fna, "FNA SNAP-QCS", "Federal QC upload")
  System_Ext(siem, "Agency SIEM", "Audit events")
  System_Ext(kms, "Agency KMS", "Data keys")
  System_Ext(clam, "Agency ClamAV", "Upload scan")
  System_Boundary(qc, "qc_platform") {
    Container(portal, "Staff web app", "React, Vite, USWDS layer", "Screens from jawn-benefits-portal, WCAG 2.1 AA")
    Container(api, "API server", "Node 26, Fastify 5", "Routes, gates, policy, audit chain")
    Container(engine, "Rule engine", "Rule records + Z3", "Decides each case; unsat cores name failed rules")
    Container(flag, "Extra check list", "Rules plus harvested models", "7 legal controls, drift and fairness watch")
    Container(letters, "Letters", "Templates + PDF browser", "Plain language, PDF/UA")
    Container(export, "SNAP-QCS export", "File builder", "Verified layout, test upload")
    ContainerDb(db, "Database", "Postgres on the agency's FedRAMP host", "Cases, findings, audit log")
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
  Rel(api, db, "SQL over TLS")
  Rel(engine, settings, "Reads rule records")
  Rel(api, sso, "Signs staff in")
  Rel(api, iee, "Reads case facts")
  Rel(export, fna, "Upload file")
  Rel(api, siem, "Sends audit events")
  Rel(api, kms, "Wraps data keys")
  Rel(api, clam, "Scans uploads")
```

| Today (component or source)                                                  | Target                                                                                      |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `server/domain/*` (101 modules), `server/routes/*` (51)                      | API server; `server/domain/cases.ts` (2,474 lines, 8 tables) split by duty                  |
| `server/rules/*` evaluator and `smt.ts`                                      | Rule engine: Z3 decides, the evaluator shows steps (PR #78)                                 |
| `server/domain/second_look_*`, `ml_pipeline/` (0 edges today)                | Extra check list with harvested `jawn-quality-control` models (prediction, drift, fairness) |
| `server/export/snapqcs.ts` (layout unverified, no upload)                    | SNAP-QCS export with a verified layout and a passing test upload                            |
| `portal/pages/*` (56), `portal/components/*` (42)                            | Staff web app with the 25 QC screens from `jawn-benefits-portal`                            |
| `settings/rules/*` (977 SNAP rows, 12 Medicaid, 0 for 10 programs)           | Rule records for all 12 programs, each from a named, stored primary source                  |
| `jawn-iee` and `jawn-quality-control` prediction code (two diverging copies) | One harvested copy per program, with equivalence tests                                      |
| PGlite in development                                                        | Postgres on each agency's FedRAMP host; Supabase for development only                       |
| Audit hash chain                                                             | SIEM events as the main control, chain and signed checkpoints as extra (S5)                 |

## 3. Phased sequence

The stack uplift (Node 24 to 26, every package) is finished and is not a phase: `PLAYBOOK.md` and `UPLIFT_NOTES.md` record it. The remaining work rebuilds by harvest. Each piece comes in once from JAWN, passes the five checks (law agrees, tests prove the legal answer, security and privacy hold, it fits the product design, the product needs it) and lands as is, adapted, rebuilt, or raised to Graham. The execution command for harvest phases is `/code-modernization:modernize-transform`, module by module into the existing tree. Phase 1 is a pilot, and this brief is a hypothesis: what the pilot surfaces is expected to change the later phases, and a brief regenerated after the pilot is the normal path.

```mermaid
flowchart LR
  P0[Phase 0: merge and baseline] --> P1[Phase 1: pilot harvest, 275.16 b triggers]
  P1 --> P2[Phase 2: SNAP QC complete]
  P2 --> P3[Phase 3: Extra check list on models]
  P1 --> P5[Phase 5: 11 more programs]
  P0 --> P4[Phase 4: production controls]
  P0 --> P6[Phase 6: staff screens and design]
  P2 --> R[Release 1]
  P3 --> R
  P4 --> R
  P5 --> R
  P6 --> R
  P2 --> P7[Phase 7: path to a first agency]
  P4 --> P7
  P7 --> R
```

### Phase 0: merge and baseline (no command; owner merges)

- Scope: merge PR #77 (uplift, S2 to S4, S7, S9, S11), then rebase and merge PR #78 (Z3 decides), then PR #74 (analysis files) and PR #79 (workflow guide).
- Entry: PR #77 and PR #78 green on CircleCI at their current heads.
- Exit: `main` holds all four; `npm run verify` passes on `main` in CircleCI; one `analysis/qc_platform/` folder on `main`.
- Scale: S. Risk: low. Risks: the #78 rebase conflicts in `package.json` (mitigation: rebase onto merged #77 and rerun `test/solve.test.ts`); stale counts in this brief (mitigation: regenerate after Phase 1).

### Phase 1: pilot harvest (`/modernize-transform`)

- Scope: one representative unit, the 7 CFR 275.16(b) corrective action triggers (payment, negative and not-complete records `qc.cap.*_trigger_pct`), run through the rule engine and Z3. It touches rule records, the engine, a JAWN source (`jawn-iee/source/quality-control/cap/correctiveActionPlan.service.ts`, whose rolling 6-month trigger is rejected as a legal trigger) and the corrective action screens.
- Entry: Phase 0 exit met; `jawnarch` cloned in full at `b75fbe6cf` (read only); the harvest recipe written as a playbook in `analysis/qc_platform/`.
- Exit: CAP-07 to CAP-10 at High confidence (a test proves each); Z3 and the evaluator agree on every trigger case (no `EngineMismatch`); the commit names the JAWN source file and commit; this brief regenerated with the pilot's findings.
- Scale: S. Risk: medium. Risks: the recipe misses a step that later phases need (mitigation: that is the pilot's purpose; the playbook is revised before fan-out); the trigger rates differ from FNA's official rates (mitigation: staff enter the FNA-published rates).
- Entry check, 2026-11-01: Phase 0 met (`main` at `680fcc9` holds #77, #78, #74, #79). `jawnarch` cloned in full at `b75fbe6cf` (15 branches, 4,837 files, push disabled). The 3 threshold records are tier 0, signed off by Graham O'Neill on 2026-10-12, and each quoted snippet is in the stored `settings/sources/ecfr-7cfr-275.xml`: `qc.cap.payment_error_trigger_pct` 6 (275.16(b)(1)), `qc.cap.negative_error_trigger_pct` 1 (275.16(b)(2)), `qc.cap.not_complete_trigger_pct` 5 (275.16(b)(4)). The playbook is still to write.
- Found at entry: `correctiveActionTriggers()` (`server/domain/corrective_actions.ts:165`) is tested in `test/corrective_actions.verify.test.ts` (13 tests) but has no caller, no route and no screen, and it runs on the evaluator only.
- Approved plan, Graham O'Neill, 2026-11-01:
  1. `QcRules.correctiveActionTest` answers on Z3 as well as the evaluator; a difference throws `EngineMismatch`.
  2. A trigger check that staff run: they enter the FNA-published payment and negative error rates with the FNA notice date; the platform counts the not-complete shares from its own sample records.
  3. Adapted from JAWN `checkThresholdAndAutoFlag` (`jawn-iee/source/quality-control/cap/correctiveActionPlan.service.ts:205-273` at `b75fbe6cf`): when an item is met and no open plan exists for the fiscal year, a draft plan is made for a person to complete and approve. Not carried: the rolling 6-month count of open error reports, the fixed 0.06 and the invented FNS XML export.
  4. Route `POST /api/corrective-actions/trigger-check` (permission `ca:write`), audit action `ca.trigger_check`.
  5. The harvest recipe in `analysis/qc_platform/HARVEST_PLAYBOOK.md`.

- Result, 2026-11-01 (`8695df2`, PR #80): exit criteria met. CAP-07 to CAP-10 are High; Z3 and the evaluator agree at, below and above every threshold; the commit names the JAWN source and commit. The playbook is `HARVEST_PLAYBOOK.md`.
- What the pilot taught, for Phases 2 to 5:
  - The SMT compiler needed a fix before Z3 could read percents (`server/rules/smt.ts`). Expect more such gaps in the money and rate rules of Phase 2; `eq` and `ne` still refuse an Int beside a Real.
  - Built and tested code can still be unreachable. Check for a caller, a route and a screen before counting a rule as done.
  - QC cases store no completed or not-complete disposition, so 7 CFR 275.16(b)(4) and the FNS-380 reporting rules need one. This is Phase 2 work.
  - Official FNA figures are typed in with their notice date. A Phase 2 unit should compare them with `OfficialRates`.
  - The JAWN code read so far is a pattern, not a source of values. Each piece needed its numbers moved into rule records.

### Phase 2: SNAP QC complete (`/modernize-transform`)

- Scope: the `[P2]` items in `.handoff/backlog.md`, and the 75 Low and 2 Medium P0 rules in `BUSINESS_RULES.md`: sampling plan rules (SAM-12 to 16), variance exclusions and negative cases with the FNS-245 schedule (REV-05 to 29), reporting (REP-07, 10, 11, 16, 17), liability and cost share under 7 CFR 275.23 (LIA-06 to 50), federal re-review (ARB-10 to 14). Also the verified SNAP-QCS layout and a test upload, the duplicate tier 0 and tier 2 records reduced to one, and `qc.liability.amount_cents` rounding.
- Added 2026-11-06 (assessment): bare catches in `server/rules/ruleset.ts:126,146,159` turn an ambiguous rule into "not in force"; split `CaseService` (`server/domain/cases.ts:367-2634`, 54 methods) along the units that touch it; the 3 old case-access SQL copies onto `CASE_REF_SQL`.
- Progress: unit 1, the per-case FNA-380-1 disposition, merged in PR #88 (`feb0320`).
- Entry: Phase 1 exit met; harvest playbook approved; SME confirmation recorded for each Low rule before its unit starts.
- Exit: every SNAP P0 rule at High confidence; a test FNA upload passes; `git grep -w FNS` returns only citations and history.
- Scale: L. Risk: high. Risks: money rules wrong in front of FNA (mitigation: Z3 proofs plus characterization tests from published FNA examples); the SNAP-QCS layout has no public spec (mitigation: the test upload is the oracle; Graham obtains the procedure).

### Phase 3: Extra check list on harvested models (`/modernize-transform`)

- Scope: the `[P3]` items in `.handoff/backlog.md`, and the 7 legal controls decided 2026-10-31; the `jawn-quality-control` models for prediction, drift and fairness (`computeSmtDemographicProxyParity`, CCN 90, needs equivalence tests); Second look, pre-approval and labelled cases moved onto Z3; `ml_pipeline` wired with a caller.
- Entry: Phase 2 exit for the SNAP rules the list reads; the back-test (FY2022 train, FY2023 test) reproduced on the harvested code.
- Exit: GRD-01 to 06 still High; the monthly equity report runs; the per-flag log exists; the FNA advanced-automation approval packet (FNS memo of 2025-02-24) is drafted per agency.
- Scale: M. Risk: high. Risks: disparate-impact exposure under 7 CFR 15b.4(b)(4) and 45 CFR 90.12(b) (mitigation: age, disability and protected traits never inputs; false-flag gap tests); a model that drifts after harvest (mitigation: drift watch and the 19.1% earned-income false-flag gap tracked monthly).

### Phase 4: production controls (`/modernize-transform`, security units)

- Scope: the `[P4]` items in `.handoff/backlog.md`, and S1 SAML assurance, S5 SIEM audit events, S6 agency SSO first with passkeys as fallback, S8 envelope encryption with agency KMS, S10 Semgrep or CodeQL plus a CycloneDX SBOM; encrypted database connections; a deployment description for the agency's FedRAMP host.
- Added 2026-11-06 (assessment): SEC-101(c), High, an admin can create a second admin with chosen roles (`server/routes/admin.ts:143-155`); the server logger is off (`server/app.ts:168`), so scheduled-job failures are lost; the SIEM forwarder drops events silently (`server/audit/siem.ts:49,66,75-77,82-84`); outbound calls follow redirects past the host check (`server/outbound.ts:79`); new Low items N-2 to N-5 in `ASSESSMENT.md`.
- Entry: Phase 0 exit; a name approved for each new setting and file (S5, S6, S8, S10); the Semgrep rules license answered.
- Exit: each control has a test through its real interface; `docs/NIST_800_53_MAP.md` updated; the production start-up checks refuse a deployment missing any control.
- Scale: M. Risk: medium. Risks: an agency SSO that lacks phishing-resistant claims (mitigation: the S1 SAML and OIDC acr rules); key handling mistakes (mitigation: follow the IRS Direct File envelope pattern and Pub 1075).

### Phase 5: the other 11 programs (`/modernize-transform`, one program per unit)

- Scope: Medicaid (12 rows today), TANF, WIC, LIHEAP, SSI, CCDF, Section 8, EITC, VITA, Philadelphia city programs and Summer EBT. For each: the review rule source named and stored, rule records written, the harvested prediction model with equivalence tests. The pilot unit is Medicaid, the only one with rows today.
- Entry: Phase 1 exit; for each program, its primary review source stored in `settings/sources/` and named by Graham; the Medicaid pilot passes before the other 10 start.
- Exit: each program's P0 rules at High confidence; per-agency, per-program settings read from published sources with source and date.
- Scale: XL. Risk: high. Risks: no federal QC regime exists for some programs (LIHEAP says no national improper-payment rate exists) (mitigation: Graham decides what "QC" means per program before its unit); scope sprawl across 11 programs (mitigation: one program per unit, each through the gate).

### Phase 6: staff screens and design system (`/modernize-transform`, UI units)

- Scope: the `[P6]` items in `.handoff/backlog.md`, and the 25 QC screens from `jawn-benefits-portal`, copied once with no runtime tie; the design tokens; USWDS layer (D3); screenshot checks (D11).
- Entry: Phase 0 exit; a design system choice from the token sources; the browser floor per agency (D13) answered.
- Exit: each screen passes axe-core with 0 WCAG 2.1 AA violations and a signed-in walk; Copy standard grade 8 or lower.
- Scale: M. Risk: medium. Risks: portal code ties back to JAWN services (mitigation: rule 15, no runtime tie, checked by the typecheck); screen text drifts from the Copy standard (mitigation: review each screen against `docs/COPY_STANDARD.md`).

### Phase 7: path to a first agency (owner work with engineering support)

- Scope: what a State needs before it can run qc_platform on real cases. The `[P7]` items in `.handoff/backlog.md`, plus:
  - One pilot agency and its sponsor, picked by Graham. Each of the 43 jurisdictions at or above 6% in FY2025 faces the cost share from FY2028, or FY2029 for AK, DE, DC, GA, IL, NM and OR (7 USC 2013(a)(2)(B)(iii)).
  - The State's security approval: an Authority to Operate on the State's FedRAMP host, and GovRAMP (formerly StateRAMP) where the State uses it. Phase 4 supplies the controls and `docs/NIST_800_53_MAP.md`; the State signs the approval.
  - Federal funding: an Advance Planning Document when the State's project reaches $6 million or more (7 CFR 277.18).
  - Graham's 3 field tests: 2 States' re-review points, the False Claims Act lawyer, and one State's vendor rules.
  - The FNA advanced-automation approval packet for the Extra check list (FNS memo of 2025-02-24), drafted in Phase 3 and filed by the agency.
- Entry: Phase 2 exit (SNAP P0 rules proved, a test FNA upload passes) and Phase 4 exit (production controls tested).
- Exit: one agency has signed to pilot; its security approval and funding path are written down with dates; the field test answers are in this brief.
- Scale: L. Risk: high. Risks: a long State approval cycle (mitigation: start the State talks during Phases 2 and 4); procurement rules that need a vendor of record (mitigation: Applied Policy Systems LLC holds the contract; the APD shows the cost).

## Project management: one source of truth

The repository holds the plan and every work item. Everything else reads from it.

| Kind of thing                                                             | Source of truth                                           | Read-only copies                              |
| ------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------- |
| Phases, their scope, entry and exit gates, approvals                      | This brief, `analysis/qc_platform/MODERNIZATION_BRIEF.md` | Notion page, synced once per phase change     |
| Every open work item (defect, gap, follow-up), each tagged with its phase | `.handoff/backlog.md`                                     | Notion harvest board, synced from the backlog |
| Requirement rows                                                          | `settings/spec/row-ids.json`                              | Claude Docs spec                              |
| What was built, checked and merged                                        | Git commits and pull requests on GitHub                   | none                                          |
| Rules for how code is written                                             | `docs/CONVENTIONS.md`                                     | none                                          |

- A work item starts as one backlog line with its phase tag, file and line. It leaves the backlog in the commit that does it.
- A change to a phase's scope or gate is an edit to this brief, committed and approved. A note in chat or in Notion changes nothing.
- Notion and Claude Docs are views for people. When they disagree with the repository, the repository wins and the view is resynced.

## 4. Business walkthroughs

| Persona                   | What happens                                                                                                                                                                                             | Code today                                                                                                 | Phase that changes it                                                             |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| QC reviewer               | Loads the month's sample, opens an assigned case, reads the household record, enters the finding, gets the variance against the Handbook codes, saves it with an audit entry                             | `server/domain/sample_service`, `cases`, `case_file`, `findings`, `calc`, `qc_rules`, `server/audit/chain` | Phase 2 (sampling plan rules, variance exclusions, negative cases); Z3 in Phase 0 |
| QC supervisor             | Opens the review list, approves or returns a finding, drafts a transmittal, a second person approves it, staff upload the file to FNA outside the platform                                               | `server/domain/cases`, `server/routes/transmittals`, `server/export/snapqcs`                               | Phase 2 (verified layout and test upload); `cases.ts` split                       |
| Agency analyst            | Opens the Extra check list, a run scores the month's cases with the approved rule list, flagged and random cases form the list, each is assigned and decided, results are watched for drift and fairness | `server/domain/second_look_*`, `model_monitoring`; `ml_pipeline` unused                                    | Phase 3                                                                           |
| Caseworker or QC reviewer | Picks a case in Letters, merges the approved template, checks reading level and address, saves the letter and PDF, batches letters for the mail house                                                    | `server/domain/letters`, `reading_level`, `address_check`, `letters_pdf`                                   | Phase 6 (screens); mailing stays outside the platform                             |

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

77 P0 rules are below High confidence (2 Medium, 75 Low); Phase 1 raised CAP-07 to CAP-10 to High. Each one blocks the phase that implements it until an SME confirms its record against the stored source: SAM-12, 13, 14, 16; REV-05 to 07, 10, 12 to 23, 26 to 29; ERR-07; REP-07, 10, 11, 16, 17; LIA-06 to 22, 24 to 44, 47 to 50; ARB-10 to 14.

## 6. Validation strategy

| Phase      | Validation                                                                                                                                              | Why                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 0          | CircleCI full run; `BASELINE.md` comparison                                                                                                             | The merge changes no behavior; the baseline proves it                                         |
| 1, 2       | Characterization tests from published FNA and eCFR examples; Z3 and evaluator agreement on every case; equivalence tests against the JAWN source commit | Money and federal rules; the law is the oracle, and JAWN is checked against it, never trusted |
| 2 (export) | Test upload to SNAP-QCS                                                                                                                                 | No public layout spec exists; the upload is the only oracle                                   |
| 3          | Back-test on public QC data; property tests on the 7 controls; monthly equity report                                                                    | Disparate-impact exposure; models need measured, not assumed, behavior                        |
| 4          | Integration tests through each real interface (SSO, SIEM, KMS, ClamAV stand-ins); start-up refusal tests                                                | Controls fail closed only if the real boundary is tested                                      |
| 5          | Same as 1 and 2, per program; the Medicaid pilot first                                                                                                  | Each program has its own law                                                                  |
| 6          | axe-core, signed-in walk, Copy standard review                                                                                                          | WCAG 2.1 AA and Section 508                                                                   |
| Every PR   | GitHub Actions `.github/workflows/verify.yml` green on the PR head: checks, 3 test parts on Postgres 18.6, diff-cover at 90 percent of changed lines    | Replaces CircleCI (removed in PR #84) and session-only runs; added 2026-11-06                 |

## 7. Open questions

- [x] Phase 0: merge order confirmed as #77, then #78 rebased, then #74 and #79.
- [x] Execution command: `/modernize-transform` into the existing tree (this brief) instead of `/modernize-reimagine`, which the 2026-10-30 plan named and which scaffolds new services under `modernized/`.
- [x] Phase 1 pilot unit: 7 CFR 275.16(b) triggers.
- [ ] Phase 5: what "QC review" means for programs with no federal QC regime (LIHEAP, Philadelphia city programs, VITA), and the primary source for each.
- [ ] Phase 2: who signs off the tier 2 sampling and trigger records; the SNAP-QCS test upload procedure; the 2026 FNA form names for the 380 and 245.
- [ ] Phase 2: rounding for `qc.liability.amount_cents` (7 CFR 275.23(d)(2)).
- [ ] Phase 3: the 2 States for re-review points, the FCA lawyer, one State's vendor rules (field tests).
- [ ] Phase 4: Semgrep rules license or CodeQL; names for S5, S6, S8, S10.
- [ ] Phase 6: browser versions each State's staff use (D13); who runs the signed-in walks (D3, D11).
- [x] The Codacy CLI needs a `CODACY_API_TOKEN` network secret in the environment settings (done 2026-11-06 as network secrets for app.codacy.com and api.codacy.com).
- [ ] Coverage reaches Codacy only after the owner adds the `CODACY_PROJECT_TOKEN` repository secret on GitHub.
- [ ] Protect `main` so the verify workflow must pass before a merge.

## 8. Approval

```
Approved by: Graham O'Neill  Date: 2026-11-01
Approval covers: Phase 1 only (with Phase 0)
```

The block above is the first signature and stays as signed. Later approvals amend it:

| Amendment | Approved by    | Date                | Covers                                                                                                   |
| --------- | -------------- | ------------------- | -------------------------------------------------------------------------------------------------------- |
| 1         | Graham O'Neill | 2026-11-01          | Phases 2 to 7, as written in this brief                                                                  |
| 2         | Graham O'Neill | 2026-11-06 (pop-up) | The 2026-11-06 added scope: Phase 2 and Phase 4 additions, the every-PR validation row, 2 open questions |

Current approval: Phases 0 to 7, with amendment 2's added scope.
