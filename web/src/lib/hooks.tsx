// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Data-loading hook (useApi) and the step-up provider that asks for a fresh second sign-in step when the server says a decision needs one, then retries.
 * @module lib/hooks
 * @see docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: Collects a 6-digit authenticator code, held in component state only and sent to the server, never stored.
 * Access: none - the server decides when step-up is required; the dialog appears when it answers step_up_required.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  createContext,
  useContext,
  type ReactNode,
} from "react";
import { api, ApiError, passkeyAuth } from "./api";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function useApi<T>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(!!url);
  const seq = useRef(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const load = useCallback(async () => {
    if (!url) {
      setLoading(false);
      return;
    }
    const mine = ++seq.current; // a slower, older response must not overwrite a newer one
    try {
      const d = await api<T>("GET", url);
      if (alive.current && mine === seq.current) {
        setError(null);
        setData(d);
      }
    } catch (e) {
      if (alive.current && mine === seq.current) setError(e as ApiError);
    } finally {
      if (alive.current && mine === seq.current) setLoading(false);
    }
  }, [url]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    setLoading(true);
    load();
  }, [load, ...deps]);
  return { data, error, loading, reload: load, setData };
}

type StepUp = <T>(fn: () => Promise<T>) => Promise<T>;
const Ctx = createContext<StepUp>(async (f) => f());
export const useStepUp = () => useContext(Ctx);

export function StepUpProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<{
    resolve: () => void;
    reject: (e: Error) => void;
  } | null>(null);
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const waiting = useRef<Promise<void> | null>(null);
  const run: StepUp = async (fn) => {
    try {
      return await fn();
    } catch (e) {
      if ((e as ApiError).code !== "step_up_required") throw e;
      if (!waiting.current)
        waiting.current = new Promise<void>((resolve, reject) =>
          setPending({ resolve, reject }),
        ).finally(() => {
          waiting.current = null;
        });
      await waiting.current;
      return fn();
    }
  };
  const done = () => {
    pending?.resolve();
    setPending(null);
    setCode("");
    setErr("");
  };
  const go = async () => {
    try {
      await api("POST", "/api/auth/stepup", { code: code.trim() });
      done();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const pk = async () => {
    try {
      await passkeyAuth("stepup");
      done();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const cancel = () => {
    pending?.reject(new Error("Decision cancelled. Nothing was changed."));
    setPending(null);
    setCode("");
    setErr("");
  };
  return (
    <Ctx.Provider value={run}>
      {children}
      <Dialog open={!!pending} onOpenChange={(o) => !o && cancel()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="serif">Confirm it is you</DialogTitle>
            <DialogDescription>
              This decision needs a recent second sign-in step. Enter the
              6-digit code from your authenticator app, or use your security
              key.
            </DialogDescription>
          </DialogHeader>
          <Input
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && go()}
            aria-label="6-digit code"
            className="mono text-center text-lg tracking-[0.4em]"
            autoFocus
          />
          {err && (
            <p role="alert" className="text-sm text-bad">
              {err}
            </p>
          )}
          <div className="flex gap-2">
            <Button onClick={go}>Confirm</Button>
            <Button variant="outline" onClick={pk}>
              Use security key
            </Button>
            <Button variant="ghost" onClick={cancel}>
              Cancel the decision
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Ctx.Provider>
  );
}
