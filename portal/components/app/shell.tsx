// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Page frame: side menu with one link per section, the tabs of the open section, top bar (search, environment notice, messages, help and the person's name), the hourly State sign-in check notice, account notices, header, footer, and the badge counts for open, late, review and unread items.
 * @module components/app/shell
 * @remarks
 * Data handled: Shows the signed-in user's name and roles. Counts come from the case list and the decision queue; no case details are shown here.
 * Access: The tab order comes from the role's `menu` in /api/auth/me and only orders pages the server already lists; it grants nothing. Each navigation entry appears only when has()/hasAny() allows it (for example case:clear, transmit:create, user:admin, audit:read, ops:read). The server enforces the same permissions.
 */
import { soloApprovalLabel } from "@/lib/solo_approval";
import { safely } from "@/lib/safely";
import { toast } from "sonner";
import { PracticeSandboxBanner } from "./practice_banner";
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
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
  MESSAGES_SECTION,
  activeEntry,
  menuSections,
  type MenuSection,
} from "@/lib/menu_groups";
import { SectionTabs } from "@/components/app/section_tabs";
import { JumpTo } from "@/components/app/jump_to";
import { destinationLabelForLocation } from "@/lib/authorized_nested_destinations";
import { PUBLIC_POLICY_GLOSSARY_PATH } from "../../../shared/public_policy_glossary.js";
import { AccountNotices } from "@/components/app/account_notices";
import { RecheckSignIn } from "@/components/app/recheck_sign_in";
import { HelpButton, HelpDrawer } from "@/components/app/help_drawer";
import { Banner } from "@/components/app/bits";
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
    <Banner
      tone="info"
      slim
      data-testid="design-system-preview-notice"
      role="status"
      aria-live="polite"
      bodyClassName="flex flex-wrap items-center justify-between gap-3"
      actions={
        <Button
          type="button"
          variant="outline"
          className="m-0"
          onClick={() => previewDesignSystem()}
        >
          End preview
        </Button>
      }
    >
      Live preview: <strong>{name}</strong>. It affects staff pages in this tab
      only; the saved agency design is unchanged. Public and sign-in pages keep
      the saved design.
    </Banner>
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

/** The menu sections for the signed-in user. Built by menuSections() from the pages and the role's main tasks in /api/auth/me. */
export const navSections = (counts: Record<string, number>): MenuSection[] =>
  menuSections({
    pages: S.me?.pages ?? [],
    menu: S.me?.menu ?? null,
    counts,
  });

/** The menu icon of a page. */
export const navIcon = (key: string): ReactNode => ICONS[key];

/** The side-menu icon of a section. */
const SECTION_ICONS: Record<string, ReactNode> = {
  Home: <Home size={18} />,
  Cases: <LayoutGrid size={18} />,
  "Quality checks": <ClipboardCheck size={18} />,
  Results: <BarChart3 size={18} />,
  Policy: <BookOpen size={18} />,
  Settings: <Settings size={18} />,
};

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
        <div className="text-sm font-bold">{b.product}</div>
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
  }
  const sections = navSections(counts);
  const current = activeEntry(sections, route);
  const messages = sections.find((s) => s.name === MESSAGES_SECTION);
  // A link that keeps its address for "open in a new tab" and moves inside the app on a plain click.
  const appLink = (to: string) => ({
    href: "#" + to,
    onClick: (e: MouseEvent) => {
      e.preventDefault();
      go(to);
    },
  });
  const navBody = (
    <div className="workspace-nav-scroll flex-1 overflow-y-auto px-3 py-4">
      <ul className="space-y-1">
        {sections
          .filter((s) => s !== messages)
          .map((s) => (
            <li key={s.name}>
              <a
                {...appLink(s.to)}
                className="workspace-nav-link flex min-h-12 items-center gap-3 rounded-md px-3 py-2 text-base"
                aria-current={
                  current?.section.name !== s.name
                    ? undefined
                    : route === s.to
                      ? "page"
                      : "true"
                }
              >
                <span aria-hidden="true" className="shrink-0">
                  {SECTION_ICONS[s.name]}
                </span>
                <span className="min-w-0 flex-1">{s.name}</span>
                {!!s.badge && (
                  <span className="workspace-nav-count">{s.badge}</span>
                )}
              </a>
            </li>
          ))}
      </ul>
    </div>
  );
  const messagesLink = (className: string) =>
    messages && (
      <a {...appLink(messages.to)} className={className}>
        {messages.name}
        {!!messages.badge && (
          <span className="workspace-tab-count ml-2">{messages.badge}</span>
        )}
      </a>
    );
  const routeKey = route.split("/").find(Boolean) ?? "";
  const currentLocation = new URLSearchParams(
    location.hash.split("?")[1] ?? "",
  );
  const nestedLabel = destinationLabelForLocation(routeKey, currentLocation);
  const pageLabel =
    routeKey === "case"
      ? "Case details"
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
      <div className="font-medium lg:hidden">{S.me?.user?.name}</div>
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
          {...appLink("/account")}
          aria-current={route.startsWith("/account") ? "page" : undefined}
          className="workspace-nav-utility inline-flex min-h-11 items-center underline-offset-4 lg:hidden"
        >
          My account
        </a>
        <HelpButton className="workspace-nav-utility min-h-11 text-left underline-offset-4 lg:hidden" />
        <Button
          type="button"
          variant="plain"
          size="none"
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
        </Button>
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
        {navBody}
        {navFoot}
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="workspace-topbar flex min-h-16 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-4 py-2 sm:px-6 lg:px-8">
          <Button
            type="button"
            variant="plain"
            size="none"
            onClick={() => setMenu(true)}
            aria-expanded={menu}
            aria-haspopup="dialog"
            aria-label="Open menu"
            className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border px-2 hover:bg-muted lg:hidden"
          >
            <Menu size={20} />
            <span className="text-sm font-bold">Menu</span>
          </Button>
          <div className="flex min-w-0 flex-1 flex-col leading-tight lg:hidden">
            <span
              className="truncate text-sm font-semibold"
              aria-current="page"
            >
              {currentPageLabel}
            </span>
          </div>
          <Button
            type="button"
            variant="plain"
            size="none"
            onClick={() => setJump(true)}
            aria-label="Find a page, section or case"
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+K Meta+K"
            className="workspace-search flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border px-3 text-left text-sm hover:bg-muted lg:w-64 lg:justify-start xl:w-80"
          >
            <Search aria-hidden="true" size={18} className="shrink-0" />
            <span aria-hidden="true" className="hidden flex-1 lg:block">
              Find a page, section or case
            </span>
            <kbd aria-hidden="true" className="hidden text-xs 2xl:block">
              ⌘/Ctrl K
            </kbd>
          </Button>
          {messagesLink(
            "workspace-utility-link inline-flex min-h-11 items-center text-sm lg:order-2",
          )}
          <aside
            aria-label="Environment notice"
            className="workspace-environment flex w-full flex-wrap items-center gap-x-2 gap-y-1 text-sm sm:w-auto lg:ml-auto"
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
          <HelpButton className="hidden min-h-11 p-0 text-sm lg:order-3 lg:inline-flex" />
          <a
            {...appLink("/account")}
            aria-label={`My account, ${S.me?.user?.name ?? ""}`}
            aria-current={route.startsWith("/account") ? "page" : undefined}
            className="workspace-utility-link hidden min-h-11 items-center text-sm font-bold lg:order-4 lg:inline-flex"
          >
            {S.me?.user?.name}
          </a>
        </header>
        {current && (
          <SectionTabs
            key={current.section.name}
            section={current.section}
            current={current.entry}
            route={route}
            go={go}
          />
        )}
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
              {navBody}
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
            </p>
          </div>
        </footer>
        <HelpDrawer />
      </div>
    </div>
  );
}
