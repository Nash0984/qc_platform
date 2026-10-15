// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Top-level screen: boots the session, shows the sign-in flow until the user is fully authenticated, then routes hash URLs to the right page inside the shell.
 * @module App
 * @see docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: Keeps the signed-in user's profile and permission list in memory only; nothing is written to browser storage.
 * Access: Each route is gated by has()/hasAny() permission checks (e.g. case:clear, user:admin, audit:read); a route the user may not open falls back to Home. The server enforces the same permissions.
 */
import { flushSync } from "react-dom";
import MyTasks from "@/pages/MyTasks";
import QaReviews from "@/pages/QaReviews";
import QaFollowUp from "@/pages/QaFollowUp";
import QaAudits from "@/pages/QaAudits";
import DocumentChecks from "@/pages/DocumentChecks";
import QaFlagged from "@/pages/QaFlagged";
import PreApprovalChecks from "@/pages/PreApprovalChecks";
import { useCallback, useEffect, useState, type ComponentType } from "react";
import { S, api, loadMe, loadContext, has, hasAny } from "@/lib/api";
import { StepUpProvider } from "@/lib/hooks";
import { Auth } from "@/components/app/Auth";
import { Shell, canCases } from "@/components/app/Shell";
import { ErrorBoundary } from "@/components/app/ErrorBoundary";
import { Toaster } from "@/components/ui/sonner";
import { Loading, ErrorBox } from "@/components/app/bits";
import Home from "@/pages/Home";
import Cases from "@/pages/Cases";
import CasePage from "@/pages/CasePage";
import Review from "@/pages/Review";
import { Timeliness } from "@/pages/Prevent";
import { Unit, Transmit, Insights } from "@/pages/Manage";
import CorrectiveActions from "@/pages/CorrectiveActions";
import Disputes from "@/pages/Disputes";
import Notifications from "@/pages/Notifications";
import QcDashboard from "@/pages/QcDashboard";
import TrainingHub from "@/pages/TrainingHub";
import MyFindings from "@/pages/MyFindings";
import Rules from "@/pages/Rules";
import Board from "@/pages/Board";
import Ops from "@/pages/Ops";
import Alerts from "@/pages/Alerts";
import Letters from "@/pages/Letters";
import LanguageAccess from "@/pages/LanguageAccess";
import Hearings from "@/pages/Hearings";
import Manual from "@/pages/Manual";
import Staff from "@/pages/Staff";
import BreakGlass from "@/pages/BreakGlass";
import AccessSettings from "@/pages/AccessSettings";
import SecondLookList from "@/pages/SecondLookList";
import EligibilitySystem from "@/pages/EligibilitySystem";
import CallCenter from "@/pages/CallCenter";
import Configuration from "@/pages/Configuration";
import Reports from "@/pages/Reports";
import PaymentRate from "@/pages/PaymentRate";
import PolicyChat from "@/pages/PolicyChat";
import { Users, Audit, How, Account } from "@/pages/Admin";

const hashPath = () => location.hash.replace(/^#/, "") || "/";
const homeFor = () => "/";
/** Old addresses from before the navigation names were made consistent; saved links keep working. */
const MOVED: Record<string, string> = {
  transmit: "transmittal",
  unit: "unit-workload",
  insights: "results",
  actions: "corrective-actions",
  rate: "payment-error-rate",
  how: "how-it-works",
  users: "accounts",
};

export default function App() {
  const [ready, setReady] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [route, setRoute] = useState(hashPath());
  const [bootErr, setBootErr] = useState("");
  const go = useCallback((to: string) => {
    location.hash = to;
  }, []);
  const boot = useCallback(async () => {
    setBootErr("");
    try {
      const me = await loadMe();
      const full = !!(me.authenticated && me.stage === "full");
      if (full) await loadContext();
      else {
        try {
          S.pub = await api("GET", "/api/config/public");
        } catch {
          /* the sign-in page works without it */
        }
      }
      setAuthed(full);
    } catch (e) {
      setAuthed(false);
      setBootErr((e as Error).message || "Could not reach the server");
    }
    setReady(true);
  }, []);
  useEffect(() => {
    boot();
    const h = () => {
      const next = hashPath();
      const vt = (document as Document & { startViewTransition?: (cb: () => void) => unknown }).startViewTransition;
      // A short cross-fade of the page body; skipped when the browser lacks it or the user asked for less motion.
      if (!vt || matchMedia("(prefers-reduced-motion: reduce)").matches) setRoute(next);
      else vt.call(document, () => flushSync(() => setRoute(next)));
    };
    const out = () => setAuthed(false);
    window.addEventListener("hashchange", h);
    window.addEventListener("qc:signed-out", out);
    return () => {
      window.removeEventListener("hashchange", h);
      window.removeEventListener("qc:signed-out", out);
    };
  }, [boot]);
  useEffect(() => {
    const k0 = route.split("/").filter(Boolean)[0];
    if (k0 && Object.hasOwn(MOVED, k0))
      location.replace(`#/${MOVED[k0]}${route.slice(k0.length + 1)}`);
  }, [route]);
  useEffect(() => {
    const k = route.split("/").filter(Boolean)[0];
    document.title = `${k ? (k[0].toUpperCase() + k.slice(1)).replace(/-/g, " ") : "Home"} · ${S.pub?.brand?.product || "QC Platform"}`;
    document.getElementById("main")?.focus();
  }, [route]);
  if (!ready) return <Loading />;
  if (bootErr)
    return (
      <div className="mx-auto max-w-md p-10">
        <ErrorBox e={{ message: bootErr }} />
        <button
          className="mt-4 rounded-md border px-4 py-2 text-sm"
          onClick={() => {
            setReady(false);
            boot();
          }}
        >
          Try again
        </button>
      </div>
    );
  if (!authed)
    return (
      <Auth
        onDone={async () => {
          await boot();
          if (!location.hash) go(homeFor());
        }}
      />
    );

  const seg = route.split("/").filter(Boolean);
  const P: Record<string, [ComponentType<any>, boolean]> = {
    "": [Home, true],
    "my-tasks": [MyTasks, has("case:work:assigned")],
    "qa-reviews": [QaReviews, has("sample:manage")],
    "qa-follow-up": [
      QaFollowUp,
      hasAny("sample:manage", "finding:read:own", "finding:read:team"),
    ],
    "qa-flagged": [QaFlagged, has("sample:manage")],
    "pre-approval": [PreApprovalChecks, has("preapproval:read")],
    "document-checks": [DocumentChecks, has("doc:requirements:approve")],
    "qa-audits": [QaAudits, hasAny("sample:manage", "audit:work:assigned")],
    cases: [Cases, canCases()],
    review: [Review, has("case:clear")],
    timeliness: [Timeliness, canCases()],
    "unit-workload": [Unit, has("coaching:read:unit")],
    transmittal: [Transmit, has("transmit:create")],
    results: [
      Insights,
      hasAny(
        "analytics:read:state",
        "analytics:read:office",
        "analytics:read:unit",
      ),
    ],
    disputes: [Disputes, hasAny("dispute:respond", "dispute:decide")],
    "corrective-actions": [CorrectiveActions, has("ca:read")],
    notifications: [Notifications, true],
    qc: [QcDashboard, canCases()],
    training: [TrainingHub, true],
    "my-findings": [
      MyFindings,
      hasAny("finding:read:own", "finding:read:team"),
    ],
    rules: [Rules, true],
    configuration: [Configuration, true],
    reports: [Reports, hasAny("coaching:read:unit", "coaching:read:state")],
    "payment-error-rate": [PaymentRate, has("analytics:read:state")],
    chat: [PolicyChat, true],
    board: [Board, canCases()],
    ops: [Ops, hasAny("ops:read", "ops:manage")],
    alerts: [Alerts, hasAny("alert:own", "alert:admin")],
    letters: [Letters, hasAny("letter:send", "letter:edit", "letter:approve")],
    manual: [
      Manual,
      hasAny("case:read:assigned", "config:read", "param:propose"),
    ],
    hearings: [Hearings, hasAny("hearing:manage", "hearing:decide")],
    "language-access": [
      LanguageAccess,
      hasAny(
        "language:manage",
        "letter:send",
        "letter:edit",
        "letter:approve",
        "call:handle",
      ),
    ],
    staff: [Staff, hasAny("case:assign", "user:admin", "audit:read")],
    access: [AccessSettings, has("access:read")],
    "second-look": [
      SecondLookList,
      hasAny(
        "second_look:work",
        "second_look:read",
        "second_look:run",
        "second_look:configure",
      ),
    ],
    "eligibility-system": [
      EligibilitySystem,
      hasAny("iee:read", "iee:configure"),
    ],
    emergency: [
      BreakGlass,
      hasAny("breakglass:request", "breakglass:approve", "audit:read"),
    ],
    calls: [CallCenter, has("call:handle") && !!S.pub?.callCenterEnabled],
    accounts: [Users, has("user:admin")],
    audit: [Audit, has("audit:read")],
    "how-it-works": [How, true],
    account: [Account, true],
  };
  let view;
  if (seg[0] === "case" && seg[1] && /^[\w-]+$/.test(seg[1]))
    view = <CasePage key={seg[1]} id={seg[1]} go={go} />;
  else if (
    (seg[0] === "manual" && has("case:read:assigned")) ||
    (seg[0] === "manual" && hasAny("config:read", "param:propose"))
  )
    view = (
      <Manual
        go={go}
        caseId={seg[1] && /^[\w-]+$/.test(seg[1]) ? seg[1] : undefined}
      />
    );
  else {
    const key = seg[0] ?? "";
    const [C, ok] = Object.hasOwn(P, key) ? P[key] : [Home, true];
    view = ok ? <C go={go} /> : <Home go={go} />;
  }
  void S;
  return (
    <StepUpProvider>
      <Shell route={seg[0] === "case" ? "/cases" : route} go={go}>
        <ErrorBoundary resetKey={route}>{view}</ErrorBoundary>
      </Shell>
      <Toaster />
    </StepUpProvider>
  );
}
