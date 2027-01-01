// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file The one list of screens: each page's key, menu section, tab label and the abilities that unlock it. The menu, the route guard and the page inventory all read this list.
 * @module domain/page_registry
 * @remarks
 * Data handled: none - page names and ability names only.
 * Access: pagesFor() runs for the signed-in user inside /api/auth/me. The server still checks the same abilities on every data route. The registry names these abilities: case:read:assigned, case:read:unit, case:read:state, case:read:all, case:read:transmitted, case:work:assigned, preapproval:read, case:clear, alert:own, alert:admin, letter:send, letter:edit, letter:approve, case:read:assigned, config:read, param:propose, hearing:manage, hearing:decide, language:manage, call:handle, transmit:create, dispute:respond, dispute:decide, sample:manage, finding:read:own, finding:read:team, doc:requirements:approve, audit:work:assigned, analytics:read:state, analytics:read:office, analytics:read:unit, ca:read, coaching:read:unit, coaching:read:state, user:admin, case:assign, audit:read, iee:read, iee:configure, second_look:work, second_look:read, second_look:run, second_look:configure, ai_governance:read, ai_governance:manage, ai_governance:review, ai_governance:decide, ai_governance:feedback, access:read, assurance:read, access:notices, breakglass:request, breakglass:approve, ops:read, ops:manage.
 * Mailroom access requires mailroom:work or mailroom:configure.
 */
import { MANUAL_READ } from "../policy/permission_sets.js";

/** Menu sections in display order. Each one is a single link in the side menu; the pages in it are its tabs. "Messages" is linked from the top bar. */
export const MENU_GROUPS = [
  "Home",
  "Cases",
  "Quality checks",
  "Results",
  "Policy",
  "Settings",
  "Messages",
] as const;
export type MenuGroup = (typeof MENU_GROUPS)[number];

/** A page opens when the rule allows it: open to every signed-in user, or the user holds at least one listed ability. */
export type PageRule = { open: true } | { any: readonly string[] };

export interface Page {
  /** First segment of the page address, empty for Home. */
  key: string;
  /** Menu text, also the page name in the page inventory. */
  label: string;
  /** Menu section; absent for a page that is reached from another page and has no menu entry. */
  group?: MenuGroup;
  rule: PageRule;
  /** Runtime switch from the public configuration that must also be on. */
  flag?: "callCenter";
}

/** Any one of these lets a user read cases. */
export const CASE_READ = [
  "case:read:assigned",
  "case:read:unit",
  "case:read:state",
  "case:read:all",
  "case:read:transmitted",
] as const;
const OPEN: PageRule = { open: true };
const any = (...a: readonly string[]): PageRule => ({ any: a });

/** Every page, in navigation order within its group. */
export const PAGES: readonly Page[] = [
  { key: "", label: "Home", group: "Home", rule: OPEN },

  { key: "cases", label: "Cases", group: "Cases", rule: any(...CASE_READ) },
  {
    key: "my-tasks",
    label: "My tasks",
    group: "Cases",
    rule: any("case:work:assigned"),
  },
  {
    key: "board",
    label: "Case board",
    group: "Cases",
    rule: any(...CASE_READ),
  },
  {
    key: "letters",
    label: "Letters",
    group: "Cases",
    rule: any("letter:send", "letter:edit", "letter:approve"),
  },
  {
    key: "hearings",
    label: "Fair hearings",
    group: "Cases",
    rule: any("hearing:manage", "hearing:decide"),
  },
  {
    key: "language-access",
    label: "Language access",
    group: "Cases",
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
    group: "Cases",
    rule: any("call:handle"),
    flag: "callCenter",
  },
  {
    key: "mailroom",
    label: "Benefits mailroom",
    group: "Cases",
    rule: any("mailroom:work", "mailroom:configure"),
  },
  {
    key: "disputes",
    label: "Disputes and arbitration",
    group: "Cases",
    rule: any("dispute:respond", "dispute:decide"),
  },
  { key: "case", label: "Case", rule: any(...CASE_READ) },

  {
    key: "pre-approval",
    label: "Extra checks before approval",
    group: "Quality checks",
    rule: any("preapproval:read"),
  },
  {
    key: "review",
    label: "Supervisory review",
    group: "Quality checks",
    rule: any("case:clear"),
  },
  {
    key: "qa-reviews",
    label: "QA reviews",
    group: "Quality checks",
    rule: any("sample:manage"),
  },
  {
    key: "qa-follow-up",
    label: "QA follow-up",
    group: "Quality checks",
    rule: any("sample:manage", "finding:read:own", "finding:read:team"),
  },
  {
    key: "document-checks",
    label: "Document checks",
    group: "Quality checks",
    rule: any("doc:requirements:approve"),
  },
  {
    key: "qa-audits",
    label: "Post-QA audits",
    group: "Quality checks",
    rule: any("sample:manage", "audit:work:assigned"),
  },
  {
    key: "assurance",
    label: "Independent assurance",
    group: "Quality checks",
    rule: any("assurance:read"),
  },
  {
    key: "qa-flagged",
    label: "Flagged cases",
    group: "Quality checks",
    rule: any("sample:manage"),
  },
  {
    key: "second-look",
    label: "Recheck flagged cases",
    group: "Quality checks",
    rule: any(
      "second_look:work",
      "second_look:read",
      "second_look:run",
      "second_look:configure",
    ),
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
    key: "qc",
    label: "QC summary",
    group: "Results",
    rule: any(...CASE_READ),
  },
  {
    key: "timeliness",
    label: "Timeliness",
    group: "Results",
    rule: any(...CASE_READ),
  },
  {
    key: "transmittal",
    label: "Federal upload file",
    group: "Results",
    rule: any("transmit:create"),
  },
  {
    key: "corrective-actions",
    label: "Corrective actions",
    group: "Results",
    rule: any("ca:read"),
  },
  {
    key: "my-findings",
    label: "Findings for my work",
    group: "Results",
    rule: any("finding:read:own", "finding:read:team"),
  },
  {
    key: "reports",
    label: "Reviewer reports",
    group: "Results",
    rule: any("coaching:read:unit", "coaching:read:state"),
  },
  {
    key: "unit-workload",
    label: "Unit workload",
    group: "Results",
    rule: any("coaching:read:unit"),
  },

  {
    key: "manual",
    label: "Living policy manual",
    group: "Policy",
    rule: any(...MANUAL_READ),
  },
  {
    key: "training",
    label: "Training",
    group: "Policy",
    rule: OPEN,
  },
  {
    key: "rules",
    label: "Rules and sources",
    group: "Policy",
    rule: OPEN,
  },
  {
    key: "how-it-works",
    label: "How it works",
    group: "Policy",
    rule: OPEN,
  },

  {
    key: "configuration",
    label: "Jurisdiction configuration",
    group: "Settings",
    rule: OPEN,
  },
  {
    key: "accounts",
    label: "Accounts",
    group: "Settings",
    rule: any("user:admin"),
  },
  {
    key: "staff",
    label: "Staff",
    group: "Settings",
    rule: any("case:assign", "user:admin", "audit:read"),
  },
  {
    key: "audit",
    label: "Audit log",
    group: "Settings",
    rule: any("audit:read"),
  },
  {
    key: "eligibility-system",
    label: "Eligibility system",
    group: "Settings",
    rule: any("iee:read", "iee:configure"),
  },
  {
    key: "ai-governance",
    label: "AI governance",
    group: "Settings",
    rule: any(
      "ai_governance:read",
      "ai_governance:manage",
      "ai_governance:review",
      "ai_governance:decide",
      "ai_governance:feedback",
    ),
  },
  {
    key: "access",
    label: "Access settings",
    group: "Settings",
    rule: any("access:read"),
  },
  {
    key: "security-notices",
    label: "Security notices",
    group: "Settings",
    rule: any("access:notices"),
  },
  {
    key: "access-reviews",
    label: "Access reviews",
    group: "Settings",
    rule: any("access:notices"),
  },
  {
    key: "emergency",
    label: "Emergency access",
    group: "Settings",
    rule: any("breakglass:request", "breakglass:approve", "audit:read"),
  },
  {
    key: "ops",
    label: "System health",
    group: "Settings",
    rule: any("ops:read", "ops:manage"),
  },

  {
    key: "notifications",
    label: "Notifications",
    group: "Messages",
    rule: OPEN,
  },
  {
    key: "alerts",
    label: "Alerts",
    group: "Messages",
    rule: any("alert:own", "alert:admin"),
  },

  // Every user's own page: linked beside their name and Sign out, not under Administration.
  { key: "account", label: "My account", rule: OPEN },
];

/** What the browser needs to know about one page the user may open. */
export interface PageView {
  key: string;
  label: string;
  group?: MenuGroup;
}

/** The pages this user may open, in registry order. */
export function pagesFor(
  perms: Iterable<string>,
  flags: { callCenter: boolean },
): PageView[] {
  const held = new Set(perms);
  return PAGES.filter((p) => {
    if (p.flag === "callCenter" && !flags.callCenter) return false;
    return "open" in p.rule || p.rule.any.some((a) => held.has(a));
  }).map((p) => ({
    key: p.key,
    label: p.label,
    ...(p.group ? { group: p.group } : {}),
  }));
}
