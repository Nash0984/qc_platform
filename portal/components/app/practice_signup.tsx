// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Requests and confirms visitor email ownership before normal sign-in.
 * @module components/app/practice_signup
 * @remarks Data handled: email, one-time token and password in component memory only.
 * Access: opt-in registration API; email confirmation creates no session.
 */

import { useEffect, useState, type FormEvent } from "react";
import { api, errText } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Actions, TextField } from "@/components/app/form";
import { SignInFrame } from "@/components/app/sign_in_frame";
import type { PracticeAvailability } from "../../../shared/practice.js";

type SignupMode = "request" | "verify" | "receipt" | "verified";

export function PracticeSignup({ onBack }: { onBack: () => void }) {
  const [availability, setAvailability] = useState<PracticeAvailability | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [configFailed, setConfigFailed] = useState(false);
  const [mode, setMode] = useState<SignupMode>("request");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void api<PracticeAvailability>("GET", "/api/auth/practice/config")
      .then((config) => {
        if (active) setAvailability(config);
      })
      .catch((reason) => {
        if (active) {
          setError(errText(reason));
          setConfigFailed(true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const readCode = () => {
      const match = /^#\/register\/verify\/([A-Za-z0-9_-]{43})$/.exec(
        location.hash,
      );
      if (match) {
        setToken(match[1]);
        setMode("verify");
        history.replaceState(null, "", location.pathname + location.search);
      }
    };
    readCode();
    window.addEventListener("hashchange", readCode);
    return () => {
      active = false;
      window.removeEventListener("hashchange", readCode);
    };
  }, []);

  async function retryConfig() {
    setLoading(true);
    setError("");
    setConfigFailed(false);
    try {
      setAvailability(
        await api<PracticeAvailability>("GET", "/api/auth/practice/config"),
      );
    } catch (reason) {
      setError(errText(reason));
      setConfigFailed(true);
    } finally {
      setLoading(false);
    }
  }

  async function requestAccess(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api<{ ok: true; message: string }>(
        "POST",
        "/api/auth/practice/request",
        {
          email: email.trim(),
        },
      );
      setMode("receipt");
    } catch (reason) {
      setError(errText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function verifyAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api<{ ok: true }>("POST", "/api/auth/practice/verify", {
        token: token.trim(),
        password,
      });
      setPassword("");
      setMode("verified");
    } catch (reason) {
      setError(errText(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SignInFrame>
      <p className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        Private practice
      </p>
      {loading ? (
        <section
          aria-label="Loading practice signup"
          aria-busy="true"
          className="grid gap-4"
        >
          <div className="h-8 w-3/4 animate-pulse rounded bg-muted" />
          <div className="h-4 w-full animate-pulse rounded bg-muted" />
          <div className="h-11 w-full animate-pulse rounded bg-muted" />
        </section>
      ) : configFailed || !availability ? (
        <>
          <h1 className="text-2xl font-semibold">
            Practice signup could not load
          </h1>
          <p className="mt-3 text-muted-foreground">
            We could not check whether private practice is available. No request
            was sent.
          </p>
          {error && (
            <p role="alert" className="mt-4 text-destructive">
              {error}
            </p>
          )}
          <Button className="mt-5 w-full" onClick={() => void retryConfig()}>
            Try again
          </Button>
          <Button className="mt-2 w-full" variant="outline" onClick={onBack}>
            Back to sign in
          </Button>
        </>
      ) : !availability.available && mode !== "verify" ? (
        <>
          <h1 className="text-2xl font-semibold">
            Practice signup is not available
          </h1>
          <p className="mt-3 text-muted-foreground">
            Practice email is not configured for this platform. No request was
            sent. Please contact your platform administrator.
          </p>
          {error && (
            <p role="alert" className="mt-4 text-destructive">
              {error}
            </p>
          )}
          <Button className="mt-6 w-full" variant="outline" onClick={onBack}>
            Back to sign in
          </Button>
        </>
      ) : mode === "receipt" ? (
        <>
          <h1 className="text-2xl font-semibold">Check your email</h1>
          <p className="mt-3 text-muted-foreground" role="status">
            If this address can request private practice, instructions will
            arrive by email. The message may take a few minutes.
          </p>
          <Button className="mt-6 w-full" onClick={() => setMode("verify")}>
            Enter verification code
          </Button>
          <Button className="mt-6 w-full" variant="outline" onClick={onBack}>
            Back to sign in
          </Button>
        </>
      ) : mode === "verified" ? (
        <>
          <h1 className="text-2xl font-semibold">
            Your practice account is ready
          </h1>
          <p className="mt-3 text-muted-foreground">
            Your email is verified and your password is set. This step does not
            sign you in. A passkey or security key is the next sign-in step.
          </p>
          <Button className="mt-6 w-full" onClick={onBack}>
            Return to sign in
          </Button>
        </>
      ) : mode === "verify" ? (
        <>
          <h1 className="text-2xl font-semibold">Verify your email</h1>
          <p className="mt-2 mb-5 text-muted-foreground">
            Email ownership is confirmed first. Choose your password now; a
            passkey or security key is set up at sign-in.
          </p>
          <form
            className="grid gap-5"
            onSubmit={(event) => void verifyAccount(event)}
            aria-busy={busy}
          >
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <TextField
              label="Verification code"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              autoComplete="one-time-code"
              required
              maxLength={128}
            />
            <TextField
              label="Choose a password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              minLength={availability.passwordMinLength}
              hint={`Use at least ${availability.passwordMinLength} characters.`}
              required
            />
            <Actions>
              <Button className="w-full" type="submit" aria-disabled={busy}>
                {busy ? "Verifying…" : "Verify email and set password"}
              </Button>
            </Actions>
          </form>
          <Button className="mt-3 w-full" variant="link" onClick={onBack}>
            Back to sign in
          </Button>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-semibold">Request private practice</h1>
          <p className="mt-2 mb-5 text-muted-foreground">
            Explore evidence review and cited calculations using assigned
            examples only. No agency records are used.
          </p>
          <form
            className="grid gap-5"
            onSubmit={(event) => void requestAccess(event)}
            aria-busy={busy}
          >
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <TextField
              label="Email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              inputMode="email"
              required
            />
            <Actions>
              <Button className="w-full" type="submit" aria-disabled={busy}>
                {busy ? "Sending request…" : "Email me a verification link"}
              </Button>
            </Actions>
          </form>
          <Button
            className="mt-3 w-full"
            variant="outline"
            onClick={() => setMode("verify")}
          >
            I have a verification code
          </Button>
          <Button className="mt-3 w-full" variant="link" onClick={onBack}>
            Back to sign in
          </Button>
        </>
      )}
    </SignInFrame>
  );
}
