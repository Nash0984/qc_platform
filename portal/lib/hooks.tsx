// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Data-loading hook (useApi), the open-tab hook (useUrlTab, which keeps the tab in the address) and the step-up provider that asks for a fresh second sign-in step when the server says a decision needs one, then retries.
 * @module lib/hooks
 * @see docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: Collects a 6-digit authenticator code (only from a person the agency allows app codes; others see the passkey button alone), held in component state only and sent to the server, never stored. The open tab name is written to the address (`?tab=`); it holds no personal data.
 * Access: none - the server decides when step-up is required; the dialog appears when it answers step_up_required.
 */
import { safely } from "@/lib/safely";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  createContext,
  useContext,
  type ReactNode,
} from "react";
import { api, ApiError, passkeyAuth, S } from "./api";
import { PasskeyHelp } from "@/components/app/passkey_help";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const TAB_EVENT = "qc:tab";
const onTabChange = (cb: () => void) => {
  for (const e of ["hashchange", "popstate", TAB_EVENT])
    window.addEventListener(e, cb);
  return () => {
    for (const e of ["hashchange", "popstate", TAB_EVENT])
      window.removeEventListener(e, cb);
  };
};
/**
 * The open tab, kept in the address (`#/letters?tab=templates`) so a refresh, a shared link and the Back button all return to the same tab.
 * A tab that is missing, unknown or not allowed for this person falls back to `fallback`. Uses React's useSyncExternalStore (react 19) and the History API.
 */
export function useUrlTab(
  fallback: string,
  allowed?: readonly string[],
): [string, (tab: string) => void] {
  const raw = useSyncExternalStore(
    onTabChange,
    () =>
      new URLSearchParams(location.hash.split("?")[1] ?? "").get("tab") ?? "",
  );
  const tab = raw && (!allowed || allowed.includes(raw)) ? raw : fallback;
  const setTab = useCallback((next: string) => {
    const [path, query] = location.hash.split("?");
    const params = new URLSearchParams(query ?? "");
    // Radix calls this on both mouse down and focus for one click; the second call finds the address already updated.
    if (params.get("tab") === next) return;
    params.set("tab", next);
    // pushState adds a Back entry and, unlike assigning location.hash, does not redraw the whole page.
    history.pushState(history.state, "", `${path}?${params}`);
    window.dispatchEvent(new Event(TAB_EVENT));
  }, []);
  return [tab, setTab];
}

/** Read a query value from the hash address and update on direct links, Back/Forward, or tab changes. */
export function useUrlParam(key: string): string | null {
  return useSyncExternalStore(onTabChange, () =>
    new URLSearchParams(location.hash.split("?")[1] ?? "").get(key),
  );
}

/** Read and update a query value in the current hash route, including Back/Forward navigation. */
export function useUrlParamState(
  key: string,
): [string | null, (value: string | null) => void] {
  const value = useUrlParam(key);
  const setValue = useCallback(
    (next: string | null) => {
      const [path, query] = location.hash.split("?");
      const params = new URLSearchParams(query ?? "");
      if (next === null || next === "") params.delete(key);
      else params.set(key, next);
      const search = params.toString();
      const address = `${path}${search ? `?${search}` : ""}`;
      if (address === location.hash) return;
      history.pushState(history.state, "", address);
      window.dispatchEvent(new Event(TAB_EVENT));
    },
    [key],
  );
  return [value, setValue];
}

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
  // State is set only when the request settles, never during the effect that starts it.
  const load = useCallback(() => {
    // No url: nothing to load; `loading` already follows `!!url` (set during render below).
    if (!url) return Promise.resolve();
    const mine = ++seq.current; // a slower, older response must not overwrite a newer one
    const current = () => alive.current && mine === seq.current;
    return api<T>("GET", url)
      .then(
        (d) => {
          if (!current()) return;
          setError(null);
          setData(d);
        },
        (e: unknown) => {
          if (current()) setError(e as ApiError);
        },
      )
      .finally(() => {
        if (current()) setLoading(false);
      });
  }, [url]);
  // A new url or new deps start a load: loading turns on during render (react.dev, "You Might Not Need an Effect"), and `version` is the one value the effect below depends on.
  const key = [url, ...deps];
  const [lastKey, setLastKey] = useState(key);
  const [version, setVersion] = useState(0);
  if (
    key.length !== lastKey.length ||
    key.some((k, i) => !Object.is(k, lastKey[i]))
  ) {
    setLastKey(key);
    setVersion((v) => v + 1);
    setLoading(!!url);
  }
  useEffect(() => {
    void load();
  }, [load, version]);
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
  // Accounts that must use a passkey or security key (every account unless the agency allows app codes for all its roles) see no code box.
  const keyOnly = S.me?.keyOnly !== false;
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
              {keyOnly
                ? "This decision needs a recent second sign-in step. Use your passkey or security key."
                : "This decision needs a recent second sign-in step. Enter the 6-digit code from your authenticator app, or use your security key."}
              {S.me?.stepUpProvider &&
                " You can also confirm through your agency sign-in; when you return, submit the action again."}
            </DialogDescription>
          </DialogHeader>
          <PasskeyHelp />
          {!keyOnly && (
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={safely((e) => e.key === "Enter" && go())}
              aria-label="6-digit code"
              className="mono text-center text-lg tracking-[0.4em]"
            />
          )}
          {err && (
            <p role="alert" className="text-sm text-bad">
              {err}
            </p>
          )}
          {S.me?.stepUpProvider && (
            <Button variant="outline" asChild>
              <a
                href={`${S.me.stepUpProvider.start}?return=${encodeURIComponent(location.hash.slice(1) || "/")}`}
              >
                Confirm with {S.me.stepUpProvider.label}
              </a>
            </Button>
          )}
          <div className="flex gap-2">
            {!keyOnly && <Button onClick={safely(go)}>Confirm</Button>}
            <Button
              variant={keyOnly ? "default" : "outline"}
              onClick={safely(pk)}
            >
              Use passkey or security key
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
