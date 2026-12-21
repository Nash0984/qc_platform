// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Requests and completes a one-time email password reset for a private practice account.
 * @module components/app/practice_password_reset
 * @remarks Data handled: email, reset token and new password in component memory only.
 * Access: public reset endpoints; the server checks the token and practice-account boundary.
 */
import { useEffect, useState, type FormEvent } from "react";
import { api, errText } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Actions, TextField } from "@/components/app/form";
import { SignInFrame } from "@/components/app/sign_in_frame";
import {
  PRACTICE_EMAIL_CHALLENGE_TTL_MINUTES,
  type PracticeAvailability,
} from "../../../shared/practice.js";

type Mode = "request" | "receipt" | "reset" | "complete";

export function PracticePasswordReset({ onBack }: { onBack: () => void }) {
  const [availability, setAvailability] = useState<PracticeAvailability | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<Mode>("request");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [noticeSent, setNoticeSent] = useState(true);

  useEffect(() => {
    let active = true;
    void api<PracticeAvailability>("GET", "/api/auth/practice/config")
      .then((config) => {
        if (active) setAvailability(config);
      })
      .catch((reason) => {
        if (active) setError(errText(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    const readToken = () => {
      const match = /^#\/password-reset\/([A-Za-z0-9_-]{43})$/.exec(
        location.hash,
      );
      if (!match) return;
      setToken(match[1]);
      setMode("reset");
      history.replaceState(null, "", location.pathname + location.search);
    };
    readToken();
    window.addEventListener("hashchange", readToken);
    return () => {
      active = false;
      window.removeEventListener("hashchange", readToken);
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (mode === "request") {
        await api<{ ok: true; message: string }>(
          "POST",
          "/api/auth/password-reset/request",
          { email: email.trim() },
        );
        setMode("receipt");
      } else {
        if (password !== confirmation) {
          setError("Enter the same new password twice.");
          return;
        }
        const result = await api<{
          ok: true;
          notificationSent: boolean;
        }>("POST", "/api/auth/password-reset/complete", {
          token,
          password,
        });
        setPassword("");
        setConfirmation("");
        setToken("");
        setNoticeSent(result.notificationSent);
        setMode("complete");
      }
    } catch (reason) {
      setError(errText(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SignInFrame>
      <p className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        Account recovery
      </p>
      {loading ? (
        <section aria-label="Loading password recovery" aria-busy="true">
          <h1 className="text-2xl font-semibold">Password recovery</h1>
          <p className="mt-3 text-muted-foreground">Loading…</p>
        </section>
      ) : mode === "complete" ? (
        <>
          <h1 className="text-2xl font-semibold">Password updated</h1>
          <p className="mt-3 text-muted-foreground" role="status">
            Sign in with your new password. If prompted, set up a passkey or
            security key; the reset does not remove existing keys.
          </p>
          {!noticeSent && (
            <p className="mt-3 text-sm text-muted-foreground" role="status">
              The confirmation email could not be sent.
            </p>
          )}
          <Button className="mt-6 w-full" onClick={onBack}>
            Back to sign in
          </Button>
        </>
      ) : mode === "receipt" ? (
        <>
          <h1 className="text-2xl font-semibold">Check your email</h1>
          <p className="mt-3 text-muted-foreground" role="status">
            If this address can recover a private practice account, a one-time
            reset link will arrive shortly. Check your inbox and spam folder.
          </p>
          <Button className="mt-6 w-full" variant="outline" onClick={onBack}>
            Back to sign in
          </Button>
        </>
      ) : mode === "reset" ? (
        <>
          <h1 className="text-2xl font-semibold">Choose a new password</h1>
          <p className="mt-2 mb-5 text-muted-foreground">
            {availability
              ? `Use at least ${availability.passwordMinLength} characters.`
              : "Use a password that meets the platform requirements."}{" "}
            This reset link works once and expires after{" "}
            {PRACTICE_EMAIL_CHALLENGE_TTL_MINUTES} minutes.
          </p>
          <form
            className="grid gap-5"
            onSubmit={(event) => void submit(event)}
            aria-busy={busy}
          >
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <TextField
              label="New password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              minLength={availability?.passwordMinLength}
              maxLength={256}
              required
            />
            <TextField
              label="Confirm new password"
              type="password"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="new-password"
              maxLength={256}
              required
            />
            <Actions>
              <Button className="w-full" type="submit" aria-disabled={busy}>
                {busy ? "Updating…" : "Update password"}
              </Button>
            </Actions>
          </form>
          <Button className="mt-3 w-full" variant="link" onClick={onBack}>
            Back to sign in
          </Button>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-semibold">
            Recover your practice password
          </h1>
          {!availability?.available ? (
            <>
              <p className="mt-3 text-muted-foreground">
                Email recovery is not available right now. Contact the platform
                administrator.
              </p>
              <Button
                className="mt-6 w-full"
                variant="outline"
                onClick={onBack}
              >
                Back to sign in
              </Button>
            </>
          ) : (
            <>
              <p className="mt-2 mb-5 text-muted-foreground">
                Enter the email address for your practice account. The same
                confirmation appears whether or not an account matches.
              </p>
              <form
                className="grid gap-5"
                onSubmit={(event) => void submit(event)}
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
                  maxLength={254}
                  required
                />
                <Actions>
                  <Button className="w-full" type="submit" aria-disabled={busy}>
                    {busy ? "Sending…" : "Email me a reset link"}
                  </Button>
                </Actions>
              </form>
              <Button className="mt-3 w-full" variant="link" onClick={onBack}>
                Back to sign in
              </Button>
            </>
          )}
        </>
      )}
    </SignInFrame>
  );
}
