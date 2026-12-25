// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tracks disagreements with Regional Office findings: the 20-day arbitration clock, who may request arbitration (shown to people who cannot), the document packet, revised letters, arbitration request, accepting the finding, and the arbitrator's decision, which starts with no choice.
 * @module pages/disputes
 * @see Handbook 310 section 1421
 * @see Handbook 310 section 1440
 * @remarks
 * Data handled: Review numbers, office, dates and free-text findings and reasons; no household identifiers.
 * Access: dispute:respond or dispute:decide to open the page. Starting and recording the clock follows the server; requesting arbitration, closing and recording the decision need dispute:decide with step-up.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { api, has, fmtD, marks, cite, type Case } from "@/lib/api";
import { useApi, useStepUp } from "@/lib/hooks";
import {
  Chip,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
  Stat,
  SummaryBox,
} from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Actions,
  AreaField,
  Form,
  PickField,
  TextField,
  useCheck,
} from "@/components/app/form";
import {
  Table,
  TableCaption,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { fmtLong, plural } from "@/lib/terms";

interface DisputeClock {
  status: string;
  windowOpen: boolean;
  overdue: boolean;
  daysRemaining: number;
}
type DisputeDetail = DisputeClock & {
  lastDay: string;
  extendedFrom?: string | null;
  letterReceived: string;
  daysLateDisposition: number;
  letters: { received: string; finding: string }[];
  packet: Record<string, boolean>;
  packetItems: string[];
  requestDate: string;
  requestBasis?: string;
  regionCopiedOn: string;
  requestReason?: string;
  decision?: string;
  decisionDate: string;
  decisionNote?: string | null;
  closedReason?: string | null;
  whoRequests?: string | null;
};
type DisputeRow = DisputeClock & {
  id: string;
  reviewNo: string;
  office: string;
  letterReceived: string;
  lastDay: string;
};

const clockChip = (d: DisputeClock) => {
  if (d.status !== "Informal resolution")
    return <Chip tone="neutral">{d.status}</Chip>;
  if (!d.windowOpen) return <Chip tone="bad">Arbitration window closed</Chip>;
  if (d.overdue)
    return (
      <Chip tone="bad">
        {plural(Math.abs(d.daysRemaining), "day")} past the deadline
      </Chip>
    );
  return (
    <Chip tone={d.daysRemaining <= 5 ? "warn" : "neutral"}>
      {plural(d.daysRemaining, "day")} left to request
    </Chip>
  );
};

function Detail({
  id,
  close,
  reload,
}: {
  id: string;
  close: () => void;
  reload: () => void;
}) {
  const {
    data,
    error,
    loading,
    reload: again,
  } = useApi<DisputeDetail>(`/api/disputes/${id}`);
  const stepUp = useStepUp();
  const [f, setF] = useState({
    requestDate: "",
    basis: "email received",
    regionCopiedOn: "",
    reason: "",
    decision: "",
    decisionDate: "",
    note: "",
    letterReceived: "",
    finding: "",
    closeReason: "",
  });
  const set =
    (k: keyof typeof f) =>
    (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >,
    ) =>
      setF({ ...f, [k]: e.target.value });
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const decide = has("dispute:decide");
  const d = data!;
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
      await again();
      reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const done = Object.values(d.packet).filter(Boolean).length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {clockChip(d)}
        <span className="text-sm text-muted-foreground">
          Last day to request: <b>{fmtD(d.lastDay)}</b>
          {d.extendedFrom &&
            ` (moved from ${fmtD(d.extendedFrom)}, a weekend or holiday)`}
        </span>
      </div>
      <p className="text-sm">
        Findings letter received <b>{fmtD(d.letterReceived)}</b>. Day 1 is the
        next day. Disposition (the agency's final decision on the review) was{" "}
        <b>{d.daysLateDisposition}</b> day
        {d.daysLateDisposition === 1 ? "" : "s"} late
        {d.daysLateDisposition
          ? `, so ${d.daysLateDisposition} day${d.daysLateDisposition === 1 ? "" : "s"} come off the 20.`
          : "."}
      </p>
      <Panel title="Regional Office findings">
        <ul className="space-y-1 text-sm">
          {d.letters.map((l, i) => (
            <li key={i}>
              <span className="mono text-xs">{fmtD(l.received)}</span> ·{" "}
              {l.finding}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel
        title="What to send with the request"
        hint={cite("dispute_request")}
      >
        <ul className="space-y-2">
          {d.packetItems.map((t: string, i: number) => (
            <li key={i} className="flex items-start gap-2 text-sm">
              <Checkbox
                id={`pk-${i}`}
                checked={!!d.packet[String(i)]}
                disabled={d.status !== "Informal resolution"}
                onCheckedChange={safely((v) =>
                  run(
                    () =>
                      api("PUT", `/api/disputes/${id}/packet`, {
                        ...d.packet,
                        [String(i)]: !!v,
                      }),
                    "Saved",
                  ),
                )}
              />
              <Label htmlFor={`pk-${i}`} className="font-normal leading-snug">
                {t}
              </Label>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted-foreground">
          {done} of {d.packetItems.length} confirmed. Missing documents can lose
          the case, but more may be sent within the 20 days.
        </p>
      </Panel>
      {d.status === "Informal resolution" && (
        <>
          <Panel title="Revised findings letter" hint="Starts a new 20 days">
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField
                label="Date received"
                type="date"
                value={f.letterReceived}
                onChange={set("letterReceived")}
              />
              <TextField
                label="What the revised finding says"
                value={f.finding}
                onChange={set("finding")}
              />
            </div>
            <Button
              className="mt-3"
              variant="outline"
              onClick={safely(() =>
                run(
                  () =>
                    api("POST", `/api/disputes/${id}/revised-letter`, {
                      letterReceived: f.letterReceived,
                      finding: f.finding,
                    }),
                  "New period started",
                ),
              )}
            >
              Record revised letter
            </Button>
          </Panel>
          {!decide && (
            <Panel title="Who requests arbitration">
              <p className="text-sm">
                {d.whoRequests
                  ? `Only someone with the ${d.whoRequests} role can request arbitration or accept the finding.`
                  : "No role in this agency can request arbitration. Ask your agency administrator."}{" "}
                The last day to ask is {fmtLong(d.lastDay)}. Get the packet
                ready and tell them before then.
              </p>
            </Panel>
          )}
          {decide && (
            <Panel
              title="Request arbitration"
              hint="Requests go to the arbitrator by email; this records it. Nothing is sent from here."
            >
              <div className="grid gap-3 sm:grid-cols-3">
                <TextField
                  label="Date of request"
                  type="date"
                  value={f.requestDate}
                  onChange={set("requestDate")}
                />
                <PickField
                  label="That date is"
                  value={f.basis}
                  onChange={(v) => setF({ ...f, basis: v || "email received" })}
                  options={[
                    {
                      value: "email received",
                      label: "The day the email reached the arbitrator",
                    },
                    { value: "postmark", label: "The postmark" },
                  ]}
                />
                <TextField
                  label="Copy sent to the Regional Office on"
                  type="date"
                  value={f.regionCopiedOn}
                  onChange={set("regionCopiedOn")}
                />
              </div>
              <AreaField
                className="mt-3"
                label="Why the agency disagrees"
                value={f.reason}
                onChange={set("reason")}
              />
              <Button
                className="mt-3"
                onClick={safely(() =>
                  run(
                    () =>
                      stepUp(() =>
                        api("POST", `/api/disputes/${id}/arbitration-request`, {
                          requestDate: f.requestDate,
                          basis: f.basis,
                          regionCopiedOn: f.regionCopiedOn,
                          reason: f.reason,
                        }),
                      ),
                    "Arbitration request recorded",
                  ),
                )}
              >
                Record arbitration request
              </Button>
            </Panel>
          )}
          {decide && (
            <Panel title="Accept the Regional Office finding">
              <TextField
                label="Reason"
                value={f.closeReason}
                onChange={set("closeReason")}
              />
              <Button
                className="mt-3"
                variant="outline"
                onClick={safely(() =>
                  run(
                    () =>
                      stepUp(() =>
                        api("POST", `/api/disputes/${id}/close`, {
                          reason: f.closeReason,
                        }),
                      ),
                    "Closed",
                  ),
                )}
              >
                Close without arbitration
              </Button>
            </Panel>
          )}
        </>
      )}
      {d.status === "Arbitration requested" && (
        <Panel title="Request sent">
          <p className="text-sm">
            Dated {fmtD(d.requestDate)} (
            {d.requestBasis === "postmark"
              ? "postmark"
              : "the day the email reached the arbitrator"}
            ). Regional Office copied {fmtD(d.regionCopiedOn)}.{" "}
            {d.requestReason}
          </p>
          {decide && (
            <div className="mt-3 space-y-3">
              <p className="text-sm font-medium">
                Record the arbitrator's decision (final)
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <PickField
                  label="Decision"
                  placeholder="Choose the decision"
                  value={f.decision}
                  onChange={(v) => setF({ ...f, decision: v || "" })}
                  options={[
                    "State finding upheld",
                    "Regional finding upheld",
                    "Alternate finding",
                  ].map((x) => ({ value: x, label: x }))}
                />
                <TextField
                  label="Date of decision"
                  type="date"
                  value={f.decisionDate}
                  onChange={set("decisionDate")}
                />
              </div>
              <AreaField
                label="Arbitrator's reasoning, in short"
                value={f.note}
                onChange={set("note")}
              />
              <Button
                disabled={!f.decision || !f.decisionDate}
                onClick={safely(() =>
                  run(
                    () =>
                      stepUp(() =>
                        api("POST", `/api/disputes/${id}/decision`, {
                          decision: f.decision,
                          decisionDate: f.decisionDate,
                          note: f.note,
                        }),
                      ),
                    "Decision recorded",
                  ),
                )}
              >
                Record decision
              </Button>
            </div>
          )}
        </Panel>
      )}
      {d.status === "Decided" && (
        <Panel title="Decision">
          <p className="text-sm">
            <b>{d.decision}</b> on {fmtLong(d.decisionDate)}. {d.decisionNote}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            The arbitrator's decision is final. The Regional Office then changes
            the finding or disposition as needed (Handbook 310 section 1440).
          </p>
        </Panel>
      )}
      {d.status === "Closed" && (
        <Panel title="Closed without arbitration">
          <p className="text-sm">{d.closedReason}</p>
        </Panel>
      )}
      <Button variant="outline" onClick={close}>
        Back to list
      </Button>
    </div>
  );
}

export default function Disputes() {
  const { data, error, loading, reload } =
    useApi<DisputeRow[]>("/api/disputes");
  const cases = useApi<Case[]>("/api/cases");
  const [open, setOpen] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [f, setF] = useState({
    caseId: "",
    letterReceived: "",
    finding: "",
    disposedOn: "",
  });
  const chk = useCheck([
    ["case", !!f.caseId, "Choose the review the letter is about"],
    ["letter", !!f.letterReceived, "Enter the date the agency got the letter"],
    [
      "finding",
      f.finding.trim().length >= 3,
      "Write what the Regional Office disagrees with",
    ],
  ]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const eligible = (cases.data ?? []).filter((c) => c.stage >= marks().cleared);
  const all = data ?? [];
  const openDisputes = all.filter((d) => d.status === "Informal resolution");
  const pastDeadline = openDisputes.filter((d) => d.overdue || !d.windowOpen);
  const dueSoon = openDisputes.filter(
    (d) => d.windowOpen && !d.overdue && d.daysRemaining <= 5,
  );
  const resolved = all.length - openDisputes.length;
  return (
    <>
      <PageHead
        title="Disputes and arbitration"
        sub="Disagreements between the agency and the Regional Office about a QC finding, and the request for an arbitrator to decide."
        actions={
          <Button
            type="button"
            variant={showAdd ? "outline" : "default"}
            onClick={() => setShowAdd((v) => !v)}
          >
            {showAdd ? "Close letter form" : "Record findings letter"}
          </Button>
        }
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Open disputes" value={openDisputes.length} />
        <Stat
          label="Past deadline"
          value={pastDeadline.length}
          tone={pastDeadline.length > 0 ? "bad" : undefined}
        />
        <Stat
          label="5 days or less left"
          value={dueSoon.length}
          tone={dueSoon.length > 0 ? "warn" : undefined}
        />
        <Stat label="Requested or closed" value={resolved} />
      </div>
      <SummaryBox title="Deadline to request arbitration">
        You have 20 calendar days to request arbitration, counting from the day
        after the agency receives the findings letter. Discussions with the
        Regional Office do not pause the clock.
      </SummaryBox>
      {showAdd && (
        <Panel
          title="Add a findings letter the agency disagrees with"
          className="mb-4"
        >
          <Form
            check={chk}
            onSubmit={chk.submit(async () => {
              try {
                const b: Record<string, string> = {
                  letterReceived: f.letterReceived,
                  finding: f.finding.trim(),
                };
                if (f.disposedOn) b.disposedOn = f.disposedOn;
                const r = await api<{ id: string }>(
                  "POST",
                  `/api/cases/${f.caseId}/disputes`,
                  b,
                );
                setF({
                  caseId: "",
                  letterReceived: "",
                  finding: "",
                  disposedOn: "",
                });
                setShowAdd(false);
                await reload();
                setOpen(r.id);
              } catch (e) {
                toast.error((e as Error).message);
              }
            })}
          >
            <PickField
              id={chk.id("case")}
              error={chk.err("case")}
              className="max-w-xl"
              label="Review"
              hint="Only reviews that are cleared can be disputed."
              placeholder="Choose a cleared review"
              value={f.caseId}
              onChange={(v) => setF({ ...f, caseId: v })}
              options={eligible.map((c) => ({
                value: c.id,
                label: `${c.reviewNo} · ${c.head}`,
              }))}
            />
            <TextField
              id={chk.id("letter")}
              error={chk.err("letter")}
              className="max-w-48"
              label="Date the agency got the letter"
              type="date"
              value={f.letterReceived}
              onChange={(e) => setF({ ...f, letterReceived: e.target.value })}
            />
            <TextField
              optional
              className="max-w-48"
              label="Date the agency disposed of the review"
              hint="Disposed means the agency gave its final decision on the review. Fill this in only if the review has no date cleared."
              type="date"
              value={f.disposedOn}
              onChange={(e) => setF({ ...f, disposedOn: e.target.value })}
            />
            <TextField
              id={chk.id("finding")}
              error={chk.err("finding")}
              className="max-w-xl"
              label="What the Regional Office disagrees with"
              value={f.finding}
              onChange={(e) => setF({ ...f, finding: e.target.value })}
            />
            <Actions>
              <Button type="submit">
                Save letter and start the 20-day count
              </Button>
            </Actions>
          </Form>
        </Panel>
      )}
      <Panel title="Disputes" className="overflow-x-auto [&>div]:p-0">
        {!all.length ? (
          <Empty>
            No disputes are open. When a Regional Office finding is disputed,
            select Record findings letter above.
          </Empty>
        ) : (
          <Table>
            <TableCaption className="sr-only">
              Disputes with the Regional Office and their deadlines
            </TableCaption>
            <TableHeader>
              <TableRow>
                {[
                  "Review",
                  "Office",
                  "Letter received",
                  "Last day to request",
                  "Status",
                  "",
                ].map((h) => (
                  <TableHead key={h}>
                    {h || <span className="sr-only">Actions</span>}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {all.map((d) => (
                <TableRow key={d.id} className="hover:bg-accent/30">
                  <TableCell className="mono">{d.reviewNo}</TableCell>
                  <TableCell>{d.office}</TableCell>
                  <TableCell>{fmtD(d.letterReceived)}</TableCell>
                  <TableCell>{fmtD(d.lastDay)}</TableCell>
                  <TableCell>{clockChip(d)}</TableCell>
                  <TableCell>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setOpen(d.id)}
                    >
                      Open
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Dispute</DialogTitle>
            <DialogDescription>
              Records the agency's side. The Regional Office and the arbitrator
              are outside parties.
            </DialogDescription>
          </DialogHeader>
          {open && (
            <Detail
              id={open}
              close={() => setOpen(null)}
              reload={safely(reload)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
