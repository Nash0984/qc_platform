# Research Notes: QC Platform competitive analysis

**Status:** complete
**Depth:** Standard

## Plan

- **Question:** Which alternatives compete for SNAP QC work, where does QC Platform lead or lag, and which changes would most improve buyer value?
- **Scope:** Whole product: case review, rules, sampling, reporting, workflow, integrations, security, usability, support, machine learning, predictive analytics, and clear provenance for code/features in this repository versus separate projects; exclude unsupported claims about private vendor deployments.
- **Audience:** QC Platform product owner and engineering team.
- **Deliverable:** Sourced written report with a feature matrix, positioning, evidence limits and prioritized product actions.

## Focus Areas

| # | Area | Status | Sources |
|---|---|---|---|
| 1 | Direct SNAP QC vendors and products | done | 10 unique; vendor pages and government context |
| 2 | Federal workflow, forms and regulatory change | done | 9 unique; regulations, handbook, USDA and Federal Register |
| 3 | Adjacent state case-management alternatives | done | 9 unique; state procurement, awards and vendor context |
| 4 | Security, interoperability and implementation expectations | done | 8 unique; federal/state standards and program guidance |
| 5 | QC Platform strengths, gaps and buyer-value priorities | done | repository docs and code paths; public alternatives above |
| 6 | Existing ML and predictive analytics | done | repository model register, code, UI and tests |
| 7 | Project boundaries and code-transfer implications | done | current QC Platform application revision, registered mockup, and dated sibling source audits |
| 8 | Potential sibling-product code reuse | done for available snapshots plus selected current paths | JAWN historical audit at `b75fbe6cf`, current `jawnarch` main at `a68b9b4f2b2729495d70ad7beb16fdc8c4d61e89`, and QC Platform comparison |
| 9 | Public GitHub code and functionality reuse | done | pinned source and metadata review of SNAP-specific, sampling, rules, and fairness repositories |

## Coverage Checklist

- [x] Which named products directly address SNAP QC, and what do they publicly claim?
- [x] Which parts of the QC workflow are already covered by the federal SNAP-QCS and official forms?
- [x] What can states build or buy from adjacent eligibility/case-management vendors instead?
- [x] Which security, integration and implementation requirements matter to government buyers?
- [x] Where does QC Platform have evidenced differentiation, and where is it only an unproven design claim?
- [x] Which product gaps most affect readiness, buyer value or competitive differentiation?
- [x] Which ML/predictive features are implemented, which remain seeded or experimental, and what should come next?
- [x] Which code is in this QC Platform repository, what belongs only to the mockup or other research, and what would a cross-project transfer require?
- [x] Which sibling code areas could add value, which are already covered here, and which are too stale or risky to transfer?
- [x] Which external GitHub code patterns are practical candidates, which are inspiration-only, and which are not licensed for copying?

## Findings Log

_[@key] markers are the draft citation keys; the report renders them as numbered links._

### Direct SNAP QC vendors and products

- The nearest direct target is now a state-funded Alaska QC case-management/reporting project; the federal award does not name a vendor. [@usda-ptig]
- Maximus Accuracy Assistant and Gainwell HMS SNAP Integrity publicly describe prediction, data matching and in-process error prevention, not a proven end-to-end sampled-case QC replacement. [@maximus-launch] [@gainwell-integrity]
- Deloitte publicly markets quality checks, interview support, risk assessment, document verification and consulting; the published material does not identify product-specific deployment or outcomes. [@deloitte-accuracy]
- PCG's verified examples are consulting/process improvement and a state-specific engagement, not evidence of a packaged QC SaaS product. [@maine-procurement] [@pcg-snap]
- Conduent VeriSight is identity/payment-account/fraud validation and should not be compared as a full QC case-management system. [@conduent-verisight]
- Public state documents also confirm manual tools and procurement interest remain real alternatives. [@delaware-rfi] [@maine-procurement]

### Federal workflow, forms and regulatory change

- 7 CFR Part 275 governs state QC review, approved sampling, case disposition, reporting, and corrective action; it is not a vendor product specification. [@ecfr-275] [@usda-qc]
- Handbook 310 PM 26-06 (September 17, 2026) is a material current change: it modernizes the handbook and aligns sections to H.R. 1; its requirements apply immediately according to the memo. [@fna-pm-2606]
- The FNS-380-1 notice was a request to revise the form with an indicated September 30, 2026 expiration; it does not establish subsequent OMB approval. [@fns-380-notice]
- SNAP-QCS submission technical requirements and test-upload access remain unverified in the public materials reviewed. [@delaware-rfi] [@ecfr-275]

### Adjacent state case-management alternatives

- Alaska's funded work explicitly targets integrated QC workflow, case management, dashboards, reports and corrective action to replace manual tracking. [@usda-ptig]
- Delaware's 2025 RFI sought end-to-end automation, assignment, reminders, mailings, security, integrations, reporting and implementation pricing; it was not an award. [@delaware-rfi]
- Maine documents a PCG process-improvement engagement and planned state-owned SharePoint/flat-file path, illustrating services-plus-internal-tool and build-yourself alternatives. [@maine-procurement]
- Federal grant funding could fund QC technology and operations; FY2026 awards included Alaska QC workflow modernization and a North Carolina predictive risk model. [@usda-ptig]

### Security, interoperability and implementation expectations

- SNAP system security responsibilities, Section 508 acquisition guidance and USDA data-exchange practices are relevant evidence, but applicability depends on each state's law, award and contract. [@cfr277-security] [@section508-buy] [@snap-ldp]
- No universal FedRAMP requirement, QC API, or one required data-transfer protocol for every state QC system was established. [@cfr277-security] [@snap-ldp]
- Public buyer evidence asks for integration, information security, accessibility, references, reporting, hosting/test environments, support and pricing; the current repo lacks deployment-ready proof for several. [@delaware-rfi] [@section508-buy]

### QC Platform strengths, gaps and buyer-value priorities

- The code supports a QC workflow, rule-driven calculations, role separation, case audit trail, corrective-action tracking and policy chat; product parity is based on the checked-out code, not vendor hands-on use.
- The actual QC sample is loaded rather than drawn in the application; SNAP-QCS export format is explicitly unverified; integration config has no production-system mapping; FNS-380-1 coverage is partial. [repository: `server/domain/sample_service.ts`, `server/export/snapqcs.ts`, `settings/iee/composite-test.json`, `docs/COMPETITOR_PARITY.md`]
- The README identifies a working prototype, synthetic data, unverified placeholder rule values and a not-for-production status. [repository: `README.md`]
- The repository already contains extracted FY 2027 FNA Handbook 310 text and identifies it as updated through PM 26-06. The gap is not absence of the source; this review did not verify every PM 26-06 change against active rule records, tests and screens. [repository: `settings/sources/fna-handbook-310-2026.txt`, `settings/sources/manifest.json`]
- FNS-380-1 remains a current-version/OMB-approval question: the local manifest identifies a source copy with an OMB expiration of 2026-09-30, while the April 2026 Federal Register notice was a request for comments. [@fns-380-notice] [@fns-380-form]
- The most defensible positioning is auditable, human-governed QC operations with rule-linked calculations, not a claim of being the best platform or a proven AI model.
- Biggest product actions: trace every PM 26-06 revision to rule records, tests and screens; confirm current approved FNS-380-1; close QC sample-draw and complete-form gaps; pass SNAP-QCS test upload; prove a real read-only eligibility mapping; publish deployment/security/accessibility evidence; measure turnaround and reviewer workload in a pilot.
- QC Platform is `Nash0984/qc_platform`, imported at `a648c15854a1ece720727159fc4665a963f85633`. The assessment includes owner-workflow baseline `0d8ef1780ec1d938d53cf51a76c207c527a72299` and subsequent setup/approval corrections identified in the verification ledger. The internal mirror does not establish current upstream GitHub main. The mockup sandbox and research harvest remain separate from the application; no sibling code, database or session was merged.
- Any recommendation to reuse code must name its source project/revision and explain ownership/license, compatibility, required adaptation, data/auth/database boundaries, rule validation, tests, and maintenance. Mockup presentation does not supply product behavior; public vendor claims do not supply vendor code.
- QC Platform currently has source-manifest and quoted-passage digest checks, effective-dated jurisdiction-aware rules, independent rule evaluation and Z3 proofs with hashes, and fail-closed handling for missing/ambiguous/out-of-range rules. These are implemented in current code, so similar JAWN utilities may be redundant.
- The earlier portfolio audit remains snapshot-bounded, but current `jawnarch` main was refreshed at `a68b9b4f2b2729495d70ad7beb16fdc8c4d61e89`. Selected model-approval, tenant/product binding, and IEE Clerk identity paths were read; the sibling applications and their tests were not run. The public GitHub API reports no detected repository license; root package metadata says MIT, but no root `LICENSE` was found and the JAWN QC artifact is private without its own license declaration. JAWN QC is a separate product, not a QC Platform module or an external market competitor.
- Potential incremental sibling sources still requiring exact component review include the CSV/REST adapters, source-to-rule coverage, and drift monitoring; historical harvests do not establish their current behavior. The clearest verified model-governance pattern was transaction locking around digest-bound approvals. QC Platform now has its own agency/list-scoped lock and a regression test for competing approvals; no JAWN code was copied.
- The public GitHub source review prioritized `giannella/snap_qc` for offline rule-mining safeguards, an outside project's `snap-qc-sim` for labeled sample-uncertainty scenarios, `svy` as a potential synthetic-data statistical oracle, and Fairlearn as an optional fairness cross-check. Nava Strata is architecture inspiration only; the Nava experiments repository has no license and is not reusable. RTI SampleSelectR is GPL-3.0 and not a direct copy candidate.
- A read-only shallow checkout of public `jawnarch` was used in `/tmp` to inspect selected source files; it was not installed or executed, and no JAWN code or data was copied into QC Platform. One typed Apache-2.0 helper was adapted from the pinned BGL v2.7.0 release; no complete repository, R pipeline, model file, or household record was copied or downloaded. New regression verification used synthetic fixtures only; no dependency or service was added.
- JAWN's rules engine, Z3 checks, rule envelopes, fail-closed behavior, model approval/digests, and core QC workflows are redundant with QC Platform or require exact comparison before use. The static sibling audit flags hand-set multi-program model weights, an invented XML export, unweighted/unverified reports, incorrect sampling semantics, and CAP calculations that do not match the federal rule. Do not port those code areas as-is. No code, database, credential, or session was transferred.

### Existing ML and predictive analytics

- The current extra-check list is a deterministic, fixed public-data prior; the application does not train the live list on jurisdiction labels. It is a human-review prompt, not a QC finding or benefit decision. [repository: `server/domain/second_look_rules.ts`, `server/domain/second_look_service.ts`, `docs/ML_PIPELINE_REVIEW_2026-10-14.md`]
- Candidate model training and evidence functions are implemented and tested, but no route/job/script invokes case-level training; the checked-in synthetic examples support implementation tests only. No state-labeled trained list is established as live. [repository: `server/domain/second_look_train.ts`, `server/domain/second_look_elements.ts`, `server/domain/second_look_publish.ts`, `ml_pipeline/PIPELINE.md`]
- Existing governance includes a blind random comparison group, precision/recall/lift/dollar-recall reporting, subgroup false-flag-burden reporting, separate approver gates, list/code hashes, and monthly accuracy-monitor logic. Fairness is currently report-only, hold-out reuse is warned about but not prevented, and monitoring is manually invoked; recalibration is not built. [repository: `server/domain/second_look_service.ts`, `server/domain/second_look_fairness.ts`, `server/domain/model_monitoring.ts`, `docs/ML_PIPELINE_REVIEW_2026-10-14.md`]
- A simple next-month error-rate forecast selects among last-month, pooled-three-month, and pooled-six-month baselines and shows uncertainty. It is a planning forecast, not a trained ML model, and its internal register calls for a 36-month rehearsal. [repository: `server/domain/error_rate_forecast.ts`, `portal/components/app/error_rate_forecast.tsx`, `ml_pipeline/PIPELINE.md`]
- Existing operational analytics also include jurisdiction-weighted error rates, review and office trends, Regional Office agreement, cost-share what-if scenarios, reviewer stage time, overdue work, and training trends. The broader reporting suite is partial, and these descriptive/planning outputs are not machine-learned predictions. [repository: `portal/pages/payment_rate.tsx`, `server/routes/analytics.ts`, `server/domain/reviewer_reports.ts`, `server/domain/training.ts`, `docs/COMPETITOR_PARITY.md`]
- The policy assistant is a streaming, cited manual experience over shared rule context with Anthropic, OpenAI, Gemini, and OpenAI-compatible provider adapters. It defaults to a placeholder; provider selection is deployment-configured, not user-facing. If enabled, the provider receives the question, policy passages, and computed facts (dollar amounts/codes, not names). [repository: `server/domain/policy_chat/service.ts`, `server/domain/policy_chat/provider.ts`, `server/domain/policy_chat/anthropic.ts`, `server/config.ts`, `portal/pages/policy_chat.tsx`]
- The public USDA QC research pipeline is separate from the live second-look path. It documents public-data limitations and the risk of training on post-review outcomes that differ from pre-review prediction inputs. [repository: `ml_pipeline/build_public_qc.py`, `ml_pipeline/guard.py`, `ml_pipeline/PIPELINE.md`]
- A newer static harvest dated 2026-11-07 reports a public FY2023 back-test at 10% flagged: 50.5% precision, 46.5% recall, 4.44 lift and 60.6% of error dollars captured. It also reports false-flag rates of 15.5% for earned-income households and 2.8% for others. The harvest inspected QC Platform snapshot `25298b3`; the run artifact and matching data manifest are absent from the current checkout, so the result was not reproduced and is not treated as validated or State-level performance. [repository: `analysis/jawnarch/harvest/ml-capabilities.md`]
- The current QC Platform code remains the authority for capability status: candidate training and evidence functions exist, but the trainer has no route/job/script in the checked-out application; the checked-in ML pipeline's seeded examples support implementation tests only. Fairness reporting is informative but non-blocking, and input-drift monitoring is incomplete. Do not reproduce the November 7 household-data result in this workspace; use synthetic fixtures only and make no performance claim.
- Strong current-scope bets: validate candidate-training and fairness-report behavior with generated synthetic fixtures, enforce an unused final hold-out, add an agency-defined fairness gate and monitoring without auto-promotion, and test workload/deadline forecasts against synthetic baselines. Any eventual agency-data evaluation is separate and requires explicit authorization.

## Conflicts & Open Questions

- Public vendor marketing describes capabilities but does not establish state deployments, procurement terms, measured outcomes or parity at the feature level.
- The Alaska award establishes funded state intent, not an implementation, product vendor or successful production outcome.
- Maine's documented PCG contract is services/process improvement, not a software license; its future SharePoint migration is an option, not a completed project.
- The current handbook text is present in the repository, but this review did not prove the operational implementation of all changed sections; current exact form and OMB approval status need agency verification before any separately approved pilot. This project remains synthetic-only.
- The Oct. 23, 2026 internal ML pipeline review may be stale; this report cross-checked its model-status claims against current code files and UI components, but did not run a new state-data evaluation.
- The November 7 harvest reports public-data metrics absent from the current repository's run artifacts. The source is a static audit, not a reproduced run; the numbers are included as a bounded research finding with explicit caveats, not product proof.
- Current `jawnarch` main was verified at the commit above, but the sibling application's full tests, runtime behavior, and all model outcomes were not assessed. The public repository metadata does not resolve reuse terms for the private JAWN QC artifact.
- Vendor pricing and independent comparative outcomes were not public in the sources reviewed.
- Distinguish SNAP-QCS (federal data collection/reporting) from a state QC case-management product.

## Gaps

- Before any further sibling-code transfer, review the exact current component and tests, establish product-level permission/license, and add synthetic contract and isolation tests in QC Platform.
- Keep the November 7 FY2023 model result historical and unverified; do not import its dataset. Test fairness and candidate-training behavior only with synthetic records in this project.
- Confirm implementation status, procurement and outcomes for Alaska's funded QC system.
- Trace every PM 26-06 revision to active rules/tests/screens and confirm the current FNS-380-1 / OMB approval before any separately authorized pilot.
- Obtain live state references, awards, service levels and total cost for packaged vendors; the public evidence did not settle these.

## Deliverable and QA

- `research/qc-platform-competitive-analysis.md` contains the cited assessment, snapshot-bounded sibling review, 57 numbered references and eight prioritized code-building tracks.
- `research/sources.json` has 61 entries including the pinned JAWN source review; the report has 57 numbered references.
- The regenerated PDF has 37 nonempty pages verified by text extraction, including the eight-track plan and pinned sibling revision. Inline citations render as short reference numbers.
- The static browser preview is rebuilt from the refreshed Markdown with its contents rail, printable layout and linked references; it is not the QC Platform application or proof of a new runtime feature.
- The report distinguishes deployed fixed-list behavior, candidate training, reported-but-unreproduced public-data metrics, and synthetic-only validation in this setup; it calls out the reported fairness gap without making a performance claim.
- The report names QC Platform and sibling source baselines, separates existing functionality from eight build tracks, and records reuse boundaries. No new JAWN code or data was copied; the earlier attributed Apache-2.0 BGL helper adaptation is separately documented. All test records remain synthetic.
- A reviewer opening a page outside their role used to land on Home without an explanation. The app now provides a clear, role-safe denial or not-found page, and the reviewer can return to Home using the keyboard at phone, tablet and desktop widths.
- Generated PDF and HTML outputs are kept in the ignored `generated-artifacts/` directory; source report and source notes remain in `research/`.
