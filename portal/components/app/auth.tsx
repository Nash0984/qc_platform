// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Sign-in screens: the State sign-in buttons and the message when a return from the State's sign-in fails, email and password, authenticator or passkey enrollment, one-time code check, recovery code, and the one-time display of new recovery codes.
 * @module components/app/auth
 * @see docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: Collects email, password, 6-digit code and recovery codes, and shows the authenticator QR code and secret and the recovery codes once. All are sent to the server over the API and none are stored in the browser; the password field is masked.
 * Access: none - pre-login screen; the server stages the session pending, enroll, then full.
 */
import {useEffect, useState, type ReactNode} from 'react';
import {api, S, passkeyAuth, passkeyRegister, type Me} from '@/lib/api';
import {Button} from '@/components/ui/button';
import {Form, Actions, TextField, useCheck} from '@/components/app/form';
import {KeyRound, ShieldCheck} from 'lucide-react';

/** Plain messages for a failed return from the State's sign-in. The server sends only a short code (?signin=...), never its own text. */
const SIGNIN_FAILED: Record<string, string> = {
  idp_refused:
    "Your State sign-in did not let you in. If you think that is wrong, ask your State's help desk.",
  bad_state:
    'Your sign-in took too long, or it started in a different browser. Select the sign-in button to try again.',
  saml_invalid:
    "Your State sign-in sent an answer this system could not check. Try again. If it happens again, tell your State's help desk.",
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

type Stage = 'signin' | 'enroll' | 'verify' | 'recovery' | 'codes';
const Frame = ({children}: {children: ReactNode}) => (
  <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
    <aside className="relative hidden flex-col justify-between overflow-hidden bg-rail p-10 text-rail-fg lg:flex">
      <img
        src="/login-plate.png"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-40"
      />
      <div className="relative flex items-center gap-2 text-sm font-semibold">
        <ShieldCheck className="h-5 w-5" />
        {S.pub?.brand?.product}
      </div>
      <div className="relative">
        <p className="serif max-w-md text-4xl leading-tight">
          Every review, decision and clearance is recorded and tied to its
          source.
        </p>
      </div>
      <p className="relative text-xs opacity-80">
        {S.pub?.brand?.agency ? `${S.pub.brand.agency}. ` : ''}For authorized
        staff only. All activity is recorded.
      </p>
    </aside>
    <main className="flex items-center px-6 py-10 sm:px-12">
      <div className="w-full max-w-sm">{children}</div>
    </main>
  </div>
);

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
  const [codes, setCodes] = useState<string[]>([]);
  // Key-only accounts (the break-glass administrator, and roles the State lists) use a passkey or security key, never an app code or recovery code.
  const [keyOnly, setKeyOnly] = useState(false);
  const go = (st: string, ko = false) => {
    setKeyOnly(ko);
    if (st === 'full') onDone();
    else if (st === 'enroll') {
      if (ko) setStage('enroll');
      else void startEnroll();
    } else setStage('verify');
  };
  const wrap = async (f: () => Promise<void>) => {
    setErr('');
    try {
      await f();
    } catch (e) {
      setErr((e as Error).message);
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
  useEffect(() => {
    (async () => {
      const me = await api<Me>('GET', '/api/auth/me');
      if (me.csrf) S.csrf = me.csrf;
      if (me.authenticated) go(me.stage!, !!me.keyOnly);
    })().catch(() => {});
  }, []);

  const chkIn = useCheck([
    ['em', /.+@.+/.test(em.trim()), 'Enter your email address'],
    ['pw', pw.length > 0, 'Enter your password'],
  ]);
  const chkOtp = useCheck([
    [
      'code',
      /^\d{6}$/.test(code.trim()),
      'Enter the 6-digit code from your app',
    ],
  ]);
  const chkRec = useCheck([
    ['rc', code.trim().length > 0, 'Enter one of your recovery codes'],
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
      autoFocus
    />
  );

  if (stage === 'signin') {
    // Who may use a platform-held password is the deployment's choice (auth.localSignIn): demo lets any local account in; break_glass_only keeps the form behind a disclosure for the break-glass administrator; off hides it.
    const mode: 'off' | 'break_glass_only' | 'demo' =
      S.pub?.localSignIn ?? 'break_glass_only';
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
            }>('POST', '/api/auth/login', {
              email: em.trim(),
              password: pw,
            });
            S.csrf = r.csrf;
            go(r.stage, !!r.keyOnly);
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
          <Button className="w-full" type="submit">
            Sign in
          </Button>
        </Actions>
      </Form>
    );
    const noProvider = providers.length === 0 && mode !== 'demo' && (
      <div className="usa-alert usa-alert--warning usa-alert--slim">
        <div className="usa-alert__body">
          <p className="usa-alert__text">
            Your State's sign-in is not set up yet. Ask your system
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
          {mode === 'demo'
            ? 'Sign in to continue.'
            : 'Sign in with your State account.'}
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
        {mode === 'demo' ? (
          <>
            {passwordForm}
            {providerButtons}
          </>
        ) : (
          <>
            {noProvider}
            {providerButtons}
          </>
        )}
        {mode === 'break_glass_only' && (
          <details
            className="mt-8 border-t pt-4 text-sm"
            open={providers.length === 0 || !!err}
          >
            <summary className="cursor-pointer text-muted-foreground">
              Emergency administrator sign-in
            </summary>
            <p className="mt-2 mb-2 text-muted-foreground">
              For emergencies only. Two people must approve before this account
              works, and every use is logged.
            </p>
            {passwordForm}
          </details>
        )}
        {mode === 'off' && Err()}
      </Frame>
    );
  }
  const passkeyEnroll = (
    <Button
      variant={keyOnly ? 'default' : 'outline'}
      className="mt-2 w-full"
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
          This account can only use a passkey or a security key as its second
          sign-in step. Authenticator app codes and recovery codes are not
          accepted.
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
              className="rounded-md border bg-white p-2"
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
              const r = await api<{recoveryCodes: string[]}>(
                'POST',
                '/api/auth/mfa/totp/enroll/confirm',
                {
                  code: code.trim(),
                },
              );
              setCodes(r.recoveryCodes);
              setStage('codes');
            }),
          )}
        >
          {Err()}
          {enroll && Otp()}
          <Actions>
            <Button className="w-full" type="submit">
              Confirm code
            </Button>
          </Actions>
        </Form>
        {passkeyEnroll}
      </Frame>
    );
  if (stage === 'codes')
    return (
      <Frame>
        <h1 className="text-2xl font-semibold">Save your recovery codes</h1>
        <p className="mt-1 mb-4 text-muted-foreground">
          Each code works once if you lose your authenticator app. These codes
          are shown only once.
        </p>
        <div className="mono grid grid-cols-2 gap-2 rounded-md border bg-card p-3 text-sm">
          {codes.map(c => (
            <span key={c}>{c}</span>
          ))}
        </div>
        <Button className="mt-4 w-full" onClick={onDone}>
          I have saved them
        </Button>
      </Frame>
    );
  if (stage === 'recovery')
    return (
      <Frame>
        <h1 className="text-2xl font-semibold">Recovery code</h1>
        <p className="mt-1 mb-4 text-muted-foreground">
          Enter one recovery code you have not used yet.
        </p>
        <Form
          check={chkRec}
          onSubmit={chkRec.submit(() =>
            wrap(async () => {
              await api('POST', '/api/auth/mfa/verify', {
                recoveryCode: code.trim(),
              });
              onDone();
            }),
          )}
        >
          {Err()}
          <div className="field-mono">
            <TextField
              label="Recovery code"
              id={chkRec.id('rc')}
              error={chkRec.err('rc')}
              value={code}
              onChange={e => setCode(e.target.value)}
              autoComplete="off"
              autoFocus
            />
          </div>
          <Actions>
            <Button className="w-full" type="submit">
              Sign in with code
            </Button>
          </Actions>
        </Form>
      </Frame>
    );
  if (keyOnly)
    return (
      <Frame>
        <h1 className="text-2xl font-semibold">
          Use your passkey or security key
        </h1>
        <p className="mt-1 mb-4 text-muted-foreground">
          This account can only use a passkey or a security key as its second
          sign-in step.
        </p>
        {Err()}
        <Button
          className="mt-2 w-full"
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
          onClick={() =>
            api('POST', '/api/auth/logout', {}).finally(() =>
              setStage('signin'),
            )
          }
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
          <Button className="w-full" type="submit">
            Verify code
          </Button>
        </Actions>
      </Form>
      <Button
        variant="outline"
        className="mt-2 w-full"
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
      <div className="mt-2 flex flex-wrap gap-x-6">
        <Button
          variant="link"
          onClick={() => {
            setCode('');
            setStage('recovery');
          }}
        >
          Use a recovery code
        </Button>
        <Button
          variant="link"
          onClick={() =>
            api('POST', '/api/auth/logout', {}).finally(() => {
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
