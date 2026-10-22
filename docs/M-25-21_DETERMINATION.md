# OMB M-25-21 determination for the extra check list

Status: DRAFT for Graham O'Neill's decision. Prepared 2026-10-14, corrected 2026-10-21 against the memorandum text (OMB M-25-21, April 2025). Nobody has signed it.

## What was asked

Whether the extra check list is a "high-impact" use of AI under OMB memorandum M-25-21 (which replaced M-24-10), and what follows either way.

## The test, from the primary text

High-impact means AI whose output serves as a principal basis for decisions or actions with a legal, material, binding or significant effect on rights or safety. A determination is possible whether or not a human oversees the decision.

Section 6 lists purposes where such use is presumed high-impact. Item (m) names the ability to apply for or adjudicate requests for critical federal services and benefits, determination of continued eligibility for ongoing benefits, detection of fraudulent use or attempted use of government services, and adjudication of penalties in the context of government benefits. For a use in a listed purpose, an agency official must send the Chief AI Officer written documentation when deciding that it is not high-impact. The Chief AI Officer may revisit that decision at any time.

The seven minimum practices in Section 4(b) for high-impact use are:

1. Pre-deployment testing.
2. An AI impact assessment.
3. Ongoing monitoring for performance and adverse impacts.
4. Human training and assessment for operators.
5. Human oversight with a fail-safe.
6. Consistent remedies or appeals.
7. Feedback from end users and the public.

## Determination proposed

The screen is not a principal basis for any decision about a household:

1. It ranks cases for a human supervisor. A reviewer or supervisor accepts or rejects each suggestion and the disposition is recorded with a reason (gate HG-2).
2. The federal QC sample stays random. A static scan in the test suite fails if any screen file can reach sample selection (7 CFR 275.11 to 275.12).
3. A case with missing evidence shows `unavailable` with a reason and goes to manual review. It is never shown as low or as high.
4. It does not change benefits, eligibility, notices or findings. Findings and supervisory review remain human gates (HG-1, HG-3).
5. Every prediction is stored append-only with the model, version, digest and provenance `unvalidated_prior`.

On those facts the screen is outside the high-impact definition. A QC error review is not a determination of continued eligibility and not a fraud finding, so item (m) does not name it. If the decision-maker reads item (m) more widely, the written notice above applies.

M-25-21 binds federal agencies. For a jurisdiction it is a reference framework, so this note records the reasoning and does not claim a legal obligation.

## Conditions that void this determination

Re-decide before any of these happens: the screen's output feeds a household-facing action; it influences which cases enter the federal sample; it is used to deny, reduce or delay a benefit; or a reviewer is no longer free to reject a suggestion without a reason being read.

## Practices kept anyway

Mapped to the seven minimum practices:

| Practice                      | What exists                                                                                            | Gap                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| Pre-deployment testing        | Back-test and promotion gates are built (`server/domain/second_look_backtest.ts`, slice 6, 2026-10-14) | No test plan document                  |
| Impact assessment             | None                                                                                                   | Write one before production use        |
| Ongoing monitoring            | Fairness and drift checks (`server/domain/second_look_fairness.ts`, slice 7)                           | Not scheduled                          |
| Human training                | Staff training with pass marks is built                                                                | Not checked for this screen            |
| Human oversight and fail-safe | Disposition with a reason (HG-2); unavailable path tested                                              | None                                   |
| Remedies or appeals           | The screen changes no household outcome                                                                | Not applicable while condition 4 holds |
| Feedback                      | None                                                                                                   | Add a feedback route for reviewers     |

Settings change only through a governed gate (HG-10) with a second person. Fairness and back-test results are required before any promotion.

## Open before signing

- Name of the decision-maker and the date.
- Whether the jurisdiction's own AI policy sets a stricter test.
- The screen stays labelled `unvalidated_prior` and is not used to rank cases in production until an impact assessment and a test plan exist.
