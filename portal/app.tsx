// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Top-level screen: boots the session, shows the sign-in flow until the user is fully authenticated, then routes hash URLs to the right page inside the shell.
 * @module app
 * @see docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: Keeps the signed-in user's profile and permission list in memory only; nothing is written to browser storage.
 * Access: Each route is gated by canOpen(), which reads the pages the server's page registry lists for the signed-in user; a route the user may not open falls back to Home. The server enforces the same permissions.
 */
import {safely} from '@/lib/safely';
import {flushSync} from 'react-dom';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useState,
  type ComponentType,
} from 'react';
import {
  S,
  api,
  loadMe,
  loadContext,
  canOpen,
  recheckSoon,
  recheckTrip,
  ApiError,
  signOut,
} from '@/lib/api';
import {StepUpProvider} from '@/lib/hooks';
import {Auth, signinMessage} from '@/components/app/auth';
import {toast} from 'sonner';
import {Shell} from '@/components/app/shell';
import {PolicyPackageImport} from '@/components/app/policy_package_import';
import {Button} from '@/components/ui/button';
import {ErrorBoundary} from '@/components/app/error_boundary';
import {Toaster} from '@/components/ui/sonner';
import {Loading, ErrorBox} from '@/components/app/bits';
import Home from '@/pages/home';
import Notifications from '@/pages/notifications';
import {canonicalRoutePath, MOVED_ROUTES} from '@/lib/route_aliases';

// Module-level declarations preserve component identity and reuse loaded code across visits.
const MyTasks = lazy(() => import('@/pages/my_tasks'));
const QaReviews = lazy(() => import('@/pages/qa_reviews'));
const QaFollowUp = lazy(() => import('@/pages/qa_follow_up'));
const QaAudits = lazy(() => import('@/pages/qa_audits'));
const Assurance = lazy(() => import('@/pages/assurance'));
const DocumentChecks = lazy(() => import('@/pages/document_checks'));
const SecurityNotices = lazy(() => import('@/pages/security_notices'));
const AccessReviews = lazy(() => import('@/pages/access_reviews'));
const QaFlagged = lazy(() => import('@/pages/qa_flagged'));
const PreApprovalChecks = lazy(() => import('@/pages/pre_approval_checks'));
const Cases = lazy(() => import('@/pages/cases'));
const CasePage = lazy(() => import('@/pages/case_page'));
const Review = lazy(() => import('@/pages/review'));
const Timeliness = lazy(() =>
  import('@/pages/prevent').then(m => ({default: m.Timeliness})),
);
const Unit = lazy(() =>
  import('@/pages/manage').then(m => ({default: m.Unit})),
);
const Transmit = lazy(() =>
  import('@/pages/manage').then(m => ({default: m.Transmit})),
);
const Insights = lazy(() =>
  import('@/pages/manage').then(m => ({default: m.Insights})),
);
const CorrectiveActions = lazy(() => import('@/pages/corrective_actions'));
const Disputes = lazy(() => import('@/pages/disputes'));
const QcDashboard = lazy(() => import('@/pages/qc_dashboard'));
const TrainingHub = lazy(() => import('@/pages/training_hub'));
const MyFindings = lazy(() => import('@/pages/my_findings'));
const Rules = lazy(() => import('@/pages/rules'));
const Board = lazy(() => import('@/pages/board'));
const Ops = lazy(() => import('@/pages/ops'));
const Alerts = lazy(() => import('@/pages/alerts'));
const Letters = lazy(() => import('@/pages/letters'));
const LanguageAccess = lazy(() => import('@/pages/language_access'));
const Hearings = lazy(() => import('@/pages/hearings'));
const Manual = lazy(() => import('@/pages/manual'));
const Staff = lazy(() => import('@/pages/staff'));
const BreakGlass = lazy(() => import('@/pages/break_glass'));
const AccessSettings = lazy(() => import('@/pages/access_settings'));
const SecondLookList = lazy(() => import('@/pages/second_look_list'));
const AiGovernancePage = lazy(() => import('@/pages/ai_governance'));
const EligibilitySystem = lazy(() => import('@/pages/eligibility_system'));
const CallCenter = lazy(() => import('@/pages/call_center'));
const Mailroom = lazy(() => import('@/pages/mailroom'));
const Configuration = lazy(() => import('@/pages/configuration'));
const Reports = lazy(() => import('@/pages/reports'));
const PaymentRate = lazy(() => import('@/pages/payment_rate'));
const Users = lazy(() =>
  import('@/pages/administration/accounts').then(m => ({default: m.Users})),
);
const Audit = lazy(() =>
  import('@/pages/administration/audit_log').then(m => ({default: m.Audit})),
);
const How = lazy(() =>
  import('@/pages/administration/access_explanation').then(m => ({
    default: m.How,
  })),
);
const Account = lazy(() =>
  import('@/pages/administration/my_account').then(m => ({default: m.Account})),
);
const Practice = lazy(() => import('@/pages/practice'));

/** The page path. A query such as `?tab=templates` stays in the address for the page itself and is not part of the route. */
const hashPath = () => location.hash.replace(/^#/, '').split('?')[0] || '/';
const homeFor = () => '/';
function RouteNotice({
  unavailable = false,
  go,
}: {
  unavailable?: boolean;
  go: (to: string) => void;
}) {
  const heading = unavailable
    ? 'You don’t have access to this page'
    : 'Page not found';
  return (
    <section className="usa-prose maxw-tablet">
      <h1>{heading}</h1>
      <p>
        {unavailable
          ? 'Your account is not allowed to open this page. Your access has not changed. Contact your agency administrator if you think you need access.'
          : 'We could not find a page at this address. Check the link or return to Home.'}
      </p>
      <a
        className="usa-button"
        href="#/"
        onClick={event => {
          event.preventDefault();
          go('/');
        }}
      >
        Return to Home
      </a>
    </section>
  );
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [route, setRoute] = useState(hashPath());
  const [bootErr, setBootErr] = useState('');
  const [policyMissing, setPolicyMissing] = useState(false);
  const [brandVersion, setBrandVersion] = useState(0);
  useEffect(() => {
    const updateBrand = () => setBrandVersion(version => version + 1);
    window.addEventListener('qc:public-config-updated', updateBrand);
    return () =>
      window.removeEventListener('qc:public-config-updated', updateBrand);
  }, []);
  const go = useCallback((to: string) => {
    const destination = to.startsWith('#') ? to.slice(1) : to;
    const current = location.hash.replace(/^#/, '') || '/';
    if (destination === current) return;
    const fromPath = hashPath();
    const toPath = destination.split('?')[0] || '/';
    const caseJourney =
      (fromPath === '/cases' && toPath.startsWith('/case/')) ||
      (fromPath.startsWith('/case/') && toPath === '/cases');
    const oldURL = location.href;
    history.pushState(
      caseJourney ? history.state : null,
      '',
      `${location.pathname}${location.search}#${destination}`,
    );
    window.dispatchEvent(
      new HashChangeEvent('hashchange', {oldURL, newURL: location.href}),
    );
  }, []);
  // Loads the session and context; state is set only when the promise settles, never during the effect that calls it.
  const boot = useCallback(
    () =>
      (async () => {
        const me = await loadMe();
        // DE-7.4: the hourly check with the State's sign-in is due; nothing is in progress yet, so go now.
        if (me.recheck?.due && recheckTrip()) return null;
        const full = !!(me.authenticated && me.stage === 'full');
        if (full) await loadContext();
        else {
          try {
            S.pub = await api('GET', '/api/config/public');
          } catch {
            /* the sign-in page works without it */
          }
        }
        return full;
      })().then(
        full => {
          // null: the page is leaving for the State's sign-in check, so it stays on the loading screen.
          if (full === null) return;
          if (full) {
            const message = signinMessage();
            if (message) toast.error(message);
          }
          setAuthed(full);
          setReady(true);
        },
        (e: unknown) => {
          setPolicyMissing(
            e instanceof ApiError &&
              ['no_parameters', 'invalid'].includes(e.code ?? '') &&
              S.me?.stage === 'full',
          );
          setAuthed(false);
          // A network failure throws a raw browser error ("Failed to fetch"); people see plain words instead.
          setBootErr(
            e instanceof ApiError && e.message
              ? e.message
              : 'The app could not connect to the server.',
          );
          setReady(true);
        },
      ),
    [],
  );
  useEffect(() => {
    void boot();
    const h = () => {
      const next = hashPath();
      // Within 10 minutes of the hourly sign-in check, a page change is the moment to take it: nothing is half typed.
      if (recheckSoon() && recheckTrip(next)) return;
      const doc = document as Document & {
        startViewTransition?: (cb: () => void) => {ready: Promise<void>};
      };
      // A short cross-fade of the page body; skipped when the browser lacks it or the user asked for less motion.
      if (
        !doc.startViewTransition ||
        matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        setRoute(next);
      else {
        const transition = doc.startViewTransition(() =>
          flushSync(() => setRoute(next)),
        );
        // A newer navigation may cancel only the cross-fade. The route still updates;
        // consume the visual ready rejection rather than producing an unhandled page error.
        void transition.ready.catch(() => undefined);
      }
    };
    const out = () => setAuthed(false);
    window.addEventListener('hashchange', h);
    window.addEventListener('popstate', h);
    window.addEventListener('qc:signed-out', out);
    return () => {
      window.removeEventListener('hashchange', h);
      window.removeEventListener('popstate', h);
      window.removeEventListener('qc:signed-out', out);
    };
  }, [boot]);
  useEffect(() => {
    const k0 = route.split('/').find(Boolean);
    if (k0 && Object.hasOwn(MOVED_ROUTES, k0))
      location.replace(
        `#/${MOVED_ROUTES[k0 as keyof typeof MOVED_ROUTES]}${route.slice(k0.length + 1)}${location.hash.includes('?') ? '?' + location.hash.split('?')[1] : ''}`,
      );
  }, [route, brandVersion]);
  useEffect(() => {
    const k = canonicalRoutePath(route).split('/').find(Boolean);
    // The page heading names the tab when the page has one (PageHead also sets it once data loads); the route name is the fallback.
    const brand = S.pub?.brand?.product || 'QC Platform';
    const h1 = document.querySelector('#main h1')?.textContent?.trim();
    // Before the heading renders, the menu label from the page registry names the tab, never the route key.
    const menu = S.me?.pages?.find(p => p.key === (k ?? ''))?.label;
    document.title = `${h1 || menu || brand} · ${brand}`;
    document.getElementById('main')?.focus();
  }, [route]);
  if (!ready) return <Loading />;
  if (bootErr && policyMissing)
    return (
      <main className="mx-auto w-full max-w-3xl p-4 md:p-8">
        <h1 className="mb-4 text-2xl font-bold">
          Policy setup needs attention
        </h1>
        <p role="alert" className="mb-4">
          {bootErr}
        </p>
        {S.me?.softwareOwner?.enabled ? (
          <PolicyPackageImport
            onInstalled={() => {
              setBootErr('');
              setPolicyMissing(false);
              setReady(false);
              void boot();
            }}
          />
        ) : (
          <p>
            Ask the software owner to install or review this agency’s policy
            rules before casework begins.
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          className="mt-4"
          onClick={() => {
            setBootErr('');
            setReady(false);
            void boot();
          }}
        >
          Check again
        </Button>
        <Button
          type="button"
          variant="link"
          className="mt-4"
          onClick={() => void signOut()}
        >
          Sign out
        </Button>
      </main>
    );
  if (bootErr)
    return (
      <div className="mx-auto max-w-md p-10">
        <ErrorBox
          e={{message: `${bootErr} Check your network.`}}
          retry={() => {
            setBootErr('');
            setReady(false);
            void boot();
          }}
        />
      </div>
    );
  if (!authed)
    return (
      <Auth
        onDone={safely(async () => {
          await boot();
          if (!location.hash) go(homeFor());
        })}
      />
    );

  if (S.me?.practice)
    return (
      <ErrorBoundary resetKey={route}>
        <Suspense fallback={<Loading />}>
          <Practice />
        </Suspense>
        <Toaster />
      </ErrorBoundary>
    );

  const resolvedRoute = canonicalRoutePath(route);
  const seg = resolvedRoute.split('/').filter(Boolean);
  /** The screen for each page key. Who may open it comes from the server's page registry, not from here. */
  const P: Record<string, ComponentType<{go: (to: string) => void}>> = {
    '': Home,
    'my-tasks': MyTasks,
    'qa-reviews': QaReviews,
    'qa-follow-up': QaFollowUp,
    'qa-flagged': QaFlagged,
    'pre-approval': PreApprovalChecks,
    'document-checks': DocumentChecks,
    'qa-audits': QaAudits,
    assurance: Assurance,
    cases: Cases,
    review: Review,
    timeliness: Timeliness,
    'unit-workload': Unit,
    transmittal: Transmit,
    results: Insights,
    disputes: Disputes,
    'corrective-actions': CorrectiveActions,
    notifications: Notifications,
    qc: QcDashboard,
    training: TrainingHub,
    'my-findings': MyFindings,
    rules: Rules,
    configuration: Configuration,
    reports: Reports,
    'payment-error-rate': PaymentRate,
    chat: Manual,
    board: Board,
    ops: Ops,
    alerts: Alerts,
    letters: Letters,
    manual: Manual,
    hearings: Hearings,
    'language-access': LanguageAccess,
    staff: Staff,
    access: AccessSettings,
    'second-look': SecondLookList,
    'ai-governance': AiGovernancePage,
    'eligibility-system': EligibilitySystem,
    emergency: BreakGlass,
    'security-notices': SecurityNotices,
    'access-reviews': AccessReviews,
    calls: CallCenter,
    mailroom: Mailroom,
    accounts: Users,
    audit: Audit,
    'how-it-works': How,
    account: Account,
  };
  let view;
  if (seg[0] === 'case') {
    if (!canOpen('case')) view = <RouteNotice unavailable go={go} />;
    else if (seg[1] && /^[\w-]+$/.test(seg[1]))
      view = <CasePage key={seg[1]} id={seg[1]} go={go} />;
    else view = <RouteNotice go={go} />;
  } else if (seg[0] === 'manual') {
    view = canOpen('manual') ? (
      <Manual
        go={go}
        caseId={seg[1] && /^[\w-]+$/.test(seg[1]) ? seg[1] : undefined}
      />
    ) : (
      <RouteNotice unavailable go={go} />
    );
  } else {
    const key = seg[0] ?? '';
    if (!Object.hasOwn(P, key)) view = <RouteNotice go={go} />;
    else if (!canOpen(key)) view = <RouteNotice unavailable go={go} />;
    else {
      const C = P[key];
      view = <C go={go} />;
    }
  }
  void S;
  return (
    <StepUpProvider>
      <Shell route={resolvedRoute} go={go}>
        <ErrorBoundary resetKey={resolvedRoute}>
          <Suspense key={resolvedRoute} fallback={<Loading />}>
            {view}
          </Suspense>
        </ErrorBoundary>
      </Shell>
      <Toaster />
    </StepUpProvider>
  );
}
