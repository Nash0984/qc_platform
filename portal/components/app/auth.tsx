// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Sign-in screens, which send one sign-in step at a time: the agency sign-in buttons and the message when a return from the agency's sign-in fails, email and password, setting your own password first when an agency administrator set the one you signed in with (with the agency's password rules), passkey or security key registration and use, and the authenticator app code for the roles the agency allows it. A person who lost their key is told to ask their security manager for a sign-in reset.
 * @module components/app/auth
 * @see docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: Shows the public sandbox's sample sign-in emails and their public password when the server sends them (auth.showSampleSignIns). Collects email, password, a new password typed twice and a 6-digit code, and shows the authenticator QR code and secret once. All are sent to the server over the API and none are stored in the browser; the password field is masked.
 * Access: none - pre-login screen; the server stages the session pending, enroll, then full.
 */
import {useEffect, useEffectEvent, useState, type ReactNode} from 'react';
import {
  api,
  signOut,
  S,
  passkeyAuth,
  passkeyRegister,
  roleName,
  type Me,
  type PasswordRules,
} from '@/lib/api';
import {Button} from '@/components/ui/button';
import {Form, Actions, TextField, useCheck} from '@/components/app/form';
import {KeyRound} from 'lucide-react';
import {ClerkSignIn, clerkClientConfigured} from './clerk_auth';
import {PasskeyHelp} from './passkey_help';
import {SignInFrame} from './sign_in_frame';

/** Plain messages for a failed return from the agency's sign-in. The server sends only a short code (?signin=...), never its own text. */
const SIGNIN_FAILED: Record<string, string> = {
  idp_refused:
    "Your agency sign-in did not let you in. If you think that is wrong, ask your agency's help desk.",
  bad_state:
    'Your sign-in took too long, or it started in a different browser. Select the sign-in button to try again.',
  saml_invalid:
    "Your agency sign-in sent an answer this system could not check. Try again. If it happens again, tell your agency's help desk.",
  disabled: 'Your account is turned off. Contact your administrator.',
  no_role:
    'Your sign-in groups do not give you a role in this system. Contact your administrator.',
  no_account:
    'Your account is not set up for this system. Contact your administrator.',
  identity_in_use:
    'That sign-in is linked to a different account. Contact your administrator.',
  failed:
    'Sign-in did not work. Try again. If it happens again, contact your administrator.',
};
/** Reads and removes ?signin=... so a reload does not show the message again. */
function signinMessage(): string {
  const code = new URLSearchParams(location.search).get('signin');
  if (!code) return '';
  history.replaceState(null, '', location.pathname + location.hash);
  return SIGNIN_FAILED[code] ?? SIGNIN_FAILED.failed;
}

type Stage = 'signin' | 'password' | 'enroll' | 'verify';
const Frame = ({children}: {children: ReactNode}) => (
  <SignInFrame product={S.pub?.brand?.product} agency={S.pub?.brand?.agency}>
    {children}
    <PasskeyHelp />
  </SignInFrame>
);

/** The note above the public sandbox's sample sign-ins. */
const SAMPLE_NOTE =
  'These sign-ins open invented cases only. After you sign in, the site asks you to add a passkey.';

export function Auth({onDone}: {onDone: () => void}) {
  const [stage, setStage] = useState<Stage>('signin');
  const [err, setErr] = useState('');
  const [providerErr] = useState(signinMessage);
  const [em, setEm] = useState('');
  const [pw, setPw] = useState('');
  const [code, setCode] = useState('');
  const [enroll, setEnroll] = useState<{qr: string; secret: string} | null>(
    null,
  );
  // Every account uses a passkey or security key unless the agency lets all of its roles use app codes (auth.mfa.appCodeRoles).
  const [keyOnly, setKeyOnly] = useState(false);
  /** Set while the person must choose their own password (an administrator set the one they signed in with); the agency's rules from the server. */
  const [rules, setRules] = useState<PasswordRules | null>(null);
  const [cur, setCur] = useState('');
  const [npw, setNpw] = useState('');
  const [npw2, setNpw2] = useState('');
  const go = (st: string, ko = false, mustChange?: PasswordRules | null) => {
    setKeyOnly(ko);
    if (mustChange) {
      setRules(mustChange);
      setStage('password');
      return;
    }
    if (st === 'full') onDone();
    else if (st === 'enroll') {
      if (ko) setStage('enroll');
      else void startEnroll();
    } else setStage('verify');
  };
  // One sign-in step at a time: a second click on Sign in, a code button or a passkey button while one is sending is ignored.
  // Each click is its own browser event, and React re-renders between them, so the second click sees busy.
  const [busy, setBusy] = useState(false);
  const wrap = async (f: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setErr('');
    try {
      await f();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  async function startEnroll() {
    try {
      setEnroll(
        await api<{qr: string; secret: string}>(
          'POST',
          '/api/auth/mfa/totp/enroll/start',
          {},
        ),
      );
      setStage('enroll');
    } catch (e) {
      setErr((e as Error).message);
      setStage('enroll');
    }
  }
  // Read on mount only; the event reads the newest `go` (React 19.2 useEffectEvent).
  const onMe = useEffectEvent((me: Me) => {
    if (me.authenticated)
      go(
        me.stage!,
        !!me.keyOnly,
        me.mustChangePassword ? (me.passwordRules ?? null) : null,
      );
  });
  useEffect(() => {
    (async () => {
      const me = await api<Me>('GET', '/api/auth/me');
      if (me.csrf) S.csrf = me.csrf;
      onMe(me);
    })().catch(() => {});
  }, []);

  const chkIn = useCheck([
    ['em', /.+@.+/.test(em.trim()), 'Enter your email address'],
    ['pw', pw.length > 0, 'Enter your password'],
  ]);
  const minLen = rules?.minLength ?? 0;
  const chkPw = useCheck([
    ['cur', cur.length > 0, 'Enter the password you signed in with'],
    [
      'npw',
      npw.length >= minLen,
      `Enter a new password of at least ${minLen} characters`,
    ],
    ['npw2', npw2 === npw, 'Enter the same new password twice'],
  ]);
  const chkOtp = useCheck([
    [
      'code',
      /^\d{6}$/.test(code.trim()),
      'Enter the 6-digit code from your app',
    ],
  ]);
  const Err = () =>
    err ? (
      <div role="alert" className="usa-alert usa-alert--error usa-alert--slim">
        <div className="usa-alert__body">
          <p className="usa-alert__text">{err}</p>
        </div>
      </div>
    ) : null;
  const Otp = () => (
    <TextField
      label="6-digit code"
      id={chkOtp.id('code')}
      error={chkOtp.err('code')}
      hint="The code changes about every 30 seconds."
      value={code}
      onChange={e => setCode(e.target.value)}
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={6}
    />
  );

  if (stage === 'signin') {
    // Who may use a platform-held password is the deployment's choice (auth.localSignIn): demo lets any local account in; break_glass_only keeps the form behind a disclosure for the break-glass administrator; off hides it.
    const mode: 'off' | 'break_glass_only' | 'demo' =
      S.pub?.localSignIn ?? 'break_glass_only';
    const clerkIsPrimary = !!S.pub?.clerkEnabled && clerkClientConfigured;
    const clerkConfigurationMismatch =
      !!S.pub?.clerkEnabled && !clerkClientConfigured;
    const providers = S.pub?.providers ?? [];
    const providerButtons = providers.map(p => (
      <Button
        key={p.id}
        variant={mode === 'demo' ? 'outline' : 'default'}
        className="mt-3 w-full"
        asChild
      >
        <a
          href={`/api/auth/${p.type}/${p.id}/${p.type === 'oidc' ? 'start' : 'login'}`}
        >
          Sign in with {p.label}
        </a>
      </Button>
    ));
    const passwordForm = (
      <Form
        check={chkIn}
        onSubmit={chkIn.submit(() =>
          wrap(async () => {
            const r = await api<{
              csrf: string;
              stage: string;
              keyOnly?: boolean;
              mustChangePassword?: boolean;
              passwordRules?: PasswordRules;
            }>('POST', '/api/auth/login', {
              email: em.trim(),
              password: pw,
            });
            S.csrf = r.csrf;
            if (r.mustChangePassword) setCur(pw);
            go(
              r.stage,
              !!r.keyOnly,
              r.mustChangePassword ? (r.passwordRules ?? null) : null,
            );
          }),
        )}
      >
        {Err()}
        <TextField
          label="Email"
          id={chkIn.id('em')}
          error={chkIn.err('em')}
          value={em}
          onChange={e => setEm(e.target.value)}
          autoComplete="username"
          inputMode="email"
          autoFocus={mode === 'demo'}
        />
        <TextField
          label="Password"
          id={chkIn.id('pw')}
          error={chkIn.err('pw')}
          type="password"
          value={pw}
          onChange={e => setPw(e.target.value)}
          autoComplete="current-password"
        />
        <Actions>
          <Button className="w-full" type="submit" aria-disabled={busy}>
            Sign in
          </Button>
        </Actions>
      </Form>
    );
    // The public sandbox lists its sample sign-ins (auth.showSampleSignIns); a Use button fills in the form, and the visitor still presses Sign in.
    const samples = mode === 'demo' ? S.pub?.sampleSignIns : undefined;
    const samplePanel = samples && samples.accounts.length > 0 && (
      <section
        aria-labelledby="sample-sign-ins"
        className="usa-summary-box mb-6"
      >
        <div className="usa-summary-box__body">
          <h2
            id="sample-sign-ins"
            className="usa-summary-box__heading text-lg font-semibold"
          >
            Try it with a sample sign-in
          </h2>
          <p className="mt-1 text-sm">{SAMPLE_NOTE}</p>
          <p className="mt-2 text-sm">
            Password: <code className="font-mono">{samples.password}</code>
          </p>
          <ul className="mt-3 space-y-2">
            {samples.accounts.map(a => (
              <li
                key={a.email}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span className="flex flex-col">
                  <span className="font-semibold">{roleName(a.role)}</span>
                  <span className="break-all text-sm text-muted-foreground">
                    {a.email}
                  </span>
                </span>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  aria-label={`Use the ${roleName(a.role)} sign-in`}
                  onClick={() => {
                    setEm(a.email);
                    setPw(samples.password);
                  }}
                >
                  Use
                </Button>
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
    const noProvider = providers.length === 0 &&
      !S.pub?.clerkEnabled &&
      mode !== 'demo' && (
        <div className="usa-alert usa-alert--warning usa-alert--slim">
          <div className="usa-alert__body">
            <p className="usa-alert__text">
              Your agency's sign-in is not set up yet. Ask your agency
              administrator.
            </p>
          </div>
        </div>
      );
    return (
      <Frame>
        {S.pub?.brand?.logoUrl && (
          <img
            src={S.pub.brand.logoUrl}
            alt={`${S.pub.brand.agency} logo`}
            className="mb-4 max-h-16 max-w-full"
          />
        )}
        <h1 className="text-3xl font-semibold">
          {S.pub?.brand?.product || 'QC Platform'}
        </h1>
        <p className="mt-1 mb-6 text-muted-foreground">
          {clerkIsPrimary
            ? 'Sign in with Clerk to continue.'
            : mode === 'demo'
              ? 'Sign in to continue.'
              : 'Sign in with your agency account.'}
        </p>
        {providerErr && (
          <div
            role="alert"
            className="usa-alert usa-alert--error usa-alert--slim mb-4"
          >
            <div className="usa-alert__body">
              <p className="usa-alert__text">{providerErr}</p>
            </div>
          </div>
        )}
        {clerkConfigurationMismatch && (
          <div
            role="alert"
            className="usa-alert usa-alert--warning usa-alert--slim mb-4"
          >
            <div className="usa-alert__body">
              <p className="usa-alert__text">
                Clerk sign-in is unavailable in this page. Use another sign-in
                method below, if shown, or contact the platform team.
              </p>
            </div>
          </div>
        )}
        <ClerkSignIn
          onDone={() => {
            void api<Me>('GET', '/api/auth/me')
              .then(me => {
                if (me.csrf) S.csrf = me.csrf;
                if (me.authenticated)
                  go(
                    me.stage!,
                    !!me.keyOnly,
                    me.mustChangePassword ? (me.passwordRules ?? null) : null,
                  );
              })
              .catch(e => setErr((e as Error).message));
          }}
        />
        {!clerkIsPrimary && samplePanel}
        {!clerkIsPrimary && mode === 'demo' && passwordForm}
        {!clerkIsPrimary && noProvider}
        {!clerkIsPrimary && providerButtons}
        {clerkIsPrimary &&
          (providers.length > 0 ||
            mode === 'demo' ||
            mode === 'break_glass_only' ||
            (mode === 'off' && S.pub?.ownerLocalSignIn)) && (
            <details className="mt-5 border-t pt-3 text-sm">
              <summary className="min-h-11 cursor-pointer py-2 font-semibold text-muted-foreground">
                Other sign-in methods
              </summary>
              <p className="mb-3 text-muted-foreground">
                Use these only if your agency has directed you to a different
                sign-in method. Your QC Platform account and assigned roles
                remain the same.
              </p>
              {providerButtons}
              {mode === 'demo' && (
                <>
                  <p className="mb-2 mt-4 font-semibold">
                    Local demo credentials
                  </p>
                  {passwordForm}
                </>
              )}
              {(mode === 'break_glass_only' ||
                (mode === 'off' && S.pub?.ownerLocalSignIn)) && (
                <details className="mt-4 border-t pt-3">
                  <summary className="min-h-11 cursor-pointer py-2 font-semibold">
                    {S.pub?.ownerLocalSignIn
                      ? 'Software owner or emergency administrator'
                      : 'Emergency administrator'}
                  </summary>
                  <p className="mb-2 mt-2 text-muted-foreground">
                    {S.pub?.ownerLocalSignIn
                      ? 'For the operator-assigned software owner or approved emergency administrator. A passkey or security key is required; use is logged.'
                      : 'For emergencies only. Two people must approve before this account works, and every use is logged.'}
                  </p>
                  {passwordForm}
                </details>
              )}
            </details>
          )}
        {!clerkIsPrimary &&
          (mode === 'break_glass_only' ||
            (mode === 'off' && S.pub?.ownerLocalSignIn)) && (
            <details
              className="mt-8 border-t pt-4 text-sm"
              open={providers.length === 0 || !!err}
            >
              <summary className="cursor-pointer text-muted-foreground">
                {mode === 'off' && S.pub?.ownerLocalSignIn
                  ? 'Software owner or emergency administrator sign-in'
                  : 'Emergency administrator sign-in'}
              </summary>
              <p className="mt-2 mb-2 text-muted-foreground">
                {S.pub?.ownerLocalSignIn
                  ? 'For the operator-assigned software owner, or the approved emergency administrator. A passkey or security key is required; use is logged.'
                  : 'For emergencies only. Two people must approve before this account works, and every use is logged.'}
              </p>
              {passwordForm}
            </details>
          )}
        {mode === 'off' && !S.pub?.ownerLocalSignIn && Err()}
      </Frame>
    );
  }
  if (stage === 'password')
    return (
      <Frame>
        <h1 className="text-2xl font-semibold">Set your own password</h1>
        <p className="mt-1 mb-4 text-muted-foreground">
          An administrator set the password you signed in with. Choose your own
          before you go on. Then you set up your second sign-in step.
        </p>
        <ul className="mb-4 list-disc pl-5 text-sm">
          <li>Use at least {minLen} characters.</li>
          {rules?.denyCommon && <li>Do not use common words or patterns.</li>}
          <li>Do not use the name in your email address.</li>
          <li>Do not reuse the password an administrator gave you.</li>
        </ul>
        <Form
          check={chkPw}
          onSubmit={chkPw.submit(() =>
            wrap(async () => {
              const r = await api<{stage: string}>(
                'POST',
                '/api/auth/password',
                {currentPassword: cur, newPassword: npw},
              );
              setCur('');
              setNpw('');
              setNpw2('');
              setRules(null);
              go(r.stage, keyOnly);
            }),
          )}
        >
          {Err()}
          <TextField
            label="Password you signed in with"
            id={chkPw.id('cur')}
            error={chkPw.err('cur')}
            type="password"
            value={cur}
            onChange={e => setCur(e.target.value)}
            autoComplete="current-password"
          />
          <TextField
            label="New password"
            id={chkPw.id('npw')}
            error={chkPw.err('npw')}
            type="password"
            value={npw}
            onChange={e => setNpw(e.target.value)}
            autoComplete="new-password"
          />
          <TextField
            label="New password again"
            id={chkPw.id('npw2')}
            error={chkPw.err('npw2')}
            type="password"
            value={npw2}
            onChange={e => setNpw2(e.target.value)}
            autoComplete="new-password"
          />
          <Actions>
            <Button className="w-full" type="submit">
              Save my password
            </Button>
          </Actions>
        </Form>
        <Button
          variant="link"
          className="mt-2"
          onClick={() => {
            void signOut().finally(() => setStage('signin'));
          }}
        >
          Sign out and go back
        </Button>
      </Frame>
    );
  const passkeyEnroll = (
    <Button
      variant={keyOnly ? 'default' : 'outline'}
      className="mt-2 w-full"
      aria-disabled={busy}
      onClick={() =>
        wrap(async () => {
          await passkeyRegister('Passkey');
          onDone();
        })
      }
    >
      <KeyRound className="mr-2 h-4 w-4" />
      {keyOnly
        ? 'Register a passkey or security key'
        : 'Set up a security key or passkey'}
    </Button>
  );
  if (stage === 'enroll' && keyOnly)
    return (
      <Frame>
        <h1 className="text-2xl font-semibold">
          Register a passkey or security key
        </h1>
        <p className="mt-1 mb-4 text-muted-foreground">
          Your second sign-in step is a passkey or a security key. You can use a
          passkey saved on your phone or computer. Authenticator app codes are
          not accepted.
        </p>
        {Err()}
        {passkeyEnroll}
      </Frame>
    );
  if (stage === 'enroll')
    return (
      <Frame>
        <h1 className="text-2xl font-semibold">
          Set up your second sign-in step
        </h1>
        <p className="mt-1 mb-4 text-muted-foreground">
          To see case data, you need an authenticator app or a security key.
          Scan the code, then enter the 6-digit code the app shows.
        </p>
        {enroll && (
          <>
            <img
              src={enroll.qr}
              alt="QR code for your authenticator app"
              width={176}
              height={176}
              className="rounded-md border bg-paper p-2"
            />
            <details className="mt-2 text-sm text-muted-foreground">
              <summary className="min-h-11 cursor-pointer py-2">
                Can't scan the code? Type the key instead
              </summary>
              <p className="mono mt-1 break-all">{enroll.secret}</p>
            </details>
          </>
        )}
        <Form
          className="mt-4"
          check={chkOtp}
          onSubmit={chkOtp.submit(() =>
            wrap(async () => {
              await api('POST', '/api/auth/mfa/totp/enroll/confirm', {
                code: code.trim(),
              });
              onDone();
            }),
          )}
        >
          {Err()}
          {enroll && Otp()}
          <Actions>
            <Button className="w-full" type="submit" aria-disabled={busy}>
              Confirm code
            </Button>
          </Actions>
        </Form>
        {passkeyEnroll}
      </Frame>
    );
  if (keyOnly)
    return (
      <Frame>
        <h1 className="text-2xl font-semibold">
          Use your passkey or security key
        </h1>
        <p className="mt-1 mb-4 text-muted-foreground">
          Your second sign-in step is a passkey or a security key. Lost it? Ask
          your security manager to reset your sign-in. Then sign in again and
          register a new one.
        </p>
        {Err()}
        <Button
          className="mt-2 w-full"
          aria-disabled={busy}
          onClick={() =>
            wrap(async () => {
              await passkeyAuth('login');
              onDone();
            })
          }
        >
          <KeyRound className="mr-2 h-4 w-4" />
          Use a passkey or security key
        </Button>
        <Button
          variant="link"
          className="mt-2"
          onClick={() => signOut().finally(() => setStage('signin'))}
        >
          Sign out and go back
        </Button>
      </Frame>
    );
  return (
    <Frame>
      <h1 className="text-2xl font-semibold">Enter your code</h1>
      <p className="mt-1 mb-4 text-muted-foreground">
        Open your authenticator app and enter the current 6-digit code.
      </p>
      <Form
        check={chkOtp}
        onSubmit={chkOtp.submit(() =>
          wrap(async () => {
            await api('POST', '/api/auth/mfa/verify', {code: code.trim()});
            onDone();
          }),
        )}
      >
        {Err()}
        {Otp()}
        <Actions>
          <Button className="w-full" type="submit" aria-disabled={busy}>
            Verify code
          </Button>
        </Actions>
      </Form>
      <Button
        variant="outline"
        className="mt-2 w-full"
        aria-disabled={busy}
        onClick={() =>
          wrap(async () => {
            await passkeyAuth('login');
            onDone();
          })
        }
      >
        <KeyRound className="mr-2 h-4 w-4" />
        Use a security key or passkey
      </Button>
      <p className="mt-3 text-sm text-muted-foreground">
        Lost your app or key? Ask your security manager to reset your sign-in.
      </p>
      <div className="mt-2 flex flex-wrap gap-x-6">
        <Button
          variant="link"
          onClick={() =>
            signOut().finally(() => {
              setCode('');
              setStage('signin');
            })
          }
        >
          Back to sign in
        </Button>
      </div>
    </Frame>
  );
}
