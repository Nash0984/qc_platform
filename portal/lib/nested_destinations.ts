// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Search labels and deep links for capability sections inside workspace pages.
 * @module lib/nested_destinations
 * @remarks
 * Data handled: page labels, tab names and access-permission names only.
 * Access: this list filters discovery with the same server-provided page list and permission set used by the screen; the screen and API remain authoritative.
 */
export interface NestedDestination {
  key: string;
  page: string;
  label: string;
  terms?: string;
  tab?: string;
  section?: string;
  any?: readonly string[];
  caseTab?: string;
  availability?: string;
}

export const NESTED_DESTINATIONS: readonly NestedDestination[] = [
  { key: "rules-list", page: "rules", tab: "rules", label: "Current rules" },
  {
    key: "rule-coverage",
    page: "rules",
    tab: "coverage",
    label: "Coverage and gaps",
    terms: "rule coverage jurisdiction",
  },
  {
    key: "source-inventory",
    page: "rules",
    tab: "coverage",
    section: "sources",
    label: "Staff source inventory",
    terms: "sources inventory documents data code assets",
    any: ["config:read"],
  },
  {
    key: "policy-documents",
    page: "rules",
    tab: "documents",
    label: "Policy documents",
    terms: "notices memos applicability review",
    any: ["config:read", "param:propose"],
  },
  {
    key: "rule-evaluator",
    page: "rules",
    tab: "try",
    label: "Try a rule calculation",
  },
  {
    key: "rule-changes",
    page: "rules",
    tab: "changes",
    label: "Proposed rule changes",
    terms: "rule change review decide",
    any: ["config:read", "param:propose"],
  },
  { key: "rule-elements", page: "rules", tab: "el", label: "Error elements" },
  {
    key: "rule-natures",
    page: "rules",
    tab: "na",
    label: "Nature of error codes",
  },
  {
    key: "rule-causes",
    page: "rules",
    tab: "ca",
    label: "Cause of error codes",
  },
  {
    key: "alert-inbox",
    page: "alerts",
    tab: "inbox",
    label: "My alerts",
    any: ["alert:own"],
  },
  {
    key: "alert-preferences",
    page: "alerts",
    tab: "prefs",
    label: "Alert delivery preferences",
    any: ["alert:own"],
  },
  {
    key: "alert-rules",
    page: "alerts",
    tab: "rules",
    label: "Alert rules",
    any: ["alert:admin"],
  },
  {
    key: "document-check-measure",
    page: "document-checks",
    tab: "measure",
    label: "Measure document checks",
  },
  {
    key: "document-check-income",
    page: "document-checks",
    tab: "income",
    label: "Income verification settings",
  },
  {
    key: "document-check-restricted",
    page: "document-checks",
    tab: "restricted",
    label: "IRS and Social Security income checks",
  },
  {
    key: "document-check-wage",
    page: "document-checks",
    tab: "wage",
    label: "Wage data",
    any: ["wage:load"],
  },
  {
    key: "hearing-cases",
    page: "hearings",
    tab: "hearings",
    label: "Hearings",
  },
  {
    key: "hearing-notices",
    page: "hearings",
    tab: "notices",
    label: "Hearing notices",
  },
  {
    key: "hearing-deadlines",
    page: "hearings",
    tab: "settings",
    label: "Hearing deadlines",
  },
  {
    key: "language-settings",
    page: "language-access",
    tab: "languages",
    label: "Languages and required wording",
  },
  {
    key: "plain-language",
    page: "language-access",
    tab: "reading",
    label: "Plain-language review",
  },
  {
    key: "interpreter-requests",
    page: "language-access",
    tab: "interpreters",
    label: "Interpreter requests",
  },
  {
    key: "language-report",
    page: "language-access",
    tab: "report",
    label: "Language access report",
  },
  {
    key: "letter-preparation",
    page: "letters",
    tab: "send",
    label: "Prepare letters",
  },
  {
    key: "mailed-letters",
    page: "letters",
    tab: "mailed",
    label: "Mailed letters",
    any: ["letter:send"],
  },
  {
    key: "letter-templates",
    page: "letters",
    tab: "templates",
    label: "Letter templates",
  },
  {
    key: "contact-permission",
    page: "letters",
    tab: "consent",
    label: "Contact permission",
    any: ["notify:manage"],
  },
  {
    key: "manual-reading",
    page: "manual",
    tab: "read",
    label: "Read and ask about policy",
  },
  {
    key: "manual-flags",
    page: "manual",
    tab: "flags",
    label: "Policy manual flags and changes",
  },
  {
    key: "manual-setup",
    page: "manual",
    tab: "setup",
    label: "Set up policy manual editions",
    any: ["param:propose"],
  },
  {
    key: "operations-status",
    page: "ops",
    tab: "status",
    label: "System status",
  },
  {
    key: "operations-targets",
    page: "ops",
    tab: "targets",
    label: "System health targets",
  },
  {
    key: "operations-incidents",
    page: "ops",
    tab: "incidents",
    label: "System incidents",
  },
  {
    key: "operations-evidence",
    page: "ops",
    tab: "evidence",
    label: "Record a system check",
    any: ["ops:manage"],
  },
  {
    key: "operations-releases",
    page: "ops",
    tab: "releases",
    label: "System releases",
  },
  {
    key: "operations-scan",
    page: "ops",
    tab: "scan",
    label: "Check stored records for identifiers",
    any: ["ops:manage"],
  },
  {
    key: "payment-rate-results",
    page: "payment-error-rate",
    tab: "results",
    label: "Agency payment error results",
  },
  {
    key: "payment-rate-agreement",
    page: "payment-error-rate",
    tab: "agreement",
    label: "Agency and Regional Office agreement",
  },
  {
    key: "qa-audits",
    page: "qa-audits",
    tab: "audits",
    label: "Post-QA audits",
  },
  {
    key: "qa-audit-sample",
    page: "qa-audits",
    tab: "shares",
    label: "How many cases to audit",
  },
  {
    key: "qa-reviewer-feedback",
    page: "qa-audits",
    tab: "feedback",
    label: "QA reviewer feedback",
  },
  {
    key: "qa-corrections",
    page: "qa-follow-up",
    tab: "errors",
    label: "QA errors and corrections",
  },
  {
    key: "qa-causes",
    page: "qa-follow-up",
    tab: "causes",
    label: "QA error causes",
    any: ["sample:manage"],
  },
  {
    key: "qa-error-rates",
    page: "qa-follow-up",
    tab: "rates",
    label: "QA error rates",
    any: ["sample:manage"],
    availability: "QA errors exist or the error check is unavailable",
  },
  {
    key: "qa-corrections-due",
    page: "qa-follow-up",
    tab: "who",
    label: "QA corrections due",
    any: ["sample:manage"],
    availability: "QA errors exist or the error check is unavailable",
  },
  {
    key: "reviewer-activity",
    page: "reports",
    tab: "activity",
    label: "Reviewer activity report",
  },
  {
    key: "monthly-review-report",
    page: "reports",
    tab: "monthly",
    label: "Monthly review report",
  },
  {
    key: "coaching-errors-report",
    page: "reports",
    tab: "errors",
    label: "Error types for coaching",
    any: ["coaching:errors:unit"],
  },
  {
    key: "staff-workload",
    page: "staff",
    tab: "work",
    label: "Staff workload and grades",
    any: ["case:assign", "case:read:state", "user:admin"],
  },
  {
    key: "staff-access-list",
    page: "staff",
    tab: "access",
    label: "Who has system access",
    any: ["audit:read", "user:admin"],
  },
  {
    key: "training-mine",
    page: "training",
    tab: "mine",
    label: "My training",
  },
  {
    key: "training-library",
    page: "training",
    tab: "library",
    label: "Training lesson library",
  },
  {
    key: "training-badges",
    page: "training",
    tab: "badges",
    label: "My training badges",
  },
  {
    key: "training-team",
    page: "training",
    tab: "team",
    label: "My team training progress",
    any: ["training:manage", "training:progress:team"],
  },
  {
    key: "training-trends",
    page: "training",
    tab: "trends",
    label: "Training and error trends",
    any: ["training:manage"],
  },
  {
    key: "training-patterns",
    page: "training",
    tab: "patterns",
    label: "Error patterns and training",
    any: ["ca:read"],
  },
  {
    key: "training-authoring",
    page: "training",
    tab: "create",
    label: "Add or verify training lessons",
    any: ["training:author", "training:verify"],
  },
  {
    key: "second-look-work",
    page: "second-look",
    tab: "work",
    label: "Extra check work list",
    any: ["second_look:work", "second_look:read", "second_look:run"],
  },
  {
    key: "second-look-settings",
    page: "second-look",
    tab: "settings",
    label: "Extra check settings and evidence",
    any: ["second_look:configure", "second_look:read"],
  },
  {
    key: "second-look-training",
    page: "second-look",
    tab: "training",
    label: "Extra check model training",
    any: ["second_look:train", "second_look:configure"],
  },
  {
    key: "second-look-monitoring",
    page: "second-look",
    tab: "monitoring",
    label: "Extra check model monitoring",
    any: ["second_look:configure", "second_look:read"],
  },
  {
    key: "assurance-configuration",
    page: "assurance",
    tab: "configuration",
    label: "Assurance configuration",
  },
  {
    key: "assurance-rules",
    page: "assurance",
    tab: "rules",
    label: "Assurance rule editions",
  },
  {
    key: "assurance-tests",
    page: "assurance",
    tab: "tests",
    label: "Assurance tests and scans",
  },
  {
    key: "assurance-changes",
    page: "assurance",
    tab: "changes",
    label: "Assurance change history",
  },
  {
    key: "eligibility-renewal-review",
    page: "eligibility-system",
    section: "renewal-review",
    label: "Medicaid and separate CHIP renewal review",
    terms: "eligibility renewal Medicaid CHIP redetermination",
    any: ["iee:read"],
  },
  {
    key: "case-overview",
    page: "case",
    caseTab: "overview",
    label: "Case overview",
  },
  {
    key: "case-field",
    page: "case",
    caseTab: "field",
    label: "Case field investigation",
  },
  {
    key: "case-computation",
    page: "case",
    caseTab: "comp",
    label: "Case benefit computation",
    terms: "FNS-245 income benefits calculation",
  },
  {
    key: "case-findings",
    page: "case",
    caseTab: "findings",
    label: "Case findings and household schedule",
  },
  {
    key: "case-narrative",
    page: "case",
    caseTab: "narr",
    label: "Case narrative",
  },
  {
    key: "case-documents",
    page: "case",
    caseTab: "docs",
    label: "Case documents and income",
  },
  {
    key: "case-record",
    page: "case",
    caseTab: "record",
    label: "Case record preview",
  },
];

export function filterNestedDestinations(
  pages: readonly { key: string }[],
  permissions: readonly string[],
): NestedDestination[] {
  const pageKeys = new Set(pages.map((page) => page.key));
  const permissionSet = new Set(permissions);
  return NESTED_DESTINATIONS.filter(
    (entry) =>
      pageKeys.has(entry.page) &&
      (!entry.any ||
        entry.any.some((permission) => permissionSet.has(permission))),
  );
}
