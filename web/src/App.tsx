import { useCallback, useEffect, useState, type ComponentType } from "react";
import { S, loadMe, loadContext, has, hasAny } from "@/lib/api";
import { StepUpProvider } from "@/lib/hooks";
import { Auth } from "@/components/app/Auth";
import { Shell, canCases } from "@/components/app/Shell";
import { Toaster } from "@/components/ui/sonner";
import { Loading } from "@/components/app/bits";
import Home from "@/pages/Home";
import Cases from "@/pages/Cases";
import CasePage from "@/pages/CasePage";
import Review from "@/pages/Review";
import { Risk, Timeliness } from "@/pages/Prevent";
import { Unit, Transmit, Insights, Actions } from "@/pages/Manage";
import Notifications from "@/pages/Notifications";
import QcDashboard from "@/pages/QcDashboard";
import Training from "@/pages/Training";
import Rules from "@/pages/Rules";
import { Users, Audit, How, Account } from "@/pages/Admin";

const hashPath = () => (location.hash.replace(/^#/, "") || "/");
const homeFor = () => "/";

export default function App() {
  const [ready, setReady] = useState(false); const [authed, setAuthed] = useState(false); const [route, setRoute] = useState(hashPath());
  const go = useCallback((to: string) => { location.hash = to; }, []);
  const boot = useCallback(async () => {
    try { const me = await loadMe(); await loadContext(); setAuthed(!!(me.authenticated && me.stage === "full")); } catch { setAuthed(false); }
    setReady(true);
  }, []);
  useEffect(() => {
    try { if (localStorage.getItem("theme") === "dark") document.documentElement.classList.add("dark"); } catch { /* ignore */ }
    boot(); const h = () => setRoute(hashPath()); const out = () => setAuthed(false); window.addEventListener("hashchange", h); window.addEventListener("qc:signed-out", out); return () => { window.removeEventListener("hashchange", h); window.removeEventListener("qc:signed-out", out); };
  }, [boot]);
  useEffect(() => { const k = route.split("/").filter(Boolean)[0]; document.title = `${k ? k[0].toUpperCase() + k.slice(1) : "Home"} · QC Platform`; document.getElementById("main")?.focus(); }, [route]);
  if (!ready) return <Loading />;
  if (!authed) return <Auth onDone={async () => { await boot(); if (!location.hash) go(homeFor()); }} />;

  const seg = route.split("/").filter(Boolean);
  const P: Record<string, [ComponentType<any>, boolean]> = {
    "": [Home, true], cases: [Cases, canCases()], review: [Review, has("case:clear")], risk: [Risk, canCases()], timeliness: [Timeliness, canCases()],
    unit: [Unit, has("coaching:read:unit")], transmit: [Transmit, has("transmit:create")], insights: [Insights, hasAny("analytics:read:state", "analytics:read:office", "analytics:read:unit")],
    actions: [Actions, has("ca:read")], notifications: [Notifications, true], qc: [QcDashboard, canCases()], training: [Training, has("ca:read")], rules: [Rules, true], users: [Users, has("user:admin")], audit: [Audit, has("audit:read")], how: [How, true], account: [Account, true],
  };
  let view;
  if (seg[0] === "case" && seg[1]) view = <CasePage key={seg[1]} id={seg[1]} go={go} />;
  else { const [C, ok] = P[seg[0] ?? ""] ?? [Home, true]; view = ok ? <C go={go} /> : <Home go={go} />; }
  void S;
  return (
    <StepUpProvider>
      <Shell route={seg[0] === "case" ? "/cases" : route} go={go}>{view}</Shell>
      <Toaster />
    </StepUpProvider>
  );
}
