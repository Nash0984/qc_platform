---
description: "Sets out whether the Recheck flagged cases list is a high-impact use of AI under OMB memorandum M-25-21. Gives the proposed answer and the practices in place."
---

# OMB M-25-21 determination for the Recheck flagged cases list

{% hint style="warning" %}
Nobody has signed this determination. The page waits for the owner's decision. It was prepared on October 14, 2026, corrected on October 21, 2026, and rebuilt from the code on October 23, 2026.
{% endhint %}

{% hint style="info" %}
This page records facts and sources. It is not legal advice. The Office of Management and Budget (OMB) memorandum text was read on October 23, 2026, at [M-25-21 on whitehouse.gov](https://www.whitehouse.gov/wp-content/uploads/2025/02/M-25-21-Accelerating-Federal-Use-of-AI-through-Innovation-Governance-and-Public-Trust.pdf).
{% endhint %}

## What was asked

Is the Recheck flagged cases list a "high-impact" use of artificial intelligence (AI) under OMB memorandum M-25-21? And what follows either way? The memorandum is dated April 3, 2025. It replaced memorandum M-24-10.

## The test, from the memorandum

**Definition (Section 5).** High-impact AI is AI with an output that serves as a principal basis for decisions or actions. The decision or action must have a legal, material, binding or significant effect on one of six things. The third is a person's access to critical government resources or services.

**Human oversight (Section 4(a)).** A high-impact determination is possible whether or not a human oversees the decision.

**Presumed uses (Section 6).** The memorandum lists uses where AI that is a principal basis for an agency decision or action is presumed high-impact. Item (m) names these:

- Applying for, or adjudicating, requests for critical federal services, processes and benefits.
- Determining continued eligibility for ongoing benefits.
- Detecting fraudulent use or attempted use of government services.
- Adjudicating penalties in the context of government benefits.

**Written documentation (Section 4(a)).** Suppose a use falls in a listed category. An agency official who decides it is not high-impact must send written documentation to the Chief AI Officer (CAIO). The CAIO may revisit any determination at any time.

**Minimum practices (Section 4(b)).** High-impact AI needs seven practices:

1. Pre-deployment testing.
2. An AI impact assessment.
3. Ongoing monitoring for performance and adverse impacts.
4. Human training and assessment for operators.
5. Human oversight, intervention and accountability, with a fail-safe where practicable.
6. Consistent remedies or appeals.
7. Feedback from end users and the public.

## Determination proposed

The Recheck flagged cases list is not a principal basis for any decision about a household. The code supports each reason:

1. **It ranks cases for a human.** A flagged sampled case opens one suggestion for its reviewer. The reviewer accepts or rejects it and must give a reason. The decision gate is HG-2. Test: `test/second_look_service.test.ts`, "a flagged sampled case opens exactly one HG-2 suggestion for its reviewer...".
2. **The federal QC sample stays random.** The screen modules never name the sample tables or the sampling code. Scoring every case leaves the sample frames, plans and drawn list unchanged. Tests: the two "PROOF" tests in `test/second_look_service.test.ts`. The rule is 7 CFR 275.11 to 275.12.
3. **Missing evidence never reads as low.** A case with a missing fact shows `unavailable` with a reason and goes to manual review. A case from another program is `unavailable` with the reason `program_not_modelled`. Tests: `test/second_look_service.test.ts`, "a negative case, unreadable case data, and a figure the computation refuses are each recorded as unavailable" and "X-16.6...".
4. **It changes no benefit, notice or finding.** The service never reads or writes the QC sample tables (see the header of `server/domain/second_look_service.ts`). Findings and supervisory review stay human gates (HG-1 and HG-3).
5. **Every result is kept.** Each score is one append-only row in `second_look_predictions`. The row holds the model, the model version, the list file and its SHA-256 digest, and the provenance `unvalidated_prior`. Tests: "predictions are append-only..." and "every run is audited...".

On these facts, the list is outside the high-impact definition. A QC error review is not a determination of continued eligibility and not a fraud finding, so item (m) does not name it. If the decision-maker reads item (m) more widely, the written documentation described above applies.

An open suggestion does hold one thing. It blocks moving a sampled case past determination until the reviewer decides. The test is "an open second-look suggestion blocks moving a sampled case past determination, as every HG-2 suggestion does". This delays the QC review of a case. It does not delay any household benefit.

M-25-21 is addressed to the heads of Executive Branch departments and agencies. For a jurisdiction it is a reference framework. This page records the reasoning and does not claim a legal duty.

{% hint style="warning" %}
Open question for Graham: `docs/SECOND_LOOK_DESIGN.md` (line 61) says M-25-21 tests this use as high-impact. This page proposes the opposite. Decide which is right, then change the other page to match.
{% endhint %}

## Conditions that void this determination

Decide again before any of these happens:

- The list's output feeds an action aimed at a household.
- The list influences which cases enter the federal sample.
- The list is used to deny, reduce or delay a benefit.
- A reviewer can no longer reject a suggestion without someone reading the reason.

## Practices already in place

Each row maps to one of the seven minimum practices.

| Practice                      | What exists                                                                                                                                                                                             | Gap                                                                                   |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Pre-deployment testing        | Back-test and promotion gates (`server/domain/second_look_backtest.ts`, `evaluatePromotion` in `server/domain/second_look_fairness.ts`). `server/domain/second_look_evidence.ts` prepares the evidence. | No written test plan                                                                  |
| Impact assessment             | None                                                                                                                                                                                                    | Write one before production use                                                       |
| Ongoing monitoring            | Monthly precision check (`server/domain/model_monitoring.ts`). A fairness report by group (`server/domain/second_look_fairness.ts`).                                                                    | A person can start the check, and the scheduler runs it daily when `QCP_SCHEDULER=1`. |
| Human training                | Staff training with pass marks (`server/domain/training.ts`)                                                                                                                                            | No module covers the Recheck flagged cases list                                       |
| Human oversight and fail-safe | The reviewer records a decision with a reason (HG-2). One director can turn the list off at once with a reason (`server/domain/second_look_settings.ts`). The unavailable path is tested.               | None                                                                                  |
| Remedies or appeals           | The list changes no household outcome                                                                                                                                                                   | Not applicable while the proposed determination holds                                 |
| Feedback                      | None                                                                                                                                                                                                    | Add a way for reviewers to send feedback                                              |

Settings change only through a governed gate. The administrator proposes a change. The QC director approves it with a fresh second sign-in step (gate HG-10), and never on their own proposal. A change that turns the list on must rest on passing evidence. With no approved settings, the list is off.

## Open before signing

- The name of the decision-maker and the date.
- Whether the jurisdiction's own AI policy sets a stricter test.
- Keep the label `unvalidated_prior` on every result. Do not use the list to rank cases in production until an impact assessment and a test plan exist.
