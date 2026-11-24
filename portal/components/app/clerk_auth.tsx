// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Branded Clerk routes, explicit linking controls, and cookie-only session exchange.
 * @module components/app/clerk_auth
 * @remarks
 * Data handled: Clerk SDK owns its cookies; QC authorization stays in the existing in-memory profile.
 * Access: public sign-in; linking appears only in the authenticated account screen.
 */
import {useEffect, useRef, useState, type ReactNode} from 'react';
import {ClerkProvider, SignIn, SignUp, useClerk, useUser} from '@clerk/react';
import {publishableKeyFromHost} from '@clerk/react/internal';
import {shadcn} from '@clerk/themes';
import {Switch, Route, Router as WouterRouter, useLocation} from 'wouter';
import {api, ApiError, S, registerClerkSignOut} from '@/lib/api';
import {useApi, useStepUp} from '@/lib/hooks';
import {Button} from '@/components/ui/button';
import {SignInFrame} from './sign_in_frame';

declare global {
  interface ImportMetaEnv {
    readonly VITE_CLERK_PUBLISHABLE_KEY?: string;
    readonly VITE_CLERK_PROXY_URL?: string;
  }
}

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
export const clerkClientConfigured = !!import.meta.env
  .VITE_CLERK_PUBLISHABLE_KEY;
const enabled = clerkClientConfigured;

const appearance = {
  theme: shadcn,
  cssLayerName: 'clerk',
  options: {
    logoPlacement: 'inside' as const,
    logoLinkUrl: basePath || '/',
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: 'var(--color-action)',
    colorForeground: 'var(--color-text)',
    colorMutedForeground: 'var(--color-text-muted)',
    colorBackground: 'var(--color-surface)',
    colorInput: 'var(--color-surface)',
    colorInputForeground: 'var(--color-text)',
    colorDanger: 'var(--color-error)',
    colorNeutral: 'var(--color-text)',
    fontFamily: 'var(--design-font-body)',
    borderRadius: 'var(--radius)',
  },
  elements: {
    rootBox: 'w-full flex justify-center',
    cardBox:
      'bg-card text-card-foreground rounded-md w-[440px] max-w-full overflow-hidden',
    card: '!shadow-none !border-0 !bg-transparent !rounded-none',
    footer: '!shadow-none !border-0 !bg-transparent !rounded-none',
    headerTitle: 'text-foreground',
    headerSubtitle: 'text-muted-foreground',
    socialButtonsBlockButtonText: 'text-foreground',
    formFieldLabel: 'text-foreground',
    footerActionLink: 'text-primary underline',
    footerActionText: 'text-muted-foreground',
    dividerText: 'text-muted-foreground',
    identityPreviewEditButton: 'text-primary underline',
    formFieldSuccessText: 'text-ok',
    alertText: 'text-bad',
  },
};

function SessionLifecycle() {
  const clerk = useClerk();
  const previous = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    registerClerkSignOut(() => clerk.signOut({redirectUrl: basePath || '/'}));
    const off = clerk.addListener(({user}) => {
      const id = user?.id ?? null;
      if (previous.current !== undefined && previous.current !== id) {
        S.me = null;
        S.csrf = null;
        S.ref = null;
        window.dispatchEvent(new Event('qc:signed-out'));
      }
      previous.current = id;
    });
    return () => {
      off();
      registerClerkSignOut(null);
    };
  }, [clerk]);
  return null;
}

function ClerkEntryFrame({children}: {children: ReactNode}) {
  const {data} = useApi<NonNullable<typeof S.pub>>('/api/config/public');
  return (
    <SignInFrame
      product={data?.brand?.product}
      agency={data?.brand?.agency}
      logoUrl={data?.brand?.logoUrl}
    >
      {children}
    </SignInFrame>
  );
}

function ProviderRoutes({children}: {children: ReactNode}) {
  const [, setLocation] = useLocation();
  const publicConfig = useApi<NonNullable<typeof S.pub>>('/api/config/public');
  const brand = publicConfig.data?.brand;
  const product = brand?.product?.length ? brand.product : 'QC Platform';
  const clerkPubKey = publishableKeyFromHost(
    window.location.hostname,
    import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
  );
  const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
  const stripBase = (path: string) =>
    basePath && path.startsWith(basePath)
      ? path.slice(basePath.length) || '/'
      : path;
  const page = (signup: boolean) => (
    <ClerkEntryFrame>
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold">{product} secure sign-in</h1>
        <p className="text-muted-foreground">
          For authorized staff. Creating a Clerk account does not grant{' '}
          {product} access or ownership. Existing accounts must be explicitly
          linked.
        </p>
        {signup ? (
          <SignUp
            routing="path"
            path={`${basePath}/sign-up`}
            signInUrl={`${basePath}/sign-in`}
            forceRedirectUrl="/"
          />
        ) : (
          <SignIn
            routing="path"
            path={`${basePath}/sign-in`}
            signUpUrl={`${basePath}/sign-up`}
            forceRedirectUrl="/"
          />
        )}
        <a className="usa-link" href="/">
          Return to {product} sign-in options
        </a>
      </div>
    </ClerkEntryFrame>
  );
  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={{
        ...appearance,
        options: {
          ...appearance.options,
          logoImageUrl: brand?.logoUrl
            ? new URL(brand.logoUrl, window.location.origin).toString()
            : appearance.options.logoImageUrl,
        },
      }}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: {
          start: {
            title: `Sign in to ${product}`,
            subtitle: 'Continue with your linked staff identity',
          },
        },
        signUp: {
          start: {
            title: 'Create a sign-in identity',
            subtitle: 'Platform access requires an explicit account link',
          },
        },
      }}
      routerPush={to => setLocation(stripBase(to))}
      routerReplace={to => setLocation(stripBase(to), {replace: true})}
    >
      <SessionLifecycle />
      <Switch>
        <Route path="/sign-in/*?">{page(false)}</Route>
        <Route path="/sign-up/*?">{page(true)}</Route>
        <Route>{children}</Route>
      </Switch>
    </ClerkProvider>
  );
}

export function ClerkRoot({children}: {children: ReactNode}) {
  if (!enabled) return children;
  return (
    <WouterRouter base={basePath}>
      <ProviderRoutes>{children}</ProviderRoutes>
    </WouterRouter>
  );
}

/** Mount only in the public first-factor screen; never silently switch an existing QC session. */
function SignInControl({onDone}: {onDone: () => void}) {
  const {isLoaded, isSignedIn} = useUser();
  const product = S.pub?.brand?.product?.length
    ? S.pub.brand.product
    : 'QC Platform';
  const [message, setMessage] = useState('');
  const attempted = useRef(false);
  useEffect(() => {
    if (!isLoaded || !isSignedIn || attempted.current) return;
    attempted.current = true;
    void (async () => {
      const me = await api<{authenticated: boolean}>('GET', '/api/auth/me');
      if (!me.authenticated) {
        const s = await api<{csrf: string}>(
          'POST',
          '/api/auth/clerk/session',
          {},
        );
        S.csrf = s.csrf;
      }
      onDone();
    })().catch(e => setMessage((e as Error).message));
  }, [isLoaded, isSignedIn, onDone]);
  return (
    <div className="my-4 space-y-3">
      <a className="usa-button" href="/sign-in">
        Sign in with Clerk
      </a>
      <p className="text-sm text-muted-foreground">
        Clerk verifies your identity. {product} access and roles remain managed
        by your agency; a new Clerk identity does not create an account or grant
        access.
      </p>
      {message && <p role="status">{message}</p>}
      {message && (
        <p>
          After signing in below, open My account and explicitly link this
          identity to your existing QC Platform account.
        </p>
      )}
    </div>
  );
}
export function ClerkSignIn({onDone}: {onDone: () => void}) {
  return enabled && S.pub?.clerkEnabled ? (
    <SignInControl onDone={onDone} />
  ) : null;
}

function IdentityControl() {
  const {user} = useUser();
  const product = S.pub?.brand?.product?.length
    ? S.pub.brand.product
    : 'QC Platform';
  const [linked, setLinked] = useState<boolean | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const stepUp = useStepUp();
  useEffect(() => {
    void api<{linked: boolean}>('GET', '/api/auth/clerk/link')
      .then(r => setLinked(r.linked))
      .catch(e => setMessage((e as Error).message));
  }, []);
  return (
    <section
      className="mb-4 space-y-3 rounded-md border p-4"
      aria-label="Clerk identity"
    >
      <h2 className="text-lg font-semibold">Clerk sign-in</h2>
      <p>
        Your {product} roles, password and passkeys stay unchanged. Linking
        requires your current platform MFA.
      </p>
      {linked ? (
        <p>
          Clerk identity linked. Future Clerk sign-ins still require your
          platform second sign-in step.
        </p>
      ) : user ? (
        <>
          <p>
            Link Clerk identity{' '}
            {user.primaryEmailAddress?.emailAddress ?? user.id} to{' '}
            {S.me?.user?.email}?
          </p>
          <Button
            disabled={busy || linked === null}
            onClick={() =>
              void (async () => {
                setBusy(true);
                try {
                  await stepUp(() => api('POST', '/api/auth/clerk/link', {}));
                  setLinked(true);
                  setMessage(
                    'Identity linked. Your existing credentials were preserved.',
                  );
                } catch (e) {
                  setMessage(
                    e instanceof ApiError
                      ? e.message
                      : 'Could not link this identity. Try again.',
                  );
                } finally {
                  setBusy(false);
                }
              })()
            }
          >
            Link this Clerk identity
          </Button>
        </>
      ) : (
        <a className="usa-link" href="/sign-in">
          Sign in to Clerk, then return to My account to link
        </a>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
export function ClerkIdentityPanel() {
  return enabled && S.pub?.clerkEnabled ? <IdentityControl /> : null;
}
