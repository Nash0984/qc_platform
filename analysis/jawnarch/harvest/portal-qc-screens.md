<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# JAWN portal QC screens and the QC workflow they make

Sources: jawnarch (main b75fbe6cf, 2026-10-25, plus all branches) and jawnmono1 (HEAD aafd2a9a1, 2026-10-20, plus all branches). Both repos share root commit 53fc468e6 (2026-01-21). qc_platform is at f2b7260 (2026-11-04). Short forms in this file:

- BP = jawnarch artifacts/jawn-benefits-portal/source
- JQ = jawnarch artifacts/jawn-quality-control/source
- SC = jawnmono1 jawn-qc-sidecar/client/src
- QCA = role set QUALITY_CONTROL_AND_ABOVE (BP/config/roles/pageRoles.ts:78): qc_reviewer, qc_supervisor, supervisor, program_admin, jurisdiction_admin, security_admin, platform_admin

## 1. Locations and commit ranges

| Location                                                                       | Repo      | First commit                          | Last commit touching it | State                       |
| ------------------------------------------------------------------------------ | --------- | ------------------------------------- | ----------------------- | --------------------------- |
| client/src/pages/QualityControlDashboard.tsx, QCCaseReview.tsx                 | jawnmono1 | 5c21c684b 2026-01-27                  | 2123c924f 2026-02-16    | moved into quality-control/ |
| client/src/pages/quality-control (89 commits)                                  | jawnmono1 | 2123c924f 2026-02-16                  | 7fb7bb22f 2026-05-28    | moved to portal/            |
| client/src/components/qc, incl. modern/ (36)                                   | jawnmono1 | a629ace3f 2026-02-09                  | 7fb7bb22f 2026-05-28    | moved to portal/            |
| client/src/pages/admin/FNSErrorReportsManager.tsx (45)                         | jawnmono1 | 057c5ee00 2026-01-27                  | 7fb7bb22f 2026-05-28    | moved                       |
| client/src/components/shells/QCShell.tsx                                       | jawnmono1 | dc70ff241 2026-02-16                  | f54a0c737 2026-03-07    | deleted                     |
| jawn-qc-sidecar/client (9)                                                     | jawnmono1 | e59bf3a6a 2026-04-27                  | 12f61811b 2026-05-25    | removed                     |
| portal/pages/quality-control (12)                                              | jawnmono1 | 7fb7bb22f 2026-05-28                  | 4acb75e2d 2026-06-07    | live at HEAD (6 pages)      |
| portal/components/qc (15)                                                      | jawnmono1 | 7fb7bb22f 2026-05-28                  | 0b3ca038c 2026-06-13    | live at HEAD                |
| _legacy_backup/client                                                          | jawnarch  | 53fc468e6 2026-01-21                  | n/a                     | backup copy                 |
| portal/components/qc, portal/pages/quality-control, portal/routes/qcRoutes.tsx | jawnarch  | 73ebbae59 2026-07-16 (restore commit) | 31885f762 2026-08-19    | moved                       |
| qc-sidecar/ui                                                                  | jawnarch  | 73ebbae59 2026-07-16                  | 0389bafba 2026-07-16    | renamed jawn-qc/ui          |
| jawn-qc/ui (21)                                                                | jawnarch  | 0389bafba 2026-07-16                  | 31885f762 2026-08-19    | moved                       |
| .migration-backup/portal, .migration-backup/jawn-qc                            | jawnarch  | 31885f762 2026-08-19                  | 1a87c469c 2026-08-20    | deleted                     |
| artifacts/portal/src, artifacts/jawn-qc/ui                                     | jawnarch  | 31885f762 2026-08-19                  | f6f6cd335 2026-09-03    | renamed                     |
| artifacts/jawn-benefits-portal/src                                             | jawnarch  | f6f6cd335 2026-09-03                  | 49f92c029 2026-09-16    | renamed to source           |
| artifacts/jawn-quality-control/ui                                              | jawnarch  | f6f6cd335 2026-09-03                  | 9df72f804 2026-09-16    | renamed to source           |
| BP (best portal copy)                                                          | jawnarch  | 49f92c029 2026-09-16                  | ff926902e 2026-10-08    | live on main                |
| JQ (best standalone copy)                                                      | jawnarch  | 49f92c029 2026-09-16                  | fa9433320 2026-10-08    | live on main                |
| artifacts/mockup-sandbox/src/components/mockups                                | jawnarch  | 153bb7c14 2026-07-16                  | aee6bd31e 2026-07-27    | mock only                   |

The jawnarch restore commit 73ebbae59 is titled "full JAWN platform restore from git history". It brought in 4,795 files. The history before it is in jawnmono1.

## 2. Screens

The CSV lists every screen with route, role, API, best and oldest path and commit, data source and qc_platform status. Notes on how each one behaves follow.

### 2.1 JAWN portal (BP, wouter routes, StaffShell)

- Quality Control dashboard, /quality-control (/qc redirects here), QCA, BP/pages/quality-control/QualityControlDashboard.tsx at 8c3a112ec, 3,113 lines.
  - Buttons "Run AI Risk Scan" (POST /api/pqa/scan, :731) and "Run Z3 Verification" (POST /api/pqa/scan-z3, :704).
  - Shows the PQA queue, a CAP banner (GET /api/qc/cap?open=true, :651) and a count of FNS submissions this FFY (:619).
  - The 22 "E01 to E22" categories are a hardcoded list (:174). Rows from /api/fns310/elements replace them when they exist (:668).
- QC Workspace, /qc/home and /qc-workspace, QCA, QCWorkspace.tsx at 82998736e.
  - Tabs: QC Dashboard, PQA Queue, Case Review, PQA Dashboard, FNS Reports, Cross-Program, CE Verification (:736-760).
  - The FNS Reports tab mounts FNSErrorReportsManager (:50).
  - Screenshot screenshots/qc-workspace.jpg (762b442b6) shows "Your PER" as a dash, so no data had loaded.
- QC Supervisor Dashboard, /qc/supervisor-home, roles qc_supervisor, jurisdiction_admin, security_admin and platform_admin (BP/routes/qcRoutes.tsx).
  - Read-only. It lists NSTR approvals, sign-offs and sampling status, and has no mutation.
  - Its "Review" and "Sign off" links pass query parameters to /qc/case-review (:498, :615).
  - "Authorize samples" links to /admin/qc-dashboard (:726).
- QC Case Review, /qc/case-review, QCA, QCCaseReview.tsx at 3d6785875.
  - The view comes from ?qcView or localStorage and defaults to modern (BP/components/qc/modern/types.ts:89-97).
  - The reviewer types the case ID. The page never reads caseId from the URL.
  - Classic view: a sidebar calculation sheet and 9 header tabs.
  - Save and Complete both POST /api/qc/review (:393-423).
  - Calc sheet PDF: POST /api/qc/generate-calc-sheet-pdf (:613).
  - Mixed data. Income rows start from a seeded sample household (BP/components/qc/types.ts:348-356). The PDF falls back to 'DEMO-001' and 'Test Household' (:576-579). FPL limits fall back to 1580 and 2430 (:601-603). The FPL year is fixed at 2026 in the endpoint (:204).
- Modern wizard, QCCaseReviewModern.tsx (672 lines). 7 steps (modern/types.ts:19-87):
  1. Case Overview and NSTR
  2. Non-Financial
  3. Data Questions
  4. Income
  5. Deductions
  6. Benefit Calculation
  7. Error Determination
  - Its save payload carries everything: elements, income, NSTR, error type and variance (QCCaseReviewModern.tsx:310-340).
- Header tabs (QCHeaderTabs.tsx, 1,267 lines). All of them keep values in the page only, except the audit log.
  - Sampling (:39)
  - FNS Transmission (:134). "Transmit to FNS" and "Print Transmission Report" have no onClick (:180-188).
  - Review Documents (:196). Its "Check Status" link goes to /api/qc/sves-solqi-status (:258).
  - Review Process Log (:281). Reads GET /api/qc/audit-log/:id.
  - Selection (:380)
  - Interface, for field investigation (:538)
  - Reports (:726). Its 3 "Generate Report" buttons only show a toast (QCCaseReview.tsx:670-676).
  - Agency Info (:865)
  - QC 10 (:1023)
- QC Risk Dashboard, /qc/risk-dashboard (/radar), QCA. Totals and a risk distribution from /api/cases and /api/config/risk-weights. It lists no cases (no cases.map), yet the supervisor quick link calls it "Case Review Queue" (QCSupervisorHome.tsx:829).
- Compliance Monitor, /qc/compliance-monitor (/shield), QCA, BP/pages/security/ComplianceMonitorDashboard.tsx. Covers notice history and translation gaps.
- Corrective Action Plans, /quality-control/cap, QCA. Lists, creates and withdraws plans.
  - The create form defaults fiscalYear to the calendar year, which is not the FFY (CAPList.tsx:181).
  - A "$10,000/case sanctions" claim appears only in a comment and copy (:8, :363). No code applies it.
- CAP Detail, /quality-control/cap/:id, QCA.
  - Updates status to submitted, approved, in_progress or withdrawn (:866-900). Adds and completes action items, and closes the plan.
  - "Export for FNS" downloads an XML file (:318-345). Status changes are set by hand. Nothing links them to FNS.
- CAPER Risk Exposure, /quality-control/caper-risk-exposure. Shows the PER trend from FY2020 to FY2024 against the national rate.
- FNS QC Statistical Reports, /admin/qc-statistical-reports, minimumRole program_admin (BP/routes/programAdminRoutes.tsx). Builds FNS-810 and FNS-811 with CSV download. Screenshot screenshots/qc-statistical-reports.jpg (762b442b6) shows the empty form.
- FNS Error Reports, /admin/fns-error-reports, program_admin.
  - Upload a CSV of FFY error reports, edit root cause, download FNS-380-1 XML, "Submit XML" with a duplicate check (409), and submission history.
  - The server builds and stores the XML and makes its own receipt ID (artifacts/jawn-iee/source/api/routes/fnsErrorReports.routes.ts:847-870). It sends nothing out.
- QC Operations Dashboard, /admin/qc-dashboard, QCA. Shows PER, CAP metrics, APT and a cross-program table.
  - Read-only. It has no sample authorization.
  - Its copy calls CAPs "CAPERs" (QcOperationsDashboard.tsx:10, QCHeaderTabs.tsx:247). CAPER is an error rate (inferred from the rest of the code base).
- PER Dashboard, /admin/per-dashboard, QCA (BP/pages/admin/PerDashboard.tsx, 2,013 lines). Executive tab, risk-score queue, auto-adjudicate actions, nudges and office comparison. It mounts HighErrorJurisdictionAlert.
- Benefits Accuracy Review (BAR), /supervisor/bar. /supervisor/case-accuracy and /admin/case-accuracy-review redirect here. Roles: qc_supervisor, supervisor and admins.
  - BenefitsAccuracyReview.tsx re-exports CaseAccuracySampling.tsx.
  - Actions: assign, resolve and flag (PATCH /api/bar/reviews/:id/*).
  - This is a second-party accuracy check of worker decisions. It is not the federal QC sample.
- Supervisor Cockpit, /supervisor/cockpit, minimumRole supervisor. Assigns flagged QC cases to the team, shows error patterns, pushes training and tracks fair hearing deadlines.
- Supervisor Review panels on /supervisor/review (minimumRole eligibility_worker):
  - QcRiskHoldsSection: approve or override a hold.
  - UnverifiedDeterminationsSection: approve, override, re-verify and Z3 proof gap.
  - NegativeUniverseScanSection: scan denials and closures, then escalate.
- Caseworker QcRiskPanel, in Case Detail /case/:id (eligibility_worker, AAL2). Shows risk attribution and history.
- QC API Keys, /admin/qc-api-keys, and jawn_qc Runbook, /admin/jawn-qc-runbook. Both platform_admin.
- The CAPER Asymmetry, /research/caper-asymmetry. A public, static FY2024 brief.

### 2.2 Standalone jawn-quality-control (JQ, react-router, JQ/App.tsx:44-90)

Access needs an agency API key (JQ/components/ApiKeyGate.tsx with Turnstile). Admin features open when role is qc_supervisor (JQ/lib/HumanIdentityContext.tsx:132). All pages call the real API through JQ/lib/apiClient.ts.

Pages: / Overview (/health), /submit, /results, /accuracy-report, /regression-trees, /snap-error-rates, /predict, /predict/churn, /predict/proactive, /predict/forecast, /predict/drift, /predict/fairness, /cross-check, /compliance/caps, /compliance/reports (FNS-810/811), /admin/cms-connections, /admin/api-keys, /admin/snap-policy-review, /admin/rules-as-code, /admin/model-governance.

SubmitPage prefills 'demo-case-001' (:17, :47). Its copy says CSV intake "does not create a statistical sample" (:136-138).

### 2.3 jawnmono1 sidecar (SC, wouter, App.tsx at 88fbe9151)

Routes: / PerDashboard, /supervisor SupervisorCockpit, /proof NSEProofExplorer, /cross-program CrossProgramQC, /meqc MEQCDashboard, /tanf-qc TanfQCDashboard, /vita-qc VitaQCDashboard, /work-req, /cost-share, /review/:id.

/review/:id mounts QCCaseReviewModern and ignores :id (App.tsx:16-27). MEQC, TANF QC and VITA QC exist only here.

### 2.4 Demos and mockups

- /evaluator/quality-control: QualityControlPage, a public demo (jawnarch 4d04ceda3 unauthenticatedRoutes.tsx:613).
- /qc in jawnmono1: QcSidecarDemo, public (publicRoutes.tsx:321 at 6201689e1).
- QCTrends: retired, now a redirect.
- QCShell: layout only.
- Mockup-sandbox: QcRiskPanel (static demo data) and QCSidecarDemo (one seeded case).

## 3. End-to-end workflow as the screens make it

1. Universe and sample frame. **Missing.**
   - No screen loads the monthly universe or draws the FNS sample.
   - The Sampling and Selection tabs are forms with no API (QCHeaderTabs.tsx:39-130, 380-535).
   - The supervisor sampling card only reads /api/qc/supervisor/sampling-status. "Authorize samples" goes to a read-only page (QCSupervisorHome.tsx:726). **BREAK 1.**
2. Risk targeting, which is not sampling. "Run AI Risk Scan" or "Run Z3 Verification" on Quality Control or QC Workspace fills the PQA queue. NegativeUniverseScanSection does the same for denials. QC Risk Dashboard shows totals.
3. Assignment. No screen assigns a sampled case to a QC reviewer. Supervisor Cockpit assigns flagged cases (/api/qc/flagged-cases/:id/assign). BAR assigns accuracy samples to oneself.
4. Field investigation. The Interface tab holds the case-file, interview and collateral dates in the page only. The Classic save drops them (types.ts:406-417 fields only). **BREAK 2.**
5. Case review and calculation. The modern wizard runs steps 1 to 7 and saves through POST /api/qc/review. The Classic view saves only the header and data questions. **BREAK 3**, because income, elements, NSTR and variance are lost (QCCaseReview.tsx:414 sends reviewData).
6. NSTR and supervisor sign-off. QC Supervisor Dashboard lists both queues. Its links pass caseId, nstr and signoff, and QCCaseReview ignores them. No approve or sign-off call exists in any screen. **BREAK 4.**
7. Level I and Level II review, federal re-review, arbitration. **Missing.** There is no role and no screen. The dashboard only shows the arbitration count from the FNS 310 handbook summary (QualityControlDashboard.tsx:3027).
8. Monthly and annual reporting. FNS QC Statistical Reports (FNS-810/811) and the standalone /compliance/reports read real data.
9. FNS transmission.
   - The FNS Transmission tab button does nothing (QCHeaderTabs.tsx:180-183).
   - FNS Error Reports "Submit XML" stores the XML and makes a receipt locally.
   - Nothing reaches FNS or SNAP-QCS. **BREAK 5.**
10. Federal results back. FNS Error Reports takes a CSV of FFY error reports and edits root cause. No screen handles the Regional Office finding or a dispute.
11. Corrective action.
    - CAP banner when PER is over 6% (QualityControlDashboard.tsx:1394-1427).
    - CAP list, then CAP detail with action items, status, close and "Export for FNS" XML download.
    - FNS approval is a status picked by hand. **BREAK 6.**
12. Monitoring. QC Operations, PER Dashboard, CAPER Risk Exposure and HighErrorJurisdictionAlert.

```mermaid
flowchart LR
  A[No sample draw: BREAK 1] --> B[PQA risk scan /quality-control]
  B --> C[/qc/case-review wizard]
  C -->|Classic save drops data: BREAK 3| C
  C --> D[/qc/supervisor-home NSTR + sign-off]
  D -->|links ignored: BREAK 4| C
  C --> E[No Level I/II or federal re-review]
  C --> F[/admin/qc-statistical-reports 810/811]
  F --> G[/admin/fns-error-reports Submit XML, stored only: BREAK 5]
  G --> H[/quality-control/cap list + detail, FNS approval by hand: BREAK 6]
```

## 4. Comparison with qc_platform (portal/pages, portal/lib at f2b7260)

- Harvested (13): CAP list and plan statuses (corrective_actions.tsx:84); QC API keys (admin.tsx:120 Users, issues API keys); standalone API keys; standalone CAP page; rule authoring (rules.tsx and rules/change_form.tsx, change_review.tsx); SNAP error rates (payment_rate.tsx:370); Income, Deductions and Benefit calculation steps (case_page.tsx income waterfall :366 and allotment panel :1518); Error Determination (case_page.tsx disposition FNS-380-1 item 7 :1443 and finding_form.ts); Review Process Log (admin.tsx:568 Audit); FNS Transmission tab (manage.tsx:148 Transmit, which makes, approves and hashes the file); Interface tab (case_page.tsx field-work tasks and contact log).
- Partly (35): QC dashboard (qc_dashboard.tsx:47), QC Workspace (home.tsx, my_tasks.tsx), Supervisor home (review.tsx:42), Case review (case_page.tsx:555), QC Risk Dashboard (qa_flagged.tsx:265), QcRiskPanel (pre_approval_checks.tsx:325), BAR (qa_reviews.tsx:98, qa_follow_up.tsx), PER, Ops and CAPER pages (payment_rate.tsx, manage.tsx:444 Insights), FNS Error Reports (manage.tsx Transmit plus disputes.tsx:419), Runbook (ops.tsx:113), Cockpit (training_hub.tsx:110), the remaining header tabs and the standalone overview, submit and results pages.
- Missing (30): FNS-810/811 reports, FNS-245 negative review (case_page.tsx:1334 says it cannot yet show them), Z3 holds and unverified determinations, the ML predict, churn, forecast, drift, fairness and governance pages, regression trees, MEQC, TANF QC and VITA QC, the CAPER brief, the Data Questions step, the Selection tab, and the demos.

## 5. Other findings

- An unverified claim sits in a comment. QCFNS380FaceSheet.tsx:1-6 cites "FR Notice fns.usda.gov/snap/fr-051826 (May 18, 2026)" as moving the household contact field from SSN to email. Next: check federalregister.gov before carrying it over.
- Element codes disagree. StepErrorDetermination.tsx:185-221 uses 110 Citizenship, 120 SSN, 200 Earned Income and so on. types.ts uses 311 Wages / salaries (:351). One list is wrong (likely the step file). Next: check against FNS Handbook 310.
- No text aimed at steering automated analysis was found in the files read.

## Confidence and gaps

- Server behavior was checked only for submit-xml. "Real" means the screen calls a real API path. It does not mean the handler returns production data.
- Screenshots docs/audit/screenshots/qc/case-review.png and qc-review.png (762b442b6) show "Loading page..." and a 404, so they prove nothing about those screens.
- Questions for an SME:
  1. Which app (portal or standalone) is the product of record?
  2. Was BAR meant to stand in for the Level I review?
  3. Is the E01 to E22 scheme an agency's own?
