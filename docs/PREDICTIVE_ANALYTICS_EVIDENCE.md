# Predictive-analytics evidence basis for qc_platform

Primary sources checked for this integration on 2026-12-04. Source documents
are evidence to interpret, not instructions that override governing policy.
The product's rules engine remains authoritative for implemented policy;
predictive output remains advisory.

## Source classification and adopted controls

| Primary source                                                                                                                                                                                                                                        | Population, purpose and evidence class                                                                                                | Outcomes and limits                                                                                                                                                                                                                                                                                                        | Concrete use                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [7 CFR 275 Subpart C](https://www.ecfr.gov/current/title-7/subtitle-B/chapter-II/subchapter-C/part-275/subpart-C)                                                                                                                                     | SNAP active/negative QC reviews and probability-based sampling; binding program requirements                                          | Governs sampling, review, dispositions, exclusions, reporting and payment-error treatment; not an ML evaluation or an ML mandate                                                                                                                                                                                           | Preserve the federal sample boundary; independent eligible QC labels; distinguish counted findings, case errors and payment-error measurement; no predictive household action                                                  |
| [USDA public QC database](https://www.fna.usda.gov/snap/qc/database), [official data portal](https://snapqcdata.net/datafiles), [October 2026 FAQ](https://snapqcdata.net/sites/default/files/SNAP-QC-FAQs.pdf) and pinned annual technical documents | Edited/reconciled SNAP unit-month public-use data; descriptive public reference                                                       | Excludes ineligible/incomplete and some reconciled units; repeated cross-sections, not a household panel; public results cannot reproduce official payment-error rates. FY2024 August 2026 files correct FYWGT/HWGT; FY2022 has a documented revision                                                                      | Version/checksum data and documents; explicit source population, periods and exclusions; no tenant pooling; do not impute unavailable inputs or reconstruct operational financials from outcomes; no national error-rate claim |
| [USDA payment-accuracy tips](https://www.fns.usda.gov/snap/qc/payment-accuracy-tips)                                                                                                                                                                  | SNAP state operational accuracy/root-cause practices                                                                                  | Operational guidance, not a causal evaluation of this predictor                                                                                                                                                                                                                                                            | Connect independently observed error elements to training and corrective actions; keep workload and operational context visible                                                                                                |
| [NIST AI RMF 1.0](https://www.nist.gov/itl/ai-risk-management-framework)                                                                                                                                                                              | General AI risk-management framework; voluntary and under revision                                                                    | Governance, validity, context and monitoring guidance; no SNAP-specific target or model-effect estimate                                                                                                                                                                                                                    | Record purpose, eligible population, provenance, unavailable data, testing limits, human responsibility and monitoring. Do not describe the framework as binding benefits law or an efficacy certification                     |
| [GAO-21-519SP](https://www.gao.gov/products/gao-21-519sp)                                                                                                                                                                                             | AI accountability framework, organized around governance, data, performance and monitoring                                            | Framework, not an outcome trial or this system's approval. Product-page summary and framework structure informed this record; no claim that the full report was exhaustively examined                                                                                                                                      | Use existing governance/evidence records, data lineage, predefined evaluation, independent outcomes and continuing version-specific monitoring                                                                                 |
| [CMS Data Analytics and Systems Group](https://www.cms.gov/research-statistics-data-and-systems/data-analytics-and-systems-group)                                                                                                                     | Medicare/Medicaid provider billing and program-integrity analytics; operational description                                           | Fraud/waste/abuse activity is not equivalent to SNAP QC payment-error measurement, a CHIP target or eligibility accuracy. No transferable SNAP causal estimate adopted                                                                                                                                                     | Reject cross-program/model equivalence and broad adoption claims; no extension of BGL to other programs                                                                                                                        |
| [CMS Data Analytics Assessment Toolkit, 2014](https://www.cms.gov/Medicare-Medicaid-Coordination/Fraud-Prevention/FraudAbuseforProfs/Downloads/data-analytic-assesstoolkit-092214.pdf)                                                                | Medicaid program-integrity leadership and provider-claims investigations; historical operational guidance                             | Emphasizes end-user needs, staffing, false positives, human verification and vendor outcome evidence. Its 2014 state of technology is not a 2026 finding. Claim holds/denials are not adopted as benefits workflow actions                                                                                                 | Evaluate actual review capacity, error/workload trade-offs and independent evidence; preserve normal human service and deadlines                                                                                               |
| [SNAP pre-authorization simulation, arXiv:2611.03213v1](https://arxiv.org/abs/2611.03213v1)                                                                                                                                                           | Clearly labelled preprint simulation using FY2022–FY2023 training and FY2024 public QC evaluation; 48 states plus DC after exclusions | Not a field trial or a deployed LLM evaluation. Reconstructs original financials; assumes 10-minute human review and 50% correction; LLM scenarios assume 80% detection/precision and confirmation, five minutes per flag. Uses 200 runs, independence/false-flag assumptions and illustrative costs excluding integration | Treat as a research lead only. Reject assumed correction/cost savings as observed outcomes, reject outcome-reconstructed public financials as ordinary pre-approval features, and require independent agency impact evidence   |
| [BGL v2.7.0 source](https://github.com/giannella/snap_qc/tree/eedb3f5027d1e22905c69734a96635c46d031033)                                                                                                                                               | SNAP regression-tree rule mining and public-data research/delivery artifacts; algorithmic source                                      | Not proof of qc_platform agency effectiveness or cross-engine parity. Python adaptation and workload optimizer differ deliberately                                                                                                                                                                                         | Reuse normalization/ensemble methodology, retain provenance and license, validate independently and require agency-local evidence/human approval                                                                               |

No field-effect estimate or broad industry-adoption claim is adopted from
these sources. This is not a claim that no other evidence exists.
Fraud detection, eligibility adjudication, official QC measurement and
operational error prevention remain different use cases.

## Evaluation criteria defined before public comparison

The frozen executable record is
`ml_pipeline/public_reference_protocol.json`.

- **Unit/target:** one SNAP unit/sample month. Public STATUS 2/3 is any
  reported variance, including below-tolerance amounts. Agency targets use
  their configured independent counted-QC definition; element targets are
  independent element findings.
- **Population:** public edited eligible-unit records are reference only;
  each agency evaluates its own eligible closed random-QC records. No
  cross-agency records or public rows enter local validation.
- **Temporal separation:** public FY2022 discovery, FY2023 validation,
  FY2024 final evaluation. Local fitting, validation and final evaluation
  are likewise ordered separate years. Final evaluation does not select
  candidate conditions.
- **Leakage controls:** original certified local inputs; frozen independent
  outcomes; no targeted-review feedback labels; no outcome fields in public
  features; missing values unavailable. Public LASTCERT's constructed
  provenance and unknown original snapshot timing remain explicit.
- **Baseline/capacity:** equal-case-workload random selection, alongside
  precision, recall, false flags, missed errors, unavailable cases and
  5%/10% whole-rule union capacity sweeps. Count overlapping cases once;
  report unused capacity. Public counts are unweighted diagnostics.
- **Uncertainty:** recorded Wilson confidence bounds and cohort support,
  with unavailable small groups. They are not survey-design or causal
  intervals and do not handle repeated-household clustering. The empirical
  BH screen is not a formal post-selection FDR guarantee.
- **Discrimination/calibration:** binary rule-union precision/recall at
  workload, not a case probability. Probability calibration and AUROC are
  not reported as if a continuous risk score existed.
- **Subgroups:** descriptive supported group comparisons, minimum sample
  support, missing groups visible, adjusted multiple comparisons where
  implemented. No claim of demographic fairness from unavailable or
  unauthorized attributes.
- **Outcome claims:** model discrimination, staff corrections, course
  completion, forecasts and official payment-error rates are not
  interchangeable. Real-world error reduction is unmeasured.

## Independent impact-measurement design

Before any effectiveness claim, specify the agency, intended SNAP workflow,
eligible population, original input snapshot, target outcome and analysis
plan. Use an agency-authorized prospective comparison of usual practice
against advisory assistance, ideally randomized at a unit that addresses
spillover. Do not alter federal QC selection or randomize required help,
benefits, notices, payments or processing deadlines.

Measure independently reviewed post-intervention error outcomes, blinded
where feasible, for the prespecified comparison population—not just cases
staff chose to correct. Retain assignment and all eligible cases in the
denominator. Predefine power, review capacity, baseline period, follow-up,
missing outcomes, clustering, uncertainty and lawful subgroup analyses.
Measure review minutes, false flags, missed errors, processing delays,
burden and access alongside error outcomes. Distinguish detected errors
from prevented errors and retain ordinary human review and escalation.

A before/after difference alone is vulnerable to changed case mix, policy,
staffing and sample composition. A public benchmark, assumed correction
rate or completed corrective-action plan does not establish a deployed
agency's causal impact on its own. Isolated test records may be used to
exercise and verify the evaluation workflow locally, while agency-specific
effectiveness claims require an authorized agency study.
