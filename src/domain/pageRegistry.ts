// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The one list of screens: each page's key, menu group, menu label and the abilities that unlock it. The menu, the route guard and the page inventory all read this list.
 * @module domain/pageRegistry
 * @remarks
 * Data handled: none - page names and ability names only.
 * Access: pagesFor() runs for the signed-in user inside /api/auth/me. The server still checks the same abilities on every data route. The registry names these abilities: case:read:assigned, case:read:unit, case:read:all, case:read:transmitted, case:work:assigned, preapproval:read, case:clear, alert:own, alert:admin, letter:send, letter:edit, letter:approve, case:read:assigned, config:read, param:propose, hearing:manage, hearing:decide, language:manage, call:handle, transmit:create, dispute:respond, dispute:decide, sample:manage, finding:read:own, finding:read:team, doc:requirements:approve, audit:work:assigned, analytics:read:state, analytics:read:office, analytics:read:unit, ca:read, coaching:read:unit, coaching:read:state, user:admin, case:assign, audit:read, iee:read, iee:configure, second_look:work, second_look:read, second_look:run, second_look:configure, access:read, access:notices, breakglass:request, breakglass:approve, ops:read, ops:manage.
 */

/** Menu groups in display order. */
export const MENU_GROUPS = [
  "My work",
  "Send and respond",
  "Results",
  "Follow-up",
  "Reference",
  "Administration",
] as const;
export type MenuGroup = (typeof MENU_GROUPS)[number];

/** A page opens when the rule allows it: open to every signed-in user, or the user holds at least one listed ability. */
export type PageRule = { open: true } | { any: readonly string[] };

export type Page = {
  /** First segment of the page address, empty for Home. */
  key: string;
  /** Menu text, also the page name in the page inventory. */
  label: string;
  /** Menu group; absent for a page that is reached from another page and has no menu entry. */
  group?: MenuGroup;
  rule: PageRule;
  /** Runtime switch from the public configuration that must also be on. */
  flag?: "callCenter";
};

/** Any one of these lets a user read cases. */
export const CASE_READ = [
  "case:read:assigned",
  "case:read:unit",
  "case:read:all",
  "case:read:transmitted",
] as const;
const OPEN: PageRule = { open: true };
const any = (...a: readonly string[]): PageRule => ({ any: a });

/** Every page, in menu order within its group. */
export const PAGES: readonly Page[] = [
  { key: "", label: "Home", group: "My work", rule: OPEN },
  { key: "cases", label: "Cases", group: "My work", rule: any(...CASE_READ) },
  { key: "case", label: "Case", rule: any(...CASE_READ) },
  {
    key: "my-tasks",
    label: "My tasks",
    group: "My work",
    rule: any("case:work:assigned"),
  },
  {
    key: "pre-approval",
    label: "Extra checks before approval",
    group: "My work",
    rule: any("preapproval:read"),
  },
  {
    key: "review",
    label: "Clearance",
    group: "My work",
    rule: any("case:clear"),
  },
  {
    key: "board",
    label: "Case board",
    group: "My work",
    rule: any(...CASE_READ),
  },
  {
    key: "alerts",
    label: "Alerts",
    group: "My work",
    rule: any("alert:own", "alert:admin"),
  },
  {
    key: "notifications",
    label: "Notifications",
    group: "My work",
    rule: OPEN,
  },

  {
    key: "letters",
    label: "Letters",
    group: "Send and respond",
    rule: any("letter:send", "letter:edit", "letter:approve"),
  },
  {
    key: "manual",
    label: "Policy manual",
    group: "Reference",
    rule: any("case:read:assigned", "config:read", "param:propose"),
  },
  {
    key: "hearings",
    label: "Fair hearings",
    group: "Send and respond",
    rule: any("hearing:manage", "hearing:decide"),
  },
  {
    key: "language-access",
    label: "Language access",
    group: "Send and respond",
    rule: any(
      "language:manage",
      "letter:send",
      "letter:edit",
      "letter:approve",
      "call:handle",
    ),
  },
  {
    key: "calls",
    label: "Calls",
    group: "Send and respond",
    rule: any("call:handle"),
    flag: "callCenter",
  },
  {
    key: "transmittal",
    label: "Federal upload file",
    group: "Send and respond",
    rule: any("transmit:create"),
  },
  {
    key: "disputes",
    label: "Disputes and arbitration",
    group: "Send and respond",
    rule: any("dispute:respond", "dispute:decide"),
  },

  {
    key: "qa-reviews",
    label: "QA reviews",
    group: "Results",
    rule: any("sample:manage"),
  },
  {
    key: "qa-follow-up",
    label: "QA follow-up",
    group: "Results",
    rule: any("sample:manage", "finding:read:own", "finding:read:team"),
  },
  {
    key: "document-checks",
    label: "Document checks",
    group: "Results",
    rule: any("doc:requirements:approve"),
  },
  {
    key: "qa-audits",
    label: "Post-QA audits",
    group: "Results",
    rule: any("sample:manage", "audit:work:assigned"),
  },
  {
    key: "qa-flagged",
    label: "Flagged cases",
    group: "Results",
    rule: any("sample:manage"),
  },
  { key: "qc", label: "QC summary", group: "Results", rule: any(...CASE_READ) },
  {
    key: "timeliness",
    label: "Timeliness",
    group: "Results",
    rule: any(...CASE_READ),
  },
  {
    key: "payment-error-rate",
    label: "Payment error rate",
    group: "Results",
    rule: any("analytics:read:state"),
  },
  {
    key: "results",
    label: "Error results",
    group: "Results",
    rule: any(
      "analytics:read:state",
      "analytics:read:office",
      "analytics:read:unit",
    ),
  },

  {
    key: "corrective-actions",
    label: "Corrective actions",
    group: "Follow-up",
    rule: any("ca:read"),
  },
  {
    key: "my-findings",
    label: "Findings for my work",
    group: "Follow-up",
    rule: any("finding:read:own", "finding:read:team"),
  },
  { key: "training", label: "Training", group: "Reference", rule: OPEN },
  {
    key: "reports",
    label: "Reviewer reports",
    group: "Follow-up",
    rule: any("coaching:read:unit", "coaching:read:state"),
  },
  {
    key: "unit-workload",
    label: "Unit workload",
    group: "Follow-up",
    rule: any("coaching:read:unit"),
  },

  { key: "chat", label: "Policy chat", group: "Reference", rule: OPEN },
  { key: "rules", label: "Rules and sources", group: "Reference", rule: OPEN },
  {
    key: "how-it-works",
    label: "How it works",
    group: "Reference",
    rule: OPEN,
  },

  {
    key: "configuration",
    label: "State configuration",
    group: "Administration",
    rule: OPEN,
  },
  {
    key: "accounts",
    label: "Accounts",
    group: "Administration",
    rule: any("user:admin"),
  },
  {
    key: "staff",
    label: "Staff",
    group: "Administration",
    rule: any("case:assign", "user:admin", "audit:read"),
  },
  {
    key: "audit",
    label: "Audit log",
    group: "Administration",
    rule: any("audit:read"),
  },
  {
    key: "eligibility-system",
    label: "Eligibility system",
    group: "Administration",
    rule: any("iee:read", "iee:configure"),
  },
  {
    key: "second-look",
    label: "Extra check list",
    group: "Administration",
    rule: any(
      "second_look:work",
      "second_look:read",
      "second_look:run",
      "second_look:configure",
    ),
  },
  {
    key: "access",
    label: "Access settings",
    group: "Administration",
    rule: any("access:read"),
  },
  {
    key: "security-notices",
    label: "Security notices",
    group: "Administration",
    rule: any("access:notices"),
  },
  {
    key: "access-reviews",
    label: "Access reviews",
    group: "Administration",
    rule: any("access:notices"),
  },
  {
    key: "emergency",
    label: "Emergency access",
    group: "Administration",
    rule: any("breakglass:request", "breakglass:approve", "audit:read"),
  },
  {
    key: "ops",
    label: "System health",
    group: "Administration",
    rule: any("ops:read", "ops:manage"),
  },
  // Every user's own page: linked beside their name and Sign out, not under Administration.
  { key: "account", label: "My account", rule: OPEN },
];

/** What the browser needs to know about one page the user may open. */
export type PageView = { key: string; label: string; group?: MenuGroup };

/** The pages this user may open, in registry order. */
export function pagesFor(
  perms: Iterable<string>,
  flags: { callCenter: boolean },
): PageView[] {
  const held = new Set(perms);
  return PAGES.filter((p) => {
    if (p.flag && !flags[p.flag]) return false;
    return "open" in p.rule || p.rule.any.some((a) => held.has(a));
  }).map((p) => ({
    key: p.key,
    label: p.label,
    ...(p.group ? { group: p.group } : {}),
  }));
}
