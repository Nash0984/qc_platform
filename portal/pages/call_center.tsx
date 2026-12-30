// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Optional phone module: shows incoming-call screen pops with the matched case, records recording consent, and manages the call-back queue.
 * @module pages/call_center
 * @remarks
 * Data handled: Caller name (shown as initial and surname), language and review number. The page notes that call numbers are stored only as a one-way code.
 * Access: call:handle, and the call center must be enabled in the public config. Enforced by App and the server.
 */
import { safely } from "@/lib/safely";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api, canOpen, fmtD } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AreaField, useCheck } from "@/components/app/form";
import {
  Banner,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from "@/components/app/bits";

interface Pop {
  callId: string;
  reviewNo: string | null;
  name: string | null;
  language: string;
  at: string;
  caseId: string | null;
}
interface Callback {
  id: string;
  reviewNo: string;
  language: string;
  dueAt: string;
  overdue: boolean;
  status: string;
}
const err = (e: unknown) => toast.error((e as Error).message);

/** Optional phone module: incoming calls pop up with the case, and callbacks wait in a queue. */
export default function CallCenter({ go }: { go: (t: string) => void }) {
  const cb = useApi<Callback[]>("/api/callbacks");
  const [calls, setCalls] = useState<Pop[]>([]);
  const [live, setLive] = useState(false);
  const [fin, setFin] = useState<string | null>(null);
  const [res, setRes] = useState("");
  const chk = useCheck([
    ["res", res.trim().length >= 2, "Write what happened on the call back"],
  ]);
  useEffect(() => {
    const es = new EventSource("/api/calls/stream");
    es.onopen = () => setLive(true);
    es.onerror = () => setLive(false);
    es.onmessage = (m) => {
      try {
        const raw: unknown = JSON.parse(String(m.data));
        if (
          typeof raw === "object" &&
          raw !== null &&
          (raw as { type?: unknown }).type === "screen_pop"
        ) {
          const pop = raw as Pop;
          setCalls((c) => [pop, ...c.filter((x) => x.callId !== pop.callId)]);
        }
      } catch {
        /* ignore */
      }
    };
    return () => es.close();
  }, []);
  if (cb.loading) return <Loading />;
  if (cb.error) return <ErrorBox e={cb.error} />;
  const answer = async (id: string, recording: string) => {
    try {
      await api("POST", `/api/calls/${id}/answer`, { recording });
    } catch (e) {
      err(e);
    }
  };
  const done = async (id: string) => {
    try {
      await api("POST", `/api/calls/${id}/complete`, {});
      setCalls((c) => c.filter((x) => x.callId !== id));
    } catch (e) {
      err(e);
    }
  };
  const claim = async (id: string) => {
    try {
      await api("POST", `/api/callbacks/${id}/claim`, {});
      void cb.reload();
    } catch (e) {
      err(e);
    }
  };
  const finish = async () => {
    if (!fin) return;
    try {
      await api("POST", `/api/callbacks/${fin}/finish`, {
        outcome: res.trim(),
      });
      setFin(null);
      setRes("");
      void cb.reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <>
      <PageHead
        title="Calls"
        sub="Incoming calls and people waiting for a call back."
        actions={
          <>
            {canOpen("mailroom") && (
              <Button variant="outline" onClick={() => go("/mailroom")}>
                Benefits mailroom
              </Button>
            )}
            <Chip tone={live ? "ok" : "warn"}>
              {live ? "Listening for calls" : "Not connected"}
            </Chip>
          </>
        }
      />
      <Panel title="Incoming calls" className="mb-4">
        {!calls.length ? (
          <Empty>No calls right now.</Empty>
        ) : (
          <ul className="divide-y text-sm">
            {calls.map((c) => (
              <li key={c.callId} className="py-3">
                <b>{c.name ?? "Caller not matched to a case"}</b>{" "}
                {c.reviewNo && (
                  <Button
                    variant="link"
                    className="h-auto p-0"
                    onClick={() => c.caseId && go(`/case/${c.caseId}`)}
                  >
                    {c.reviewNo}
                  </Button>
                )}{" "}
                <Chip>{c.language}</Chip>
                <fieldset className="mt-2">
                  <legend className="text-sm text-muted-foreground">
                    Did the caller agree to be recorded? Ask before you record.
                  </legend>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {[
                      ["given", "Yes"],
                      ["declined", "No"],
                      ["not_asked", "Not asked"],
                    ].map(([k, l]) => (
                      <Button
                        key={k}
                        variant="outline"
                        size="sm"
                        onClick={safely(() => answer(c.callId, k))}
                      >
                        Answered. Recording: {l}
                      </Button>
                    ))}
                  </div>
                </fieldset>
                <Button
                  className="mt-3"
                  size="sm"
                  onClick={safely(() => done(c.callId))}
                >
                  End call
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Callbacks waiting">
        {!cb.data?.length ? (
          <Empty>No callbacks waiting.</Empty>
        ) : (
          <ul className="divide-y text-sm">
            {cb.data.map((r) => (
              <li
                key={r.id}
                className={`-mx-2 flex flex-wrap items-center justify-between gap-2 rounded-md px-2 py-2.5 transition-colors hover:bg-accent/30 ${
                  r.overdue ? "border-l-4 border-l-bad pl-3" : ""
                }`}
              >
                <span>
                  <span className="mono font-medium">{r.reviewNo}</span> ·{" "}
                  {r.language} · due {fmtD(r.dueAt)}{" "}
                  {r.overdue && <Chip tone="bad">Late</Chip>}{" "}
                  {r.status === "claimed" && <Chip tone="info">Claimed</Chip>}
                </span>
                {r.status === "pending" ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={safely(() => claim(r.id))}
                  >
                    Claim callback
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setFin(r.id)}
                  >
                    Record result
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Dialog open={!!fin} onOpenChange={(o) => !o && setFin(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record the call result</DialogTitle>
            <DialogDescription>
              Write what happened on the call back.
            </DialogDescription>
          </DialogHeader>
          <AreaField
            id={chk.id("res")}
            error={chk.err("res")}
            label="Result of the call"
            rows={3}
            value={res}
            onChange={(e) => setRes(e.target.value)}
          />
          <DialogFooter>
            <Button onClick={chk.submit(finish)}>Record result</Button>
            <Button variant="outline" onClick={() => setFin(null)}>
              Close without saving
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Banner>
        Call numbers are stored only as a one-way code. Names appear as an
        initial and surname.
      </Banner>
    </>
  );
}
