// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Page frame: side navigation (the role's main tasks first and the other pages under "More", or groups by task for a role with no short menu), environment notice, the hourly State sign-in check notice, account notices, header, footer, and the badge counts for open, late, review and unread items.
 * @module components/app/shell
 * @remarks
 * Data handled: Shows the signed-in user's name and roles. Counts come from the case list and the decision queue; no case details are shown here.
 * Access: The menu order comes from the role's `menu` in /api/auth/me and only orders pages the server already lists; it grants nothing. Each navigation entry appears only when has()/hasAny() allows it (for example case:clear, transmit:create, user:admin, audit:read, ops:read). The server enforces the same permissions.
 */
import { soloApprovalLabel } from "@/lib/solo_approval";
import { safely } from "@/lib/safely";
import { toast } from "sonner";
import { PracticeSandboxBanner } from "./practice_banner";
import { useEffect, useState, type ReactNode } from "react";
import {
  S,
  api,
  signOut,
  has,
  supervisoryReviewQueue,
  isOpen,
  isLate,
  roleName,
  canOpen,
  type Case,
  type HitlTask,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  getDesignSystemPreview,
  previewDesignSystem,
  subscribeToDesignSystemPreview,
} from "@/design-systems/apply";
import {
  DESIGN_SYSTEMS,
  type DesignSystemId,
} from "../../../shared/design_systems.js";
import { textToneOnAccent } from "../../../shared/contrast.js";
import { loadNotes, unreadCount } from "@/pages/notifications";
import {
  activeEntry,
  menuBlocks,
  isActivePath,
  type MenuBlock,
  type MenuEntry,
} from "@/lib/menu_groups";
import { JumpTo } from "@/components/app/jump_to";
import { destinationLabelForLocation } from "@/lib/authorized_nested_destinations";
import { PUBLIC_POLICY_GLOSSARY_PATH } from "../../../shared/public_policy_glossary.js";
import { AccountNotices } from "@/components/app/account_notices";
import { RecheckSignIn } from "@/components/app/recheck_sign_in";
import { HelpButton, HelpDrawer, openHelp } from "@/components/app/help_drawer";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Menu,
  Search,
  ChevronRight,
  ChevronDown,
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
  ShieldCheck,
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
  Inbox,
} from "lucide-react";
import "./workspace.css";

export const canCases = () => canOpen("cases");

function DesignSystemPreviewNotice() {
  const [preview, setPreview] = useState<DesignSystemId | null>(
    getDesignSystemPreview,
  );
  useEffect(
    () =>
      subscribeToDesignSystemPreview(() =>
        setPreview(getDesignSystemPreview()),
      ),
    [],
  );
  if (!preview) return null;
  const name =
    DESIGN_SYSTEMS.find((system) => system.id === preview)?.name ?? preview;

  return (
    <div
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-info bg-info-soft p-3 text-sm"
      data-testid="design-system-preview-notice"
      role="status"
      aria-live="polite"
    >
      <p>
        Live preview: <strong>{name}</strong>. It affects staff pages in this
        tab only; the saved agency design is unchanged. Public and sign-in pages
        keep the saved design.
      </p>
      <Button
        type="button"
        variant="outline"
        className="m-0"
        onClick={() => previewDesignSystem()}
      >
        End preview
      </Button>
    </div>
  );
}

const ICONS: Record<string, ReactNode> = {
  "": <Home size={16} />,
  cases: <LayoutGrid size={16} />,
  "my-tasks": <ListChecks size={16} />,
  "pre-approval": <ClipboardCheck size={16} />,
  review: <ClipboardCheck size={16} />,
  board: <Columns3 size={16} />,
  alerts: <AlarmClock size={16} />,
  notifications: <Bell size={16} />,
  letters: <Send size={16} />,
  manual: <BookOpen size={16} />,
  hearings: <Gavel size={16} />,
  "language-access": <Languages size={16} />,
  calls: <Phone size={16} />,
  mailroom: <Inbox size={16} />,
  transmittal: <Upload size={16} />,
  disputes: <Gavel size={16} />,
  "qa-reviews": <ClipboardCheck size={16} />,
  "qa-follow-up": <ListChecks size={16} />,
  "document-checks": <ClipboardCheck size={16} />,
  "qa-audits": <ClipboardCheck size={16} />,
  assurance: <ClipboardCheck size={16} />,
  "qa-flagged": <ShieldAlert size={16} />,
  qc: <Gauge size={16} />,
  timeliness: <Clock size={16} />,
  "payment-error-rate": <Percent size={16} />,
  results: <BarChart3 size={16} />,
  "corrective-actions": <ListChecks size={16} />,
  "my-findings": <ListChecks size={16} />,
  training: <GraduationCap size={16} />,
  reports: <BarChart3 size={16} />,
  "unit-workload": <Users size={16} />,
  chat: <BookOpen size={16} />,
  rules: <Library size={16} />,
  "how-it-works": <CircleHelp size={16} />,
  configuration: <Settings size={16} />,
  accounts: <UserCog size={16} />,
  staff: <Users size={16} />,
  audit: <ScrollText size={16} />,
  "eligibility-system": <Database size={16} />,
  "second-look": <Gauge size={16} />,
  "ai-governance": <ShieldCheck size={16} />,
  access: <KeyRound size={16} />,
  emergency: <ShieldAlert size={16} />,
  ops: <Activity size={16} />,
  account: <User size={16} />,
};

/** The menu for the signed-in user. Built by menuBlocks() from the pages and the role's short menu in /api/auth/me. */
export const navBlocks = (counts: Record<string, number>): MenuBlock[] =>
  menuBlocks({
    pages: S.me?.pages ?? [],
    menu: S.me?.menu ?? null,
    softwareOwner: S.me?.softwareOwner?.enabled === true,
    counts,
  });

/** The menu icon of a page. */
export const navIcon = (key: string): ReactNode => ICONS[key];

/** State brand block at the top of the menu: the State's logo or a two-letter mark, the agency name and the product name, on the State's accent color. */
function BrandMark() {
  const b: Partial<NonNullable<typeof S.pub>["brand"]> = S.pub?.brand ?? {};
  const accent = /^#[0-9a-f]{6}$/i.test(b.accent ?? "") ? b.accent! : null;
  const bg = accent ?? "var(--color-brand-ink)";
  // Text on the State's accent color: the theme's light or dark text color, whichever reads better (shared/contrast.ts).
  const fg =
    !accent || textToneOnAccent(accent) === "light"
      ? "var(--color-on-brand-light)"
      : "var(--color-on-brand-dark)";
  const initials = String(b.agency ?? b.product ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w: string) => w[0])
    .join("")
    .toUpperCase();
  return (
    <div
      className="flex items-center gap-3 px-4 py-3"
      style={{ background: bg, color: fg }}
    >
      {b.logoUrl ? (
        <img
          src={b.logoUrl}
          alt=""
          className="h-10 w-10 shrink-0 rounded bg-paper object-contain p-1"
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded border-2 text-sm font-bold"
          style={{ borderColor: fg }}
        >
          {initials}
        </span>
      )}
      <div className="min-w-0 leading-tight">
        <div className="truncate text-sm font-bold">{b.product}</div>
        <div className="line-clamp-3 text-xs opacity-90">{b.agency}</div>
      </div>
    </div>
  );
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
  const [locationVersion, setLocationVersion] = useState(0);
  const [expandedGroups, setExpandedGroups] = useState<string[] | null>(null);
  useEffect(() => {
    const f = () => setTick((t) => t + 1);
    window.addEventListener("qc:notes", f);
    return () => window.removeEventListener("qc:notes", f);
  }, []);
  useEffect(() => {
    const update = () => setLocationVersion((value) => value + 1);
    window.addEventListener("hashchange", update);
    window.addEventListener("popstate", update);
    window.addEventListener("qc:tab", update);
    return () => {
      window.removeEventListener("hashchange", update);
      window.removeEventListener("popstate", update);
      window.removeEventListener("qc:tab", update);
    };
  }, []);
  useEffect(() => {
    let live = true;
    void (async () => {
      if (!canCases()) return;
      // A failed load keeps the last counts. Showing 0 would tell the person that nothing is open or late.
      try {
        const unread = unreadCount(await loadNotes());
        const cases: Case[] = await api<Case[]>("GET", "/api/cases");
        const tasks: HitlTask[] = has("case:clear")
          ? await api<HitlTask[]>("GET", "/api/hitl")
          : [];
        const open = cases.filter(isOpen);
        if (live)
          setCounts({
            unread,
            open: open.length,
            review: supervisoryReviewQueue(tasks, cases).length,
            late: open.filter(isLate).length,
          });
      } catch {
        // The badges stay as they were; the next page change or refresh tries again.
      }
    })();
    return () => {
      live = false;
    };
  }, [route, tick]);
  // Close the menu on each page change, set during render (react.dev, "You Might Not Need an Effect").
  const [menuRoute, setMenuRoute] = useState(route);
  if (menuRoute !== route) {
    setMenuRoute(route);
    setMenu(false);
    setExpandedGroups(null);
  }
  const active = (to: string) => isActivePath(to, route);
  const blocks = navBlocks(counts);
  const current = activeEntry(blocks, route);
  // The registry group names the page in the header and breadcrumb; the block is what opens.
  const currentGroup = current?.entry.group;
  const currentBlock = current?.block.group ?? undefined;
  // The menu scrolls inside its own column; wait for the active group's disclosure to open.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      Array.from(
        document.querySelectorAll(
          'nav[aria-label="Main"] a[aria-current="page"]',
        ),
      )
        .find((link) => link.getClientRects().length > 0)
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [route, menu]);
  const toggleGroup = (group: string) =>
    setExpandedGroups((current) => {
      const expanded = current ?? (currentBlock ? [currentBlock] : []);
      return expanded.includes(group)
        ? expanded.filter((name) => name !== group)
        : [...expanded, group];
    });
  const navLinks = (items: MenuEntry[]) =>
    items.map((x) => (
      <li key={x.to}>
        <a
          href={"#" + x.to}
          onClick={(e) => {
            e.preventDefault();
            go(x.to);
          }}
          className="workspace-nav-link flex min-h-11 items-center gap-2.5 rounded-md px-2.5 py-2 text-sm"
          aria-current={active(x.to) ? "page" : undefined}
        >
          <span aria-hidden="true" className="shrink-0">
            {navIcon(x.key) ?? <ChevronRight size={16} />}
          </span>
          <span className="min-w-0 flex-1">{x.label}</span>
          {!!x.badge && <span className="workspace-nav-count">{x.badge}</span>}
        </a>
      </li>
    ));
  const navBody = (surface: "desktop" | "mobile") => (
    <div className="workspace-nav-scroll flex-1 overflow-y-auto px-3 pb-4">
      {blocks.map((g) => {
        // The main tasks have no heading and are always shown.
        if (g.group === null)
          return (
            <ul key="main-tasks" className="mt-2 space-y-0.5">
              {navLinks(g.items)}
            </ul>
          );
        const sectionId = `${surface}-nav-${g.group
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")}`;
        const expanded =
          expandedGroups === null
            ? g.group === currentBlock
            : expandedGroups.includes(g.group);
        return (
          <section
            key={g.group}
            aria-labelledby={`${sectionId}-label`}
            className="mt-2"
          >
            <h2 className="m-0">
              <button
                id={`${sectionId}-label`}
                type="button"
                aria-expanded={expanded}
                aria-controls={`${sectionId}-links`}
                onClick={() => toggleGroup(g.group!)}
                className="workspace-nav-group flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-2.5 text-left text-sm font-semibold"
              >
                <span>{g.group}</span>
                <ChevronDown
                  aria-hidden="true"
                  size={16}
                  className={cn(
                    "shrink-0 motion-safe:transition-transform",
                    expanded && "rotate-180",
                  )}
                />
              </button>
            </h2>
            {g.subgroups ? (
              <div id={`${sectionId}-links`} hidden={!expanded}>
                {g.subgroups.map((sub) => (
                  <div key={sub.group}>
                    <h3 className="workspace-nav-muted m-0 px-2.5 pt-3 pb-1 text-xs font-semibold">
                      {sub.group}
                    </h3>
                    <ul className="space-y-0.5">{navLinks(sub.items)}</ul>
                  </div>
                ))}
              </div>
            ) : (
              <ul
                id={`${sectionId}-links`}
                className="space-y-0.5"
                hidden={!expanded}
              >
                {navLinks(g.items)}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
  const routeKey = route.split("/").find(Boolean) ?? "";
  const currentLocation = new URLSearchParams(
    location.hash.split("?")[1] ?? "",
  );
  const nestedLabel = destinationLabelForLocation(routeKey, currentLocation);
  const pageLabel =
    routeKey === "case"
      ? "Case details"
      : routeKey === "manual"
        ? "Living policy manual"
        : (S.me?.pages?.find((p) => p.key === routeKey)?.label ??
          (routeKey ? "Page" : "Home"));
  const currentPageLabel = nestedLabel
    ? `${pageLabel} · ${nestedLabel}`
    : pageLabel;
  void locationVersion;
  const isProduction = S.pub?.environment === "production";
  const environmentLabel = isProduction
    ? "Production"
    : S.pub?.environment === "training"
      ? "Training environment"
      : "Test environment";
  const navFoot = (
    <div className="workspace-nav-foot shrink-0 border-t p-4 text-sm">
      <div className="font-medium">{S.me?.user?.name}</div>
      {S.me?.softwareOwner?.enabled && (
        <p className="workspace-nav-muted mt-1 text-xs leading-5">
          Software owner ·{" "}
          {
            soloApprovalLabel(
              S.me.softwareOwner.soloApproval,
              S.pub?.environment,
            ).short
          }
        </p>
      )}
      <div className="workspace-nav-muted max-h-14 overflow-y-auto">
        {S.me?.user?.roles?.map(roleName).join(", ")}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3">
        <a
          href="#/account"
          onClick={(e) => {
            e.preventDefault();
            go("/account");
          }}
          aria-current={route.startsWith("/account") ? "page" : undefined}
          className="workspace-nav-utility inline-flex min-h-11 items-center underline-offset-4"
        >
          My account
        </a>
        <HelpButton className="workspace-nav-utility min-h-11 text-left underline-offset-4" />
        <button
          type="button"
          onClick={safely(async () => {
            try {
              await signOut();
            } catch (e) {
              toast.error((e as Error).message);
            }
          })}
          className="workspace-nav-utility min-h-11 underline-offset-4"
        >
          Sign out
        </button>
      </div>
    </div>
  );
  return (
    <div className="workspace-shell flex min-h-screen">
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
        className="workspace-rail sticky top-0 hidden h-dvh w-60 shrink-0 flex-col lg:flex xl:w-64"
      >
        <BrandMark />
        <div className="px-3 pt-4 pb-2">
          <button
            type="button"
            onClick={() => setJump(true)}
            className="workspace-rail-search flex min-h-11 w-full items-center gap-2 rounded-md border px-2.5 text-left text-sm"
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+K Meta+K"
          >
            <Search aria-hidden="true" size={16} className="shrink-0" />
            <span className="min-w-0 flex-1">Find a page, section or case</span>
            <kbd
              aria-hidden="true"
              className="workspace-nav-muted hidden shrink-0 xl:block"
            >
              ⌘/Ctrl K
            </kbd>
          </button>
        </div>
        {navBody("desktop")}
        {navFoot}
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="workspace-topbar flex min-h-16 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-4 py-2 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setMenu(true)}
            aria-expanded={menu}
            aria-haspopup="dialog"
            aria-label="Open menu"
            className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border px-2 hover:bg-muted lg:hidden"
          >
            <Menu size={20} />
            <span className="text-sm font-bold">Menu</span>
          </button>
          <div className="flex min-w-0 flex-1 flex-col leading-tight lg:hidden">
            <span className="truncate text-xs font-semibold text-muted-foreground">
              {currentGroup ?? "Home"}
            </span>
            <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
              <span aria-hidden="true" className="shrink-0">
                {ICONS[routeKey] ?? <ChevronRight size={16} />}
              </span>
              <span className="truncate" aria-current="page">
                {currentPageLabel}
              </span>
            </span>
          </div>
          <nav aria-label="Location" className="hidden min-w-0 flex-1 lg:block">
            <ol className="flex flex-wrap items-center gap-2 text-sm">
              <li>
                {route === "/" ? (
                  <span aria-current="page" className="font-semibold">
                    Home
                  </span>
                ) : (
                  <a href="#/" className="workspace-utility-link">
                    Home
                  </a>
                )}
              </li>
              {route !== "/" && (
                <>
                  {currentGroup && (
                    <li className="flex items-center gap-2 text-muted-foreground">
                      <ChevronRight aria-hidden="true" size={14} />
                      {currentGroup}
                    </li>
                  )}
                  <li className="flex items-center gap-2 font-semibold">
                    <ChevronRight aria-hidden="true" size={14} />
                    <span aria-current="page">{currentPageLabel}</span>
                  </li>
                </>
              )}
            </ol>
          </nav>
          <button
            type="button"
            onClick={() => setJump(true)}
            aria-label="Find a page, section or case"
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+K Meta+K"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-md border px-2 hover:bg-muted lg:hidden"
          >
            <Search aria-hidden="true" size={20} />
          </button>
          <aside
            aria-label="Environment notice"
            className="workspace-environment flex w-full flex-wrap items-center gap-x-2 gap-y-1 text-sm sm:w-auto"
          >
            <span
              className={cn(
                "workspace-environment-tag",
                isProduction && "is-production",
              )}
            >
              {environmentLabel}
            </span>
            <span className="text-muted-foreground">
              {isProduction ? "Live cases" : "Fictional cases only"}
            </span>
          </aside>
        </header>
        <Sheet open={menu} onOpenChange={setMenu}>
          <SheetContent
            side="left"
            className="workspace-rail bg-rail text-rail-fg flex w-80 max-w-[90vw] flex-col gap-0 border-0 p-0"
          >
            <SheetTitle className="px-4 py-3 text-sm font-bold text-inherit">
              Menu
            </SheetTitle>
            <SheetDescription className="sr-only">
              Pages you can open
            </SheetDescription>
            <BrandMark />
            <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col">
              {navBody("mobile")}
            </nav>
            {navFoot}
          </SheetContent>
        </Sheet>
        <JumpTo go={go} open={jump} onOpenChange={setJump} />
        <main
          id="main"
          tabIndex={-1}
          className="workspace-content outline-hidden mx-auto w-full min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
        >
          <PracticeSandboxBanner route={route} go={go} />
          <DesignSystemPreviewNotice />
          {!isProduction && !!S.ref?.figures?.unchecked && (
            <p className="workspace-reference-note mb-4 rounded-md border px-3 py-2 text-sm">
              {S.ref.figures.unchecked} of {S.ref.figures.inForce} benefit
              figures have not been checked against the source yet.
              {canOpen("rules") && (
                <>
                  {" "}
                  <a href="#/rules" className="workspace-utility-link">
                    See Rules and sources
                  </a>
                  .
                </>
              )}
            </p>
          )}
          <RecheckSignIn />
          <AccountNotices />
          {children}
        </main>
        <footer
          aria-label="Site identifier"
          className="workspace-topbar border-t border-border px-4 py-4 text-sm text-muted-foreground sm:px-6 lg:px-8"
        >
          <div className="mx-auto flex max-w-[100rem] flex-wrap items-center justify-between gap-x-6 gap-y-1">
            <p>
              <span className="font-bold text-foreground">
                {S.pub?.brand?.agency}
              </span>
              {S.pub?.environment === "production" ? (
                S.pub?.brand?.legalFooter && <> · {S.pub.brand.legalFooter}</>
              ) : (
                <>
                  {" "}
                  · {S.pub?.environment === "training"
                    ? "Training"
                    : "Test"}{" "}
                  environment
                </>
              )}
              {S.pub?.brand?.showVendor && S.pub?.brand?.vendorName && (
                <> · Provided by {S.pub.brand.vendorName}</>
              )}
            </p>
            <p className="flex flex-wrap items-center gap-x-4">
              {S.pub?.brand?.helpPhone && (
                <span>Need help? {S.pub.brand.helpPhone}</span>
              )}
              {S.pub?.brand?.accessibilityUrl && (
                <a className="underline" href={S.pub.brand.accessibilityUrl}>
                  Accessibility
                </a>
              )}
              {S.pub?.brand?.privacyUrl && (
                <a className="underline" href={S.pub.brand.privacyUrl}>
                  Privacy
                </a>
              )}
              <a className="underline" href={PUBLIC_POLICY_GLOSSARY_PATH}>
                Public benefits glossary
              </a>
              <a
                className="underline"
                href="https://appliedpolicysystems.com/tools"
              >
                Applied Policy Systems tools
              </a>
              {S.pub?.environment === "production" &&
                S.pub?.brand?.webAddress && (
                  <a className="underline" href={S.pub.brand.webAddress}>
                    {S.pub.brand.webAddress.replace(/^https:\/\//, "")}
                  </a>
                )}
              <button type="button" className="underline" onClick={openHelp}>
                Help and contacts
              </button>
            </p>
          </div>
        </footer>
        <HelpDrawer />
      </div>
    </div>
  );
}
