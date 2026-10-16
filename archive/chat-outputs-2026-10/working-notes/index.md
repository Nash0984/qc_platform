# `portal/` — Frontend Portal Directory

This directory contains the entire React 18 + Vite frontend for the JAWN platform. It is organized by concern: role-gated page components, reusable UI components, route configuration, design tokens, and utilities. The application entry point is `App.tsx`.

---

## Top-level files

| File         | What it does                                                                                                          |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `App.tsx`    | Root React component: wraps the app in providers (auth, theme, query client, toast) and renders the top-level router. |
| `version.ts` | Exports the current portal build version string, shown in the platform footer and diagnostics panel.                  |
| `README.md`  | High-level developer notes for the portal package (start commands, env var requirements, build instructions).         |

---

## Subdirectories

| Directory                    | Purpose                                                                       |
| ---------------------------- | ----------------------------------------------------------------------------- |
| [`pages/`](#pages)           | Role-gated page components for every actor in the system                      |
| [`components/`](#components) | Shared and role-specific UI components                                        |
| [`routes/`](#routes)         | React Router route definitions grouped by access tier                         |
| [`config/`](#config)         | Jurisdiction settings, navigation metadata, and the page registry             |
| [`styles/`](#styles)         | Design tokens, Tailwind extensions, and dark-theme variables                  |
| [`types/`](#types)           | TypeScript type declarations for domain-specific portal data                  |
| [`utils/`](#utils)           | Utility functions used across the portal                                      |
| [`tools/`](#tools)           | Data files used by specialized portal tools (e.g. SNAP intelligence)          |
| [`public/`](#public)         | Static assets served at the root: PWA manifest, service worker, FSA resources |

---

## `pages/`

Role-gated page components. Each subdirectory corresponds to a role cluster or cross-cutting concern. A detailed file-by-file breakdown with routes and role requirements is maintained in **[`pages/INDEX.md`](pages/INDEX.md)**.

### Role clusters at a glance

| Subdirectory                | Minimum role                    | What staff do here                                                     |
| --------------------------- | ------------------------------- | ---------------------------------------------------------------------- |
| `pages/admin/`              | `program_admin`                 | Platform administration, compliance, branding, rules, scheduling       |
| `pages/alj/`                | `alj`                           | Administrative law judge decisions and docket                          |
| `pages/analytics/`          | `data_analyst`                  | Caseload analytics, reports, predictive model outputs                  |
| `pages/applicant/`          | `applicant`                     | Self-service benefits portal, appeals, change reports                  |
| `pages/auth/`               | public                          | Login, signup, password recovery, and MFA enrollment                   |
| `pages/benefits-guide/`     | public                          | Searchable benefit eligibility reference guide                         |
| `pages/callcenter/`         | `call_center_rep`               | Queue, scripts, knowledge base, performance metrics                    |
| `pages/eligibility-worker/` | `eligibility_worker`            | Case workspace, HITL queue, document review, intake copilot            |
| `pages/citizen/`            | `applicant`                     | Privacy rights, notice vault, access history                           |
| `pages/common/`             | any                             | Role-aware dashboard dispatcher, 404, profile, accessibility statement |
| `pages/developer/`          | `supervisor`+                   | API docs viewer, live API explorer, developer portal                   |
| `pages/hearing-officer/`    | `hearing_officer`               | Hearing request queue and docket                                       |
| `pages/householdProfiler/`  | `eligibility_worker`+           | Multi-step household profiling wizard                                  |
| `pages/interpreter/`        | `interpreter_services`          | Language interpretation queue, calendar, certifications                |
| `pages/legal/`              | public                          | Terms of service, privacy policy, data security policy                 |
| `pages/manual/`             | `eligibility_worker`            | Program policy manual reader                                           |
| `pages/mco/`                | `program_admin`+                | MCO encounter data and managed care plan selection                     |
| `pages/navigator/`          | `community_navigator`           | Client outreach, referral network, document review                     |
| `pages/notifications/`      | any authenticated               | Notification inbox and preferences                                     |
| `pages/partner/`            | `partner`                       | Partner certification submissions and batch upload                     |
| `pages/policy/`             | `program_admin`                 | Policy authoring, rule changes, sources, rules-as-code viewer          |
| `pages/public/`             | public                          | Benefit applications, screeners, tools, tax prep, transparency         |
| `pages/quality-control/`    | `qc_reviewer`                   | QC case review, CAP management, statistical reports                    |
| `pages/scenario/`           | `program_admin`                 | Digital twin / policy scenario workspace                               |
| `pages/security/`           | `program_admin`                 | Security dashboard, radar, compliance monitor                          |
| `pages/settings/`           | `program_admin`                 | Security, notification, data, and integration settings                 |
| `pages/staff/`              | `eligibility_worker`            | Partner certification review                                           |
| `pages/supervisor/`         | `supervisor`                    | Team management, approvals, accuracy reports, workload analysis        |
| `pages/taxpayer/`           | `applicant`                     | VITA taxpayer self-service portal (tax returns, documents, signature)  |
| `pages/test/`               | dev only                        | Developer test harness pages (not in production navigation)            |
| `pages/training/`           | `eligibility_worker`            | Training library, regulatory modules, animated training videos         |
| `pages/transparency/`       | public                          | Algorithmic transparency registry                                      |
| `pages/vita/`               | `vita_*` / `eligibility_worker` | VITA intake, review queue, calculator, site administration             |

---

## `components/`

Reusable UI components shared across pages. Organized into role-specific, feature-specific, and generic subdirectories.

### `components/ui/`

Shadcn/Radix-based primitive components. These are the building blocks used throughout the portal.

| File                              | What it does                                                               |
| --------------------------------- | -------------------------------------------------------------------------- |
| `accordion.tsx`                   | Collapsible disclosure widget (Radix Accordion).                           |
| `alert.tsx`                       | Status alert box (info, warning, error, success).                          |
| `alert-dialog.tsx`                | Modal confirmation dialog requiring user acknowledgement.                  |
| `avatar.tsx`                      | User avatar with image fallback to initials.                               |
| `badge.tsx`                       | Inline status chip/label.                                                  |
| `breadcrumb.tsx`                  | Navigation breadcrumb trail.                                               |
| `button.tsx`                      | Primary button with variant and size props.                                |
| `button-group.tsx`                | Segmented button group for mutually exclusive choices.                     |
| `calendar.tsx`                    | Date picker calendar widget.                                               |
| `card.tsx`                        | Content card with header, body, and footer slots.                          |
| `carousel.tsx`                    | Horizontal scroll carousel (Radix-based).                                  |
| `chart.tsx`                       | Recharts wrapper providing JAWN-styled chart primitives.                   |
| `checkbox.tsx`                    | Accessible checkbox input.                                                 |
| `CitationLink.tsx`                | Hyperlinked CFR / USC statutory citation with tooltip.                     |
| `collapsible.tsx`                 | Simple show/hide collapsible section.                                      |
| `context-menu.tsx`                | Right-click context menu.                                                  |
| `contextual-help.tsx`             | In-page contextual help popover triggered by a help icon.                  |
| `dialog.tsx`                      | Full modal dialog (Radix Dialog).                                          |
| `drawer.tsx`                      | Slide-in side drawer.                                                      |
| `dropdown-menu.tsx`               | Dropdown action menu.                                                      |
| `empty-state.tsx`                 | Standardized empty-state placeholder with icon and call-to-action.         |
| `field.tsx`                       | Form field wrapper providing consistent label + input + error layout.      |
| `form.tsx`                        | React Hook Form integration layer with validation error display.           |
| `hover-card.tsx`                  | Rich tooltip that appears on hover (Radix HoverCard).                      |
| `info-popover.tsx`                | Info icon that opens a popover with explanatory text.                      |
| `input.tsx`                       | Text input with consistent JAWN styling.                                   |
| `input-group.tsx`                 | Input with leading/trailing addons (icons, units, buttons).                |
| `input-otp.tsx`                   | One-time-password digit input for MFA flows.                               |
| `item.tsx`                        | Generic list-item layout primitive.                                        |
| `kbd.tsx`                         | Keyboard shortcut label.                                                   |
| `label.tsx`                       | Accessible form label.                                                     |
| `legal-notice-collapsible.tsx`    | Collapsible legal notice block — expands to show full text.                |
| `loading.tsx`                     | Full-page loading spinner/overlay.                                         |
| `md-alert.tsx`                    | Markdown-safe alert box for rendering notice content.                      |
| `menubar.tsx`                     | Horizontal menu bar (Radix Menubar).                                       |
| `navigation-menu.tsx`             | Multi-level navigation menu for shell headers.                             |
| `OmnichannelAssistanceButton.tsx` | Floating assistance button that opens chat, phone, or email help.          |
| `page-context-tag.tsx`            | Small tag showing the current page's role/context for orientation.         |
| `pagination.tsx`                  | Page-number pagination control for data tables.                            |
| `popover.tsx`                     | Lightweight popover (Radix Popover).                                       |
| `progress.tsx`                    | Linear progress bar.                                                       |
| `quick-actions.tsx`               | Compact quick-action button strip for top-of-page shortcuts.               |
| `radio-group.tsx`                 | Accessible radio button group.                                             |
| `resizable.tsx`                   | Drag-to-resize panel splitter (Radix ResizablePanelGroup).                 |
| `scroll-area.tsx`                 | Custom scrollable container with styled scrollbar.                         |
| `select.tsx`                      | Accessible dropdown select (Radix Select).                                 |
| `separator.tsx`                   | Horizontal or vertical visual divider.                                     |
| `sheet.tsx`                       | Slide-in sheet/panel (variant of drawer).                                  |
| `sidebar.tsx`                     | Collapsible navigation sidebar primitive.                                  |
| `skeleton.tsx`                    | Loading skeleton placeholder that mirrors content shape.                   |
| `slider.tsx`                      | Range slider input.                                                        |
| `sonner.tsx`                      | Toast notification system (Sonner integration).                            |
| `spinner.tsx`                     | Inline loading spinner.                                                    |
| `status-badge.tsx`                | Semantic status badge (active, pending, denied, expired, etc.).            |
| `switch.tsx`                      | Toggle switch input.                                                       |
| `table.tsx`                       | Styled HTML table primitives (Table, Thead, Tbody, Tr, Th, Td).            |
| `tabs.tsx`                        | Horizontal tab group (Radix Tabs).                                         |
| `textarea.tsx`                    | Multi-line text input.                                                     |
| `toast.tsx`                       | Individual toast notification component used by the toaster.               |
| `toaster.tsx`                     | Toast notification host — renders active toasts at the edge of the screen. |
| `toggle.tsx`                      | Single toggle button (pressed/unpressed state).                            |
| `toggle-group.tsx`                | Group of toggle buttons for multi-select or exclusive-select modes.        |
| `tooltip.tsx`                     | Short inline tooltip (Radix Tooltip).                                      |
| `verification-stamp.tsx`          | Visual stamp indicating a field or document has been verified.             |

### `components/shells/`

Application shell layout wrappers. Each shell provides navigation, header, and layout chrome for a class of users.

| File                     | What it does                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------ |
| `AppShell.tsx`           | Default authenticated staff shell: sidebar nav, top header, and page content area.   |
| `AuthenticatedShell.tsx` | Thin shell for authenticated pages that don't need the full sidebar.                 |
| `ApplicantShell.tsx`     | Simplified shell for the applicant self-service portal (no staff sidebar).           |
| `PublicShell.tsx`        | Shell for unauthenticated public pages (header, footer, no nav).                     |
| `ShellLayout.tsx`        | Inner layout engine shared by all shells: handles responsive sidebar collapse.       |
| `navUtils.ts`            | Utilities for building sidebar nav links from the page registry (filtering by role). |
| `index.ts`               | Barrel export for all shell components.                                              |

### `components/layout/`

Page-level layout and structural components.

| File                   | What it does                                                                           |
| ---------------------- | -------------------------------------------------------------------------------------- |
| `DashboardShell.tsx`   | Content area for dashboard-style pages: consistent padding and max-width.              |
| `PageHeader.tsx`       | Standardized page header: title, subtitle, and action button slot.                     |
| `PageHelp.tsx`         | Page-level help icon that opens a contextual help panel.                               |
| `PublicHeader.tsx`     | Navigation header for public (unauthenticated) pages.                                  |

### `components/auth/`

Authentication UI utilities.

| File                  | What it does                                                                        |
| --------------------- | ----------------------------------------------------------------------------------- |
| `authConstants.ts`    | Shared constants for authentication flows (token key names, AAL values).            |
| `RequireAAL.tsx`      | Route guard that enforces a minimum Authenticator Assurance Level (AAL-1 or AAL-2). |
| `RevokeKeyDialog.tsx` | Confirmation dialog for revoking an API key.                                        |
| `RoleGuard.tsx`       | Route guard component that redirects unauthorized roles to the access-denied page.  |

### `components/admin/`

Admin-only UI components.

| File                       | What it does                                                               |
| -------------------------- | -------------------------------------------------------------------------- |
| `PreviewBootstrap.tsx`     | Bootstraps the tenant preview context for the admin branding preview mode. |
| `PreviewModeChip.tsx`      | Small chip displayed when the admin has activated brand preview mode.      |
| `PreviewModePanel.tsx`     | Panel for toggling and configuring the brand preview environment.          |
| `SectionErrorBoundary.tsx` | React error boundary scoped to a single MasterControlPanel tab section.    |
| `UserRoleHistory.tsx`      | Displays a user's role assignment history and access audit trail.          |

### `components/applicant/`

Applicant-facing UI components.

| File                               | What it does                                                                                              |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `AdditionalEligibilityCard.tsx`    | Card shown to applicants listing other programs they may qualify for based on current application data.   |
| `NavigatorAssistedIntakePanel.tsx` | Panel displayed when a navigator is co-piloting the applicant's intake session.                           |
| `TaxCreditSummaryCard.tsx`         | Summary card showing EITC and CTC credit estimates for the applicant's household.                         |
| `useNavigatorIntake.ts`            | Custom hook managing the shared state for navigator-assisted intake sessions.                             |
| `WicAdjunctBanner.tsx`             | Banner alerting eligibility workers that a household is adjunctly eligible for WIC based on SNAP receipt. |

### `components/eligibility-worker/`

Eligibility worker-specific components (eligibility_worker and above).

| File                                 | What it does                                                                                              |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `AgencyBadge.tsx`                    | Badge showing the eligibility worker's home agency and jurisdiction.                                      |
| `AppealsContestabilityPanel.tsx`     | Analyzes a case and surfaces adverse actions the household could realistically contest.                   |
| `CaProgramsPanel.tsx`                | California-specific program rules panel (CalFresh, Medi-Cal, CalWORKs).                                   |
| `CaseSupportingDocuments.tsx`        | Compact document list showing verification documents attached to the current case.                        |
| `CcdfPanel.tsx`                      | CCDF (childcare subsidy) eligibility panel with income and activity requirement breakdown.                |
| `CommunityReferralHistory.tsx`       | History of community resource referrals made for the current household.                                   |
| `ConformalGatePanel.tsx`             | Displays the Inductive Conformal Prediction coverage guarantee for RPA auto-adjudication.                 |
| `CrossEnrollmentScreeningsPanel.tsx` | Shows cross-enrollment screening results: other programs the household may qualify for.                   |
| `CrossEnrollmentTriggersPanel.tsx`   | Lists cross-enrollment trigger events for the current case.                                               |
| `CseaMatchPanel.tsx`                 | Child Support Enforcement Agency (CSEA) match results for household members.                              |
| `DcProgramsPanel.tsx`                | DC-specific program rules panel (DC SNAP, DC Medicaid).                                                   |
| `DocumentPreviewPanel.tsx`           | Inline preview panel for a verification document with AI-extracted field overlay.                         |
| `EligibilityThresholdCallout.tsx`    | Highlighted callout showing the exact income threshold the household is near.                             |
| `FlProgramsPanel.tsx`                | Florida-specific program panel.                                                                           |
| `FvoWaiverPanel.tsx`                 | Family Violence Option (FVO) waiver panel: documents waiver status and work-requirement exemption.        |
| `HealthExchangeLogsPanel.tsx`        | Logs of ACA Health Exchange account checks run for the current household.                                 |
| `IevsDiscrepancyPanel.tsx`           | IEVS income discrepancy panel: shows SSA/IRS income data vs. reported income.                             |
| `IlProgramsPanel.tsx`                | Illinois-specific program panel.                                                                          |
| `InProgramsPanel.tsx`                | Indiana-specific program panel.                                                                           |
| `MarketplaceReferralBanner.tsx`      | Banner prompting the eligibility worker to refer a household to the ACA Marketplace when appropriate.     |
| `MdProgramsPanel.tsx`                | Maryland-specific program panel.                                                                          |
| `MedicaidAgeCohortCallout.tsx`       | Alerts the eligibility worker when a household member is in an age cohort with special Medicaid rules.    |
| `MeProgramsPanel.tsx`                | Maine-specific program panel.                                                                             |
| `MiProgramsPanel.tsx`                | Michigan-specific program panel.                                                                          |
| `NmProgramsPanel.tsx`                | New Mexico-specific program panel.                                                                        |
| `OhProgramsPanel.tsx`                | Ohio-specific program panel.                                                                              |
| `PaProgramsPanel.tsx`                | Pennsylvania-specific program panel.                                                                      |
| `PhlCityProgramsPanel.tsx`           | Philadelphia city-specific program panel (city-funded programs, local waivers).                           |
| `PhlEligibilityTimeline.tsx`         | Philadelphia-specific eligibility timeline: shows hearing deadlines and local procedural milestones.      |
| `PolicyManualPanel.tsx`              | Inline policy manual lookup widget: search and display relevant manual sections without leaving the case. |
| `ProfilingOpportunitiesPanel.tsx`    | Proactive profiling panel: suggests additional benefit programs based on household characteristics.       |
| `QcRiskPanel.tsx`                    | QC risk score panel: shows the case's predicted payment-error risk and the contributing factors.          |
| `qcRiskPanelUtils.ts`                | Utilities for formatting and interpreting QC risk score data in the panel.                                |
| `StateProgramsPanel.tsx`             | Generic state program panel stub used when no state-specific panel is registered.                         |
| `TxProgramsPanel.tsx`                | Texas-specific program panel.                                                                             |
| `UtProgramsPanel.tsx`                | Utah-specific program panel.                                                                              |
| `VaProgramsPanel.tsx`                | Virginia-specific program panel.                                                                          |
| `VeteranBadge.tsx`                   | Badge indicating a household member's VA-verified veteran status.                                         |

### `components/snap/`

SNAP (food assistance) multi-step application form components.

| File                      | What it does                                                               |
| ------------------------- | -------------------------------------------------------------------------- |
| `ApplicantInfoStep.tsx`   | Step 1: applicant name, DOB, contact information.                          |
| `HouseholdStep.tsx`       | Step 2: household member list and relationships.                           |
| `IncomeStep.tsx`          | Step 3: employment and unearned income.                                    |
| `AssetsStep.tsx`          | Step 4: financial assets and resources.                                    |
| `ExpensesStep.tsx`        | Step 5: shelter, utility, and dependent care expenses.                     |
| `HousingStep.tsx`         | Step 6: housing type and utility allowance elections.                      |
| `AdditionalInfoStep.tsx`  | Step 7: immigration, student status, and other program-specific questions. |
| `ReviewStep.tsx`          | Step 8: review all answers before submission.                              |
| `ResultsAndNextSteps.tsx` | Post-submit confirmation and next-steps page (`SnapResultsAndNextSteps`).  |
| `HelpTooltip.tsx`         | Inline help tooltip reused across SNAP form steps.                         |
| `index.ts`                | Barrel export for SNAP step components.                                    |
| `types.ts`                | TypeScript types for the SNAP application wizard state.                    |

### `components/medicaid/`

Medicaid multi-step application form components.

| File                             | What it does                                                      |
| -------------------------------- | ----------------------------------------------------------------- |
| `AboutYouStep.tsx`               | Step 1: applicant demographics and contact information.           |
| `HouseholdStep.tsx`              | Step 2: household members and tax filing relationships.           |
| `ImmigrationCitizenshipStep.tsx` | Step 3: citizenship and immigration status for each member.       |
| `IncomeResourcesStep.tsx`        | Step 4: MAGI-based income and resources.                          |
| `CoverageHealthStep.tsx`         | Step 5: current health coverage and employer-sponsored insurance. |
| `PlanComparisonPanel.tsx`        | Managed care plan comparison view shown post-determination.       |
| `ReviewSignStep.tsx`             | Step 6: review and e-sign the Medicaid application.               |
| `index.ts`                       | Barrel export for Medicaid step components.                       |
| `types.ts`                       | TypeScript types for the Medicaid wizard state.                   |

### `components/tanf/`

TANF (cash assistance) multi-step application form components.

| File                        | What it does                                                 |
| --------------------------- | ------------------------------------------------------------ |
| `AboutYouStep.tsx`          | Step 1: applicant demographics.                              |
| `FamilyCompositionStep.tsx` | Step 2: family composition and caretaker relationships.      |
| `IncomeResourcesStep.tsx`   | Step 3: income, resources, and asset verification.           |
| `EmploymentStep.tsx`        | Step 4: employment history and work activity status.         |
| `TimeLimitsStep.tsx`        | Step 5: TANF time-limit history across jurisdictions.        |
| `SupportServicesStep.tsx`   | Step 6: support services needed (childcare, transportation). |
| `ReviewSignStep.tsx`        | Step 7: review and sign the TANF application.                |
| `ResultsAndNextSteps.tsx`   | Post-submit confirmation page (`TanfResultsAndNextSteps`).   |
| `index.ts`                  | Barrel export for TANF step components.                      |
| `types.ts`                  | TypeScript types for the TANF wizard state.                  |

### `components/ssi/`

SSI (Supplemental Security Income) multi-step application form components.

| File                      | What it does                                                      |
| ------------------------- | ----------------------------------------------------------------- |
| `AboutYouStep.tsx`        | Step 1: applicant demographics and SSN.                           |
| `DisabilityStep.tsx`      | Step 2: disability / blindness documentation and medical history. |
| `IncomeStep.tsx`          | Step 3: income (all types) for each household member.             |
| `ResourcesStep.tsx`       | Step 4: countable resources (bank accounts, property, vehicles).  |
| `ReviewSignStep.tsx`      | Step 5: review and sign.                                          |
| `ResultsAndNextSteps.tsx` | Post-submit confirmation (`SsiResultsAndNextSteps`).              |
| `index.ts`                | Barrel export.                                                    |
| `types.ts`                | TypeScript types for the SSI wizard state.                        |

### `components/vita/`

VITA (tax preparation) UI components.

| File                        | What it does                                                                            |
| --------------------------- | --------------------------------------------------------------------------------------- |
| `Form8879Panel.tsx`         | IRS Form 8879 e-signature panel: preparer and taxpayer signature workflow.              |
| `Form8879StatusBadge.tsx`   | Badge showing Form 8879 signature status (unsigned, awaiting preparer, complete).       |
| `GuidedTaxIntake.tsx`       | Step-by-step guided tax intake form (Form 13614-C equivalent).                          |
| `MefResiliencyBanner.tsx`   | Banner shown when IRS MeF (Modernized e-File) is in maintenance or degraded mode.       |
| `ReturningClientPanel.tsx`  | Panel for returning VITA clients: pulls prior-year info to pre-fill the current intake. |
| `VitaIntakeTypes.ts`        | TypeScript types for the VITA intake data model.                                        |
| `VitaToBenefitsConsent.tsx` | Consent form for sharing VITA tax data with the benefits eligibility pipeline.          |

### `components/per/`

Payment Error Rate (PER / QC) review workflow components.

| File                                   | What it does                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------- |
| `dashboard/ExecutiveSummaryTab.tsx`    | Executive summary tab of the PER dashboard: top-line error rates by program and stratum.    |
| `dashboard/PermComplianceTab.tsx`      | PERM (payment error rate measurement) compliance status by program.                         |
| `dashboard/AutoAdjudicationTab.tsx`    | Auto-adjudication tab: shows cases resolved by RPA vs. human review.                        |
| `dashboard/SupervisorDashboardTab.tsx` | Supervisor view tab: case assignment status and reviewer workloads.                         |
| `dashboard/SolutionsHubTab.tsx`        | Solutions hub: root-cause patterns and recommended corrective actions.                      |
| `dashboard/DrillDownPanel.tsx`         | Drill-down panel: click a metric to see the individual cases behind it.                     |
| `dashboard/PERQueueStatsPanel.tsx`     | Statistics panel for the active PER review queue.                                           |
| `dashboard/FFYComplianceCard.tsx`      | Federal fiscal year compliance scorecard card.                                              |
| `dashboard/CoachingActionDialog.tsx`   | Dialog for recording a coaching action against an eligibility worker based on a QC finding. |
| `RootCauseSelector.tsx`                | Multi-select component for tagging a QC finding with root-cause categories.                 |
| `TrainingImpactTracing.tsx`            | Traces the impact of completed training on subsequent error rates for a worker.             |

### `components/qc/`

Quality control case review components (FNS-380 review workflow).

| File                                      | What it does                                                                                       |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `QCCaseHeader.tsx`                        | Case header bar for the QC review form: case number, stratum, reviewer, and review-by date.        |
| `QCCaseReviewSection.tsx`                 | Container for a single QC review section (e.g., Non-Financial, Income, Deductions).                |
| `QCBenefitCalculation.tsx`                | QC benefit calculation section: verify allotment math and identify overissuance/underissuance.     |
| `QCIncomeSection.tsx`                     | QC income section: verify all income sources and countable amounts.                                |
| `QCNonFinancialElements.tsx`              | QC non-financial eligibility section: citizenship, household composition, categorical eligibility. |
| `QCDataQuestionsTable.tsx`                | Structured table for answering all FNS-380 data questions in a QC review.                          |
| `QCFNS380FaceSheet.tsx`                   | Renders the FNS-380 face sheet (federal QC form) for a review case.                                |
| `QCFormsSection.tsx`                      | Section listing all forms and documents used in the QC determination.                              |
| `QCHeaderTabs.tsx`                        | Tabs for navigating between QC review sections.                                                    |
| `QCSidebar.tsx`                           | Sidebar showing overall QC review progress and error-category checklist.                           |
| `QCCalcSheetGenerate.tsx`                 | Generates a printable QC calculation worksheet from review data.                                   |
| `modern/QCCaseReviewModern.tsx`           | Modernized QC review interface (wizard-style, replaces legacy section layout).                     |
| `modern/QCCaseSummaryRibbon.tsx`          | Summary ribbon at the top of the modern QC review showing key case facts.                          |
| `modern/QCStepProgressBar.tsx`            | Progress bar for the modern wizard-style QC review steps.                                          |
| `modern/QCViewToggle.tsx`                 | Toggle to switch between the legacy section layout and the modern wizard layout.                   |
| `modern/steps/StepCaseOverview.tsx`       | Modern QC step 1: case overview and household facts.                                               |
| `modern/steps/StepNonFinancial.tsx`       | Modern QC step 2: non-financial eligibility elements.                                              |
| `modern/steps/StepIncome.tsx`             | Modern QC step 3: income verification.                                                             |
| `modern/steps/StepDeductions.tsx`         | Modern QC step 4: deduction verification.                                                          |
| `modern/steps/StepBenefitCalc.tsx`        | Modern QC step 5: benefit calculation check.                                                       |
| `modern/steps/StepDataQuestions.tsx`      | Modern QC step 6: FNS-380 structured data questions.                                               |
| `modern/steps/StepErrorDetermination.tsx` | Modern QC step 7: final error determination and root cause.                                        |

### `components/policy/`

Policy authoring and monitoring components.

| File                      | What it does                                                                                       |
| ------------------------- | -------------------------------------------------------------------------------------------------- |
| `DecisionTableAuthor.tsx` | Visual decision-table editor: author benefit eligibility rules as rows of conditions and outcomes. |
| `PolicyHealthBanner.tsx`  | Banner surfacing failing or expiring policy rules to admin users.                                  |
| `RaCTranslationPanel.tsx` | Rules-as-Code translation panel: shows the jawn_policy parameter equivalent of a prose rule.       |
| `SnapshotViewer.tsx`      | View and compare historical rule snapshots to see how rules changed over time.                     |

### `components/wizard/`

Generic multi-step wizard infrastructure used by SNAP, Medicaid, TANF, SSI, and multi-benefit forms.

| File                         | What it does                                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------ |
| `WizardStepLayout.tsx`       | Wrapper that provides consistent heading, progress, and content layout for a single wizard step. |
| `WizardNavigationFooter.tsx` | Back / Next / Submit footer bar shared across all wizard steps.                                  |
| `WizardStepProgressBar.tsx`  | Step-counter progress bar showing which step the user is on.                                     |
| `WizardContextRibbon.tsx`    | Persistent context ribbon showing household summary while completing wizard steps.               |
| `index.ts`                   | Barrel export for wizard components.                                                             |
| `types.ts`                   | TypeScript types for wizard state (current step, completed steps, validation status).            |

### `components/chat/`

Chat and AI assistant UI components.

| File                     | What it does                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| `ConversationCanvas.tsx` | Scrollable conversation thread for the AI benefits chat assistant.                         |
| `UnifiedChatCanvas.tsx`  | Combined chat canvas handling both applicant and eligibility worker AI assistant sessions. |
| `StreamingMessage.tsx`   | Renders an AI message while it streams token-by-token.                                     |
| `TypingDots.tsx`         | Animated typing indicator shown while waiting for an AI response.                          |

### `components/intake/`

Intake copilot sidebar components shown during eligibility worker-led intake sessions.

| File                           | What it does                                                                                       |
| ------------------------------ | -------------------------------------------------------------------------------------------------- |
| `EligibilitySidebarPanel.tsx`  | Real-time eligibility sidebar: updates program eligibility as the eligibility worker enters facts. |
| `IntakeHintsPanel.tsx`         | AI-suggested hints and follow-up questions for the current intake step.                            |
| `ReturningApplicantBanner.tsx` | Banner shown when a returning applicant has prior data on file that can be pre-filled.             |

### `components/shared/`

Widely reused structural components for dashboards and data display.

| File                    | What it does                                                                                               |
| ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| `DashboardHeader.tsx`   | Standard header for dashboard pages: title, date, and top-right action slot.                               |
| `FAQAccordion.tsx`      | FAQ list rendered as an accordion for help and training pages.                                             |
| `KpiCard.tsx`           | KPI metric card: large number, label, trend indicator, and optional sparkline.                             |
| `PriorityActions.tsx`   | Actionable task list with urgency indicators for dashboard home pages.                                     |
| `Redact.tsx`            | Renders PII with a redaction blur, revealing on explicit user interaction.                                 |
| `StatusBadge.tsx`       | Semantic status badge (mirrors `ui/status-badge.tsx` with additional case-status variants).                |
| `TransparencyNudge.tsx` | Inline nudge prompting the eligibility worker to view the AI transparency explanation for a determination. |
| `index.ts`              | Barrel export.                                                                                             |

### `components/navigator/`

Community navigator-specific components.

| File                 | What it does                                                                                             |
| -------------------- | -------------------------------------------------------------------------------------------------------- |
| `QRSessionModal.tsx` | QR code modal that clients scan to hand off their intake session to a navigator device.                  |
| `WarmHandoff.tsx`    | Warm handoff panel: transfers the current navigator session to an eligibility worker with context notes. |

### `components/consent/`

Consent management UI.

| File                           | What it does                                                                                          |
| ------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `ConsentSummaryBadge.tsx`      | Badge showing the current consent status for a household member.                                      |
| `CrossJurisdictionConsent.tsx` | Consent form for data sharing across jurisdictions (e.g. sending case data to a second state agency). |

### `components/documents/`

Document management and upload components.

| File                          | What it does                                                                                              |
| ----------------------------- | --------------------------------------------------------------------------------------------------------- |
| `DocumentCaptureButton.tsx`   | Button that triggers camera or file-picker capture for document upload.                                   |
| `DocumentVerdictChip.tsx`     | Chip showing the AI verification verdict for an uploaded document (verified, unverifiable, needs review). |
| `UniversalDocumentUpload.tsx` | Unified upload zone accepting camera capture, file picker, and drag-and-drop across all upload contexts.  |

### `components/monitoring/`

Operational monitoring chart components.

| File             | What it does                                                                          |
| ---------------- | ------------------------------------------------------------------------------------- |
| `KPICard.tsx`    | Monitoring KPI card with sparkline and threshold indicator.                           |
| `TrendChart.tsx` | Time-series trend chart using Recharts, used on admin monitoring and analytics pages. |

### `components/ml/`

Machine learning monitoring UI components.

| File                        | What it does                                                                        |
| --------------------------- | ----------------------------------------------------------------------------------- |
| `ChurnRetrainingPanel.tsx`  | Panel showing churn-prediction model retraining status and schedule.                |
| `MetricProvenanceBadge.tsx` | Badge tracing a displayed metric back to its source model, version, and data slice. |

### `components/training/`

Training content sub-components.

| File                       | What it does                                                                                                |
| -------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `CommonErrorCard.tsx`      | Card describing a common eligibility worker error category with regulatory citation and example.            |
| `PolicyCallout.tsx`        | Highlighted policy callout box (regulation, memo, or waiver citation) within training modules.              |
| `RoleContextToggle.tsx`    | Toggle that switches training content between different role perspectives (eligibility worker, supervisor). |
| `TrainingModuleHeader.tsx` | Header for a training module page: title, duration, completion badge.                                       |
| `TrainingQuiz.tsx`         | Multiple-choice quiz component used at the end of training modules.                                         |

### `components/notifications/`

Notification display components.

| File                       | What it does                                                    |
| -------------------------- | --------------------------------------------------------------- |
| `NotificationList.tsx`     | Scrollable list of in-app notifications with read/unread state. |
| `notificationListTypes.ts` | TypeScript types for notification items.                        |

### `components/video/`

| File              | What it does                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------------- |
| `VideoEmbed.tsx`  | Embeds a training video (YouTube or self-hosted) with responsive layout and caption support. |
| `videoCatalog.ts` | Static catalog of all JAWN training videos: title, role, URL, and duration.                  |

### `components/taxpayer/`

Taxpayer-facing VITA sub-components.

| File                      | What it does                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------- |
| `AttachmentPreview.tsx`   | Preview card for a document attached to a tax return.                                 |
| `DeadlineIndicator.tsx`   | Visual indicator showing days remaining until a tax filing deadline.                  |
| `MessageBubble.tsx`       | Chat-bubble component for secure preparer–taxpayer messages.                          |
| `TaxpayerStatusBadge.tsx` | Badge showing the taxpayer's return status (intake, in review, ready to sign, filed). |

### `components/signature/`

E-signature components.

| File                  | What it does                                                                             |
| --------------------- | ---------------------------------------------------------------------------------------- |
| `SignatureWidget.tsx` | Inline e-signature widget: draw or type a signature and attach it to a form or document. |

### `components/privacy/`

PII redaction UI.

| File                | What it does                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------- |
| `RedactedField.tsx` | Displays a PII field blurred by default; reveals on authenticated user click and logs the access. |

### `components/cases/`

Case-specific modal components.

| File                       | What it does                                                                             |
| -------------------------- | ---------------------------------------------------------------------------------------- |
| `CaseDelegationDialog.tsx` | Dialog for delegating a case from one eligibility worker to another (e.g. during leave). |

### `components/multi-benefit/`

| File                     | What it does                                                                            |
| ------------------------ | --------------------------------------------------------------------------------------- |
| `HelpFloatingButton.tsx` | Floating help button shown on multi-benefit application pages to open the AI assistant. |

### `components/public/`

Public-page-specific reusable components.

| File                        | What it does                                                                                                      |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `LanguageSelector.tsx`      | Language selector for public pages (mirrors `LanguageSelector.tsx` at the root but styled for the public header). |
| `ProgressSaveIndicator.tsx` | Indicator shown on public application forms when progress is auto-saved to allow returning later.                 |

### Remaining top-level `components/` files

| File                                 | What it does                                                                                                    |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `AIFairnessPanel.tsx`                | Panel showing fairness metrics (demographic parity, equalized odds) for the eligibility engine.                 |
| `AIGuardrails.tsx`                   | Displays active AI guardrail rules and whether any fired on the current determination.                          |
| `AIIntakeChat.tsx`                   | Embedded AI chat widget for the intake flow.                                                                    |
| `AllotmentsManager.tsx`              | Admin component for editing SNAP allotment tables by household size.                                            |
| `AmendmentWizard.tsx`                | Step-by-step wizard for amending a submitted application or determination.                                      |
| `ApplicantChecklistRequests.tsx`     | List of outstanding document requests shown on the applicant portal home.                                       |
| `ApplicationDocumentUploadStep.tsx`  | Document upload step embedded in application wizards.                                                           |
| `BenchmarkInsightsPanel.tsx`         | Insight panel comparing this jurisdiction's performance metrics to peer benchmarks.                             |
| `BenefitCliffChart.tsx`              | Chart showing how total benefits decrease as earned income increases (benefits cliff).                          |
| `BenefitsCliffSimulator.tsx`         | Interactive simulator letting eligibility workers model income changes and see benefits-cliff impact.           |
| `BenefitVerificationBadge.tsx`       | Badge indicating a benefit amount has been formally verified by the eligibility engine.                         |
| `BenefitVerificationPanel.tsx`       | Full panel showing verification status and source for each benefit component.                                   |
| `BrandDirectionToggle.tsx`           | Toggle for switching between JAWN brand directions in the admin branding editor.                                |
| `CallIntelligencePanel.tsx`          | AI-generated call-intelligence panel: topic detection, sentiment, and action items from call logs.              |
| `CaseDocumentChecklist.tsx`          | Document checklist for a case: which documents are received, pending, or waived.                                |
| `CaseRecordDialog.tsx`               | Modal showing a brief case record summary (case number, status, household).                                     |
| `CategoricalEligibilityManager.tsx`  | Admin component for configuring broad-based categorical eligibility elections per state.                        |
| `CopilotDrawer.tsx`                  | Slide-in drawer hosting the intake copilot AI assistant.                                                        |
| `DataQualityDashboard.tsx`           | Dashboard showing data-quality metrics: null rates, inconsistency counts, field coverage.                       |
| `DeductionsManager.tsx`              | Admin component for editing SNAP deduction rules and standard utility allowances.                               |
| `DemoModeGuard.tsx`                  | Wrapper that hides demo pages from non-demo traffic.                                                            |
| `DocumentIngestionPanel.tsx`         | Panel for triggering and monitoring document ingestion (OCR + extraction) for a batch of files.                 |
| `DocumentProofCard.tsx`              | Card showing a single document as proof for a specific eligibility factor.                                      |
| `DocumentsOnFileBanner.tsx`          | Banner alerting the eligibility worker that documents from a prior case are already on file for this household. |
| `DocumentUpload.tsx`                 | Legacy document upload component (use `documents/UniversalDocumentUpload.tsx` in new code).                     |
| `DocumentVerification.tsx`           | Document verification panel with AI field extraction and eligibility worker override controls.                  |
| `ErrorBoundary.tsx`                  | Top-level React error boundary that catches unhandled errors and shows a fallback screen.                       |
| `ExportButton.tsx`                   | Reusable export-to-CSV/XLSX button with download progress indicator.                                            |
| `FeatureNotYetActive.tsx`            | Placeholder component shown for features that are implemented but not yet enabled.                              |
| `FinancialOpportunityRadar.tsx`      | Radar chart showing which financial opportunity programs the household is eligible for.                         |
| `Footer.tsx`                         | Global application footer: legal links, version, and contact info.                                              |
| `Header.tsx`                         | Global application header: logo, jurisdiction switcher, notification bell, and profile menu.                    |
| `IncomeLimitsManager.tsx`            | Admin component for editing program income limit tables by household size and FPL percentage.                   |
| `IntakeCopilotProgressIndicator.tsx` | Step-completion indicator for the intake copilot workflow.                                                      |
| `JurisdictionSwitcher.tsx`           | Dropdown to switch the active jurisdiction context (for multi-jurisdiction admin and staff users).              |
| `LanguageSelector.tsx`               | Global language selector; sets the active locale for UI and form content.                                       |
| `LegalLayout.tsx`                    | Page layout wrapper for legal documents with consistent typography and section numbering.                       |
| `LocalOfficeInfo.tsx`                | Displays contact information and hours for the household's local benefit office.                                |
| `LowBandwidthToggle.tsx`             | Toggle that enables low-bandwidth mode: strips charts, images, and heavy components.                            |
| `MissingDocsBadge.tsx`               | Badge on case list rows indicating the count of outstanding document requests.                                  |
| `ModelTraining.tsx`                  | Component for triggering and monitoring a model retraining job (admin/platform).                                |
| `NondiscriminationNotice.tsx`        | FNS-required nondiscrimination notice displayed on all public application forms.                                |
| `NotificationBell.tsx`               | Header notification bell icon with unread count badge.                                                          |
| `OBBBAWorkRequirementCallout.tsx`    | Callout explaining the work-requirement changes from the One Big Beautiful Bill Act (HR1).                      |
| `OfflineIndicator.tsx`               | Banner shown when the portal detects it is operating in offline/PWA mode.                                       |
| `PageSkeleton.tsx`                   | Full-page skeleton loader displayed while primary page data is loading.                                         |
| `PhoneCallIndicator.tsx`             | Indicator shown when a call-center agent is actively on a call with the current case's household.               |
| `PolicyChatWidget.tsx`               | Embedded policy question chat widget (for eligibility workers).                                                 |
| `EligibilityCheckPanel.tsx`          | Applicant-facing eligibility check panel: runs quick eligibility checks before a full determination.            |
| `ProcessingStatus.tsx`               | Status display for a long-running backend process (e.g., document extraction, ex parte sweep).                  |
| `ProgramManualEbook.tsx`             | E-book viewer for the program policy manual with chapter navigation.                                            |
| `PropelBalanceWidget.tsx`            | EBT balance display widget using the Propel integration.                                                        |
| `PublicPortalNav.tsx`                | Navigation bar for the public-facing portal pages.                                                              |
| `PWAInstallPrompt.tsx`               | Progressive Web App install prompt banner shown on supported browsers.                                          |
| `QueryStateHandler.tsx`              | Generic handler component that renders loading, error, or content states for React Query results.               |
| `QuickRating.tsx`                    | Inline thumbs-up/down rating widget for collecting quick feedback on AI outputs.                                |
| `RejectedReturnCard.tsx`             | Card showing details of a rejected IRS e-file return and required corrective actions.                           |
| `RiskAnalysis.tsx`                   | Risk analysis panel: summarizes fraud, overpayment, and compliance risk signals for a case.                     |
| `RoleBadge.tsx`                      | Badge displaying the user's assigned role(s).                                                                   |
| `RoleSwitcher.tsx`                   | (Demo mode) Dropdown to switch the active role persona for demo walk-throughs.                                  |
| `SecureLoader.tsx`                   | Loader that gates content behind auth and AAL checks before rendering.                                          |
| `SkipLink.tsx`                       | WCAG-required skip-to-main-content link at the top of every page.                                               |
| `SupervisorReviewModal.tsx`          | Modal for submitting a case for supervisor review with a required notes field.                                  |
| `TenantLogo.tsx`                     | Renders the tenant's custom logo (falls back to the JAWN default).                                              |
| `ThemeToggle.tsx`                    | Light/dark mode toggle switch.                                                                                  |
| `TotalSupportCard.tsx`               | Card showing the household's total monthly support across all active benefit programs.                          |
| `TurnstileWidget.tsx`                | Cloudflare Turnstile CAPTCHA widget for public form submission.                                                 |
| `UnverifiedDeterminationBanner.tsx`  | Banner warning that the displayed determination has not yet passed Z3 formal verification.                      |
| `UnsavedUploadsGuard.tsx`            | Navigation guard that warns the user before leaving a page with unsaved document uploads.                       |
| `VitaSiteLocator.tsx`                | Map-based VITA site locator using CEJST data to surface nearby free tax prep sites.                             |
| `WorkflowProgressIndicator.tsx`      | Multi-step workflow progress indicator for gated eligibility workflows.                                         |

---

## `routes/`

React Router v6 route definitions, grouped by access tier.

| File                                                                               | What it does                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `publicRoutes.tsx`                                                                 | Routes accessible without authentication: public applications, screeners, legal, marketing, VITA landing.                                                                                         |
| `applicantRoutes.tsx`                                                              | Routes requiring at minimum `applicant` role: self-service portal, recertification, change reports.                                                                                               |
| `eligibilityRoutes.tsx`, `supervisorRoutes.tsx`, `qcRoutes.tsx`, etc.              | Role-based route files for staff roles: one file per role cluster (eligibility worker, supervisor, QC, analytics, call center, hearing officer, interpreter, navigator, partner, training, VITA). |
| `programAdminRoutes.tsx`, `platformAdminRoutes.tsx`, `jurisdictionAdminRoutes.tsx` | Admin-specific route files: program admin, platform admin, and jurisdiction admin routes respectively.                                                                                            |
| `programManualRedirects.ts`                                                        | Static redirect table mapping legacy `/codex/...` and `/manual-old/...` paths to current manual routes.                                                                                           |

---

## `config/`

Configuration files for jurisdiction behavior, page registration, and navigation layout.

| File / Directory                          | What it does                                                                                            |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `jurisdictionConfig.ts`                   | Maps jurisdiction codes to display names, enabled programs, and feature flags.                          |
| `navigationConfig.ts`                     | Defines the sidebar navigation structure: sections, items, icons, and minimum-role gates.               |
| `pageRegistry/registry.ts`                | Central page registry: the authoritative list of all pages with their route, role, title, and metadata. |
| `pageRegistry/adminPages.ts`              | Registry entries for admin pages.                                                                       |
| `pageRegistry/adminConfigPages.ts`        | Registry entries for admin configuration sub-pages.                                                     |
| `pageRegistry/adminOpsPages.ts`           | Registry entries for admin operations sub-pages.                                                        |
| `pageRegistry/adminPlatformPages.ts`      | Registry entries for platform-admin-only pages.                                                         |
| `pageRegistry/callCenterPages.ts`         | Registry entries for call center pages.                                                                 |
| `pageRegistry/developerPages.ts`          | Registry entries for developer portal pages.                                                            |
| `pageRegistry/interpreterAnalystPages.ts` | Registry entries for interpreter and analyst pages.                                                     |
| `pageRegistry/navigatorPages.ts`          | Registry entries for navigator pages.                                                                   |
| `pageRegistry/policyPages.ts`             | Registry entries for policy authoring pages.                                                            |
| `pageRegistry/publicApplyPages.ts`        | Registry entries for public application pages.                                                          |
| `pageRegistry/publicHelpPages.ts`         | Registry entries for public help and resource pages.                                                    |
| `pageRegistry/publicLegalPages.ts`        | Registry entries for public legal and transparency pages.                                               |
| `pageRegistry/publicPages.ts`             | Registry entries for all public-facing pages.                                                           |
| `pageRegistry/qcPages.ts`                 | Registry entries for QC reviewer pages.                                                                 |
| `pageRegistry/registries/index.ts`        | Merges all sub-registries into the single exported registry.                                            |
| `pageRegistry/sectionUtilsAdmin.ts`       | Utilities for building admin section nav entries from registry metadata.                                |
| `pageRegistry/sectionUtilsApplicant.ts`   | Utilities for building applicant section nav entries.                                                   |
| `pageRegistry/sectionUtilsCore.ts`        | Core utilities for nav section construction shared by all role utils.                                   |
| `pageRegistry/index.ts`                   | Barrel export for the page registry.                                                                    |

---

## `styles/`

Design tokens and styling configuration.

| File                       | What it does                                                                           |
| -------------------------- | -------------------------------------------------------------------------------------- |
| `brand-tokens.css`         | CSS custom properties (variables) for the JAWN brand: colors, spacing, and typography. |
| `darkThemeTokens.ts`       | TypeScript object mapping semantic token names to dark-mode color values.              |
| `tailwind.brand-tokens.ts` | Tailwind CSS extension: maps brand token names to utility class values for use in JSX. |

---

## `types/`

Portal-scoped TypeScript type declarations.

| File                    | What it does                                                          |
| ----------------------- | --------------------------------------------------------------------- |
| `callcenter.ts`         | Types for call center events, call records, and CTI integration data. |
| `eligibility-worker.ts` | Core types for eligibility worker sessions and case context.          |

---

## `utils/`

Utility functions used by portal components and pages.

| File                | What it does                                                                 |
| ------------------- | ---------------------------------------------------------------------------- |
| `agencyResolver.ts` | Resolves the display name, logo, and contact information for an agency code. |

---

## `tools/`

Data files supporting specialized portal tools.

| File                                        | What it does                                                                                         |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `snapIntelligence/data/stateDisplayData.ts` | State-level SNAP cost-share, error-rate, and participation data powering the SNAP Intelligence tool. |

---

## `public/`

Static assets served at the portal root (not bundled by Vite).

| File / Directory       | What it does                                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `manifest.webmanifest` | PWA manifest: app name, icons, theme color, and start URL for home-screen install.                                                         |
| `sw.js`                | Service worker: caches core assets for offline/low-bandwidth PWA operation.                                                                |
| `fsa-resources/`       | FSA (Field Services Associate) reference documents: best practices, navigator training, remote-support playbook, and site setup checklist. |
