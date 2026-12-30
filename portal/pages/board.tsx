// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Case board of open cases by stage, refreshed through a server event stream, with a dialog to move a case to another stage with a recorded reason.
 * @module pages/board
 * @remarks
 * Data handled: Household head names, review and case numbers and stage timing.
 * Access: Viewing needs a case read permission (case:read:assigned, case:read:unit or case:read:all); the Move action needs case:move_stage. The server enforces both.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { S, api, has, marks, dueSoonDays } from "@/lib/api";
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
import {
  AreaField,
  ErrorSummary,
  PickField,
  useCheck,
} from "@/components/app/form";
import {
  Banner,
  Chip,
  PageHead,
  Stat,
  Loading,
  ErrorBox,
} from "@/components/app/bits";
import { daysText, plural } from "@/lib/terms";

interface BCase {
  id: string;
  caseNumber?: string;
  reviewNo?: string;
  head?: string;
  stage: number;
  hoursInStage?: number;
  daysLeft?: number;
  due?: string;
  reviewerId?: string | null;
  stageName?: string;
  version: number;
}

/** Time in a stage is shown only after this many days, so the cards carry it only when it says something. */
const STUCK_DAYS = 14;

/** Case board: every open case in its stage. Refreshes when the server reports a change. */
export default function Board({ go }: { go: (to: string) => void }) {
  const { data, error, loading, reload } = useApi<{
    stages: string[];
    cases: BCase[];
  }>("/api/board", []);
  const [live, setLive] = useState(true);
  const [moving, setMoving] = useState<BCase | null>(null);
  const [show, setShow] = useState("");
  useEffect(() => {
    const es = new EventSource("/api/board/stream");
    es.onopen = () => setLive(true);
    es.onerror = () => setLive(false);
    es.onmessage = () => reload();
    return () => es.close();
  }, [reload]);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const stages = data?.stages ?? [];
  const all = data?.cases ?? [];
  const pastDue = all.filter(
    (c) =>
      typeof c.daysLeft === "number" &&
      c.daysLeft < 0 &&
      c.stage < marks().cleared,
  ).length;
  const soon = all.filter(
    (c) =>
      typeof c.daysLeft === "number" &&
      c.daysLeft >= 0 &&
      c.daysLeft <= dueSoonDays() &&
      c.stage < marks().cleared,
  ).length;
  const shown = stages
    .map((name, i) => ({ name, i }))
    .filter((s) => show === "" || show === String(s.i));
  return (
    <>
      <PageHead
        title="Case board"
        sub="Every open case by stage. The board updates on its own. Move a case when its work is done."
      />
      {!live && (
        <Banner tone="warn">
          The board lost its connection and is trying again. It shows the last
          update until then.
        </Banner>
      )}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat
          label="Open cases"
          value={all.filter((c) => c.stage < marks().cleared).length}
        />
        <Stat
          label={`Past the ${S.ref!.dispositionDays}-day limit`}
          value={pastDue}
          tone={pastDue ? "bad" : "ok"}
        />
        <Stat
          label={`Due within ${plural(dueSoonDays(), "day")}`}
          value={soon}
          tone={soon ? "warn" : "ok"}
        />
      </div>
      <div className="mb-4 md:hidden">
        <PickField
          label="Show stage"
          placeholder="All stages"
          value={show}
          onChange={setShow}
          options={stages.map((s, i) => ({
            value: String(i),
            label: `${s} (${all.filter((c) => c.stage === i).length})`,
          }))}
        />
      </div>
      <div
        tabIndex={0}
        role="region"
        aria-label="Stages, scroll sideways to see all"
        className="grid gap-3 pb-2 md:flex md:items-start md:overflow-x-auto"
      >
        {shown.map(({ name, i }) => {
          const list = all.filter((c) => c.stage === i);
          return (
            <section
              key={name}
              aria-labelledby={`st-${i}`}
              className={`min-w-0 border-2 border-border bg-secondary p-3 ${list.length ? "md:w-60 md:shrink-0" : "md:w-auto md:shrink-0"}`}
            >
              <h2 id={`st-${i}`} className="text-lg font-bold">
                {name} <span className="font-normal">({list.length})</span>
              </h2>
              {list.length > 0 && (
                <ul className="mt-2 grid gap-2">
                  {list.map((c) => {
                    const done = c.stage >= marks().cleared;
                    const edge = done
                      ? "border-l-ok"
                      : typeof c.daysLeft !== "number"
                        ? "border-l-primary"
                        : c.daysLeft < 0
                          ? "border-l-bad"
                          : c.daysLeft <= dueSoonDays()
                            ? "border-l-warn"
                            : "border-l-primary";
                    const num = c.reviewNo ?? c.caseNumber ?? c.id.slice(0, 8);
                    const days =
                      typeof c.hoursInStage === "number"
                        ? Math.floor(c.hoursInStage / 24)
                        : 0;
                    return (
                      <li
                        key={c.id}
                        className={`box-border min-w-0 wrap-break-word border-2 border-l-8 border-border bg-card p-3 ${edge}`}
                      >
                        <h3 className="text-base font-bold">
                          <a
                            href={`#/case/${c.id}`}
                            className="usa-link"
                            onClick={(e) => {
                              e.preventDefault();
                              go(`/case/${c.id}`);
                            }}
                          >
                            {c.head?.length ? c.head : `Review ${num}`}
                          </a>
                        </h3>
                        {c.head && (
                          <div className="text-sm text-muted-foreground">
                            Review {num}
                          </div>
                        )}
                        <div className="mt-2 flex flex-wrap gap-1">
                          {done ? (
                            <Chip tone="ok">Done</Chip>
                          ) : (
                            typeof c.daysLeft === "number" && (
                              <Chip
                                tone={
                                  c.daysLeft < 0
                                    ? "bad"
                                    : c.daysLeft <= dueSoonDays()
                                      ? "warn"
                                      : "neutral"
                                }
                              >
                                {daysText(c.daysLeft)}
                              </Chip>
                            )
                          )}
                        </div>
                        {days >= STUCK_DAYS && (
                          <div className="mt-1 text-sm">
                            In this stage {plural(days, "day")}
                          </div>
                        )}
                        {has("case:move_stage") && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="mt-2"
                            onClick={() => setMoving(c)}
                          >
                            Move stage
                            <span className="sr-only"> for review {num}</span>
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
      {moving && (
        <MoveStage
          c={moving}
          stages={stages}
          onClose={(done) => {
            setMoving(null);
            if (done) void reload();
          }}
        />
      )}
    </>
  );
}

export function MoveStage({
  c,
  stages,
  onClose,
}: {
  c: BCase;
  stages: string[];
  onClose: (done: boolean) => void;
}) {
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const chk = useCheck([
    ["to", to !== "", "Choose a stage"],
    ["why", reason.trim().length >= 5, "Write at least 5 characters"],
  ]);
  const submit = async () => {
    setBusy(true);
    try {
      await api("POST", `/api/cases/${c.id}/move-stage`, {
        toStage: Number(to),
        reason: reason.trim(),
        version: c.version,
      });
      toast.success("Case moved");
      onClose(true);
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose(false)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Move case to another stage</DialogTitle>
          <DialogDescription>
            This is recorded in the case history with your reason. Cases cannot
            be moved into or out of supervisory review this way.
          </DialogDescription>
        </DialogHeader>
        <ErrorSummary errors={chk.errors} />
        <div className="grid gap-6">
          <PickField
            label="Move to"
            id={chk.id("to")}
            error={chk.err("to")}
            placeholder="Choose a stage"
            value={to}
            onChange={setTo}
            options={stages
              .map((s, i) => ({ value: String(i), label: s }))
              .filter((_, i) => i !== c.stage)}
          />
          <AreaField
            label="Reason"
            id={chk.id("why")}
            error={chk.err("why")}
            hint="Write at least 5 characters."
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        <DialogFooter>
          <Button disabled={busy} onClick={chk.submit(submit)}>
            Move case
          </Button>
          <Button variant="outline" onClick={() => onClose(false)}>
            Close without saving
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
