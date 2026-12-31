---
description: "The target state of qc-platform, the federal rules it must follow, and what the code builds today."
---

# qc-platform: Technical North Star (target-state specification)

This page waits for the owner's decision. Nothing here is final until Graham approves it. The page was checked against the code on October 23, 2026. The test suite was not run for this check.

{% hint style="info" %}
Open question for Graham: the old page listed these source files: `scope/MARKET_AND_PEERS.md`, `RESEARCH_LEDGER.md`, `REQUIREMENTS_TO_CODE.md`, `GRAND_SYNTHESIS.md` and `synthesis/01-04`. None is in this repository. Where should these files live, so this page can link to them?
{% endhint %}

## What the platform is

qc-platform runs the SNAP quality control (QC) review cycle for an agency. The cycle follows 7 CFR 275 and FNS Handbook 310. The platform adds predictive analytics. It runs beside an eligibility system, or inside one. It uses one codebase and per-agency settings only. It reads from the eligibility system and never writes back.

The goal: an agency's QC unit can sample, review, determine, clear, dispute and transmit every case for a fiscal year in the platform. It does this inside the 115-day clock. Every computation can be reproduced from stored inputs. Every decision names a person.

For how the parts fit together, see [Architecture](ARCHITECTURE.md).

## Federal rules the platform must follow

Each rule below has a source. The last column says where the value or logic lives. Values are not copied here. Read them from the rule records in `settings/rules/` (see [Rule file layout](rules-layout.md)).

| Rule                                                                                                            | Source                     | Where it lives                                                                                                                               |
| --------------------------------------------------------------------------------------------------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Review each sampled case and compute FNS-380 lines 1 to 34.                                                     | Handbook 310, FNS-380      | `server/domain/calc.ts` and `server/domain/lines.ts`. Money is whole cents.                                                                  |
| An error counts only when it is greater than the tolerance. The tolerance changes each fiscal year.             | Policy memos, one per year | Rule `snap.param.tolerance` in `settings/rules/snap.json`, one record per fiscal year.                                                       |
| Finalize and transmit within 115 days of the end of the sample month.                                           | 7 CFR 275.21(b)(2)         | Rule `qc.disposition_days` in `settings/rules/snap-qc-procedure.json`. `server/domain/deadlines.ts` computes the date.                       |
| Arbitration lasts 20 calendar days.                                                                             | Handbook 310 chapter 14    | Rule `qc.arbitration_days`. `server/domain/deadlines.ts` and `server/domain/disputes.ts`.                                                    |
| A household has a set window to request a hearing. It is not the 10-day continuation window.                    | 7 CFR 273.15(g)            | Rule `snap.hearing.request_window_days` in `settings/rules/snap.json`.                                                                       |
| The agency's share of benefit cost depends on its payment error rate (PER) tier.                                | 7 U.S.C. 2013(a)(2)(B)     | Rule `snap.cost_share.tiers` in `settings/rules/snap-qc-liability.json`. `server/domain/costshare.ts` and `server/domain/cost_scenarios.ts`. |
| Income is rounded to the dollar by default (A); keeping cents as the TANF program does (B) is an agency option. | 7 CFR 273.10(e)(1)(ii)     | Rule `snap.opt.round_income_to_dollar`.                                                                                                      |
| The homeless deduction comes off net income and excludes the excess shelter deduction.                          | 7 CFR 273.9(d)(6)(i)       | Rule `snap.param.homeless_ded` and `server/domain/calc.ts`.                                                                                  |
| Report through SNAP-QCS, using the FNS-380-1 elements.                                                          | FNS                        | `server/export/snapqcs.ts`. The file layout is not verified.                                                                                 |

Not built:

- The actual-cost option for the homeless deduction.
- Picking the error rate of the third fiscal year before for the cost share. `server/domain/costshare.ts` says so in its header.

## Who can do what

`settings/policy/base.json` defines 16 roles. Examples: `qc_reviewer`, `qc_supervisor`, `qc_director`, `policy_staff`, `fna_reviewer` (read and respond), `system_admin`, `security_auditor` (read only) and `service_adapter` (intake only). An agency can rename or add roles in its own settings.

Permissions are data. They combine a role, an action and an office scope. The rules for human gates (HG-1 to HG-14) and separation of duties (SOD-1 to SOD-8) are in the permission checks, not in the web app. Gates that need a recent multi-factor sign-in (step-up) include supervisory review, transmittal approval, disputes and rule changes. The table in [Architecture](ARCHITECTURE.md) lists the gates.

## What is built

Status words: **Built** means code and tests exist. **Partly built** means some of the work exists. **Not built** means no code exists.

| Capability                                | Status       | What the code shows                                                                                                                                                                                                                           |
| ----------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Agency settings checked at start          | Built        | `server/config.ts` (zod). It holds no customer name.                                                                                                                                                                                          |
| Intake                                    | Built        | `POST /api/intake` and `POST /api/intake/batch` in `server/routes/cases.ts`. A case needs a six-digit review number, unique within an agency. A scheduled extract load also exists (`server/iee/`).                                           |
| FNS-380 worksheet, variance, Item 8 codes | Built        | `server/domain/calc.ts`, `variance` and `findings.ts`. Findings are checked against the Handbook code tables.                                                                                                                                 |
| Case stages and case due date             | Built        | `server/domain/stages.ts`. At intake the server sets the due date from the sample month and `qc.disposition_days`. The case list returns `daysLeft`. Alerts use stored rules with the trigger `days_to_deadline` (`server/domain/alerts.ts`). |
| Human gates and separation of duties      | Built        | `server/policy/permissions.ts`. Start-up checks in `server/config.ts`.                                                                                                                                                                        |
| Disputes and arbitration                  | Built        | `server/domain/disputes.ts`, `server/routes/disputes.ts`, the Disputes page, gate HG-6.                                                                                                                                                       |
| Cost-share simulator                      | Built        | `server/domain/costshare.ts`, `server/domain/cost_scenarios.ts`.                                                                                                                                                                              |
| Comparison II logic                       | Built        | `server/domain/calc.ts`, `test/comparison2.test.ts`.                                                                                                                                                                                          |
| Audit log                                 | Built        | `server/audit/chain.ts`. A hash chain that a database trigger protects.                                                                                                                                                                       |
| Sign-in                                   | Built        | Passwords, WebAuthn passkeys, one-time codes for allowed roles, OIDC, SAML, SCIM, sessions, API keys. SAML has a test in `test/saml.verify.test.ts` and no check against a live provider.                                                     |
| Letters and notices                       | Partly built | `server/domain/letters.ts`. Templates are versioned. A reading-grade check runs on each letter. A non-English template needs a translation review. Letters print as tagged PDFs. The mail-house print format is not confirmed.                |
| Sampling (7 CFR 275.11)                   | Partly built | `server/domain/sampling.ts` does the sample-size math. `server/domain/sample_service.ts` stores frames, plans and sample lists. The platform loads the list that the agency draws. A platform-run seeded draw is not built.                   |
| Corrective action plans                   | Partly built | `server/domain/corrective_actions.ts` has the state machine and routes. The trigger from the agency PER is not built.                                                                                                                         |
| FNS-245 and FNS-74A/B forms               | Not built    | The form layouts are not supplied.                                                                                                                                                                                                            |
| Recheck flagged cases list                | Partly built | 18 routes in `server/routes/second_look.ts`, two screens, a back-test, fairness code and publish code. Training on real labelled data is not confirmed. See [Recheck flagged cases list design](SECOND_LOOK_DESIGN.md).                       |
| SNAP-QCS export                           | Partly built | Built from a layout that is not verified against a SNAP-QCS test upload.                                                                                                                                                                      |
| Accessibility audit (WCAG 2.2 AA)         | Not built    | No audit report is in the repository.                                                                                                                                                                                                         |
| Seeded, reproducible platform draw        | Not built    | See Sampling above.                                                                                                                                                                                                                           |

{% hint style="warning" %}
The old page named WCAG 2.1 AA as the target. [Copy standard](COPY_STANDARD.md) targets WCAG 2.2 AA, which is stricter. This page uses 2.2.
{% endhint %}

For test coverage, see [Test map](TEST_MAP.md). Run `npm test` for the current count.

## Rules as data

Every federal and agency parameter lives in a dated, sourced rule record. The engine reads by date.

- A rule at tier 0 or 1 must quote its source. `server/rules/sources.ts` checks that the quote appears in the stored copy of the document.
- `server/domain/qc_rules.ts` marks a rule above tier 1 as provisional. A case that uses a provisional rule lists it.
- A change to a rule goes through the rule-change queue. A director decides it under gate HG-7 with step-up sign-in. The person who proposed it cannot decide it (SOD-4).
- Rule edits are explicit database records; application startup does not import or overwrite rules from source files. See [Database](DATABASE.md).

{% hint style="info" %}
Open question for Graham: the old page said a rule with no primary source blocks transmission when it affects a determination. The code lists such a rule on the case (`provisional` in `server/domain/cases.ts`). It does not block transmission. Should the platform block, or only list?
{% endhint %}

## Predictive analytics

The Recheck flagged cases list is a prioritization aid for reviewer attention. It is never a finding.

- No score appears in a determination.
- A prediction that fails or has too little data returns `unavailable`, never a low score. The result type is in `server/domain/second_look_service.ts`.
- Predictions carry the label `unvalidated_prior` until labelled data supports another label.
- Labels come from the agency's own closed QC reviews that have no open dispute. `server/domain/labelled_cases.ts` holds that logic. A label does not come from a queue flag.
- A person other than the trainer approves a model change, under the gate for Recheck flagged cases list settings (HG-10).

Not built: a back-test against QC outcomes with real data. The formula for PER sampling variance is unverified.

## Human review

Gates HG-1 to HG-14 are human-only. The server refuses a gate decision from an API key or from a machine draft. Machine drafts, such as translations and text suggestions, wait in a review queue until a named person signs.

## Connections to other systems

Inbound: the intake API, scheduled extract loads, OIDC and SAML. Outbound: the SNAP-QCS export and PDF files. Mail, text and model providers are off by default. A call goes out only to a host on the agency's `outboundHosts` list (`server/outbound.ts`).

## Requirements that apply to every part

- Every query and every job stays inside one agency. See [Database](DATABASE.md).
- No customer-visible agency names in shared screens.
- A computation can be reproduced from its stored inputs. `case_results` stores the result, an input hash and the rule trace when a case clears.
- Every stage change is audited, and so is reading a case (`case.read` in `server/domain/cases.ts`).
- Notices use plain language, with a reading-grade check.

## What is left to decide

These items were unverified on the old page. They are open questions, not assumptions.

- FY2027 error tolerance sign-off. The rule for it is tier 1 in `settings/rules/snap.json`.
- The earned-income 20 percent rounding rule.
- Whether element 110 (Age) can be coded.
- The FNS-380-1 record layout.
- The layouts of FNS-388, FNS-810, FNS-811, FNS-245 and FNS-74A/B.
- The definition of the CAP trigger under 7 CFR 275.16.
- The formula for the PER variance estimator.
- The hosting decision and the backup targets.
- Each agency's sampling plan.
- Labelled outcome data.
- Requirement IDs for the Delaware, Florida, Georgia, Minnesota and Pennsylvania bids. Trace them in the requirements map before any bid claim.

## What to build next

The live work list is on the QC Platform Build Status dashboard. In spec order:

1. A seeded draw, only if the agency's sampling plan names the platform. Ask the agency.
2. The corrective action trigger from the agency PER. It needs the 275.16 definition.
3. FNS-245 and FNS-74A/B, once the forms are supplied.
4. The WCAG 2.2 AA audit.
5. Port or drop the remaining JAWN items.

Front-end work waits for updated screens from Graham.

## Disputes and arbitration

Source: Handbook 310 chapter 14, October 2021 edition, Change 1. The current edition (October 2025, with PM 26-04 and PM 26-06) was not checked.

The backend is `server/domain/disputes.ts`, with the table `disputes` and gate HG-6. The gate needs a director, step-up sign-in and a written reason. The screen is the Disputes and arbitration page.

Three readings are unconfirmed. Confirm them with the program.

- The weekend and holiday extension applies after the late-disposition reduction.
- The reduction also applies to the new 20 days of a revised letter.
- The Handbook's August 3 example for an April sample month disagrees with the 115-day count, which gives August 23. The code does not use that example.
