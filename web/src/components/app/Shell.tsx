// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Page frame: side navigation grouped by task, environment notice, header, footer, and the badge counts for open, late, review and unread items.
 * @module components/app/Shell
 * @remarks
 * Data handled: Shows the signed-in user's name and roles. Counts come from the case list; no case details are shown here.
 * Access: Each navigation entry appears only when has()/hasAny() allows it (for example case:clear, transmit:create, user:admin, audit:read, ops:read). The server enforces the same permissions.
 */
import { toast } from "sonner";
import { useEffect, useState, type ReactNode } from "react";
import {
  S,
  has,
  hasAny,
  api,
  isOpen,
  isLate,
  marks,
  roleName,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import { loadNotes, unreadCount } from "@/pages/Notifications";
import { JumpTo } from "@/components/app/JumpTo";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Menu,
  LayoutGrid,
  ClipboardCheck,
  Users,
  Send,
  BarChart3,
  ListChecks,
  UserCog,
  ScrollText,
  BookOpen,
  Settings,
  Gauge,
  Gavel,
  Clock,
  Home,
  Bell,
  GraduationCap,
  Library,
  KeyRound,
  ShieldAlert,
  AlarmClock,
  Columns3,
  Upload,
  Phone,
  Percent,
  Languages,
  CircleHelp,
  User,
  Activity,
  Database,
} from "lucide-react";

type Item = {
  to: string;
  label: string;
  icon: ReactNode;
  show: boolean;
  badge?: number;
};
export const canCases = () =>
  hasAny(
    "case:read:assigned",
    "case:read:unit",
    "case:read:all",
    "case:read:transmitted",
  );

export function navGroups(
  counts: Record<string, number>,
): { group: string; items: Item[] }[] {
  const i = (c: ReactNode) => c;
  return [
    {
      group: "My work",
      items: [
        { to: "/", label: "Home", icon: i(<Home size={16} />), show: true },
        {
          to: "/cases",
          label: "Cases",
          icon: i(<LayoutGrid size={16} />),
          show: canCases(),
          badge: counts.open,
        },
        {
          to: "/my-tasks",
          label: "My tasks",
          icon: i(<ListChecks size={16} />),
          show: has("case:work:assigned"),
        },
        {
          to: "/pre-approval",
          label: "Extra checks before approval",
          icon: i(<ClipboardCheck size={16} />),
          show: has("preapproval:read"),
        },
        {
          to: "/review",
          label: "Second-party review",
          icon: i(<ClipboardCheck size={16} />),
          show: has("case:clear"),
          badge: counts.review,
        },
        {
          to: "/board",
          label: "Case board",
          icon: i(<Columns3 size={16} />),
          show: canCases(),
        },
        {
          to: "/alerts",
          label: "Alerts",
          icon: i(<AlarmClock size={16} />),
          show: hasAny("alert:own", "alert:admin"),
        },
        {
          to: "/notifications",
          label: "Notifications",
          icon: i(<Bell size={16} />),
          show: true,
          badge: counts.unread,
        },
      ],
    },
    {
      group: "Send and respond",
      items: [
        {
          to: "/letters",
          label: "Letters",
          icon: i(<Send size={16} />),
          show: hasAny("letter:send", "letter:edit", "letter:approve"),
        },
        {
          to: "/manual",
          label: "Policy manual",
          icon: i(<BookOpen size={16} />),
          show: hasAny("case:read:assigned", "config:read", "param:propose"),
        },
        {
          to: "/hearings",
          label: "Fair hearings",
          icon: i(<Gavel size={16} />),
          show: hasAny("hearing:manage", "hearing:decide"),
        },
        {
          to: "/language-access",
          label: "Language access",
          icon: i(<Languages size={16} />),
          show: hasAny(
            "language:manage",
            "letter:send",
            "letter:edit",
            "letter:approve",
            "call:handle",
          ),
        },
        {
          to: "/calls",
          label: "Calls",
          icon: i(<Phone size={16} />),
          show: has("call:handle") && !!(S.pub as any)?.callCenterEnabled,
        },
        {
          to: "/transmittal",
          label: "Send to Federal office",
          icon: i(<Upload size={16} />),
          show: has("transmit:create"),
        },
        {
          to: "/disputes",
          label: "Disputes and arbitration",
          icon: i(<Gavel size={16} />),
          show: hasAny("dispute:respond", "dispute:decide"),
        },
      ],
    },
    {
      group: "Results",
      items: [
        {
          to: "/qa-reviews",
          label: "QA reviews",
          icon: i(<ClipboardCheck size={16} />),
          show: has("sample:manage"),
        },
        {
          to: "/qa-follow-up",
          label: "QA follow-up",
          icon: i(<ListChecks size={16} />),
          show: hasAny(
            "sample:manage",
            "finding:read:own",
            "finding:read:team",
          ),
        },
        {
          to: "/document-checks",
          label: "Document checks",
          icon: i(<ClipboardCheck size={16} />),
          show: has("doc:requirements:approve"),
        },
        {
          to: "/qa-audits",
          label: "Post-QA audits",
          icon: i(<ClipboardCheck size={16} />),
          show: hasAny("sample:manage", "audit:work:assigned"),
        },
        {
          to: "/qa-flagged",
          label: "Flagged cases",
          icon: i(<ShieldAlert size={16} />),
          show: has("sample:manage"),
        },
        {
          to: "/qc",
          label: "QC summary",
          icon: i(<Gauge size={16} />),
          show: canCases(),
        },
        {
          to: "/timeliness",
          label: "Timeliness",
          icon: i(<Clock size={16} />),
          show: canCases(),
          badge: counts.late,
        },
        {
          to: "/payment-error-rate",
          label: "Payment error rate",
          icon: i(<Percent size={16} />),
          show: has("analytics:read:state"),
        },
        {
          to: "/results",
          label: "Results",
          icon: i(<BarChart3 size={16} />),
          show: hasAny(
            "analytics:read:state",
            "analytics:read:office",
            "analytics:read:unit",
          ),
        },
      ],
    },
    {
      group: "Follow-up",
      items: [
        {
          to: "/corrective-actions",
          label: "Corrective actions",
          icon: i(<ListChecks size={16} />),
          show: has("ca:read"),
        },
        {
          to: "/my-findings",
          label: "Findings for my work",
          icon: i(<ListChecks size={16} />),
          show: hasAny("finding:read:own", "finding:read:team"),
        },
        {
          to: "/training",
          label: "Training",
          icon: i(<GraduationCap size={16} />),
          show: true,
        },
        {
          to: "/reports",
          label: "Reviewer reports",
          icon: i(<BarChart3 size={16} />),
          show: hasAny("coaching:read:unit", "coaching:read:state"),
        },
        {
          to: "/unit-workload",
          label: "Unit workload",
          icon: i(<Users size={16} />),
          show: has("coaching:read:unit"),
        },
      ],
    },
    {
      group: "Reference",
      items: [
        {
          to: "/chat",
          label: "Policy chat",
          icon: i(<BookOpen size={16} />),
          show: true,
        },
        {
          to: "/rules",
          label: "Rules and sources",
          icon: i(<Library size={16} />),
          show: true,
        },
        {
          to: "/how-it-works",
          label: "How it works",
          icon: i(<CircleHelp size={16} />),
          show: true,
        },
      ],
    },
    {
      group: "Administration",
      items: [
        {
          to: "/configuration",
          label: "State configuration",
          icon: i(<Settings size={16} />),
          show: true,
        },
        {
          to: "/accounts",
          label: "Accounts",
          icon: i(<UserCog size={16} />),
          show: has("user:admin"),
        },
        {
          to: "/staff",
          label: "Staff",
          icon: i(<Users size={16} />),
          show: hasAny("case:assign", "user:admin", "audit:read"),
        },
        {
          to: "/audit",
          label: "Audit log",
          icon: i(<ScrollText size={16} />),
          show: has("audit:read"),
        },
        {
          to: "/eligibility-system",
          label: "Eligibility system",
          icon: i(<Database size={16} />),
          show: hasAny("iee:read", "iee:configure"),
        },
        {
          to: "/second-look",
          label: "Extra check list",
          icon: i(<Gauge size={16} />),
          show: hasAny(
            "second_look:work",
            "second_look:read",
            "second_look:run",
            "second_look:configure",
          ),
        },
        {
          to: "/access",
          label: "Access settings",
          icon: i(<KeyRound size={16} />),
          show: has("access:read"),
        },
        {
          to: "/emergency",
          label: "Emergency access",
          icon: i(<ShieldAlert size={16} />),
          show: hasAny(
            "breakglass:request",
            "breakglass:approve",
            "audit:read",
          ),
        },
        {
          to: "/ops",
          label: "System health",
          icon: i(<Activity size={16} />),
          show: hasAny("ops:read", "ops:manage"),
        },
        {
          to: "/account",
          label: "My account",
          icon: i(<User size={16} />),
          show: true,
        },
      ],
    },
  ];
}

export function Shell({
  route,
  go,
  children,
}: {
  route: string;
  go: (to: string) => void;
  children: ReactNode;
}) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [tick, setTick] = useState(0);
  const [menu, setMenu] = useState(false);
  const [jump, setJump] = useState(false);
  useEffect(() => {
    const f = () => setTick((t) => t + 1);
    window.addEventListener("qc:notes", f);
    return () => window.removeEventListener("qc:notes", f);
  }, []);
  useEffect(() => {
    let live = true;
    (async () => {
      if (!canCases()) return;
      const unread = unreadCount(await loadNotes().catch(() => []));
      const cases: any[] = await api("GET", "/api/cases").catch(() => []);
      const open = cases.filter(isOpen);
      if (live)
        setCounts({
          unread,
          open: open.length,
          review: cases.filter((c) => c.stage === marks().clearance).length,
          late: open.filter(isLate).length,
        });
    })();
    return () => {
      live = false;
    };
  }, [route, tick]);
  useEffect(() => {
    setMenu(false);
  }, [route]);
  const active = (to: string) =>
    to === "/" ? route === "/" : route === to || route.startsWith(to + "/");
  const navBody = (
    <div className="flex-1 overflow-y-auto px-2 pb-4">
      {navGroups(counts).map((g) => {
        const items = g.items.filter((x) => x.show);
        if (!items.length) return null;
        return (
          <div key={g.group} className="margin-top-2">
            <p
              className="font-sans-xs text-base-dark text-uppercase text-bold margin-0 padding-x-2 padding-y-1"
              style={{ letterSpacing: ".1em" }}
            >
              {g.group}
            </p>
            <ul className="usa-sidenav [&_a]:!py-2">
              {items.map((x) => (
                <li key={x.to} className={cn("usa-sidenav__item")}>
                  <a
                    href={"#" + x.to}
                    onClick={(e) => {
                      e.preventDefault();
                      go(x.to);
                    }}
                    className={cn(active(x.to) && "usa-current")}
                    aria-current={active(x.to) ? "page" : undefined}
                  >
                    <span className="display-flex flex-align-center">
                      <span className="flex-1">{x.label}</span>
                      {!!x.badge && (
                        <span className="usa-tag margin-left-1">{x.badge}</span>
                      )}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
  const navFoot = (
    <div className="border-t p-3 text-sm">
      <div className="font-medium">{S.me?.user?.name}</div>
      <div>{S.me?.user?.roles?.map(roleName).join(", ")}</div>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={async () => {
            try {
              await api("POST", "/api/auth/logout", {});
              location.hash = "";
              location.reload();
            } catch (e) {
              toast.error((e as Error).message);
            }
          }}
          className="usa-button usa-button--outline margin-top-1"
        >
          Sign out
        </button>
      </div>
    </div>
  );
  return (
    <div className="flex min-h-screen">
      <a
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-background focus:px-3 focus:py-2 focus:text-foreground focus:ring-2 focus:ring-ring"
      >
        Skip to main content
      </a>
      <nav
        aria-label="Main"
        className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r bg-background text-foreground md:flex"
      >
        <div className="flex items-center gap-2 border-b px-4 py-4">
          <span className="text-sm font-bold">{S.pub?.brand?.product}</span>
        </div>
        <button
          type="button"
          onClick={() => setJump(true)}
          className="usa-button usa-button--outline margin-x-2 margin-y-1 flex w-auto items-center justify-between whitespace-nowrap"
          aria-keyshortcuts="Control+K Meta+K"
        >
          <span>Search</span>
          <kbd className="font-sans text-xs">Ctrl K</kbd>
        </button>
        {navBody}
        {navFoot}
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <aside
          aria-label="Environment notice"
          className="flex flex-wrap items-center justify-between gap-2 border-b bg-warn-soft px-4 py-1.5 text-sm text-warn"
        >
          <span>
            {S.pub?.environment === "production" ? (
              <>
                <b>Production.</b> Live cases.
              </>
            ) : (
              <>
                <b>
                  {S.pub?.environment === "training"
                    ? "Training environment."
                    : "Test environment."}
                </b>{" "}
                Synthetic cases only.
                <span className="hidden md:inline">
                  {" "}
                  Nothing here is a real case or is sent to FNA. Benefit tables
                  use the FY2027 USDA figures; the error tolerance is still
                  unverified.
                </span>
              </>
            )}
          </span>
          <span className="hidden md:inline">{S.pub?.brand?.agency}</span>
        </aside>
        <header className="flex items-center gap-2 border-b bg-background px-2 py-1 text-foreground md:hidden">
          <button
            type="button"
            onClick={() => setMenu(true)}
            aria-expanded={menu}
            aria-haspopup="dialog"
            aria-label="Open menu"
            className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded px-2 hover:bg-muted"
          >
            <Menu size={20} />
            <span className="text-sm font-bold">Menu</span>
          </button>
          <span className="truncate text-sm font-semibold">
            {S.pub?.brand?.product}
          </span>
        </header>
        <Sheet open={menu} onOpenChange={setMenu}>
          <SheetContent
            side="left"
            className="flex w-72 flex-col border-0 bg-background p-0 text-foreground"
          >
            <SheetTitle className="px-4 pt-4 text-sm font-bold text-foreground">
              Menu
            </SheetTitle>
            <SheetDescription className="sr-only">
              Pages you can open
            </SheetDescription>
            <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col">
              {navBody}
            </nav>
            {navFoot}
          </SheetContent>
        </Sheet>
        <JumpTo go={go} open={jump} onOpenChange={setJump} />
        <main
          id="main"
          tabIndex={-1}
          className="outline-none mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8"
        >
          {children}
        </main>
        <footer
          aria-label="Site identifier"
          className="border-t bg-rail px-4 py-4 text-sm text-rail-fg md:px-8"
        >
          <div className="mx-auto max-w-6xl">
            <p className="font-bold">{S.pub?.brand?.agency}</p>
            {S.pub?.environment === "production" ? (
              <>
                {S.pub?.brand?.legalFooter && <p>{S.pub.brand.legalFooter}</p>}
                {S.pub?.brand?.webAddress && (
                  <p>
                    <a className="underline" href={S.pub.brand.webAddress}>
                      {S.pub.brand.webAddress.replace(/^https:\/\//, "")}
                    </a>
                  </p>
                )}
              </>
            ) : (
              <p>
                {S.pub?.brand?.product} ·{" "}
                {S.pub?.environment === "training"
                  ? "training"
                  : "demonstration"}{" "}
                environment with synthetic cases
              </p>
            )}
            {S.pub?.brand?.showVendor && S.pub?.brand?.vendorName && (
              <p>Provided by {S.pub.brand.vendorName}</p>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
