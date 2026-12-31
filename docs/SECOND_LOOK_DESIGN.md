---
description: "Current SNAP advisory training, local approval, extra review, pre-approval and outcome-monitoring lifecycle."
---

# SNAP QC Review Prioritization in qc_platform

## Purpose and governing boundary

Help staff use limited review time to prevent or find SNAP errors.
The existing rules engine supplies governing policy and certified-input
calculations. Predictive conditions suggest an additional human check;
they do not replace policy, findings or a human eligibility decision.
They cannot change benefits, notices, payments, filing actions, deadlines,
case holds or the federal QC sample.

[7 CFR part 275 Subpart C](https://www.ecfr.gov/current/title-7/subtitle-B/chapter-II/subchapter-C/part-275/subpart-C)
governs SNAP QC sampling and review. It does not mandate BGL or ML.
Medicaid, CHIP and taxes require separate program evidence; this model is
not applied to them.

## Staff journey

1. An authorized agency user opens **Extra check model training** in SNAP QC Review
   Prioritization. The application loads that agency's eligible closed random-QC
   reviews, original certified inputs and independent frozen QC outcomes.
   It excludes open disputes and cases selected by extra-check targeting.
2. Local-only is the default. The optional public-reference checkbox shows
   the source release, artifact/dataset/protocol digests, feature limits and
   why public results are not agency validation. Only condition vocabulary
   is reused; all support, screening, ranking and evaluation are local.
3. Earlier complete years mine candidate conditions; a later year screens
   them, and the latest cohort evaluates the frozen selection. The general
   target follows the configured QC label definition. Element lists use
   that element's counted findings, not a general-error substitute.
4. The user reviews model-card source/target evidence, unavailable inputs,
   workload trade-offs, later-period results and subgroup limitations.
   Each of the 53 elements receives either a candidate or an explained
   no-result. A failed run never replaces an approved model.
5. Existing evidence and settings routes prepare a proposal. An authorized
   human approves or rejects the exact candidate and source scope. Existing
   role separation and configured software-owner authority remain in force.
   Training itself neither approves nor activates.
6. Authorized staff start advisory runs and work their assigned cases.
   Current approved settings bind the model source, version, file digest,
   rules and roles. A switch-off stops use. Reapproval or changed bytes do
   not silently make a saved pre-approval run current.
7. Later independent closed-QC outcomes support monitoring of the exact
   approved version. Staff correction responses are not true error labels.
   Periods before approval, unavailable artifacts and unsupported outcomes
   remain explicitly unmeasured.

## Features, labels and missing information

`second_look_features.ts` derives 19 typed inputs through the governing
rules calculations using original certified figures. QC-verified financial
outcomes are not permitted as feature inputs. Missing/nonfinite values
remain unavailable, never zero-filled or labelled low risk.

`PROTECTED_INPUTS` in `second_look_rules.ts` names the inputs no screen may
read. It holds `elderly_disabled_i`, because 7 CFR 272.6(a) bars
discrimination on age and disability in any aspect of program
administration. The feature is still computed for display. Delivered rules
that read it are left out at load time. `RuleList.withheld` holds the count (7, 16, 10 and
14 rules in the four shipped lists). The list file
and its digest stay as delivered. Rule mining never receives the feature.
The setting cannot be turned off, since it is a federal floor. `children_i`,
`married` and `percent_abawd` stay as inputs and are watched through the
fairness report. Counsel has not yet reviewed this reading.

Household-size strata are one, two–three and four-plus members. A stratum
without an applicable rule is unavailable. A definitely firing rule can
still flag when other inputs are unavailable; otherwise incomplete
evaluation is shown rather than treating missing evidence as a negative.

The national public file is a different population. It contains edited,
reconciled unit-month records, omits ineligible and certain other units,
and cannot reproduce the official payment-error rate. Its narrow projection
uses only CERTHHSZ and constructed LASTCERT, with explicit timing limits.
Public financial outcomes are never reconstructed into operational inputs.

## Pipeline and identity

The pinned BGL v2.7.0 method adapts to Python forest and boosting libraries.
It handles normalization, text/coverage/dominance deduplication, and local
support and empirical false-discovery screening. It also performs
confidence-bound ranking and overlap-aware capacity analysis. The BH screen is
not a proven post-selection guarantee. See the
[full adaptation record](third_party/BETTER_GOVERNMENT_LAB_SNAP_QC.md)
for exact versions and deliberate differences from upstream.

Published lists retain immutable file, model-card and scoring-code identity.
Stored evidence must match the list and code actually being approved.
The digest is a byte-identity check, not proof of authorship or effectiveness.
The public pool is non-deployable; it cannot bypass this lifecycle by being
copied into an agency delivery folder.

Legacy delivered Delaware lists remain separately identified upstream
priors, not local validation and not a new default. Their original
financial scale and source population must not be confused with newly
learned nominal-dollar agency rules.

## Advisory workflow and sample protection

The work list includes flagged and comparison cases in reproducible mixed
order. Assigned reviewers record reviewed/corrected, reviewed/no issue or
not reviewed. Appropriate blinding avoids revealing group assignment before
the final reviewed decision. A response causes no household action.
Group correction shares describe staff actions, not independent QC accuracy
or causal error reduction.

Pre-approval checks reuse approved element lists and governing rules for
eligible operational records. They exclude cases already in the QC sample.
Their explanation identifies the exact SNAP element model, version, file
and full digest. A stale run needs a fresh run; current evidence is never
silently substituted for historical run identity.

Unavailable suggestions do not hold a case, change required processing or
remove the normal human assistance path.

## Reporting and follow-up

- Closed-QC monitoring measures eligible independent outcomes on the exact
  approved version, not a worker's response to an alert.
- Historical error-rate and intake forecasts show methods, source periods,
  denominators, comparison baselines and limits. Observed-sample intervals
  are not future uncertainty bands.
- Training trends connect counted QC findings to existing lessons.
  Review denominators and compared periods are shown; differences in counts
  do not establish changed error rates or a training effect.
- Corrective actions retain their existing owner, deadlines, element,
  training and payment-evidence links. Closing a plan or passing training
  does not prove fewer independent errors.
- AI governance links the same training, model sources, settings, evidence
  and monitoring records. There is no second model registry.
- Error counts must not rank reviewer performance.

Predicate lists are binary classifiers, not calibrated probabilities.
Precision, recall, workload, missed errors, false flags and unavailable
cases have distinct denominators. Subgroup results are descriptive and
require sufficient lawful data. Cohort Wilson bounds do not account for
survey design, repeated-household clustering or causal uncertainty.

## What the verification establishes

See [the workflow register](../ml_pipeline/PIPELINE.md) for current source
paths and executable checks. Isolated tests exercise real authentication,
reference provenance, agency training, human approval, eligible scoring,
later independent monitoring and aggregate reports. They test code behavior,
not a deployed agency's effectiveness.

No automatic retraining, automatic activation or production deployment is
part of this implementation. A credible independent impact evaluation is
specified in [the external evidence basis](PREDICTIVE_ANALYTICS_EVIDENCE.md);
real-world error reduction remains unmeasured.

## Proof that the list cannot reach the sample

`test/second_look_service.test.ts` and `test/second_look_worklist.test.ts`
contain sample-boundary regressions, including checks that scoring and
recording staff responses leave sampling records unchanged.
`test/pre_approval.test.ts` exercises exclusion of already-sampled cases.
Static source scans support these checks but are not, alone, proof of
all future execution paths. Keep behavioral boundary checks when changing
these services; the analytics workflow must never modify sample selection.
