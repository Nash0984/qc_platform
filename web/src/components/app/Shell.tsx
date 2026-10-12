import { toast } from "sonner";
import { useEffect, useState, type ReactNode } from "react";
import { S, has, hasAny, api, isOpen, isLate, marks } from "@/lib/api";
import { cn } from "@/lib/utils";
import { loadNotes, unreadCount } from "@/pages/Notifications";
import { LayoutGrid, ClipboardCheck, Users, Send, BarChart3, ListChecks, UserCog, ScrollText, BookOpen, Settings, Gauge, Gavel, Clock, Home, Bell, GraduationCap, Library, Sun, Moon, LogOut } from "lucide-react";

type Item = { to: string; label: string; icon: ReactNode; show: boolean; badge?: number };
export const canCases = () => hasAny("case:read:assigned", "case:read:unit", "case:read:all");

export function navGroups(counts: Record<string, number>): { group: string; items: Item[] }[] {
  const i = (c: ReactNode) => c;
  return [
    { group: "Work", items: [
      { to: "/", label: "Home", icon: i(<Home size={16} />), show: true },
      { to: "/notifications", label: "Notifications", icon: i(<Bell size={16} />), show: true, badge: counts.unread },
      { to: "/board", label: "Live board", icon: i(<LayoutGrid size={16} />), show: canCases() },
      { to: "/cases", label: "Cases", icon: i(<LayoutGrid size={16} />), show: canCases(), badge: counts.open },
      { to: "/review", label: "Second-party review", icon: i(<ClipboardCheck size={16} />), show: has("case:clear"), badge: counts.review },
      { to: "/alerts", label: "Alerts", icon: i(<Bell size={16} />), show: hasAny("alert:own", "alert:admin") },
      { to: "/letters", label: "Letters", icon: i(<Send size={16} />), show: hasAny("letter:send", "letter:edit", "letter:approve") },
      { to: "/calls", label: "Calls", icon: i(<Clock size={16} />), show: has("call:handle") && !!(S.pub as any)?.callCenterEnabled },
      { to: "/transmit", label: "Transmittal", icon: i(<Send size={16} />), show: has("transmit:create") },
      { to: "/disputes", label: "Disputes and arbitration", icon: i(<Gavel size={16} />), show: hasAny("dispute:respond", "dispute:decide") },
    ] },
    { group: "Prevent & detect", items: [
      { to: "/qc", label: "QC dashboard", icon: i(<Gauge size={16} />), show: canCases() },
      { to: "/timeliness", label: `Timeliness (${S.ref.dispositionDays}-day)`, icon: i(<Clock size={16} />), show: canCases(), badge: counts.late },
    ] },
    { group: "Manage & learn", items: [
      { to: "/unit", label: "Unit workload", icon: i(<Users size={16} />), show: has("coaching:read:unit") },
      { to: "/insights", label: "Results", icon: i(<BarChart3 size={16} />), show: hasAny("analytics:read:state", "analytics:read:office", "analytics:read:unit") },
      { to: "/actions", label: "Corrective actions", icon: i(<ListChecks size={16} />), show: has("ca:read") },
      { to: "/training", label: "Training", icon: i(<GraduationCap size={16} />), show: true },
    ] },
    { group: "Administer", items: [
      { to: "/users", label: "Accounts", icon: i(<UserCog size={16} />), show: has("user:admin") },
      { to: "/audit", label: "Audit log", icon: i(<ScrollText size={16} />), show: has("audit:read") },
      { to: "/staff", label: "Staff", icon: i(<Users size={16} />), show: hasAny("case:assign", "user:admin", "audit:read") },
      { to: "/emergency", label: "Emergency access", icon: i(<ScrollText size={16} />), show: hasAny("breakglass:request", "breakglass:approve", "audit:read") },
      { to: "/ops", label: "Operations", icon: i(<Gauge size={16} />), show: hasAny("ops:read", "ops:manage") },
    ] },
    { group: "Help", items: [
      { to: "/rules", label: "Rules and sources", icon: i(<Library size={16} />), show: true },
      { to: "/how", label: "How it works", icon: i(<BookOpen size={16} />), show: true },
      { to: "/account", label: "Account", icon: i(<Settings size={16} />), show: true },
    ] },
  ];
}

export function Shell({ route, go, children }: { route: string; go: (to: string) => void; children: ReactNode }) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const [tick, setTick] = useState(0);
  useEffect(() => { const f = () => setTick((t) => t + 1); window.addEventListener("qc:notes", f); return () => window.removeEventListener("qc:notes", f); }, []);
  useEffect(() => {
    let live = true;
    (async () => {
      if (!canCases()) return;
      const unread = unreadCount(await loadNotes().catch(() => []));
      const cases: any[] = await api("GET", "/api/cases").catch(() => []);
      const open = cases.filter(isOpen);
      if (live) setCounts({ unread, open: open.length, review: cases.filter((c) => c.stage === marks().clearance).length, late: open.filter(isLate).length });
    })();
    return () => { live = false; };
  }, [route, tick]);
  const toggle = () => { document.documentElement.classList.toggle("dark"); setDark((d) => !d); try { localStorage.setItem("theme", !dark ? "dark" : "light"); } catch { /* ignore */ } };
  const vocab = (r: string) => S.pub?.vocabulary?.[r] ?? r;
  const active = (to: string) => (to === "/" ? route === "/" : route.startsWith(to));
  return (
    <div className="flex min-h-screen">
      <a href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }} className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-background focus:px-3 focus:py-2 focus:text-foreground focus:ring-2 focus:ring-ring">Skip to main content</a>
      <nav aria-label="Main" className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-rail text-rail-fg md:flex">
        <div className="flex items-center gap-2 px-4 py-4"><Gauge size={18} /><span className="text-sm font-semibold tracking-wide">{S.pub?.brand?.product}</span></div>
        <div className="flex-1 overflow-y-auto px-2 pb-4">
          {navGroups(counts).map((g) => {
            const items = g.items.filter((x) => x.show); if (!items.length) return null;
            return (
              <div key={g.group} className="mt-3">
                <div className="px-2 pb-1 text-xs font-medium uppercase tracking-widest">{g.group}</div>
                {items.map((x) => (
                  <button key={x.to} onClick={() => go(x.to)} aria-current={active(x.to) ? "page" : undefined}
                    className={cn("flex w-full items-center gap-2 border-l-4 border-transparent px-2 py-2 text-left text-base hover:bg-white/10", active(x.to) && "border-[hsl(var(--ring))] bg-white/10 font-bold")}>
                    {x.icon}<span className="flex-1">{x.label}</span>
                    {!!x.badge && <span className="rounded-sm bg-white/10 px-1.5 text-xs font-medium">{x.badge}</span>}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
        <div className="border-t border-white/10 p-3 text-xs">
          <div className="font-medium">{S.me?.user?.name}</div>
          <div>{S.me?.user?.roles?.map(vocab).join(", ")}</div>
          <div className="mt-2 flex gap-2">
            <button onClick={toggle} className="rounded p-1 hover:bg-white/10" aria-label="Toggle dark mode">{dark ? <Sun size={14} /> : <Moon size={14} />}</button>
            <button onClick={async () => { try { await api("POST", "/api/auth/logout", {}); location.hash = ""; location.reload(); } catch (e) { toast.error((e as Error).message); } }} className="flex items-center gap-1 rounded p-1 hover:bg-white/10"><LogOut size={14} />Sign out</button>
          </div>
        </div>
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <aside aria-label="Environment notice" className="flex flex-wrap items-center justify-between gap-2 border-b bg-warn-soft px-4 py-1.5 text-xs text-warn">
          <span>{S.pub?.environment === "production" ? <><b>Production.</b> Live cases.</> : <><b>{S.pub?.environment === "training" ? "Training environment." : "Test environment."}</b> Synthetic cases only. Nothing here is a real case or is sent to FNS. Benefit tables use the FY2027 USDA figures; the error tolerance is still unverified.</>}</span>
          <span>{S.pub?.brand?.agency}</span>
        </aside>
        <nav aria-label="Main (compact)" className="flex gap-1 overflow-x-auto border-b bg-card px-2 py-1 md:hidden">
          {navGroups(counts).flatMap((g) => g.items).filter((x) => x.show).map((x) => (
            <button key={x.to} onClick={() => go(x.to)} aria-current={active(x.to) ? "page" : undefined} className={cn("flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-3 py-2 text-sm", active(x.to) ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{x.icon}{x.label}</button>
          ))}
        </nav>
        <main id="main" tabIndex={-1} className="outline-none mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8">{children}</main>
        <footer aria-label="Site identifier" className="border-t bg-rail px-4 py-4 text-sm text-rail-fg md:px-8"><div className="mx-auto max-w-6xl"><p className="font-bold">{S.pub?.brand?.agency}</p><p>{S.pub?.brand?.product} · demonstration environment with synthetic cases</p></div></footer>
      </div>
    </div>
  );
}
