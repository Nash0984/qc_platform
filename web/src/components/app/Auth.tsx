import { useEffect, useState, type ReactNode } from "react";
import { api, S, passkeyAuth, passkeyRegister } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { KeyRound, ShieldCheck } from "lucide-react";

type Stage = "signin" | "enroll" | "verify" | "recovery" | "codes";
const Frame = ({ children }: { children: ReactNode }) => (
  <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
    <aside className="relative hidden flex-col justify-between overflow-hidden bg-rail p-10 text-rail-fg lg:flex">
      <img src="/login-plate.png" alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-40" />
      <div className="relative flex items-center gap-2 text-sm tracking-widest uppercase"><ShieldCheck className="h-5 w-5" />{S.pub?.brand?.product}</div>
      <div className="relative">
        <p className="serif max-w-md text-4xl leading-tight">Prevent. Detect. Review. Correct. Learn.</p>
        <p className="mt-4 max-w-md text-sm opacity-85">One loop for payment accuracy: every review, decision and clearance is recorded and tied to its source.</p>
      </div>
      <p className="relative text-xs opacity-80">{S.pub?.brand?.agency}. Authorised use only. Activity is recorded.</p>
    </aside>
    <main className="flex items-center px-6 py-10 sm:px-12"><div className="w-full max-w-sm">{children}</div></main>
  </div>
);

export function Auth({ onDone }: { onDone: () => void }) {
  const [stage, setStage] = useState<Stage>("signin");
  const [err, setErr] = useState(""); const [em, setEm] = useState(""); const [pw, setPw] = useState(""); const [code, setCode] = useState("");
  const [enroll, setEnroll] = useState<any>(null); const [codes, setCodes] = useState<string[]>([]);
  const go = (st: string) => (st === "full" ? onDone() : st === "enroll" ? startEnroll() : setStage("verify"));
  const wrap = async (f: () => Promise<void>) => { setErr(""); try { await f(); } catch (e) { setErr((e as Error).message); } };

  async function startEnroll() {
    try { setEnroll(await api("POST", "/api/auth/mfa/totp/enroll/start", {})); setStage("enroll"); } catch (e) { setErr((e as Error).message); setStage("enroll"); }
  }
  useEffect(() => { (async () => { const me = await api("GET", "/api/auth/me"); if (me.csrf) S.csrf = me.csrf; if (me.authenticated) go(me.stage); })().catch(() => {}); /* eslint-disable-next-line */ }, []);

  const Err = () => (err ? <p role="alert" className="mt-3 text-sm text-bad">{err}</p> : null);
  const Otp = () => <Input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} aria-label="6-digit code" className="mono h-12 text-center text-xl tracking-[0.5em]" autoFocus />;

  if (stage === "signin") return (
    <Frame>
      <h1 className="text-3xl font-semibold">{S.pub?.brand?.product || "QC Platform"}</h1>
      <p className="mt-1 mb-6 text-sm text-muted-foreground">Sign in to continue.</p>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); wrap(async () => { const r = await api("POST", "/api/auth/login", { email: em.trim(), password: pw }); S.csrf = r.csrf; go(r.stage); }); }}>
        <div className="space-y-1.5"><Label htmlFor="em">Email</Label><Input id="em" value={em} onChange={(e) => setEm(e.target.value)} autoComplete="username" inputMode="email" required autoFocus /></div>
        <div className="space-y-1.5"><Label htmlFor="pw">Password</Label><Input id="pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" required /></div>
        {Err()}<Button className="w-full" type="submit">Continue</Button>
      </form>
      {(S.pub?.providers ?? []).map((p: any) => (
        <Button key={p.id} variant="outline" className="mt-3 w-full" asChild><a href={`/api/auth/${p.type}/${p.id}/${p.type === "oidc" ? "start" : "login"}`}>Sign in with {p.label}</a></Button>
      ))}
    </Frame>
  );
  if (stage === "enroll") return (
    <Frame>
      <h1 className="text-2xl font-semibold">Set up your second factor</h1>
      <p className="mt-1 mb-4 text-sm text-muted-foreground">Access to case data requires an authenticator app or a security key. Scan the code, then enter the 6-digit code it shows.</p>
      {enroll && <><img src={enroll.qr} alt="QR code for your authenticator app" width={176} height={176} className="rounded-md border bg-white p-2" />
        <details className="mt-2 text-xs text-muted-foreground"><summary>Can't scan? Enter the key manually</summary><p className="mono mt-1 break-all">{enroll.secret}</p></details>
        <div className="mt-4">{Otp()}</div></>}
      {Err()}
      <Button className="mt-4 w-full" onClick={() => wrap(async () => { const r = await api("POST", "/api/auth/mfa/totp/enroll/confirm", { code: code.trim() }); setCodes(r.recoveryCodes); setStage("codes"); })}>Confirm and continue</Button>
      <Button variant="outline" className="mt-2 w-full" onClick={() => wrap(async () => { await passkeyRegister("Passkey"); onDone(); })}><KeyRound className="mr-2 h-4 w-4" />Use a security key or passkey</Button>
    </Frame>
  );
  if (stage === "codes") return (
    <Frame>
      <h1 className="text-2xl font-semibold">Save your recovery codes</h1>
      <p className="mt-1 mb-4 text-sm text-muted-foreground">Each works once if you lose your authenticator. They will not be shown again.</p>
      <div className="mono grid grid-cols-2 gap-2 rounded-md border bg-card p-3 text-sm">{codes.map((c) => <span key={c}>{c}</span>)}</div>
      <Button className="mt-4 w-full" onClick={onDone}>I have saved them</Button>
    </Frame>
  );
  if (stage === "recovery") return (
    <Frame>
      <h1 className="text-2xl font-semibold">Recovery code</h1>
      <p className="mt-1 mb-4 text-sm text-muted-foreground">Enter one unused recovery code.</p>
      <Input className="mono" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoFocus />{Err()}
      <Button className="mt-4 w-full" onClick={() => wrap(async () => { await api("POST", "/api/auth/mfa/verify", { recoveryCode: code.trim() }); onDone(); })}>Use code</Button>
    </Frame>
  );
  return (
    <Frame>
      <h1 className="text-2xl font-semibold">Enter your code</h1>
      <p className="mt-1 mb-4 text-sm text-muted-foreground">Open your authenticator app and enter the current 6-digit code.</p>
      {Otp()}{Err()}
      <Button className="mt-4 w-full" onClick={() => wrap(async () => { await api("POST", "/api/auth/mfa/verify", { code: code.trim() }); onDone(); })}>Verify</Button>
      <Button variant="outline" className="mt-2 w-full" onClick={() => wrap(async () => { await passkeyAuth("login"); onDone(); })}><KeyRound className="mr-2 h-4 w-4" />Use a security key or passkey</Button>
      <p className="mt-4 text-xs text-muted-foreground"><button className="underline" onClick={() => { setCode(""); setStage("recovery"); }}>Use a recovery code</button> · <button className="underline" onClick={() => api("POST", "/api/auth/logout", {}).finally(() => { setCode(""); setStage("signin"); })}>Back</button></p>
    </Frame>
  );
}
