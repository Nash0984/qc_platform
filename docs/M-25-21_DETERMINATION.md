# OMB M-25-21 determination for the extra check list

Status: DRAFT for Graham O'Neill's decision. Prepared 2026-10-14. Nobody has signed it.

## What was asked

Whether the extra check list is a "high-impact" use of AI under OMB memorandum M-25-21 (which replaced M-24-10), and what follows either way.

## The test, from the primary text as read for docs/SECOND_LOOK_DESIGN.md

High-impact means the AI output is a principal basis for a decision or action with a legal, material, binding or significant effect, whether or not a human is involved. The minimum practices for such uses are pre-deployment testing, an impact assessment, human oversight with a fail-safe, an appeal path and end-user feedback.

## Determination proposed

The screen is not a principal basis for any decision about a household:

1. It ranks cases for a human supervisor. A reviewer or supervisor accepts or rejects each suggestion and the disposition is recorded with a reason (gate HG-2).
2. The federal QC sample stays random. A static scan in the test suite fails if any screen file can reach sample selection (7 CFR 275.11 to 275.12).
3. A case with missing evidence shows `unavailable` with a reason and goes to manual review. It is never shown as low or as high.
4. It does not change benefits, eligibility, notices or findings. Findings and clearance remain human gates (HG-1, HG-3).
5. Every prediction is stored append-only with the model, version, digest and provenance `unvalidated_prior`.

On those facts the screen is outside the high-impact definition. M-25-21 binds federal agencies; for a State it is a reference framework, so this note records the reasoning and does not claim a legal obligation.

## Conditions that void this determination

Re-decide before any of these happens: the screen's output feeds a household-facing action; it influences which cases enter the federal sample; it is used to deny, reduce or delay a benefit; or a reviewer is no longer free to reject a suggestion without a reason being read.

## Practices kept anyway

Human disposition with a reason; unavailable path tested; settings change only through a governed gate (HG-10) with a second person; fairness and back-test results required before any promotion (slices 6 and 7, not built).

## Open before signing

- Name of the decision-maker and the date.
- Slice 6 (back-test) and slice 7 (fairness and promotion gates) are not built, so the screen must stay labelled `unvalidated_prior` and must not be used to rank cases in production until they are.
- Whether the State's own AI policy sets a stricter test.
